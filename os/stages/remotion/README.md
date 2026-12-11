# Remotion 舞台（界面喜剧 / 数字排版科普）

`short/1` JSON → Kokoro 中文配音（sherpa-onnx，CPU）→ 按配音时长排时间轴 → Remotion（React）出 1080×1920 MP4 + 封面，响度 -16 LUFS。

```bash
cd os/stages/remotion && npm install
./os/audio/tts/fetch_models.sh                      # Kokoro 模型（GitHub Releases）
export DIRECTOR_TTS_MODELS=os/audio/tts/models      # 可选 DIRECTOR_FONT_SC=本地 NotoSansSC.ttf
node os/stages/remotion/build.mjs os/examples/remotion/alarm-1-groupchat.short.json --out out/alarm
python3 os/stages/remotion/asr_qc.py out/alarm/props.json   # Paraformer 回听，逐句字错率
```

- 组件：`ChatShort`（群聊/私聊界面、状态栏时钟、震屏、置顶公告）、`ExplainShort`（choice / ladder / compare / fold / record / bars / statement 段落 + 卡拉 OK 字幕）。新段落类型 = 在 `src/ExplainShort.tsx` 加一个组件。
- 时间轴由配音决定：每句实际时长 + 间隔；超过 `targetSec` 时整体提速（上限 1.18×，再快 Kokoro 会吞字）。
- 云端容器连不上 remotion.media，Chrome 用容器自带的 `/opt/pw-browsers/chromium_headless_shell`（`REMOTION_CHROME` 可改）。
- 4 核 CPU：30 秒片子渲染约 30–40 秒，加配音总共约 1 分钟。
- 许可：Remotion 对个人和 ≤3 人公司免费，更大的公司要买 Company License。

一梗八稿与两位评审的完整排名在 `os/examples/remotion/*.drafts.json` / `*.verdict.*.json`。
