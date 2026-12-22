"""
Lumina: Meadow's Edge — Articulated 3D NPC Model & Template Generator (Blender 5.x)
Generates 5 distinct stylized low-poly PBR NPC models in public/models/npcs/:
  1. npc_merchant.glb    (Wandering Merchant / Thương Nhân Lữ Hành)
  2. npc_blacksmith.glb  (Master Blacksmith / Thợ Rèn Cổ Đại)
  3. npc_chronicler.glb  (Elder Chronicler / Học Giả Biên Niên)
  4. npc_alchemist.glb   (Meadow Alchemist / Dược Sư Thảo Nguyên)
  5. npc_scout.glb       (Frontier Scout / Trinh Sát Biên Ải)

And 1 canonical glTF 2.0 template:
  public/models/templates/lumina_npc_template.gltf

12-Joint Articulated Hierarchy (1 unit = 1m, Y=0 ground, +Z forward in glTF):
  NpcRoot
   └── Body (Pelvis pivot)
        ├── Chest (Upper Torso pivot)
        │    ├── Head (Neck pivot + role headgear)
        │    ├── Arm_L -> Forearm_L -> Prop_L
        │    ├── Arm_R -> Forearm_R -> Prop_R
        │    └── BackProp (Backpack / Cape / Quiver)
        ├── Leg_L
        └── Leg_R

6 NLA Clips (30 FPS):
  idle, walk, talk, greet, trade, work

Run:
  /Applications/Blender.app/Contents/MacOS/blender --background --python scripts/blender_build_npcs.py
"""

import base64
import json
import math
import os
import bpy
import bmesh
from mathutils import Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "npcs")
TEMPLATE_DIR = os.path.join(PROJECT_ROOT, "public", "models", "templates")
FPS = 30


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str: str):
    h = hex_str.lstrip("#")
    return (
        srgb_to_linear(int(h[0:2], 16) / 255.0),
        srgb_to_linear(int(h[2:4], 16) / 255.0),
        srgb_to_linear(int(h[4:6], 16) / 255.0),
        1.0,
    )


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name: str, hex_color: str, roughness=0.65, metallic=0.0, emission_hex=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_rgba(hex_color)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission_hex and emission_strength > 0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_mesh_obj(name: str, bm: bmesh.types.BMesh, mat, pivot=(0.0, 0.0, 0.0)):
    # Shift vertices so pivot sits at local origin
    px, py, pz = pivot
    for v in bm.verts:
        v.co.x -= px
        v.co.y -= py
        v.co.z -= pz
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = pivot
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_box(bm, center, size):
    mat = bpy.context.scene.cursor.matrix.copy()
    m = mat.Translation(Vector(center))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    # scale last 8 verts around center
    cx, cy, cz = center
    sx, sy, sz = size
    for v in bm.verts[-8:]:
        v.co.x = cx + (v.co.x - cx) * sx
        v.co.y = cy + (v.co.y - cy) * sy
        v.co.z = cz + (v.co.z - cz) * sz


def add_cylinder(bm, center, radius_bottom, radius_top, depth, segments=10):
    from mathutils import Matrix
    m = Matrix.Translation(Vector(center))
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius_bottom,
        radius2=radius_top,
        depth=depth,
        matrix=m,
    )


def add_sphere(bm, center, radius, u_segs=10, v_segs=8):
    from mathutils import Matrix
    m = Matrix.Translation(Vector(center))
    bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=radius, matrix=m)


def join_parts(name: str, parts, pivot=(0.0, 0.0, 0.0)):
    """Creates a single multi-material mesh object from [(bm, mat), ...] around pivot."""
    if not parts:
        bm = bmesh.new()
        return create_mesh_obj(name, bm, None, pivot)
    objs = []
    for idx, (bm, mat) in enumerate(parts):
        o = create_mesh_obj(f"{name}_p{idx}", bm, mat, pivot)
        objs.append(o)
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def parent_keep_world(child, parent, child_world, parent_world):
    child.parent = parent
    child.location = (
        child_world[0] - parent_world[0],
        child_world[1] - parent_world[1],
        child_world[2] - parent_world[2],
    )


def push_action_to_nla(obj, action, track_name: str):
    if not obj.animation_data:
        obj.animation_data_create()
    track = obj.animation_data.nla_tracks.new()
    track.name = track_name
    strip = track.strips.new(track_name, int(action.frame_range[0]), action)
    strip.name = track_name
    obj.animation_data.action = None


def set_rot_key(obj, frame: int, rx=0.0, ry=0.0, rz=0.0):
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (rx, ry, rz)
    obj.keyframe_insert(data_path="rotation_euler", frame=frame)


def set_loc_key(obj, frame: int, dx=0.0, dy=0.0, dz=0.0, base_loc=(0.0, 0.0, 0.0)):
    obj.location = (base_loc[0] + dx, base_loc[1] + dy, base_loc[2] + dz)
    obj.keyframe_insert(data_path="location", frame=frame)


def build_npc_animations(joints: dict):
    """Authors 6 clean looping NLA clips (idle, walk, talk, greet, trade, work) on the NPC rig."""
    base_locs = {k: tuple(obj.location) for k, obj in joints.items()}

    clips = {
        "idle": 60,
        "walk": 32,
        "talk": 48,
        "greet": 40,
        "trade": 44,
        "work": 40,
    }

    for clip_name, total_frames in clips.items():
        # Create fresh action per joint for this clip
        actions = {}
        for jname, obj in joints.items():
            act = bpy.data.actions.new(name=f"{clip_name}_{jname}")
            if not obj.animation_data:
                obj.animation_data_create()
            obj.animation_data.action = act
            actions[jname] = act

        step = 4
        frames = list(range(0, total_frames + 1, step))
        if frames[-1] != total_frames:
            frames.append(total_frames)

        for f in frames:
            t = (f / float(total_frames)) * 2.0 * math.pi
            s = math.sin(t)
            c = math.cos(t)
            s2 = math.sin(2.0 * t)

            # Default neutral pose
            body_dz = 0.0
            chest_rx = 0.0
            chest_rz = 0.0
            head_rx = 0.0
            head_rz = 0.0
            arm_l_rx, arm_l_ry = 0.08, 0.10
            arm_r_rx, arm_r_ry = 0.08, -0.10
            farm_l_rx = -0.18
            farm_r_rx = -0.18
            leg_l_rx = 0.0
            leg_r_rx = 0.0
            back_rx = 0.0

            if clip_name == "idle":
                body_dz = 0.015 * s
                chest_rx = 0.025 * s
                head_rz = 0.07 * math.sin(t * 0.5)
                head_rx = -0.02 * s
                arm_l_rx = 0.06 + 0.04 * s
                arm_r_rx = 0.06 - 0.04 * s
                back_rx = 0.03 * s

            elif clip_name == "walk":
                body_dz = 0.035 * abs(s)
                chest_rx = 0.07 + 0.02 * s2
                chest_rz = 0.06 * s
                head_rz = -0.04 * s
                leg_l_rx = 0.48 * s
                leg_r_rx = -0.48 * s
                arm_l_rx = -0.40 * s
                arm_r_rx = 0.40 * s
                farm_l_rx = -0.25 - 0.15 * max(0.0, -s)
                farm_r_rx = -0.25 - 0.15 * max(0.0, s)
                back_rx = 0.08 + 0.05 * abs(s)

            elif clip_name == "talk":
                body_dz = 0.012 * s2
                chest_rx = 0.04 + 0.03 * s
                chest_rz = 0.06 * s
                head_rx = 0.06 * s2
                head_rz = 0.10 * s
                arm_l_rx = -0.35 + 0.18 * s
                arm_r_rx = -0.42 - 0.20 * c
                farm_l_rx = -0.55 + 0.18 * s2
                farm_r_rx = -0.60 + 0.22 * s

            elif clip_name == "greet":
                # Friendly wave with right arm + slight welcoming bow
                wave = math.sin(t * 2.0)
                body_dz = -0.02 * max(0.0, s)
                chest_rx = 0.10 * max(0.0, s)
                head_rx = 0.08 * max(0.0, s)
                arm_r_rx = -1.65 + 0.12 * wave
                arm_r_ry = -0.35 + 0.22 * wave
                farm_r_rx = -0.45 + 0.28 * wave
                arm_l_rx = 0.12

            elif clip_name == "trade":
                # Presenting goods with both hands forward
                body_dz = 0.01 * s
                chest_rx = 0.08 + 0.03 * s
                head_rx = 0.05 * s
                arm_l_rx = -0.65 + 0.10 * s
                arm_r_rx = -0.65 + 0.10 * s
                arm_l_ry = -0.18
                arm_r_ry = 0.18
                farm_l_rx = -0.45 + 0.08 * c
                farm_r_rx = -0.45 + 0.08 * c

            elif clip_name == "work":
                # Crafting / hammering / inspecting motion
                strike = math.sin(t)
                body_dz = -0.025 * max(0.0, -strike)
                chest_rx = 0.12 + 0.14 * max(0.0, -strike)
                head_rx = 0.15
                arm_r_rx = -1.10 + 0.75 * strike
                farm_r_rx = -0.50 + 0.25 * strike
                arm_l_rx = -0.45
                farm_l_rx = -0.65

            set_loc_key(joints["body"], f, 0.0, 0.0, body_dz, base_locs["body"])
            set_rot_key(joints["chest"], f, chest_rx, 0.0, chest_rz)
            set_rot_key(joints["head"], f, head_rx, 0.0, head_rz)
            set_rot_key(joints["arm_l"], f, arm_l_rx, arm_l_ry, 0.0)
            set_rot_key(joints["arm_r"], f, arm_r_rx, arm_r_ry, 0.0)
            set_rot_key(joints["forearm_l"], f, farm_l_rx, 0.0, 0.0)
            set_rot_key(joints["forearm_r"], f, farm_r_rx, 0.0, 0.0)
            set_rot_key(joints["leg_l"], f, leg_l_rx, 0.0, 0.0)
            set_rot_key(joints["leg_r"], f, leg_r_rx, 0.0, 0.0)
            set_rot_key(joints["back"], f, back_rx, 0.0, 0.0)

        for jname, obj in joints.items():
            push_action_to_nla(obj, actions[jname], clip_name)

    # Restore rest pose
    for jname, obj in joints.items():
        obj.location = base_locs[jname]
        obj.rotation_euler = (0.0, 0.0, 0.0)


NPC_SPECS = [
    {
        "filename": "npc_merchant.glb",
        "role": "MERCHANT",
        "skin": "#e8be9e",
        "tunic": "#8b3a2b",
        "accent": "#e5b84b",
        "pants": "#3b2f2f",
        "boots": "#261c17",
        "cloak": "#5c271f",
        "hat": "MERCHANT_HAT",
        "prop_r": "LANTERN",
        "back": "PACK",
        "glow": "#fbbf24",
    },
    {
        "filename": "npc_blacksmith.glb",
        "role": "BLACKSMITH",
        "skin": "#d6a17e",
        "tunic": "#374151",
        "accent": "#f97316",
        "pants": "#1f2937",
        "boots": "#18181b",
        "cloak": "#7c2d12",
        "hat": "HEADBAND",
        "prop_r": "HAMMER",
        "back": "ANVIL_STRAP",
        "glow": "#fb923c",
    },
    {
        "filename": "npc_chronicler.glb",
        "role": "CHRONICLER",
        "skin": "#eccab0",
        "tunic": "#1e3a5f",
        "accent": "#38bdf8",
        "pants": "#172554",
        "boots": "#1e1b4b",
        "cloak": "#1d4ed8",
        "hat": "HOOD",
        "prop_r": "RUNE_STAFF",
        "back": "CAPE",
        "glow": "#38bdf8",
    },
    {
        "filename": "npc_alchemist.glb",
        "role": "ALCHEMIST",
        "skin": "#efd0b8",
        "tunic": "#14532d",
        "accent": "#34d399",
        "pants": "#1f3a2e",
        "boots": "#292524",
        "cloak": "#065f46",
        "hat": "HERBAL_HAT",
        "prop_r": "POTION_FLASK",
        "back": "HERB_SATCHEL",
        "glow": "#34d399",
    },
    {
        "filename": "npc_scout.glb",
        "role": "SCOUT",
        "skin": "#dfb08d",
        "tunic": "#365314",
        "accent": "#a3e635",
        "pants": "#292524",
        "boots": "#1c1917",
        "cloak": "#3f6212",
        "hat": "SCOUT_HOOD",
        "prop_r": "SPYGLASS",
        "back": "MAP_QUIVER",
        "glow": "#bef264",
    },
]


def build_npc_model(spec: dict, export_template=False):
    clear_scene()

    m_skin = make_mat("Skin", spec["skin"], roughness=0.72)
    m_tunic = make_mat("Tunic", spec["tunic"], roughness=0.78)
    m_accent = make_mat("Accent", spec["accent"], roughness=0.35, metallic=0.65)
    m_pants = make_mat("Pants", spec["pants"], roughness=0.82)
    m_boots = make_mat("Boots", spec["boots"], roughness=0.55)
    m_cloak = make_mat("Cloak", spec["cloak"], roughness=0.80)
    m_wood = make_mat("Wood", "#6b4423", roughness=0.75)
    m_iron = make_mat("Iron", "#64748b", roughness=0.32, metallic=0.85)
    m_glow = make_mat("Glow", spec["glow"], roughness=0.2, emission_hex=spec["glow"], emission_strength=2.2)
    m_eye = make_mat("Eye", "#111827", roughness=0.2)

    # Root empty at Y=0 ground (Blender Z=0)
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=(0, 0, 0))
    root = bpy.context.active_object
    root.name = "NpcRoot"

    # Pivots (Blender Z-up, -Y forward -> glTF +Z forward)
    body_p = (0.0, 0.0, 0.88)
    chest_p = (0.0, 0.0, 1.04)
    head_p = (0.0, 0.0, 1.46)
    arm_l_p = (0.27, 0.0, 1.38)
    farm_l_p = (0.29, 0.0, 1.12)
    arm_r_p = (-0.27, 0.0, 1.38)
    farm_r_p = (-0.29, 0.0, 1.12)
    leg_l_p = (0.11, 0.0, 0.86)
    leg_r_p = (-0.11, 0.0, 0.86)
    back_p = (0.0, 0.16, 1.36)

    # 1. Body / Pelvis + Belt
    bm_pelvis = bmesh.new()
    add_cylinder(bm_pelvis, (0, 0, 0.90), 0.19, 0.18, 0.22, 10)
    bm_belt = bmesh.new()
    add_cylinder(bm_belt, (0, 0, 0.96), 0.205, 0.205, 0.07, 10)
    add_box(bm_belt, (0, -0.20, 0.96), (0.09, 0.04, 0.08))
    body_parts = [(bm_pelvis, m_pants), (bm_belt, m_accent)]
    if spec["role"] == "ALCHEMIST":
        bm_vials = bmesh.new()
        for vx in (-0.14, 0.14):
            add_cylinder(bm_vials, (vx, -0.17, 0.92), 0.032, 0.025, 0.10, 8)
        body_parts.append((bm_vials, m_glow))
    body_obj = join_parts("Body", body_parts, body_p)

    # 2. Chest / Torso + Collar / Apron / Shoulders
    bm_torso = bmesh.new()
    torso_w = 0.23 if spec["role"] == "BLACKSMITH" else 0.20
    add_cylinder(bm_torso, (0, 0, 1.22), 0.17, torso_w, 0.38, 10)
    bm_trim = bmesh.new()
    add_cylinder(bm_trim, (0, 0, 1.40), torso_w * 0.95, 0.14, 0.08, 10)
    # Shoulder pads
    add_sphere(bm_trim, (0.24, 0, 1.38), 0.085, 8, 6)
    add_sphere(bm_trim, (-0.24, 0, 1.38), 0.085, 8, 6)
    chest_parts = [(bm_torso, m_tunic), (bm_trim, m_accent)]
    if spec["role"] == "BLACKSMITH":
        bm_apron = bmesh.new()
        add_box(bm_apron, (0, -0.19, 1.05), (0.28, 0.04, 0.56))
        chest_parts.append((bm_apron, m_cloak))
    chest_obj = join_parts("Chest", chest_parts, chest_p)

    # 3. Head + Eyes + Role Headgear
    bm_head = bmesh.new()
    add_sphere(bm_head, (0, 0, 1.60), 0.145, 10, 8)
    bm_eyes = bmesh.new()
    add_sphere(bm_eyes, (0.05, -0.125, 1.61), 0.022, 6, 6)
    add_sphere(bm_eyes, (-0.05, -0.125, 1.61), 0.022, 6, 6)
    head_parts = [(bm_head, m_skin), (bm_eyes, m_eye)]

    hat = spec["hat"]
    if hat == "MERCHANT_HAT":
        bm_hat = bmesh.new()
        add_cylinder(bm_hat, (0, 0, 1.71), 0.32, 0.30, 0.035, 12)
        add_cylinder(bm_hat, (0, 0, 1.81), 0.17, 0.12, 0.18, 10)
        bm_band = bmesh.new()
        add_cylinder(bm_band, (0, 0, 1.74), 0.178, 0.172, 0.04, 10)
        head_parts.extend([(bm_hat, m_cloak), (bm_band, m_accent)])
    elif hat == "HEADBAND":
        bm_hb = bmesh.new()
        add_cylinder(bm_hb, (0, 0, 1.67), 0.155, 0.155, 0.055, 10)
        head_parts.append((bm_hb, m_accent))
    elif hat in ("HOOD", "SCOUT_HOOD"):
        bm_hood = bmesh.new()
        add_sphere(bm_hood, (0, 0.03, 1.63), 0.175, 10, 8)
        add_cylinder(bm_hood, (0, 0.08, 1.69), 0.14, 0.04, 0.18, 8)
        head_parts.append((bm_hood, m_cloak))
    elif hat == "HERBAL_HAT":
        bm_hat = bmesh.new()
        add_cylinder(bm_hat, (0, 0, 1.72), 0.27, 0.04, 0.28, 10)
        bm_leaf = bmesh.new()
        add_sphere(bm_leaf, (0.14, -0.10, 1.74), 0.045, 6, 6)
        head_parts.extend([(bm_hat, m_cloak), (bm_leaf, m_glow)])

    head_obj = join_parts("Head", head_parts, head_p)

    # 4. Arms & Forearms + Right-hand Role Prop
    bm_al = bmesh.new()
    add_cylinder(bm_al, (0.28, 0, 1.25), 0.058, 0.068, 0.26, 8)
    arm_l_obj = join_parts("Arm_L", [(bm_al, m_tunic)], arm_l_p)

    bm_fl = bmesh.new()
    add_cylinder(bm_fl, (0.29, 0, 1.00), 0.048, 0.055, 0.24, 8)
    bm_hl = bmesh.new()
    add_sphere(bm_hl, (0.29, 0, 0.87), 0.052, 8, 6)
    farm_l_obj = join_parts("Forearm_L", [(bm_fl, m_tunic), (bm_hl, m_skin)], farm_l_p)

    bm_ar = bmesh.new()
    add_cylinder(bm_ar, (-0.28, 0, 1.25), 0.058, 0.068, 0.26, 8)
    arm_r_obj = join_parts("Arm_R", [(bm_ar, m_tunic)], arm_r_p)

    bm_fr = bmesh.new()
    add_cylinder(bm_fr, (-0.29, 0, 1.00), 0.048, 0.055, 0.24, 8)
    bm_hr = bmesh.new()
    add_sphere(bm_hr, (-0.29, 0, 0.87), 0.052, 8, 6)
    fr_parts = [(bm_fr, m_tunic), (bm_hr, m_skin)]

    prop = spec["prop_r"]
    if prop == "LANTERN":
        bm_handle = bmesh.new()
        add_cylinder(bm_handle, (-0.29, -0.10, 0.80), 0.015, 0.015, 0.14, 6)
        bm_lamp = bmesh.new()
        add_cylinder(bm_lamp, (-0.29, -0.10, 0.68), 0.06, 0.05, 0.14, 8)
        fr_parts.extend([(bm_handle, m_iron), (bm_lamp, m_glow)])
    elif prop == "HAMMER":
        bm_shaft = bmesh.new()
        add_cylinder(bm_shaft, (-0.29, -0.12, 0.88), 0.022, 0.022, 0.48, 8)
        bm_head_h = bmesh.new()
        add_box(bm_head_h, (-0.29, -0.12, 1.12), (0.12, 0.22, 0.11))
        bm_ember = bmesh.new()
        add_box(bm_ember, (-0.29, -0.23, 1.12), (0.09, 0.02, 0.08))
        fr_parts.extend([(bm_shaft, m_wood), (bm_head_h, m_iron), (bm_ember, m_glow)])
    elif prop == "RUNE_STAFF":
        bm_st = bmesh.new()
        add_cylinder(bm_st, (-0.29, -0.10, 1.05), 0.022, 0.026, 1.35, 8)
        bm_orb = bmesh.new()
        add_sphere(bm_orb, (-0.29, -0.10, 1.76), 0.085, 10, 8)
        fr_parts.extend([(bm_st, m_wood), (bm_orb, m_glow)])
    elif prop == "POTION_FLASK":
        bm_flk = bmesh.new()
        add_sphere(bm_flk, (-0.29, -0.09, 0.83), 0.068, 8, 8)
        bm_neck = bmesh.new()
        add_cylinder(bm_neck, (-0.29, -0.09, 0.91), 0.025, 0.030, 0.06, 8)
        fr_parts.extend([(bm_flk, m_glow), (bm_neck, m_accent)])
    elif prop == "SPYGLASS":
        bm_sg = bmesh.new()
        add_cylinder(bm_sg, (-0.29, -0.13, 0.87), 0.032, 0.042, 0.24, 8)
        fr_parts.append((bm_sg, m_accent))

    farm_r_obj = join_parts("Forearm_R", fr_parts, farm_r_p)

    # 5. Legs & Boots
    bm_ll = bmesh.new()
    add_cylinder(bm_ll, (0.11, 0, 0.54), 0.062, 0.078, 0.62, 8)
    bm_bl = bmesh.new()
    add_box(bm_bl, (0.11, -0.03, 0.11), (0.11, 0.21, 0.22))
    leg_l_obj = join_parts("Leg_L", [(bm_ll, m_pants), (bm_bl, m_boots)], leg_l_p)

    bm_lr = bmesh.new()
    add_cylinder(bm_lr, (-0.11, 0, 0.54), 0.062, 0.078, 0.62, 8)
    bm_br = bmesh.new()
    add_box(bm_br, (-0.11, -0.03, 0.11), (0.11, 0.21, 0.22))
    leg_r_obj = join_parts("Leg_R", [(bm_lr, m_pants), (bm_br, m_boots)], leg_r_p)

    # 6. Back prop (Backpack / Cape / Quiver)
    back_kind = spec["back"]
    back_parts = []
    if back_kind == "PACK":
        bm_pk = bmesh.new()
        add_box(bm_pk, (0, 0.26, 1.18), (0.34, 0.22, 0.42))
        bm_roll = bmesh.new()
        add_cylinder(bm_roll, (0, 0.27, 1.44), 0.075, 0.075, 0.36, 8)
        back_parts.extend([(bm_pk, m_wood), (bm_roll, m_accent)])
    elif back_kind == "CAPE":
        bm_cp = bmesh.new()
        add_box(bm_cp, (0, 0.21, 0.92), (0.38, 0.05, 0.90))
        back_parts.append((bm_cp, m_cloak))
    elif back_kind == "HERB_SATCHEL":
        bm_st = bmesh.new()
        add_box(bm_st, (0, 0.23, 1.14), (0.28, 0.16, 0.32))
        bm_gl = bmesh.new()
        add_sphere(bm_gl, (0, 0.31, 1.24), 0.06, 8, 6)
        back_parts.extend([(bm_st, m_cloak), (bm_gl, m_glow)])
    elif back_kind == "MAP_QUIVER":
        bm_qv = bmesh.new()
        add_cylinder(bm_qv, (0.09, 0.23, 1.22), 0.055, 0.065, 0.50, 8)
        bm_cp = bmesh.new()
        add_box(bm_cp, (0, 0.19, 1.00), (0.34, 0.04, 0.68))
        back_parts.extend([(bm_qv, m_accent), (bm_cp, m_cloak)])
    else:
        bm_str = bmesh.new()
        add_box(bm_str, (0, 0.21, 1.22), (0.26, 0.08, 0.26))
        back_parts.append((bm_str, m_iron))
    back_obj = join_parts("BackProp", back_parts, back_p)

    # Parent hierarchy
    parent_keep_world(body_obj, root, body_p, (0, 0, 0))
    parent_keep_world(chest_obj, body_obj, chest_p, body_p)
    parent_keep_world(head_obj, chest_obj, head_p, chest_p)
    parent_keep_world(arm_l_obj, chest_obj, arm_l_p, chest_p)
    parent_keep_world(farm_l_obj, arm_l_obj, farm_l_p, arm_l_p)
    parent_keep_world(arm_r_obj, chest_obj, arm_r_p, chest_p)
    parent_keep_world(farm_r_obj, arm_r_obj, farm_r_p, arm_r_p)
    parent_keep_world(back_obj, chest_obj, back_p, chest_p)
    parent_keep_world(leg_l_obj, body_obj, leg_l_p, body_p)
    parent_keep_world(leg_r_obj, body_obj, leg_r_p, body_p)

    bpy.context.view_layer.update()

    # Build 6 NLA clips
    build_npc_animations({
        "body": body_obj,
        "chest": chest_obj,
        "head": head_obj,
        "arm_l": arm_l_obj,
        "forearm_l": farm_l_obj,
        "arm_r": arm_r_obj,
        "forearm_r": farm_r_obj,
        "leg_l": leg_l_obj,
        "leg_r": leg_r_obj,
        "back": back_obj,
    })

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, spec["filename"])
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_extras=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="",
        export_optimize_animation_size=True,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[NPCs] Exported {spec['filename']} ({size_kb:.1f} KB)")

    if export_template:
        os.makedirs(TEMPLATE_DIR, exist_ok=True)
        tpl_path = os.path.join(TEMPLATE_DIR, "lumina_npc_template.gltf")
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.export_scene.gltf(
            filepath=tpl_path,
            export_format="GLTF_SEPARATE",
            use_selection=True,
            export_apply=False,
            export_yup=True,
            export_materials="EXPORT",
            export_extras=True,
            export_animations=True,
            export_animation_mode="NLA_TRACKS",
            export_nla_strips=True,
            export_nla_strips_merged_animation_name="",
            export_optimize_animation_size=True,
        )
        with open(tpl_path, "r", encoding="utf-8") as f:
            gltf_doc = json.load(f)
        for buf in gltf_doc.get("buffers", []):
            uri = buf.get("uri", "")
            if uri and not uri.startswith("data:"):
                bin_path = os.path.join(TEMPLATE_DIR, uri)
                if os.path.exists(bin_path):
                    with open(bin_path, "rb") as bf:
                        raw = bf.read()
                    buf["uri"] = "data:application/octet-stream;base64," + base64.b64encode(raw).decode("ascii")
                    os.remove(bin_path)
        with open(tpl_path, "w", encoding="utf-8") as f:
            json.dump(gltf_doc, f, ensure_ascii=False, indent=2)
        tpl_kb = os.path.getsize(tpl_path) / 1024.0
        print(f"[NPCs] Exported template lumina_npc_template.gltf ({tpl_kb:.1f} KB)")


def main():
    for idx, spec in enumerate(NPC_SPECS):
        build_npc_model(spec, export_template=(idx == 0))
    print(f"[NPCs] Done! Generated {len(NPC_SPECS)} NPC GLBs + canonical template.")


if __name__ == "__main__":
    main()
