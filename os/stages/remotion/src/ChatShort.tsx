import React from "react";
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, spring} from "remotion";
import {AudioLayer, Fill, FONT, ShortProps, Line, useFont, useT} from "./common";

const W = 1080, TOP = 236, BOTTOM = 1690, FS = 46, PER_LINE = 15;
const wrapLines = (s: string) => Math.max(1, Math.ceil([...s].length / PER_LINE));
const bubbleH = (l: Line) => (l.notice ? 120 : 46 + wrapLines(l.text) * 64 + 44 + 30);

const Avatar: React.FC<{m: any; size?: number; wobble?: number}> = ({m, size = 96, wobble = 0}) =>
  <div style={{width: size, height: size, borderRadius: 24, background: m.color, flexShrink: 0, display: "flex", alignItems: "center",
    justifyContent: "center", fontSize: m.name.length > 2 ? 30 : 44, fontWeight: 900, color: "#1b1b1f", transform: `rotate(${wobble}deg)`,
    boxShadow: "0 4px 10px rgba(0,0,0,.25)"}}>{m.name === "他" ? "😫" : m.name}</div>;

const Bubble: React.FC<{l: Line; m: any; t: number}> = ({l, m, t}) => {
  const {fps} = useVideoConfig();
  const k = spring({frame: Math.round((t - l.start + 0.12) * fps), fps, config: {damping: 13, mass: 0.5}});
  const speaking = t >= l.start && t < l.start + l.dur;
  const wob = l.sfx === "rooster" && speaking ? Math.sin(t * 40) * 10 : 0;
  if (l.notice) return <div style={{display: "flex", justifyContent: "center", margin: "18px 0 30px", opacity: k, transform: `scale(${0.8 + 0.2 * k})`}}>
    <div style={{background: "rgba(255,255,255,.12)", borderRadius: 18, padding: "14px 30px", fontSize: 34, color: "#cfd3dc"}}>📌 {m.name} 发布了群公告</div>
  </div>;
  return <div style={{display: "flex", gap: 22, margin: "0 0 30px", opacity: k, transform: `translateY(${(1 - k) * 40}px) scale(${0.92 + 0.08 * k})`, transformOrigin: "left top"}}>
    <Avatar m={m} wobble={wob} />
    <div>
      <div style={{fontSize: 30, color: "#9aa0ab", marginBottom: 8}}>{m.name === "他" ? "他" : `闹钟 ${m.name}`}</div>
      <div style={{background: speaking ? "#ffffff" : "#f1f2f4", color: "#111", fontSize: FS, lineHeight: "64px", padding: "20px 30px", borderRadius: "8px 30px 30px 30px",
        maxWidth: 800, fontWeight: 500, boxShadow: speaking ? `0 0 0 5px ${m.color}` : "none"}}>{l.text}</div>
    </div>
  </div>;
};

const Typing: React.FC<{t: number}> = ({t}) => <span>{[0, 1, 2].map((i) =>
  <span key={i} style={{opacity: 0.35 + 0.65 * Math.max(0, Math.sin(t * 7 - i * 0.9))}}>●</span>)}</span>;

export const ChatShort: React.FC<ShortProps> = (p) => {
  useFont();
  const t = useT();
  const frame = useCurrentFrame(); const {fps} = useVideoConfig();
  const c = p.chat; const M = c.members;
  const shown = p.lines.filter((l) => l.start - 0.12 <= t);
  const last = shown[shown.length - 1];
  const clock = last?.clock || "6:59";
  // scroll so the newest bubble sits above the input bar
  let scroll = 0; let acc = 0;
  const heights = p.lines.map(bubbleH);
  p.lines.forEach((l, i) => {
    acc += heights[i];
    const over = acc - (BOTTOM - TOP - 40);
    if (over > 0) scroll += (over - scroll) * spring({frame: frame - Math.round((l.start - 0.12) * fps), fps, config: {damping: 20}});
  });
  const pinned = shown.find((l) => l.notice);
  // DM detour: the line that carries `dm` slides a private chat over the group
  const dmLine = p.lines.find((l) => l.dm);
  const dmSeg = dmLine && p.segments[dmLine.seg];
  const dmIn = dmLine ? Math.min(
    spring({frame: frame - Math.round((dmLine.start + dmLine.dur * 0.62) * fps), fps, config: {damping: 18}}),
    1 - spring({frame: frame - Math.round((dmSeg.end - 0.25) * fps), fps, config: {damping: 18}})) : 0;
  const dmT0 = dmLine ? dmLine.start + dmLine.dur * 0.62 : 0;
  const shockLine = p.lines.find((l) => l.emotion === "shock" && t >= l.start && t < l.start + 0.45);
  const shake = shockLine ? Math.sin(t * 90) * 16 * (1 - (t - shockLine.start) / 0.45) : 0;
  // hook card before the first message
  const hookOut = interpolate(t, [p.lines[0].start - 0.35, p.lines[0].start], [1, 0], {extrapolateLeft: "clamp", extrapolateRight: "clamp"});
  const hookIn = spring({frame, fps, config: {damping: 12}});
  return <Fill style={{background: "#16171b"}}>
    <AudioLayer p={p} />
    <AbsoluteFill style={{transform: `translateX(${shake}px)`}}>
      {/* status bar */}
      <div style={{position: "absolute", top: 0, left: 0, right: 0, height: 96, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 60px", fontSize: 40, fontWeight: 700}}>
        <span style={{fontVariantNumeric: "tabular-nums", color: clock >= "7:30" ? "#ff6b6b" : "#fff"}}>{clock}</span><span style={{fontSize: 34}}>📶 🔋</span>
      </div>
      {/* header */}
      <div style={{position: "absolute", top: 96, left: 0, right: 0, height: 140, display: "flex", alignItems: "center", justifyContent: "center", borderBottom: "1px solid #2a2c33", background: "#1c1d22"}}>
        <span style={{position: "absolute", left: 44, fontSize: 56, color: "#ccc"}}>‹</span>
        <span style={{fontSize: 48, fontWeight: 800}}>{c.group}（{Object.keys(M).length - 1}）</span>
        <span style={{position: "absolute", right: 50, fontSize: 48, color: "#ccc"}}>⋯</span>
      </div>
      {pinned && <div style={{position: "absolute", top: 250, left: 40, right: 40, zIndex: 3, background: "#2b2f3a", borderRadius: 24, padding: "26px 34px",
        fontSize: 44, fontWeight: 800, transform: `translateY(${(1 - spring({frame: frame - Math.round(pinned.start * fps), fps, config: {damping: 12}})) * -80}px)`,
        boxShadow: "0 10px 30px rgba(0,0,0,.4)"}}>📌 群公告<div style={{fontSize: 58, marginTop: 10, color: "#ffd43b"}}>明天继续。</div></div>}
      {/* messages */}
      <div style={{position: "absolute", top: TOP, left: 0, right: 0, height: BOTTOM - TOP, overflow: "hidden"}}>
        <div style={{position: "absolute", top: 40 - scroll, left: 40, right: 40}}>
          {shown.map((l) => <Bubble key={l.id} l={l} m={M[l.by]} t={t} />)}
        </div>
      </div>
      {/* input bar */}
      <div style={{position: "absolute", top: BOTTOM, left: 0, right: 0, bottom: 0, background: "#1c1d22", borderTop: "1px solid #2a2c33", padding: "34px 40px", display: "flex", gap: 24}}>
        <div style={{flex: 1, height: 96, borderRadius: 20, background: "#2a2c33"}} /><div style={{fontSize: 64}}>😴</div>
      </div>
    </AbsoluteFill>
    {/* DM detour */}
    {dmLine && dmIn > 0.001 && <AbsoluteFill style={{transform: `translateX(${(1 - dmIn) * W}px)`, background: "#111216", boxShadow: "-20px 0 40px rgba(0,0,0,.5)"}}>
      <div style={{position: "absolute", top: 0, left: 0, right: 0, height: 96, display: "flex", alignItems: "center", padding: "0 60px", fontSize: 40, fontWeight: 700}}>{clock}</div>
      <div style={{position: "absolute", top: 96, left: 0, right: 0, height: 140, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#1c1d22"}}>
        <div style={{fontSize: 48, fontWeight: 800}}>{dmLine.dm.to}</div>
        <div style={{fontSize: 30, color: "#69db7c", height: 36}}>{t > dmT0 + 1.0 ? <>对方正在输入 <Typing t={t} /></> : ""}</div>
      </div>
      <div style={{position: "absolute", top: 330, right: 40, display: "flex", gap: 22, alignItems: "flex-start",
        opacity: spring({frame: frame - Math.round((dmT0 + 0.35) * fps), fps}), transform: `scale(${0.6 + 0.4 * spring({frame: frame - Math.round((dmT0 + 0.35) * fps), fps, config: {damping: 10}})})`, transformOrigin: "right top"}}>
        <div style={{background: "#95ec69", color: "#111", fontSize: 64, fontWeight: 700, padding: "24px 40px", borderRadius: "34px 8px 34px 34px"}}>{dmLine.dm.msg}</div>
        <Avatar m={{name: "他", color: "#adb5bd"}} />
      </div>
      <div style={{position: "absolute", top: 520, left: 0, right: 0, textAlign: "center", fontSize: 34, color: "#777", opacity: t > dmT0 + 0.6 ? 1 : 0}}>以上消息由 闹钟 7:30 代发</div>
    </AbsoluteFill>}
    {/* hook */}
    {hookOut > 0 && <AbsoluteFill style={{background: `rgba(10,10,14,${0.92 * hookOut})`, justifyContent: "center", alignItems: "center", opacity: hookOut}}>
      <div style={{fontSize: 220, transform: `rotate(${Math.sin(t * 50) * 12}deg) scale(${hookIn})`}}>⏰</div>
      <div style={{fontSize: 88, fontWeight: 900, marginTop: 40, transform: `scale(${hookIn})`, textAlign: "center", lineHeight: 1.3}}>{c.hook}</div>
    </AbsoluteFill>}
  </Fill>;
};
