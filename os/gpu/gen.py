"""Open-model image/video generation on the rented box: one pipeline per kind, tasks from a JSON list.
  python gen.py tasks.json outdir      # task: {kind: zimage|wan|wan_i2v|ltx, name, prompt, ...}
Writes <name>.png / <name>.mp4 plus timings.json (seconds per task, peak VRAM)."""
import json, os, sys, time, traceback
import torch
from diffusers.utils import export_to_video, load_image

tasks, out = json.load(open(sys.argv[1])), sys.argv[2]
os.makedirs(out, exist_ok=True)
M = os.environ.get("MODELS", "/work/models")
NEG = "色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，整体发灰，最差质量，低质量，JPEG压缩残留，丑陋的，残缺的，多余的手指，画得不好的手部，画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，静止不动的画面，杂乱的背景，三条腿，背景人很多，倒着走"
pipes, log = {}, []


def pipe(kind):
    if kind in pipes:
        return pipes[kind]
    for k in list(pipes):
        del pipes[k]
    torch.cuda.empty_cache()
    if kind == "zimage":
        from diffusers import ZImagePipeline
        p = ZImagePipeline.from_pretrained(f"{M}/zimage", torch_dtype=torch.bfloat16)
    elif kind in ("wan", "wan_i2v"):
        from diffusers import AutoencoderKLWan, WanPipeline, WanImageToVideoPipeline
        vae = AutoencoderKLWan.from_pretrained(f"{M}/wan22-5b", subfolder="vae", torch_dtype=torch.float32)
        cls = WanPipeline if kind == "wan" else WanImageToVideoPipeline
        p = cls.from_pretrained(f"{M}/wan22-5b", vae=vae, torch_dtype=torch.bfloat16)
    elif kind == "ltx":
        from diffusers import LTXPipeline
        p = LTXPipeline.from_pretrained(f"{M}/ltx", torch_dtype=torch.bfloat16)
    if kind.startswith("wan"):  # 704x1280x121 fp32 VAE decode OOMs a 48 GB card: tile it and offload idle parts
        try:
            p.vae.enable_tiling()
        except Exception as e:
            print("@@ no vae tiling", e)
        p.enable_model_cpu_offload()
    else:
        p.enable_model_cpu_offload() if os.environ.get("OFFLOAD") else p.to("cuda")
    pipes[kind] = p
    return p


for t in tasks:
    k, name = t["kind"], t["name"]
    rec = dict(name=name, kind=k)
    try:
        t0 = time.time(); p = pipe(k); rec["load_s"] = round(time.time() - t0, 1)
        torch.cuda.reset_peak_memory_stats(); t0 = time.time()
        g = torch.Generator("cuda").manual_seed(t.get("seed", 42))
        if k == "zimage":
            im = p(prompt=t["prompt"], width=t.get("w", 768), height=t.get("h", 1344), num_inference_steps=t.get("steps", 9),
                   guidance_scale=0.0, generator=g).images[0]
            im.save(f"{out}/{name}.png")
        else:
            kw = dict(prompt=t["prompt"], width=t["w"], height=t["h"], num_frames=t["frames"],
                      num_inference_steps=t.get("steps", 40), generator=g)
            if k.startswith("wan"):
                kw.update(negative_prompt=NEG, guidance_scale=t.get("cfg", 5.0))
                if k == "wan_i2v":
                    kw["image"] = load_image(t["image"]).resize((t["w"], t["h"]))
            else:
                kw.update(negative_prompt="worst quality, inconsistent motion, blurry, jittery, distorted", guidance_scale=t.get("cfg", 3.0))
            frames = p(**kw).frames[0]
            export_to_video(frames, f"{out}/{name}.mp4", fps=t.get("fps", 24))
        rec.update(gen_s=round(time.time() - t0, 1), vram_gb=round(torch.cuda.max_memory_allocated() / 2**30, 1), ok=True)
    except Exception as e:
        traceback.print_exc(); rec.update(ok=False, err=repr(e)[:300])
    print("@@ task", json.dumps(rec), flush=True)
    log.append(rec)
    json.dump(log, open(f"{out}/timings.json", "w"), indent=1)
