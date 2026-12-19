# CosyVoice env fix (openai-whisper's sdist needs pkg_resources at build time) + its bench and golden-angle lines.
set -x
uv pip install -q -p /work/venv-cosy "setuptools<70" wheel
uv pip install -q -p /work/venv-cosy --no-build-isolation-package openai-whisper --index-strategy unsafe-best-match -r /work/req-cosy.txt sherpa-onnx soxr 2>&1 | tail -8
T=os/audio/tts; O=/work/out/bench
export DIRECTOR_TTS_MODELS=/work/asr COSYVOICE_DIR=/work/CosyVoice
py=/work/venv-cosy/bin/python
$py $T/gpu_tts.py --batch $O/jobs-cosy.json --outdir $O/cosy-front 2>&1 | grep -vE "Warning|warn" | tail -30
$py $T/gpu_tts.py --batch $O/jobs-cosy.json --outdir $O/cosy-raw --raw 2>&1 | tail -3
/work/venv-asr/bin/python $T/gpu_bench.py score $O/cosy-front $O/cosy-raw
$py $T/gpu_tts.py --batch /work/out/ga-cosy.json --outdir /work/out/ga-cosy 2>&1 | tail -3
