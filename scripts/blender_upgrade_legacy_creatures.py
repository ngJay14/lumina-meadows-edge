"""
Lumina: Meadow's Edge — High-Craft Blender 5.2 Upgrade for Legacy Creatures, Boss & Equipment
Upgrades 7 hero combat GLBs with smooth organic anatomy, beveled armor/stone/blades,
auto-smooth normals, and 100% preserved animation hierarchies, pivots & material names:

  1. public/models/boss_guardian.glb  (Boss_Guardian -> Boss_Body, Boss_Core, Boss_Arm_L, Boss_Arm_R)
  2. public/models/enemy_wolf.glb     (WolfRoot -> Wolf_Body -> Wolf_Head, Wolf_Tail; Wolf_Leg_FL/FR/BL/BR)
  3. public/models/enemy_slime.glb    (Shadow_Slime)
  4. public/models/enemy_wisp.glb     (Wisp_Core, Wisp_Rocks)
  5. public/models/weapon_sword.glb   (Lumina_Sword, Mat_Sword_Silver)
  6. public/models/weapon_bow.glb     (Hunter_Bow, Mat_Bow_Wood)
  7. public/models/torch.glb          (Torch_Handle/Cup + Flame pivoted at z=0.64)
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str: str, alpha: float = 1.0):
    h = hex_str.lstrip("#")
    return (
        srgb_to_linear(int(h[0:2], 16) / 255.0),
        srgb_to_linear(int(h[2:4], 16) / 255.0),
        srgb_to_linear(int(h[4:6], 16) / 255.0),
        alpha,
    )


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def make_mat(
    name: str,
    hex_color: str,
    roughness: float = 0.78,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
):
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hex_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metallic
    if "Alpha" in bsdf.inputs and alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission_hex and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex)
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = hex_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def set_smooth(obj, smooth=True):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = smooth


def bevel_autosmooth(obj, width=0.02, segments=2, split_deg=42.0):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if width > 0.0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = width
        bev.segments = segments
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(32.0)
        bev.use_clamp_overlap = True
        bpy.ops.object.modifier_apply(modifier=bev.name)
    set_smooth(obj, True)
    if split_deg < 179.0:
        es = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        es.use_edge_angle = True
        es.split_angle = math.radians(split_deg)
        es.use_edge_sharp = False
        bpy.ops.object.modifier_apply(modifier=es.name)
    return obj


def smooth_displace(obj, amp=0.06, freq=3.0, seed=1):
    rng = random.Random(seed)
    p = [rng.uniform(0, 6.28) for _ in range(6)]
    mesh = obj.data
    for v in mesh.vertices:
        c = v.co
        n = (
            math.sin(c.x * freq + p[0]) * math.cos(c.y * freq + p[1])
            + math.sin(c.z * freq * 1.1 + p[2]) * 0.65
            + 0.35 * math.cos(c.x * freq * 2.1 + p[3]) * math.sin(c.z * freq * 2.0 + p[4])
        )
        r = c.normalized() if c.length > 1e-5 else Vector((0, 0, 1))
        v.co = c + r * (n * amp)
    mesh.update()
    set_smooth(obj, True)
    return obj


def add_tube(name, points, sides=12, mat=None, ridge_amp=0.0, ridges=5, cap_bot=True, cap_top=True):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    n = len(points)
    for i, (px, py, pz, r) in enumerate(points):
        t = i / max(1, n - 1)
        c = Vector((px, py, pz))
        if i == 0:
            tan = (Vector(points[1][:3]) - c).normalized()
        elif i == n - 1:
            tan = (c - Vector(points[i - 1][:3])).normalized()
        else:
            tan = (Vector(points[i + 1][:3]) - Vector(points[i - 1][:3])).normalized()
        if tan.length < 1e-5:
            tan = Vector((0, 0, 1))
        ref = Vector((1, 0, 0)) if abs(tan.z) > 0.92 else Vector((0, 0, 1))
        u = tan.cross(ref).normalized()
        v = tan.cross(u).normalized()
        ring = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0
            rr = r * (1.0 + ridge_amp * math.sin(ang * ridges + t * 2.0))
            ring.append(bm.verts.new(c + (u * math.cos(ang) + v * math.sin(ang)) * rr))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    if cap_bot and rings:
        bm.faces.new(tuple(reversed(rings[0])))
    if cap_top and rings:
        bm.faces.new(tuple(rings[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        set_mat(obj, mat)
    set_smooth(obj, True)
    return obj


def add_box(name, loc, scale, rot=(0, 0, 0), mat=None, bevel=0.02, split_deg=42.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    return bevel_autosmooth(o, bevel, 2, split_deg)


def add_sphere(name, radius, loc, scale=(1, 1, 1), rot=(0, 0, 0), subdiv=2, mat=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    set_smooth(o, True)
    return o


def add_cone(name, verts, r1, r2, depth, loc, rot=(0, 0, 0), scale=(1, 1, 1), mat=None, split_deg=44.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    return bevel_autosmooth(o, 0.0, 1, split_deg)


def join_with_pivot(objs, name, pivot=(0.0, 0.0, 0.0)):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    j = bpy.context.active_object
    j.name = name
    j.data.name = f"{name}_Mesh"
    p = Vector(pivot)
    if p.length > 0:
        for v in j.data.vertices:
            v.co -= p
        j.data.update()
    j.location = p
    j.rotation_euler = (0.0, 0.0, 0.0)
    j.scale = (1.0, 1.0, 1.0)
    return j


def parent_keep(child, parent, child_p, parent_p):
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.location = Vector(child_p) - Vector(parent_p)
    child.rotation_euler = (0.0, 0.0, 0.0)
    child.scale = (1.0, 1.0, 1.0)


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    kb = os.path.getsize(out_path) / 1024.0
    tris = sum(
        sum(len(p.vertices) - 2 for p in o.data.polygons)
        for o in bpy.context.scene.objects
        if o.type == "MESH" and o.data
    )
    print(f"[Legacy Hero Upgrade] {filename:24s} | {kb:6.1f} KB | {tris:5d} tris")


# ============================================================================
# 1. boss_guardian.glb — Ancient Forest Stone & Gnarled Root Titan (4.2m tall)
# ============================================================================
def build_boss_guardian():
    clear_scene()
    mat_stone = make_mat("Mat_Boss_Stone", "#56606C", roughness=0.86, metallic=0.06)
    mat_stone_dark = make_mat("Mat_Boss_StoneDark", "#3B424D", roughness=0.90, metallic=0.08)
    mat_moss = make_mat("Mat_Boss_Moss", "#437E34", roughness=0.88)
    mat_wood = make_mat("Mat_Boss_Wood", "#5A3B23", roughness=0.90)
    mat_gold = make_mat("Mat_Boss_Bronze", "#C99A48", roughness=0.36, metallic=0.75)
    # Mat_Boss_Core is dynamically tinted amber -> crimson in Boss.tsx!
    mat_core = make_mat(
        "Mat_Boss_Core", "#F59E0B", roughness=0.18, metallic=0.1, emission_hex="#F59E0B", emission_strength=2.8
    )

    root = bpy.data.objects.new("Boss_Guardian", None)
    bpy.context.collection.objects.link(root)

    # --- Boss_Body (origin 0,0,0) ---
    body_parts = []
    # Massive pillar legs resting strictly at z = 0
    for sign in (-1.0, 1.0):
        lx = sign * 0.72
        body_parts.append(add_box(f"Leg_Foot_{sign}", (lx, -0.10, 0.24), (0.76, 1.04, 0.48), mat=mat_stone_dark, bevel=0.07))
        body_parts.append(add_cone(f"Leg_Shin_{sign}", 12, 0.36, 0.44, 1.15, (lx, 0.0, 0.98), mat=mat_stone, split_deg=38))
        body_parts.append(add_box(f"Leg_Knee_{sign}", (lx, -0.34, 1.25), (0.48, 0.26, 0.44), mat=mat_gold, bevel=0.04))
        # Gnarled root wrapping each leg
        body_parts.append(add_tube(
            f"Leg_Root_{sign}",
            [(lx + sign * 0.32, 0.25, 0.05, 0.14), (lx + sign * 0.26, -0.25, 0.78, 0.12), (lx, -0.15, 1.48, 0.10)],
            sides=8, mat=mat_wood
        ))

    # Pelvis & massive beveled stone torso framing the recessed core cavity
    body_parts.append(add_box("Pelvis", (0, 0.04, 1.62), (1.88, 1.12, 0.56), mat=mat_stone_dark, bevel=0.08))
    body_parts.append(add_box("Torso_Back", (0, 0.32, 2.55), (2.28, 0.88, 1.56), mat=mat_stone, bevel=0.10))
    # Left & Right sculpted pectoral armor plates framing the glowing heart core
    for sign in (-1.0, 1.0):
        body_parts.append(add_box(
            f"Chest_Plate_{sign}", (sign * 0.74, -0.32, 2.58), (0.88, 0.68, 1.38),
            rot=(0, sign * math.radians(-8), sign * math.radians(12)), mat=mat_stone, bevel=0.08
        ))
        body_parts.append(add_box(
            f"Shoulder_Pauldron_{sign}", (sign * 1.48, 0.02, 3.16), (0.98, 1.18, 0.64),
            rot=(0, sign * math.radians(18), 0), mat=mat_stone_dark, bevel=0.08
        ))
        body_parts.append(add_box(
            f"Shoulder_Trim_{sign}", (sign * 1.56, -0.45, 3.10), (0.58, 0.18, 0.22),
            rot=(0, sign * math.radians(18), 0), mat=mat_gold, bevel=0.03
        ))

    # Ancient carved head monolith with glowing brow visor & sweeping branch antlers (peaks at z = 4.2m!)
    body_parts.append(add_box("Head_Stone", (0, -0.14, 3.48), (0.96, 0.94, 0.88), mat=mat_stone, bevel=0.09))
    body_parts.append(add_box("Head_Brow", (0, -0.54, 3.64), (1.04, 0.26, 0.26), mat=mat_stone_dark, bevel=0.04))
    body_parts.append(add_box("Head_Crown", (0, -0.10, 3.92), (0.76, 0.68, 0.22), mat=mat_gold, bevel=0.03))
    # Sweeping gnarled forest antlers
    for sign in (-1.0, 1.0):
        body_parts.append(add_tube(
            f"Antler_Main_{sign}",
            [
                (sign * 0.42, 0.0, 3.68, 0.14),
                (sign * 0.98, 0.18, 3.95, 0.10),
                (sign * 1.42, 0.12, 4.18, 0.06),
            ],
            sides=8, mat=mat_wood, ridge_amp=0.10
        ))
        body_parts.append(add_tube(
            f"Antler_Fork_{sign}",
            [
                (sign * 0.88, 0.14, 3.88, 0.08),
                (sign * 1.02, -0.18, 4.16, 0.045),
            ],
            sides=7, mat=mat_wood
        ))

    # Lush emerald moss mantle draped across back & shoulders
    for mx, my, mz, mr, sc, seed in (
        (0.0, 0.56, 3.32, 0.62, (1.45, 0.85, 0.52), 11),
        (-1.35, 0.15, 3.48, 0.48, (1.18, 1.05, 0.48), 23),
        (1.35, 0.12, 3.48, 0.46, (1.18, 1.05, 0.48), 31),
        (0.0, 0.15, 3.98, 0.36, (1.10, 0.95, 0.42), 41),
    ):
        ms = add_sphere(f"Boss_Moss_{seed}", mr, (mx, my, mz), sc, subdiv=2, mat=mat_moss)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        smooth_displace(ms, amp=0.06, freq=3.2, seed=seed)
        body_parts.append(ms)

    body_obj = join_with_pivot(body_parts, "Boss_Body", (0.0, 0.0, 0.0))

    # --- Boss_Core (origin 0,0,0 — glowing chest heart + glowing eyes!) ---
    core_parts = [
        add_cone("Core_Top", 6, 0.36, 0.0, 0.48, (0, -0.34, 2.82), mat=mat_core, split_deg=25),
        add_cone("Core_Bot", 6, 0.36, 0.0, 0.48, (0, -0.34, 2.34), rot=(math.pi, 0, 0), mat=mat_core, split_deg=25),
        add_sphere("Boss_Eye_L", 0.11, (0.24, -0.60, 3.46), (1.35, 0.5, 0.62), mat=mat_core),
        add_sphere("Boss_Eye_R", 0.11, (-0.24, -0.60, 3.46), (1.35, 0.5, 0.62), mat=mat_core),
    ]
    core_obj = join_with_pivot(core_parts, "Boss_Core", (0.0, 0.0, 0.0))

    # --- Boss_Arm_L (+2.12, 0, 2.75) & Boss_Arm_R (-2.12, 0, 2.75) ---
    arm_objs = {}
    for label, sign in (("L", 1.0), ("R", -1.0)):
        ax = sign * 2.12
        aparts = [
            # Shoulder boulder joint
            add_sphere(f"Arm_Sh_{label}", 0.46, (ax, 0.0, 2.72), (1.05, 1.05, 1.0), subdiv=2, mat=mat_stone_dark),
            # Upper arm stone pillar + twisted root vine
            add_cone(f"Arm_Up_{label}", 10, 0.34, 0.40, 0.92, (ax + sign * 0.06, -0.04, 2.12), mat=mat_stone, split_deg=38),
            add_box(f"Arm_Ring_{label}", (ax + sign * 0.08, -0.05, 1.66), (0.78, 0.78, 0.20), mat=mat_gold, bevel=0.03),
            # Huge crushing stone gauntlet forearm & fist
            add_box(f"Arm_Fore_{label}", (ax + sign * 0.10, -0.14, 1.24), (0.76, 0.84, 0.78), mat=mat_stone_dark, bevel=0.08),
            add_box(f"Arm_Fist_{label}", (ax + sign * 0.10, -0.18, 0.76), (0.82, 0.88, 0.52), mat=mat_stone, bevel=0.08),
            # Glowing rune strip on outer forearm
            add_box(f"Arm_Rune_{label}", (ax + sign * 0.49, -0.14, 1.24), (0.08, 0.24, 0.52), mat=mat_core, bevel=0.015),
            # Moss cap on shoulder
            add_sphere(f"Arm_Moss_{label}", 0.32, (ax + sign * 0.12, 0.10, 3.04), (1.15, 1.05, 0.52), subdiv=2, mat=mat_moss),
        ]
        arm_objs[label] = join_with_pivot(aparts, f"Boss_Arm_{label}", (ax, 0.0, 2.75))

    parent_keep(body_obj, root, (0, 0, 0), (0, 0, 0))
    parent_keep(core_obj, root, (0, 0, 0), (0, 0, 0))
    parent_keep(arm_objs["L"], root, (2.12, 0, 2.75), (0, 0, 0))
    parent_keep(arm_objs["R"], root, (-2.12, 0, 2.75), (0, 0, 0))
    export_glb("boss_guardian.glb")


# ============================================================================
# 2. enemy_wolf.glb — Sleek Sculpted Blight Dire-Wolf (1.5m long, facing -Y)
# ============================================================================
def build_enemy_wolf():
    clear_scene()
    mat_fur = make_mat("Mat_Wolf_Fur", "#3A3F4B", roughness=0.84)
    mat_mane = make_mat("Mat_Wolf_Mane", "#232732", roughness=0.86)
    mat_belly = make_mat("Mat_Wolf_Belly", "#7D8596", roughness=0.86)
    mat_paw = make_mat("Mat_Wolf_Paw", "#1F222A", roughness=0.82)
    mat_eye = make_mat("Mat_Wolf_Eye", "#FACC15", roughness=0.20, emission_hex="#F59E0B", emission_strength=3.0)
    mat_fang = make_mat("Mat_Wolf_Fang", "#F8FAFC", roughness=0.35)

    root = bpy.data.objects.new("WolfRoot", None)
    bpy.context.collection.objects.link(root)

    body_p = (0.0, 0.0, 0.56)
    head_p = (0.0, -0.44, 0.68)
    tail_p = (0.0, 0.45, 0.62)

    # --- Wolf_Body ---
    b_parts = [
        # Muscular chest & sleek waist (curved spine tube along Y)
        add_tube(
            "Wolf_Torso",
            [
                (0.0, 0.42, 0.56, 0.18),
                (0.0, 0.16, 0.55, 0.20),
                (0.0, -0.14, 0.58, 0.24),
                (0.0, -0.38, 0.62, 0.23),
            ],
            sides=16, mat=mat_fur
        ),
        # Lighter underbelly contour
        add_sphere("Wolf_Belly", 0.19, (0.0, 0.02, 0.48), (0.85, 1.95, 0.58), subdiv=2, mat=mat_belly),
        # Thick ruff mane around chest & shoulders
        add_sphere("Wolf_Mane1", 0.25, (0.0, -0.30, 0.65), (1.06, 0.92, 1.05), subdiv=2, mat=mat_mane),
        add_cone("Wolf_ManeSpike1", 8, 0.11, 0.0, 0.22, (0.0, -0.22, 0.84), rot=(math.radians(-42), 0, 0), mat=mat_mane),
        add_cone("Wolf_ManeSpike2", 8, 0.10, 0.0, 0.20, (0.14, -0.28, 0.78), rot=(math.radians(-35), math.radians(28), 0), mat=mat_mane),
        add_cone("Wolf_ManeSpike3", 8, 0.10, 0.0, 0.20, (-0.14, -0.28, 0.78), rot=(math.radians(-35), math.radians(-28), 0), mat=mat_mane),
    ]
    body_obj = join_with_pivot(b_parts, "Wolf_Body", body_p)

    # --- Wolf_Head ---
    h_parts = [
        # Cranium & sleek tapered snout pointing -Y
        add_sphere("Wolf_Skull", 0.17, (0.0, -0.54, 0.72), (1.04, 1.15, 0.96), subdiv=2, mat=mat_fur),
        add_cone("Wolf_Snout", 12, 0.11, 0.055, 0.24, (0.0, -0.74, 0.68), rot=(math.radians(96), 0, 0), scale=(1.0, 0.78, 1.0), mat=mat_fur),
        add_box("Wolf_Jaw", (0.0, -0.72, 0.61), (0.11, 0.19, 0.055), rot=(math.radians(8), 0, 0), mat=mat_belly, bevel=0.014),
        add_sphere("Wolf_Nose", 0.036, (0.0, -0.86, 0.68), (1.1, 0.85, 0.85), subdiv=1, mat=mat_paw),
        # Pointed swept ears
        add_cone("Wolf_EarL", 8, 0.065, 0.0, 0.19, (0.10, -0.49, 0.88), rot=(math.radians(-16), math.radians(18), 0), mat=mat_mane),
        add_cone("Wolf_EarR", 8, 0.065, 0.0, 0.19, (-0.10, -0.49, 0.88), rot=(math.radians(-16), math.radians(-18), 0), mat=mat_mane),
        # Glowing predator eyes & sharp fangs (sitting cleanly on snout brow!)
        add_sphere("Wolf_EyeL", 0.032, (0.105, -0.668, 0.758), (0.85, 0.65, 0.62), subdiv=1, mat=mat_eye),
        add_sphere("Wolf_EyeR", 0.032, (-0.105, -0.668, 0.758), (0.85, 0.65, 0.62), subdiv=1, mat=mat_eye),
        add_cone("Wolf_FangL", 6, 0.015, 0.0, 0.055, (0.044, -0.79, 0.635), rot=(math.pi, 0, 0), mat=mat_fang),
        add_cone("Wolf_FangR", 6, 0.015, 0.0, 0.055, (-0.044, -0.79, 0.635), rot=(math.pi, 0, 0), mat=mat_fang),
    ]
    head_obj = join_with_pivot(h_parts, "Wolf_Head", head_p)

    # --- Wolf_Tail (curved bushy dire-wolf tail) ---
    t_parts = [
        add_tube(
            "Wolf_TailMesh",
            [
                (0.0, 0.45, 0.62, 0.055),
                (0.0, 0.62, 0.68, 0.095),
                (0.0, 0.78, 0.75, 0.082),
                (0.0, 0.90, 0.82, 0.024),
            ],
            sides=10, mat=mat_mane
        ),
    ]
    tail_obj = join_with_pivot(t_parts, "Wolf_Tail", tail_p)

    # --- 4 Articulated Legs (soles resting at z = 0.0) ---
    leg_specs = [
        ("Wolf_Leg_FL", (-0.19, -0.32, 0.50)),
        ("Wolf_Leg_FR", (0.19, -0.32, 0.50)),
        ("Wolf_Leg_BL", (-0.17, 0.32, 0.51)),
        ("Wolf_Leg_BR", (0.17, 0.32, 0.51)),
    ]
    leg_objs = []
    for lname, (lx, ly, lz) in leg_specs:
        is_back = ly > 0
        lparts = [
            add_tube(
                f"{lname}_Limb",
                [
                    (lx, ly, lz, 0.082 if is_back else 0.072),
                    (lx, ly + (0.04 if is_back else -0.02), lz * 0.56, 0.056),
                    (lx, ly + (-0.02 if is_back else -0.03), 0.08, 0.046),
                ],
                sides=10, mat=mat_fur
            ),
            add_box(f"{lname}_Paw", (lx, ly - 0.05, 0.042), (0.095, 0.145, 0.084), mat=mat_paw, bevel=0.022),
        ]
        lo = join_with_pivot(lparts, lname, (lx, ly, lz))
        leg_objs.append((lo, (lx, ly, lz)))

    parent_keep(body_obj, root, body_p, (0, 0, 0))
    parent_keep(head_obj, body_obj, head_p, body_p)
    parent_keep(tail_obj, body_obj, tail_p, body_p)
    for lo, lp in leg_objs:
        parent_keep(lo, root, lp, (0, 0, 0))

    export_glb("enemy_wolf.glb")


# ============================================================================
# 3. enemy_slime.glb — Glossy Smooth Shadow Slime with Crystalline Spines
# ============================================================================
def build_enemy_slime():
    clear_scene()
    mat_body = make_mat("Mat_Slime_Body", "#3B1D5E", roughness=0.18, metallic=0.05, emission_hex="#240D42", emission_strength=0.25)
    mat_spikes = make_mat("Mat_Slime_Spikes", "#9333EA", roughness=0.22, metallic=0.15, emission_hex="#7E22CE", emission_strength=0.65)
    mat_eye = make_mat("Mat_Slime_EyeGlow", "#FEF08A", roughness=0.15, emission_hex="#FACC15", emission_strength=3.2)

    parts = []
    # Smooth gelatinous dome with undulating puddle skirt resting at z = 0
    mesh = bpy.data.meshes.new("Slime_Body_Mesh")
    obj = bpy.data.objects.new("Slime_Body", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    segs = 24
    # (z, r, wave_amp)
    profile = [
        (0.00, 0.50, 0.055),
        (0.07, 0.52, 0.045),
        (0.20, 0.48, 0.022),
        (0.38, 0.43, 0.012),
        (0.56, 0.34, 0.008),
        (0.70, 0.20, 0.004),
    ]
    rings = []
    for z, r, wa in profile:
        rv = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            rr = r + wa * math.sin(ang * 5.0 + 0.6)
            rv.append(bm.verts.new((math.cos(ang) * rr, math.sin(ang) * rr, z)))
        rings.append(rv)
    apex = bm.verts.new((0.0, 0.0, 0.77))
    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((rings[-1][s], rings[-1][sn], apex))
    bm.faces.new(tuple(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_mat(obj, mat_body)
    set_smooth(obj, True)
    parts.append(obj)

    # Expressive glowing eyes facing -Y
    parts.append(add_sphere("Slime_EyeL", 0.068, (0.16, -0.42, 0.36), (1.15, 0.45, 0.85), rot=(0, math.radians(10), 0), subdiv=2, mat=mat_eye))
    parts.append(add_sphere("Slime_EyeR", 0.068, (-0.16, -0.42, 0.36), (1.15, 0.45, 0.85), rot=(0, math.radians(-10), 0), subdiv=2, mat=mat_eye))

    # Faceted crystalline shadow spines on crown & back
    spike_specs = [
        ((0.0, 0.08, 0.82), (math.radians(-18), 0, 0), 0.11, 0.28),
        ((0.20, 0.16, 0.72), (math.radians(-26), math.radians(24), 0), 0.09, 0.23),
        ((-0.20, 0.16, 0.72), (math.radians(-26), math.radians(-24), 0), 0.09, 0.23),
        ((0.0, 0.34, 0.56), (math.radians(-48), 0, 0), 0.085, 0.22),
        ((0.28, 0.28, 0.44), (math.radians(-40), math.radians(38), 0), 0.075, 0.19),
        ((-0.28, 0.28, 0.44), (math.radians(-40), math.radians(-38), 0), 0.075, 0.19),
    ]
    for idx, (loc, rot, r, h) in enumerate(spike_specs):
        parts.append(add_cone(f"Slime_Spike_{idx}", 6, r, 0.0, h, loc, rot, mat=mat_spikes, split_deg=32))

    join_with_pivot(parts, "Shadow_Slime", (0.0, 0.0, 0.0))
    export_glb("enemy_slime.glb")


# ============================================================================
# 4. enemy_wisp.glb — Arcane Floating Spirit Crystal + Orbiting Rune Stones
# ============================================================================
def build_enemy_wisp():
    clear_scene()
    mat_core = make_mat("Mat_Wisp_Core", "#38BDF8", roughness=0.14, metallic=0.1, emission_hex="#0EA5E9", emission_strength=2.8)
    mat_gold = make_mat("Mat_Wisp_Halo", "#FBBF24", roughness=0.30, metallic=0.80)
    mat_rock = make_mat("Mat_Wisp_Rock", "#5C6470", roughness=0.86)
    mat_moss = make_mat("Mat_Wisp_Moss", "#4D8A38", roughness=0.88)

    # Wisp_Core (centered at z = 1.10)
    core_parts = [
        add_cone("Core_Upper", 8, 0.22, 0.0, 0.34, (0, 0, 1.27), mat=mat_core, split_deg=28),
        add_cone("Core_Lower", 8, 0.22, 0.0, 0.34, (0, 0, 0.93), rot=(math.pi, 0, 0), mat=mat_core, split_deg=28),
    ]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.30, minor_radius=0.026, major_segments=24, minor_segments=8, location=(0, 0, 1.10), rotation=(math.radians(22), math.radians(-14), 0))
    halo = bpy.context.active_object
    set_mat(halo, mat_gold)
    set_smooth(halo, True)
    core_parts.append(halo)
    join_with_pivot(core_parts, "Wisp_Core", (0.0, 0.0, 0.0))

    # Wisp_Rocks (5 orbiting beveled rune stones around z = 1.10)
    rock_parts = []
    for i in range(5):
        ang = (i / 5.0) * math.pi * 2.0
        r = 0.48 + (i % 2) * 0.06
        rz = 1.06 + math.sin(ang * 2.0) * 0.14
        rx, ry = math.cos(ang) * r, math.sin(ang) * r
        rock_parts.append(add_box(f"Wisp_Stone_{i}", (rx, ry, rz), (0.18, 0.14, 0.22), rot=(0.25 * i, -0.3, ang), mat=mat_rock, bevel=0.032))
        if i % 2 == 0:
            rock_parts.append(add_sphere(f"Wisp_Moss_{i}", 0.075, (rx, ry, rz + 0.10), (1.2, 1.0, 0.55), subdiv=1, mat=mat_moss))
    join_with_pivot(rock_parts, "Wisp_Rocks", (0.0, 0.0, 0.0))
    export_glb("enemy_wisp.glb")


# ============================================================================
# 5. weapon_sword.glb — Lumina Broadsword Loot Drop (vertical along +Z)
# ============================================================================
def build_weapon_sword():
    clear_scene()
    mat_blade = make_mat("Mat_Sword_Silver", "#EFF4F7", roughness=0.18, metallic=0.86)
    mat_gold = make_mat("Mat_Sword_Gold", "#EFC23A", roughness=0.28, metallic=0.82)
    mat_grip = make_mat("Mat_Sword_Grip", "#4E342E", roughness=0.82)
    mat_gem = make_mat("Mat_Sword_Gem", "#38BDF8", roughness=0.18, emission_hex="#38BDF8", emission_strength=2.0)

    parts = [
        add_cone("Grip", 14, 0.024, 0.022, 0.24, (0, 0, -0.02), mat=mat_grip),
        add_sphere("Pommel", 0.044, (0, 0, -0.155), (1.05, 1.05, 0.92), subdiv=2, mat=mat_gold),
        add_box("GuardCore", (0, 0, 0.12), (0.13, 0.070, 0.068), mat=mat_gold, bevel=0.012),
        add_box("WingL", (0.115, 0, 0.138), (0.145, 0.052, 0.044), rot=(0, math.radians(-16), 0), mat=mat_gold, bevel=0.010),
        add_box("WingR", (-0.115, 0, 0.138), (0.145, 0.052, 0.044), rot=(0, math.radians(16), 0), mat=mat_gold, bevel=0.010),
        add_sphere("GemF", 0.022, (0, -0.036, 0.12), (1.1, 0.45, 1.1), subdiv=1, mat=mat_gem),
        add_sphere("GemB", 0.022, (0, 0.036, 0.12), (1.1, 0.45, 1.1), subdiv=1, mat=mat_gem),
    ]
    # Fuller-grooved blade along +Z (0.145 -> 1.05)
    mesh = bpy.data.meshes.new("Blade_Mesh")
    obj = bpy.data.objects.new("Blade", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = [
        (0.145, 0.072, 0.024, 0.026),
        (0.450, 0.068, 0.022, 0.024),
        (0.840, 0.050, 0.017, 0.018),
    ]
    rv = []
    for zp, hw, ht, rw in rings:
        rv.append([
            bm.verts.new((hw, 0, zp)),
            bm.verts.new((rw, ht, zp)),
            bm.verts.new((0, ht * 0.72, zp)),
            bm.verts.new((-rw, ht, zp)),
            bm.verts.new((-hw, 0, zp)),
            bm.verts.new((-rw, -ht, zp)),
            bm.verts.new((0, -ht * 0.72, zp)),
            bm.verts.new((rw, -ht, zp)),
        ])
    for i in range(len(rv) - 1):
        for j in range(8):
            jn = (j + 1) % 8
            bm.faces.new((rv[i][j], rv[i][jn], rv[i + 1][jn], rv[i + 1][j]))
    tip = bm.verts.new((0, 0, 1.05))
    for j in range(8):
        jn = (j + 1) % 8
        bm.faces.new((rv[-1][j], rv[-1][jn], tip))
    bm.faces.new(tuple(reversed(rv[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_mat(obj, mat_blade)
    bevel_autosmooth(obj, 0.0, 1, 32.0)
    parts.append(obj)

    join_with_pivot(parts, "Lumina_Sword", (0.0, 0.0, 0.0))
    export_glb("weapon_sword.glb")


# ============================================================================
# 6. weapon_bow.glb — Sculpted Laminated Recurve Hunter Bow (vertical along Z, curved +Y)
# ============================================================================
def build_weapon_bow():
    clear_scene()
    mat_wood = make_mat("Mat_Bow_Wood", "#8B5A2B", roughness=0.68)
    mat_gold = make_mat("Mat_Bow_Gold", "#E0B446", roughness=0.32, metallic=0.78)
    mat_grip = make_mat("Mat_Bow_Grip", "#3A2418", roughness=0.84)
    mat_string = make_mat("Mat_Bow_String", "#F1E8D6", roughness=0.55)

    # Elegant recurve bow stave curve (z from -0.56 to +0.56, arching into +Y)
    pts = []
    n_pts = 17
    for i in range(n_pts):
        u = (i / (n_pts - 1)) * 2.0 - 1.0  # -1..+1
        z = u * 0.56
        # Classic recurve S-profile
        y = 0.28 * (u * u) - 0.045 * math.cos(u * math.pi * 1.5)
        y = max(0.0, y)
        r = 0.022 - 0.011 * abs(u) ** 1.3
        pts.append((0.0, y, z, r))

    parts = [
        add_tube("Bow_Stave", pts, sides=12, mat=mat_wood),
        # Leather wrapped center grip
        add_tube("Bow_Grip", [(0, 0.002, -0.09, 0.026), (0, 0.0, 0.0, 0.027), (0, 0.002, 0.09, 0.026)], sides=12, mat=mat_grip),
        # Golden limb tip nocks & grip collars
        add_sphere("Bow_TipTop", 0.022, (0, 0.28, 0.56), (0.85, 1.3, 1.3), subdiv=1, mat=mat_gold),
        add_sphere("Bow_TipBot", 0.022, (0, 0.28, -0.56), (0.85, 1.3, 1.3), subdiv=1, mat=mat_gold),
        add_cone("Bow_CollarTop", 12, 0.028, 0.028, 0.024, (0, 0.003, 0.095), mat=mat_gold),
        add_cone("Bow_CollarBot", 12, 0.028, 0.028, 0.024, (0, 0.003, -0.095), mat=mat_gold),
        # Taut bowstring connecting limb tips
        add_tube("Bow_String", [(0, 0.28, -0.55, 0.0045), (0, 0.28, 0.55, 0.0045)], sides=6, mat=mat_string),
    ]
    join_with_pivot(parts, "Hunter_Bow", (0.0, 0.0, 0.0))
    export_glb("weapon_bow.glb")


# ============================================================================
# 7. torch.glb — Hammered Iron Brazier Torch + Layered Smooth Flame (pivot z=0.64)
# ============================================================================
def build_torch():
    clear_scene()
    mat_wood = make_mat("Torch_Wood", "#6B4423", roughness=0.86)
    mat_iron = make_mat("Torch_Band", "#333A42", roughness=0.42, metallic=0.78)
    mat_char = make_mat("Torch_Charred", "#2A1F1A", roughness=0.92, emission_hex="#EA580C", emission_strength=0.65)
    mat_flame_out = make_mat("Torch_FlameOuter", "#FF6B1A", roughness=0.20, emission_hex="#FF5A00", emission_strength=3.0)
    mat_flame_core = make_mat("Torch_FlameCore", "#FEF08A", roughness=0.15, emission_hex="#FDE047", emission_strength=4.2)

    handle = add_tube(
        "Torch_Handle",
        [(0, 0, -0.14, 0.024), (0, 0, 0.16, 0.030), (0, 0, 0.44, 0.038), (0, 0, 0.54, 0.048)],
        sides=12, mat=mat_wood, ridge_amp=0.06, ridges=6
    )
    band1 = add_cone("Torch_Band_1", 14, 0.034, 0.035, 0.036, (0, 0, 0.22), mat=mat_iron)
    band2 = add_cone("Torch_Band_2", 14, 0.044, 0.046, 0.038, (0, 0, 0.44), mat=mat_iron)

    cup_parts = [
        add_cone("Cup_Bowl", 14, 0.048, 0.095, 0.12, (0, 0, 0.58), mat=mat_iron, split_deg=42),
        add_sphere("Cup_Coal", 0.072, (0, 0, 0.62), (1.0, 1.0, 0.65), subdiv=2, mat=mat_char),
    ]
    for i in range(4):
        ang = (i / 4.0) * math.pi * 2.0
        cup_parts.append(add_box(f"Cage_{i}", (math.cos(ang) * 0.088, math.sin(ang) * 0.088, 0.64), (0.018, 0.018, 0.12), rot=(0, 0, ang), mat=mat_iron, bevel=0.003))
    join_with_pivot(cup_parts, "Torch_Cup", (0, 0, 0))

    # Flame pivoted strictly at (0, 0, 0.64)
    flame_parts = [
        add_tube("Flame_Outer", [(0, 0, 0.63, 0.055), (0.01, -0.01, 0.72, 0.072), (-0.01, 0.01, 0.84, 0.038), (0, 0, 0.94, 0.004)], sides=12, mat=mat_flame_out),
        add_tube("Flame_Core", [(0, 0, 0.64, 0.038), (0, 0, 0.72, 0.045), (0, 0, 0.82, 0.006)], sides=10, mat=mat_flame_core),
    ]
    join_with_pivot(flame_parts, "Flame", (0.0, 0.0, 0.64))
    export_glb("torch.glb")


if __name__ == "__main__":
    build_boss_guardian()
    build_enemy_wolf()
    build_enemy_slime()
    build_enemy_wisp()
    build_weapon_sword()
    build_weapon_bow()
    build_torch()
    print("[Legacy Hero Upgrade] All 7 creatures, boss & equipment GLBs upgraded!")
