# Wan2.2 image-to-video from the code-painted frames (code draws, the model animates).
O=/work/out/i2vc; mkdir -p $O
/work/venv-gen/bin/python os/gpu/gen.py os/gpu/tasks/i2v-code.json $O 2>&1 | grep -vE "it/s\]|Warning" | tail -20
for f in $O/*.mp4; do ffmpeg -nostdin -loglevel error -y -i $f -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p ${f%.mp4}.s.mp4; emit ${f%.mp4}.s.mp4 i2vc/$(basename $f); done
emit $O/timings.json i2vc/timings.json
