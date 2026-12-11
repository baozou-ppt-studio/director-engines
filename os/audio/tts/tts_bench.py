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
LINES=[
 ("向日葵的种子，为什么排得这么好看？",None),
 ("如果每颗种子都转一个「整齐」的角度，它们会排成直线，留下大片空隙。",None),
 ("自然选的角度是137.5°，也就是黄金角。","自然选的角度是一百三十七点五度也就是黄金角"),
 ("最不整齐的数，排出了最整齐的花。",None),
 ("请用三个字介绍你自己。",None),
 ("完美。用沉默报一下期望薪资。",None),
 ("这段沉默，两万。",None),
 ("等等，你到底是谁？",None),
 ("我也是来面试的。",None),
 ("行长说这笔钱还是要还的，银行不是慈善机构。",None),
 ("今天的AI，明天的PPT，后天的KPI。","今天的ai明天的ppt后天的kpi"),
 ("哎呀，你这人怎么这样啊！",None),
]
def norm(s):
    s=s.lower()
    return re.sub(r"[^一-鿿a-z0-9]","",s)
def cer(r,h):
    r,h=norm(r),norm(h); d=list(range(len(h)+1))
    for i,a in enumerate(r,1):
        p=d[:]; d[0]=i
        for j,b in enumerate(h,1): d[j]=min(p[j]+1,d[j-1]+1,p[j-1]+(a!=b))
    return d[-1]/max(1,len(r))
def f0(x,sr):
    x=x[: sr*4]; fr=int(sr*0.04); vals=[]
    for i in range(0,len(x)-fr,fr//2):
        w=x[i:i+fr]
        if np.sqrt((w**2).mean())<0.02: continue
        c=np.correlate(w,w,'full')[fr-1:]; lo,hi=int(sr/400),int(sr/70)
        k=lo+int(np.argmax(c[lo:hi]))
        if c[k]>0.3*c[0]: vals.append(sr/k)
    return float(np.median(vals)) if vals else 0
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
