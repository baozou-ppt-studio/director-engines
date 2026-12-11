// Pairwise judges for the knockout. A judge answers "which of these two would you
// rather post?" with 0 (a) or 1 (b).
//   critic   : higher critic score wins (default, deterministic).
//   llm      : model judge with a fixed rubric, asked twice with the order swapped to
//              cancel position bias; on disagreement the critic score breaks the tie.
//   file:<p> : verdicts written by an agent or a person: {"ranking": [best…worst]} and/or
//              {"decisions": {"idA|idB": "winnerId"}}. A full ranking survives re-seeding of
//              the bracket (critic scores move as the shot history grows); pairs it does not
//              cover fall back to the critic and are listed in the report.
import fs from "node:fs/promises";
import {complete, extractJson} from "../writer/llm.mjs";

export const criticJudge = async (a, b) => (b.score.total > a.score.total ? 1 : 0);

export const JUDGE_RULES = `你是短视频平台的内容总监，只为"刷到的人会不会看完并转发"负责。
给你两个 30 秒竖屏短剧剧本 A 和 B（Story IR JSON）。按顺序考虑：
1. 前 2 秒：只看第一句台词，哪个更让人停下来？
2. 升级：每一步是否更离谱又顺理成章？有没有重复、泄气的拍子？
3. 反转与笑点：反转是否让人重新理解前文？结尾是否回扣开头？
4. 可拍性：两个角色、一个场景、道具和动作能否在片场直接拍出来？
5. 原创与安全：有没有现成段子、真实品牌名人或冒犯性内容？
只输出 JSON：{"winner":"A"或"B","reason":"一句话，指出决定性的那一点"}`;

const brief = (s) => JSON.stringify({title: s.title, logline: s.logline, cast: s.cast, beats: s.beats.map((b) => ({role: b.role, tension: b.tension, prop: b.prop, lines: b.lines}))});

export function llmJudge({log = () => {}} = {}) {
  const ask = async (x, y) => {
    const r = extractJson(await complete(JUDGE_RULES, `A：${brief(x.story)}\n\nB：${brief(y.story)}`));
    return {pickSecond: String(r.winner).trim().toUpperCase() === "B", reason: r.reason};
  };
  return async (a, b) => {
    const first = await ask(a, b);
    const second = await ask(b, a);
    const bWins1 = first.pickSecond, bWins2 = !second.pickSecond;
    if (bWins1 === bWins2) { log(`judge: ${bWins1 ? b.story.id : a.story.id} (${first.reason})`); return bWins1 ? 1 : 0; }
    log(`judge split on ${a.story.id} vs ${b.story.id}; critic breaks the tie`);
    return criticJudge(a, b);
  };
}

export async function fileJudge(file, {missing = []} = {}) {
  const raw = JSON.parse(await fs.readFile(file, "utf8"));
  const decisions = raw.decisions || (raw.ranking ? {} : raw);
  const rank = new Map((raw.ranking || []).map((r, i) => [typeof r === "object" ? r.id : r, i]));
  return async (a, b) => {
    const w = decisions[`${a.story.id}|${b.story.id}`] ?? decisions[`${b.story.id}|${a.story.id}`];
    let pick = typeof w === "object" && w ? w.winner : w;
    if (!pick && rank.has(a.story.id) && rank.has(b.story.id)) pick = rank.get(a.story.id) <= rank.get(b.story.id) ? a.story.id : b.story.id;
    if (pick === b.story.id) return 1;
    if (pick === a.story.id) return 0;
    missing.push(`${a.story.id}|${b.story.id}`);
    return criticJudge(a, b);
  };
}

export async function pickJudge(spec, opts = {}) {
  if (!spec || spec === "critic") return criticJudge;
  if (spec === "llm") return llmJudge(opts);
  if (spec.startsWith("file:")) return fileJudge(spec.slice(5), opts);
  throw new Error(`unknown judge ${spec} (critic | llm | file:<decisions.json>)`);
}
