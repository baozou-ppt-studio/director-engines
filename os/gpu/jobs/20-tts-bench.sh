source os/gpu/lib.sh
set -x
T=os/audio/tts; O=/work/out/bench; mkdir -p $O
export DIRECTOR_TTS_MODELS=/work/asr COSYVOICE_DIR=/work/CosyVoice
/work/venv-asr/bin/python $T/gpu_bench.py jobs cosy_f $O/jobs-cosy.json
/work/venv-asr/bin/python $T/gpu_bench.py jobs qwen_f,qwen_m $O/jobs-qwen.json
python3 - <<'PY'
import json
# golden-angle narration, captions of shorts/batch1/01-golden-angle
L=["向日葵的种子，为什么排得这么好看？","如果每颗种子都转一个「整齐」的角度，它们会排成直线，留下大片空隙。","自然选的角度是137.5°，也就是黄金角。","它和任何简单的分数都离得最远，所以新种子永远落在旧种子的空隙里。","最不整齐的数，排出了最整齐的花。"]
V=[("cosy_f","neutral"),("qwen_f","neutral"),("qwen_m","neutral"),("qwen_f","calm"),("qwen_m","calm")]
json.dump([{"id":f"ga-{v}-{e}-{i}","voice":v,"emotion":e,"text":t} for v,e in V for i,t in enumerate(L)],open("/work/out/ga-jobs.json","w"),ensure_ascii=False)
PY
for v in cosy qwen; do
  py=/work/venv-$v/bin/python
  $py $T/gpu_tts.py --batch $O/jobs-$v.json --outdir $O/$v-front 2>&1 | grep -vE "Warning|warn" | tail -40
  $py $T/gpu_tts.py --batch $O/jobs-$v.json --outdir $O/$v-raw --raw 2>&1 | tail -3
done
/work/venv-asr/bin/python $T/gpu_bench.py score $O/cosy-front $O/cosy-raw $O/qwen-front $O/qwen-raw
for d in cosy-front cosy-raw qwen-front qwen-raw; do emit $O/$d/detail.json bench/$d.json; done
for d in cosy-front qwen-front; do for f in $O/$d/*.wav; do ffmpeg -loglevel error -y -i $f -c:a libopus -b:a 40k /tmp/x.ogg && emit /tmp/x.ogg bench/$d/$(basename $f .wav).ogg; done; done
# golden angle lines, split per engine so each venv loads once
python3 -c "import json;j=json.load(open('/work/out/ga-jobs.json'));[json.dump([x for x in j if x['voice'].startswith(e)],open(f'/work/out/ga-{e}.json','w'),ensure_ascii=False) for e in ('cosy','qwen')]"
for v in cosy qwen; do /work/venv-$v/bin/python $T/gpu_tts.py --batch /work/out/ga-$v.json --outdir /work/out/ga-$v 2>&1 | tail -2; done
for f in /work/out/ga-*/*.wav; do ffmpeg -loglevel error -y -i $f -c:a libopus -b:a 64k /tmp/x.ogg && emit /tmp/x.ogg ga/$(basename $f .wav).ogg; done
