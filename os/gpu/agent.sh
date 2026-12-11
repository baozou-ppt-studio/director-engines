#!/usr/bin/env bash
# Job runner for a rented GPU box that can only be reached through the vast.ai console API.
# Started as the container command; everything it prints lands in `vastai logs`.
# It polls this branch on GitHub and runs each script listed in os/gpu/queue.txt once, in order.
# Files come back as base64 lines:  @@F <name> <i>/<n> <data>   (see os/gpu/fetch_logs.py)
set -u
REPO=${REPO:-baozou-ppt-studio/director-engines}
BRANCH=${BRANCH:-claude/project-thread-rs2vj7}
export W=/work DONE=/work/.done
mkdir -p $W $DONE
log() { echo "@@ $(date -u +%H:%M:%S) $*"; }
export DEBIAN_FRONTEND=noninteractive
log boot; nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
apt-get update -qq && apt-get install -y -qq git curl ffmpeg sox libsox-dev python3-dev build-essential >/dev/null 2>&1
command -v uv >/dev/null || { curl -LsSf https://astral.sh/uv/install.sh | sh >/dev/null 2>&1; }
export PATH=$HOME/.local/bin:$PATH
git clone -q -b "$BRANCH" "https://github.com/$REPO" $W/repo
emit() { # emit <file> [name]: print a file as base64 chunks
  local f=$1 n=${2:-$(basename "$1")} i=0 tot
  tot=$(( ($(stat -c%s "$f") + 8999) / 9000 ))
  base64 -w0 "$f" | fold -w 12000 | while read -r c || [ -n "$c" ]; do i=$((i+1)); echo "@@F $n $i/$tot $c"; done
}
export -f emit log
last=""
while true; do
  sha=$(curl -fsS "https://api.github.com/repos/$REPO/commits/$BRANCH" | python3 -c 'import json,sys;print(json.load(sys.stdin)["sha"])' 2>/dev/null)
  if [ -n "$sha" ] && [ "$sha" != "$last" ]; then
    (cd $W/repo && git fetch -q origin "$BRANCH" && git reset -q --hard "$sha") && last=$sha && log "at $sha"
    while read -r job; do
      [ -z "$job" ] || [ -e "$DONE/$job" ] && continue
      log "job $job start"; t0=$(date +%s)
      (cd $W/repo && bash "os/gpu/jobs/$job" 2>&1); rc=$?
      touch "$DONE/$job"; log "job $job end rc=$rc sec=$(( $(date +%s) - t0 ))"
    done < <(grep -v '^#' $W/repo/os/gpu/queue.txt)
  fi
  sleep 45
done
