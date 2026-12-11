#!/usr/bin/env node
// Director OS · Remotion stage: short/1 JSON -> Chinese voice-over (sherpa-onnx) -> timed props -> MP4.
//   node os/stages/remotion/build.mjs os/examples/remotion/fold-6-guess.short.json --out out/fold-6
// Env: DIRECTOR_TTS_MODELS (Kokoro models, see os/audio/tts/fetch_models.sh),
//      REMOTION_CHROME (Chrome Headless Shell; the cloud container cannot download Remotion's own).
import fs from "node:fs/promises";
import path from "node:path";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {composeScore, renderScore} from "../../audio/music.mjs";
import {sfx} from "../../audio/sfx.mjs";
import {SR, buffer, addInto, tone, noise, writeWav} from "../../audio/synth.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const file = argv.find((a) => a.endsWith(".json"));
const short = JSON.parse(await fs.readFile(file, "utf8"));
const out = path.resolve(opt("--out", `out/${short.id}`));
const pub = path.join(out, "public");
await fs.mkdir(path.join(pub, "vo"), {recursive: true});
const chrome = process.env.REMOTION_CHROME || "/opt/pw-browsers/chromium_headless_shell";
const fps = 30, LEAD = short.leadSec ?? 0.5, TAIL = 1.6, GAP = short.composition === "ChatShort" ? 0.22 : 0.25;

// Noto Sans SC (variable, OFL) so render tabs never fall back to a system CJK font
const font = path.join(pub, "NotoSansSC.ttf");
try { await fs.access(font); } catch {
  const src = process.env.DIRECTOR_FONT_SC;
  if (src) await fs.copyFile(src, font);
  else { const r = await fetch("https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf"); await fs.writeFile(font, Buffer.from(await r.arrayBuffer())); }
}

const lines = short.segments.flatMap((s, si) => s.lines.map((l, li) => ({...l, seg: si, id: `s${si}l${li}`})));

function tts(speed) {
  const job = {voices: short.voices, speed, items: lines.map((l) => ({id: l.id, text: l.say || l.text, voice: l.by, emotion: l.emotion || "neutral", out: path.join(pub, "vo", `${l.id}.wav`)}))};
  return new Promise((resolve, reject) => {
    const p = spawn("python3", [path.join(HERE, "tts_batch.py")], {stdio: ["pipe", "pipe", "inherit"]});
    let buf = ""; p.stdout.on("data", (d) => { buf += d; });
    p.on("close", (c) => (c ? reject(new Error(`tts exit ${c}`)) : resolve(JSON.parse(buf))));
    p.stdin.end(JSON.stringify(job));
  });
}
const layout = (res) => {
  let t = LEAD;
  for (const [i, l] of lines.entries()) { l.start = +t.toFixed(3); l.dur = res[i].durationSec; t += l.dur + GAP + (l.pauseAfter || 0); }
  return t - GAP + TAIL;
};
let speed = 1, res = await tts(speed), total = layout(res);
const target = short.targetSec || 30;
if (total > target + 0.5) { // speak faster rather than cut lines; Kokoro stays clean up to ~1.25x
  const speech = res.reduce((a, r) => a + r.durationSec, 0);
  speed = Math.min(1.18, speech / Math.max(1, speech - (total - target)));
  res = await tts(speed); total = layout(res);
}
const durationSec = +total.toFixed(2);

// segments span from their first line to the next segment's first line
const segments = short.segments.map((s, si) => {
  const own = lines.filter((l) => l.seg === si);
  return {...s, lines: undefined, start: si === 0 ? 0 : own[0].start - 0.15, lineIds: own.map((l) => l.id)};
});
segments.forEach((s, i) => { s.end = i + 1 < segments.length ? segments[i + 1].start : durationSec; });

// sound: score + sfx (extra effects synthesised here)
const EXTRA = {
  tick: () => { const b = buffer(0.05); const n = noise(5); for (let i = 0; i < b.length; i += 1) b[i] = n() * Math.exp(-i / SR * 120) * 0.5; return b; },
  rooster: () => { const b = buffer(1.1); [[0, 0.18, 700, 900], [0.2, 0.18, 800, 1000], [0.4, 0.6, 1000, 650]].forEach(([t, d, f, g]) => addInto(b, tone({freq: f, slideTo: g, dur: d, type: "saw", gain: 0.12, vibrato: 0.02}), t)); return b; }
};
const fx = [];
const fxFile = async (name) => { const f = `sfx-${name}.wav`; await writeWav(path.join(pub, f), (EXTRA[name] || (() => sfx(name)))()); return f; };
for (const l of lines) if (l.sfx) fx.push({src: await fxFile(l.sfx), t: Math.max(0, l.start - 0.08), gain: 0.6});
if (short.composition === "ChatShort") { const pop = await fxFile("pop"); for (const l of lines) fx.push({src: pop, t: l.start - 0.12, gain: 0.35}); }
const score = composeScore({mood: short.music?.mood, bpm: short.music?.bpm, durationSec: durationSec - 1, seed: 7});
const bed = renderScore(score, durationSec);
for (let i = 0; i < bed.length; i += 1) bed[i] *= Math.min(1, (bed.length - i) / (SR * 1.2)); // fade out
await writeWav(path.join(pub, "music.wav"), bed);

const props = {
  id: short.id, title: short.title, durationSec, fps, speed: +speed.toFixed(3),
  music: {src: "music.wav", gain: short.music?.gain ?? 0.3},
  lines: lines.map((l) => ({...l, src: `vo/${l.id}.wav`})), segments, sfx: fx, chat: short.chat || null
};
await fs.writeFile(path.join(out, "props.json"), JSON.stringify(props, null, 1));
console.log(`timeline ${durationSec}s, ${lines.length} lines, tts speed ${props.speed}`);

const {bundle} = await import("@remotion/bundler");
const {renderMedia, renderStill, selectComposition} = await import("@remotion/renderer");
const t0 = Date.now();
const serveUrl = await bundle({entryPoint: path.join(HERE, "src/index.ts"), publicDir: pub});
const composition = await selectComposition({serveUrl, id: short.composition, inputProps: props, browserExecutable: chrome});
const tb = Date.now();
await renderMedia({composition, serveUrl, codec: "h264", crf: 18, inputProps: props, browserExecutable: chrome,
  outputLocation: path.join(out, "raw.mp4"), concurrency: +(process.env.REMOTION_CONCURRENCY || 4),
  onProgress: ({progress}) => { if (process.stdout.isTTY) process.stdout.write(`\r${(progress * 100).toFixed(0)}%`); }});
// loudness to -16 LUFS like the Python shorts engine (platforms re-normalise quiet uploads badly)
await new Promise((ok, no) => spawn("ffmpeg", ["-loglevel", "error", "-y", "-i", path.join(out, "raw.mp4"), "-c:v", "copy", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "192k", path.join(out, `${short.id}.mp4`)], {stdio: "inherit"}).on("close", (c) => (c ? no(new Error("ffmpeg")) : ok())));
await fs.rm(path.join(out, "raw.mp4"));
const coverFrame = Math.round((short.coverSec ?? Math.min(durationSec - 2, lines[Math.min(lines.length - 1, 3)].start + 0.8)) * fps);
await renderStill({composition, serveUrl, inputProps: props, browserExecutable: chrome, frame: coverFrame, output: path.join(out, `${short.id}-cover.jpg`), imageFormat: "jpeg", jpegQuality: 88});
console.log(`bundle ${(tb - t0) / 1000}s, render ${(Date.now() - tb) / 1000}s -> ${out}`);
