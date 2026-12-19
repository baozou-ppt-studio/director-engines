// Minimal DSP toolkit: buffers, oscillators, envelopes, WAV I/O, MIDI writer.
import fs from "node:fs/promises";

export const SR = 44100;
export const buffer = (sec) => new Float32Array(Math.max(1, Math.ceil(sec * SR)));

export function addInto(dst, src, atSec, gain = 1) {
  const off = Math.round(atSec * SR);
  for (let i = 0; i < src.length; i += 1) {
    const j = off + i;
    if (j >= 0 && j < dst.length) dst[j] += src[i] * gain;
  }
}

export function osc(type, phase) {
  const p = phase - Math.floor(phase);
  switch (type) {
    case "square": return p < 0.5 ? 1 : -1;
    case "saw": return 2 * p - 1;
    case "tri": return 1 - 4 * Math.abs(p - 0.5);
    default: return Math.sin(2 * Math.PI * p);
  }
}

export function noise(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; };
}

// ADSR in seconds
export function adsr(t, dur, a = 0.01, d = 0.08, s = 0.7, r = 0.08) {
  if (t < 0) return 0;
  if (t < a) return t / a;
  if (t < a + d) return 1 - (1 - s) * ((t - a) / d);
  if (t < dur) return s;
  if (t < dur + r) return s * (1 - (t - dur) / r);
  return 0;
}

export function tone({freq, dur, type = "sine", gain = 0.3, a, d, s, r, vibrato = 0, slideTo}) {
  const out = buffer(dur + (r ?? 0.08));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SR;
    let f = slideTo ? freq + (slideTo - freq) * Math.min(1, t / dur) : freq;
    if (vibrato) f *= 1 + vibrato * Math.sin(2 * Math.PI * 5.5 * t);
    phase += f / SR;
    out[i] = osc(type, phase) * adsr(t, dur, a, d, s, r) * gain;
  }
  return out;
}

// one-pole low-pass in place
export function lowpass(buf, cutoff) {
  const k = 1 - Math.exp(-2 * Math.PI * cutoff / SR);
  let y = 0;
  for (let i = 0; i < buf.length; i += 1) { y += k * (buf[i] - y); buf[i] = y; }
  return buf;
}

export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export async function writeWav(file, channels) {
  const chans = Array.isArray(channels) ? channels : [channels];
  const n = chans[0].length;
  const nc = chans.length;
  const buf = Buffer.alloc(44 + n * nc * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * nc * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(nc, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * nc * 2, 28); buf.writeUInt16LE(nc * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * nc * 2, 40);
  for (let i = 0; i < n; i += 1) for (let c = 0; c < nc; c += 1) {
    const v = Math.max(-1, Math.min(1, chans[c][i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + (i * nc + c) * 2);
  }
  await fs.writeFile(file, buf);
}

// Reads 16-bit PCM WAV (mono or stereo, any rate) into a mono Float32Array at SR.
export async function readWav(file) {
  const b = await fs.readFile(file);
  let off = 12, fmt, data;
  while (off < b.length - 8) {
    const id = b.toString("ascii", off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === "fmt ") fmt = {channels: b.readUInt16LE(off + 10), rate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22)};
    if (id === "data") data = b.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size % 2);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error(`${file}: need 16-bit PCM wav`);
  const frames = data.length / 2 / fmt.channels;
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let s = 0;
    for (let c = 0; c < fmt.channels; c += 1) s += data.readInt16LE((i * fmt.channels + c) * 2) / 32768;
    mono[i] = s / fmt.channels;
  }
  if (fmt.rate === SR) return mono;
  const out = new Float32Array(Math.round(frames * SR / fmt.rate));
  for (let i = 0; i < out.length; i += 1) {
    const x = i * fmt.rate / SR, i0 = Math.floor(x), f = x - i0;
    out[i] = (mono[i0] || 0) * (1 - f) + (mono[i0 + 1] || 0) * f;
  }
  return out;
}

// Standard MIDI File (type 1). tracks: [{name, channel, program, notes:[{t,dur,midi,vel}]}], t/dur in beats.
export async function writeMidi(file, {bpm, tracks}) {
  const ppq = 480;
  const vlq = (n) => { const bytes = [n & 0x7f]; while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80); return bytes; };
  const chunk = (id, bytes) => Buffer.concat([Buffer.from(id), Buffer.from([(bytes.length >>> 24) & 255, (bytes.length >>> 16) & 255, (bytes.length >>> 8) & 255, bytes.length & 255]), Buffer.from(bytes)]);
  const tempo = Math.round(60000000 / bpm);
  const tempoTrack = [0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255, 0, 0xff, 0x2f, 0];
  const out = [chunk("MThd", [0, 1, 0, tracks.length + 1, (ppq >> 8) & 255, ppq & 255]), chunk("MTrk", tempoTrack)];
  for (const tr of tracks) {
    const ev = [];
    for (const n of tr.notes) {
      ev.push({tick: Math.round(n.t * ppq), bytes: [0x90 | tr.channel, n.midi, n.vel ?? 90]});
      ev.push({tick: Math.round((n.t + n.dur) * ppq), bytes: [0x80 | tr.channel, n.midi, 0]});
    }
    ev.sort((a, b) => a.tick - b.tick || (a.bytes[0] & 0xf0) - (b.bytes[0] & 0xf0));
    const name = Buffer.from(tr.name);
    const bytes = [0, 0xff, 0x03, name.length, ...name, 0, 0xc0 | tr.channel, tr.program ?? 0];
    let last = 0;
    for (const e of ev) { bytes.push(...vlq(e.tick - last), ...e.bytes); last = e.tick; }
    bytes.push(0, 0xff, 0x2f, 0);
    out.push(chunk("MTrk", bytes));
  }
  await fs.writeFile(file, Buffer.concat(out));
}
