#!/usr/bin/env python3
"""Listen-back QC for a rendered short: Paraformer transcribes every voice-over line,
character error rate against the subtitle (digits spelled as Chinese numerals).
  python3 os/stages/remotion/asr_qc.py out/<id>/props.json   (needs WITH_ASR=1 fetch_models.sh)
"""
import json, os, re, sys
import soundfile as sf
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "audio", "tts"))
import sherpa_onnx
import sherpa_tts as T
from bench_set import norm, cer

D = "零一二三四五六七八九"
def int_zh(n):
    if n < 10: return D[n]
    if n < 20: return "十" + (D[n % 10] if n % 10 else "")
    if n < 100: return D[n // 10] + "十" + (D[n % 10] if n % 10 else "")
    if n < 1000:
        r = n % 100
        return D[n // 100] + "百" + ("" if not r else ("零" + D[r] if r < 10 else int_zh(r) if r >= 20 else "一" + int_zh(r)))
    if n < 10000:
        r = n % 1000
        return D[n // 1000] + "千" + ("" if not r else ("零" + int_zh(r) if r < 100 else int_zh(r)))
    return int_zh(n // 10000) + "万" + (int_zh(n % 10000) if n % 10000 else "")
def year_zh(m): return "".join(D[int(c)] for c in m.group(1)) + "年"
def spell(s):
    s = re.sub(r"(\d{4})年", year_zh, s)
    s = re.sub(r"(\d+)\.(\d+)", lambda m: int_zh(int(m.group(1))) + "点" + "".join(D[int(c)] for c in m.group(2)), s)
    return re.sub(r"\d+", lambda m: int_zh(int(m.group(0))), s)

M = f"{T.MODELS}/sherpa-onnx-paraformer-zh-2024-03-09"
rec = sherpa_onnx.OfflineRecognizer.from_paraformer(paraformer=f"{M}/model.int8.onnx", tokens=f"{M}/tokens.txt", num_threads=4)
props = json.load(open(sys.argv[1])); base = os.path.join(os.path.dirname(sys.argv[1]), "public")
rows = []; errs = tot = 0
for l in props["lines"]:
    x, sr = sf.read(os.path.join(base, l["src"]), dtype="float32")
    st = rec.create_stream(); st.accept_waveform(sr, x); rec.decode_stream(st)
    ref = spell(l["text"]); c = cer(ref, st.result.text)
    n = len(norm(ref)); errs += c * n; tot += n
    rows.append({"id": l["id"], "ref": l["text"], "hyp": st.result.text, "cer": round(c, 3)})
out = {"id": props["id"], "cer": round(errs / max(tot, 1), 3), "lines": rows}
json.dump(out, open(os.path.join(os.path.dirname(sys.argv[1]), "asr_qc.json"), "w"), ensure_ascii=False, indent=1)
print(json.dumps({"id": out["id"], "cer": out["cer"], "bad": [r for r in rows if r["cer"] > 0.1]}, ensure_ascii=False, indent=1))
