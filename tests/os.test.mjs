// node --test tests/   (no dependencies; the e2e render test needs playwright + ffmpeg and is skipped without them)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {validateStory, speechSeconds} from "../os/ir/story.mjs";
import {scoreStory} from "../os/critic/score.mjs";
import {stageFit} from "../os/critic/stage-fit.mjs";
import {tournament} from "../os/critic/tournament.mjs";
import {templateCandidates, fromPack, FORMATS} from "../os/writer/templates.mjs";
import {extractJson} from "../os/writer/llm.mjs";
import {compileStory, storyLines} from "../os/director/compile.mjs";
import {toGmodScene, capabilities as gmodCaps} from "../os/stages/gmod/export.mjs";
import {mixSoundtrack} from "../os/audio/mix.mjs";
import {synthLines} from "../os/audio/voice.mjs";
import {buildAss} from "../os/post/compose.mjs";
import {compileScene} from "../gmod/adapter.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const example = JSON.parse(await fs.readFile(path.join(root, "os/examples/interview.story.json"), "utf8"));

test("example story is valid and scores high", () => {
  assert.deepEqual(validateStory(example), []);
  const s = scoreStory(example);
  assert.ok(s.total > 85, `score ${s.total}`);
});

test("validator catches unknown speakers and bad roles", () => {
  const bad = structuredClone(example);
  bad.beats[0].lines[0].by = "ghost";
  bad.beats[1].role = "climax";
  const problems = validateStory(bad);
  assert.ok(problems.some((p) => p.includes("ghost")));
  assert.ok(problems.some((p) => p.includes("role")));
});

test("critic punishes a story whose escalation does not rise and has no turn", () => {
  const flat = structuredClone(example);
  flat.beats = flat.beats.filter((b) => b.role !== "turn");
  for (const b of flat.beats) if (b.role === "escalate") b.tension = 5;
  assert.ok(scoreStory(flat).total < scoreStory(example).total - 10);
});

test("silent lines are held pauses", () => {
  assert.equal(speechSeconds("……"), 1.2);
  assert.ok(speechSeconds("请用三个字介绍你自己。") < 3);
});

test("template writer gives unique valid candidates; shuffled ladders score lower", () => {
  const c = templateCandidates({n: 8, seed: 3});
  assert.equal(new Set(c.map((s) => JSON.stringify(s.beats))).size, c.length);
  for (const s of c) assert.deepEqual(validateStory(s), []);
  const pack = FORMATS.overdo.packs[0];
  const ordered = fromPack("overdo", pack, {seed: 1, rungs: 3, buttonIndex: 0});
  const shuffled = fromPack("overdo", pack, {seed: 1, rungs: 3, buttonIndex: 0});
  shuffled.beats.filter((b) => b.role === "escalate").forEach((b, i, arr) => { b.tension = arr.length - i + 5; });
  assert.ok(scoreStory(shuffled).parts.escalation < scoreStory(ordered).parts.escalation);
});

test("tournament returns the best by default judge", async () => {
  const entries = [10, 40, 30, 20].map((t, i) => ({story: {id: `s${i}`}, score: {total: t}}));
  const {winner} = await tournament(entries);
  assert.equal(winner.story.id, "s1");
});

test("stage fit: GMod cannot act faces, canvas can", async () => {
  const canvasCaps = JSON.parse(await fs.readFile(path.join(root, "os/stages/canvas/capabilities.json"), "utf8"));
  assert.equal(stageFit(example, canvasCaps).score, 1);
  assert.ok(stageFit(example, gmodCaps).score < 1);
});

test("LLM output parsing tolerates fences and prose", () => {
  assert.deepEqual(extractJson("好的：\n```json\n[{\"a\":1}]\n```"), [{a: 1}]);
});

test("director: contiguous shots, never opens wide, dialogue inside its shot, 180° rule", () => {
  const ir = compileStory(example);
  assert.equal(ir.version, "shot/1");
  assert.notEqual(ir.shots[0].camera.preset, "wide");
  let t = 0;
  for (const s of ir.shots) { assert.ok(Math.abs(s.startSec - t) < 0.01, `${s.shotId} gap`); t = s.startSec + s.durationSec; }
  assert.ok(Math.abs(ir.durationSec - t) < 0.01);
  for (const d of ir.soundtrack.dialogue) {
    const shot = ir.shots.find((s) => d.startSec >= s.startSec && d.startSec < s.startSec + s.durationSec);
    assert.ok(shot && d.startSec + d.durationSec <= shot.startSec + shot.durationSec + 0.01, `${d.lineId} spills`);
  }
  assert.ok(ir.cast[0].mark.x < ir.cast[1].mark.x);
  assert.ok(ir.soundtrack.music.dropouts.length >= 1, "turn should drop the music");
});

test("director: voice-first timing follows real take lengths", () => {
  const keys = storyLines(example).map((l) => l.key);
  const long = compileStory(example, {lineDurations: Object.fromEntries(keys.map((k) => [k, 3]))});
  assert.ok(long.durationSec > compileStory(example).durationSec);
});

test("gmod stage keeps timing and compiles through the existing addon compiler", () => {
  const ir = compileStory(example);
  const {scene, gaps} = toGmodScene(ir);
  assert.equal(scene.beats.length, ir.shots.length);
  assert.ok(gaps.length > 0);
  const job = compileScene(scene, {});
  assert.ok(Math.abs(job.durationSec - ir.durationSec) < 0.01);
  assert.ok(!job.events.some((e) => e.type === "dialogue"), "text stays in post");
});

test("sound: babble voices, mix length, MIDI score", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dos-"));
  const ir = compileStory(example);
  const planned = Object.fromEntries(ir.soundtrack.dialogue.map((d) => [d.key, d.durationSec]));
  const voices = await synthLines(storyLines(example), {dir: path.join(dir, "v"), castById: Object.fromEntries(example.cast.map((c) => [c.id, c])), plannedDuration: (l) => planned[l.key]});
  assert.equal(Object.keys(voices).length, storyLines(example).length);
  const mix = await mixSoundtrack(ir, voices, {dir});
  assert.ok(Math.abs(mix.durationSec - (ir.durationSec + 0.6)) < 0.01);
  const midi = await fs.readFile(mix.midi);
  assert.equal(midi.subarray(0, 4).toString(), "MThd");
});

test("post: ASS captions for every line, payoff styled as punch", () => {
  const ass = buildAss(compileStory(example));
  assert.ok(ass.includes("PlayResY: 1920"));
  assert.ok(ass.includes(",Punch,"));
  assert.equal((ass.match(/,Line,|,Punch,/g) || []).length, compileStory(example).captions.length);
});

const canRender = (() => { try { execFileSync("ffmpeg", ["-version"]); return true; } catch { return false; } })();
test("e2e: canvas make renders a playable MP4 with audio", {skip: !canRender || process.env.SKIP_RENDER ? "needs ffmpeg + playwright" : false, timeout: 300000}, async () => {
  const out = await fs.mkdtemp(path.join(os.tmpdir(), "dos-make-"));
  execFileSync("node", [path.join(root, "os/cli.mjs"), "make", path.join(root, "os/examples/interview.story.json"), "--out", out, "--scale", "0.25"], {stdio: "pipe"});
  const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", path.join(out, "final.mp4")]).toString();
  assert.ok(probe.includes("video") && probe.includes("audio"));
});

test("file judge follows recorded decisions and falls back to the critic", async () => {
  const {fileJudge, criticJudge} = await import("../os/critic/judge.mjs");
  const fsm = await import("node:fs/promises");
  const os = await import("node:os");
  const pathm = await import("node:path");
  const f = pathm.join(await fsm.mkdtemp(pathm.join(os.tmpdir(), "judge-")), "d.json");
  await fsm.writeFile(f, JSON.stringify({decisions: {"a|b": {winner: "b", reason: "x"}}}));
  const e = (id, total) => ({story: {id}, score: {total}});
  const missing = [];
  const judge = await fileJudge(f, {missing});
  assert.equal(await judge(e("a", 90), e("b", 80)), 1);
  assert.equal(await judge(e("b", 80), e("a", 90)), 0);
  assert.equal(await judge(e("c", 70), e("d", 95)), 1);
  assert.deepEqual(missing, ["c|d"]);
  assert.equal(await criticJudge(e("x", 99), e("y", 98)), 0);
});
