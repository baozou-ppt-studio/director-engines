# Blender stage on GPU: Cycles (OptiX) renders of the Galton short and the read-phone Shot IR.
set -x
export UV_HTTP_TIMEOUT=120
apt-get install -y -qq libegl1 libgl1 libxkbcommon0 libsm6 libxi6 libxrender1 libxxf86vm1 libxfixes3 >/dev/null 2>&1
cd /work && [ -d bl ] || uv venv -q bl --python 3.13
. /work/bl/bin/activate && (timeout 900 uv pip install bpy numpy 2>&1 | tail -3)
python -c "import bpy;print(bpy.app.version_string)"
B=/work/repo/os/stages/blender
mkdir -p /work/out
# 1) Galton board, 128 spp
t0=$(date +%s)
python -W ignore $B/shorts/galton.py --out /work/gal --device gpu --samples 128 2>&1 | grep --line-buffered -E "^\[galton\]"
echo "@@T galton $(( $(date +%s) - t0 ))s"
ffmpeg -y -loglevel error -framerate 30 -i /work/gal/%05d.jpg -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p /work/out/galton.mp4
# 2) read-phone Shot IR through the stage scene, Cycles 64 spp
python - <<'PY'
import json
d="/work/repo/os/stages/blender/examples/read-phone/"
em={g:d+f for g,f in json.load(open(d+"emoji.json")).items()}
json.dump({"shot":json.load(open(d+"shot.json")),"frames":"/work/rp","scale":1,"engine":"cycles","samples":64,"device":"gpu","emoji":em},open("/work/rp.json","w"))
PY
t0=$(date +%s)
python -W ignore $B/scene.py /work/rp.json 2>&1 | grep --line-buffered -E "^\[blender\]"
echo "@@T readphone $(( $(date +%s) - t0 ))s"
ffmpeg -y -loglevel error -framerate 30 -i /work/rp/%05d.jpg -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p /work/out/readphone.mp4
ls -la /work/out; nvidia-smi --query-gpu=name --format=csv,noheader
