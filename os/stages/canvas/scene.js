// Canvas stage, browser side. Draws picture only: sets, characters, props, camera.
// No text is drawn here; captions and titles belong to the post layer.
(function () {
  const PRESET = {
    // visible width in meters at 9:16, and the height (m) the frame centers on
    wide: {w: 3.6, cy: 1.35},
    two_shot: {w: 2.8, cy: 1.3},
    medium: {w: 1.25, cy: 1.22},
    over_shoulder: {w: 1.9, cy: 1.35},
    closeup: {w: 0.8, cy: 1.52}
  };
  const SETS = {
    office: {wall: "#e9e4d8", floor: "#b9a58a", accent: "#5b7bd5", window: true, sky: ["#9fd3ff", "#d9f0ff"], items: ["desk", "plant", "lamp", "board"]},
    apartment: {wall: "#f3e1c7", floor: "#a77b55", accent: "#e0675a", window: true, sky: ["#ffd29f", "#fff1d6"], items: ["sofa", "plant", "frame"]},
    bedroom: {wall: "#d9e3f7", floor: "#9c8064", accent: "#8a6fd1", window: true, sky: ["#2b3a67", "#6f86c6"], items: ["bed", "lamp", "frame"]},
    street: {wall: null, floor: "#6d6f78", accent: "#f5c542", window: false, sky: ["#7cc6ff", "#e6f6ff"], items: ["buildings", "pole"]},
    rooftop: {wall: null, floor: "#8b8f99", accent: "#ff8a5b", window: false, sky: ["#ff9a6b", "#ffd9a1"], items: ["skyline", "rail"]},
    void: {wall: "#20232d", floor: "#14161d", accent: "#ffcc4d", window: false, sky: null, items: []}
  };

  let ir, ctx, W, H, castById;

  function easeOut(x) { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); }
  function ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }

  function shotAt(t) {
    const shots = ir.shots;
    for (let i = shots.length - 1; i >= 0; i -= 1) if (t >= shots[i].startSec) return shots[i];
    return shots[0];
  }

  function cameraFor(shot, t) {
    const local = t - shot.startSec;
    const p = local / shot.durationSec;
    const cam = shot.camera;
    const preset = PRESET[cam.preset] || PRESET.medium;
    // fit the preset's width to the frame aspect: vertical frames use width, wide frames use height
    const aspect = W / H;
    let visW = preset.w * (aspect > 1 ? 1.9 : 1);
    let cx, cy = preset.cy;
    if (cam.target === "two" || !castById[cam.target]) {
      const xs = ir.cast.map((c) => c.mark.x);
      cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    } else {
      const c = castById[cam.target];
      cx = c.mark.x;
      if (cam.preset === "over_shoulder") cx = c.mark.x * 0.55; // pull toward the other actor's shoulder
      if (cam.preset === "closeup") cx += c.facing * 0.06;
    }
    let zoom = 1;
    switch (cam.movement) {
      case "push_in": zoom = 1 + 0.14 * ease(p); break;
      case "slow_push_in": zoom = 1 + 0.07 * ease(p); break;
      case "pull_out": zoom = 1.16 - 0.16 * ease(p); break;
      case "crash_zoom": zoom = 0.62 + 0.38 * easeOut(local / 0.16) + 0.04 * ease(p); break;
      case "punch_in": zoom = 1 + 0.16 * easeOut(local / 0.1); break;
    }
    let sx = 0, sy = 0;
    if (cam.shake) {
      const k = cam.shake * Math.max(0, 1 - local / 0.45);
      sx = (hash(t * 91) - 0.5) * 0.08 * k;
      sy = (hash(t * 57 + 3) - 0.5) * 0.08 * k;
    }
    const scale = (W / visW) * zoom;
    return {cx: cx + sx, cy: cy + sy, scale};
  }

  function toScreen(cam, x, y, depth = 1) {
    // depth < 1 is background parallax
    return [W / 2 + (x - cam.cx * depth) * cam.scale, H / 2 - (y - cam.cy) * cam.scale];
  }

  function drawSet(cam, t) {
    const set = SETS[ir.setting?.id] || SETS.void;
    const groundY = toScreen(cam, 0, 0)[1];
    if (set.sky) {
      const g = ctx.createLinearGradient(0, 0, 0, groundY);
      g.addColorStop(0, set.sky[0]); g.addColorStop(1, set.sky[1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (set.wall) {
      ctx.fillStyle = set.wall;
      ctx.fillRect(0, 0, W, groundY);
      // wainscot stripe
      const [, sy] = toScreen(cam, 0, 0.95);
      ctx.fillStyle = shade(set.wall.startsWith("#") ? set.wall : "#cccccc", 0.92);
      ctx.fillRect(0, sy, W, groundY - sy);
      if (set.window) {
        const [wx, wy] = toScreen(cam, -1.6, 2.5, 0.9);
        const ww = 1.3 * cam.scale, wh = 1.2 * cam.scale;
        const g = ctx.createLinearGradient(0, wy, 0, wy + wh);
        g.addColorStop(0, set.sky[0]); g.addColorStop(1, set.sky[1]);
        ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
        // skyline in window
        ctx.fillStyle = "rgba(40,60,90,0.35)";
        for (let i = 0; i < 6; i += 1) {
          const bh = (0.25 + hash(i + 1) * 0.6) * cam.scale;
          ctx.fillRect(wx + i * ww / 6, wy + wh - bh, ww / 6 - 3, bh);
        }
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(4, 0.05 * cam.scale);
        ctx.strokeRect(wx, wy, ww, wh);
        ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.stroke();
      }
    } else if (set.items.includes("buildings") || set.items.includes("skyline")) {
      for (let i = -8; i < 9; i += 1) {
        const bw = 0.9 + hash(i + 7) * 0.8, bh = 1.8 + hash(i + 3) * 3.5;
        const [bx, by] = toScreen(cam, i * 1.05, bh, 0.55);
        ctx.fillStyle = i % 2 ? "#8aa0c8" : "#9fb3d8";
        if (ir.setting?.id === "rooftop") ctx.fillStyle = i % 2 ? "#c7826f" : "#d99a80";
        ctx.fillRect(bx, by, bw * cam.scale, groundY - by);
        ctx.fillStyle = "rgba(255,255,230,0.55)";
        for (let wy2 = 0.3; wy2 < bh - 0.3; wy2 += 0.45) for (let wx2 = 0.15; wx2 < bw - 0.2; wx2 += 0.3) {
          if (hash(i * 31 + wy2 * 7 + wx2) > 0.45) {
            const [px, py] = toScreen(cam, i * 1.05 + wx2, bh - wy2, 0.55);
            ctx.fillRect(px, py, 0.12 * cam.scale, 0.18 * cam.scale);
          }
        }
      }
    }
    // floor
    ctx.fillStyle = set.floor; ctx.fillRect(0, groundY, W, H - groundY);
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    for (let i = -20; i < 20; i += 1) { const [fx] = toScreen(cam, i * 0.6, 0); ctx.fillRect(fx, groundY, 2, H - groundY); }
    // set dressing
    const item = (name, x) => {
      const [ix, iy] = toScreen(cam, x, 0, 0.97);
      const s = cam.scale;
      ctx.save(); ctx.translate(ix, iy);
      if (name === "desk") { ctx.fillStyle = "#8b5e3c"; ctx.fillRect(-0.6 * s, -0.75 * s, 1.2 * s, 0.08 * s); ctx.fillRect(-0.55 * s, -0.75 * s, 0.06 * s, 0.75 * s); ctx.fillRect(0.49 * s, -0.75 * s, 0.06 * s, 0.75 * s); ctx.fillStyle = "#2d3142"; ctx.fillRect(-0.25 * s, -1.15 * s, 0.5 * s, 0.34 * s); }
      if (name === "plant") { ctx.fillStyle = "#c0623b"; ctx.fillRect(-0.15 * s, -0.4 * s, 0.3 * s, 0.4 * s); ctx.fillStyle = "#3f9b5b"; for (let k = 0; k < 5; k += 1) { ctx.beginPath(); ctx.ellipse((k - 2) * 0.08 * s, -0.6 * s - Math.abs(k - 2) * -0.05 * s, 0.09 * s, 0.25 * s, (k - 2) * 0.35, 0, Math.PI * 2); ctx.fill(); } }
      if (name === "lamp") { ctx.fillStyle = "#444"; ctx.fillRect(-0.02 * s, -1.5 * s, 0.04 * s, 1.5 * s); ctx.fillStyle = set.accent; ctx.beginPath(); ctx.moveTo(-0.2 * s, -1.45 * s); ctx.lineTo(0.2 * s, -1.45 * s); ctx.lineTo(0.12 * s, -1.75 * s); ctx.lineTo(-0.12 * s, -1.75 * s); ctx.fill(); }
      if (name === "board") { ctx.fillStyle = "#fff"; ctx.fillRect(-0.6 * s, -2.2 * s, 1.2 * s, 0.75 * s); ctx.strokeStyle = "#999"; ctx.lineWidth = 3; ctx.strokeRect(-0.6 * s, -2.2 * s, 1.2 * s, 0.75 * s); ctx.strokeStyle = set.accent; ctx.lineWidth = 0.02 * s; ctx.beginPath(); ctx.moveTo(-0.5 * s, -1.6 * s); ctx.lineTo(-0.2 * s, -1.85 * s); ctx.lineTo(0.1 * s, -1.7 * s); ctx.lineTo(0.45 * s, -2.05 * s); ctx.stroke(); }
      if (name === "sofa") { ctx.fillStyle = set.accent; ctx.fillRect(-0.9 * s, -0.75 * s, 1.8 * s, 0.35 * s); ctx.fillRect(-0.9 * s, -0.45 * s, 1.8 * s, 0.3 * s); ctx.fillStyle = shade(set.accent, 0.8); ctx.fillRect(-1 * s, -0.6 * s, 0.15 * s, 0.45 * s); ctx.fillRect(0.85 * s, -0.6 * s, 0.15 * s, 0.45 * s); }
      if (name === "bed") { ctx.fillStyle = "#fff"; ctx.fillRect(-1 * s, -0.5 * s, 2 * s, 0.25 * s); ctx.fillStyle = set.accent; ctx.fillRect(-0.6 * s, -0.55 * s, 1.6 * s, 0.2 * s); ctx.fillStyle = "#6b4f3a"; ctx.fillRect(-1.05 * s, -0.9 * s, 0.1 * s, 0.9 * s); ctx.fillRect(-1 * s, -0.25 * s, 2 * s, 0.1 * s); }
      if (name === "frame") { ctx.fillStyle = "#6b4f3a"; ctx.fillRect(-0.3 * s, -2.1 * s, 0.6 * s, 0.45 * s); ctx.fillStyle = set.accent; ctx.fillRect(-0.25 * s, -2.05 * s, 0.5 * s, 0.35 * s); }
      if (name === "pole") { ctx.fillStyle = "#3b3f4a"; ctx.fillRect(-0.04 * s, -3 * s, 0.08 * s, 3 * s); ctx.fillStyle = set.accent; ctx.beginPath(); ctx.arc(0.15 * s, -3 * s, 0.12 * s, 0, Math.PI * 2); ctx.fill(); }
      if (name === "rail") { ctx.strokeStyle = "#444a55"; ctx.lineWidth = 0.04 * s; for (let k = -6; k <= 6; k += 1) { ctx.beginPath(); ctx.moveTo(k * 0.35 * s, 0); ctx.lineTo(k * 0.35 * s, -1.05 * s); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-2.2 * s, -1.05 * s); ctx.lineTo(2.2 * s, -1.05 * s); ctx.stroke(); }
      ctx.restore();
    };
    const positions = [-2.4, 2.3, -3.6, 3.5];
    set.items.filter((n) => !["buildings", "skyline"].includes(n)).forEach((n, i) => item(n, positions[i % positions.length]));
  }

  function speakingAmount(shot, id, t) {
    const local = t - shot.startSec;
    for (const s of shot.speaking || []) {
      if (s.by === id && local >= s.atSec && local <= s.atSec + s.durationSec) {
        const k = (local - s.atSec) * 9.5;
        return 0.35 + 0.65 * Math.abs(Math.sin(k)) * (0.6 + 0.4 * hash(Math.floor(k)));
      }
    }
    return 0;
  }

  function drawCharacter(cam, member, actor, shot, t) {
    const s = cam.scale;
    const color = member.look?.color || "#4f8cff";
    const emo = actor.emotion || "neutral";
    const talk = speakingAmount(shot, member.id, t);
    const local = t - shot.startSec;
    const breath = Math.sin(t * 2.2 + member.mark.x) * 0.012;
    const hop = (emo === "shock" || emo === "scared") ? Math.max(0, 0.06 * Math.sin(Math.min(1, local / 0.25) * Math.PI)) : 0;
    const bob = talk ? Math.abs(Math.sin(local * 6)) * 0.015 : 0;
    const shiver = emo === "scared" ? Math.sin(t * 60) * 0.008 : 0;
    const angry = emo === "angry" ? Math.sin(t * 40) * 0.004 : 0;
    const x = member.mark.x + shiver + angry;
    const [px, py] = toScreen(cam, x, hop + bob);
    const f = member.facing;
    const isRobot = member.archetype === "robot";
    ctx.save();
    ctx.translate(px, py);
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath(); ctx.ellipse(0, 0, 0.32 * s, 0.05 * s, 0, 0, Math.PI * 2); ctx.fill();
    const stretch = 1 + breath + (emo === "shock" ? 0.04 : 0) - (emo === "sad" ? 0.03 : 0);
    ctx.scale(1, stretch);
    // legs
    ctx.fillStyle = shade(color, 0.45);
    ctx.fillRect(-0.13 * s, -0.55 * s, 0.1 * s, 0.55 * s);
    ctx.fillRect(0.03 * s, -0.55 * s, 0.1 * s, 0.55 * s);
    // body
    ctx.fillStyle = color;
    roundRect(-0.24 * s, -1.25 * s, 0.48 * s, 0.75 * s, 0.16 * s); ctx.fill();
    if (member.archetype === "boss") { ctx.fillStyle = "#c0392b"; ctx.beginPath(); ctx.moveTo(0, -1.2 * s); ctx.lineTo(0.05 * s, -0.85 * s); ctx.lineTo(0, -0.78 * s); ctx.lineTo(-0.05 * s, -0.85 * s); ctx.fill(); }
    // arms: gesture while talking, up when shocked, crossed-ish when deadpan
    ctx.strokeStyle = shade(color, 0.8); ctx.lineCap = "round"; ctx.lineWidth = 0.09 * s;
    const armLift = emo === "shock" || emo === "scared" ? 0.45 : (talk ? 0.15 + 0.12 * Math.sin(local * 5) : 0);
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 0.22 * s, -1.12 * s);
      const front = side === f;
      const lift = front ? armLift : armLift * 0.6;
      ctx.lineTo(side * (0.34 + lift * 0.2) * s, (-0.75 - lift) * s);
      ctx.stroke();
    }
    // head
    const headY = -1.55 * s;
    const hr = 0.27 * s;
    ctx.fillStyle = isRobot ? "#d9dde6" : "#ffd9b8";
    if (isRobot) { roundRect(-hr, headY - hr * 0.95, hr * 2, hr * 1.9, 0.08 * s); ctx.fill(); ctx.strokeStyle = "#8a93a6"; ctx.lineWidth = 0.025 * s; ctx.beginPath(); ctx.moveTo(0, headY - hr); ctx.lineTo(0, headY - hr * 1.45); ctx.stroke(); ctx.fillStyle = emo === "angry" ? "#ff4d4d" : "#ffcc4d"; ctx.beginPath(); ctx.arc(0, headY - hr * 1.5, 0.045 * s, 0, Math.PI * 2); ctx.fill(); }
    else {
      const skins = ["#ffd9b8", "#f1c27d", "#e0ac69", "#ffe0c4", "#c68642"];
      ctx.fillStyle = skins[Math.floor(hash(member.id.length * 7 + member.id.charCodeAt(0)) * skins.length)];
      ctx.beginPath(); ctx.arc(0, headY, hr, 0, Math.PI * 2); ctx.fill();
      drawHair(member, headY, hr, s, f, color);
    }
    // face, offset toward facing direction
    const fx = f * 0.05 * s;
    drawFace(fx, headY, s, emo, talk, t, isRobot);
    ctx.restore();
  }

  function drawHair(member, headY, hr, s, f, color) {
    const hair = member.look?.hair || shade(color, 0.3);
    ctx.fillStyle = hair;
    const style = member.look?.hairStyle || {boss: "side", fool: "spiky", schemer: "slick", straight: "bowl", narrator: "long"}[member.archetype] || "bowl";
    ctx.beginPath();
    if (style === "spiky") {
      ctx.moveTo(-hr * 1.02, headY - hr * 0.45);
      for (let k = 0; k <= 6; k += 1) { const a = Math.PI + k / 6 * Math.PI; const r = k % 2 ? hr * 1.35 : hr * 1.02; ctx.lineTo(Math.cos(a) * r, headY - hr * 0.45 + Math.sin(a) * r * 0.85); }
      ctx.closePath(); ctx.fill();
    } else if (style === "side") {
      ctx.arc(0, headY, hr * 1.03, Math.PI * 1.08, Math.PI * 1.35); ctx.lineTo(-hr * 0.7, headY - hr * 0.35); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, headY, hr * 1.03, Math.PI * 1.65, Math.PI * 1.92); ctx.lineTo(hr * 0.7, headY - hr * 0.35); ctx.closePath(); ctx.fill();
    } else if (style === "slick") {
      ctx.ellipse(-f * hr * 0.12, headY - hr * 0.55, hr * 1.05, hr * 0.55, -f * 0.15, Math.PI, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(f * hr * 0.55, headY - hr * 0.62, hr * 0.45, hr * 0.28, f * 0.5, 0, Math.PI * 2); ctx.fill();
    } else if (style === "long") {
      ctx.arc(0, headY - hr * 0.1, hr * 1.12, Math.PI, Math.PI * 2); ctx.lineTo(hr * 1.12, headY + hr * 0.9); ctx.lineTo(hr * 0.75, headY + hr * 0.9); ctx.lineTo(hr * 0.8, headY - hr * 0.3); ctx.lineTo(-hr * 0.8, headY - hr * 0.3); ctx.lineTo(-hr * 0.75, headY + hr * 0.9); ctx.lineTo(-hr * 1.12, headY + hr * 0.9); ctx.closePath(); ctx.fill();
    } else {
      ctx.arc(0, headY - hr * 0.42, hr * 0.98, Math.PI * 0.98, Math.PI * 2.02); ctx.closePath(); ctx.fill();
    }
  }

  function drawFace(fx, headY, s, emo, talk, t, isRobot) {
    const eyeY = headY - 0.02 * s, ex = 0.09 * s;
    const blink = (t % 3.7) < 0.12 ? 0.15 : 1;
    ctx.fillStyle = isRobot ? "#2b6cff" : "#2a2420";
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.022 * s; ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      const cx = fx + side * ex;
      if (emo === "happy" || emo === "smug" && side === 1) {
        ctx.beginPath(); ctx.arc(cx, eyeY + 0.01 * s, 0.035 * s, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      } else if (emo === "deadpan" || emo === "annoyed") {
        ctx.fillRect(cx - 0.04 * s, eyeY - 0.005 * s, 0.08 * s, 0.022 * s);
      } else {
        const r = (emo === "shock" || emo === "scared") ? 0.045 : 0.03;
        ctx.save(); ctx.translate(cx, eyeY); ctx.scale(1, blink);
        if (emo === "shock") { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#2a2420"; ctx.beginPath(); ctx.arc(0, 0, r * 0.35 * s, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.beginPath(); ctx.arc(0, 0, r * s, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      // brows
      ctx.beginPath();
      const by = eyeY - 0.075 * s;
      if (emo === "angry") { ctx.moveTo(cx + side * 0.05 * s, by - 0.025 * s); ctx.lineTo(cx - side * 0.03 * s, by + 0.02 * s); }
      else if (emo === "sad" || emo === "scared") { ctx.moveTo(cx + side * 0.05 * s, by + 0.02 * s); ctx.lineTo(cx - side * 0.03 * s, by - 0.02 * s); }
      else if (emo === "shock" || emo === "confused" && side === 1) { ctx.moveTo(cx - 0.04 * s, by - 0.03 * s); ctx.quadraticCurveTo(cx, by - 0.06 * s, cx + 0.04 * s, by - 0.03 * s); }
      else if (emo === "smug" && side === -1) { ctx.moveTo(cx - 0.04 * s, by - 0.02 * s); ctx.lineTo(cx + 0.04 * s, by - 0.035 * s); }
      else { ctx.moveTo(cx - 0.04 * s, by); ctx.lineTo(cx + 0.04 * s, by); }
      ctx.stroke();
    }
    // mouth
    const my = headY + 0.12 * s;
    ctx.fillStyle = "#7a2e2e";
    if (talk > 0) {
      ctx.beginPath(); ctx.ellipse(fx, my, 0.06 * s, (0.012 + 0.05 * talk) * s, 0, 0, Math.PI * 2); ctx.fill();
    } else if (emo === "happy" || emo === "smug") {
      ctx.beginPath(); ctx.arc(fx + (emo === "smug" ? 0.02 * s : 0), my - 0.03 * s, 0.07 * s, Math.PI * 0.15, Math.PI * (emo === "smug" ? 0.6 : 0.85)); ctx.stroke();
    } else if (emo === "shock" || emo === "scared") {
      ctx.beginPath(); ctx.ellipse(fx, my, 0.045 * s, 0.065 * s, 0, 0, Math.PI * 2); ctx.fill();
    } else if (emo === "sad" || emo === "angry") {
      ctx.beginPath(); ctx.arc(fx, my + 0.05 * s, 0.06 * s, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
    } else if (emo === "confused") {
      ctx.beginPath(); ctx.moveTo(fx - 0.05 * s, my); ctx.quadraticCurveTo(fx - 0.015 * s, my - 0.025 * s, fx + 0.015 * s, my); ctx.quadraticCurveTo(fx + 0.04 * s, my + 0.025 * s, fx + 0.06 * s, my); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(fx - 0.05 * s, my); ctx.lineTo(fx + 0.05 * s, my); ctx.stroke();
    }
    // comic marks (drawn, not text)
    if (emo === "angry") { ctx.strokeStyle = "#e03131"; ctx.lineWidth = 0.02 * s; const vx = fx + 0.17 * s, vy = headY - 0.18 * s; for (const a of [0, 1, 2, 3]) { ctx.beginPath(); ctx.arc(vx + Math.cos(a * Math.PI / 2) * 0.03 * s, vy + Math.sin(a * Math.PI / 2) * 0.03 * s, 0.025 * s, a * Math.PI / 2 + Math.PI * 0.6, a * Math.PI / 2 + Math.PI * 1.4); ctx.stroke(); } }
    if (emo === "scared" || emo === "annoyed") { ctx.fillStyle = "#7cc8ff"; const sx = fx - 0.22 * s, sy = headY - 0.08 * s + ((t * 0.12) % 0.06) * s; ctx.beginPath(); ctx.moveTo(sx, sy - 0.05 * s); ctx.quadraticCurveTo(sx + 0.035 * s, sy + 0.01 * s, sx, sy + 0.025 * s); ctx.quadraticCurveTo(sx - 0.035 * s, sy + 0.01 * s, sx, sy - 0.05 * s); ctx.fill(); }
    if (emo === "confused") { ctx.strokeStyle = "#555"; ctx.lineWidth = 0.015 * s; ctx.beginPath(); for (let a = 0; a < 12; a += 0.3) { const r = a * 0.006 * s; ctx.lineTo(fx + 0.2 * s + Math.cos(a + t * 4) * r, headY - 0.3 * s + Math.sin(a + t * 4) * r); } ctx.stroke(); }
    if (emo === "shock") { ctx.strokeStyle = "#222"; ctx.lineWidth = 0.015 * s; for (let k = -2; k <= 2; k += 1) { const a = -Math.PI / 2 + k * 0.35; ctx.beginPath(); ctx.moveTo(fx + Math.cos(a) * 0.36 * s, headY + Math.sin(a) * 0.36 * s); ctx.lineTo(fx + Math.cos(a) * 0.46 * s, headY + Math.sin(a) * 0.46 * s); ctx.stroke(); } }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawProps(cam, shot, t) {
    for (const prop of shot.props || []) {
      const holder = castById[prop.near] || ir.cast[0];
      const local = t - shot.startSec;
      const pop = Math.min(1, easeOut(local / 0.18) * 1.15 - Math.max(0, local - 0.18) * 0.5);
      const size = 0.32 * cam.scale * Math.max(0.85, pop);
      const [px, py] = toScreen(cam, holder.mark.x + holder.facing * 0.42, 1.12 + Math.sin(t * 3) * 0.015);
      ctx.save();
      ctx.globalAlpha = 1; ctx.fillStyle = "#000";
      ctx.font = `${Math.round(size)}px "Noto Color Emoji"`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(prop.glyph, px, py);
      ctx.restore();
    }
  }

  function drawFx(shot, t) {
    const local = t - shot.startSec;
    if (shot.camera.movement === "crash_zoom" && local < 0.35) {
      // speed lines
      ctx.save(); ctx.globalAlpha = 0.5 * (1 - local / 0.35); ctx.strokeStyle = "#fff"; ctx.lineWidth = 6;
      for (let i = 0; i < 28; i += 1) { const a = i / 28 * Math.PI * 2 + hash(i) * 0.2; const r0 = Math.min(W, H) * (0.35 + hash(i + 9) * 0.1); ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); ctx.lineTo(W / 2 + Math.cos(a) * W, H / 2 + Math.sin(a) * W); ctx.stroke(); }
      ctx.restore();
    }
    if (shot.role === "turn" && shot.camera.preset === "two_shot") { ctx.fillStyle = "rgba(10,12,30,0.25)"; ctx.fillRect(0, 0, W, H); }
    // vignette
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // flash on hard comic cut
    if (local < 0.06 && (shot.camera.movement === "punch_in" || shot.camera.shake)) { ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(0, 0, W, H); }
  }

  function renderFrame(i) {
    const t = i / ir.fps;
    const shot = shotAt(t);
    const cam = cameraFor(shot, t);
    ctx.clearRect(0, 0, W, H);
    drawSet(cam, t);
    const actors = Object.fromEntries(shot.actors.map((a) => [a.id, a]));
    for (const member of ir.cast) drawCharacter(cam, member, actors[member.id] || {}, shot, t);
    drawProps(cam, shot, t);
    drawFx(shot, t);
  }

  window.DirectorCanvas = {
    init(shotIr, canvas) {
      ir = shotIr; W = ir.format.width; H = ir.format.height;
      canvas.width = W; canvas.height = H;
      ctx = canvas.getContext("2d");
      castById = Object.fromEntries(ir.cast.map((c) => [c.id, c]));
      return Math.ceil(ir.durationSec * ir.fps);
    },
    renderFrame
  };
})();
