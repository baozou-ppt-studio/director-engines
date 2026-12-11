// Procedural comedy SFX. Same name, same sound, every render.
import {SR, buffer, noise, tone, lowpass} from "./synth.mjs";

export const SFX = {
  pop: () => tone({freq: 520, slideTo: 980, dur: 0.07, type: "sine", gain: 0.5, a: 0.002, d: 0.03, s: 0.4, r: 0.05}),
  ding: () => {
    const a = tone({freq: 1568, dur: 0.05, type: "sine", gain: 0.35, a: 0.002, d: 0.2, s: 0.25, r: 0.6});
    const b = tone({freq: 2349, dur: 0.05, type: "sine", gain: 0.15, a: 0.002, d: 0.15, s: 0.2, r: 0.5});
    for (let i = 0; i < b.length && i < a.length; i += 1) a[i] += b[i];
    return a;
  },
  impact: () => {
    const out = buffer(0.6);
    const n = noise(7);
    let ph = 0;
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SR;
      const f = 140 * Math.exp(-t * 9) + 42;
      ph += f / SR;
      out[i] = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 6) * 0.9 + n() * Math.exp(-t * 30) * 0.5;
    }
    return lowpass(out, 2500);
  },
  whoosh: () => {
    const out = buffer(0.45);
    const n = noise(11);
    let y = 0;
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SR, p = t / 0.45;
      const k = 1 - Math.exp(-2 * Math.PI * (300 + 3000 * Math.sin(Math.PI * p)) / SR);
      y += k * (n() - y);
      out[i] = y * Math.sin(Math.PI * p) * 0.8;
    }
    return out;
  },
  scratch: () => {
    // record scratch: fast down-up pitch sweep on filtered noise + saw
    const out = buffer(0.42);
    const n = noise(5);
    let ph = 0;
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SR;
      const f = t < 0.18 ? 900 - 3500 * t : 270 + 2600 * (t - 0.18);
      ph += Math.max(60, f) / SR;
      out[i] = ((2 * (ph % 1) - 1) * 0.35 + n() * 0.45) * Math.min(1, t / 0.01) * Math.max(0, 1 - t / 0.42);
    }
    return lowpass(out, 3200);
  },
  shutdown: () => tone({freq: 880, slideTo: 60, dur: 0.7, type: "square", gain: 0.18, a: 0.005, d: 0.1, s: 0.8, r: 0.1})
};

export function sfx(name) {
  return (SFX[name] || SFX.pop)();
}
