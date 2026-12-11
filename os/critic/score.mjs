// Critic: scores a Story IR on structure that short-form comedy depends on.
// Every sub-score is 0..1 and comes with a note that says how to fix it,
// so an LLM writer can take the notes as a StoryPatch prompt.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {speechSeconds, storyDuration, validateStory} from "../ir/story.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_WEIGHTS = {
  hook: 0.2, escalation: 0.2, turn: 0.12, payoff: 0.15, economy: 0.1, cast: 0.08, visual: 0.08, novelty: 0.07
};

export function loadWeights(file = path.join(here, "..", "feedback", "weights.json")) {
  try {
    return {...DEFAULT_WEIGHTS, ...JSON.parse(fs.readFileSync(file, "utf8")).weights};
  } catch {
    return {...DEFAULT_WEIGHTS};
  }
}

const allLines = (story) => story.beats.flatMap((b) => (b.lines || []).map((l) => ({...l, role: b.role})));
const bigrams = (text) => {
  const s = String(text).replace(/[\s，。！？、…,.!?“”"]/g, "");
  const out = new Set();
  for (let i = 0; i < s.length - 1; i += 1) out.add(s.slice(i, i + 2));
  return out;
};
const jaccard = (a, b) => {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter / (a.size + b.size - inter);
};
const clamp = (x) => Math.max(0, Math.min(1, x));

export function features(story, {history = []} = {}) {
  const notes = [];
  const beats = story.beats;
  const lines = allLines(story);
  const lang = story.format?.lang || "zh";

  // Hook: a conflict or question in the first ~2 seconds.
  const first = beats[0];
  const firstLine = (first.lines || [])[0];
  const firstSec = firstLine ? speechSeconds(firstLine.text, lang) : 9;
  let hook = 0;
  if (first.role === "hook") hook += 0.35; else notes.push("hook: 第一个 beat 的 role 应该是 hook");
  if (firstSec <= 2.6) hook += 0.25; else notes.push(`hook: 第一句话太长（约 ${firstSec}s），压到 2.5 秒内`);
  if (firstLine && /[？?！!]|不|别|没|谁|为什么|怎么|\d|[一二三四五六七八九十百千万零两]/.test(firstLine.text)) hook += 0.2;
  else notes.push("hook: 第一句要带冲突、疑问或反常数字");
  if (first.tension >= 4) hook += 0.2; else notes.push("hook: 开场张力 ≥4，不要从平淡寒暄开始");

  // Escalation: rule of three, strictly rising.
  const esc = beats.filter((b) => b.role === "escalate");
  let escalation = Math.min(esc.length, 3) / 3 * 0.5;
  if (esc.length < 3) notes.push(`escalation: 只有 ${esc.length} 次升级，三次最稳`);
  if (esc.length > 4) { escalation -= 0.15; notes.push("escalation: 升级超过 4 次会拖，合并几次"); }
  let rising = 0;
  for (let i = 1; i < esc.length; i += 1) if (esc[i].tension > esc[i - 1].tension) rising += 1;
  escalation += esc.length > 1 ? (rising / (esc.length - 1)) * 0.5 : 0;
  if (esc.length > 1 && rising < esc.length - 1) notes.push("escalation: 每次升级的 tension 必须比上一次高");
  escalation = clamp(escalation);

  // Turn: something reframes the situation after the escalation.
  const turnIdx = beats.findIndex((b) => b.role === "turn");
  const lastEsc = beats.map((b) => b.role).lastIndexOf("escalate");
  let turn = 0;
  if (turnIdx >= 0) turn += 0.5; else notes.push("turn: 缺反转，加一个让前面全部重新理解的 beat");
  if (turnIdx > lastEsc && lastEsc >= 0) turn += 0.3;
  if (turnIdx >= 0 && beats[turnIdx].reaction) turn += 0.2; else if (turnIdx >= 0) notes.push("turn: 反转后给对方一个反应镜头");

  // Payoff: highest tension, near the end, calls back to the setup.
  const payIdx = beats.findIndex((b) => b.role === "payoff");
  let payoff = 0;
  const maxT = Math.max(...beats.map((b) => b.tension));
  if (payIdx >= 0) {
    payoff += 0.3;
    if (beats[payIdx].tension >= maxT) payoff += 0.25; else notes.push("payoff: 笑点 beat 的 tension 应该是全片最高");
    if (payIdx >= beats.length * 0.6) payoff += 0.15;
    const early = bigrams(beats.slice(0, Math.max(1, payIdx - 1)).flatMap((b) => (b.lines || []).map((l) => l.text)).join(""));
    const late = bigrams((beats[payIdx].lines || []).map((l) => l.text).join(""));
    let shared = 0;
    for (const x of late) if (early.has(x)) shared += 1;
    if (shared >= 1 || beats[payIdx].callback) payoff += 0.3;
    else notes.push("payoff: 笑点没有回扣前文（callback），让最后一句复用开头的一个词");
  } else notes.push("payoff: 缺 payoff beat");

  // Economy: target duration and line length.
  const dur = storyDuration(story);
  const target = story.format?.targetSec || 30;
  const ratio = dur / target;
  let economy = clamp(1 - Math.abs(1 - ratio) * 1.5);
  if (ratio > 1.2) notes.push(`economy: 预计 ${dur}s，比目标 ${target}s 长，删台词`);
  if (ratio < 0.7) notes.push(`economy: 预计 ${dur}s，比目标 ${target}s 短太多`);
  const longLines = lines.filter((l) => String(l.text).length > 22);
  if (longLines.length) { economy -= 0.1 * longLines.length; notes.push(`economy: ${longLines.length} 句超过 22 字，竖屏字幕放不下`); }
  economy = clamp(economy);

  // Cast: two voices, balanced, people react.
  const speakers = new Map();
  for (const l of lines) speakers.set(l.by, (speakers.get(l.by) || 0) + 1);
  let cast = speakers.size >= 2 ? 0.5 : 0.1;
  const top = Math.max(0, ...speakers.values());
  if (lines.length && top / lines.length <= 0.75) cast += 0.25; else notes.push("cast: 一个人说了太多台词");
  const reactions = beats.filter((b) => b.reaction).length;
  cast += Math.min(reactions, 3) / 3 * 0.25;
  if (reactions < 2) notes.push("cast: 至少给 2 个 beat 写 reaction，反应才是笑点的放大器");

  // Visual: things a camera can see (action, prop, reaction, sfx).
  const shootable = beats.filter((b) => b.action || b.prop || b.reaction || b.sfx).length;
  const visual = clamp(shootable / beats.length);
  if (visual < 0.6) notes.push("visual: 超过 40% 的 beat 只有台词，加 action/prop/sfx 让镜头有东西拍");

  // Novelty vs. the history of already-shot scripts.
  const mine = bigrams(lines.map((l) => l.text).join(""));
  const maxSim = history.reduce((m, h) => Math.max(m, jaccard(mine, bigrams(h))), 0);
  const novelty = clamp(1 - maxSim * 2);
  if (novelty < 0.6) notes.push("novelty: 和已经拍过的剧本太像");

  return {parts: {hook: clamp(hook), escalation, turn: clamp(turn), payoff: clamp(payoff), economy, cast: clamp(cast), visual, novelty}, notes, durationSec: dur};
}

export function scoreStory(story, {weights = loadWeights(), history = []} = {}) {
  const problems = validateStory(story);
  if (problems.length) return {id: story?.id, total: 0, invalid: problems, parts: {}, notes: problems};
  const {parts, notes, durationSec} = features(story, {history});
  const wsum = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const total = Object.entries(parts).reduce((s, [k, v]) => s + v * (weights[k] || 0), 0) / wsum;
  return {id: story.id, title: story.title, total: Number((total * 100).toFixed(1)), parts, durationSec, notes};
}

export function rank(stories, options = {}) {
  return stories.map((s) => ({story: s, score: scoreStory(s, options)})).sort((a, b) => b.score.total - a.score.total);
}
