# 租 GPU 跑作业（vast.ai，只走 console API）

云端容器连不上租来的机器（SSH 主机被网络策略拦），所以反过来：机器自己轮询这个分支，跑 `queue.txt` 里还没跑过的作业，输出和文件都写进容器日志，本地用 `vastai logs` 取回。

```bash
pip install vastai && vastai set api-key "$VAST_API"
vastai create instance <offer_id> --image nvidia/cuda:12.4.1-cudnn-devel-ubuntu22.04 --disk 120 --args bash -c \
  'apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null && curl -fsSL https://raw.githubusercontent.com/baozou-ppt-studio/director-engines/<branch>/os/gpu/agent.sh -o /agent.sh && BRANCH=<branch> exec bash /agent.sh'
# 往 queue.txt 加作业、push；机器 45 秒内拉到并执行
python3 os/gpu/fetch_logs.py <instance_id> out/      # 打印日志，还原 @@F 文件
vastai destroy instance <instance_id> -y               # 用完马上销毁
```

- 每个作业先 `source os/gpu/lib.sh`，用 `emit <file> [name]` 回传文件。vast.ai 日志每行约 480 字符截断、最多取 20,000 行，所以文件按 360 字符一行 base64 发，一次能回传约 5 MB；音频先转 opus。
- 作业的 stdin 是 `/dev/null`（ffmpeg 会吃掉队列）。
- 作业：`10-setup.sh` 建四个 venv（CosyVoice / Qwen3-TTS / ScriptAgent / ASR）并下模型；`20`、`25` 跑 TTS 测试与黄金角旁白；`31`、`32` 跑 ScriptAgent。

2026-12-11 实测：RTX 6000 Ada 48 GB，$0.56–0.65/h；开机到出完所有结果约 35 分钟，总花费约 $0.9。结果见 `os/audio/tts/README.md` 和 `os/examples/read-phone.scriptagent.json`。

## 生图 / 视频（2026-12-11，作业 40–49，`gen.py`）

RTX 4090 48 GB（$0.67/h），diffusers 主干版：
- Z-Image-Turbo（Apache-2.0）896×1600：7 s/张，22.5 GB。FLUX.1-schnell 在 HF 是 gated，租机无 token 下不了。
- LTX-Video 2B（仓库根目录的 diffusers 版）512×896×121 帧：30 s/条，但质量差。
- Wan2.2-TI2V-5B 704×1280×121 帧 文生/图生：约 450 s/条；必须 `vae.enable_tiling()` + `enable_model_cpu_offload()`，否则 VAE 解码在 48 GB 上也 OOM。
- `hf download` 多个 pattern 要各写一个 `--include`。`vastai logs --tail` 超过约 11000 行会超时，回传大文件要分次取。
