source os/gpu/lib.sh
set -x
uv pip install -q -p /work/venv-sa pillow torchvision 2>&1 | tail -3
mkdir -p /work/out/sa
/work/venv-sa/bin/python os/gpu/sa_run.py os/examples/read-phone.story.json /work/out/sa/read-phone.json 2 2>&1 | grep -vE "Warning|Loading checkpoint" | tail -300
emit /work/out/sa/read-phone.json sa/read-phone.json
