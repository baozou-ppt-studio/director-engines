source os/gpu/lib.sh
# Re-emit bench/golden-angle/ScriptAgent outputs with the short-line encoder.
O=/work/out
export DIRECTOR_TTS_MODELS=/work/asr
/work/venv-asr/bin/python os/audio/tts/gpu_bench.py score $O/bench/qwen-front $O/bench/qwen-raw

for d in cosy-front cosy-raw qwen-front qwen-raw; do [ -e $O/bench/$d/detail.json ] && emit $O/bench/$d/detail.json bench/$d.json; done
for d in cosy-front qwen-front; do for f in $O/bench/$d/*.wav; do ffmpeg -loglevel error -y -i $f -c:a libopus -b:a 24k /tmp/x.ogg && emit /tmp/x.ogg bench/$d/$(basename $f .wav).ogg; done; done
for f in $O/ga-*/*.wav; do ffmpeg -loglevel error -y -i $f -c:a libopus -b:a 48k /tmp/x.ogg && emit /tmp/x.ogg ga/$(basename $f .wav).ogg; done
for f in $O/ga-*/timing.json; do emit $f ga/$(basename $(dirname $f))-timing.json; done
[ -e $O/sa/read-phone.json ] && emit $O/sa/read-phone.json sa/read-phone.json
echo done-resend
