"""ASR round-trip benchmark for sherpa_tts voices: synthesize a fixed Chinese test set,
transcribe it with Paraformer, report character error rate, real-time factor and median F0.
  WITH_ASR=1 ./fetch_models.sh
  python3 tts_bench.py '{"kokoro_3":{"engine":"kokoro","sid":3}}' out/bench
"""
import json, os, re, sys, time
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sherpa_tts as T
import sherpa_onnx
M=f"{T.MODELS}/sherpa-onnx-paraformer-zh-2024-03-09"
rec=sherpa_onnx.OfflineRecognizer.from_paraformer(paraformer=f"{M}/model.int8.onnx",tokens=f"{M}/tokens.txt",num_threads=4)
from bench_set import LINES, norm, cer, f0
configs=json.loads(sys.argv[1]); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
res=[]
for name,v in configs.items():
    T.VOICES[name]=v
    T.engine(v["engine"],4)
    tot_t=tot_d=0; cers=[]; f0s=[]
    for i,(text,ref) in enumerate(LINES):
        t0=time.time(); x,sr=T.synth(text,name,threads=4); dt=time.time()-t0
        f=f"{out}/{name}-{i:02d}.wav"; sf.write(f,x,sr,subtype="PCM_16")
        st=rec.create_stream(); st.accept_waveform(sr,x); rec.decode_stream(st); hyp=st.result.text
        c=cer(ref or text,hyp); cers.append(c); tot_t+=dt; tot_d+=len(x)/sr; f0s.append(f0(x,sr))
        res.append({"cfg":name,"i":i,"text":text,"hyp":hyp,"cer":round(c,3)})
    print(json.dumps({"cfg":name,"engine":v["engine"],"meanCER":round(float(np.mean(cers)),3),"rtf":round(tot_t/tot_d,3),"f0":round(float(np.median(f0s))),"audioSec":round(tot_d,1)},ensure_ascii=False),flush=True)
json.dump(res,open(f"{out}/detail.json","w"),ensure_ascii=False,indent=1)
