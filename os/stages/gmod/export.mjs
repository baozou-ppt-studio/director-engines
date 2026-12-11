// GMod stage: compiles Shot IR into the existing qianwen_director Scene IR
// (director-engines/gmod). Timing is kept to the frame so the post layer can lay
// the same soundtrack and captions over the GMod capture.
// Text and sound are NOT sent to GMod: dialogue lives in post (subtitles + mix).
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const capabilities = JSON.parse(await fs.readFile(path.join(here, "capabilities.json"), "utf8"));

const HU_PER_M = 52.49;

// Stock HL2 assets that ship with GMod. Archetype -> citizen model.
const MODELS = {
  straight: "models/Humans/Group01/male_07.mdl",
  fool: "models/Humans/Group01/male_02.mdl",
  boss: "models/Humans/Group03/male_09.mdl",
  schemer: "models/Humans/Group01/male_04.mdl",
  robot: "models/Combine_Super_Soldier.mdl",
  narrator: "models/Humans/Group01/female_01.mdl"
};
const PROPS = {
  "💻": "models/props_lab/monitor01a.mdl", "📺": "models/props_c17/tv_monitor01.mdl", "📱": "models/props_lab/citizenradio.mdl",
  "📞": "models/props_trainstation/payphone_reciever001a.mdl", "⏰": "models/props_c17/clock01.mdl", "💡": "models/props_c17/light_cagelight02_on.mdl",
  "🛏️": "models/props_c17/FurnitureBed001a.mdl", "🐱": "models/props_lab/huladoll.mdl", "🥤": "models/props_junk/PopCan01a.mdl",
  "🔥": "models/props_junk/gascan001a.mdl", "📝": "models/props_lab/clipboard.mdl", "📊": "models/props_lab/clipboard.mdl",
  "🚗": "models/props_vehicles/car002a_physics.mdl", "🔌": "models/props_lab/tpplug.mdl", "🔑": "models/props_c17/TrapPropeller_Lever.mdl",
  "📉": "models/props_lab/clipboard.mdl", "🚀": "models/props_phx/rocket1.mdl", "⛺": "models/props_junk/wood_crate001a.mdl",
  "🐟": "models/props/de_inferno/goldfish.mdl", "📣": "models/props_wasteland/speakercluster01a.mdl", "🍉": "models/props_junk/watermelon01.mdl"
};
const DEFAULT_PROP = "models/props_c17/BriefCase001a.mdl";
const CAMERA = {
  preset: {wide: "wide", two_shot: "wide", medium: "medium", over_shoulder: "over_shoulder", closeup: "closeup"},
  movement: {static: "static", push_in: "slow_push_in", slow_push_in: "slow_push_in", crash_zoom: "slow_push_in", punch_in: "slow_push_in", pull_out: "pull_out"}
};

export function toGmodScene(shotIr, {map = "gm_construct", anchor = {x: 0, y: 0, z: 0}, record = "video", models = {}, props = {}} = {}) {
  const gaps = new Set();
  const actorAssets = {};
  for (const c of shotIr.cast) actorAssets[c.id] = {displayName: c.name, model: models[c.id] || models[c.archetype] || MODELS[c.archetype] || MODELS.straight};
  const propAssets = {};
  const place = (c) => ({x: anchor.x, y: anchor.y + c.mark.x * HU_PER_M, z: anchor.z, yaw: c.facing > 0 ? 90 : -90});
  const castById = Object.fromEntries(shotIr.cast.map((c) => [c.id, c]));

  const beats = shotIr.shots.map((shot) => {
    const cam = shot.camera;
    if (!CAMERA.preset[cam.preset]) gaps.add(`camera preset ${cam.preset}`);
    if (cam.movement !== "static" && !["slow_push_in", "pull_out"].includes(cam.movement)) gaps.add(`movement ${cam.movement} → slow_push_in`);
    if (cam.shake) gaps.add("camera shake 未实现（GMod addon 不支持）");
    const target = castById[cam.target] ? cam.target : shotIr.cast[0].id;
    for (const a of shot.actors) if (a.emotion && a.emotion !== "neutral") gaps.add(`表情 ${a.emotion}（citizen 模型没有表情序列，靠镜头和后期补）`);
    const beatProps = (shot.props || []).map((p) => {
      const model = props[p.glyph] || PROPS[p.glyph];
      if (!model) gaps.add(`道具 ${p.glyph} 没有映射，用公文包代替`);
      propAssets[p.id] = {model: model || DEFAULT_PROP};
      const holder = castById[p.near] || shotIr.cast[0];
      const pos = place(holder);
      return {id: p.id, position: {x: pos.x + 20, y: pos.y + holder.facing * 18, z: pos.z + 40, yaw: 0}};
    });
    return {
      shotId: shot.shotId,
      startSec: shot.startSec,
      durationSec: shot.durationSec,
      camera: {preset: CAMERA.preset[cam.preset] || "medium", target, movement: CAMERA.movement[cam.movement] || "static", fov: cam.preset === "closeup" ? 50 : 65, durationSec: shot.durationSec},
      actors: shot.actors.map((a) => ({id: a.id, action: a.action === "stand" ? "idle" : (a.action || "idle"), position: place(castById[a.id])})),
      props: beatProps
    };
  });

  return {
    scene: {
      version: "1.0",
      sceneId: shotIr.id,
      title: shotIr.title,
      gmod: {map, recording: {mode: record, name: shotIr.id.replace(/[^a-zA-Z0-9_-]/g, "_"), codec: "jpeg", fps: shotIr.fps}},
      assets: {actors: actorAssets, props: propAssets},
      beats
    },
    gaps: [...gaps]
  };
}

export async function shoot(shotIr, {out, ...options} = {}) {
  const {scene, gaps} = toGmodScene(shotIr, options);
  await fs.mkdir(path.dirname(out), {recursive: true});
  await fs.writeFile(out, JSON.stringify(scene, null, 2));
  return {
    stage: "gmod",
    scene: out,
    gaps,
    next: [
      `pnpm gmod:remote submit ${out} --record video   # 在能 SSH 到 GMod 主机的机器上`,
      "把录到的帧编码成 mp4，然后：node os/cli.mjs post <shot.json> --video <gmod.mp4>"
    ]
  };
}
