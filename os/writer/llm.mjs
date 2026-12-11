// LLM writer: asks a model for N Story IR candidates, then revises the best one
// with the critic's notes. Works with the Anthropic API or any OpenAI-compatible
// gateway (LiteLLM, OpenRouter, local). Nothing here is required: without a key the
// CLI falls back to templates, and an agent can always write Story IR by hand.
import {BEAT_ROLES, EMOTIONS, ARCHETYPES} from "../ir/story.mjs";

export const WRITER_RULES = `你是短视频喜剧编剧。只输出 JSON，不要解释。
Story IR v1 结构：
{"version":"story/1","id":"kebab-id","title":"…","logline":"一句话",
 "format":{"aspect":"9:16","targetSec":30,"lang":"zh"},
 "cast":[{"id":"a","name":"…","archetype":"${ARCHETYPES.join("|")}","look":{"color":"#hex"}}],
 "setting":{"id":"office|apartment|bedroom|street|rooftop|void"},
 "music":{"mood":"bouncy-comic|corporate-comic|tense|sad-comic","bpm":100-130},
 "beats":[{"id":"b1","role":"${BEAT_ROLES.join("|")}","tension":0-10,
   "lines":[{"by":"castId","text":"≤18字","emotion":"${EMOTIONS.join("|")}"}],
   "reaction":{"by":"castId","emotion":"…"},"prop":"一个 emoji","sfx":"pop|ding|impact|whoosh|scratch","action":"idle|walk|stand|sit"}]}
硬规则：
1. 第一个 beat 是 hook：2 秒内出现冲突、疑问或反常数字，tension≥5，不寒暄。
2. 三次 escalate，tension 严格递增，每次都比上一次更离谱但逻辑上顺着来。
3. 一个 turn：让观众重新理解前面所有内容。
4. payoff 的 tension 全片最高，并回扣（callback）开头的一个词。
5. 最后一个 button：一句话的余味。
6. 总时长约 25–35 秒；每句 ≤18 字；两人对话，至少 2 个 reaction；每个 beat 尽量有 prop、sfx 或 action，让镜头有东西拍。
7. 原创，不要引用真实品牌、名人或现有作品的角色。`;

function config() {
  if (process.env.DIRECTOR_LLM_BASE_URL) {
    return {
      kind: "openai",
      url: process.env.DIRECTOR_LLM_BASE_URL.replace(/\/$/, "") + "/chat/completions",
      key: process.env.DIRECTOR_LLM_API_KEY || "",
      model: process.env.DIRECTOR_LLM_MODEL || "claude-sonnet-5-5"
    };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return {kind: "anthropic", url: "https://api.anthropic.com/v1/messages", key: process.env.ANTHROPIC_API_KEY, model: process.env.DIRECTOR_LLM_MODEL || "claude-sonnet-5-5"};
  }
  return null;
}

export const llmAvailable = () => Boolean(config());

export async function complete(system, user) {
  const c = config();
  if (!c) throw new Error("no LLM configured (set ANTHROPIC_API_KEY or DIRECTOR_LLM_BASE_URL)");
  let res;
  if (c.kind === "anthropic") {
    res = await fetch(c.url, {
      method: "POST",
      headers: {"content-type": "application/json", "x-api-key": c.key, "anthropic-version": "2023-06-01"},
      body: JSON.stringify({model: c.model, max_tokens: 8000, system, messages: [{role: "user", content: user}]})
    });
    if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
    const data = await res.json();
    return data.content.map((p) => p.text || "").join("");
  }
  res = await fetch(c.url, {
    method: "POST",
    headers: {"content-type": "application/json", ...(c.key ? {authorization: `Bearer ${c.key}`} : {})},
    body: JSON.stringify({model: c.model, messages: [{role: "system", content: system}, {role: "user", content: user}]})
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices[0].message.content;
}

export function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.search(/[[{]/);
  return JSON.parse(body.slice(start, Math.max(body.lastIndexOf("]"), body.lastIndexOf("}")) + 1));
}

export async function llmCandidates({brief, n = 6}) {
  const text = await complete(WRITER_RULES, `选题：${brief}\n写 ${n} 个结构不同的候选剧本，输出 JSON 数组。`);
  const parsed = extractJson(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

export async function llmRevise(story, notes) {
  const text = await complete(WRITER_RULES, `按评审意见改写这个剧本，保持笑点核心，输出一个 JSON 对象。\n评审意见：\n- ${notes.join("\n- ")}\n剧本：\n${JSON.stringify(story)}`);
  return extractJson(text);
}
