#!/usr/bin/env bash
# Download the offline Chinese TTS models used by sherpa_tts.py (~1.1 GB unpacked).
# All files come from github.com/k2-fsa/sherpa-onnx releases, which the cloud
# container can reach (huggingface.co and modelscope.cn are blocked there).
set -euo pipefail
DIR="${DIRECTOR_TTS_MODELS:-$(dirname "$0")/models}"
REL=https://github.com/k2-fsa/sherpa-onnx/releases/download
mkdir -p "$DIR" && cd "$DIR"
get() { # url [extract]
  local f; f=$(basename "$1")
  [ -e "${f%.tar.bz2}" ] && return 0
  for i in 1 2 3 4; do curl -fsSL -C - -o "$f" "$1" && break || sleep $((i * 5)); done
  if [[ $f == *.tar.bz2 ]]; then tar xjf "$f" && rm "$f"; fi
}
get $REL/tts-models/kokoro-multi-lang-v1_1.tar.bz2               # 103 speakers, zh+en
get $REL/tts-models/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia.tar.bz2  # zero-shot cloning
get $REL/tts-models/lexicon-en-us.txt
get $REL/tts-models/matcha-icefall-zh-baker.tar.bz2              # fastest, zh only
get $REL/vocoder-models/vocos-22khz-univ.onnx
get $REL/vocoder-models/vocos_24khz.onnx
[ "${WITH_ASR:-0}" = 1 ] && get $REL/asr-models/sherpa-onnx-paraformer-zh-2024-03-09.tar.bz2  # for tts_bench.py
echo "models in $DIR"
