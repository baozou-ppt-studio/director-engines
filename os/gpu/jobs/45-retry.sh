# uv stalled twice on the ~400 MB bpy wheel on vast hosts: fetch it with curl (resumable), then rerun 40 and 42.
. /work/bl/bin/activate
python -c "import bpy" 2>/dev/null || {
  url=$(curl -fsSL https://pypi.org/pypi/bpy/5.3.1/json | python3 -c 'import json,sys;print([u["url"] for u in json.load(sys.stdin)["urls"] if "cp313" in u["filename"] and "manylinux" in u["filename"] and "x86_64" in u["filename"]][0])')
  echo "@@ wheel $url"; cd /work
  for i in 1 2 3 4 5; do curl -fL -C - --retry 3 -o bpy.whl.part "$url" -sS -w '@@ curl %{http_code} %{size_download} %{speed_download}\n' && break; done
  mv bpy.whl.part "$(basename "$url")" && uv pip install "/work/$(basename "$url")" numpy 2>&1 | tail -2; cd /work/repo
}
python -c "import bpy;print('@@ bpy', bpy.app.version_string)"
sed -i '/uv pip install bpy/d' os/gpu/jobs/40-blender.sh
source os/gpu/jobs/40-blender.sh; cd /work/repo; source os/gpu/jobs/42-fox.sh
