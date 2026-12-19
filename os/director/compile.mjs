// Director: compiles Story IR into Shot IR v1 with an explicit shot grammar.
// Shot IR is engine-neutral; every stage adapter consumes it.
//
// Grammar (short-form comedy, vertical):
//  hook      -> open tight on the first speaker, push in; never open on a wide.
//  escalate  -> shot / reverse-shot; framing tightens as tension rises
//               (<=5 medium, 6-7 over_shoulder, >=8 closeup); reaction insert after the line.
//  turn      -> line, then a 0.5 s held two-shot of silence, then crash zoom on the answer.
//  payoff    -> crash zoom + shake on the punchline, then the other person's face.
//  button    -> pull back to a wide two-shot and let it sit.
//  180° rule -> cast[0] always screen-left, cast[1] screen-right.
import {assertStory, speechSeconds} from "../ir/story.mjs";

export const ASPECTS = {
  "9:16": {width: 1080, height: 1920},
  "16:9": {width: 1920, height: 1080},
  "1:1": {width: 1080, height: 1080}
};

function framingFor(tension) {
  if (tension >= 8) return "closeup";
  if (tension >= 6) return "over_shoulder";
  return "medium";
}

export function compileStory(story, {fps = 30, aspect, lineDurations = {}} = {}) {
  assertStory(story);
  const lang = story.format?.lang || "zh";
  const size = ASPECTS[aspect || story.format?.aspect || "9:16"] || ASPECTS["9:16"];
  const castIds = story.cast.map((c) => c.id);
  const spacing = 1.3;
  const cast = story.cast.map((c, i) => ({
    ...c,
    mark: {x: (i - (story.cast.length - 1) / 2) * spacing, y: 0},
    facing: i < story.cast.length / 2 ? 1 : -1
  }));
  const other = (id) => castIds.find((x) => x !== id) || id;

  const shots = [];
  const dialogue = [];
  const sfx = [];
  const captions = [];
  let t = 0;
  let lineNo = 0;
  const state = Object.fromEntries(castIds.map((id) => [id, {emotion: "neutral", action: "idle"}]));

  const addShot = (beat, camera, durationSec, extra = {}) => {
    const shot = {
      shotId: `s${String(shots.length + 1).padStart(2, "0")}_${beat.role}`,
      beatId: beat.id,
      role: beat.role,
      tension: beat.tension,
      startSec: Number(t.toFixed(3)),
      durationSec: Number(durationSec.toFixed(3)),
      camera,
      actors: castIds.map((id) => ({id, action: state[id].action, emotion: state[id].emotion, lookAt: other(id)})),
      props: beat.prop ? [{id: `prop_${beat.id}`, glyph: beat.prop, near: extra.propNear || castIds[0]}] : [],
      speaking: extra.speaking || []
    };
    shots.push(shot);
    t += durationSec;
    return shot;
  };

  let lineInBeat = 0;
  const speak = (beat, line, camera, {sfxAt} = {}) => {
    const key = `${beat.id}:${lineInBeat++}`;
    const dur = lineDurations[key] ?? speechSeconds(line.text, lang);
    if (line.emotion) state[line.by].emotion = line.emotion;
    const start = t + 0.08;
    lineNo += 1;
    dialogue.push({lineId: `l${String(lineNo).padStart(2, "0")}`, key, by: line.by, text: line.text, emotion: line.emotion || state[line.by].emotion, startSec: Number(start.toFixed(3)), durationSec: dur});
    captions.push({startSec: Number(start.toFixed(3)), endSec: Number((start + dur).toFixed(3)), by: line.by, text: line.text, role: beat.role});
    if (sfxAt === "start" && beat.sfx) sfx.push({name: beat.sfx, atSec: Number(t.toFixed(3))});
    const shot = addShot(beat, camera, dur + 0.23, {speaking: [{by: line.by, atSec: 0.08, durationSec: dur}], propNear: line.by});
    if (sfxAt === "end" && beat.sfx) sfx.push({name: beat.sfx, atSec: Number((t - 0.1).toFixed(3))});
    return shot;
  };

  const react = (beat, reaction, camera, dur = 0.9) => {
    state[reaction.by].emotion = reaction.emotion;
    return addShot(beat, camera, dur, {propNear: reaction.by});
  };

  for (const [bi, beat] of story.beats.entries()) {
    lineInBeat = 0;
    if (beat.action) for (const id of castIds) if ((beat.lines || []).some((l) => l.by === id)) state[id].action = beat.action;
    const lines = beat.lines || [];
    const frame = framingFor(beat.tension);
    switch (beat.role) {
      case "hook": {
        lines.forEach((line, i) => speak(beat, line, i === 0
          ? {preset: "closeup", target: line.by, movement: "push_in"}
          : {preset: "medium", target: line.by, movement: "static"}, {sfxAt: i === 0 ? "start" : null}));
        if (!lines.length) addShot(beat, {preset: "closeup", target: castIds[0], movement: "push_in"}, 1.5);
        break;
      }
      case "setup": {
        addShot(beat, {preset: "wide", target: "two", movement: "slow_push_in"}, 1.2);
        lines.forEach((line) => speak(beat, line, {preset: "medium", target: line.by, movement: "static"}));
        break;
      }
      case "escalate": {
        lines.forEach((line, i) => speak(beat, line, {
          preset: i === 0 ? frame : (frame === "closeup" ? "closeup" : "medium"),
          target: line.by,
          movement: beat.tension >= 7 && i === 0 ? "push_in" : "static",
          overShoulderOf: frame === "over_shoulder" ? other(line.by) : undefined
        }, {sfxAt: i === lines.length - 1 ? "end" : null}));
        if (beat.reaction) react(beat, beat.reaction, {preset: "closeup", target: beat.reaction.by, movement: "punch_in", shake: beat.sfx === "impact" ? 0.6 : 0});
        break;
      }
      case "turn": {
        const [q, ...rest] = lines;
        if (q) speak(beat, q, {preset: "medium", target: q.by, movement: "static"});
        if (beat.sfx) sfx.push({name: beat.sfx, atSec: Number(t.toFixed(3))});
        addShot(beat, {preset: "two_shot", target: "two", movement: "static"}, 0.55);
        rest.forEach((line) => speak(beat, line, {preset: "closeup", target: line.by, movement: "crash_zoom"}));
        if (beat.reaction) react(beat, beat.reaction, {preset: "closeup", target: beat.reaction.by, movement: "static"}, 0.7);
        break;
      }
      case "payoff": {
        lines.forEach((line) => speak(beat, line, {preset: "closeup", target: line.by, movement: "crash_zoom", shake: 0.8}, {sfxAt: "end"}));
        if (beat.reaction) react(beat, beat.reaction, {preset: "closeup", target: beat.reaction.by, movement: "punch_in", shake: 0.4}, 1.0);
        break;
      }
      case "button": {
        if (beat.sfx) sfx.push({name: beat.sfx, atSec: Number(t.toFixed(3))});
        if (!lines.length) addShot(beat, {preset: "wide", target: "two", movement: "pull_out"}, 1.4);
        lines.forEach((line, i) => speak(beat, line, i === 0
          ? {preset: "wide", target: "two", movement: "pull_out"}
          : {preset: "medium", target: line.by, movement: "static"}));
        addShot(beat, {preset: "wide", target: "two", movement: "static"}, 0.8);
        break;
      }
      default:
        lines.forEach((line) => speak(beat, line, {preset: frame, target: line.by, movement: "static"}));
    }
    if (bi === 0 && shots[0].camera.preset === "wide") shots[0].camera.preset = "closeup";
  }

  const durationSec = Number(t.toFixed(3));
  return {
    version: "shot/1",
    id: story.id,
    title: story.title,
    fps,
    format: {aspect: story.format?.aspect || "9:16", ...size, lang},
    setting: story.setting || {id: "void"},
    cast,
    shots,
    durationSec,
    soundtrack: {
      dialogue,
      sfx,
      music: {mood: story.music?.mood || "bouncy-comic", bpm: story.music?.bpm || 116, startSec: 0, endSec: durationSec,
        // Drop the music out for the turn's held silence: comedy needs the gap.
        dropouts: shots.filter((s) => s.role === "turn" && s.camera.preset === "two_shot").map((s) => ({startSec: s.startSec, endSec: s.startSec + s.durationSec}))}
    },
    captions,
    source: {storyId: story.id, structure: story.format?.structure || null}
  };
}

// Lines in the same order and with the same keys the compiler uses.
export function storyLines(story) {
  return story.beats.flatMap((b) => (b.lines || []).map((l, i) => ({key: `${b.id}:${i}`, by: l.by, text: l.text, emotion: l.emotion || "neutral"})));
}
