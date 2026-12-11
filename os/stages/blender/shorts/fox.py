"""Fox at golden hour: a rigged, animated asset (Khronos glTF sample "Fox") in a procedural meadow.

  python fox.py --glb Fox.glb --out frames/ [--scale 1] [--samples 64] [--device gpu] [--frames a:b[:step]] [--grass 1.0]

Fox model: PixelMannen (CC0); rigging & animation: tomkranis (CC-BY 4.0); glTF conversion:
@AsoboStudio and @scurest (CC-BY 4.0). Source: KhronosGroup/glTF-Sample-Assets. Credit them when publishing.
Ground, grass, trees, sky and camera are generated here.
"""
import argparse
import math
import os
import random
import sys
import time

import bpy
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument("--glb", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--scale", type=float, default=1.0)
ap.add_argument("--samples", type=int, default=64)
ap.add_argument("--device", default="cpu")
ap.add_argument("--frames", default="")
ap.add_argument("--grass", type=float, default=1.0)
ap.add_argument("--dur", type=float, default=20.0)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])

FPS = 30
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS
N = int(args.dur * FPS)
sc.frame_start, sc.frame_end = 1, N
sc.render.resolution_x = round(1080 * args.scale / 2) * 2
sc.render.resolution_y = round(1920 * args.scale / 2) * 2
sc.render.image_settings.file_format = "JPEG"
sc.render.image_settings.quality = 93
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Base Contrast"
sc.render.engine = "CYCLES"
sc.cycles.samples = args.samples
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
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
            print("[fox] GPU", backend, [d.name for d in gpus], flush=True)
            break

# ---------- sky + sun (golden hour, sun low behind the fox's path) ----------
world = bpy.data.worlds.new("sky")
sc.world = world
nt = world.node_tree
sky = nt.nodes.new("ShaderNodeTexSky")
for attr, val in (("sky_type", "NISHITA"), ("sun_elevation", math.radians(2.5)), ("sun_rotation", math.radians(180)), ("altitude", 50), ("air_density", 1.4), ("dust_density", 3.0)):
    try:
        setattr(sky, attr, val)
    except (AttributeError, TypeError):
        pass
bg = nt.nodes["Background"]
bg.inputs["Strength"].default_value = 0.5
nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
sun_d = bpy.data.lights.new("sun", "SUN")
sun_d.energy = 5.0
sun_d.color = (1.0, 0.6, 0.3)
sun_d.angle = math.radians(1.5)
sun = bpy.data.objects.new("sun", sun_d)
sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(87), 0, math.radians(200))  # light travels toward -Y: back-light for a camera looking +Y


def mat(name, color, rough=0.8):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    return m


# ---------- ground ----------
bpy.ops.mesh.primitive_grid_add(x_subdivisions=160, y_subdivisions=160, size=120, location=(0, 40, 0))
ground = bpy.context.active_object
tex = bpy.data.textures.new("hills", "CLOUDS")
tex.noise_scale = 18
disp = ground.modifiers.new("hills", "DISPLACE")
disp.texture = tex
disp.strength = 2.2
disp.mid_level = 0.5
bpy.ops.object.modifier_apply(modifier="hills")
bpy.ops.object.shade_smooth()
# flatten a strip along the fox path (x≈0) so paws stay on the ground
for v in ground.data.vertices:
    w = max(0.0, 1 - abs(v.co.x) / 6)
    v.co.z *= 1 - w
gmat = mat("soil", (0.09, 0.07, 0.03, 1), 0.95)
ground.data.materials.append(gmat)

# grass: hair particles with children, coloured from base green to sunlit tips
grass_m = bpy.data.materials.new("grass")
gb = grass_m.node_tree.nodes["Principled BSDF"]
hi = grass_m.node_tree.nodes.new("ShaderNodeHairInfo")
ramp = grass_m.node_tree.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.03, 0.06, 0.01, 1)
ramp.color_ramp.elements[1].color = (0.45, 0.42, 0.08, 1)
grass_m.node_tree.links.new(hi.outputs["Intercept"], ramp.inputs["Fac"])
grass_m.node_tree.links.new(ramp.outputs["Color"], gb.inputs["Base Color"])
gb.inputs["Roughness"].default_value = 0.6
ground.data.materials.append(grass_m)
# grass grows from a copy of the ground near the path (the camera never sees far grass up close)
patch = ground.copy()
patch.data = ground.data.copy()
sc.collection.objects.link(patch)
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = patch
patch.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
for v in patch.data.vertices:
    v.select = abs(v.co.x) > 9 or abs(v.co.x) < 0.4 or not (-12 < v.co.y + 40 < 60)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.delete(type="VERT")
bpy.ops.object.mode_set(mode="OBJECT")
patch.hide_render = False
patch.location.z += 0.002
psm = patch.modifiers.new("grass", "PARTICLE_SYSTEM")
ps = psm.particle_system.settings
ps.type = "HAIR"
ps.count = int(120000 * args.grass)
ps.hair_length = 0.45
ps.use_advanced_hair = True
ps.factor_random = 0.25
ps.normal_factor = 1.0
ps.child_type = "INTERPOLATED"
ps.rendered_child_count = 8
ps.child_length = 1.0
ps.child_length_threshold = 0.3
ps.clump_factor = 0.4
ps.roughness_2 = 0.08
ps.roughness_endpoint = 0.05
ps.material = 2
ps.root_radius = 0.004
ps.tip_radius = 0.0
ps.display_step = 3
ps.render_step = 3
ps.use_hair_bspline = True
ps.radius_scale = 1.0
ps.root_radius = 0.0035
ps.hair_length = 0.2

# trees: low-poly cones as silhouettes against the sun
rnd = random.Random(3)
tree_m = mat("pine", (0.02, 0.04, 0.02, 1), 0.9)
for i in range(26):
    x = rnd.choice([-1, 1]) * rnd.uniform(7, 30)
    y = rnd.uniform(15, 95)
    h = rnd.uniform(4, 9)
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=h * 0.28, depth=h, location=(x, y, h / 2 + 0.5))
    bpy.context.active_object.data.materials.append(tree_m)

# ---------- fox ----------
bpy.ops.import_scene.gltf(filepath=args.glb)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
for o in bpy.data.objects:
    if o.name == "Icosphere":
        bpy.data.objects.remove(o)
arm.scale = (0.011, 0.011, 0.011)
arm.rotation_euler = (math.radians(90), 0, 0)  # glTF Y-up -> keep importer result, face +Y below
acts = {a.name: a for a in bpy.data.actions}
ad = arm.animation_data or arm.animation_data_create()
ad.action = None
# timeline: survey, walk, run (NLA strips with cross-fades)
T_WALK, T_RUN = 6.0, 12.5
plan = [("Survey", 1, int(T_WALK * FPS) + 8), ("Walk", int(T_WALK * FPS) - 8, int(T_RUN * FPS) + 6), ("Run", int(T_RUN * FPS) - 6, N + 1)]
for name, f0, f1 in plan:
    tr = ad.nla_tracks.new()
    act = acts[name]
    st = tr.strips.new(name, f0, act)
    length = act.frame_range[1] - act.frame_range[0]
    st.repeat = max(1.0, (f1 - f0) / max(1, length))
    st.blend_in = 8 if name != "Survey" else 0
    st.extrapolation = "NOTHING" if name != "Run" else "HOLD_FORWARD"
WALK_V, RUN_V = 1.15, 5.2  # m/s, matched by eye to the stride length at this scale


def fox_y(t):
    if t < T_WALK:
        return 0.0
    if t < T_RUN:
        return (t - T_WALK) * WALK_V
    return (T_RUN - T_WALK) * WALK_V + (t - T_RUN) * RUN_V


arm.rotation_euler = (math.radians(90), 0, math.radians(180))  # nose toward +Y (into the sunset)
fox_mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm)

# ---------- camera ----------
camd = bpy.data.cameras.new("cam")
camd.sensor_fit = "HORIZONTAL"
camd.dof.use_dof = True
cam = bpy.data.objects.new("cam", camd)
sc.collection.objects.link(cam)
sc.camera = cam


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def camera_at(t):
    fy = fox_y(t)
    if t < T_WALK:  # slow low dolly around the sitting fox
        u = t / T_WALK
        ang = math.radians(-35 + 45 * smooth(u))
        dist = 3.2 - 0.6 * u
        pos = Vector((math.sin(ang) * dist, fy - math.cos(ang) * dist, 0.45))
        look = Vector((0, fy + 0.2, 0.45))
        lens = 50
    elif t < T_RUN:  # tracking side-front shot at the fox's speed
        u = (t - T_WALK) / (T_RUN - T_WALK)
        pos = Vector((1.9 - 0.6 * u, fy - 2.2 + 0.4 * u, 0.35))
        look = Vector((0, fy + 0.3, 0.4))
        lens = 40
    else:  # camera stops; the fox runs off into the sun
        stop_y = fox_y(T_RUN) - 2.6
        u = smooth((t - T_RUN) / 2.0)
        pos = Vector((0.9, stop_y + 0.6 * u, 0.3 + 0.25 * u))
        look = Vector((0, max(fy, stop_y + 3) * (1 - u) + (stop_y + 25) * u, 0.4 + 1.5 * u))
        lens = 40 - 8 * u
    cam.location = pos
    cam.rotation_euler = (look - pos).to_track_quat("-Z", "Y").to_euler()
    camd.lens = lens
    camd.dof.focus_distance = max(0.5, (Vector((0, fy, 0.4)) - pos).length)
    camd.dof.aperture_fstop = 2.0


os.makedirs(args.out, exist_ok=True)
spec = [int(x) for x in args.frames.split(":")] if args.frames else [0, N]
a, b_, step = (spec + [1])[:3]
b_ = min(b_, N)


def apply(scene, *_):
    t = (scene.frame_current - 1) / FPS
    arm.location = (0, fox_y(t), 0)
    camera_at(t)


# frames are 1-based here because the NLA strips start at 1; files are numbered from 0
bpy.app.handlers.frame_change_pre.append(apply)
sc.render.use_persistent_data = True
sc.frame_start, sc.frame_end, sc.frame_step = a + 1, b_, step
sc.render.filepath = os.path.join(args.out, "tmp#####")
t1 = time.time()
bpy.ops.render.render(animation=True)
for f in range(a + 1, b_ + 1, step):  # shift 1-based output to 0-based names
    src = os.path.join(args.out, f"tmp{f:05d}.jpg")
    if os.path.exists(src):
        os.replace(src, os.path.join(args.out, f"{f - 1:05d}.jpg"))
n_done = len(range(a, b_, step))
print(f"[fox] rendered {n_done} frames in {time.time() - t1:.0f}s ({(time.time() - t1) / max(1, n_done):.2f}s/frame)", flush=True)
