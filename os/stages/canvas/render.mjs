// Canvas stage, Node side: drives headless Chromium frame by frame and pipes JPEG
// frames into FFmpeg. Deterministic: frame i is a pure function of (Shot IR, i).
import {spawn} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export const capabilities = JSON.parse(await fs.readFile(path.join(here, "capabilities.json"), "utf8"));

function loadPlaywright() {
  try { return require("playwright"); } catch {
    throw new Error("canvas stage needs playwright (npm i playwright, or a global install on NODE_PATH)");
  }
}

export async function shoot(shotIr, {out, scale = 1, quality = 0.9, onProgress} = {}) {
  const {chromium} = loadPlaywright();
  const ir = {...shotIr, format: {...shotIr.format, width: Math.round(shotIr.format.width * scale / 2) * 2, height: Math.round(shotIr.format.height * scale / 2) * 2}};
  await fs.mkdir(path.dirname(out), {recursive: true});
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#000"><canvas id="c"></canvas></body></html>`);
  await page.addScriptTag({content: await fs.readFile(path.join(here, "scene.js"), "utf8")});
  // make sure the emoji font is loaded before frame 0
  await page.evaluate(async () => { try { await document.fonts.load('48px "Noto Color Emoji"', "😀"); } catch {} });
  const total = await page.evaluate((data) => window.DirectorCanvas.init(data, document.getElementById("c")), ir);

  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(ir.fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(ir.fps), out], {stdio: ["pipe", "inherit", "inherit"]});
  const done = new Promise((resolve, reject) => ff.on("close", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));

  const batch = 8;
  for (let i = 0; i < total; i += batch) {
    const frames = await page.evaluate(({start, count, q}) => {
      const c = document.getElementById("c");
      const out = [];
      for (let k = start; k < start + count; k += 1) { window.DirectorCanvas.renderFrame(k); out.push(c.toDataURL("image/jpeg", q).split(",")[1]); }
      return out;
    }, {start: i, count: Math.min(batch, total - i), q: quality});
    for (const b64 of frames) {
      if (!ff.stdin.write(Buffer.from(b64, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
    }
    onProgress?.(Math.min(total, i + batch), total);
  }
  ff.stdin.end();
  await done;
  await browser.close();
  return {stage: "canvas", video: out, frames: total, width: ir.format.width, height: ir.format.height, fps: ir.fps};
}

// Single still for contact sheets / review.
export async function still(shotIr, {out, atSec, scale = 0.5}) {
  const {chromium} = loadPlaywright();
  const ir = {...shotIr, format: {...shotIr.format, width: Math.round(shotIr.format.width * scale), height: Math.round(shotIr.format.height * scale)}};
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage();
  await page.setContent(`<canvas id="c"></canvas>`);
  await page.addScriptTag({content: await fs.readFile(path.join(here, "scene.js"), "utf8")});
  await page.evaluate(async () => { try { await document.fonts.load('48px "Noto Color Emoji"', "😀"); } catch {} });
  await page.evaluate((data) => window.DirectorCanvas.init(data, document.getElementById("c")), ir);
  const b64 = await page.evaluate((f) => { window.DirectorCanvas.renderFrame(f); return document.getElementById("c").toDataURL("image/png").split(",")[1]; }, Math.round(atSec * ir.fps));
  await fs.writeFile(out, Buffer.from(b64, "base64"));
  await browser.close();
  return out;
}
