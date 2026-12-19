# Wan2.2-TI2V-5B image-to-video from the Z-Image stills.
O=/work/out/i2v; mkdir -p $O
/work/venv-gen/bin/python os/gpu/gen.py os/gpu/tasks/i2v.json $O 2>&1 | grep -vE "it/s\]|Warning" | tail -20
for f in $O/*.mp4; do ffmpeg -nostdin -loglevel error -y -i $f -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p ${f%.mp4}.s.mp4; emit ${f%.mp4}.s.mp4 i2v/$(basename $f); done
emit $O/timings.json i2v/timings-i2v.json
