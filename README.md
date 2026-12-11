# Director Engines

`Scene IR -> Engine Adapter`。上层 AI 只生成场景 JSON，不需要了解 GMod Lua。

**新：[Director OS](os/README.md)**：剧本 IR → 打分筛选 → 镜头语法 → 片场（Canvas 云端出片 / GMod）→ 配音配乐字幕，一条命令出成片：`node os/cli.mjs make --brief "省钱"`。

## GMod 快速开始

目标主机默认是 SSH 别名 `amdwsl-zt`，GMod 默认位于：

`D:\SteamLibrary\steamapps\common\GarrysMod\garrysmod`

安装或更新 addon：

```bash
pnpm gmod:remote install
```

安装后需要重启 GMod 或重新载入地图。进入单人游戏后查询状态：

```bash
pnpm gmod:remote status
```

提交场景并自动录制 demo：

```bash
pnpm gmod:remote submit director-engines/examples/shot-ir.sample.json --record demo
```

逐帧渲染并准备编码：

```bash
pnpm gmod:remote submit director-engines/examples/shot-ir.sample.json --record video
```

直接请求 Source `startmovie`（仅在当前 GMod 构建支持时）：

```bash
pnpm gmod:remote submit director-engines/examples/shot-ir.sample.json --record startmovie
```

停止当前任务：

```bash
pnpm gmod:remote stop
```

可通过 `--host` 和 `--gmod-root` 覆盖目标；也可设置 `GMOD_DIRECTOR_HOST`、`GMOD_REMOTE_ROOT`。

## Scene IR

每个 beat 是一个镜头。未写 `startSec` 时，镜头自动首尾相接。

```json
{
  "version": "1.0",
  "sceneId": "scene_001",
  "title": "办公室争执",
  "gmod": {
    "map": "gm_construct",
    "recording": {"mode": "demo", "name": "office_argument", "fps": 30}
  },
  "assets": {
    "actors": {
      "actor_a": {"displayName": "林舟", "model": "models/Humans/Group01/male_07.mdl"}
    },
    "props": {
      "phone": {"model": "models/props_lab/citizenradio.mdl"}
    }
  },
  "beats": [{
    "shotId": "shot_001",
    "durationSec": 6,
    "camera": {
      "preset": "medium",
      "target": "actor_a",
      "movement": "slow_push_in",
      "fov": 65,
      "durationSec": 6
    },
    "actors": [{
      "id": "actor_a",
      "action": "sit",
      "position": {"x": 0, "y": 0, "z": 0, "yaw": 90}
    }],
    "props": [{
      "id": "phone",
      "state": "screen_on",
      "position": {"x": 18, "y": 12, "z": 40}
    }],
    "dialogue": [{
      "atSec": 0.5,
      "durationSec": 2.8,
      "actorId": "actor_a",
      "text": "你真的确定要这么做吗？",
      "audio": "qianwen_director/scene_001/line_001.wav"
    }]
  }]
}
```

### 摄像机

- `preset`: `closeup`、`medium`、`wide`、`over_shoulder`、`low`、`high`
- `movement`: `static`、`slow_push_in`、`pull_out`
- 精确控制可提供 `from`、`to`，结构为 `{x,y,z,pitch,yaw,roll}`
- `target` 指向 actor id；`durationSec` 控制插值时间；`fov` 控制视角

### 人物动作

- 内置动作别名：`idle`、`stand`、`sit`、`walk`、`run`
- `sequence` 可直接指定模型自带的 Source sequence，优先于 `action`
- 同一个 actor id 会被复用，后续镜头可更新位置和动作
- 动作是否存在取决于具体模型；不存在时实体仍会生成，但不会播放该动作

### 对白

- 字符串形式适合镜头开始即显示的单句对白
- 数组形式支持每句的 `atSec`、`durationSec`、`actorId`、字幕和音频
- `audio` 是相对于 `garrysmod/sound` 的路径

### 自定义事件

每个 beat 可提供 `events`：

```json
{"events":[{"atSec":2.5,"type":"custom_effect","payload":{"name":"flash"}}]}
```

未知事件会发送到客户端，便于继续扩展 Lua handler。

## 录制说明

- `none`: 只播放场景。
- `demo`: 调用 `record/stop`，文件写入 `garrysmod` 的 demo 目录，最稳定、方便重放。
- `video`: 在 `PostRender` 中调用 `render.Capture`，按固定帧率写入 `data/qianwen_director/renders/<name>`。
- `startmovie`: 调用 Source 的 `startmovie/endmovie`；实际可用性取决于当前 GMod/Source 构建。

## 本机模式

如果 Node 与 GMod 在同一系统，可设置 `GMOD_DIRECTOR_DATA` 指向 `garrysmod/data/qianwen_director`，然后执行：

```bash
node director-engines/run-engine.mjs --engine gmod --input scene.json --record demo
node director-engines/gmod/control.mjs status
node director-engines/gmod/control.mjs stop
```

## 文件协议

Adapter 会先原子化写入 `data/qianwen_director/jobs/<jobId>.json`，再更新 `control.json`。Addon 每 250ms 读取控制文件，按 timeline 的 `atSec` 执行事件，并将状态写入 `status.json`。
