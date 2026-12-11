#!/usr/bin/env python3
"""Offline Chinese TTS for Director OS (CPU, no network at run time).

Engines (all ONNX via sherpa-onnx, models from github.com/k2-fsa/sherpa-onnx releases):
  zipvoice : ZipVoice-Distill zh/en, zero-shot voice cloning from a short prompt wav.
  kokoro   : Kokoro-82M v1.1-zh, 100+ built-in speakers, fastest.
  matcha   : Matcha-TTS icefall zh-baker, one female news voice.

Used through DIRECTOR_TTS_CMD, e.g.
  DIRECTOR_TTS_CMD='python3 os/audio/tts/sherpa_tts.py --voice {voice} --emotion {emotion} --text {text} --out {out}'

Voices map Director OS archetypes (or explicit cast "voice" names) to an engine
and speaker; see VOICES below or pass --voices voices.json to override.
Model directory: $DIRECTOR_TTS_MODELS (default ./models), see fetch_models.sh.
"""
import argparse
import json
import os
import sys
import time

import numpy as np
import sherpa_onnx
import soundfile as sf

MODELS = os.environ.get("DIRECTOR_TTS_MODELS", os.path.join(os.path.dirname(__file__), "models"))
OUT_SR = 44100  # Director OS mixes at 44.1 kHz

# archetype -> (engine, speaker). zipvoice speakers are prompt wavs + transcripts.
VOICES = {  # kokoro sid 3-57 are female, 58-102 male (checked by median F0 in tts-bench)
    "default": {"engine": "kokoro", "sid": 3},
    "female": {"engine": "kokoro", "sid": 3},
    "male": {"engine": "kokoro", "sid": 90},
    "narrator": {"engine": "kokoro", "sid": 50},
    "straight": {"engine": "kokoro", "sid": 90},
    "fool": {"engine": "kokoro", "sid": 60},
    "schemer": {"engine": "kokoro", "sid": 20},
    "boss": {"engine": "kokoro", "sid": 70},
    "robot": {"engine": "kokoro", "sid": 30, "speed": 1.05},
    "matcha": {"engine": "matcha", "sid": 0},  # fastest, Chinese only: reads Latin letters as noise
    # zero-shot clones; prompts must be voices you have rights to (own recordings, licensed talent)
    "zv_news": {"engine": "zipvoice", "prompt": "sherpa-onnx-zipvoice-distill-int8-zh-en-emilia/test_wavs/news-female-2.wav",
                "prompt_text": "本台消息, 中共中央国务院, 近日印发关于构建数据基础制度, 更好发挥数据要素作用的意见."},
}

# emotion -> speaking rate multiplier (prosody beyond rate is the model's own)
EMO_SPEED = {"neutral": 1.0, "happy": 1.08, "smug": 0.95, "annoyed": 1.05, "angry": 1.15, "shock": 1.12,
             "sad": 0.85, "confused": 0.95, "scared": 1.12, "deadpan": 0.9}

_cache = {}

# Text front-end fixes found by the ASR round-trip benchmark (tts-bench.md):
# symbols the engines skip, acronyms they drop, and polyphones they misread.
# Only the spoken text changes; subtitles keep the original line.
import re

POLYPHONE = [  # (pattern, replacement): swap in a homophone that carries the intended reading
    (r"还(?=[钱款债给清贷账])", "环"),  # huán, all engines read hái
    (r"(?<=[要得不归偿退没])还(?=[的了吧。！，？,.!?]|$)", "环"),
    (r"嗯", "恩"),  # kokoro reads 嗯 as 呢
]


def speakable(text):
    t = re.sub(r"(\d)\s*°", r"\1度", text)  # engines skip the degree sign
    t = re.sub(r"(\d+(?:\.\d+)?)%", r"百分之\1", t)
    t = re.sub(r"[「」『』“”\"]", "", t)
    t = t.replace("、", "，")  # kokoro garbles enumerations joined by 、 (一、二、四、八 -> 一偶尔斯把)
    # spell out upper-case acronyms (PPT, KPI); engines drop them
    t = re.sub(r"[A-Z]{2,5}", lambda m: " " + " ".join(m.group(0)) + " ", t)
    for pat, rep in POLYPHONE:
        t = re.sub(pat, rep, t)
    return re.sub(r"\s+", " ", t).strip()


def engine(name, threads):
    if name in _cache:
        return _cache[name]
    m = MODELS
    if name == "kokoro":
        d = f"{m}/kokoro-multi-lang-v1_1"
        mc = sherpa_onnx.OfflineTtsModelConfig(kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
            model=f"{d}/model.onnx", voices=f"{d}/voices.bin", tokens=f"{d}/tokens.txt",
            data_dir=f"{d}/espeak-ng-data",
            lexicon=f"{d}/lexicon-us-en.txt,{d}/lexicon-zh.txt"), num_threads=threads)
        fsts = f"{d}/date-zh.fst,{d}/phone-zh.fst,{d}/number-zh.fst"
    elif name == "matcha":
        d = f"{m}/matcha-icefall-zh-baker"
        mc = sherpa_onnx.OfflineTtsModelConfig(matcha=sherpa_onnx.OfflineTtsMatchaModelConfig(
            acoustic_model=f"{d}/model-steps-3.onnx", vocoder=f"{m}/vocos-22khz-univ.onnx",
            lexicon=f"{d}/lexicon.txt", tokens=f"{d}/tokens.txt"), num_threads=threads)
        fsts = f"{d}/phone.fst,{d}/date.fst,{d}/number.fst"
    elif name == "zipvoice":
        d = f"{m}/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia"
        mc = sherpa_onnx.OfflineTtsModelConfig(zipvoice=sherpa_onnx.OfflineTtsZipvoiceModelConfig(
            tokens=f"{d}/tokens.txt", encoder=f"{d}/encoder.int8.onnx", decoder=f"{d}/decoder.int8.onnx",
            vocoder=f"{m}/vocos_24khz.onnx", lexicon=f"{d}/lexicon.txt,{m}/lexicon-en-us.txt"),
            num_threads=threads)
        fsts = ""
    else:
        raise SystemExit(f"unknown engine {name}")
    cfg = sherpa_onnx.OfflineTtsConfig(model=mc, rule_fsts=fsts, max_num_sentences=1)
    if not cfg.validate():
        raise SystemExit(f"bad config for {name}; run fetch_models.sh")
    _cache[name] = sherpa_onnx.OfflineTts(cfg)
    return _cache[name]


def synth(text, voice, emotion="neutral", speed=1.0, threads=4, steps=4):
    v = dict(VOICES.get(voice) or VOICES["default"])
    sp = speed * EMO_SPEED.get(emotion, 1.0) * v.get("speed", 1.0)
    tts = engine(v["engine"], threads)
    text = speakable(text)
    if v["engine"] == "zipvoice":
        prompt, psr = sf.read(os.path.join(MODELS, v["prompt"]), dtype="float32")
        if prompt.ndim > 1:
            prompt = prompt.mean(1)
        g = sherpa_onnx.GenerationConfig()
        g.reference_audio, g.reference_sample_rate, g.reference_text = prompt, psr, v["prompt_text"]
        g.num_steps, g.speed = steps, sp
        g.extra["min_char_in_sentence"] = "30"
        audio = tts.generate(text, g)
    else:
        audio = tts.generate(text, sid=int(v.get("sid", 0)), speed=sp)
    return np.asarray(audio.samples, dtype=np.float32), audio.sample_rate


def resample(x, sr, to):
    if sr == to:
        return x
    try:
        import soxr
        return soxr.resample(x, sr, to).astype(np.float32)
    except ImportError:
        pass
    n = int(round(len(x) * to / sr))
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--text", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--voice", default="default")
    ap.add_argument("--emotion", default="neutral")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--voices", help="JSON file merged over the built-in voice map")
    ap.add_argument("--threads", type=int, default=int(os.environ.get("DIRECTOR_TTS_THREADS", "4")))
    ap.add_argument("--steps", type=int, default=4, help="zipvoice flow-matching steps")
    ap.add_argument("--sr", type=int, default=OUT_SR)
    a = ap.parse_args()
    vf = a.voices or os.environ.get("DIRECTOR_TTS_VOICES")
    if vf:
        VOICES.update(json.load(open(vf)))
    t0 = time.time()
    x, sr = synth(a.text, a.voice, a.emotion, a.speed, a.threads, a.steps)
    x = resample(x, sr, a.sr)
    peak = float(np.abs(x).max() or 1)
    x = x * min(1.0, 0.89 / peak)
    sf.write(a.out, x, a.sr, subtype="PCM_16")
    dur = len(x) / a.sr
    print(json.dumps({"out": a.out, "durationSec": round(dur, 3), "rtf": round((time.time() - t0) / max(dur, 1e-3), 3)}),
          file=sys.stderr)


if __name__ == "__main__":
    main()
