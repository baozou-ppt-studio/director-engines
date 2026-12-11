# diffusers env + Z-Image-Turbo / Wan2.2-TI2V-5B / LTX-Video weights (diffusers folders only).
cd /work
export HF_HUB_ENABLE_HF_TRANSFER=1 UV_HTTP_TIMEOUT=300
uv venv -q -p 3.11 /work/venv-hf && uv pip install -q -p /work/venv-hf "huggingface_hub[cli]" hf_transfer
D="--include model_index.json scheduler/* text_encoder/* text_encoder_2/* tokenizer/* tokenizer_2/* transformer/* vae/* image_encoder/* image_processor/*"
dl() { /work/venv-hf/bin/hf download "$1" $D --local-dir "/work/models/$2" >/work/dl-$2.log 2>&1; echo "@@ download $1 rc=$? $(du -sh /work/models/$2 | cut -f1)"; tail -2 /work/dl-$2.log; }
dl Tongyi-MAI/Z-Image-Turbo zimage &
dl Wan-AI/Wan2.2-TI2V-5B-Diffusers wan22-5b &
dl Lightricks/LTX-Video ltx &
uv venv -q -p 3.11 /work/venv-gen && uv pip install -q -p /work/venv-gen torch torchvision git+https://github.com/huggingface/diffusers transformers accelerate sentencepiece protobuf ftfy imageio imageio-ffmpeg opencv-python-headless 2>&1 | tail -5
/work/venv-gen/bin/python -c "import torch,diffusers,transformers;print('@@ gen env', torch.__version__, diffusers.__version__, transformers.__version__, torch.cuda.is_available())"
wait
df -h /work | tail -1
