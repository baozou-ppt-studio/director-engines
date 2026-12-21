#!/usr/bin/env node
// Director OS CLI: script -> score -> direct -> shoot -> sound -> post, all from code.
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {assertStory} from "./ir/story.mjs";
import {scoreStory, loadWeights} from "./critic/score.mjs";
import {stageFit} from "./critic/stage-fit.mjs";
import {tournament} from "./critic/tournament.mjs";
import {pickJudge} from "./critic/judge.mjs";
import {templateCandidates} from "./writer/templates.mjs";
import {llmAvailable, llmCandidates, llmRevise, WRITER_RULES} from "./writer/llm.mjs";
import {compileStory, storyLines} from "./director/compile.mjs";
import {synthLines} from "./audio/voice.mjs";
import {mixSoundtrack} from "./audio/mix.mjs";
import {compose, contactSheet} from "./post/compose.mjs";
import {record, learn, rememberParts, PARTS} from "./feedback/learn.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const STAGES = {canvas: "./stages/canvas/render.mjs", gmod: "./stages/gmod/export.mjs", blender: "./stages/blender/render.mjs"};

function parse(argv) {
  const out = {_: []};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true; else { out[key] = next; i += 1; }
    } else out._.push(a);
  }
  return out;
}
const readJson = async (f) => JSON.parse(await fs.readFile(f, "utf8"));
const writeJson = async (f, v) => { await fs.mkdir(path.dirname(f), {recursive: true}); await fs.writeFile(f, JSON.stringify(v, null, 2)); };
const log = (...a) => console.error("[director]", ...a);

async function loadStage(name) {
  if (!STAGES[name]) throw new Error(`unknown stage ${name}; have ${Object.keys(STAGES).join(", ")}`);
  return import(new URL(STAGES[name], import.meta.url));
}

async function history() {
  try {
    const files = await fs.readdir(PARTS);
    return (await Promise.all(files.map((f) => readJson(path.join(PARTS, f)).catch(() => null)))).filter(Boolean).map((p) => p.text || "");
  } catch { return []; }
}

async function scoreWithStage(story, stage, hist) {
  const base = scoreStory(story, {weights: loadWeights(), history: hist});
  if (!stage || base.invalid) return base;
  const {capabilities} = await loadStage(stage);
  const fit = stageFit(story, capabilities);
  // Stage fit multiplies: a great script the stage can't shoot is not a great candidate.
  return {...base, total: Number((base.total * (0.6 + 0.4 * fit.score)).toFixed(1)), parts: {...base.parts, stage: fit.score}, notes: [...base.notes, ...fit.notes]};
}

async function cmdWrite(o) {
  const out = o.out || "out/write";
  const n = Number(o.n || 8);
  const hist = await history();
  let candidates;
  if (o.candidates) {
    // agent- or human-written Story IRs: score and judge them, write nothing new
    const files = (await fs.readdir(o.candidates)).filter((f) => f.endsWith(".json")).sort();
    candidates = await Promise.all(files.map((f) => readJson(path.join(o.candidates, f))));
    log(`judging ${candidates.length} candidates from ${o.candidates}`);
  } else if (llmAvailable() && !o.offline) {
    log(`asking LLM for ${n} candidates…`);
    candidates = await llmCandidates({brief: o.brief || o.topic || "职场", n});
  } else {
    log("no LLM configured: using template writer (set ANTHROPIC_API_KEY or DIRECTOR_LLM_BASE_URL for model-written scripts)");
    candidates = templateCandidates({n, seed: Number(o.seed || 1), topic: o.topic || o.brief, format: o.format});
  }
  const scored = [];
  for (const [i, story] of candidates.entries()) {
    story.id = story.id || `cand-${i + 1}`;
    scored.push({story, score: await scoreWithStage(story, o.stage, hist)});
  }
  scored.sort((a, b) => b.score.total - a.score.total);
  const missing = [];
  const judge = await pickJudge(o.judge, {log, missing});
  const {winner, log: bracket} = await tournament(scored, judge);
  if (missing.length) log(`judge file had no decision for ${missing.length} pair(s), critic decided: ${missing.join(", ")}`);
  let best = winner.story;
  if (llmAvailable() && !o.offline && winner.score.notes.length) {
    log("revising winner with critic notes…");
    try {
      const revised = await llmRevise(best, winner.score.notes);
      const rs = await scoreWithStage(revised, o.stage, hist);
      if (rs.total > winner.score.total) { best = revised; log(`revision improved ${winner.score.total} → ${rs.total}`); }
    } catch (e) { log(`revision skipped: ${e.message}`); }
  }
  for (const [i, s] of scored.entries()) await writeJson(path.join(out, "candidates", `${String(i + 1).padStart(2, "0")}-${s.story.id}.json`), s.story);
  await writeJson(path.join(out, "story.json"), best);
  const report = {winner: best.id, judge: o.judge || "critic", bracket, criticPairsWithoutDecision: missing, ranking: scored.map((s) => ({id: s.story.id, title: s.story.title, total: s.score.total, durationSec: s.score.durationSec, parts: s.score.parts, notes: s.score.notes}))};
  await writeJson(path.join(out, "ranking.json"), report);
  console.log(JSON.stringify({ok: true, story: path.join(out, "story.json"), winner: best.id, top: report.ranking.slice(0, 3).map((r) => `${r.total}  ${r.id}`)}, null, 2));
  return path.join(out, "story.json");
}

async function cmdScore(o) {
  const hist = await history();
  const rows = [];
  for (const f of o._) rows.push({file: f, ...(await scoreWithStage(await readJson(f), o.stage, hist))});
  rows.sort((a, b) => b.total - a.total);
  console.log(JSON.stringify(rows, null, 2));
}

async function cmdMake(o) {
  let storyFile = o._[0];
  const out = o.out || `out/${Date.now()}`;
  if (!storyFile) storyFile = await cmdWrite({...o, out: path.join(out, "write")});
  const story = assertStory(await readJson(storyFile));
  const stage = o.stage || "canvas";
  const castById = Object.fromEntries(story.cast.map((c) => [c.id, c]));

  // 1. voices first, so the cut follows the real takes
  const draft = compileStory(story, {aspect: o.aspect});
  const planned = Object.fromEntries(draft.soundtrack.dialogue.map((d) => [d.key, d.durationSec]));
  log(`voice: ${o.voice || "babble"}`);
  const voices = await synthLines(storyLines(story), {provider: o.voice || "babble", dir: path.join(out, "voice"), castById, voiceDir: o.voiceDir, plannedDuration: (l) => planned[l.key]});
  const lineDurations = Object.fromEntries(Object.entries(voices).map(([k, v]) => [k, v.durationSec]));

  // 2. direct
  const shotIr = compileStory(story, {aspect: o.aspect, lineDurations});
  await writeJson(path.join(out, "shot.json"), shotIr);
  log(`shot IR: ${shotIr.shots.length} shots, ${shotIr.durationSec}s`);

  // 3. sound
  const sound = await mixSoundtrack(shotIr, voices, {dir: path.join(out, "sound"), musicFile: o.music});
  log(`mix: ${sound.mix}${sound.midi ? ` (score MIDI: ${sound.midi})` : ""}`);

  // 4. shoot
  const mod = await loadStage(stage);
  if (stage === "gmod") {
    const res = await mod.shoot(shotIr, {out: path.join(out, "gmod-scene.json"), map: o.map});
    const manifest = {stage, story: storyFile, shot: path.join(out, "shot.json"), sound, ...res};
    await writeJson(path.join(out, "manifest.json"), manifest);
    console.log(JSON.stringify({ok: true, ...manifest}, null, 2));
    return manifest;
  }
  const t0 = Date.now();
  const picture = await mod.shoot(shotIr, {out: path.join(out, "picture.mp4"), scale: Number(o.scale || 1), onProgress: (i, n) => { if (i % 150 < 8) log(`frame ${i}/${n}`); }});
  log(`picture: ${picture.frames} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // 5. post
  const final = await compose({shotIr: {...shotIr, format: {...shotIr.format, width: picture.width, height: picture.height}}, video: picture.video, audio: sound.mix, out: path.join(out, "final.mp4")});
  const sheet = await contactSheet({video: final.video, out: path.join(out, "contact.jpg")});
  const score = await scoreWithStage(story, stage, []);
  await rememberParts(story.id, {...score, text: storyLines(story).map((l) => l.text).join("")});
  const manifest = {stage, story: storyFile, shot: path.join(out, "shot.json"), final: final.video, contact: sheet, sound, score: {total: score.total, parts: score.parts, notes: score.notes}};
  await writeJson(path.join(out, "manifest.json"), manifest);
  console.log(JSON.stringify({ok: true, final: final.video, contact: sheet, durationSec: shotIr.durationSec, score: score.total}, null, 2));
  return manifest;
}

async function cmdPost(o) {
  // Lay sound + captions over a picture shot elsewhere (e.g. a GMod capture).
  const shotIr = await readJson(o._[0]);
  const out = o.out || path.dirname(o._[0]);
  const audio = o.audio || path.join(out, "sound", "mix.wav");
  const final = await compose({shotIr, video: o.video, audio, out: path.join(out, "final.mp4")});
  console.log(JSON.stringify({ok: true, ...final}, null, 2));
}

async function cmdFeedback(o) {
  const sub = o._[0];
  if (sub === "add") {
    const row = {storyId: o.story, platform: o.platform || "unknown", views: Number(o.views || 0), ret2s: Number(o.ret2s), ret6s: Number(o.ret6s), completion: Number(o.completion), likes: Number(o.likes || 0)};
    await record(row);
    console.log(JSON.stringify({ok: true, recorded: row}));
  } else {
    console.log(JSON.stringify(await learn({target: o.target || "ret6s"}), null, 2));
  }
}

const o = parse(process.argv.slice(2));
const cmd = o._.shift();
const commands = {
  write: cmdWrite, score: cmdScore, make: cmdMake, post: cmdPost, feedback: cmdFeedback,
  direct: async (x) => { const ir = compileStory(await readJson(x._[0]), {aspect: x.aspect}); if (x.out) await writeJson(x.out, ir); else console.log(JSON.stringify(ir, null, 2)); },
  shoot: async (x) => { const mod = await loadStage(x.stage || "canvas"); console.log(JSON.stringify(await mod.shoot(await readJson(x._[0]), {out: x.out || `out/${x.stage || "canvas"}.${x.stage === "gmod" ? "json" : "mp4"}`, scale: Number(x.scale || 1)}), null, 2)); },
  prompt: async () => console.log(WRITER_RULES)
};
if (!commands[cmd]) {
  console.error(`usage: node os/cli.mjs <command>
  write  --brief "选题" [--n 8] [--stage canvas] [--format overdo|ladder|report] [--candidates dir] [--judge critic|llm|file:decisions.json] [--out dir]
  score  story.json... [--stage canvas|gmod]
  direct story.json [--out shot.json]
  shoot  shot.json --stage canvas|gmod [--out file]
  make   [story.json | --brief "选题"] [--stage canvas|gmod] [--voice babble|espeak|command|files] [--music bed.wav] [--out dir]
  post   shot.json --video picture.mp4 [--audio mix.wav]
  feedback add --story id --ret2s 0.7 --ret6s 0.4 --completion 0.2 | feedback learn
  prompt   (print the writer rules for an agent/LLM)`);
  process.exit(1);
}
await commands[cmd](o);
