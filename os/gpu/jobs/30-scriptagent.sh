source os/gpu/lib.sh
set -x
mkdir -p /work/out/sa
/work/venv-sa/bin/python os/gpu/sa_run.py os/examples/read-phone.story.json /work/out/sa/read-phone.json 2 2>&1 | grep -v Warning | tail -200
emit /work/out/sa/read-phone.json sa/read-phone.json
