// Story IR v1: the only layer that humans and LLMs write.
// A story is a list of beats with a dramatic role and a tension value.
// Everything below (shots, stages, sound) is compiled from it.

export const BEAT_ROLES = ["hook", "setup", "escalate", "turn", "payoff", "button"];
export const EMOTIONS = ["neutral", "happy", "smug", "annoyed", "angry", "shock", "sad", "confused", "scared", "deadpan"];
export const ARCHETYPES = ["straight", "fool", "boss", "schemer", "robot", "narrator"];

export function fail(message) {
  const err = new Error(message);
  err.code = "STORY_INVALID";
  throw err;
}

export function validateStory(story) {
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };
  need(story && typeof story === "object", "story must be an object");
  if (!story || typeof story !== "object") return problems;
  need(story.version === "story/1", "version must be \"story/1\"");
  need(typeof story.id === "string" && story.id, "id is required");
  need(typeof story.title === "string" && story.title, "title is required");
  need(Array.isArray(story.cast) && story.cast.length > 0, "cast must be a non-empty array");
  need(Array.isArray(story.beats) && story.beats.length >= 3, "beats needs at least 3 entries");
  const castIds = new Set((story.cast || []).map((c) => c.id));
  for (const [i, c] of (story.cast || []).entries()) {
    need(typeof c.id === "string" && c.id, `cast[${i}].id is required`);
    need(typeof c.name === "string" && c.name, `cast[${i}].name is required`);
  }
  for (const [i, b] of (story.beats || []).entries()) {
    need(BEAT_ROLES.includes(b.role), `beats[${i}].role must be one of ${BEAT_ROLES.join("/")}`);
    need(Number.isFinite(b.tension) && b.tension >= 0 && b.tension <= 10, `beats[${i}].tension must be 0..10`);
    for (const [j, line] of (b.lines || []).entries()) {
      need(castIds.has(line.by), `beats[${i}].lines[${j}].by "${line.by}" is not in cast`);
      need(typeof line.text === "string" && line.text.trim(), `beats[${i}].lines[${j}].text is required`);
      if (line.emotion) need(EMOTIONS.includes(line.emotion), `beats[${i}].lines[${j}].emotion unknown: ${line.emotion}`);
    }
    if (b.reaction) {
      need(castIds.has(b.reaction.by), `beats[${i}].reaction.by not in cast`);
      need(EMOTIONS.includes(b.reaction.emotion), `beats[${i}].reaction.emotion unknown`);
    }
  }
  return problems;
}

export function assertStory(story) {
  const problems = validateStory(story);
  if (problems.length) fail(`invalid story:\n- ${problems.join("\n- ")}`);
  return story;
}

// Reading speed used everywhere for timing. Chinese ~4.5 chars/s spoken for short-form comedy,
// Latin text ~14 chars/s.
export function speechSeconds(text, lang = "zh") {
  const s = String(text || "");
  if (!/[\u3400-\u9fffA-Za-z0-9]/.test(s)) return 1.2; // a silent beat ("……") is a held pause
  const cjk = (s.match(/[㐀-鿿]/g) || []).length;
  const other = s.replace(/[㐀-鿿\s，。！？、…,.!?]/g, "").length;
  const pauses = (s.match(/[，。！？、…,.!?]/g) || []).length;
  const base = cjk / 4.6 + other / 14 + pauses * 0.12;
  return Math.max(0.7, Number((base + 0.25).toFixed(2)));
}

export function storyDuration(story) {
  let total = 0;
  for (const beat of story.beats) total += beatDuration(beat, story.format?.lang);
  return Number(total.toFixed(2));
}

export function beatDuration(beat, lang = "zh") {
  if (beat.durationSec) return Number(beat.durationSec);
  const speech = (beat.lines || []).reduce((sum, l) => sum + speechSeconds(l.text, lang) + 0.15, 0);
  const reaction = beat.reaction ? 0.9 : 0;
  const hold = beat.role === "turn" ? 0.5 : beat.role === "payoff" ? 0.8 : beat.role === "button" ? 0.6 : 0.2;
  return Number(Math.max(1.2, speech + reaction + hold).toFixed(2));
}
