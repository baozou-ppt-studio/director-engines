# 40's --include swallowed model_index.json; fetch the top-level configs only.
for r in "Tongyi-MAI/Z-Image-Turbo zimage" "Wan-AI/Wan2.2-TI2V-5B-Diffusers wan22-5b" "Lightricks/LTX-Video ltx"; do
  set -- $r; /work/venv-hf/bin/hf download $1 model_index.json --local-dir /work/models/$2 >/dev/null 2>&1; echo "@@ $2 $(ls /work/models/$2 | tr '\n' ' ')"
done
