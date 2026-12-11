# Wan2.2 text-to-video rerun with VAE tiling + offload.
O=/work/out/vidw; mkdir -p $O
/work/venv-gen/bin/python os/gpu/gen.py os/gpu/tasks/videos-wan.json $O 2>&1 | grep -vE "it/s\]|Warning" | tail -20
for f in $O/*.mp4; do ffmpeg -nostdin -loglevel error -y -i $f -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p ${f%.mp4}.s.mp4; emit ${f%.mp4}.s.mp4 vidw/$(basename $f); done
emit $O/timings.json vidw/timings.json
