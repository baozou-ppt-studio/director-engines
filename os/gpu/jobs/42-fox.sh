# Fox at golden hour: Khronos glTF sample (CC0 model, CC-BY 4.0 rig/animation) in a procedural meadow.
. /work/bl/bin/activate
mkdir -p /work/assets && curl -fsSL -o /work/assets/Fox.glb https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Fox/glTF-Binary/Fox.glb
t0=$(date +%s)
python -W ignore os/stages/blender/shorts/fox.py --glb /work/assets/Fox.glb --out /work/fox --device gpu --samples 96 2>&1 | grep --line-buffered -E "^\[fox\]"
echo "@@T fox $(( $(date +%s) - t0 ))s"
ffmpeg -y -loglevel error -framerate 30 -i /work/fox/%05d.jpg -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p /work/out/fox.mp4; ls -la /work/out
