# Environments + model downloads (HF is reachable from the GPU box, not from the cloud container).
set -x
cd /work
export HF_HUB_ENABLE_HF_TRANSFER=1 UV_HTTP_TIMEOUT=300
uv venv -q -p 3.11 /work/venv-hf && uv pip install -q -p /work/venv-hf "huggingface_hub[cli]" hf_transfer
dl() { /work/venv-hf/bin/hf download "$1" --local-dir "/work/models/$2" >/work/dl-$2.log 2>&1; echo "@@ download $1 rc=$? $(du -sh /work/models/$2 | cut -f1)"; }
dl FunAudioLLM/Fun-CosyVoice3-0.5B-2512 Fun-CosyVoice3-0.5B &
dl Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice Qwen3-TTS-12Hz-1.7B-CustomVoice &
dl XD-MU/ScriptAgent ScriptAgent &
# ASR scorer (same Paraformer as the CPU baseline)
mkdir -p /work/asr && (cd /work/asr && curl -fsSL https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-paraformer-zh-2024-03-09.tar.bz2 | tar xj)
uv venv -q -p 3.11 /work/venv-asr && uv pip install -q -p /work/venv-asr sherpa-onnx soundfile soxr numpy
# CosyVoice3
git clone -q --recursive https://github.com/FunAudioLLM/CosyVoice /work/CosyVoice
grep -vE '^(deepspeed|tensorrt|gradio|fastapi|grpcio|tensorboard|uvicorn)' /work/CosyVoice/requirements.txt > /work/req-cosy.txt
uv venv -q -p 3.10 /work/venv-cosy && uv pip install -q -p /work/venv-cosy --index-strategy unsafe-best-match -r /work/req-cosy.txt sherpa-onnx soxr setuptools 2>&1 | tail -5
echo "@@ cosy env rc=$?"
# Qwen3-TTS
uv venv -q -p 3.12 /work/venv-qwen && uv pip install -q -p /work/venv-qwen qwen-tts sherpa-onnx soxr 2>&1 | tail -5
echo "@@ qwen env rc=$?"
# ScriptAgent (Qwen2.5-Omni-7B fine-tune), text-only thinker via transformers
uv venv -q -p 3.11 /work/venv-sa && uv pip install -q -p /work/venv-sa torch "transformers==4.57.1" accelerate soundfile librosa 2>&1 | tail -5
echo "@@ sa env rc=$?"
wait
nvidia-smi --query-gpu=memory.used --format=csv; df -h /work | tail -1
