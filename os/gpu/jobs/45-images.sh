# Z-Image-Turbo stills (also the source images for the code-drawing shorts).
O=/work/out/gen; mkdir -p $O
/work/venv-gen/bin/python os/gpu/gen.py os/gpu/tasks/images.json $O 2>&1 | grep -vE "it/s\]|Warning" | tail -20
for f in $O/img-*.png; do ffmpeg -nostdin -loglevel error -y -i $f -q:v 2 ${f%.png}.jpg; emit ${f%.png}.jpg gen/$(basename ${f%.png}).jpg; done
cp $O/timings.json $O/timings-images.json; emit $O/timings-images.json gen/timings-images.json
