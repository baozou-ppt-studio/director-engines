# 离线中文配音（sherpa-onnx，CPU）

`sherpa_tts.py` 把 Director OS 的 `--voice command` 接到三个本地中文 TTS 引擎上，不联网、不要 GPU，云端容器里就能跑。

```bash
./os/audio/tts/fetch_models.sh            # 约 1.1 GB，全部来自 GitHub Releases
pip install sherpa-onnx soundfile soxr
export DIRECTOR_TTS_CMD='python3 os/audio/tts/sherpa_tts.py --voice {voice} --emotion {emotion} --text {text} --out {out}'
node os/cli.mjs make os/examples/read-phone.story.json --voice command --out out/read-phone
```

声音按 cast 的 `voice` 字段选，没有就按 `archetype`。内置：`female`、`male`、`narrator`、`straight`、`fool`、`schemer`、`boss`、`robot`、`matcha`、`zv_news`；用 `--voices my.json`（或 `DIRECTOR_TTS_VOICES`）加自己的，比如零样本克隆一段你自己有权使用的录音：

```json
{"me": {"engine": "zipvoice", "prompt": "/abs/path/me.wav", "prompt_text": "录音里说的原话。"}}
```

## 实测（2026-12-11，4 核 CPU，12 句测试集，Paraformer 回听算字错率）

| 声音 | 引擎 | 字错率（前处理前 → 后） | 实时率 RTF | 备注 |
|---|---|---|---|---|
| kokoro sid 3（女） | Kokoro-82M v1.1-zh | 7.1% → **3.3%** | 0.29 | 默认女声；剩余错误多是 的/得、数/树 这类同音字，听感上不算错 |
| kokoro sid 90（男） | 同上 | 6.3% → **3.9%** | 0.35 | 默认男声 |
| kokoro sid 50 / 60 / 70 | 同上 | 6.3–8.4%（前） | 0.34–0.39 | F0 238 / 118 / 125 Hz |
| matcha zh-baker（女） | Matcha-TTS | 6.9% → 6.8% | **0.06** | 最快，但读不了英文字母（PPT 会变噪音） |
| zipvoice 新闻女声 | ZipVoice-Distill int8 | 8.6% | 0.95 | 零样本克隆，音色跟参考录音走，速度是 Kokoro 的 1/3 |
| zipvoice 男声 | 同上 | 8.1% | 0.76 | 参考录音是讲座男声 |

前处理（`speakable()`，只改念的文字，字幕不变）修掉的是实测里所有引擎都错的三类：

- `137.5°` 不念"度"；`%` 不念。
- 英文缩写 PPT、KPI 被吞掉，改成逐字母念。
- 多音字"还钱 / 要还的"念成 hái，换成同音字"环"；"嗯"在 Kokoro 里念成"呢"，换成"恩"。

`tts_bench.py` 可以复现这张表（先 `WITH_ASR=1 ./fetch_models.sh`）。

## GPU：CosyVoice 3 / Qwen3-TTS（2026-12-11，RTX 6000 Ada）

`gpu_tts.py` 用同样的 `--voice --emotion --text --out` 参数包了两个 GPU 引擎（`cosy_f`、`qwen_f`、`qwen_f2`、`qwen_m`、`qwen_m2`），可以直接接到 `DIRECTOR_TTS_CMD`；`--batch` 批量合成并记时。`gpu_bench.py` 用同一套 12 句和 Paraformer 打分（`bench_set.py` 是两边共用的测试集）。环境与作业脚本见 `os/gpu/`。

| 声音 | 字错率（原文 → 前处理后） | RTF | 峰值显存 |
|---|---|---|---|
| Qwen3-TTS 1.7B CustomVoice · Uncle_Fu（男） | 1.4% → **1.4%** | 1.13 | 4.2 GB |
| Qwen3-TTS 1.7B CustomVoice · Serena（女） | 3.2% → **1.9%** | 1.15 | 4.2 GB |
| Fun-CosyVoice3 0.5B · 仓库自带提示音（女，零样本） | 4.2% → 3.4% | **0.42** | 3.4 GB |

单卡、非流式、没开 vLLM / FlashAttention。Qwen 最准但比实时慢；CosyVoice 快 2.7 倍，适合克隆固定声音。逐句结果在 `results/`。

## 和 CosyVoice 3 / Qwen3-TTS 的关系

这三个是"云端 CPU 能跑"的保底方案。CosyVoice 3 和 Qwen3-TTS 有情感指令和更自然的韵律，但需要 GPU 和 huggingface.co 下载权重，云端容器两样都没有。有 GPU 主机时，写一个同样参数（`--voice --emotion --text --out`）的脚本，把 `DIRECTOR_TTS_CMD` 指过去即可，流水线不用改。
