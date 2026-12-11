"""Run Tencent ScriptAgent (XD-MU/ScriptAgent, Qwen2.5-Omni-7B fine-tune) on a Story IR's dialogue.
  python3 sa_run.py <story.json> <out.json> [samples]"""
import json, sys, time, torch
from transformers import Qwen2_5OmniForConditionalGeneration, Qwen2_5OmniProcessor
P = "/work/models/ScriptAgent"
story = json.load(open(sys.argv[1])); n = int(sys.argv[3]) if len(sys.argv) > 3 else 2
names = {c["id"]: c["name"] for c in story["cast"]}
dialogue = "\n".join(f"{names[l['by']]}：{l['text']}" for b in story["beats"] for l in b.get("lines", []))
prompts = {
    "bare": dialogue,  # what the model card shows: the dialogue alone
    "framed": f"标题：{story['title']}\n一句话：{story['logline']}\n角色：" + "、".join(names.values()) +
              f"\n场景：{story['setting']['id']}\n竖屏 9:16，约 {story['format']['targetSec']} 秒。\n\n对白：\n{dialogue}",
}
t0 = time.time()
model = Qwen2_5OmniForConditionalGeneration.from_pretrained(P, torch_dtype=torch.bfloat16, device_map="cuda", attn_implementation="sdpa")
model.disable_talker()
proc = Qwen2_5OmniProcessor.from_pretrained(P)
print(f"@@ sa loaded in {time.time()-t0:.0f}s vram={torch.cuda.memory_allocated()/2**30:.1f}GB", flush=True)
out = {"dialogue": dialogue, "runs": []}
for k, p in prompts.items():
    for s in range(n):
        msgs = [{"role": "user", "content": [{"type": "text", "text": p}]}]
        text = proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=False)
        inp = proc(text=text, return_tensors="pt").to(model.device)
        t0 = time.time()
        ids = model.generate(**inp, return_audio=False, thinker_max_new_tokens=6144, max_new_tokens=6144, do_sample=True, temperature=0.7, top_p=0.9)
        res = proc.batch_decode(ids[:, inp["input_ids"].shape[1]:], skip_special_tokens=True)[0]
        dt = time.time() - t0; ntok = ids.shape[1] - inp["input_ids"].shape[1]
        out["runs"].append({"prompt": k, "sample": s, "sec": round(dt, 1), "tokens": int(ntok), "text": res})
        print(f"@@ sa {k}#{s} {ntok} tok {dt:.0f}s\n{res[:1500]}\n", flush=True)
out["peakVramGB"] = round(torch.cuda.max_memory_allocated() / 2**30, 1)
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
