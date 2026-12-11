"""Score GPU TTS output with the same 12-line set and Paraformer ASR as tts_bench.py.
  python3 gpu_bench.py jobs  <voices,comma> <jobs.json>     # write the synthesis job list
  python3 gpu_bench.py score <dir> [<dir>...]                # CER / RTF / F0 per voice from wavs + timing.json
"""
import collections, json, os, sys
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bench_set import LINES, cer, f0

if sys.argv[1] == "jobs":
    voices = sys.argv[2].split(",")
    json.dump([{"id": f"{v}-{i:02d}", "voice": v, "text": t} for v in voices for i, (t, _) in enumerate(LINES)],
              open(sys.argv[3], "w"), ensure_ascii=False)
    sys.exit()
import sherpa_onnx
M = os.path.join(os.environ.get("DIRECTOR_TTS_MODELS", os.path.join(os.path.dirname(__file__), "models")), "sherpa-onnx-paraformer-zh-2024-03-09")
rec = sherpa_onnx.OfflineRecognizer.from_paraformer(paraformer=f"{M}/model.int8.onnx", tokens=f"{M}/tokens.txt", num_threads=4)
for d in sys.argv[2:]:
    rows = [r for r in json.load(open(f"{d}/timing.json")) if "id" in r]
    by = collections.defaultdict(list)
    for r in rows:
        i = int(r["id"].rsplit("-", 1)[1]); text, ref = LINES[i]
        x, sr = sf.read(f"{d}/{r['id']}.wav", dtype="float32")
        if sr != 16000:
            import soxr; x16 = soxr.resample(x, sr, 16000)
        else:
            x16 = x
        st = rec.create_stream(); st.accept_waveform(16000, x16); rec.decode_stream(st); hyp = st.result.text
        c = cer(ref or text, hyp); r.update(hyp=hyp, cer=round(c, 3), f0=round(f0(x, sr)))
        by[r["voice"]].append(r)
    for v, rs in by.items():
        print(json.dumps({"dir": os.path.basename(d), "cfg": v, "meanCER": round(float(np.mean([r["cer"] for r in rs])), 3),
                          "rtf": round(sum(r["synthSec"] for r in rs) / sum(r["audioSec"] for r in rs), 3),
                          "f0": round(float(np.median([r["f0"] for r in rs]))), "audioSec": round(sum(r["audioSec"] for r in rs), 1)}, ensure_ascii=False))
    json.dump(rows, open(f"{d}/detail.json", "w"), ensure_ascii=False, indent=1)
