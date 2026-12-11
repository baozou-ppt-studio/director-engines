// Score generator: mood -> arrangement (bass, chords, plucked melody, drums).
// The same score is written as MIDI (open in GarageBand via garageband-mcp, or any DAW)
// and rendered by the built-in synth so the cloud pipeline always has a bed.
import {SR, buffer, addInto, tone, noise, lowpass, midiToHz, writeMidi} from "./synth.mjs";

const MOODS = {
  "bouncy-comic": {key: 60, scale: [0, 2, 4, 5, 7, 9, 11], prog: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [5, 9, 12]], swing: 0.0, bass: "saw", lead: "tri"},
  "corporate-comic": {key: 62, scale: [0, 2, 4, 7, 9], prog: [[0, 4, 7, 11], [-3, 0, 4, 7], [5, 9, 12, 16], [7, 11, 14, 17]], swing: 0.0, bass: "sine", lead: "sine"},
  "tense": {key: 57, scale: [0, 2, 3, 5, 7, 8, 11], prog: [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-1, 2, 5]], swing: 0, bass: "saw", lead: "square"},
  "sad-comic": {key: 57, scale: [0, 2, 3, 5, 7, 8, 10], prog: [[0, 3, 7], [-4, 0, 3], [-7, -3, 0], [-5, -1, 2]], swing: 0.1, bass: "tri", lead: "tri"}
};

function rnd(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

export function composeScore({mood = "bouncy-comic", bpm = 116, durationSec, seed = 1, endSting = true}) {
  const m = MOODS[mood] || MOODS["bouncy-comic"];
  const beatSec = 60 / bpm;
  const beats = Math.ceil(durationSec / beatSec);
  const r = rnd(seed);
  const tracks = {bass: [], chords: [], lead: [], kick: [], snare: [], hat: []};
  const motif = Array.from({length: 8}, () => m.scale[Math.floor(r() * m.scale.length)] + (r() < 0.3 ? 12 : 0));
  for (let b = 0; b < beats; b += 1) {
    const bar = Math.floor(b / 4), inBar = b % 4;
    const chord = m.prog[bar % m.prog.length];
    const root = m.key + chord[0];
    tracks.bass.push({t: b, dur: 0.45, midi: root - 24 + (inBar === 2 ? 7 : 0), vel: inBar === 0 ? 110 : 85});
    if (inBar === 0) for (const n of chord) tracks.chords.push({t: b, dur: 3.8, midi: m.key + n, vel: 55});
    // offbeat plucks
    tracks.lead.push({t: b + 0.5, dur: 0.22, midi: m.key + 12 + motif[(b * 2 + 1) % motif.length], vel: 70});
    if (bar % 2 === 1 && inBar === 3) tracks.lead.push({t: b, dur: 0.2, midi: m.key + 12 + motif[(b + 3) % motif.length], vel: 75});
    if (inBar === 0 || inBar === 2) tracks.kick.push({t: b, dur: 0.2, midi: 36, vel: 110});
    if (inBar === 1 || inBar === 3) tracks.snare.push({t: b, dur: 0.2, midi: 38, vel: 95});
    tracks.hat.push({t: b, dur: 0.1, midi: 42, vel: 60}, {t: b + 0.5, dur: 0.1, midi: 42, vel: 45});
  }
  if (endSting) {
    const last = beats;
    for (const n of [0, 4, 7, 12]) tracks.chords.push({t: last, dur: 2, midi: m.key + n, vel: 90});
  }
  return {mood, bpm, beatSec, beats, tracks, lead: m.lead, bass: m.bass};
}

export async function writeScoreMidi(file, score) {
  await writeMidi(file, {
    bpm: score.bpm,
    tracks: [
      {name: "Bass", channel: 0, program: 33, notes: score.tracks.bass},
      {name: "Chords", channel: 1, program: 4, notes: score.tracks.chords},
      {name: "Lead", channel: 2, program: 12, notes: score.tracks.lead},
      {name: "Drums", channel: 9, program: 0, notes: [...score.tracks.kick, ...score.tracks.snare, ...score.tracks.hat]}
    ]
  });
}

export function renderScore(score, totalSec) {
  const out = buffer(totalSec);
  const at = (t) => t * score.beatSec;
  for (const n of score.tracks.bass) addInto(out, lowpass(tone({freq: midiToHz(n.midi), dur: n.dur * score.beatSec, type: score.bass, gain: 0.32 * n.vel / 127, a: 0.005, d: 0.1, s: 0.6, r: 0.05}), 900), at(n.t));
  for (const n of score.tracks.chords) addInto(out, lowpass(tone({freq: midiToHz(n.midi), dur: n.dur * score.beatSec, type: "saw", gain: 0.07 * n.vel / 64, a: 0.08, d: 0.3, s: 0.6, r: 0.3}), 1600), at(n.t));
  for (const n of score.tracks.lead) addInto(out, tone({freq: midiToHz(n.midi), dur: n.dur * score.beatSec, type: score.lead, gain: 0.12 * n.vel / 100, a: 0.003, d: 0.08, s: 0.3, r: 0.12}), at(n.t));
  const kick = (() => { const b = buffer(0.25); let ph = 0; for (let i = 0; i < b.length; i += 1) { const t = i / SR; ph += (50 + 120 * Math.exp(-t * 30)) / SR; b[i] = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 14) * 0.6; } return b; })();
  const snare = (() => { const b = buffer(0.2); const n = noise(3); for (let i = 0; i < b.length; i += 1) { const t = i / SR; b[i] = (n() * 0.5 + Math.sin(2 * Math.PI * 190 * t) * 0.3) * Math.exp(-t * 22) * 0.45; } return b; })();
  const hat = (() => { const b = buffer(0.06); const n = noise(9); let prev = 0; for (let i = 0; i < b.length; i += 1) { const x = n(); b[i] = (x - prev) * Math.exp(-i / SR * 70) * 0.25; prev = x; } return b; })();
  for (const n of score.tracks.kick) addInto(out, kick, at(n.t), n.vel / 110);
  for (const n of score.tracks.snare) addInto(out, snare, at(n.t), n.vel / 95);
  for (const n of score.tracks.hat) addInto(out, hat, at(n.t), n.vel / 60);
  return out;
}
