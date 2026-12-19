"""Blender stage: Shot IR -> rendered frames.

Run with either the PyPI `bpy` module or a Blender binary:
  python scene.py job.json            (pip install bpy)
  blender -b -P scene.py -- job.json

job.json = {"shot": <Shot IR>, "frames": dir, "scale": 1, "engine": "eevee"|"cycles",
            "samples": 16, "emoji": {glyph: png}, "start": 0, "end": null, "fps": null}
Everything is built from primitives at run time, so the output is deterministic and
needs no downloaded assets (commercial use OK). Characters are stylised "beans" with
brows/eyes/mouth driven per frame from the shot's emotion, speaking and camera data.
"""
import json
import math
import os
import random
import sys
import time

import bpy
from mathutils import Euler, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
JOB = json.load(open(argv[0]))
IR = JOB["shot"]
FPS = JOB.get("fps") or IR["fps"]
TOTAL = int(round(IR["durationSec"] * FPS))

# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
W = round(IR["format"]["width"] * JOB.get("scale", 1) / 2) * 2
H = round(IR["format"]["height"] * JOB.get("scale", 1) / 2) * 2
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.fps = FPS
engine = JOB.get("engine", "eevee")
if engine == "cycles":
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    if JOB.get("device") == "gpu":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type == backend]
            except TypeError:
                continue
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == backend
                scene.cycles.device = "GPU"
                print(f"[blender] cycles on {backend}: {[d.name for d in gpus]}", flush=True)
                break
    scene.cycles.samples = JOB.get("samples", 24)
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
elif engine == "workbench":
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.light = "STUDIO"
else:
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = JOB.get("samples", 16)
    for attr in ("use_shadows", "use_raytracing"):
        if hasattr(scene.eevee, attr):
            setattr(scene.eevee, attr, attr == "use_shadows")
scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Punchy"
except TypeError:
    pass
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 93


def hexrgb(h, a=1.0):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)


MATS = {}


def mat(name, color, rough=0.5, emit=0.0, metal=0.0, coat=0.0):
    key = (name, color, rough, emit, metal, coat)
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    rgba = hexrgb(color) if isinstance(color, str) else color
    b.inputs["Base Color"].default_value = rgba
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = rgba
        b.inputs["Emission Strength"].default_value = emit
    MATS[key] = m
    return m


def obj(kind, name, loc=(0, 0, 0), scale=(1, 1, 1), material=None, parent=None, rot=(0, 0, 0), bevel=0.0, smooth=True, **kw):
    ops = {
        "sphere": lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, **kw),
        "cube": lambda: bpy.ops.mesh.primitive_cube_add(size=1, **kw),
        "cyl": lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.5, depth=1, **kw),
        "plane": lambda: bpy.ops.mesh.primitive_plane_add(size=1, **kw),
        "torus": lambda: bpy.ops.mesh.primitive_torus_add(**kw),
        "cone": lambda: bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.5, depth=1, **kw),
    }
    ops[kind]()
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.rotation_euler = rot
    if bevel:
        m = o.modifiers.new("bevel", "BEVEL")
        m.width = bevel
        m.segments = 4
        m.affect = "EDGES"
        # bevel width is in object space; keep it uniform under non-uniform scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if smooth and kind != "plane":
        bpy.ops.object.shade_smooth()
    if material:
        o.data.materials.append(material)
    if parent:
        o.parent = parent
    o.location = loc
    return o


def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    e.parent = parent
    e.location = loc
    return e


# ---------- sets ----------
SETS = {
    "bedroom": {"wall": "#f4d9c6", "floor": "#b9825a", "accent": "#7aa6c2", "sky": ("#ffd79a", "#ff9e7a")},
    "office": {"wall": "#dfe7ec", "floor": "#8b8f96", "accent": "#3a6ea5", "sky": ("#cfe8ff", "#8fc1f0")},
    "apartment": {"wall": "#efe3d0", "floor": "#a8754f", "accent": "#c96f53", "sky": ("#ffe3b3", "#f6a56b")},
    "street": {"wall": "#9aa7b5", "floor": "#55595f", "accent": "#e9b949", "sky": ("#ffd2a1", "#7a8fd1")},
    "rooftop": {"wall": "#b8c2cc", "floor": "#6e7378", "accent": "#e46a4f", "sky": ("#ffb88a", "#5b6fc4")},
    "void": {"wall": "#2a2f45", "floor": "#22263a", "accent": "#ffb02e", "sky": ("#3b4370", "#161a2e")},
}
setting = IR.get("setting", {}).get("id", "void")
P = SETS.get(setting, SETS["void"])


def gradient_sky_mat(top, bottom, strength=1.6):
    m = bpy.data.materials.new("sky")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = hexrgb(bottom)
    ramp.color_ramp.elements[1].color = hexrgb(top)
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def wood_mat(base):
    m = bpy.data.materials.new("wood")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 3.0
    wave.inputs["Distortion"].default_value = 6.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    c = hexrgb(base)
    ramp.color_ramp.elements[0].color = tuple(x * 0.7 for x in c[:3]) + (1,)
    ramp.color_ramp.elements[1].color = c
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.35
    return m


def build_set():
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = hexrgb(P["sky"][1])
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35
    outdoor = setting in ("street", "rooftop")
    floor_m = mat("floor", P["floor"], 0.8) if outdoor else wood_mat(P["floor"])
    obj("plane", "floor", (0, 1, 0), (14, 10, 1), floor_m)
    if outdoor:
        obj("plane", "skydome", (0, 6, 3), (30, 12, 1), gradient_sky_mat(*P["sky"], 1.4), rot=(math.pi / 2, 0, 0))
        rnd = random.Random(7)
        for i in range(9):
            x = -6 + i * 1.5 + rnd.uniform(-0.3, 0.3)
            h = rnd.uniform(2.5, 6.0)
            obj("cube", f"bldg{i}", (x, 4.5 + rnd.uniform(0, 1), h / 2), (1.3, 1.0, h), mat(f"b{i%3}", ["#56607a", "#6b6f8a", "#4b5470"][i % 3], 0.7))
            for k in range(int(h / 0.6)):
                if rnd.random() < 0.55:
                    obj("plane", f"win{i}_{k}", (x + rnd.choice([-0.3, 0, 0.3]), 3.98 + rnd.uniform(0, 1) * 0, 0.5 + k * 0.6), (0.22, 0.3, 1), mat("winlit", "#ffd27a", 0.5, emit=3), rot=(math.pi / 2, 0, 0))
        if setting == "rooftop":
            for i in range(-12, 13):
                obj("cyl", f"rail{i}", (i * 0.35, 1.2, 0.5), (0.04, 0.04, 1.0), mat("rail", "#d0d4d8", 0.3, metal=0.8))
            obj("cyl", "railtop", (0, 1.2, 1.0), (0.05, 0.05, 8.6), mat("rail", "#d0d4d8", 0.3, metal=0.8), rot=(0, math.pi / 2, 0))
        else:
            obj("cube", "curb", (0, 1.4, 0.06), (14, 0.4, 0.12), mat("curb", "#9a9da3", 0.8))
            obj("cyl", "lamp_pole", (-1.9, 1.6, 1.6), (0.07, 0.07, 3.2), mat("pole", "#2c2f36", 0.4, metal=0.6))
            obj("sphere", "lamp_head", (-1.9, 1.6, 3.2), (0.18, 0.18, 0.18), mat("bulb", "#ffe2a8", 0.3, emit=12))
        return
    wall_m = mat("wall", P["wall"], 0.9)
    obj("plane", "backwall", (0, 1.8, 3), (14, 6, 1), wall_m, rot=(math.pi / 2, 0, 0))
    for x in (-3.0, 3.6):
        obj("plane", f"sidewall{x}", (x, -2, 3), (8, 6, 1), wall_m, rot=(math.pi / 2, 0, math.pi / 2))
    obj("cube", "skirting", (0, 1.78, 0.06), (14, 0.04, 0.12), mat("skirt", "#ffffff", 0.6))
    # window: emissive gradient sky behind a frame
    obj("plane", "window_sky", (-1.6, 1.79, 1.75), (1.3, 1.1, 1), gradient_sky_mat(*P["sky"], 2.2), rot=(math.pi / 2, 0, 0))
    fm = mat("frame", "#ffffff", 0.5)
    for nm, loc, sc in (("wt", (-1.6, 1.76, 2.32), (1.42, 0.06, 0.07)), ("wb", (-1.6, 1.74, 1.18), (1.5, 0.12, 0.07)),
                        ("wl", (-2.27, 1.76, 1.75), (0.07, 0.06, 1.2)), ("wr", (-0.93, 1.76, 1.75), (0.07, 0.06, 1.2)),
                        ("wm", (-1.6, 1.76, 1.75), (0.04, 0.05, 1.1))):
        obj("cube", nm, loc, sc, fm, bevel=0.01)
    obj("cyl", "rug", (0, 0.1, 0.005), (3.2, 2.0, 0.01), mat("rug", P["accent"], 0.95))
    # posters
    for i, (x, c) in enumerate(((0.6, "#ff8a65"), (1.35, "#7fd1b9"))):
        obj("cube", f"poster{i}", (x, 1.77, 2.0 - i * 0.2), (0.5, 0.02, 0.65), mat(f"poster{i}", c, 0.7), bevel=0.005)
    if setting == "bedroom":
        bm = mat("bedframe", "#8a5a3c", 0.5)
        obj("cube", "bed", (2.4, 0.9, 0.22), (2.0, 1.6, 0.36), bm, bevel=0.04)
        obj("cube", "mattress", (2.4, 0.9, 0.48), (1.9, 1.5, 0.22), mat("sheet", "#ffffff", 0.9), bevel=0.08)
        obj("cube", "blanket", (2.2, 0.85, 0.6), (1.5, 1.52, 0.08), mat("blanket", P["accent"], 0.9), bevel=0.04)
        obj("cube", "headboard", (2.4, 1.72, 0.75), (2.0, 0.1, 1.1), bm, bevel=0.04)
        obj("sphere", "pillow", (2.4, 1.4, 0.68), (0.7, 0.25, 0.12), mat("pillow", "#fff4e0", 0.9))
        obj("cube", "nightstand", (1.05, 1.45, 0.3), (0.5, 0.45, 0.6), bm, bevel=0.02)
        obj("cyl", "lampbase", (1.05, 1.45, 0.72), (0.1, 0.1, 0.25), mat("lampb", "#333333", 0.4))
        obj("cone", "lampshade", (1.05, 1.45, 0.95), (0.36, 0.36, 0.3), mat("shade", "#ffe3a3", 0.8, emit=2.5))
    elif setting == "office":
        dm = mat("desk", "#d9b48a", 0.45)
        obj("cube", "desk", (2.2, 1.2, 0.72), (1.8, 0.8, 0.05), dm, bevel=0.01)
        for dx in (-0.8, 0.8):
            obj("cube", f"leg{dx}", (2.2 + dx, 1.2, 0.36), (0.05, 0.7, 0.72), mat("metal", "#555a60", 0.3, metal=0.7))
        obj("cube", "monitor", (2.2, 1.35, 1.05), (0.75, 0.04, 0.45), mat("screen", "#7fb7ff", 0.2, emit=1.8), bevel=0.01)
        obj("cyl", "plant_pot", (-2.6, 1.3, 0.25), (0.4, 0.4, 0.5), mat("pot", "#c96f53", 0.7))
        obj("sphere", "plant", (-2.6, 1.3, 0.85), (0.55, 0.55, 0.7), mat("leaf", "#4f9d5d", 0.8))
    else:
        sm = mat("sofa", P["accent"], 0.85)
        obj("cube", "sofa", (2.3, 1.3, 0.25), (2.0, 0.8, 0.5), sm, bevel=0.08)
        obj("cube", "sofaback", (2.3, 1.62, 0.65), (2.0, 0.2, 0.6), sm, bevel=0.08)
        obj("cyl", "plant_pot", (-2.6, 1.3, 0.25), (0.4, 0.4, 0.5), mat("pot", "#c96f53", 0.7))
        obj("sphere", "plant", (-2.6, 1.3, 0.85), (0.55, 0.55, 0.7), mat("leaf", "#4f9d5d", 0.8))


def light(name, kind, loc, energy, color="#ffffff", size=1.0, aim=(0, 0, 1.0)):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = hexrgb(color)[:3]
    if kind == "AREA":
        ld.size = size
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    d = Vector(aim) - Vector(loc)
    lo.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return lo


build_set()
light("key", "AREA", (-2.2, -2.8, 3.2), 650, "#fff1dc", 2.5)
light("fill", "AREA", (2.8, -2.5, 1.8), 220, "#dbe8ff", 3.0)
light("rim", "AREA", (0.5, 1.4, 3.0), 300, "#ffd9b0", 1.5, aim=(0, 0, 0.9))

# ---------- cast ----------
EMO = {  # brow_tilt(+ = angry inner-down), brow_y, lid(1 open), smile(+ up), mouth_open, head_tilt, lean, pupil
    "neutral": (0.0, 0.0, 1.0, 0.25, 0.0, 0.0, 0.0, 1.0),
    "happy": (-0.15, 0.02, 0.85, 1.0, 0.35, 0.08, 0.0, 1.0),
    "smug": (0.2, -0.01, 0.55, 0.7, 0.0, 0.15, -0.06, 1.0),
    "annoyed": (0.35, -0.01, 0.65, -0.35, 0.0, -0.05, 0.05, 1.0),
    "angry": (0.6, -0.02, 0.8, -0.8, 0.3, 0.0, 0.14, 0.8),
    "shock": (-0.25, 0.05, 1.3, -0.2, 0.9, 0.0, -0.12, 0.55),
    "sad": (-0.55, 0.0, 0.75, -0.7, 0.0, -0.15, 0.04, 1.0),
    "confused": (-0.1, 0.02, 1.0, -0.15, 0.1, 0.22, 0.0, 1.0),
    "scared": (-0.6, 0.04, 1.2, -0.6, 0.4, -0.05, -0.08, 0.6),
    "deadpan": (0.0, -0.015, 0.45, 0.0, 0.0, 0.0, 0.0, 1.0),
}
SKIN = ["#f2c7a5", "#e3b08b", "#c98d66"]
INK = mat("ink", "#1d1b22", 0.4)
WHITE = mat("eyewhite", "#ffffff", 0.25, coat=0.5)


class Actor:
    def __init__(self, c, idx):
        self.c = c
        self.robot = c.get("archetype") == "robot"
        self.base = Vector((c["mark"]["x"] * 1.25, c["mark"].get("y", 0) * 1.0, 0))
        self.facing = c.get("facing", 1)
        self.root = empty(f"{c['id']}_root", self.base)
        self.root.rotation_euler = (0, 0, self.facing * math.radians(42))
        body_color = c.get("look", {}).get("color", "#4f8cff")
        glow = mat(f"{c['id']}_glow", "#e8fbff", 0.3, emit=6)
        if self.robot:  # a walking smartphone: rounded slab, face on the screen
            self.body = obj("cube", f"{c['id']}_body", (0, 0, 0.86), (0.62, 0.16, 1.22), mat(f"{c['id']}_shell", body_color, 0.3, coat=1.0), self.root, bevel=0.1)
            self.head = empty(f"{c['id']}_head", (0, 0, 1.0), self.root)
            obj("cube", f"{c['id']}_screen", (0, -0.075, 0.0), (0.5, 0.02, 0.82), mat("screen_dark", "#10131c", 0.15, coat=1.0), self.head, bevel=0.04)
            eye_m, eye_r, face_y, face_z = glow, 0.07, -0.095, 0.12
            self.cheek = obj("sphere", f"{c['id']}_cam", (0.0, -0.08, 0.5), (0.03, 0.01, 0.03), INK, self.head)
            for s in (-1, 1):
                obj("cyl", f"{c['id']}_leg{s}", (s * 0.15, 0, 0.12), (0.07, 0.07, 0.26), INK, self.root)
                obj("sphere", f"{c['id']}_foot{s}", (s * 0.15, -0.04, 0.02), (0.09, 0.13, 0.05), INK, self.root)
            self.arms = [obj("cyl", f"{c['id']}_arm{s}", (s * 0.36, 0, 0.75), (0.05, 0.05, 0.4), INK, self.root) for s in (-1, 1)]
        else:
            skin = mat(f"skin{idx}", SKIN[idx % 3], 0.55)
            self.body = obj("sphere", f"{c['id']}_body", (0, 0, 0.48), (0.3, 0.24, 0.42), mat(f"{c['id']}_shirt", body_color, 0.7), self.root)
            self.head = empty(f"{c['id']}_head", (0, 0, 1.08), self.root)
            obj("sphere", f"{c['id']}_skull", (0, 0, 0), (0.3, 0.29, 0.3), skin, self.head)
            obj("sphere", f"{c['id']}_hair", (0, 0.04, 0.09), (0.315, 0.3, 0.24), mat(f"hair{idx}", ["#2b2420", "#4a2f22", "#1c1c24"][idx % 3], 0.6), self.head)
            for s in (-1, 1):
                obj("sphere", f"{c['id']}_ear{s}", (s * 0.29, 0, -0.01), (0.05, 0.035, 0.07), skin, self.head)
                obj("cyl", f"{c['id']}_leg{s}", (s * 0.12, 0, 0.1), (0.1, 0.1, 0.22), mat("pants", "#3a3f4b", 0.8), self.root)
                obj("sphere", f"{c['id']}_shoe{s}", (s * 0.12, -0.05, 0.03), (0.11, 0.16, 0.06), INK, self.root)
            self.arms = [obj("sphere", f"{c['id']}_arm{s}", (s * 0.3, 0, 0.55), (0.08, 0.08, 0.24), mat(f"{c['id']}_shirt", body_color, 0.7), self.root) for s in (-1, 1)]
            eye_m, eye_r, face_y, face_z = WHITE, 0.065, -0.245, 0.02
            obj("sphere", f"{c['id']}_blush_l", (-0.17, -0.235, -0.07), (0.05, 0.01, 0.03), mat("blush", "#ff8f8f", 0.8), self.head, rot=(0, 0, math.radians(-30)))
            obj("sphere", f"{c['id']}_blush_r", (0.17, -0.235, -0.07), (0.05, 0.01, 0.03), mat("blush", "#ff8f8f", 0.8), self.head, rot=(0, 0, math.radians(30)))
        self.face_y, self.face_z = face_y, face_z
        self.eyes, self.pupils, self.brows = [], [], []
        for s in (-1, 1):
            e = obj("sphere", f"{c['id']}_eye{s}", (s * 0.1, face_y, face_z), (eye_r, eye_r * 0.45, eye_r * 1.15), eye_m, self.head)
            self.eyes.append(e)
            if not self.robot:
                self.pupils.append(obj("sphere", f"{c['id']}_pupil{s}", (s * 0.1, face_y - 0.03, face_z), (0.032, 0.015, 0.036), INK, self.head))
            self.brows.append(obj("cube", f"{c['id']}_brow{s}", (s * 0.1, face_y - 0.01, face_z + 0.11), (0.1, 0.02, 0.022), eye_m if self.robot else INK, self.head, bevel=0.009))
        # mouth: a bezier stroke whose middle point bends for smile/frown + a dark oval that opens
        cu = bpy.data.curves.new(f"{c['id']}_mouth", "CURVE")
        cu.dimensions = "3D"
        cu.bevel_depth = 0.011
        cu.bevel_resolution = 3
        sp = cu.splines.new("BEZIER")
        sp.bezier_points.add(2)
        for p in sp.bezier_points:
            p.handle_left_type = p.handle_right_type = "AUTO"
        self.mouth_pts = sp.bezier_points
        self.mouth = bpy.data.objects.new(f"{c['id']}_mouth", cu)
        scene.collection.objects.link(self.mouth)
        self.mouth.parent = self.head
        self.mouth.location = (0, face_y - 0.01, face_z - 0.14)
        self.mouth.data.materials.append(eye_m if self.robot else INK)
        self.mouth_open = obj("sphere", f"{c['id']}_mouthopen", (0, face_y + 0.005, face_z - 0.15), (0.06, 0.02, 0.05), mat("mouth_in", "#6b1f2a", 0.6) if not self.robot else glow, self.head)

        self.body_s = tuple(self.body.scale)
        self.eye_s = tuple(self.eyes[0].scale)
        self.pupil_s = tuple(self.pupils[0].scale) if self.pupils else None
        self.mopen_s = tuple(self.mouth_open.scale)

    def pose(self, t, emo, speaking, react_t):
        bt, by, lid, smile, mopen, tilt, lean, pupil = EMO.get(emo, EMO["neutral"])
        breath = math.sin(t * 2.2 + self.base.x) * 0.012
        pop = math.exp(-react_t * 9) * math.sin(react_t * 30) * 0.06 if react_t < 0.6 else 0.0
        jitter = math.sin(t * 47) * 0.006 if emo == "scared" else 0.0
        bounce = abs(math.sin(t * 7)) * 0.03 if emo == "happy" else 0.0
        self.root.location = self.base + Vector((jitter, 0, bounce + max(pop, 0) * 0.6))
        self.root.rotation_euler = (lean, 0, self.facing * math.radians(42))
        sq = 1 + breath + pop
        bs = self.body_s
        self.body.scale = (bs[0] / sq ** 0.5, bs[1] / sq ** 0.5, bs[2] * sq)
        self.head.rotation_euler = (0, self.facing * tilt * -1 if not self.robot else self.facing * tilt * -0.5, 0)
        self.head.location.z = (1.0 if self.robot else 1.08) + breath * 2
        blink = 0.1 if (t * 1.0 + self.base.x * 3) % 3.7 < 0.11 else 1.0
        for i, s in enumerate((-1, 1)):
            e = self.eyes[i]
            es = self.eye_s
            e.scale = (es[0] * (1 + (0.15 if emo == "shock" else 0)), es[1], es[2] * lid * blink * (1 + pop))
            if self.pupils:
                ps = self.pupil_s
                self.pupils[i].scale = (ps[0] * pupil, ps[1], ps[2] * min(1.0, pupil * lid * blink))
                self.pupils[i].location.x = s * 0.1 + self.facing * 0.012
            b = self.brows[i]
            b.location.z = self.face_z + 0.1 + by + (lid - 1) * 0.03 + (0.03 if emo == "confused" and s > 0 else 0)
            b.rotation_euler = (0, s * bt * 0.6, 0)
        talk = 0.0
        if speaking:
            talk = 0.5 + 0.5 * math.sin(t * 2 * math.pi * 6.5) * math.sin(t * 2 * math.pi * 2.3 + 1)
            talk = max(0.0, talk)
        op = max(mopen, talk * 0.8)
        ms = self.mopen_s
        self.mouth_open.scale = (ms[0] * (1 + op * 0.3), ms[1], ms[2] * max(0.05, op))
        self.mouth_open.hide_render = op < 0.08
        w = 0.075
        for p, (x, z) in zip(self.mouth_pts, ((-w, smile * 0.03), (0, -smile * 0.012), (w, smile * 0.03))):
            p.co = (x, 0, z)
        self.arms[0].rotation_euler = (0, 0, 0)
        swing = math.sin(t * 5) * 0.35 * talk + (0.5 if emo in ("shock", "scared") else 0) + (0.25 if emo == "angry" else 0)
        for a, s in zip(self.arms, (-1, 1)):
            a.rotation_euler = (0, s * (0.25 + swing), 0)

    def head_world(self):
        return self.root.matrix_world @ Vector((0, 0, 1.08 if not self.robot else 1.05))


actors = {c["id"]: Actor(c, i) for i, c in enumerate(IR["cast"])}
bpy.context.view_layer.update()

# ---------- props (emoji stickers rendered by the Node side) ----------
EMOJI = JOB.get("emoji", {})
prop_objs = {}


def sticker(glyph, key):
    if key in prop_objs:
        return prop_objs[key]
    png = EMOJI.get(glyph)
    if not png:
        return None
    m = bpy.data.materials.new(f"emoji_{key}")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(png)
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 0.6
    nt.links.new(tex.outputs["Alpha"], b.inputs["Alpha"])
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "DITHERED"
    o = obj("plane", f"prop_{key}", (0, 0, -10), (0.42, 0.42, 1), m, rot=(math.pi / 2, 0, 0))
    prop_objs[key] = o
    return o


# ---------- camera ----------
cam_d = bpy.data.cameras.new("cam")
cam_d.sensor_fit = "HORIZONTAL"
cam_d.sensor_width = 36
cam_d.dof.use_dof = True
cam_d.dof.aperture_fstop = 2.8
cam = bpy.data.objects.new("cam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam
focus = empty("focus")
cam_d.dof.focus_object = focus

ease = lambda x: x * x * (3 - 2 * x)


def shot_at(t):
    for s in IR["shots"]:
        if s["startSec"] <= t < s["startSec"] + s["durationSec"]:
            return s
    return IR["shots"][-1]


def frame_camera(shot, t):
    c = shot["camera"]
    lt = t - shot["startSec"]
    u = min(1.0, max(0.0, lt / max(0.01, shot["durationSec"])))
    preset = c.get("preset", "medium")
    tgt = actors.get(c.get("target"))
    ids = list(actors)
    center = sum((a.head_world() for a in actors.values()), Vector()) / len(actors)
    if preset in ("wide", "two_shot") or not tgt:
        look = center - Vector((0, 0, 0.35 if preset == "wide" else 0.2))
        width, dist, height = (3.6, 5.0, 1.45) if preset == "wide" else (2.6, 3.6, 1.3)
        pos = Vector((look.x, look.y - dist, height))
    elif preset == "over_shoulder":
        osh = actors.get(c.get("overShoulderOf")) or next(a for k, a in actors.items() if a is not tgt)
        th, oh = tgt.head_world(), osh.head_world()
        look = th - Vector((0, 0, 0.12))
        back = Vector((oh.x - th.x, oh.y - th.y, 0)).normalized()
        pos = oh + back * 0.75 + Vector((0, -0.55, 0.12))
        width, dist = 1.7, (look - pos).length
    else:
        h = tgt.head_world()
        other = next((a for a in actors.values() if a is not tgt), tgt)
        toward = 1 if other.base.x > tgt.base.x else -1
        if preset == "closeup":
            look, width, dist = h + Vector((toward * 0.05, 0, -0.06)), 1.2, 2.0
        else:
            look, width, dist = h + Vector((toward * 0.15, 0, -0.3)), 1.55, 2.8
        # three-quarter: come from the side the actor faces
        pos = look + Vector((tgt.facing * 0.9, -dist, 0.05)).normalized() * dist
    k = 1.0
    mv = c.get("movement", "static")
    if mv == "push_in":
        k = 1 - 0.16 * ease(u)
    elif mv == "slow_push_in":
        k = 1 - 0.08 * ease(u)
    elif mv == "pull_out":
        k = 0.7 + 0.3 * ease(u)
    elif mv == "crash_zoom":
        k = 1 - 0.3 * ease(min(1, lt / 0.22))
    elif mv == "punch_in":
        k = 0.86
    d = (look - pos).length
    lens = 36 * d / (width * k)
    shake = c.get("shake") or 0
    off = Vector()
    if shake:
        decay = math.exp(-lt * 3)
        rnd = random.Random(int(t * FPS))
        off = Vector((rnd.uniform(-1, 1), 0, rnd.uniform(-1, 1))) * 0.03 * shake * decay * (2 if preset == "closeup" else 1)
    cam.location = pos + off
    cam.rotation_euler = (look + off * 0.5 - pos).to_track_quat("-Z", "Y").to_euler()
    cam_d.lens = lens
    focus.location = look
    if os.environ.get("BLENDER_STAGE_DEBUG"):
        print("cam", f"{t:.2f}", shot["shotId"], preset, tuple(round(x, 2) for x in pos), tuple(round(x, 2) for x in look), round(lens, 1))
    cam_d.dof.aperture_fstop = 2.0 if preset == "closeup" else (2.8 if preset in ("medium", "over_shoulder") else 6.0)


def apply(f):
    t = f / FPS
    shot = shot_at(t)
    lt = t - shot["startSec"]
    states = {a["id"]: a for a in shot["actors"]}
    speakers = {sp["by"] for sp in shot.get("speaking", []) if sp["atSec"] <= lt < sp["atSec"] + sp["durationSec"]}
    prev = None
    i = IR["shots"].index(shot)
    if i > 0:
        prev = {a["id"]: a.get("emotion") for a in IR["shots"][i - 1]["actors"]}
    for aid, a in actors.items():
        st = states.get(aid, {})
        emo = st.get("emotion", "neutral")
        changed = prev is None or prev.get(aid) != emo
        a.pose(t, emo, aid in speakers, lt if changed else 9.0)
    bpy.context.view_layer.update()
    for o in prop_objs.values():
        o.location = (0, 0, -10)
    for p in shot.get("props", []):
        o = sticker(p["glyph"], p["id"])
        holder = actors.get(p.get("near")) or next(iter(actors.values()))
        if not o:
            continue
        grow = ease(min(1.0, lt / 0.25))
        o.location = holder.root.matrix_world @ Vector((holder.facing * 0.0 + 0.42, -0.25, 1.62 + math.sin(t * 3) * 0.03))
        o.scale = (0.42 * grow, 0.42 * grow, 1)
        o.rotation_euler = (math.pi / 2, math.sin(t * 2) * 0.12, 0)
    frame_camera(shot, t)


frames = JOB["frames"]
os.makedirs(frames, exist_ok=True)
start, end = JOB.get("start", 0), JOB.get("end") or TOTAL
todo = JOB.get("only") or list(range(start, end))
t0 = time.time()
contiguous = todo == list(range(todo[0], todo[-1] + 1))
if contiguous:
    # one animation render keeps the render session (and a GPU device) alive between frames
    bpy.app.handlers.frame_change_pre.append(lambda sc_, *_: apply(sc_.frame_current))
    scene.render.use_persistent_data = True
    scene.frame_start, scene.frame_end = todo[0], todo[-1]
    scene.render.filepath = os.path.join(frames, "#####")
    bpy.ops.render.render(animation=True)
else:
    for f in todo:
        scene.frame_set(f)
        apply(f)
        scene.render.filepath = os.path.join(frames, f"{f:05d}.jpg")
        bpy.ops.render.render(write_still=True)
print(f"[blender] done {len(todo)} frames in {time.time() - t0:.1f}s ({(time.time() - t0) / max(1, len(todo)):.2f}s/frame)", flush=True)
