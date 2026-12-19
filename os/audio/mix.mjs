// Mixer: dialogue + SFX + music bed with ducking and comedic dropouts.
// Loudness normalization to -14 LUFS (short-form platforms) happens in post via FFmpeg.
import path from "node:path";
import fs from "node:fs/promises";
import {SR, buffer, addInto, readWav, writeWav} from "./synth.mjs";
import {sfx as makeSfx} from "./sfx.mjs";
import {composeScore, renderScore, writeScoreMidi} from "./music.mjs";

export async function mixSoundtrack(shotIr, voices, {dir, musicFile, musicGain = 0.55, duckTo = 0.22, seed = 1}) {
  await fs.mkdir(dir, {recursive: true});
  const total = shotIr.durationSec + 0.6;
  const dialogue = buffer(total), effects = buffer(total);
  for (const d of shotIr.soundtrack.dialogue) {
    const v = voices[d.key];
    if (v) addInto(dialogue, await readWav(v.file), d.startSec, 1);
  }
  for (const s of shotIr.soundtrack.sfx) addInto(effects, makeSfx(s.name), s.atSec, 0.7);

  const m = shotIr.soundtrack.music;
  let music, midiFile = null;
  if (musicFile) {
    const src = await readWav(musicFile);
    music = buffer(total);
    for (let i = 0; i < music.length; i += 1) music[i] = src[i % src.length];
  } else {
    const score = composeScore({mood: m.mood, bpm: m.bpm, durationSec: shotIr.durationSec, seed});
    music = renderScore(score, total);
    midiFile = path.join(dir, "score.mid");
    await writeScoreMidi(midiFile, score);
  }

  // Gain envelope: duck under speech, cut for dropouts, fade at the end.
  const speech = shotIr.soundtrack.dialogue.map((d) => [d.startSec - 0.05, d.startSec + (voices[d.key]?.durationSec ?? d.durationSec) + 0.1]);
  const drops = (m.dropouts || []).map((x) => [x.startSec, x.endSec]);
  const env = new Float32Array(music.length);
  let g = musicGain;
  const atk = 1 - Math.exp(-1 / (0.04 * SR)), rel = 1 - Math.exp(-1 / (0.25 * SR));
  for (let i = 0; i < music.length; i += 1) {
    const t = i / SR;
    let target = musicGain;
    if (speech.some(([a, b]) => t >= a && t <= b)) target = musicGain * duckTo;
    if (drops.some(([a, b]) => t >= a && t <= b)) target = 0;
    g += (target - g) * (target < g ? atk * 3 : rel);
    const fade = Math.min(1, t / 0.3) * Math.min(1, Math.max(0, (total - t) / 0.8));
    env[i] = g * fade;
  }
  for (let i = 0; i < music.length; i += 1) music[i] *= env[i];

  const mix = buffer(total);
  for (let i = 0; i < mix.length; i += 1) {
    const x = dialogue[i] * 1.0 + effects[i] + music[i];
    mix[i] = Math.tanh(x * 1.1) / 1.1; // soft clip
  }
  const files = {mix: path.join(dir, "mix.wav"), dialogue: path.join(dir, "stem-dialogue.wav"), sfx: path.join(dir, "stem-sfx.wav"), music: path.join(dir, "stem-music.wav")};
  await writeWav(files.mix, mix);
  await writeWav(files.dialogue, dialogue);
  await writeWav(files.sfx, effects);
  await writeWav(files.music, music);
  return {...files, midi: midiFile, durationSec: total};
}
