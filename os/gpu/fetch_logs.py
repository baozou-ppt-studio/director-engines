"""Pull `vastai logs` for an instance and rebuild the files the agent emitted.
  python3 os/gpu/fetch_logs.py <instance_id> <outdir>
Prints the non-file log lines; writes each @@F file into outdir once all its chunks arrived."""
import base64, collections, os, subprocess, sys
iid, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
txt = subprocess.run(["vastai", "logs", iid, "--tail", "20000"], capture_output=True, text=True).stdout
parts = collections.defaultdict(dict)  # (name, n) -> {i: data}; later sends of the same file win
for ln in txt.splitlines():
    if ln.startswith("@@F "):
        try:
            _, name, pos, data = ln.split(" ", 3); i, n = map(int, pos.split("/"))
        except ValueError:
            continue
        if i == 1:
            parts.pop((name, n), None)
        parts[(name, n)][i] = data
    else:
        print(ln)
done = set()
for (name, n), ch in reversed(list(parts.items())):
    if name in done or len(ch) != n:
        continue
    try:
        blob = base64.b64decode("".join(ch[i] for i in sorted(ch)), validate=True)
    except Exception:
        continue
    p = os.path.join(out, name); os.makedirs(os.path.dirname(p) or ".", exist_ok=True)
    open(p, "wb").write(blob); done.add(name)
    print(f"## got {name} ({len(blob)} B)", file=sys.stderr)
for name in {k[0] for k in parts} - done:
    print(f"## missing {name}", file=sys.stderr)
