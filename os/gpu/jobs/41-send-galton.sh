ffmpeg -y -loglevel error -i /work/out/galton.mp4 -c:v libx264 -crf 27 -preset slow -pix_fmt yuv420p /work/out/galton-s.mp4; ls -la /work/out/galton-s.mp4
emit /work/out/galton-s.mp4 galton.mp4
