// Post layer: the only place text and sound meet the picture.
// Picture from any stage + soundtrack mix + ASS captions -> platform-ready MP4 (-14 LUFS).
import {execFile} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";

const exec = promisify(execFile);

const assTime = (sec) => {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${r.toFixed(2).padStart(5, "0")}`;
};
const assColor = (hex = "#ffffff") => { const n = hex.replace("#", ""); return `&H00${n.slice(4, 6)}${n.slice(2, 4)}${n.slice(0, 2)}`.toUpperCase(); };

export function buildAss(shotIr, {font = "WenQuanYi Zen Hei", showNames = true} = {}) {
  const {width: W, height: H} = shotIr.format;
  const vertical = H > W;
  const size = Math.round((vertical ? W : H) * 0.058);
  const marginV = Math.round(H * (vertical ? 0.2 : 0.08));
  const castById = Object.fromEntries(shotIr.cast.map((c) => [c.id, c]));
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Line,${font},${size},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,1,0,0,0,100,100,0,0,1,${Math.round(size * 0.12)},${Math.round(size * 0.05)},2,${Math.round(W * 0.08)},${Math.round(W * 0.08)},${marginV},1
Style: Punch,${font},${Math.round(size * 1.3)},&H0000E5FF,&H00FFFFFF,&H00101010,&H80000000,1,0,0,0,100,100,0,0,1,${Math.round(size * 0.16)},${Math.round(size * 0.06)},2,${Math.round(W * 0.06)},${Math.round(W * 0.06)},${marginV},1
Style: Name,${font},${Math.round(size * 0.6)},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,1,0,0,0,100,100,0,0,1,${Math.round(size * 0.08)},0,2,${Math.round(W * 0.08)},${Math.round(W * 0.08)},${marginV + Math.round(size * 1.25)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const events = shotIr.captions.map((c) => {
    const punch = c.role === "payoff";
    const style = punch ? "Punch" : "Line";
    const pop = `{\\fscx80\\fscy80\\t(0,90,\\fscx100\\fscy100)}`;
    const text = c.text.replace(/\n/g, "\\N");
    const lines = [`Dialogue: 1,${assTime(c.startSec)},${assTime(c.endSec + 0.25)},${style},,0,0,0,,${pop}${text}`];
    if (showNames && castById[c.by]) lines.push(`Dialogue: 0,${assTime(c.startSec)},${assTime(c.endSec + 0.25)},Name,,0,0,0,,{\\c${assColor(castById[c.by].look?.color)}}${castById[c.by].name}`);
    return lines.join("\n");
  });
  return head + events.join("\n") + "\n";
}

export async function compose({shotIr, video, audio, out, lufs = -14, captions = true}) {
  await fs.mkdir(path.dirname(out), {recursive: true});
  const ass = path.join(path.dirname(out), "captions.ass");
  await fs.writeFile(ass, buildAss(shotIr));
  const filters = captions ? ["-vf", `subtitles=${ass.replace(/([:\\,'])/g, "\\$1")}`] : [];
  await exec("ffmpeg", ["-y", "-loglevel", "error", "-i", video, "-i", audio, ...filters,
    "-af", `loudnorm=I=${lufs}:TP=-1.5:LRA=11`, "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart", "-shortest", out], {maxBuffer: 16 * 1024 * 1024});
  return {video: out, captions: ass};
}

export async function contactSheet({video, out, columns = 6, every = 1.5}) {
  await exec("ffmpeg", ["-y", "-loglevel", "error", "-i", video, "-vf", `fps=1/${every},scale=270:-1,tile=${columns}x3`, "-frames:v", "1", out]);
  return out;
}
