// Data loop: platform numbers per published video -> critic weights.
// log.jsonl rows: {"storyId","platform","publishedAt","views","ret2s","ret6s","completion","likes"}
// Each published story keeps its critic parts in feedback/parts/<storyId>.json (written by `make`).
// learn() nudges each weight toward the parts that correlate with retention. Small data, small steps.
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {DEFAULT_WEIGHTS} from "../critic/score.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const LOG = path.join(here, "log.jsonl");
export const PARTS = path.join(here, "parts");
export const WEIGHTS = path.join(here, "weights.json");

export async function record(row) {
  await fs.appendFile(LOG, JSON.stringify({...row, recordedAt: new Date().toISOString()}) + "\n");
}

export async function rememberParts(storyId, score) {
  await fs.mkdir(PARTS, {recursive: true});
  await fs.writeFile(path.join(PARTS, `${storyId}.json`), JSON.stringify(score, null, 2));
}

function corr(xs, ys) {
  const n = xs.length; if (n < 3) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i += 1) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

export async function learn({rate = 0.25, target = "ret6s"} = {}) {
  let rows = [];
  try { rows = (await fs.readFile(LOG, "utf8")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch {}
  const data = [];
  for (const r of rows) {
    try { const s = JSON.parse(await fs.readFile(path.join(PARTS, `${r.storyId}.json`), "utf8")); if (r[target] != null) data.push({parts: s.parts, y: Number(r[target])}); } catch {}
  }
  const weights = {...DEFAULT_WEIGHTS};
  const evidence = {};
  for (const k of Object.keys(weights)) {
    const c = corr(data.map((d) => d.parts[k] ?? 0), data.map((d) => d.y));
    evidence[k] = Number(c.toFixed(3));
    weights[k] = Math.max(0.02, weights[k] * (1 + rate * c));
  }
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(weights)) weights[k] = Number((weights[k] / sum).toFixed(4));
  const result = {updatedAt: new Date().toISOString(), samples: data.length, target, evidence, weights};
  if (data.length >= 3) await fs.writeFile(WEIGHTS, JSON.stringify(result, null, 2));
  return result;
}
