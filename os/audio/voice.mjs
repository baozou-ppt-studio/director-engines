// Voice providers. Each returns {file, durationSec} per line.
//  babble  : language-free character "voice" (game-style gibberish); always available, cloud-safe.
//  espeak  : espeak-ng (apt install espeak-ng); robotic but intelligible.
//  command : any local TTS, e.g. CosyVoice 3 / Qwen3-TTS on a GPU box:
//            DIRECTOR_TTS_CMD='python tts.py --voice {voice} --text {text} --out {out}'
//  files   : pre-recorded takes in <dir>/<lineId>.wav
// Real TTS durations feed back into the director (voice-first timing), so shots
// are cut to the actual takes instead of estimated reading speed.
import {execFile} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import {SR, buffer, noise, readWav, writeWav, lowpass} from "./synth.mjs";

const exec = promisify(execFile);

const VOICE = {
  straight: {base: 165, type: "saw", formant: 1.0},
  fool: {base: 205, type: "saw", formant: 1.15},
  boss: {base: 110, type: "saw", formant: 0.85},
  schemer: {base: 150, type: "saw", formant: 1.05},
  robot: {base: 190, type: "square", formant: 1.3},
  narrator: {base: 140, type: "saw", formant: 0.95}
};
const EMO = {
  neutral: {pitch: 1, range: 0.12, gain: 0.8}, happy: {pitch: 1.12, range: 0.22, gain: 0.85}, smug: {pitch: 0.98, range: 0.18, gain: 0.8},
  annoyed: {pitch: 0.95, range: 0.08, gain: 0.85}, angry: {pitch: 1.2, range: 0.2, gain: 1.0}, shock: {pitch: 1.35, range: 0.3, gain: 0.95},
  sad: {pitch: 0.85, range: 0.06, gain: 0.65}, confused: {pitch: 1.05, range: 0.25, gain: 0.75}, scared: {pitch: 1.3, range: 0.15, gain: 0.85},
  deadpan: {pitch: 0.9, range: 0.02, gain: 0.7}
};

function hashStr(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// Gibberish synth: one syllable per CJK char (or ~3 latin chars), two-formant vowel
// filter over a glottal saw, pitch contour by emotion and punctuation.
export function babble(text, {archetype = "straight", emotion = "neutral", durationSec, seed = 0}) {
  const v = VOICE[archetype] || VOICE.straight;
  const e = EMO[emotion] || EMO.neutral;
  const chars = [...String(text)];
  const syl = chars.filter((c) => /[㐀-鿿A-Za-z0-9]/.test(c));
  const count = Math.max(1, syl.filter((c) => /[㐀-鿿]/.test(c)).length + Math.ceil(syl.filter((c) => /[A-Za-z0-9]/.test(c)).length / 3));
  const question = /[？?]\s*$/.test(text);
  const out = buffer(durationSec);
  if (!syl.length) return out; // "……" is silence
  const slot = durationSec / count;
  const rnd = noise(hashStr(text) + seed);
  const vowels = [[730, 1090], [270, 2290], [300, 870], [530, 1840], [570, 840]];
  let phase = 0;
  for (let k = 0; k < count; k += 1) {
    const start = k * slot;
    const len = slot * (0.72 + 0.18 * Math.abs(rnd()));
    const [f1, f2] = vowels[Math.floor(Math.abs(rnd()) * vowels.length)];
    const pos = k / Math.max(1, count - 1);
    let contour = 1 + e.range * Math.sin(pos * Math.PI) * 0.6 + e.range * rnd() * 0.5;
    if (question && pos > 0.75) contour *= 1 + (pos - 0.75) * 1.4;
    if (emotion === "sad") contour *= 1 - pos * 0.12;
    const f0 = v.base * e.pitch * contour;
    const i0 = Math.round(start * SR), n = Math.round(len * SR);
    // resonators
    let y1 = 0, y1b = 0, y2 = 0, y2b = 0;
    const res = (f, bw) => { const r = Math.exp(-Math.PI * bw / SR); return {a1: 2 * r * Math.cos(2 * Math.PI * f * v.formant / SR), a2: -r * r, g: 1 - r}; };
    const R1 = res(f1, 90), R2 = res(f2, 120);
    for (let i = 0; i < n && i0 + i < out.length; i += 1) {
      const t = i / SR;
      phase += f0 * (1 + 0.01 * Math.sin(t * 30)) / SR;
      const src = (v.type === "square" ? (phase % 1 < 0.5 ? 1 : -1) : 2 * (phase % 1) - 1) + 0.05 * rnd();
      const o1 = R1.g * src + R1.a1 * y1 + R1.a2 * y1b; y1b = y1; y1 = o1;
      const o2 = R2.g * src + R2.a1 * y2 + R2.a2 * y2b; y2b = y2; y2 = o2;
      const env = Math.min(1, t / 0.015) * Math.min(1, (len - t) / 0.04);
      const sig = v.type === "square" ? src * 0.25 + o1 * 0.6 : o1 * 1.2 + o2 * 0.6;
      out[i0 + i] += sig * env * e.gain * 0.5;
    }
  }
  return archetype === "robot" ? out : lowpass(out, 3800);
}

async function probeDuration(file) {
  const samples = await readWav(file);
  return samples.length / SR;
}

export async function synthLines(lines, {provider = "babble", dir, castById, voiceDir, plannedDuration}) {
  await fs.mkdir(dir, {recursive: true});
  const out = {};
  for (const line of lines) {
    const file = path.join(dir, `${line.key.replace(/[^a-zA-Z0-9_-]/g, "_")}.wav`);
    const member = castById[line.by] || {};
    const silent = !/[\u3400-\u9fffA-Za-z0-9]/.test(line.text);
    if (silent) {
      await writeWav(file, buffer(plannedDuration(line) || 1.2));
    } else if (provider === "files") {
      const src = path.join(voiceDir, `${line.key}.wav`);
      await fs.copyFile(src, file);
    } else if (provider === "espeak") {
      const pitch = {boss: 30, robot: 70, fool: 65, straight: 50, schemer: 45, narrator: 40}[member.archetype] ?? 50;
      await exec("espeak-ng", ["-v", process.env.DIRECTOR_ESPEAK_VOICE || "cmn", "-s", "190", "-p", String(pitch), "-w", file, line.text]);
    } else if (provider === "command") {
      const cmd = process.env.DIRECTOR_TTS_CMD;
      if (!cmd) throw new Error("provider=command needs DIRECTOR_TTS_CMD");
      const voice = member.voice || member.archetype || "default";
      const argv = cmd.split(" ").map((a) => a.replace("{text}", line.text).replace("{out}", file).replace("{voice}", voice).replace("{emotion}", line.emotion || "neutral"));
      await exec(argv[0], argv.slice(1), {maxBuffer: 16 * 1024 * 1024});
    } else {
      const dur = plannedDuration(line);
      await writeWav(file, babble(line.text, {archetype: member.archetype, emotion: line.emotion, durationSec: dur}));
    }
    out[line.key] = {file, durationSec: Number((await probeDuration(file)).toFixed(3))};
  }
  return out;
}
