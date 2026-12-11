source os/gpu/lib.sh
set -x
mkdir -p /work/out/sa
/work/venv-sa/bin/python os/gpu/sa_run.py os/examples/read-phone.story.json /work/out/sa/read-phone-full.json 2 2>&1 | grep -vE "Warning|Loading checkpoint" | tail -300
emit /work/out/sa/read-phone-full.json sa/read-phone-full.json
