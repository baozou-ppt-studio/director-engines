# LTX-Video 2B vs Wan2.2-TI2V-5B text-to-video, same prompts, vertical.
O=/work/out/vid; mkdir -p $O
/work/venv-gen/bin/python os/gpu/gen.py os/gpu/tasks/videos.json $O 2>&1 | grep -vE "it/s\]|Warning" | tail -20
for f in $O/*.mp4; do ffmpeg -nostdin -loglevel error -y -i $f -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p ${f%.mp4}.s.mp4; emit ${f%.mp4}.s.mp4 vid/$(basename $f); done
emit $O/timings.json vid/timings-videos.json
