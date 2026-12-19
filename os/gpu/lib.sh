# Sourced by every job: emit <file> [name] prints a file as 360-char base64 log lines (vast.ai cuts lines near 480).
emit() {
  local f=$1 n=${2:-$(basename "$1")} i=0 tot
  tot=$(( ($(stat -c%s "$f") + 269) / 270 ))
  base64 -w360 "$f" | while read -r c || [ -n "$c" ]; do i=$((i+1)); echo "@@F $n $i/$tot $c"; done
}
