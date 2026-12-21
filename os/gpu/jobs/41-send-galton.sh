# Send each render back through the log (≈5 MB window), pausing so the host side can fetch between files.
for n in galton readphone fox; do
  [ -e /work/out/$n.mp4 ] || continue
  ffmpeg -y -loglevel error -i /work/out/$n.mp4 -c:v libx264 -crf 25 -preset slow -maxrate 1.3M -bufsize 2.6M -pix_fmt yuv420p /work/out/$n-s.mp4
  ls -la /work/out/$n-s.mp4; emit /work/out/$n-s.mp4 $n.mp4; echo "@@ sent $n"; sleep 300
done
