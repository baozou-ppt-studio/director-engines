"""Pull `vastai logs` for an instance and rebuild the files the agent emitted.
  python3 os/gpu/fetch_logs.py <instance_id> <outdir>
Prints the non-file log lines; writes each @@F file into outdir once all its chunks arrived."""
import base64, collections, os, subprocess, sys
iid, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
txt = subprocess.run(["vastai", "logs", iid, "--tail", "1000000"], capture_output=True, text=True).stdout
parts = collections.defaultdict(dict); tot = {}
for ln in txt.splitlines():
    if ln.startswith("@@F "):
        try:
            _, name, pos, data = ln.split(" ", 3); i, n = map(int, pos.split("/"))
        except ValueError:
            continue
        parts[name][i] = data; tot[name] = n
    else:
        print(ln)
for name, ch in parts.items():
    if len(ch) == tot[name]:
        p = os.path.join(out, name); os.makedirs(os.path.dirname(p) or ".", exist_ok=True)
        open(p, "wb").write(base64.b64decode("".join(ch[i] for i in sorted(ch))))
        print(f"## got {name} ({os.path.getsize(p)} B)", file=sys.stderr)
    else:
        print(f"## partial {name} {len(ch)}/{tot[name]}", file=sys.stderr)
