# Blender 片场（bpy 无头）

`node os/cli.mjs make <story.json> --stage blender` 把 Shot IR 交给 `scene.py`：卧室/办公室/街道等场景、角色（豆子人、手机人）、表情（眉毛/眼皮/嘴型）、口型、5 种机位、推拉/急推/震屏、景深，全部由几何体在运行时生成，不依赖下载素材，可商用。

```bash
pip install bpy                       # Blender 5.3 的 Python 模块，PyPI 直接装
DIRECTOR_BLENDER_PYTHON=$(which python) DIRECTOR_BLENDER_ENGINE=cycles \
  node os/cli.mjs make os/examples/read-phone.story.json --stage blender --out out/rp-blender
```

`shorts/` 是两条独立短片：`galton.py`（高尔顿板，物理由 `galton_sim.py` 计算）和 `fox.py`（Khronos glTF 样例狐狸，带骨骼动画）。

## 实测（2026-12-11）

| 场景 | 机器 | 设置 | 每帧 |
|---|---|---|---|
| 手机替我回 1080×1920 | 云端 4 核 CPU | Eevee（软件 GL）4 采样，2 进程 | ~16 s |
| 同上 | 同上 | Cycles 8 采样 | 16 s |
| 高尔顿板 540×960 | 同上 | Cycles 16 采样，去掉玻璃 | 4.6 s |
| 高尔顿板 1080×1920 | RTX 3090 | Cycles OptiX 40–128 采样，**每帧单独 render()** | ~8 s（和采样数无关） |

教训：
- 逐帧调用 `bpy.ops.render.render()` 每次都会重新初始化渲染会话。在 GPU 上这是主要开销，3090 被拖到约 8 秒一帧。现在三个脚本都改成用 `frame_change_pre` 回调加一次 `render(animation=True)`，并开启 `use_persistent_data`。
- Bullet 刚体做不出高尔顿板：珠子要么停在钉子上，要么带着横向动量一路滚到边上（标准差是理论值的 4 倍）。改用 70 行 numpy 自写碰撞后，标准差 2.0（理论值 1.87）。
- 云端容器连不上 Poly Haven、ambientCG、Mixamo、Sketchfab。外部素材只能从 GitHub 拿，比如 Khronos glTF-Sample-Assets。
- vast.ai 主机的 apt 源和下载大 wheel 都很慢、容易卡死；`os/gpu/jobs/50-blender-all.sh` 改用 curl 下载 bpy wheel，每条片渲完立刻回传。
