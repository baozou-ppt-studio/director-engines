"""Galton board short: 240 marbles drop through 14 rows of pegs and stack into a bell curve.

  python galton.py --out frames/ [--scale 1] [--samples 64] [--device gpu] [--frames a:b[:step]] [--engine cycles]

Physics comes from galton_sim.py (numpy, deterministic); Blender only renders. Marbles are
coloured by the bin they end up in, so a random-looking mix sorts itself into a rainbow.
Everything is generated here: no assets.
"""
import argparse
import colorsys
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import galton_sim as G  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
ap.add_argument("--scale", type=float, default=1.0)
ap.add_argument("--samples", type=int, default=64)
ap.add_argument("--engine", default="cycles")
ap.add_argument("--device", default="cpu")
ap.add_argument("--frames", default="")
ap.add_argument("--balls", type=int, default=240)
ap.add_argument("--fps", type=int, default=30)
ap.add_argument("--dur", type=float, default=25.0)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])

t0 = time.time()
cache = os.path.join(args.out, "sim.npz")
os.makedirs(args.out, exist_ok=True)
if os.path.exists(cache):
    z = np.load(cache)
    FR, T_REL = z["frames"], z["t_rel"]
else:
    FR, T_REL = G.simulate(args.balls, dur=args.dur, fps=args.fps, release=(0.8, 13.0))
    np.savez_compressed(cache, frames=FR, t_rel=T_REL)
print(f"[galton] sim {FR.shape} in {time.time() - t0:.0f}s", flush=True)
N = FR.shape[0]
end = FR[-1]
in_bin = end[:, 1] < G.Y_BIN_TOP
BIN = np.where(in_bin, np.clip(((end[:, 0] + G.HALF_W) / G.PEG_DX).astype(int), 0, G.BINS - 1), -1)
counts = np.bincount(BIN[BIN >= 0], minlength=G.BINS)
print("[galton] bins", counts.tolist(), "outside", int((~in_bin).sum()), flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
FPS = args.fps
sc.render.fps = FPS
sc.render.resolution_x = round(1080 * args.scale / 2) * 2
sc.render.resolution_y = round(1920 * args.scale / 2) * 2
sc.render.image_settings.file_format = "JPEG"
sc.render.image_settings.quality = 93
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Punchy"
if args.engine == "cycles":
    sc.render.engine = "CYCLES"
    sc.cycles.samples = args.samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    if args.device == "gpu":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
            except TypeError:
                continue
            gpus = [d for d in prefs.devices if d.type == backend]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == backend
                sc.cycles.device = "GPU"
                print("[galton] GPU", backend, [d.name for d in gpus], flush=True)
                break
elif args.engine == "workbench":
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.color_type = "MATERIAL"
else:
    sc.render.engine = "BLENDER_EEVEE"
    sc.eevee.taa_render_samples = args.samples


def lin(h):
    h = h.lstrip("#")
    return tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4)) + (1.0,)


def mat(name, rgba, rough=0.4, metal=0.0, emit=0.0, coat=0.0, transmission=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgba
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Transmission Weight"].default_value = transmission
    if emit:
        b.inputs["Emission Color"].default_value = rgba
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = rgba
    return m


def add(kind, loc, scale=(1, 1, 1), rot=(0, 0, 0), m=None, name=None):
    {"ico": lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3),
     "cube": lambda: bpy.ops.mesh.primitive_cube_add(size=1),
     "cyl": lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.5, depth=1)}[kind]()
    o = bpy.context.active_object
    o.location, o.scale, o.rotation_euler = loc, scale, rot
    if name:
        o.name = name
    if m:
        o.data.materials.append(m)
    if kind != "cube":
        bpy.ops.object.shade_smooth()
    return o


# board lies in the XZ plane; marbles sit at y = 0, the back panel behind them
R, HW = G.R, G.HALF_W
wood = mat("panel", lin("#141826"), 0.6)
brass = mat("brass", lin("#d9b36c"), 0.22, metal=1.0)
glass = mat("glass", lin("#ffffff"), 0.02, transmission=1.0)
divm = mat("divider", lin("#e9e4d8"), 0.3, coat=0.6)
mid_z = (G.Y_TOP + G.Y_FLOOR) / 2
add("cube", (0, R + 0.3, mid_z), (2 * HW + 2.4, 0.4, G.Y_TOP - G.Y_FLOOR + 2.4), m=wood, name="panel")
for s in (-1, 1):
    add("cube", (s * (HW + 0.35), 0, mid_z), (0.7, 2 * R + 0.5, G.Y_TOP - G.Y_FLOOR + 2.4), m=brass, name=f"rail{s}")
add("cube", (0, 0, G.Y_FLOOR - 0.35), (2 * HW + 1.4, 2 * R + 0.5, 0.7), m=brass, name="base")
for x, z in G.pegs():
    add("cyl", (x, 0, z), (2 * G.PEG_R, 2 * G.PEG_R, 2 * R + 0.3), (math.pi / 2, 0, 0), m=brass)
for x in G.dividers():
    h = G.Y_BIN_TOP - G.Y_FLOOR
    add("cube", (x, 0, G.Y_FLOOR + h / 2), (2 * G.DIV_HALF, 2 * R + 0.3, h), m=divm)
add("cube", (0, -R - 0.18, mid_z), (2 * HW + 0.7, 0.06, G.Y_TOP - G.Y_FLOOR), m=glass, name="front_glass")
# feed tube with a column of waiting marbles that empties over the release window
SLOT = 2 * R + 0.04
tube_bottom = G.Y_RELEASE + 0.2
add("cyl", (0, 0, tube_bottom + 14 * SLOT / 2), (2 * R + 0.22, 2 * R + 0.22, 14 * SLOT), m=glass, name="tube")
add("cyl", (0, 0, tube_bottom), (2 * R + 0.5, 2 * R + 0.5, 0.3), m=brass, name="tube_ring")

if args.engine == "workbench" or os.environ.get("GALTON_NO_GLASS"):  # workbench has no transmission; on CPU the glass pane doubles render time
    for nm in ("front_glass",) if args.engine != "workbench" else ("front_glass", "tube"):
        bpy.data.objects[nm].hide_render = True
mats = {}
for k in range(-1, G.BINS):
    if k < 0:
        mats[k] = mat("marble_x", lin("#d6d9e0"), 0.08, coat=1.0)
    else:
        used = np.nonzero(counts)[0]
        u = (k - used.min()) / max(1, used.max() - used.min())
        r, g, b = colorsys.hsv_to_rgb(0.82 * min(1.0, max(0.0, u)), 0.8, 1.0)
        mats[k] = mat(f"marble{k}", (r ** 2.2, g ** 2.2, b ** 2.2, 1), 0.1, coat=1.0)
proto_mesh = bpy.data.meshes.new_from_object(add("ico", (0, 0, -999), (1, 1, 1), name="proto"))
balls = []
for i in range(FR.shape[1]):
    me = proto_mesh.copy()
    me.materials.append(mats[int(BIN[i])])
    o = bpy.data.objects.new(f"m{i}", me)
    o.scale = (R, R, R)
    sc.collection.objects.link(o)
    balls.append(o)
waiting = []
for k in range(14):
    o = bpy.data.objects.new(f"wait{k}", proto_mesh.copy())
    o.data.materials.append(mats[int(BIN[k % len(BIN)])])
    o.scale = (R, R, R)
    o.location = (0, 0, tube_bottom + 0.35 + R + k * SLOT)
    sc.collection.objects.link(o)
    waiting.append(o)

# bell curve fitted to the real counts, drawn on the glass at the end
n_in = counts.sum()
mu = float(np.sum(np.arange(G.BINS) * counts) / max(1, n_in))
sd = math.sqrt(max(0.3, float(np.sum(counts * (np.arange(G.BINS) - mu) ** 2) / max(1, n_in))))
per_row = (G.PEG_DX - 2 * G.DIV_HALF) / (2 * R)
row_h = 2 * R * 0.87
cu = bpy.data.curves.new("bell", "CURVE")
cu.dimensions = "3D"
cu.bevel_depth = 0.08
sp = cu.splines.new("POLY")
P = 160
sp.points.add(P - 1)
for i in range(P):
    u = -0.5 + G.BINS * i / (P - 1)
    dens = n_in / (sd * math.sqrt(2 * math.pi)) * math.exp(-((u - mu) ** 2) / (2 * sd * sd))
    sp.points[i].co = (-HW + (u + 0.5) * G.PEG_DX, -R - 0.3, G.Y_FLOOR + dens / per_row * row_h + R * 0.6, 1)
bell = bpy.data.objects.new("bell", cu)
sc.collection.objects.link(bell)
bell.data.materials.append(mat("bellglow", lin("#fff2c4"), 0.3, emit=25))
REVEAL = (args.dur - 4.2, args.dur - 2.0)

world = bpy.data.worlds.new("w")
sc.world = world
world.node_tree.nodes["Background"].inputs["Color"].default_value = lin("#0b0d14")
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.5


def area(name, loc, energy, size, color="#ffffff", aim=(0, 0, -8)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.size, ld.color = energy, size, lin(color)[:3]
    o = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


area("key", (-16, -24, 16), 30000, 14, "#fff0dc")
area("fill", (20, -22, -16), 12000, 18, "#cfe0ff", aim=(0, 0, -16))
area("top", (0, -6, 28), 8000, 10, "#ffffff", aim=(0, 0, 0))

camd = bpy.data.cameras.new("cam")
camd.sensor_fit = "HORIZONTAL"
cam = bpy.data.objects.new("cam", camd)
sc.collection.objects.link(cam)
sc.camera = cam
camd.dof.use_dof = True


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


# camera keys: (t, look_z, view_width, distance)
board_mid = (G.Y_TOP + G.Y_FLOOR) / 2 - 1.0
KEYS = [(0.0, G.Y_RELEASE + 1.5, 7.5, 18), (3.5, G.Y_RELEASE - 3.0, 11, 24), (8.0, -G.ROWS * G.PEG_DY / 2, 15, 30),
        (13.5, G.Y_BIN_TOP - 3.0, 17, 32), (args.dur - 6.0, board_mid - 3.0, 2 * HW + 3, 48), (args.dur, board_mid - 3.0, 2 * HW + 2.2, 48)]


def camera_at(t):
    for (ta, za, wa, da), (tb, zb, wb, db) in zip(KEYS, KEYS[1:]):
        if ta <= t <= tb:
            u = smooth((t - ta) / (tb - ta))
            z, w, d = za + (zb - za) * u, wa + (wb - wa) * u, da + (db - da) * u
            break
    else:
        _, z, w, d = KEYS[-1]
    pos = Vector((math.sin(t * 0.3) * 2.5, -d, z + 1.5))
    look = Vector((0, 0, z))
    cam.location = pos
    cam.rotation_euler = (look - pos).to_track_quat("-Z", "Y").to_euler()
    camd.lens = 36 * (look - pos).length / w
    camd.dof.focus_distance = (look - pos).length
    camd.dof.aperture_fstop = 2.2 if t < 6 else 5.6


spec = [int(x) for x in args.frames.split(":")] if args.frames else [0, N]
a, b_, step = (spec + [1])[:3]
b_ = min(b_, N)


def apply(scene, *_):
    f = scene.frame_current
    t = f / FPS
    for o, (x, z) in zip(balls, FR[f]):
        o.location = (float(x), 0.0, float(z))
    left = int(np.sum(T_REL > t))
    for k, o in enumerate(waiting):
        o.hide_render = k >= left
    camera_at(t)
    cu.bevel_factor_end = smooth((t - REVEAL[0]) / (REVEAL[1] - REVEAL[0]))
    bell.hide_render = t < REVEAL[0]


# One animation render keeps the Cycles/OptiX session alive; a render() call per frame
# re-initialised the GPU every time (~8 s/frame on a 3090 regardless of samples).
bpy.app.handlers.frame_change_pre.append(apply)
sc.render.use_persistent_data = True
sc.frame_start, sc.frame_end, sc.frame_step = a, b_ - 1, step
sc.render.filepath = os.path.join(args.out, "#####")
sc.render.use_file_extension = True
t1 = time.time()
bpy.ops.render.render(animation=True)
n_done = len(range(a, b_, step))
print(f"[galton] rendered {n_done} frames in {time.time() - t1:.0f}s ({(time.time() - t1) / max(1, n_done):.2f}s/frame)", flush=True)
