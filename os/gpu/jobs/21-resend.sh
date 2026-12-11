# Re-emit bench/golden-angle/ScriptAgent outputs with the short-line encoder.
O=/work/out
for d in cosy-front cosy-raw qwen-front qwen-raw; do [ -e $O/bench/$d/detail.json ] && emit $O/bench/$d/detail.json bench/$d.json; done
for d in cosy-front qwen-front; do for f in $O/bench/$d/*.wav; do ffmpeg -loglevel error -y -i $f -c:a libopus -b:a 32k /tmp/x.ogg && emit /tmp/x.ogg bench/$d/$(basename $f .wav).ogg; done; done
for f in $O/ga-*/*.wav; do ffmpeg -loglevel error -y -i $f -c:a libopus -b:a 64k /tmp/x.ogg && emit /tmp/x.ogg ga/$(basename $f .wav).ogg; done
for f in $O/ga-*/timing.json; do emit $f ga/$(basename $(dirname $f))-timing.json; done
[ -e $O/sa/read-phone.json ] && emit $O/sa/read-phone.json sa/read-phone.json
echo done-resend
