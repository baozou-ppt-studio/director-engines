"""GPU Chinese TTS: Fun-CosyVoice3-0.5B and Qwen3-TTS-12Hz-1.7B-CustomVoice behind the same
`--voice --emotion --text --out` contract as sherpa_tts.py, so DIRECTOR_TTS_CMD can point here.

  python3 gpu_tts.py --voice qwen_f --emotion happy --text 你好 --out a.wav
  python3 gpu_tts.py --batch jobs.json --outdir out/   # [{"id","text","voice","emotion"?}] -> wavs + timing.json

Each engine needs its own environment (see os/gpu/jobs/10-setup-tts.sh). Model dirs:
  COSYVOICE_DIR (repo checkout), COSYVOICE_MODEL, QWEN_TTS_MODEL.
"""
import argparse, json, os, sys, time
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

VOICES = {
    # CosyVoice3 is zero-shot: the timbre comes from the prompt clip shipped in its repo.
    "cosy_f": {"engine": "cosy", "prompt": "asset/zero_shot_prompt.wav", "prompt_text": "希望你以后能够做的比我还好呦。"},
    "qwen_f": {"engine": "qwen", "speaker": "Serena"},     # warm young female
    "qwen_f2": {"engine": "qwen", "speaker": "Vivian"},    # brighter female
    "qwen_m": {"engine": "qwen", "speaker": "Uncle_Fu"},   # low mellow male
    "qwen_m2": {"engine": "qwen", "speaker": "Dylan"},     # young Beijing male
}
EMOTION_ZH = {"neutral": "", "happy": "用开心的语气说", "angry": "用生气的语气说", "sad": "用难过的语气说",
              "shock": "用震惊的语气说", "scared": "用害怕的语气说", "smug": "用得意的语气说",
              "deadpan": "用面无表情、平淡的语气说", "annoyed": "用不耐烦的语气说", "confused": "用困惑的语气说",
              "calm": "用平静温柔的讲解语气说"}
_m = {}


def speakable(t):
    try:
        from sherpa_tts import speakable as s
        return s(t)
    except Exception:
        return t


def model(engine):
    if engine in _m:
        return _m[engine]
    if engine == "cosy":
        d = os.environ.get("COSYVOICE_DIR", "/work/CosyVoice")
        sys.path[:0] = [d, f"{d}/third_party/Matcha-TTS"]
        from cosyvoice.cli.cosyvoice import AutoModel
        _m[engine] = AutoModel(model_dir=os.environ.get("COSYVOICE_MODEL", "/work/models/Fun-CosyVoice3-0.5B"))
    else:
        import torch
        from qwen_tts import Qwen3TTSModel
        try:
            import flash_attn  # noqa: F401
            attn = "flash_attention_2"
        except ImportError:
            attn = "sdpa"
        _m[engine] = Qwen3TTSModel.from_pretrained(os.environ.get("QWEN_TTS_MODEL", "/work/models/Qwen3-TTS-12Hz-1.7B-CustomVoice"),
                                                    device_map="cuda:0", dtype=torch.bfloat16, attn_implementation=attn)
    return _m[engine]


def synth(text, voice, emotion="neutral"):
    v = VOICES[voice]
    m = model(v["engine"])
    instr = EMOTION_ZH.get(emotion, "")
    if v["engine"] == "cosy":
        d = os.environ.get("COSYVOICE_DIR", "/work/CosyVoice")
        prompt = os.path.join(d, v["prompt"])
        if instr:
            gen = m.inference_instruct2(text, f"You are a helpful assistant. {instr}<|endofprompt|>", prompt, stream=False)
        else:
            gen = m.inference_zero_shot(text, f"You are a helpful assistant.<|endofprompt|>{v['prompt_text']}", prompt, stream=False)
        x = np.concatenate([j["tts_speech"].squeeze(0).cpu().numpy() for j in gen])
        return x.astype(np.float32), m.sample_rate
    kw = {"instruct": instr} if instr else {}
    wavs, sr = m.generate_custom_voice(text=text, language="Chinese", speaker=v["speaker"], **kw)
    return np.asarray(wavs[0], dtype=np.float32), sr


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice"); ap.add_argument("--emotion", default="neutral"); ap.add_argument("--text"); ap.add_argument("--out")
    ap.add_argument("--batch"); ap.add_argument("--outdir"); ap.add_argument("--raw", action="store_true", help="skip speakable() front-end")
    a = ap.parse_args()
    if not a.batch:
        x, sr = synth(a.text if a.raw else speakable(a.text), a.voice, a.emotion)
        sf.write(a.out, x, sr, subtype="PCM_16"); return
    jobs = json.load(open(a.batch)); os.makedirs(a.outdir, exist_ok=True)
    import torch
    seen, timing = set(), []
    for j in jobs:
        eng = VOICES[j["voice"]]["engine"]
        if eng not in seen:  # warm-up so RTF excludes load + first-call compilation
            t0 = time.time(); synth("预热一下。", j["voice"]); seen.add(eng)
            print(f"warmup {eng} {time.time()-t0:.1f}s", flush=True)
        text = j["text"] if a.raw or j.get("raw") else speakable(j["text"])
        torch.cuda.synchronize(); t0 = time.time()
        x, sr = synth(text, j["voice"], j.get("emotion", "neutral"))
        torch.cuda.synchronize(); dt = time.time() - t0
        sf.write(f"{a.outdir}/{j['id']}.wav", x, sr, subtype="PCM_16")
        timing.append({"id": j["id"], "voice": j["voice"], "text": text, "synthSec": round(dt, 3), "audioSec": round(len(x) / sr, 3)})
        print(json.dumps(timing[-1], ensure_ascii=False), flush=True)
    timing.append({"peakVramGB": round(torch.cuda.max_memory_allocated() / 2**30, 2)})
    json.dump(timing, open(f"{a.outdir}/timing.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
