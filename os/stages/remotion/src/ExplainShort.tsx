import React from "react";
import {AbsoluteFill, interpolate, Easing} from "remotion";
import {AudioLayer, Caption, Fill, FONT, ShortProps, Seg, Line, useFont, useT, spr} from "./common";

const clamp = {extrapolateLeft: "clamp", extrapolateRight: "clamp"} as const;
const ease = Easing.bezier(0.33, 0, 0.2, 1);
const segLines = (p: ShortProps, s: Seg) => s.lineIds.map((id) => p.lines.find((l) => l.id === id) as Line);
const fmtLen = (mm: number) => mm < 10 ? `${mm.toFixed(1)} 毫米` : mm < 1000 ? `${(mm / 10).toFixed(1)} 厘米` : mm < 1e6 ? `${(mm / 1000).toFixed(1)} 米`
  : mm < 1e8 ? `${(mm / 1e6).toFixed(1)} 公里` : `${Math.round(mm / 1e6).toLocaleString("en-US")} 公里`;
const Title: React.FC<{children: React.ReactNode; size?: number; top?: number; at?: number}> = ({children, size = 96, top = 260, at = 0}) => {
  const k = spr(useT(), at);
  return <div style={{position: "absolute", top, left: 60, right: 60, textAlign: "center", fontSize: size, fontWeight: 900, lineHeight: 1.25, whiteSpace: "pre-line",
    opacity: k, transform: `translateY(${(1 - k) * 40}px)`}}>{children}</div>;
};

// --- choice: question + A/B/C, countdown, then the answer lights up ---
const Choice: React.FC<{s: Seg; L: Line[]; t: number; reveal?: number}> = ({s, L, t, reveal}) => {
  const cards = s.options.map((o: string, i: number) => {
    const at = L[2] ? L[2].start + i * (L[2].dur / 3) : L[0].start + 0.5 + i * 0.3;
    return {o, at};
  });
  const cdStart = L[L.length - 1].start + L[L.length - 1].dur;
  const cd = reveal == null ? Math.max(0, cdStart + 1.6 - t) : 0;
  return <>
    <Title size={104} top={250} at={0}>{s.question}</Title>
    <div style={{position: "absolute", top: 700, left: 120, right: 120, display: "flex", flexDirection: "column", gap: 44}}>
      {cards.map(({o, at}: any, i: number) => {
        const k = spr(t, at);
        const right = reveal != null && i === s.answer; const wrong = reveal != null && i !== s.answer;
        return <div key={i} style={{height: 150, borderRadius: 34, display: "flex", alignItems: "center", gap: 40, padding: "0 50px", fontSize: 66, fontWeight: 800,
          background: right ? "#2f9e44" : "rgba(255,255,255,.1)", border: `4px solid ${right ? "#8ce99a" : "rgba(255,255,255,.25)"}`,
          opacity: k * (wrong ? 0.35 : 1), transform: `translateX(${(1 - k) * 300}px) scale(${right ? 1 + 0.06 * spr(t, reveal) : 1})`}}>
          <span style={{color: right ? "#fff" : "#74c0fc"}}>{"ABC"[i]}</span><span>{o}</span>{right && <span style={{marginLeft: "auto"}}>✓</span>}
        </div>;
      })}
    </div>
    {t > cdStart - 0.1 && cd > 0 && <div style={{position: "absolute", top: 1260, left: 0, right: 0, textAlign: "center", fontSize: 150, fontWeight: 900, color: "#ffd43b"}}>{Math.ceil(cd / 0.55)}</div>}
  </>;
};

// --- ladder: thickness counter climbing a log ruler with landmarks ---
const LOG0 = Math.log10(0.1), LOG1 = Math.log10(5e11);
const Ladder: React.FC<{s: Seg; L: Line[]; t: number}> = ({s, L, t}) => {
  let n = 0; // fold count, eased between the step attached to each line
  let prev = 0;
  for (const l of L) if (l.step != null) {
    const target = s.steps[l.step].n;
    n = t < l.start ? n : prev + (target - prev) * ease(Math.min(1, (t - l.start) / (l.dur * 0.75)));
    if (t >= l.start) prev = target;
  }
  const mm = s.base * Math.pow(2, n);
  const y = (v: number) => 1500 - (Math.log10(v) - LOG0) / (LOG1 - LOG0) * 960;
  const H: Record<string, number> = {"笔记本": 12.8, "四层楼": 13107, "珠峰的 1.5 倍": 8.85e6, "地月距离": 3.844e11};
  return <>
    <div style={{position: "absolute", top: 150, left: 0, right: 0, textAlign: "center"}}>
      <div style={{fontSize: 58, color: "#a5d8ff", fontWeight: 700}}>对折 <span style={{fontSize: 120, color: "#fff", fontVariantNumeric: "tabular-nums"}}>{Math.round(n)}</span> 次</div>
      <div style={{fontSize: 96, fontWeight: 900, color: "#ffd43b", fontVariantNumeric: "tabular-nums", marginTop: 6}}>{fmtLen(mm)}</div>
    </div>
    <div style={{position: "absolute", left: 210, top: 520, width: 8, height: 990, background: "linear-gradient(#ffd43b, #4dabf7)", borderRadius: 4, opacity: 0.6}} />
    {s.steps.map((st: any, i: number) => {
      const lit = n >= st.n - 0.05;
      return <div key={i} style={{position: "absolute", left: 250, top: y(H[st.label] ?? s.base * 2 ** st.n) - 50, display: "flex", alignItems: "center", gap: 24,
        opacity: lit ? 1 : 0.28, transform: `scale(${lit ? 1 : 0.9})`, transformOrigin: "left center"}}>
        <span style={{fontSize: 84}}>{st.icon}</span><span style={{fontSize: 52, fontWeight: 800}}>{st.label}</span>
        <span style={{fontSize: 40, color: "#a5d8ff"}}>· {st.n} 次</span>
      </div>;
    })}
    <div style={{position: "absolute", left: 186, top: y(mm) - 28, width: 56, height: 56, borderRadius: 28, background: "#fff", boxShadow: "0 0 40px 12px rgba(255,212,59,.8)"}} />
  </>;
};

// --- compare: linear vs doubling rows ---
const Compare: React.FC<{s: Seg; L: Line[]; t: number}> = ({s, L, t}) => <div style={{position: "absolute", top: 230, left: 80, right: 80}}>
  {s.rows.map((r: any, ri: number) => {
    const l = L[ri]; const max = 32;
    return <div key={ri} style={{marginBottom: 50, opacity: t >= l.start - 0.1 ? 1 : 0.15}}>
      <div style={{fontSize: 56, fontWeight: 800, color: ri ? "#ffd43b" : "#a5d8ff", marginBottom: 20}}>{r.label}</div>
      <div style={{display: "flex", alignItems: "flex-end", gap: 22, height: 520}}>
        {r.seq.map((v: number, i: number) => {
          const at = l.start + (i / r.seq.length) * l.dur * 0.85;
          const k = interpolate(t, [at, at + 0.35], [0, 1], clamp);
          return <div key={i} style={{flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%"}}>
            <div style={{fontSize: 48, fontWeight: 800, opacity: k}}>{v}</div>
            <div style={{width: "100%", height: Math.max(8, (v / max) * 440 * k), borderRadius: 12, background: ri ? "#ffd43b" : "#74c0fc"}} />
          </div>;
        })}
      </div>
    </div>;
  })}
</div>;

// --- fold: a sheet halving, layer and thickness counters ---
const Fold: React.FC<{s: Seg; L: Line[]; t: number}> = ({s, L, t}) => {
  let f = 0, prev = 0;
  for (const l of L) if (l.fold != null) {
    if (t >= l.start) { f = prev + (l.fold - prev) * ease(Math.min(1, (t - l.start) / (l.dur * 0.9))); prev = l.fold; }
  }
  const whole = Math.floor(f), frac = f - whole;
  let w = 620, h = 877; // A4 ratio
  for (let i = 0; i < whole; i += 1) { if (i % 2 === 0) h /= 2; else w /= 2; }
  const vertical = whole % 2 === 0;
  const shownN = Math.min(s.maxFolds, Math.round(f));
  const layers = Math.pow(2, shownN);
  const zoom = f < 0.02 ? 0.62 : Math.min(3.2, Math.sqrt((620 * 877) / (w * h))) * 0.85;
  const hookK = spr(t, L[0].start);
  return <>
    {f < 0.02 && <>
      <div style={{position: "absolute", top: 230, left: 0, right: 0, textAlign: "center", fontSize: 110, fontWeight: 900, transform: `scale(${hookK})`}}>你折不过</div>
      <div style={{position: "absolute", top: 330, left: 0, right: 0, textAlign: "center", fontSize: 420, fontWeight: 900, color: "#ff6b6b", lineHeight: 1.1, transform: `scale(${hookK})`}}>8<span style={{fontSize: 120}}> 次</span></div>
    </>}
    {f >= 0.02 && <div style={{position: "absolute", top: 210, left: 0, right: 0, textAlign: "center"}}>
      <div style={{fontSize: 60, color: "#a5d8ff", fontWeight: 700}}>第 <span style={{fontSize: 120, color: "#fff"}}>{shownN}</span> 次</div>
      <div style={{fontSize: 66, fontWeight: 800, color: "#ffd43b", fontVariantNumeric: "tabular-nums"}}>{Math.round(layers)} 层 · 厚 {(0.1 * layers).toFixed(1)} 毫米</div>
    </div>}
    <div style={{position: "absolute", top: f < 0.02 ? 650 : 560, left: 0, right: 0, height: 900, display: "flex", justifyContent: "center", alignItems: "center", perspective: 1600}}>
      <div style={{position: "relative", width: w, height: h, transform: `rotate(${f < 0.02 ? Math.sin(t * 2) * 3 : 0}deg) scale(${zoom})`}}>
        <div style={{position: "absolute", inset: 0, background: "#f8f9fa", borderRadius: 6, boxShadow: `0 ${2 + layers / 5}px 0 #adb5bd, 0 20px 50px rgba(0,0,0,.5)`}} />
        {frac > 0.001 && <div style={{position: "absolute", background: "#e9ecef", borderRadius: 6,
          ...(vertical ? {left: 0, right: 0, bottom: 0, height: h / 2, transformOrigin: "top", transform: `rotateX(${frac * 180}deg)`}
                       : {top: 0, bottom: 0, right: 0, width: w / 2, transformOrigin: "left", transform: `rotateY(${-frac * 180}deg)`}),
          boxShadow: "inset 0 0 30px rgba(0,0,0,.15)"}} />}
      </div>
    </div>
  </>;
};

// --- record: 2002, a 1.2 km strip, the 12 ---
const Record: React.FC<{s: Seg; L: Line[]; t: number}> = ({s, L, t}) => {
  const k = spr(t, L[0].start);
  const strip = interpolate(t, [L[1].start, L[1].start + L[1].dur * 0.6], [0, 1], {...clamp, easing: ease});
  const n = Math.round(interpolate(t, [L[1].start + L[1].dur * 0.4, L[1].start + L[1].dur], [0, s.count], clamp));
  return <>
    <div style={{position: "absolute", top: 260, left: 0, right: 0, textAlign: "center", fontSize: 260, fontWeight: 900, color: "#a5d8ff", opacity: k, transform: `scale(${0.7 + 0.3 * k})`, fontVariantNumeric: "tabular-nums"}}>{s.year}</div>
    <div style={{position: "absolute", top: 610, left: 0, right: 0, textAlign: "center", fontSize: 54, opacity: k}}>🎓 一个美国高中生</div>
    <div style={{position: "absolute", top: 800, left: 60, height: 70, width: 960 * strip, background: "repeating-linear-gradient(90deg,#f8f9fa 0 60px,#dee2e6 60px 64px)", borderRadius: 8}} />
    <div style={{position: "absolute", top: 890, left: 60, fontSize: 50, color: "#ced4da", opacity: strip}}>🧻 一卷 {s.length} 长的纸 →</div>
    <div style={{position: "absolute", top: 1030, left: 0, right: 0, textAlign: "center", opacity: n > 0 ? 1 : 0}}>
      <span style={{fontSize: 300, fontWeight: 900, color: "#ffd43b", fontVariantNumeric: "tabular-nums"}}>{n}</span><span style={{fontSize: 100, fontWeight: 800}}> 次</span>
    </div>
  </>;
};

// --- bars: paper length needed per fold count, x4 each step ---
const Bars: React.FC<{s: Seg; L: Line[]; t: number}> = ({s, L, t}) => {
  const rows = [10, 11, 12, 13].map((n) => ({n, km: 1.2 * Math.pow(s.factor, n - s.base)}));
  const max = rows[rows.length - 1].km;
  return <>
    <Title size={80} top={240} at={L[0].start}>{"每多折一次\n纸要长约 4 倍"}</Title>
    <div style={{position: "absolute", top: 600, left: 70, right: 70}}>
      {rows.map((r, i) => {
        const at = r.n < 13 ? L[0].start + 0.4 + i * 0.5 : L[1].start + 0.2;
        const k = interpolate(t, [at, at + 0.6], [0, 1], {...clamp, easing: ease});
        const label = r.km < 1 ? `${Math.round(r.km * 1000)} 米` : `${r.km.toFixed(1)} 公里`;
        return <div key={r.n} style={{marginBottom: 56, opacity: k > 0 ? 1 : 0.15}}>
          <div style={{fontSize: 46, fontWeight: 800, marginBottom: 12, color: r.n === 13 ? "#ff8787" : r.n === 12 ? "#ffd43b" : "#a5d8ff"}}>折 {r.n} 次 · {label}{r.n === 13 ? " ？" : r.n === 12 ? "（纪录）" : ""}</div>
          <div style={{height: 64, width: `${Math.max(1.2, (r.km / max) * 100) * k}%`, background: r.n === 13 ? "#ff8787" : r.n === 12 ? "#ffd43b" : "#74c0fc", borderRadius: 10}} />
        </div>;
      })}
    </div>
  </>;
};

// statement: **word** is highlighted, and the line keeps breathing until the end card
const Statement: React.FC<{s: Seg; L: Line[]; t: number}> = ({s, L, t}) => {
  const hi = spr(t, L[0].start + L[0].dur * 0.7);
  const parts = s.text.split(/\*\*(.+?)\*\*/);
  return <div style={{position: "absolute", inset: 0, transform: `scale(${1 + 0.02 * (t - L[0].start)})`}}>
    <Title size={100} top={640} at={L[0].start}>{parts.map((x: string, i: number) => i % 2
      ? <span key={i} style={{color: `rgb(255,${Math.round(255 - 43 * hi)},${Math.round(255 - 196 * hi)})`, textShadow: `0 0 ${40 * hi}px rgba(255,212,59,.7)`}}>{x}</span> : x)}</Title>
  </div>;
};

export const ExplainShort: React.FC<ShortProps> = (p) => {
  useFont();
  const t = useT();
  const idx = Math.max(0, p.segments.findIndex((s) => t >= s.start && t < s.end));
  const s = p.segments[idx]; const L = segLines(p, s);
  const fadeIn = interpolate(t - s.start, [0, 0.3], [0, 1], clamp);
  // a ladder that answers a choice keeps the question on screen while the answer line plays
  const prev = p.segments[idx - 1];
  const revealLine = L.find((l) => l.reveal);
  const showAnswer = prev?.type === "choice" && revealLine && t < revealLine.start + revealLine.dur + 0.2;
  let body: React.ReactNode = null;
  if (showAnswer) body = <Choice s={prev} L={segLines(p, prev)} t={t} reveal={revealLine.start} />;
  else if (s.type === "choice") body = <Choice s={s} L={L} t={t} />;
  else if (s.type === "ladder") body = <Ladder s={s} L={L} t={t} />;
  else if (s.type === "compare") body = <Compare s={s} L={L} t={t} />;
  else if (s.type === "fold") body = <Fold s={s} L={L} t={t} />;
  else if (s.type === "record") body = <Record s={s} L={L} t={t} />;
  else if (s.type === "bars") body = <Bars s={s} L={L} t={t} />;
  else if (s.type === "statement") body = <Statement s={s} L={L} t={t} />;
  return <Fill style={{background: "radial-gradient(120% 80% at 50% 20%, #1e2a44 0%, #0b0f1a 70%)"}}>
    <AudioLayer p={p} />
    <AbsoluteFill style={{backgroundImage: "linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px)", backgroundSize: "90px 90px"}} />
    <AbsoluteFill style={{opacity: showAnswer ? 1 : fadeIn}}>{body}</AbsoluteFill>
    {s.type !== "statement" && <Caption lines={p.lines} />}
    <div style={{position: "absolute", top: 70, left: 0, right: 0, textAlign: "center", fontSize: 34, color: "rgba(255,255,255,.45)", fontFamily: FONT}}>{p.title}</div>
  </Fill>;
};
