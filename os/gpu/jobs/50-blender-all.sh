# One job, visible progress, each film sent back as soon as it is rendered (sleep lets the host fetch it).
apt-get install -y -qq libegl1 libgl1 libxkbcommon0 libsm6 libxi6 libxrender1 libxxf86vm1 libxfixes3 >/dev/null 2>&1
cd /work && { [ -d bl ] || uv venv -q bl --python 3.13; } && . /work/bl/bin/activate
python -c "import bpy" 2>/dev/null || {
  url=$(curl -fsSL https://pypi.org/pypi/bpy/5.3.1/json | python3 -c 'import json,sys;print([u["url"] for u in json.load(sys.stdin)["urls"] if "cp313" in u["filename"] and "manylinux" in u["filename"] and "x86_64" in u["filename"]][0])')
  curl -fsSL --retry 5 -o /work/bpy-5.3.1-cp313-cp313-manylinux_2_28_x86_64.whl "$url"
  uv pip install -q /work/bpy-5.3.1-cp313-cp313-manylinux_2_28_x86_64.whl numpy
}
python -c "import bpy;print('@@ bpy', bpy.app.version_string)"
cd /work/repo; B=os/stages/blender; mkdir -p /work/out
send() { ffmpeg -y -loglevel error -framerate 30 -i $2/%05d.jpg -c:v libx264 -crf 25 -preset slow -maxrate 1.3M -bufsize 2.6M -pix_fmt yuv420p /work/out/$1.mp4; ls -la /work/out/$1.mp4; emit /work/out/$1.mp4 $1.mp4; echo "@@ sent $1"; sleep 200; }
t0=$(date +%s); python -u -W ignore $B/shorts/galton.py --out /work/gal --device gpu --samples 64 2>&1 | grep --line-buffered -E "^\[galton\]|GPU|rror"
echo "@@T galton $(( $(date +%s) - t0 ))s"; send galton /work/gal
python - <<'PY'
import json
d="/work/repo/os/stages/blender/examples/read-phone/"
em={g:d+f for g,f in json.load(open(d+"emoji.json")).items()}
json.dump({"shot":json.load(open(d+"shot.json")),"frames":"/work/rp","scale":1,"engine":"cycles","samples":48,"device":"gpu","emoji":em},open("/work/rp.json","w"))
PY
t0=$(date +%s); python -u -W ignore $B/scene.py /work/rp.json 2>&1 | grep --line-buffered -E "^\[blender\]|rror"
echo "@@T readphone $(( $(date +%s) - t0 ))s"; send readphone /work/rp
curl -fsSL -o /work/Fox.glb https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Fox/glTF-Binary/Fox.glb
t0=$(date +%s); python -u -W ignore $B/shorts/fox.py --glb /work/Fox.glb --out /work/fox --device gpu --samples 64 2>&1 | grep --line-buffered -E "^\[fox\]|rror"
echo "@@T fox $(( $(date +%s) - t0 ))s"; send fox /work/fox
