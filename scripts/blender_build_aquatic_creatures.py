"""
Lumina: Meadow's Edge — Aquatic & Amphibious Creature Generator (Blender 5.2 LTS)
Builds 3 original stylized 3D creature .glb assets with embedded NLA AnimationClips:

  1. public/models/enemy_river_serpent.glb  (WATER — Deep-River Serpent / Hai Xa Song Sau)
     Clips: idle, swim, attack, death
  2. public/models/enemy_tide_jelly.glb     (WATER — Arcane Tide Jelly / Sua Ma Thach)
     Clips: idle, swim, attack, death
  3. public/models/enemy_mire_croc.glb      (AMPHIBIOUS — Mire Snapper / Ca Sau Dam Lay)
     Clips: idle, walk, swim, attack, death

Canonical convention: 1 unit = 1m, -Y forward in Blender (maps to +Z forward in glTF/Three.js with export_yup=True), Z = 0 ground/waterline.
Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender_build_aquatic_creatures.py
"""

import math
import os
import bpy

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
    for coll in (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.actions,
        bpy.data.cameras,
        bpy.data.lights,
    ):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def make_mat(
    name: str,
    hex_color: str,
    roughness: float = 0.65,
    metallic: float = 0.05,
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


def set_smooth(obj):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = True


def add_sphere(name, loc, scale, mat, segs=14, rings=10, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    set_mat(obj, mat)
    set_smooth(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = min(scale) * 0.14
    bev.segments = 2
    bev.use_clamp_overlap = True
    bpy.ops.object.modifier_apply(modifier=bev.name)
    set_mat(obj, mat)
    set_smooth(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def add_cone(name, loc, r1, r2, depth, mat, rot=(0.0, 0.0, 0.0), verts=10, parent=None):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    set_mat(obj, mat)
    set_smooth(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def make_empty(name, loc=(0.0, 0.0, 0.0), parent=None):
    empty = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(empty)
    empty.location = loc
    if parent is not None:
        empty.parent = parent
    return empty


def push_clip_to_nla(objects, clip_name: str, keyframe_fn):
    """
    Records a clean named Action per animated object and pushes it to an NLA track
    named `clip_name`. Blender's glTF 2.0 exporter merges same-named NLA tracks
    across objects into a single glTF AnimationClip with exact name `clip_name`!
    """
    scene = bpy.context.scene
    scene.render.fps = 30
    for obj in objects:
        if obj.animation_data is None:
            obj.animation_data_create()
        action = bpy.data.actions.new(name=f"{clip_name}__{obj.name}")
        obj.animation_data.action = action
        # Reset transform before keying
        obj.location = obj.get("_rest_loc", tuple(obj.location))
        obj.rotation_euler = obj.get("_rest_rot", tuple(obj.rotation_euler))
        obj.scale = obj.get("_rest_scl", tuple(obj.scale))

    keyframe_fn()

    for obj in objects:
        ad = obj.animation_data
        if ad is None or ad.action is None:
            continue
        act = ad.action
        track = ad.nla_tracks.new()
        track.name = clip_name
        frame_start = int(act.frame_range[0])
        strip = track.strips.new(clip_name, frame_start, act)
        strip.name = clip_name
        ad.action = None
        # Restore rest pose
        obj.location = obj.get("_rest_loc", tuple(obj.location))
        obj.rotation_euler = obj.get("_rest_rot", tuple(obj.rotation_euler))
        obj.scale = obj.get("_rest_scl", tuple(obj.scale))


def save_rest_poses(objects):
    for obj in objects:
        obj["_rest_loc"] = tuple(obj.location)
        obj["_rest_rot"] = tuple(obj.rotation_euler)
        obj["_rest_scl"] = tuple(obj.scale)


def export_creature_glb(filename: str):
    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_materials="EXPORT",
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="",
        export_optimize_animation_size=True,
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[Blender Aquatic] Exported {filename:28s} | {kb:6.1f} KB")


# ============================================================================
# 1. enemy_river_serpent.glb — Deep-River Serpent (WATER, ASSASSIN_LUNGER)
#    Blender -Y is forward (maps to +Z forward in Three.js glTF!)
# ============================================================================
def build_river_serpent():
    clear_scene()
    mat_scale_deep = make_mat("Mat_Serpent_Scale", "#0F4C5C", roughness=0.38, metallic=0.18)
    mat_belly = make_mat("Mat_Serpent_Belly", "#48CAE4", roughness=0.52, metallic=0.05)
    mat_fin = make_mat(
        "Mat_Serpent_Fin", "#00E5FF", roughness=0.30, metallic=0.1, emission_hex="#00B4D8", emission_strength=1.4
    )
    mat_eye = make_mat(
        "Mat_Serpent_Eye", "#E0FBFC", roughness=0.15, emission_hex="#38BDF8", emission_strength=2.8
    )
    mat_fang = make_mat("Mat_Serpent_Fang", "#F8FAFC", roughness=0.35)

    root = make_empty("CreatureRoot", (0, 0, 0))
    body_ctrl = make_empty("Body", (0, 0, 0.42), parent=root)

    # Articulated 5-segment spine from front (-Y => +Z glTF) to tail (+Y => -Z glTF)
    seg_specs = [
        ("Seg_Head", (0.0, -0.58, 0.14), (0.28, 0.42, 0.24)),
        ("Seg_1", (0.0, -0.18, 0.04), (0.26, 0.34, 0.23)),
        ("Seg_2", (0.0, 0.24, -0.02), (0.23, 0.34, 0.21)),
        ("Seg_3", (0.0, 0.66, -0.04), (0.19, 0.34, 0.18)),
        ("Seg_4", (0.0, 1.06, -0.04), (0.14, 0.32, 0.14)),
        ("Tail_Fin", (0.0, 1.42, 0.0), (0.07, 0.36, 0.28)),
    ]
    segs = []
    for idx, (name, loc, scl) in enumerate(seg_specs):
        pivot = make_empty(name, loc, parent=body_ctrl)
        if idx == 0:
            # Head + snout + glowing eyes + crest + fangs (facing -Y)
            add_sphere("Head_Skull", (0, 0.0, 0.0), scl, mat_scale_deep, parent=pivot)
            add_sphere("Head_Belly", (0, -0.04, -0.10), (0.20, 0.30, 0.11), mat_belly, parent=pivot)
            for sx in (-0.17, 0.17):
                add_sphere(f"Eye_{sx}", (sx, -0.22, 0.09), (0.065, 0.075, 0.065), mat_eye, segs=10, rings=8, parent=pivot)
                add_cone(
                    f"Fang_{sx}",
                    (sx * 0.55, -0.34, -0.12),
                    0.032,
                    0.005,
                    0.14,
                    mat_fang,
                    rot=(math.pi, 0, 0),
                    verts=6,
                    parent=pivot,
                )
            add_box("Head_Crest", (0, 0.05, 0.24), (0.05, 0.40, 0.22), mat_fin, rot=(0.35, 0, 0), parent=pivot)
        elif idx == len(seg_specs) - 1:
            # Sweeping glowing tail fin
            add_box("Tail_Blade", (0, 0.10, 0.02), (0.05, 0.52, 0.44), mat_fin, rot=(-0.12, 0, 0), parent=pivot)
        else:
            add_sphere(f"{name}_Mesh", (0, 0, 0), scl, mat_scale_deep, parent=pivot)
            add_sphere(
                f"{name}_Belly",
                (0, 0, -scl[2] * 0.55),
                (scl[0] * 0.72, scl[1] * 0.85, scl[2] * 0.45),
                mat_belly,
                parent=pivot,
            )
            # Bioluminescent dorsal fin spine (swept backward toward +Y)
            add_box(
                f"{name}_Fin",
                (0, 0, scl[2] + 0.09),
                (0.04, scl[1] * 0.9, 0.22 - idx * 0.02),
                mat_fin,
                rot=(0.28, 0, 0),
                parent=pivot,
            )
        segs.append(pivot)

    make_empty("VFX_Origin", (0, 0.0, 0.55), parent=root)
    make_empty("Head_Top", (0, -0.45, 1.35), parent=root)

    animated = [body_ctrl, *segs]
    save_rest_poses(animated)

    # Clip 1: idle (gentle hover + slow S-sway)
    def kf_idle():
        for f, ang in ((0, 0.0), (15, 0.16), (30, 0.0), (45, -0.16), (60, 0.0)):
            body_ctrl.location = (0, 0, 0.42 + math.sin(f / 60.0 * math.tau) * 0.06)
            body_ctrl.keyframe_insert("location", frame=f)
            for i, seg in enumerate(segs):
                phase = ang * math.sin((i + 1) * 0.85)
                seg.rotation_euler = (0.0, 0.0, phase)
                seg.keyframe_insert("rotation_euler", frame=f)

    # Clip 2: swim (vigorous aquatic S-wave undulation)
    def kf_swim():
        frames = [0, 8, 16, 24, 32]
        for idx_f, f in enumerate(frames):
            t = (idx_f / 4.0) * math.tau
            body_ctrl.location = (math.sin(t) * 0.08, 0, 0.38 + math.cos(t * 2) * 0.04)
            body_ctrl.keyframe_insert("location", frame=f)
            for i, seg in enumerate(segs):
                wave = math.sin(t - i * 0.75) * (0.18 + i * 0.065)
                seg.rotation_euler = (0.0, 0.0, wave)
                seg.keyframe_insert("rotation_euler", frame=f)

    # Clip 3: attack (coil back toward +Y then strike forward toward -Y!)
    def kf_attack():
        poses = [
            (0, 0.0, 0.42, 0.0),
            (6, 0.26, 0.56, -0.28),
            (13, -0.48, 0.48, 0.34),
            (22, 0.0, 0.42, 0.0),
        ]
        for f, dy, dz, pitch in poses:
            body_ctrl.location = (0, dy, dz)
            body_ctrl.rotation_euler = (pitch, 0, 0)
            body_ctrl.keyframe_insert("location", frame=f)
            body_ctrl.keyframe_insert("rotation_euler", frame=f)
            segs[0].rotation_euler = (-pitch * 0.5, 0, 0)
            segs[0].keyframe_insert("rotation_euler", frame=f)

    # Clip 4: death (sink & roll)
    def kf_death():
        for f, dz, roll, scl in ((0, 0.42, 0.0, 1.0), (20, 0.05, 1.45, 0.65)):
            body_ctrl.location = (0, 0, dz)
            body_ctrl.rotation_euler = (0, roll, 0)
            body_ctrl.scale = (scl, scl, scl)
            body_ctrl.keyframe_insert("location", frame=f)
            body_ctrl.keyframe_insert("rotation_euler", frame=f)
            body_ctrl.keyframe_insert("scale", frame=f)

    push_clip_to_nla(animated, "idle", kf_idle)
    push_clip_to_nla(animated, "swim", kf_swim)
    push_clip_to_nla(animated, "attack", kf_attack)
    push_clip_to_nla(animated, "death", kf_death)
    export_creature_glb("enemy_river_serpent.glb")


# ============================================================================
# 2. enemy_tide_jelly.glb — Arcane Tide Jelly (WATER, RANGED_CASTER)
# ============================================================================
def build_tide_jelly():
    clear_scene()
    mat_bell = make_mat(
        "Mat_Jelly_Bell", "#6D28D9", roughness=0.22, metallic=0.05, emission_hex="#8B5CF6", emission_strength=0.65, alpha=0.86
    )
    mat_rim = make_mat(
        "Mat_Jelly_Rim", "#22D3EE", roughness=0.25, emission_hex="#06B6D4", emission_strength=1.5
    )
    mat_core = make_mat(
        "Wisp_Core", "#F0ABFC", roughness=0.15, emission_hex="#E879F9", emission_strength=2.6
    )
    mat_tentacle = make_mat(
        "Mat_Jelly_Tentacle", "#38BDF8", roughness=0.35, emission_hex="#0EA5E9", emission_strength=0.9
    )

    root = make_empty("CreatureRoot", (0, 0, 0))
    body = make_empty("Core_Float", (0, 0, 0.95), parent=root)

    # Umbrella bell dome + glowing rim + mana core
    bell = make_empty("Jelly_Bell", (0, 0, 0.16), parent=body)
    add_sphere("Bell_Dome", (0, 0, 0.08), (0.56, 0.56, 0.36), mat_bell, segs=18, rings=12, parent=bell)
    # Glowing torus rim
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.52, minor_radius=0.065, major_segments=20, minor_segments=8, location=(0, 0, -0.05)
    )
    rim = bpy.context.active_object
    rim.name = "Bell_Rim"
    set_mat(rim, mat_rim)
    set_smooth(rim)
    rim.parent = bell

    core = make_empty("Mana_Core", (0, 0, -0.04), parent=body)
    add_sphere("Core_Gem", (0, 0, 0), (0.20, 0.20, 0.24), mat_core, segs=10, rings=8, parent=core)

    # 6 articulated tentacles around the bell underside
    tentacles = []
    for i in range(6):
        ang = (i / 6.0) * math.tau
        tx = math.cos(ang) * 0.32
        ty = math.sin(ang) * 0.32
        t_piv = make_empty(f"Tentacle_{i}", (tx, ty, -0.08), parent=body)
        add_cone(
            f"Tentacle_Mesh_{i}",
            (0, 0, -0.36),
            0.055,
            0.012,
            0.72,
            mat_tentacle,
            rot=(math.pi, 0, 0),
            verts=8,
            parent=t_piv,
        )
        tentacles.append(t_piv)

    make_empty("Attack_Origin", (0, -0.55, 1.05), parent=root)
    make_empty("VFX_Origin", (0, 0, 0.95), parent=root)
    make_empty("Head_Top", (0, 0, 1.75), parent=root)

    animated = [body, bell, core, *tentacles]
    save_rest_poses(animated)

    def kf_idle():
        for f, dz, bs in ((0, 0.95, 1.0), (20, 1.10, 1.08), (40, 0.95, 1.0)):
            body.location = (0, 0, dz)
            body.keyframe_insert("location", frame=f)
            bell.scale = (bs, bs, 2.0 - bs)
            bell.keyframe_insert("scale", frame=f)
            for i, tp in enumerate(tentacles):
                ang = math.sin(f / 40.0 * math.tau + i) * 0.16
                tp.rotation_euler = (ang, ang * 0.6, 0)
                tp.keyframe_insert("rotation_euler", frame=f)

    def kf_swim():
        for idx_f, f in enumerate((0, 8, 16, 24, 32)):
            t = (idx_f / 4.0) * math.tau
            pulse = 1.0 + math.sin(t) * 0.16
            body.location = (0, math.sin(t) * 0.08, 0.92 + math.cos(t) * 0.12)
            body.rotation_euler = (0.18, 0, 0)
            body.keyframe_insert("location", frame=f)
            body.keyframe_insert("rotation_euler", frame=f)
            bell.scale = (pulse, pulse, 1.0 - math.sin(t) * 0.14)
            bell.keyframe_insert("scale", frame=f)
            for i, tp in enumerate(tentacles):
                sway = -0.35 + math.sin(t - i * 0.6) * 0.25
                tp.rotation_euler = (sway, math.cos(t + i) * 0.18, 0)
                tp.keyframe_insert("rotation_euler", frame=f)

    def kf_attack():
        for f, cs, dy in ((0, 1.0, 0.0), (8, 1.55, 0.12), (16, 1.25, -0.26), (26, 1.0, 0.0)):
            core.scale = (cs, cs, cs)
            core.keyframe_insert("scale", frame=f)
            body.location = (0, dy, 1.02)
            body.keyframe_insert("location", frame=f)

    def kf_death():
        for f, dz, scl in ((0, 0.95, 1.0), (20, 0.2, 0.25)):
            body.location = (0, 0, dz)
            body.scale = (scl, scl, scl)
            body.keyframe_insert("location", frame=f)
            body.keyframe_insert("scale", frame=f)

    push_clip_to_nla(animated, "idle", kf_idle)
    push_clip_to_nla(animated, "swim", kf_swim)
    push_clip_to_nla(animated, "attack", kf_attack)
    push_clip_to_nla(animated, "death", kf_death)
    export_creature_glb("enemy_tide_jelly.glb")


# ============================================================================
# 3. enemy_mire_croc.glb — Mire Snapper (AMPHIBIOUS, MELEE_BRUISER)
#    Distinct WALK (4-legged land gait) AND SWIM (tucked legs + sweeping tail)!
# ============================================================================
def build_mire_croc():
    clear_scene()
    mat_hide = make_mat("Mat_Croc_Hide", "#2D4A22", roughness=0.72, metallic=0.05)
    mat_ridge = make_mat("Mat_Croc_Ridge", "#4F772D", roughness=0.62, metallic=0.10)
    mat_belly = make_mat("Mat_Croc_Belly", "#A3B18A", roughness=0.78)
    mat_eye = make_mat(
        "Mat_Croc_Eye", "#FACC15", roughness=0.2, emission_hex="#F59E0B", emission_strength=2.2
    )
    mat_tooth = make_mat("Mat_Croc_Tooth", "#F5F5F4", roughness=0.35)

    root = make_empty("CreatureRoot", (0, 0, 0))
    body = make_empty("Body", (0, 0, 0.44), parent=root)

    # Armored torso + dorsal osteoderm plates + belly
    add_box("Torso_Main", (0, 0.0, 0.02), (0.72, 1.24, 0.38), mat_hide, parent=body)
    add_box("Torso_Belly", (0, 0.0, -0.14), (0.58, 1.12, 0.14), mat_belly, parent=body)
    for ry in (-0.38, -0.12, 0.14, 0.38):
        for rx in (-0.16, 0.16):
            add_cone(
                f"Ridge_{rx}_{ry}",
                (rx, ry, 0.24),
                0.085,
                0.018,
                0.14,
                mat_ridge,
                verts=6,
                parent=body,
            )

    # Articulated head + hinged lower jaw (facing -Y => +Z glTF forward)
    head = make_empty("Head", (0, -0.66, 0.06), parent=body)
    add_box("Upper_Snout", (0, -0.28, 0.05), (0.46, 0.68, 0.18), mat_hide, parent=head)
    for sx in (-0.18, 0.18):
        add_sphere(f"Croc_Eye_{sx}", (sx, -0.08, 0.16), (0.065, 0.07, 0.06), mat_eye, segs=10, rings=8, parent=head)
    for ty in (-0.24, -0.42, -0.56):
        for sx in (-0.17, 0.17):
            add_cone(
                f"Tooth_{sx}_{ty}",
                (sx, ty, -0.05),
                0.026,
                0.005,
                0.09,
                mat_tooth,
                rot=(math.pi, 0, 0),
                verts=5,
                parent=head,
            )

    jaw = make_empty("Lower_Jaw", (0, -0.02, -0.08), parent=head)
    add_box("Jaw_Mesh", (0, -0.24, -0.02), (0.42, 0.58, 0.11), mat_belly, parent=jaw)

    # 4 Articulated Legs (FL, FR at -Y front; BL, BR at +Y rear)
    leg_specs = [
        ("Leg_FL", (0.42, -0.36, -0.08)),
        ("Leg_FR", (-0.42, -0.36, -0.08)),
        ("Leg_BL", (0.42, 0.36, -0.08)),
        ("Leg_BR", (-0.42, 0.36, -0.08)),
    ]
    legs = {}
    for lname, lpos in leg_specs:
        lpiv = make_empty(lname, lpos, parent=body)
        add_box(f"{lname}_Upper", (0, 0, -0.14), (0.18, 0.22, 0.32), mat_hide, parent=lpiv)
        add_box(f"{lname}_Foot", (0, -0.07, -0.30), (0.22, 0.28, 0.09), mat_ridge, parent=lpiv)
        legs[lname] = lpiv

    # 2-segment sweeping tail (extending toward +Y => -Z glTF rear)
    tail1 = make_empty("Tail_1", (0, 0.62, 0.0), parent=body)
    add_box("Tail_1_Mesh", (0, 0.30, -0.02), (0.42, 0.64, 0.26), mat_hide, parent=tail1)
    add_cone("Tail_1_Crest", (0, 0.30, 0.16), 0.07, 0.015, 0.16, mat_ridge, verts=5, parent=tail1)

    tail2 = make_empty("Tail_2", (0, 0.60, -0.02), parent=tail1)
    add_box("Tail_Fin", (0, 0.34, 0.0), (0.18, 0.72, 0.24), mat_ridge, parent=tail2)

    make_empty("VFX_Origin", (0, 0.0, 0.55), parent=root)
    make_empty("Head_Top", (0, -0.65, 1.35), parent=root)

    animated = [body, head, jaw, tail1, tail2, legs["Leg_FL"], legs["Leg_FR"], legs["Leg_BL"], legs["Leg_BR"]]
    save_rest_poses(animated)

    # Clip 1: idle
    def kf_idle():
        for f, dz, ta in ((0, 0.44, 0.0), (20, 0.47, 0.14), (40, 0.44, 0.0), (60, 0.47, -0.14), (80, 0.44, 0.0)):
            body.location = (0, 0, dz)
            body.keyframe_insert("location", frame=f)
            tail1.rotation_euler = (0, 0, ta)
            tail1.keyframe_insert("rotation_euler", frame=f)
            tail2.rotation_euler = (0, 0, ta * 1.3)
            tail2.keyframe_insert("rotation_euler", frame=f)

    # Clip 2: walk (4-legged alternating terrestrial gait!)
    def kf_walk():
        for idx_f, f in enumerate((0, 7, 14, 21, 28)):
            t = (idx_f / 4.0) * math.tau
            swing = math.sin(t) * 0.52
            body.location = (0, 0, 0.44 + abs(math.sin(t)) * 0.04)
            body.rotation_euler = (0, math.sin(t) * 0.07, math.cos(t) * 0.06)
            body.keyframe_insert("location", frame=f)
            body.keyframe_insert("rotation_euler", frame=f)

            legs["Leg_FL"].rotation_euler = (swing, 0, 0)
            legs["Leg_BR"].rotation_euler = (swing, 0, 0)
            legs["Leg_FR"].rotation_euler = (-swing, 0, 0)
            legs["Leg_BL"].rotation_euler = (-swing, 0, 0)
            for lobj in legs.values():
                lobj.keyframe_insert("rotation_euler", frame=f)

            tail1.rotation_euler = (0, 0, -math.cos(t) * 0.18)
            tail1.keyframe_insert("rotation_euler", frame=f)
            tail2.rotation_euler = (0, 0, -math.cos(t - 0.5) * 0.22)
            tail2.keyframe_insert("rotation_euler", frame=f)

    # Clip 3: swim (legs tucked back sleekly against flanks + powerful side-to-side tail propulsion!)
    def kf_swim():
        for idx_f, f in enumerate((0, 7, 14, 21, 28)):
            t = (idx_f / 4.0) * math.tau
            body.location = (math.sin(t) * 0.06, 0, 0.28 + math.cos(t * 2) * 0.03)
            body.rotation_euler = (0.04, 0, math.sin(t) * 0.11)
            body.keyframe_insert("location", frame=f)
            body.keyframe_insert("rotation_euler", frame=f)

            # Tuck all 4 legs backward (+Y tail direction) along body for streamlined swimming
            legs["Leg_FL"].rotation_euler = (1.15, -0.22, 0.35)
            legs["Leg_FR"].rotation_euler = (1.15, 0.22, -0.35)
            legs["Leg_BL"].rotation_euler = (1.22, -0.18, 0.28)
            legs["Leg_BR"].rotation_euler = (1.22, 0.18, -0.28)
            for lobj in legs.values():
                lobj.keyframe_insert("rotation_euler", frame=f)

            tail1.rotation_euler = (0, 0, math.sin(t - 0.6) * 0.42)
            tail1.keyframe_insert("rotation_euler", frame=f)
            tail2.rotation_euler = (0, 0, math.sin(t - 1.3) * 0.56)
            tail2.keyframe_insert("rotation_euler", frame=f)
            head.rotation_euler = (0, 0, -math.sin(t) * 0.08)
            head.keyframe_insert("rotation_euler", frame=f)

    # Clip 4: attack (open jaw wide + lunge snap forward toward -Y!)
    def kf_attack():
        for f, dy, jaw_ang, head_pitch in (
            (0, 0.0, 0.0, 0.0),
            (7, 0.16, 0.68, -0.22),
            (13, -0.36, -0.05, 0.14),
            (22, 0.0, 0.0, 0.0),
        ):
            body.location = (0, dy, 0.44)
            body.keyframe_insert("location", frame=f)
            head.rotation_euler = (head_pitch, 0, 0)
            head.keyframe_insert("rotation_euler", frame=f)
            jaw.rotation_euler = (jaw_ang, 0, 0)
            jaw.keyframe_insert("rotation_euler", frame=f)

    # Clip 5: death (roll onto back)
    def kf_death():
        for f, dz, roll in ((0, 0.44, 0.0), (20, 0.22, 2.85)):
            body.location = (0, 0, dz)
            body.rotation_euler = (0, roll, 0)
            body.keyframe_insert("location", frame=f)
            body.keyframe_insert("rotation_euler", frame=f)

    push_clip_to_nla(animated, "idle", kf_idle)
    push_clip_to_nla(animated, "walk", kf_walk)
    push_clip_to_nla(animated, "swim", kf_swim)
    push_clip_to_nla(animated, "attack", kf_attack)
    push_clip_to_nla(animated, "death", kf_death)
    export_creature_glb("enemy_mire_croc.glb")


if __name__ == "__main__":
    build_river_serpent()
    build_tide_jelly()
    build_mire_croc()
    print("[Blender Aquatic] All 3 aquatic & amphibious creatures exported successfully!")
