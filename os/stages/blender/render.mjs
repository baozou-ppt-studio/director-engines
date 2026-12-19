// Blender stage: Shot IR -> picture.mp4 through headless Blender (bpy).
// The scene is built from primitives in scene.py (no downloaded assets), emoji props are
// rasterised here with Chromium so Blender only sees PNGs. Frames are split across
// worker processes because Eevee on a software GL driver only keeps ~2 cores busy.
//
// Blender binary: DIRECTOR_BLENDER="blender -b -P"   or   DIRECTOR_BLENDER_PYTHON=/path/python (with `pip install bpy`).
// Quality knobs: DIRECTOR_BLENDER_ENGINE=eevee|cycles|workbench, DIRECTOR_BLENDER_SAMPLES, DIRECTOR_BLENDER_WORKERS.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
export const capabilities = JSON.parse(await fs.readFile(path.join(here, "capabilities.json"), "utf8"));

function run(cmd, args, {onLine} = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {stdio: ["ignore", "pipe", "pipe"]});
    let tail = "";
    const eat = (b) => {
      tail = (tail + b).slice(-4000);
      for (const line of String(b).split("\n")) if (line.startsWith("[blender]")) onLine?.(line);
    };
    p.stdout.on("data", eat);
    p.stderr.on("data", eat);
    p.on("close", (code) => code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}\n${tail}`)));
  });
}

async function rasteriseEmoji(shotIr, dir) {
  const glyphs = [...new Set(shotIr.shots.flatMap((s) => (s.props || []).map((p) => p.glyph)))];
  if (!glyphs.length) return {};
  const {chromium} = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage({viewport: {width: 256, height: 256}});
  const out = {};
  await fs.mkdir(dir, {recursive: true});
  for (const [i, g] of glyphs.entries()) {
    await page.setContent(`<html><body style="margin:0;background:transparent"><div id="e" style="width:256px;height:256px;display:flex;align-items:center;justify-content:center;font:200px/1 'Noto Color Emoji'">${g}</div></body></html>`);
    await page.evaluate(async () => { try { await document.fonts.load('200px "Noto Color Emoji"', "😀"); } catch {} });
    const file = path.join(dir, `${i}.png`);
    await page.locator("#e").screenshot({path: file, omitBackground: true});
    out[g] = file;
  }
  await browser.close();
  return out;
}

function blenderCommand(script, job) {
  if (process.env.DIRECTOR_BLENDER) {
    const [bin, ...rest] = process.env.DIRECTOR_BLENDER.split(/\s+/);
    return [bin, [...rest, script, "--", job]];
  }
  return [process.env.DIRECTOR_BLENDER_PYTHON || "python3", ["-W", "ignore", script, job]];
}

export async function shoot(shotIr, {out, scale = 1, onProgress} = {}) {
  const work = path.join(path.dirname(out), "blender");
  const frames = path.join(work, "frames");
  await fs.rm(frames, {recursive: true, force: true});
  await fs.mkdir(frames, {recursive: true});
  const total = Math.round(shotIr.durationSec * shotIr.fps);
  const engine = process.env.DIRECTOR_BLENDER_ENGINE || "eevee";
  const samples = Number(process.env.DIRECTOR_BLENDER_SAMPLES || (engine === "cycles" ? 16 : 4));
  const workers = Math.max(1, Math.min(total, Number(process.env.DIRECTOR_BLENDER_WORKERS || Math.max(1, Math.floor(os.cpus().length / 2)))));
  const emoji = await rasteriseEmoji(shotIr, path.join(work, "emoji"));
  const t0 = Date.now();
  let doneFrames = 0;
  await Promise.all(Array.from({length: workers}, async (_, w) => {
    // interleave frames so every worker gets the same mix of cheap and expensive shots
    const only = [];
    for (let f = w; f < total; f += workers) only.push(f);
    const job = path.join(work, `job-${w}.json`);
    await fs.writeFile(job, JSON.stringify({shot: shotIr, frames, scale, engine, samples, emoji, only}));
    const [cmd, args] = blenderCommand(path.join(here, "scene.py"), job);
    await run(cmd, args, {onLine: (line) => { if (/frame/.test(line)) { doneFrames += 30; onProgress?.(Math.min(total, doneFrames), total); } }});
  }));
  const renderSec = (Date.now() - t0) / 1000;
  const W = Math.round(shotIr.format.width * scale / 2) * 2;
  const H = Math.round(shotIr.format.height * scale / 2) * 2;
  await run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(shotIr.fps), "-i", path.join(frames, "%05d.jpg"),
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", out]);
  await fs.writeFile(path.join(work, "render.json"), JSON.stringify({engine, samples, workers, frames: total, renderSec, secPerFrame: renderSec / total * workers, width: W, height: H}, null, 2));
  return {video: out, frames: total, width: W, height: H, renderSec};
}
