# Director OS：剧本即代码的拍片流水线

一份剧本（Story IR）→ 编译成镜头（Shot IR）→ 分派到片场（Canvas / GMod / 以后的 Blender、UE）→ 后期统一加声音和字幕。片场只负责"画面里发生了什么"，文字和声音一律在后期层处理，所以同一个镜头可以在不同片场各拍一版做对比。

```
brief ──writer──▶ N 个 Story IR ──critic + 片场可拍性──▶ 两两淘汰 ──▶ story.json
story.json ──voice（先配音，按真实时长剪）──▶ director ──▶ shot.json
shot.json ──stage──▶ picture.mp4（Canvas 云端直接出；GMod 导出 Scene IR 到你的主机录）
shot.json ──sound──▶ 对白 + 音效 + 配乐（带 ducking、反转处静音）+ score.mid
picture + mix ──post──▶ ASS 字幕 + -14 LUFS ──▶ final.mp4 + contact.jpg + manifest.json
```

## 快速开始

需要 Node 20+、FFmpeg（带 libass）、Playwright 的 Chromium（云端容器已自带）。

```bash
# 一条命令：写 8 个候选 → 打分 → 选最好的 → 出片
node os/cli.mjs make --brief "省钱" --stage canvas --out out/省钱

# 用写好的剧本出片（推荐：让 Claude/Codex 按 `prompt` 的规则写 Story IR）
node os/cli.mjs make os/examples/interview.story.json --out out/interview

# 8 选 1：Agent 写好 8 个 Story IR 放进一个目录，按裁决文件（或 --judge llm）选出最好的
node os/cli.mjs write --candidates os/examples/read-8pick1 --judge file:os/examples/read-8pick1.decisions.json --out out/read

# 中文配音（离线，CPU）
./os/audio/tts/fetch_models.sh
DIRECTOR_TTS_CMD='python3 os/audio/tts/sherpa_tts.py --voice {voice} --emotion {emotion} --text {text} --out {out}' \
  node os/cli.mjs make os/examples/read-phone.story.json --voice command --out out/read-phone

# 只看打分
node os/cli.mjs score out/*/write/candidates/*.json --stage gmod

# GMod：同一个剧本导出给 qianwen_director addon，录完再回来合声音字幕
node os/cli.mjs make os/examples/interview.story.json --stage gmod --out out/interview-gmod
pnpm gmod:remote submit out/interview-gmod/gmod-scene.json --record video
node os/cli.mjs post out/interview-gmod/shot.json --video <录好的.mp4>

# 数据回流：发布后把 2 秒 / 6 秒留存记回去，攒够 3 条以上就会调整评审权重
node os/cli.mjs feedback add --story ai-interview-three-words --ret2s 0.72 --ret6s 0.41 --completion 0.18
node os/cli.mjs feedback learn
```

测试：`npm test`（含一次 1/4 分辨率的端到端出片），`npm run test:fast` 跳过渲染。

## 各层

| 层 | 文件 | 说明 |
|---|---|---|
| 剧本 IR | `ir/story.mjs` | beat 有 `role`（hook/setup/escalate/turn/payoff/button）和 `tension` 0–10；台词带情绪；beat 可带 prop（emoji）、sfx、reaction、action |
| 编剧 | `writer/` | 有 `ANTHROPIC_API_KEY` 或 `DIRECTOR_LLM_BASE_URL`（OpenAI 兼容，如 LiteLLM）时由模型写 N 个候选并按评审意见改一轮；没有时用三套模板结构（过度执行、得寸进尺、好消息坏消息）。`node os/cli.mjs prompt` 打印给 Agent 的写作规则 |
| 评审 | `critic/` | 8 个维度打分并给出可执行的修改意见：开场钩子、三次升级且严格递增、反转、笑点回扣、时长与字数、两人对手戏和反应、可拍性、和已拍剧本的重复度。`stage-fit` 按片场能力卡判断"拍不拍得出来"；`tournament` 两两淘汰。规则分只能挡掉结构不合格的稿子：实测 8 篇合格稿全挤在 90–100 分，分不出好坏，所以决赛用 `--judge`：`llm`（模型裁判，正反顺序各问一次抵消位置偏差，意见不一致时用规则分）或 `file:decisions.json`（Agent 或人写的裁决，见 `examples/read-8pick1.decisions.json`） |
| 导演 | `director/compile.mjs` | 显式镜头语法：开场不给全景、升级时景别随张力收紧、正反打 + 反应插入、反转处 0.5 秒静场、笑点急推 + 震屏、结尾拉回全景、180° 轴线 |
| 片场 | `stages/*/capabilities.json` | 每个片场一张能力卡（能不能控镜头、有没有表情、跑在哪、能否商用）。Canvas：Chromium 无头逐帧，完全确定，可商用。GMod：编译成现有 Scene IR，时间轴对齐到帧，列出表情/道具等缺口 |
| 声音 | `audio/` | 配音 provider：`babble`（游戏式拟声，云端可用）、`espeak`、`command`（接本地 TTS；`audio/tts/sherpa_tts.py` 是云端 CPU 可跑的中文配音，Kokoro 字错率 3.3%，见 `audio/tts/README.md`；有 GPU 时换成 CosyVoice 3 / Qwen3-TTS）、`files`（真人录音）。先配音再剪辑。音效程序合成；配乐按情绪生成编曲，同时写出 `score.mid`，可以在 GarageBand（garageband-mcp）里换音色再 `--music` 回填 |
| 后期 | `post/compose.mjs` | ASS 字幕（说话人颜色、笑点句放大）、响度 -14 LUFS、AAC 48k、faststart |
| 回流 | `feedback/` | `log.jsonl` 记录平台数据，`learn` 用相关性小步调整评审权重 |

## 片场路线（复用别人的游戏和工具）

| 片场 | 状态 | 跑在哪 | 能否对外商用 |
|---|---|---|---|
| Canvas | ✅ 可出片 | 云端 / 本地 | 可以（程序绘制 + Noto Emoji, OFL） |
| GMod | ✅ 导出 Scene IR，录制走现有 addon | Windows + GMod 主机 | 自用可以；对外要另拿许可 |
| Blender（无头 Cycles） | 下一步：Shot IR → bpy 脚本，复用 `baozou-ppt-studio/creative` 的 Blender 导出 | 云端 CPU | 可以 |
| UE 5.6（Cutscene Agent MCP） | 规划：片场接口按它的 加角色 / 加动画 / 加相机 / 套机位模板 / 截图回看 操作对齐 | GPU 主机 | 看素材 |
| VRChat | 维持现有 OSC 适配器 | 桌面客户端 | 平台条款限制自动化 |

新片场只要实现 `shoot(shotIr, {out}) → {video}` 并放一张 `capabilities.json`，编剧阶段就会自动按它的能力打分。
