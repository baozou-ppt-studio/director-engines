import React, {useEffect, useState} from "react";
import {AbsoluteFill, Audio, Sequence, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig, interpolate, spring} from "remotion";

export type Line = {id: string; by: string; text: string; start: number; dur: number; src: string; seg: number; [k: string]: any};
export type Seg = {type: string; start: number; end: number; lineIds: string[]; [k: string]: any};
export type ShortProps = {id: string; title: string; durationSec: number; fps: number; music: {src: string; gain: number};
  lines: Line[]; segments: Seg[]; sfx: {src: string; t: number; gain: number}[]; chat: any};

export const FONT = "SC, 'Noto Color Emoji', sans-serif";

// Noto Sans SC variable font from public/, so every render tab has the same glyphs offline.
export const useFont = () => {
  const [handle] = useState(() => delayRender("font"));
  useEffect(() => {
    const f = new FontFace("SC", `url(${staticFile("NotoSansSC.ttf")})`, {weight: "100 900"});
    f.load().then(() => { (document as any).fonts.add(f); continueRender(handle); });
  }, [handle]);
};

export const useT = () => useCurrentFrame() / useVideoConfig().fps;

export const useSpring = (atSec: number, cfg: any = {damping: 14, mass: 0.6}) => {
  const frame = useCurrentFrame(); const {fps} = useVideoConfig();
  return spring({frame: frame - Math.round(atSec * fps), fps, config: cfg});
};

export const lineAt = (lines: Line[], t: number) => {
  let cur: Line | null = null;
  for (const l of lines) if (l.start <= t) cur = l;
  return cur;
};

export const AudioLayer: React.FC<{p: ShortProps}> = ({p}) => {
  const {fps} = useVideoConfig();
  const duck = (f: number) => {
    const t = f / fps;
    const talking = p.lines.some((l) => t > l.start - 0.15 && t < l.start + l.dur + 0.1);
    return p.music.gain * (talking ? 0.45 : 1);
  };
  return <>
    <Audio src={staticFile(p.music.src)} volume={duck} />
    {p.lines.map((l) => <Sequence key={l.id} from={Math.round(l.start * fps)}><Audio src={staticFile(l.src)} /></Sequence>)}
    {p.sfx.map((s, i) => <Sequence key={i} from={Math.max(0, Math.round(s.t * fps))}><Audio src={staticFile(s.src)} volume={s.gain} /></Sequence>)}
  </>;
};

// Bottom caption with karaoke-style progress through the current line.
export const Caption: React.FC<{lines: Line[]; bottom?: number}> = ({lines, bottom = 230}) => {
  const t = useT();
  const l = lineAt(lines, t);
  if (!l || t > l.start + l.dur + 0.6) return null;
  const k = Math.max(0, Math.min(1, (t - l.start) / Math.max(0.3, l.dur * 0.92)));
  const chars = [...l.text];
  // long lines break at the punctuation nearest the middle instead of orphaning the last characters
  let cut = -1;
  if (chars.length > 14) chars.forEach((c, i) => { if ("，、：；？！".includes(c) && i < chars.length - 2 && (cut < 0 || Math.abs(i - chars.length / 2) < Math.abs(cut - chars.length / 2))) cut = i; });
  if (chars.length > 14 && cut < 0) cut = Math.ceil(chars.length / 2) - 1;
  const lit = Math.round(k * chars.length);
  const enter = interpolate(t - l.start, [0, 0.18], [0, 1], {extrapolateLeft: "clamp", extrapolateRight: "clamp"});
  return <div style={{position: "absolute", left: 70, right: 70, bottom, textAlign: "center", fontFamily: FONT, fontWeight: 800,
    fontSize: 64, lineHeight: 1.35, opacity: enter, transform: `translateY(${(1 - enter) * 20}px)`,
    textShadow: "0 4px 18px rgba(0,0,0,.65)"}}>
    {chars.map((c, i) => <React.Fragment key={i}><span style={{color: i < lit ? "#fff" : "rgba(255,255,255,.5)"}}>{c}</span>{i === cut && <br />}</React.Fragment>)}
  </div>;
};

export const Fill: React.FC<React.PropsWithChildren<{style?: React.CSSProperties}>> = ({children, style}) =>
  <AbsoluteFill style={{fontFamily: FONT, color: "#fff", ...style}}>{children}</AbsoluteFill>;

// Pure spring at a time in seconds (safe inside loops and conditionals, unlike hooks).
export const spr = (t: number, at: number, cfg: any = {damping: 14, mass: 0.6}) =>
  spring({frame: Math.round((t - at) * 30), fps: 30, config: cfg});
