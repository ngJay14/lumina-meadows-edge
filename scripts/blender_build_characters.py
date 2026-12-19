"""
Lumina: Meadow's Edge — Realistic Articulated Multi-Character, Skin & Template Generator (Blender 5.x)
Generates:
  - 6 anatomically detailed, 14-joint articulated .glb models in public/models/characters/:
      1. char_swordsman_default.glb   (Forest Warden / Kiếm Sĩ Rừng)
      2. char_swordsman_obsidian.glb  (Obsidian Flameblade / Kiếm Sĩ Hắc Diệm)
      3. char_rogue_default.glb       (Shadow Rogue / Đạo Chích Bóng Đêm)
      4. char_rogue_bloodmoon.glb     (Bloodmoon Assassin / Thích Khách Huyết Nguyệt)
      5. char_mage_default.glb        (Astral Mage / Pháp Sư Tinh Quang)
      6. char_mage_ashfall.glb        (Ashfall Archmage / Học Giả Tàn Tro)
  - Synced fallback hero GLBs:
      public/models/player.glb
      public/models/player_warden.glb
  - Canonical Blender-authored .gltf 2.0 template:
      public/models/templates/lumina_character_hero_template.gltf

14-Joint Anatomical Hierarchy (100% backward-compatible with legacy 7-node runtime lookups):
  PlayerRoot (Y=0 ground, +Z forward in glTF / -Y forward in Blender)
   ├── Body (Pelvis / Hips pivot, Z=0.90m)
   │    ├── Chest (Spine / Upper Torso pivot, Z=1.04m)
   │    │    ├── Head (Neck pivot, Z=1.46m)
   │    │    ├── Arm_L (Left Shoulder pivot, Z=1.38m) -> Forearm_L (Elbow pivot, Z=1.10m)
   │    │    ├── Arm_R (Right Shoulder pivot, Z=1.38m) -> Forearm_R (Elbow pivot, Z=1.10m) -> Weapon (Palm grip)
   │    │    ├── Cloak (Upper-back collar pivot, Z=1.39m)
   │    │    └── VFX_Origin (Chest socket, Z=1.18m)
   │    ├── Leg_L (Left Hip pivot, Z=0.90m) -> Shin_L (Knee pivot, Z=0.48m)
   │    └── Leg_R (Right Hip pivot, Z=0.90m) -> Shin_R (Knee pivot, Z=0.48m)
   └── DMG_ZONE_Skill1..DMG_ZONE_Skill4 (Empty markers with extras.luminaDamageZone)

10 NLA Clips (30 FPS, full 14-joint biomechanics + overlapping action):
  idle, walk, run, dodge, hurt, death, Skill_1, Skill_2, Skill_3, Skill_4

Run:
  /Applications/Blender.app/Contents/MacOS/blender --background --python scripts/blender_build_characters.py
"""

import base64
import json
import math
import os
import shutil
import bpy
import bmesh
from mathutils import Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "characters")
PUBLIC_MODELS_DIR = os.path.join(PROJECT_ROOT, "public", "models")
TEMPLATE_DIR = os.path.join(PROJECT_ROOT, "public", "models", "templates")
FPS = 30


# =============================================================================
# COLOR, MATERIAL & MESH HELPERS
# =============================================================================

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
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            try:
                coll.remove(block)
            except Exception:
                pass


def make_mat(
    name: str,
    hex_color: str,
    roughness: float = 0.72,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
    double_sided: bool = False,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metallic
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = not double_sided
    if emission_hex and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def smooth_obj(obj, smooth: bool = False):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = smooth


def add_loft(name: str, rings: list, segs: int = 8, mat=None, cap_bottom: bool = True, cap_top: bool = True, smooth: bool = False):
    """
    Build a crisp stylized low-poly lofted mesh from a list of rings:
      ring = (z, cx, cy, rx, ry) or (z, cx, cy, rx, ry, y_front_scale)
    where y_front_scale scales -Y (front) independently from +Y (back) for heroic low-poly sculpting.
    """
    # Enforce stylized low-poly facet budget (6-8 sides for crisp silhouette light-catching)
    lp_segs = max(6, min(8, int(round(segs * 0.58))))
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    ring_verts = []
    for ring in rings:
        z, cx, cy, rx, ry = ring[0], ring[1], ring[2], ring[3], ring[4]
        y_front = ring[5] if len(ring) > 5 else 1.0
        verts = []
        for i in range(lp_segs):
            ang = (2.0 * math.pi * i) / lp_segs
            ca = math.cos(ang)
            sa = math.sin(ang)
            dy = sa * ry * (y_front if sa < 0.0 else 1.0)
            v = bm.verts.new((cx + ca * rx, cy + dy, z))
            verts.append(v)
        ring_verts.append(verts)

    for r in range(len(ring_verts) - 1):
        v0 = ring_verts[r]
        v1 = ring_verts[r + 1]
        for i in range(lp_segs):
            ni = (i + 1) % lp_segs
            bm.faces.new((v0[i], v0[ni], v1[ni], v1[i]))

    if cap_bottom and len(ring_verts) > 0:
        b = rings[0]
        c_bot = bm.verts.new((b[1], b[2], b[0]))
        v0 = ring_verts[0]
        for i in range(lp_segs):
            ni = (i + 1) % lp_segs
            bm.faces.new((v0[ni], v0[i], c_bot))

    if cap_top and len(ring_verts) > 0:
        t = rings[-1]
        c_top = bm.verts.new((t[1], t[2], t[0]))
        vt = ring_verts[-1]
        for i in range(lp_segs):
            ni = (i + 1) % lp_segs
            bm.faces.new((vt[i], vt[ni], c_top))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        set_mat(obj, mat)
    smooth_obj(obj, smooth)
    return obj


def add_draped_cape(name: str, rows: list, cols: int = 4, thickness: float = 0.012, mat=None):
    """
    Build a crisp low-poly angular flowing cape/mantle with bold faceted cloth pleats.
      rows = list of (z, y_center, half_width, arch_y, fold_amp)
    """
    lp_cols = max(3, min(4, int(cols)))
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    front_grid = []
    back_grid = []
    for z, yc, hw, arch_y, fold_amp in rows:
        f_row = []
        b_row = []
        for c in range(lp_cols + 1):
            u = (c / lp_cols) * 2.0 - 1.0  # -1..1
            x = u * hw
            curve_y = yc + arch_y * (1.0 - u * u)
            fold = math.sin(u * math.pi * 2.5) * fold_amp
            fy = curve_y + fold
            f_row.append(bm.verts.new((x, fy, z)))
            b_row.append(bm.verts.new((x, fy - thickness, z)))
        front_grid.append(f_row)
        back_grid.append(b_row)

    n_rows = len(rows)
    for r in range(n_rows - 1):
        for c in range(lp_cols):
            bm.faces.new((front_grid[r][c], front_grid[r][c + 1], front_grid[r + 1][c + 1], front_grid[r + 1][c]))
            bm.faces.new((back_grid[r][c + 1], back_grid[r][c], back_grid[r + 1][c], back_grid[r + 1][c + 1]))

    # Stitch outer edges
    for r in range(n_rows - 1):
        bm.faces.new((back_grid[r][0], front_grid[r][0], front_grid[r + 1][0], back_grid[r + 1][0]))
        bm.faces.new((front_grid[r][lp_cols], back_grid[r][lp_cols], back_grid[r + 1][lp_cols], front_grid[r + 1][lp_cols]))
    for c in range(lp_cols):
        bm.faces.new((front_grid[0][c], back_grid[0][c], back_grid[0][c + 1], front_grid[0][c + 1]))
        bm.faces.new((back_grid[-1][c], front_grid[-1][c], front_grid[-1][c + 1], back_grid[-1][c + 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        set_mat(obj, mat)
    smooth_obj(obj, False)
    return obj


def add_box(name, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, bevel: float = 0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # Crisp flat-shaded low-poly blocks (avoid micro-bevel triangle bloat)
    smooth_obj(o, False)
    return o


def add_cyl(name, verts, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    lp_verts = max(5, min(8, int(verts)))
    bpy.ops.mesh.primitive_cylinder_add(vertices=lp_verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_obj(o, False)
    return o


def add_cone(name, verts, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    lp_verts = max(4, min(7, int(verts)))
    bpy.ops.mesh.primitive_cone_add(vertices=lp_verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_obj(o, False)
    return o


def add_sphere(name, subdiv, radius, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    # Stylized low-poly icosphere: subdiv=1 (20-80 tris) for hero shapes, subdiv=0 (20 tris) for tiny gems/eyes
    lp_subdiv = 0 if radius <= 0.032 else 1
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=lp_subdiv, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_obj(o, False)
    return o


def add_torus(name, major_r, minor_r, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, maj_seg=8, min_seg=4):
    lp_maj = max(6, min(8, int(maj_seg)))
    lp_min = max(4, min(5, int(min_seg)))
    bpy.ops.mesh.primitive_torus_add(
        major_segments=lp_maj,
        minor_segments=lp_min,
        major_radius=major_r,
        minor_radius=minor_r,
        location=loc,
        rotation=rot,
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_obj(o, False)
    return o


def merge_with_pivot(objs, name: str, pivot_world: tuple[float, float, float]):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    merged = bpy.context.active_object
    merged.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    pv = Vector(pivot_world)
    for v in merged.data.vertices:
        v.co -= pv
    merged.data.update()
    merged.location = pv
    return merged


def parent_keep_world(child, parent, child_world, parent_world):
    child.parent = parent
    child.location = (
        child_world[0] - parent_world[0],
        child_world[1] - parent_world[1],
        child_world[2] - parent_world[2],
    )


# =============================================================================
# ANIMATION SYSTEM (14-JOINT, 30 FPS, SMOOTH BEZIER + SHARP STRIKE SNAPS)
# =============================================================================

def save_rest_poses(objects):
    for obj in objects:
        obj["_rest_loc"] = tuple(obj.location)
        obj["_rest_rot"] = tuple(obj.rotation_euler)
        obj["_rest_scl"] = tuple(obj.scale)


def restore_rest_poses(objects):
    for obj in objects:
        obj.location = obj.get("_rest_loc", tuple(obj.location))
        obj.rotation_euler = obj.get("_rest_rot", tuple(obj.rotation_euler))
        obj.scale = obj.get("_rest_scl", tuple(obj.scale))


def set_pose(obj, frame: int, dloc=(0, 0, 0), drot=(0, 0, 0), dscl=(1, 1, 1), key_scale: bool = False):
    rl = obj.get("_rest_loc", (0, 0, 0))
    rr = obj.get("_rest_rot", (0, 0, 0))
    rs = obj.get("_rest_scl", (1, 1, 1))
    obj.location = (rl[0] + dloc[0], rl[1] + dloc[1], rl[2] + dloc[2])
    obj.rotation_euler = (rr[0] + drot[0], rr[1] + drot[1], rr[2] + drot[2])
    obj.scale = (rs[0] * dscl[0], rs[1] * dscl[1], rs[2] * dscl[2])
    obj.keyframe_insert(data_path="location", frame=frame)
    obj.keyframe_insert(data_path="rotation_euler", frame=frame)
    if key_scale or dscl != (1, 1, 1):
        obj.keyframe_insert(data_path="scale", frame=frame)


def smooth_action_curves(action, sharp_frames=()):
    """Smooth AUTO_CLAMPED Bezier curves for natural organic motion, crisp VECTOR snaps on strike frames."""
    sharp_set = set(sharp_frames)
    fcurves = []
    if hasattr(action, "fcurves") and action.fcurves:
        fcurves.extend(action.fcurves)
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in getattr(layer, "strips", []):
                for cbag in getattr(strip, "channelbags", []):
                    fcurves.extend(getattr(cbag, "fcurves", []))
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            if int(round(kp.co.x)) in sharp_set:
                kp.handle_left_type = "VECTOR"
                kp.handle_right_type = "AUTO_CLAMPED"
            else:
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"


def record_clip(clip_name: str, objects, keyframe_fn, sharp_frames=()):
    for obj in objects:
        if obj.animation_data is None:
            obj.animation_data_create()
        obj.animation_data.action = None
    restore_rest_poses(objects)
    keyframe_fn()
    for obj in objects:
        ad = obj.animation_data
        if ad is None or ad.action is None:
            continue
        act = ad.action
        smooth_action_curves(act, sharp_frames)
        act.name = f"{clip_name}_{obj.name}"
        track = ad.nla_tracks.new()
        track.name = clip_name
        frame_start = int(act.frame_range[0])
        strip = track.strips.new(clip_name, frame_start, act)
        strip.name = clip_name
        ad.action = None
    restore_rest_poses(objects)


def set_combat_ready(p: dict, frame: int, archetype: str):
    """Natural athletic combat-ready neutral stance (never stiff T/A-pose)."""
    if archetype == "SWORDSMAN":
        set_pose(p["body"], frame, dloc=(0, 0, -0.02), drot=(0.04, 0, -0.10), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["chest"], frame, drot=(0.03, 0, 0.08), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["head"], frame, drot=(-0.04, 0, 0.02))
        set_pose(p["arm_l"], frame, drot=(-0.18, 0.14, 0.08))
        set_pose(p["forearm_l"], frame, drot=(-0.48, 0, 0.08))
        set_pose(p["arm_r"], frame, drot=(-0.24, -0.14, -0.06))
        set_pose(p["forearm_r"], frame, drot=(-0.54, 0, -0.06))
        set_pose(p["weapon"], frame, drot=(-0.12, 0, 0))
        set_pose(p["leg_l"], frame, drot=(-0.10, 0.04, 0.05))
        set_pose(p["shin_l"], frame, drot=(0.14, 0, 0))
        set_pose(p["leg_r"], frame, drot=(0.08, -0.04, -0.05))
        set_pose(p["shin_r"], frame, drot=(0.10, 0, 0))
        set_pose(p["cloak"], frame, drot=(0.08, 0, 0))
    elif archetype == "ROGUE":
        set_pose(p["body"], frame, dloc=(0, 0, -0.05), drot=(0.12, 0, -0.14), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["chest"], frame, drot=(0.08, 0, 0.12), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["head"], frame, drot=(-0.14, 0, 0.04))
        set_pose(p["arm_l"], frame, drot=(-0.32, 0.22, 0.12))
        set_pose(p["forearm_l"], frame, drot=(-0.78, 0, 0.14))
        set_pose(p["arm_r"], frame, drot=(0.18, -0.22, -0.10))
        set_pose(p["forearm_r"], frame, drot=(-0.72, 0, -0.12))
        set_pose(p["weapon"], frame, drot=(-0.15, 0, 0))
        set_pose(p["leg_l"], frame, drot=(-0.22, 0.05, 0.06))
        set_pose(p["shin_l"], frame, drot=(0.28, 0, 0))
        set_pose(p["leg_r"], frame, drot=(0.14, -0.05, -0.06))
        set_pose(p["shin_r"], frame, drot=(0.22, 0, 0))
        set_pose(p["cloak"], frame, drot=(0.14, 0, 0))
    else:  # MAGE
        set_pose(p["body"], frame, dloc=(0, 0, -0.01), drot=(0.02, 0, -0.06), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["chest"], frame, drot=(0.02, 0, 0.05), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["head"], frame, drot=(-0.02, 0, 0.02))
        set_pose(p["arm_l"], frame, drot=(-0.22, 0.14, 0.06))
        set_pose(p["forearm_l"], frame, drot=(-0.56, 0, 0.12))
        set_pose(p["arm_r"], frame, drot=(-0.38, -0.12, -0.05))
        set_pose(p["forearm_r"], frame, drot=(-0.62, 0, -0.06))
        set_pose(p["weapon"], frame, drot=(0.10, 0, 0))
        set_pose(p["leg_l"], frame, drot=(-0.06, 0.03, 0.04))
        set_pose(p["shin_l"], frame, drot=(0.08, 0, 0))
        set_pose(p["leg_r"], frame, drot=(0.05, -0.03, -0.04))
        set_pose(p["shin_r"], frame, drot=(0.08, 0, 0))
        set_pose(p["cloak"], frame, drot=(0.07, 0, 0))


def build_shared_animations(p: dict, archetype: str):
    """
    Author 10 fluid 14-joint NLA animations at 30 FPS:
      idle, walk, run, dodge, hurt, death, Skill_1, Skill_2, Skill_3, Skill_4
    Sign convention (Blender Z-up, -Y forward):
      - Body/Chest drot X > 0: lean forward; X < 0: arch back
      - Arm/Leg drot X < 0: swing forward/up; X > 0: swing back
      - Forearm drot X < 0: bend elbow naturally forward/up
      - Shin drot X > 0: bend knee naturally backward
      - Cloak drot X > 0: billow/flare backward
    """
    objs = [
        p["body"], p["chest"], p["head"],
        p["arm_l"], p["forearm_l"],
        p["arm_r"], p["forearm_r"], p["weapon"],
        p["leg_l"], p["shin_l"],
        p["leg_r"], p["shin_r"],
        p["cloak"],
    ]
    save_rest_poses(objs)

    # 1. idle (1..46, 1.5s organic breathing + weight shift + cloak sway)
    def anim_idle():
        set_combat_ready(p, 1, archetype)
        set_combat_ready(p, 46, archetype)
        # Inhale peak (frame 23)
        set_pose(p["body"], 23, dloc=(0.012, 0, 0.012), drot=(0.02, 0.02, -0.06))
        set_pose(p["chest"], 23, dloc=(0, 0, 0.008), drot=(-0.03, -0.01, 0.05))
        set_pose(p["head"], 23, drot=(0.03, 0.02, 0.06))
        set_pose(p["arm_l"], 23, drot=(-0.26, 0.18, 0.08))
        set_pose(p["forearm_l"], 23, drot=(-0.58, 0, 0.08))
        set_pose(p["arm_r"], 23, drot=(-0.30, -0.17, -0.06))
        set_pose(p["forearm_r"], 23, drot=(-0.62, 0, -0.06))
        set_pose(p["weapon"], 23, drot=(-0.08, 0, 0))
        set_pose(p["leg_l"], 23, drot=(-0.08, 0.04, 0.04))
        set_pose(p["shin_l"], 23, drot=(0.10, 0, 0))
        set_pose(p["leg_r"], 23, drot=(0.06, -0.04, -0.04))
        set_pose(p["shin_r"], 23, drot=(0.08, 0, 0))
        set_pose(p["cloak"], 23, drot=(0.15, 0, 0.03))
        # Subtle mid-phase cloak & head overlap
        set_pose(p["cloak"], 12, drot=(0.11, 0, -0.02))
        set_pose(p["cloak"], 35, drot=(0.12, 0, 0.02))

    # 2. walk (1..25, 0.8s 4-phase anatomical stride with knee lift & elbow bend)
    def anim_walk():
        # Contact L (1), Passing L->R (7), Contact R (13), Passing R->L (19), Loop (25)
        phases = [
            (1,  -0.02, 0.06,  0.10, -0.10,  -0.44, 0.14,  0.38, 0.24,  0.32, -0.32, -0.34, -0.58, 0.16),
            (7,   0.03, 0.05,  0.00,  0.02,  -0.05, 0.10, -0.22, 0.82,  0.04, -0.45, -0.06, -0.48, 0.22),
            (13, -0.02, 0.06, -0.10,  0.10,   0.38, 0.24, -0.44, 0.14, -0.34, -0.58,  0.32, -0.32, 0.16),
            (19,  0.03, 0.05,  0.00, -0.02,  -0.22, 0.82, -0.05, 0.10, -0.06, -0.48,  0.04, -0.45, 0.22),
            (25, -0.02, 0.06,  0.10, -0.10,  -0.44, 0.14,  0.38, 0.24,  0.32, -0.32, -0.34, -0.58, 0.16),
        ]
        for f, dz, pitch, hip_z, ch_z, ll, sl, lr, sr, al, fal, ar, far, clk in phases:
            set_pose(p["body"], f, dloc=(0, 0, dz), drot=(pitch, 0, hip_z))
            set_pose(p["chest"], f, drot=(0.04, 0, ch_z))
            set_pose(p["head"], f, drot=(-0.05, 0, -hip_z * 0.4))
            set_pose(p["leg_l"], f, drot=(ll, 0, 0))
            set_pose(p["shin_l"], f, drot=(sl, 0, 0))
            set_pose(p["leg_r"], f, drot=(lr, 0, 0))
            set_pose(p["shin_r"], f, drot=(sr, 0, 0))
            set_pose(p["arm_l"], f, drot=(al, 0.10, 0))
            set_pose(p["forearm_l"], f, drot=(fal, 0, 0))
            set_pose(p["arm_r"], f, drot=(ar, -0.10, 0))
            set_pose(p["forearm_r"], f, drot=(far, 0, 0))
            set_pose(p["weapon"], f, drot=(-0.10, 0, 0))
            set_pose(p["cloak"], f, drot=(clk, 0, -hip_z * 0.6))

    # 3. run (1..17, 0.53s athletic sprint with deep knee drive, bent elbows, trailing cloak)
    def anim_run():
        phases = [
            (1,  -0.05, 0.22,  0.16, -0.20, -0.78, 0.22,  0.66, 0.55,  0.65, -1.10, -0.72, -1.25, 0.52),
            (5,   0.05, 0.19,  0.00,  0.04, -0.12, 0.18, -0.55, 1.32,  0.06, -0.95, -0.08, -1.05, 0.62),
            (9,  -0.05, 0.22, -0.16,  0.20,  0.66, 0.55, -0.78, 0.22, -0.72, -1.25,  0.65, -1.10, 0.52),
            (13,  0.05, 0.19,  0.00, -0.04, -0.55, 1.32, -0.12, 0.18, -0.08, -1.05,  0.06, -0.95, 0.62),
            (17, -0.05, 0.22,  0.16, -0.20, -0.78, 0.22,  0.66, 0.55,  0.65, -1.10, -0.72, -1.25, 0.52),
        ]
        for f, dz, pitch, hip_z, ch_z, ll, sl, lr, sr, al, fal, ar, far, clk in phases:
            set_pose(p["body"], f, dloc=(0, 0, dz), drot=(pitch, 0, hip_z))
            set_pose(p["chest"], f, drot=(0.10, 0, ch_z))
            set_pose(p["head"], f, drot=(-0.22, 0, -hip_z * 0.5))
            set_pose(p["leg_l"], f, drot=(ll, 0, 0))
            set_pose(p["shin_l"], f, drot=(sl, 0, 0))
            set_pose(p["leg_r"], f, drot=(lr, 0, 0))
            set_pose(p["shin_r"], f, drot=(sr, 0, 0))
            set_pose(p["arm_l"], f, drot=(al, 0.14, 0))
            set_pose(p["forearm_l"], f, drot=(fal, 0, 0))
            set_pose(p["arm_r"], f, drot=(ar, -0.14, 0))
            set_pose(p["forearm_r"], f, drot=(far, 0, 0))
            set_pose(p["weapon"], f, drot=(-0.22, 0, 0))
            set_pose(p["cloak"], f, drot=(clk, 0, -hip_z * 0.7))

    # 4. dodge (1..16, 0.50s athletic forward dive-tuck & spring recovery)
    def anim_dodge():
        set_combat_ready(p, 1, archetype)
        set_pose(p["body"], 5, dloc=(0, -0.16, -0.28), drot=(0.78, 0, 0.12))
        set_pose(p["chest"], 5, drot=(0.45, 0, -0.10))
        set_pose(p["head"], 5, drot=(-0.55, 0, 0))
        set_pose(p["arm_l"], 5, drot=(-0.85, 0.45, 0))
        set_pose(p["forearm_l"], 5, drot=(-1.25, 0, 0))
        set_pose(p["arm_r"], 5, drot=(-0.75, -0.45, 0))
        set_pose(p["forearm_r"], 5, drot=(-1.15, 0, 0))
        set_pose(p["leg_l"], 5, drot=(-0.95, 0, 0.08))
        set_pose(p["shin_l"], 5, drot=(1.35, 0, 0))
        set_pose(p["leg_r"], 5, drot=(0.65, 0, -0.08))
        set_pose(p["shin_r"], 5, drot=(0.85, 0, 0))
        set_pose(p["cloak"], 5, drot=(0.95, 0, 0))

        set_pose(p["body"], 11, dloc=(0, -0.22, -0.14), drot=(0.32, 0, -0.06))
        set_pose(p["chest"], 11, drot=(0.18, 0, 0.06))
        set_pose(p["head"], 11, drot=(-0.26, 0, 0))
        set_pose(p["leg_l"], 11, drot=(-0.52, 0, 0))
        set_pose(p["shin_l"], 11, drot=(0.68, 0, 0))
        set_pose(p["leg_r"], 11, drot=(0.34, 0, 0))
        set_pose(p["shin_r"], 11, drot=(0.42, 0, 0))
        set_pose(p["cloak"], 11, drot=(0.55, 0, 0))
        set_combat_ready(p, 16, archetype)

    # 5. hurt (1..12, crisp recoil stagger with chest flinch & knee give)
    def anim_hurt():
        set_combat_ready(p, 1, archetype)
        set_pose(p["body"], 4, dloc=(0, 0.14, -0.09), drot=(-0.28, 0.06, 0.18))
        set_pose(p["chest"], 4, drot=(-0.24, -0.06, 0.16))
        set_pose(p["head"], 4, drot=(-0.32, 0, -0.18))
        set_pose(p["arm_l"], 4, drot=(-0.55, 0.48, 0))
        set_pose(p["forearm_l"], 4, drot=(-0.85, 0, 0))
        set_pose(p["arm_r"], 4, drot=(-0.45, -0.52, 0))
        set_pose(p["forearm_r"], 4, drot=(-0.75, 0, 0))
        set_pose(p["leg_l"], 4, drot=(-0.25, 0, 0))
        set_pose(p["shin_l"], 4, drot=(0.42, 0, 0))
        set_pose(p["leg_r"], 4, drot=(0.18, 0, 0))
        set_pose(p["shin_r"], 4, drot=(0.35, 0, 0))
        set_pose(p["cloak"], 4, drot=(-0.22, 0, 0.15))
        set_combat_ready(p, 12, archetype)

    # 6. death (1..24, knees buckle -> collapse backward cleanly)
    def anim_death():
        set_combat_ready(p, 1, archetype)
        set_pose(p["body"], 9, dloc=(0, 0.10, -0.34), drot=(-0.45, 0.10, 0.14))
        set_pose(p["chest"], 9, drot=(-0.35, 0.08, 0.12))
        set_pose(p["head"], 9, drot=(-0.30, 0.12, 0))
        set_pose(p["leg_l"], 9, drot=(-0.75, 0, 0.10))
        set_pose(p["shin_l"], 9, drot=(1.45, 0, 0))
        set_pose(p["leg_r"], 9, drot=(-0.60, 0, -0.10))
        set_pose(p["shin_r"], 9, drot=(1.25, 0, 0))
        set_pose(p["arm_l"], 9, drot=(-0.40, 0.65, 0))
        set_pose(p["forearm_l"], 9, drot=(-0.60, 0, 0))
        set_pose(p["arm_r"], 9, drot=(-0.35, -0.65, 0))
        set_pose(p["forearm_r"], 9, drot=(-0.55, 0, 0))
        set_pose(p["cloak"], 9, drot=(0.25, 0, 0))

        set_pose(p["body"], 24, dloc=(0, 0.36, -0.76), drot=(-1.54, 0.16, 0.10))
        set_pose(p["chest"], 24, drot=(-0.06, 0, 0))
        set_pose(p["head"], 24, drot=(0.15, 0.25, 0))
        set_pose(p["leg_l"], 24, drot=(0.12, 0.12, 0.10))
        set_pose(p["shin_l"], 24, drot=(0.22, 0, 0))
        set_pose(p["leg_r"], 24, drot=(0.06, -0.16, -0.10))
        set_pose(p["shin_r"], 24, drot=(0.18, 0, 0))
        set_pose(p["arm_l"], 24, drot=(-0.25, 1.15, 0))
        set_pose(p["forearm_l"], 24, drot=(-0.35, 0, 0))
        set_pose(p["arm_r"], 24, drot=(-0.20, -1.15, 0))
        set_pose(p["forearm_r"], 24, drot=(-0.30, 0, 0))
        set_pose(p["cloak"], 24, drot=(0.05, 0, 0))

    record_clip("idle", objs, anim_idle)
    record_clip("walk", objs, anim_walk)
    record_clip("run", objs, anim_run)
    record_clip("dodge", objs, anim_dodge)
    record_clip("hurt", objs, anim_hurt)
    record_clip("death", objs, anim_death)

    # =========================================================================
    # ARCHETYPE-SPECIFIC 4-SKILL CHOREOGRAPHY (14 JOINTS, 5-BEAT, OVERLAPPING)
    # =========================================================================
    if archetype == "SWORDSMAN":
        # Skill_1: Dash Cleave (24f, 0.77s) — deep coiled stance -> explosive lunge slash -> overshoot -> elastic settle
        def s1():
            set_combat_ready(p, 1, archetype)
            # Beat 1 (f5): Coiled anticipation — hips drop with squash, chest twists right, blade draws back
            set_pose(p["body"], 5, dloc=(0, 0.14, -0.18), drot=(0.24, 0.06, -0.62), dscl=(1.06, 1.06, 0.91))
            set_pose(p["chest"], 5, drot=(0.18, 0.05, -0.56), dscl=(1.04, 1.04, 0.95))
            set_pose(p["head"], 5, drot=(-0.24, 0, 0.96))
            set_pose(p["arm_r"], 5, drot=(-1.58, -0.62, -0.42))
            set_pose(p["forearm_r"], 5, drot=(-1.22, 0, -0.26))
            set_pose(p["weapon"], 5, drot=(-0.62, 0, -0.26))
            set_pose(p["arm_l"], 5, drot=(-0.78, 0.48, 0.22))
            set_pose(p["forearm_l"], 5, drot=(-1.02, 0, 0.18))
            set_pose(p["leg_l"], 5, drot=(-0.74, 0, 0.14))
            set_pose(p["shin_l"], 5, drot=(0.98, 0, 0))
            set_pose(p["leg_r"], 5, drot=(0.58, 0, -0.12))
            set_pose(p["shin_r"], 5, drot=(0.80, 0, 0))
            set_pose(p["cloak"], 5, drot=(0.28, 0, -0.42))

            # Beat 2-3 (f9 & f10): Explosive diagonal cleave + 2-frame impact hitstop hold
            for f, hold in [(9, 1.0), (10, 1.04)]:
                set_pose(p["body"], f, dloc=(0, -0.38 * hold, -0.10), drot=(0.32, -0.07, 0.64 * hold), dscl=(0.94, 0.94, 1.08))
                set_pose(p["chest"], f, drot=(0.26, -0.06, 0.70 * hold), dscl=(0.96, 0.96, 1.06))
                set_pose(p["head"], f, drot=(-0.36, 0, -1.04))
                set_pose(p["arm_r"], f, drot=(-0.86, 0.72, 0.76 * hold))
                set_pose(p["forearm_r"], f, drot=(-0.16, 0, 0.22))
                set_pose(p["weapon"], f, drot=(0.74 * hold, 0, 0.30))
                set_pose(p["arm_l"], f, drot=(0.74, 0.64, -0.26))
                set_pose(p["forearm_l"], f, drot=(-0.64, 0, -0.14))
                set_pose(p["leg_l"], f, drot=(-0.86, 0, 0.08))
                set_pose(p["shin_l"], f, drot=(0.82, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.80, 0, -0.08))
                set_pose(p["shin_r"], f, drot=(0.36, 0, 0))
                set_pose(p["cloak"], f, drot=(1.04, 0, 0.50))

            # Beat 4 (f14): Follow-through overshoot + cloak whip lag
            set_pose(p["body"], 14, dloc=(0, -0.40, -0.14), drot=(0.34, -0.08, 0.70), dscl=(1.02, 1.02, 0.98))
            set_pose(p["chest"], 14, drot=(0.28, -0.06, 0.74), dscl=(1, 1, 1), key_scale=True)
            set_pose(p["head"], 14, drot=(-0.36, 0, -1.08))
            set_pose(p["arm_r"], 14, drot=(-0.60, 0.80, 0.84))
            set_pose(p["forearm_r"], 14, drot=(-0.28, 0, 0.24))
            set_pose(p["weapon"], 14, drot=(0.64, 0, 0.32))
            set_pose(p["arm_l"], 14, drot=(0.82, 0.66, -0.26))
            set_pose(p["forearm_l"], 14, drot=(-0.74, 0, -0.12))
            set_pose(p["leg_l"], 14, drot=(-0.88, 0, 0.08))
            set_pose(p["shin_l"], 14, drot=(0.90, 0, 0))
            set_pose(p["leg_r"], 14, drot=(0.82, 0, -0.08))
            set_pose(p["shin_r"], 14, drot=(0.44, 0, 0))
            set_pose(p["cloak"], 14, drot=(1.12, 0, 0.64))

            # Beat 5 (f18): Weight shift recovery
            set_pose(p["body"], 18, dloc=(0, -0.14, -0.06), drot=(0.10, 0, 0.18))
            set_pose(p["chest"], 18, drot=(0.08, 0, 0.16))
            set_pose(p["head"], 18, drot=(-0.12, 0, -0.26))
            set_pose(p["arm_r"], 18, drot=(-0.38, 0.14, 0.15))
            set_pose(p["forearm_r"], 18, drot=(-0.58, 0, 0))
            set_pose(p["weapon"], 18, drot=(0.08, 0, 0))
            set_pose(p["arm_l"], 18, drot=(0.12, 0.24, 0))
            set_pose(p["forearm_l"], 18, drot=(-0.52, 0, 0))
            set_pose(p["leg_l"], 18, drot=(-0.32, 0, 0))
            set_pose(p["shin_l"], 18, drot=(0.38, 0, 0))
            set_pose(p["leg_r"], 18, drot=(0.24, 0, 0))
            set_pose(p["shin_r"], 18, drot=(0.26, 0, 0))
            set_pose(p["cloak"], 18, drot=(0.36, 0, 0.18))
            set_combat_ready(p, 24, archetype)

        # Skill_2: Radiant Whirlwind (27f, 0.87s) — low coil -> high-speed 360° blade cyclone -> plant & decelerate
        def s2():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 4, dloc=(0, 0.05, -0.15), drot=(0.16, 0, -0.48))
            set_pose(p["chest"], 4, drot=(0.12, 0, -0.40))
            set_pose(p["head"], 4, drot=(-0.16, 0, 0.72))
            set_pose(p["arm_r"], 4, drot=(-0.42, -1.05, -0.22))
            set_pose(p["forearm_r"], 4, drot=(-0.82, 0, -0.15))
            set_pose(p["weapon"], 4, drot=(0.0, -0.22, -0.25))
            set_pose(p["arm_l"], 4, drot=(-0.38, 0.72, 0.18))
            set_pose(p["forearm_l"], 4, drot=(-0.88, 0, 0.12))
            set_pose(p["leg_l"], 4, drot=(-0.48, 0, 0.14))
            set_pose(p["shin_l"], 4, drot=(0.76, 0, 0))
            set_pose(p["leg_r"], 4, drot=(0.38, 0, -0.14))
            set_pose(p["shin_r"], 4, drot=(0.68, 0, 0))
            set_pose(p["cloak"], 4, drot=(0.22, 0, -0.32))

            for f, zrot, lift, leg_s in [
                (8,  math.pi * 0.55,  0.08,  1),
                (12, math.pi * 1.18,  0.12, -1),
                (16, math.pi * 1.76,  0.07,  1),
                (21, math.pi * 2.10, -0.08, -1),
            ]:
                set_pose(p["body"], f, dloc=(0, 0, lift), drot=(0.16, 0.06, zrot))
                set_pose(p["chest"], f, drot=(0.14, 0.04, 0.28 if f < 21 else -0.12))
                set_pose(p["head"], f, drot=(-0.18, 0, -0.15))
                set_pose(p["arm_r"], f, drot=(-0.18, -1.42, 0.10))
                set_pose(p["forearm_r"], f, drot=(-0.22, 0, 0.08))
                set_pose(p["weapon"], f, drot=(0.18, -0.12, 0.24))
                set_pose(p["arm_l"], f, drot=(-0.24, 1.18, -0.12))
                set_pose(p["forearm_l"], f, drot=(-0.42, 0, -0.10))
                set_pose(p["leg_l"], f, drot=(-0.52 if leg_s > 0 else 0.28, 0, 0.16))
                set_pose(p["shin_l"], f, drot=(0.82 if leg_s > 0 else 0.48, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.28 if leg_s > 0 else -0.52, 0, -0.16))
                set_pose(p["shin_r"], f, drot=(0.48 if leg_s > 0 else 0.82, 0, 0))
                set_pose(p["cloak"], f, drot=(0.95, 0, -0.45))

            set_combat_ready(p, 27, archetype)
            set_pose(p["body"], 27, dloc=(0, 0, -0.02), drot=(0.04, 0, math.pi * 2.0 - 0.10))

        # Skill_3: Crescent Wave (26f, 0.83s) — two-handed high overhead charge -> crushing vertical wave cleave
        def s3():
            set_combat_ready(p, 1, archetype)
            # Beat 1 (f7-f10): Overhead charge with arched spine & flexed elbows
            for f, arch in [(7, 1.0), (10, 1.12)]:
                set_pose(p["body"], f, dloc=(0, 0.10 * arch, 0.04), drot=(-0.18 * arch, 0, -0.16))
                set_pose(p["chest"], f, drot=(-0.24 * arch, 0, -0.14))
                set_pose(p["head"], f, drot=(-0.18, 0, 0.22))
                set_pose(p["arm_r"], f, drot=(-2.45 * arch, -0.18, -0.12))
                set_pose(p["forearm_r"], f, drot=(-0.82, 0, 0.18))
                set_pose(p["weapon"], f, drot=(-0.55, 0, 0))
                set_pose(p["arm_l"], f, drot=(-2.28 * arch, 0.22, 0.14))
                set_pose(p["forearm_l"], f, drot=(-0.92, 0, -0.18))
                set_pose(p["leg_l"], f, drot=(-0.34, 0, 0.08))
                set_pose(p["shin_l"], f, drot=(0.42, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.44, 0, -0.08))
                set_pose(p["shin_r"], f, drot=(0.34, 0, 0))
                set_pose(p["cloak"], f, drot=(0.14, 0, 0))

            # Beat 3 (f14 & f15): Explosive downward cleave + 2-frame impact hold
            for f, hold in [(14, 1.0), (15, 1.03)]:
                set_pose(p["body"], f, dloc=(0, -0.26 * hold, -0.18), drot=(0.38, 0, 0.24), dscl=(1.08, 1.08, 0.89))
                set_pose(p["chest"], f, drot=(0.40, 0, 0.28), dscl=(1.05, 1.05, 0.94))
                set_pose(p["head"], f, drot=(-0.46, 0, -0.36))
                set_pose(p["arm_r"], f, drot=(-0.42, 0.20, 0.26))
                set_pose(p["forearm_r"], f, drot=(-0.14, 0, 0.10))
                set_pose(p["weapon"], f, drot=(0.86 * hold, 0, 0.10))
                set_pose(p["arm_l"], f, drot=(-0.36, -0.18, -0.20))
                set_pose(p["forearm_l"], f, drot=(-0.30, 0, -0.08))
                set_pose(p["leg_l"], f, drot=(-0.78, 0, 0.10))
                set_pose(p["shin_l"], f, drot=(0.98, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.66, 0, -0.10))
                set_pose(p["shin_r"], f, drot=(0.50, 0, 0))
                set_pose(p["cloak"], f, drot=(1.18, 0, 0.22))

            # Beat 4 (f18): Follow-through hold
            set_pose(p["body"], 18, dloc=(0, -0.22, -0.13), drot=(0.26, 0, 0.18))
            set_pose(p["chest"], 18, drot=(0.24, 0, 0.20))
            set_pose(p["head"], 18, drot=(-0.32, 0, -0.26))
            set_pose(p["arm_r"], 18, drot=(-0.36, 0.12, 0.14))
            set_pose(p["forearm_r"], 18, drot=(-0.26, 0, 0))
            set_pose(p["weapon"], 18, drot=(0.45, 0, 0))
            set_pose(p["arm_l"], 18, drot=(-0.28, -0.10, -0.10))
            set_pose(p["forearm_l"], 18, drot=(-0.44, 0, 0))
            set_pose(p["leg_l"], 18, drot=(-0.58, 0, 0.08))
            set_pose(p["shin_l"], 18, drot=(0.74, 0, 0))
            set_pose(p["leg_r"], 18, drot=(0.46, 0, -0.08))
            set_pose(p["shin_r"], 18, drot=(0.38, 0, 0))
            set_pose(p["cloak"], 18, drot=(0.68, 0, 0.10))
            set_combat_ready(p, 26, archetype)

        # Skill_4: Aegis Slam (30f, 0.97s) — deep squat -> heroic skyward leap -> one-knee earth slam -> sanctuary rise
        def s4():
            set_combat_ready(p, 1, archetype)
            # f4: Pre-jump athletic squat (compressed squash)
            set_pose(p["body"], 4, dloc=(0, 0.06, -0.26), drot=(0.30, 0, 0), dscl=(1.10, 1.10, 0.86))
            set_pose(p["chest"], 4, drot=(0.24, 0, 0), dscl=(1.05, 1.05, 0.94))
            set_pose(p["head"], 4, drot=(-0.36, 0, 0))
            set_pose(p["arm_r"], 4, drot=(0.52, -0.26, 0))
            set_pose(p["forearm_r"], 4, drot=(-0.98, 0, 0))
            set_pose(p["weapon"], 4, drot=(-0.28, 0, 0))
            set_pose(p["arm_l"], 4, drot=(0.42, 0.30, 0))
            set_pose(p["forearm_l"], 4, drot=(-0.98, 0, 0))
            set_pose(p["leg_l"], 4, drot=(-0.86, 0, 0.12))
            set_pose(p["shin_l"], 4, drot=(1.26, 0, 0))
            set_pose(p["leg_r"], 4, drot=(-0.68, 0, -0.12))
            set_pose(p["shin_r"], 4, drot=(1.12, 0, 0))
            set_pose(p["cloak"], 4, drot=(0.34, 0, 0))

            # f10: Leap apex (airborne vertical stretch, blade raised to sky, cloak trailing)
            set_pose(p["body"], 10, dloc=(0, -0.10, 0.64), drot=(-0.20, 0, 0), dscl=(0.90, 0.90, 1.14))
            set_pose(p["chest"], 10, drot=(-0.24, 0, 0), dscl=(0.94, 0.94, 1.08))
            set_pose(p["head"], 10, drot=(0.18, 0, 0))
            set_pose(p["arm_r"], 10, drot=(-2.82, -0.20, -0.08))
            set_pose(p["forearm_r"], 10, drot=(-0.64, 0, 0))
            set_pose(p["weapon"], 10, drot=(-0.58, 0, 0))
            set_pose(p["arm_l"], 10, drot=(-2.42, 0.28, 0.12))
            set_pose(p["forearm_l"], 10, drot=(-0.74, 0, 0))
            set_pose(p["leg_l"], 10, drot=(-0.98, 0, 0.14))
            set_pose(p["shin_l"], 10, drot=(1.46, 0, 0))
            set_pose(p["leg_r"], 10, drot=(0.48, 0, -0.14))
            set_pose(p["shin_r"], 10, drot=(0.92, 0, 0))
            set_pose(p["cloak"], 10, drot=(0.15, 0, 0))

            # f15, f17 & f20: Crushing one-knee ground slam + crisp impact squash hold
            for f, hold, sq in [(15, 1.0, (1.14, 1.14, 0.84)), (17, 1.0, (1.10, 1.10, 0.88)), (20, 0.94, (1.03, 1.03, 0.96))]:
                set_pose(p["body"], f, dloc=(0, -0.22, -0.36 * hold), drot=(0.46 * hold, 0, 0.12), dscl=sq)
                set_pose(p["chest"], f, drot=(0.38 * hold, 0, 0.12), dscl=(1.04, 1.04, 0.95))
                set_pose(p["head"], f, drot=(-0.54 * hold, 0, -0.16))
                set_pose(p["arm_r"], f, drot=(-0.68, -0.08, 0.18))
                set_pose(p["forearm_r"], f, drot=(-0.20, 0, 0))
                set_pose(p["weapon"], f, drot=(0.95, 0, 0))
                set_pose(p["arm_l"], f, drot=(-0.48, 0.56, -0.20))
                set_pose(p["forearm_l"], f, drot=(-0.62, 0, 0))
                set_pose(p["leg_l"], f, drot=(-1.08, 0, 0.14))
                set_pose(p["shin_l"], f, drot=(1.28, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.68, 0, -0.14))
                set_pose(p["shin_r"], f, drot=(1.18, 0, 0))
                set_pose(p["cloak"], f, drot=(1.24 * hold, 0, 0))

            # f25: Powerful stand-up
            set_pose(p["body"], 25, dloc=(0, -0.06, -0.08), drot=(0.14, 0, 0))
            set_pose(p["chest"], 25, drot=(0.10, 0, 0))
            set_pose(p["head"], 25, drot=(-0.14, 0, 0))
            set_pose(p["leg_l"], 25, drot=(-0.34, 0, 0.06))
            set_pose(p["shin_l"], 25, drot=(0.44, 0, 0))
            set_pose(p["leg_r"], 25, drot=(0.24, 0, -0.06))
            set_pose(p["shin_r"], 25, drot=(0.32, 0, 0))
            set_pose(p["cloak"], 25, drot=(0.38, 0, 0))
            set_combat_ready(p, 30, archetype)

        sharp_map = {"Skill_1": (9,), "Skill_2": (8,), "Skill_3": (14,), "Skill_4": (15,)}

    elif archetype == "ROGUE":
        # Skill_1: Shadow Lunge (21f, 0.67s) — predator crouch -> lightning dagger thrust -> agile recoil
        def s1():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 5, dloc=(0, 0.18, -0.34), drot=(0.48, 0, -0.40), dscl=(1.08, 1.08, 0.88))
            set_pose(p["chest"], 5, drot=(0.34, 0, -0.32), dscl=(1.04, 1.04, 0.95))
            set_pose(p["head"], 5, drot=(-0.58, 0, 0.62))
            set_pose(p["arm_r"], 5, drot=(0.88, -0.42, -0.22))
            set_pose(p["forearm_r"], 5, drot=(-1.10, 0, -0.14))
            set_pose(p["weapon"], 5, drot=(-0.42, 0, 0))
            set_pose(p["arm_l"], 5, drot=(-0.76, 0.40, 0.24))
            set_pose(p["forearm_l"], 5, drot=(-1.22, 0, 0.20))
            set_pose(p["leg_l"], 5, drot=(-1.04, 0, 0.14))
            set_pose(p["shin_l"], 5, drot=(1.40, 0, 0))
            set_pose(p["leg_r"], 5, drot=(0.70, 0, -0.14))
            set_pose(p["shin_r"], 5, drot=(0.98, 0, 0))
            set_pose(p["cloak"], 5, drot=(0.46, 0, -0.28))

            for f, hold in [(10, 1.0), (11, 1.03)]:
                set_pose(p["body"], f, dloc=(0, -0.46 * hold, -0.20), drot=(0.52, -0.07, 0.54), dscl=(0.92, 0.92, 1.10))
                set_pose(p["chest"], f, drot=(0.40, -0.06, 0.58), dscl=(0.95, 0.95, 1.06))
                set_pose(p["head"], f, drot=(-0.68, 0, -0.88))
                set_pose(p["arm_r"], f, drot=(-1.64, 0.20, 0.18))
                set_pose(p["forearm_r"], f, drot=(-0.12, 0, 0))
                set_pose(p["weapon"], f, drot=(0.64 * hold, 0, 0))
                set_pose(p["arm_l"], f, drot=(1.14, 0.58, -0.24))
                set_pose(p["forearm_l"], f, drot=(-0.46, 0, 0))
                set_pose(p["leg_l"], f, drot=(-0.94, 0, 0.10))
                set_pose(p["shin_l"], f, drot=(1.00, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.94, 0, -0.10))
                set_pose(p["shin_r"], f, drot=(0.24, 0, 0))
                set_pose(p["cloak"], f, drot=(1.22, 0, 0.38))

            set_pose(p["body"], 14, dloc=(0, -0.34, -0.16), drot=(0.36, -0.04, 0.34))
            set_pose(p["chest"], 14, drot=(0.26, 0, 0.36))
            set_pose(p["head"], 14, drot=(-0.48, 0, -0.56))
            set_pose(p["arm_r"], 14, drot=(-1.22, 0.12, 0.10))
            set_pose(p["forearm_r"], 14, drot=(-0.38, 0, 0))
            set_pose(p["leg_l"], 14, drot=(-0.64, 0, 0.08))
            set_pose(p["shin_l"], 14, drot=(0.72, 0, 0))
            set_pose(p["leg_r"], 14, drot=(0.64, 0, -0.08))
            set_pose(p["shin_r"], 14, drot=(0.32, 0, 0))
            set_pose(p["cloak"], 14, drot=(0.78, 0, 0.22))
            set_combat_ready(p, 21, archetype)

        # Skill_2: Fan of Daggers (22f, 0.70s) — back-hop tuck + crossed elbows -> explosive fan throw -> cushioned land
        def s2():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 6, dloc=(0, 0.20, 0.26), drot=(-0.18, 0, 0))
            set_pose(p["chest"], 6, drot=(0.14, 0, 0))
            set_pose(p["head"], 6, drot=(0.06, 0, 0))
            set_pose(p["arm_l"], 6, drot=(-0.95, -0.58, 0.22))
            set_pose(p["forearm_l"], 6, drot=(-1.48, 0, 0.28))
            set_pose(p["arm_r"], 6, drot=(-0.95, 0.58, -0.22))
            set_pose(p["forearm_r"], 6, drot=(-1.48, 0, -0.28))
            set_pose(p["weapon"], 6, drot=(-0.35, 0, 0))
            set_pose(p["leg_l"], 6, drot=(-0.78, 0, 0.14))
            set_pose(p["shin_l"], 6, drot=(1.32, 0, 0))
            set_pose(p["leg_r"], 6, drot=(-0.54, 0, -0.14))
            set_pose(p["shin_r"], 6, drot=(1.12, 0, 0))
            set_pose(p["cloak"], 6, drot=(0.25, 0, 0))

            set_pose(p["body"], 11, dloc=(0, 0.14, 0.12), drot=(0.22, 0, 0))
            set_pose(p["chest"], 11, drot=(-0.14, 0, 0))
            set_pose(p["head"], 11, drot=(-0.10, 0, 0))
            set_pose(p["arm_l"], 11, drot=(-1.28, 1.32, -0.22))
            set_pose(p["forearm_l"], 11, drot=(-0.18, 0, -0.15))
            set_pose(p["arm_r"], 11, drot=(-1.28, -1.32, 0.22))
            set_pose(p["forearm_r"], 11, drot=(-0.18, 0, 0.15))
            set_pose(p["weapon"], 11, drot=(0.55, 0, 0.20))
            set_pose(p["leg_l"], 11, drot=(-0.46, 0, 0.18))
            set_pose(p["shin_l"], 11, drot=(0.68, 0, 0))
            set_pose(p["leg_r"], 11, drot=(0.42, 0, -0.18))
            set_pose(p["shin_r"], 11, drot=(0.56, 0, 0))
            set_pose(p["cloak"], 11, drot=(0.95, 0, 0))

            set_pose(p["body"], 16, dloc=(0, 0.04, -0.14), drot=(0.18, 0, 0))
            set_pose(p["chest"], 16, drot=(0.12, 0, 0))
            set_pose(p["leg_l"], 16, drot=(-0.58, 0, 0.10))
            set_pose(p["shin_l"], 16, drot=(0.88, 0, 0))
            set_pose(p["leg_r"], 16, drot=(0.34, 0, -0.10))
            set_pose(p["shin_r"], 16, drot=(0.64, 0, 0))
            set_pose(p["cloak"], 16, drot=(0.45, 0, 0))
            set_combat_ready(p, 22, archetype)

        # Skill_3: Twin Blade Flurry (25f, 0.80s) — 4 alternating razor X-slashes with snapping elbows & footwork
        def s3():
            set_combat_ready(p, 1, archetype)
            for f, side in [(5, 1), (9, -1), (13, 1), (17, -1)]:
                set_pose(p["body"], f, dloc=(0, -0.16, -0.12), drot=(0.22, -0.05 * side, side * 0.42))
                set_pose(p["chest"], f, drot=(0.18, -0.04 * side, side * 0.48))
                set_pose(p["head"], f, drot=(-0.28, 0, -side * 0.72))
                set_pose(p["arm_r"], f, drot=(-1.42 if side > 0 else 0.52, -0.48 * side, 0.25 * side))
                set_pose(p["forearm_r"], f, drot=(-0.24 if side > 0 else -1.18, 0, 0.15 * side))
                set_pose(p["weapon"], f, drot=(0.48 if side > 0 else -0.22, 0, 0.22 * side))
                set_pose(p["arm_l"], f, drot=(-1.42 if side < 0 else 0.52, -0.48 * side, -0.25 * side))
                set_pose(p["forearm_l"], f, drot=(-0.24 if side < 0 else -1.18, 0, -0.15 * side))
                set_pose(p["leg_l"], f, drot=(-0.58 if side > 0 else 0.36, 0, 0.12))
                set_pose(p["shin_l"], f, drot=(0.78 if side > 0 else 0.52, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.36 if side > 0 else -0.58, 0, -0.12))
                set_pose(p["shin_r"], f, drot=(0.52 if side > 0 else 0.78, 0, 0))
                set_pose(p["cloak"], f, drot=(0.75, 0, -side * 0.42))
            set_combat_ready(p, 25, archetype)

        # Skill_4: Phantom Veil (25f, 0.80s) — low smoke-bomb drop -> acrobatic 360° vanish spin -> stealth land
        def s4():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 6, dloc=(0, 0, -0.34), drot=(0.42, 0, math.pi * 0.65))
            set_pose(p["chest"], 6, drot=(0.28, 0, 0.22))
            set_pose(p["head"], 6, drot=(-0.48, 0, 0))
            set_pose(p["arm_l"], 6, drot=(-0.38, 0.75, 0))
            set_pose(p["forearm_l"], 6, drot=(-0.95, 0, 0))
            set_pose(p["arm_r"], 6, drot=(-0.38, -0.75, 0))
            set_pose(p["forearm_r"], 6, drot=(-0.95, 0, 0))
            set_pose(p["leg_l"], 6, drot=(-1.02, 0, 0.18))
            set_pose(p["shin_l"], 6, drot=(1.42, 0, 0))
            set_pose(p["leg_r"], 6, drot=(0.58, 0, -0.18))
            set_pose(p["shin_r"], 6, drot=(1.12, 0, 0))
            set_pose(p["cloak"], 6, drot=(0.82, 0, -0.40))

            set_pose(p["body"], 13, dloc=(0, 0, 0.28), drot=(-0.14, 0, math.pi * 1.55))
            set_pose(p["chest"], 13, drot=(-0.10, 0, 0.25))
            set_pose(p["head"], 13, drot=(0.12, 0, 0))
            set_pose(p["arm_l"], 13, drot=(-0.45, 1.38, -0.18))
            set_pose(p["forearm_l"], 13, drot=(-0.42, 0, 0))
            set_pose(p["arm_r"], 13, drot=(-0.45, -1.38, 0.18))
            set_pose(p["forearm_r"], 13, drot=(-0.42, 0, 0))
            set_pose(p["leg_l"], 13, drot=(-0.74, 0, 0.22))
            set_pose(p["shin_l"], 13, drot=(1.22, 0, 0))
            set_pose(p["leg_r"], 13, drot=(-0.54, 0, -0.22))
            set_pose(p["shin_r"], 13, drot=(1.05, 0, 0))
            set_pose(p["cloak"], 13, drot=(1.12, 0, -0.52))

            set_pose(p["body"], 19, dloc=(0, 0, -0.18), drot=(0.24, 0, math.pi * 2.0 - 0.10))
            set_pose(p["chest"], 19, drot=(0.16, 0, 0.10))
            set_pose(p["leg_l"], 19, drot=(-0.64, 0, 0.14))
            set_pose(p["shin_l"], 19, drot=(0.94, 0, 0))
            set_pose(p["leg_r"], 19, drot=(0.42, 0, -0.14))
            set_pose(p["shin_r"], 19, drot=(0.76, 0, 0))
            set_pose(p["cloak"], 19, drot=(0.55, 0, 0))

            set_combat_ready(p, 25, archetype)
            set_pose(p["body"], 25, dloc=(0, 0, -0.05), drot=(0.12, 0, math.pi * 2.0 - 0.14))

        sharp_map = {"Skill_1": (10,), "Skill_2": (11,), "Skill_3": (5, 9, 13, 17), "Skill_4": (6,)}

    else:  # MAGE
        # Skill_1: Astral Bolt (22f, 0.70s) — graceful arcane gather -> decisive staff thrust & recoil
        def s1():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 6, dloc=(0, 0.08, -0.04), drot=(-0.10, 0, -0.34))
            set_pose(p["chest"], 6, drot=(-0.12, 0, -0.30))
            set_pose(p["head"], 6, drot=(0.10, 0, 0.56))
            set_pose(p["arm_r"], 6, drot=(-1.08, -0.35, -0.15))
            set_pose(p["forearm_r"], 6, drot=(-1.12, 0, -0.14))
            set_pose(p["weapon"], 6, drot=(-0.32, 0, 0))
            set_pose(p["arm_l"], 6, drot=(-0.82, 0.36, 0.14))
            set_pose(p["forearm_l"], 6, drot=(-1.08, 0, 0.20))
            set_pose(p["leg_l"], 6, drot=(-0.34, 0, 0.08))
            set_pose(p["shin_l"], 6, drot=(0.44, 0, 0))
            set_pose(p["leg_r"], 6, drot=(0.36, 0, -0.08))
            set_pose(p["shin_r"], 6, drot=(0.32, 0, 0))
            set_pose(p["cloak"], 6, drot=(0.18, 0, -0.24))

            for f, hold in [(11, 1.0), (12, 1.03)]:
                set_pose(p["body"], f, dloc=(0, -0.18 * hold, -0.06), drot=(0.18, 0, 0.38), dscl=(0.94, 0.94, 1.08))
                set_pose(p["chest"], f, drot=(0.18, 0, 0.42), dscl=(0.96, 0.96, 1.06))
                set_pose(p["head"], f, drot=(-0.18, 0, -0.64))
                set_pose(p["arm_r"], f, drot=(-1.72, 0.18, 0.14))
                set_pose(p["forearm_r"], f, drot=(-0.14, 0, 0))
                set_pose(p["weapon"], f, drot=(0.62 * hold, 0, 0))
                set_pose(p["arm_l"], f, drot=(-1.34, 0.54, -0.20))
                set_pose(p["forearm_l"], f, drot=(-0.28, 0, -0.10))
                set_pose(p["leg_l"], f, drot=(-0.56, 0, 0.10))
                set_pose(p["shin_l"], f, drot=(0.64, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.54, 0, -0.10))
                set_pose(p["shin_r"], f, drot=(0.28, 0, 0))
                set_pose(p["cloak"], f, drot=(0.86, 0, 0.32))

            set_pose(p["body"], 16, dloc=(0, -0.06, -0.02), drot=(0.04, 0, 0.16))
            set_pose(p["chest"], 16, drot=(0.04, 0, 0.18))
            set_pose(p["arm_r"], 16, drot=(-1.28, 0.08, 0.06))
            set_pose(p["forearm_r"], 16, drot=(-0.44, 0, 0))
            set_pose(p["cloak"], 16, drot=(0.42, 0, 0.14))
            set_combat_ready(p, 22, archetype)

        # Skill_2: Arcane Nova (27f, 0.87s) — levitate & compress energy -> explosive arms-wide shockwave -> float down
        def s2():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 8, dloc=(0, 0, 0.38), drot=(0.16, 0, 0), dscl=(0.90, 0.90, 1.10))
            set_pose(p["chest"], 8, drot=(0.18, 0, 0), dscl=(0.94, 0.94, 1.06))
            set_pose(p["head"], 8, drot=(0.22, 0, 0))
            set_pose(p["arm_l"], 8, drot=(-1.24, -0.56, 0.22))
            set_pose(p["forearm_l"], 8, drot=(-1.40, 0, 0.28))
            set_pose(p["arm_r"], 8, drot=(-1.24, 0.56, -0.22))
            set_pose(p["forearm_r"], 8, drot=(-1.40, 0, -0.28))
            set_pose(p["weapon"], 8, drot=(-0.44, 0, 0))
            set_pose(p["leg_l"], 8, drot=(-0.44, 0, 0.10))
            set_pose(p["shin_l"], 8, drot=(0.72, 0, 0))
            set_pose(p["leg_r"], 8, drot=(-0.24, 0, -0.10))
            set_pose(p["shin_r"], 8, drot=(0.52, 0, 0))
            set_pose(p["cloak"], 8, drot=(0.20, 0, 0))

            for f, hold in [(14, 1.0), (15, 1.04)]:
                set_pose(p["body"], f, dloc=(0, 0, 0.46), drot=(-0.22, 0, 0), dscl=(1.10, 1.10, 0.92))
                set_pose(p["chest"], f, drot=(-0.28, 0, 0), dscl=(1.06, 1.06, 0.96))
                set_pose(p["head"], f, drot=(-0.32, 0, 0))
                set_pose(p["arm_l"], f, drot=(-0.38, 1.56 * hold, -0.24))
                set_pose(p["forearm_l"], f, drot=(-0.16, 0, -0.12))
                set_pose(p["arm_r"], f, drot=(-0.38, -1.56 * hold, 0.24))
                set_pose(p["forearm_r"], f, drot=(-0.16, 0, 0.12))
                set_pose(p["weapon"], f, drot=(0.56 * hold, 0, -0.26))
                set_pose(p["leg_l"], f, drot=(0.26, 0, 0.18))
                set_pose(p["shin_l"], f, drot=(0.34, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.26, 0, -0.18))
                set_pose(p["shin_r"], f, drot=(0.34, 0, 0))
                set_pose(p["cloak"], f, drot=(1.18, 0, 0))

            set_pose(p["body"], 20, dloc=(0, 0, 0.16), drot=(-0.06, 0, 0))
            set_pose(p["chest"], 20, drot=(-0.08, 0, 0))
            set_pose(p["arm_l"], 20, drot=(-0.28, 0.85, -0.10))
            set_pose(p["forearm_l"], 20, drot=(-0.36, 0, 0))
            set_pose(p["arm_r"], 20, drot=(-0.28, -0.85, 0.10))
            set_pose(p["forearm_r"], 20, drot=(-0.36, 0, 0))
            set_pose(p["cloak"], 20, drot=(0.55, 0, 0))
            set_combat_ready(p, 27, archetype)

        # Skill_3: Frost Tempest (29f, 0.93s) — raise staff to sky -> channel frost storm -> slam staff butt down
        def s3():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 8, dloc=(0, 0.05, 0.22), drot=(-0.16, 0, -0.14))
            set_pose(p["chest"], 8, drot=(-0.22, 0, -0.12))
            set_pose(p["head"], 8, drot=(-0.28, 0, 0.18))
            set_pose(p["arm_r"], 8, drot=(-2.72, -0.24, -0.10))
            set_pose(p["forearm_r"], 8, drot=(-0.34, 0, 0))
            set_pose(p["weapon"], 8, drot=(-0.35, 0, 0))
            set_pose(p["arm_l"], 8, drot=(-2.18, 0.38, 0.14))
            set_pose(p["forearm_l"], 8, drot=(-0.58, 0, 0))
            set_pose(p["leg_l"], 8, drot=(-0.32, 0, 0.10))
            set_pose(p["shin_l"], 8, drot=(0.48, 0, 0))
            set_pose(p["leg_r"], 8, drot=(0.24, 0, -0.10))
            set_pose(p["shin_r"], 8, drot=(0.38, 0, 0))
            set_pose(p["cloak"], 8, drot=(0.28, 0, 0))

            for f, hold in [(15, 1.0), (16, 1.03)]:
                set_pose(p["body"], f, dloc=(0, -0.14 * hold, -0.14), drot=(0.26, 0, 0.18), dscl=(1.08, 1.08, 0.90))
                set_pose(p["chest"], f, drot=(0.26, 0, 0.20), dscl=(1.04, 1.04, 0.95))
                set_pose(p["head"], f, drot=(-0.28, 0, -0.26))
                set_pose(p["arm_r"], f, drot=(-1.02, -0.10, 0.14))
                set_pose(p["forearm_r"], f, drot=(-0.20, 0, 0))
                set_pose(p["weapon"], f, drot=(0.74 * hold, 0, 0))
                set_pose(p["arm_l"], f, drot=(-1.48, 0.62, -0.16))
                set_pose(p["forearm_l"], f, drot=(-0.22, 0, 0))
                set_pose(p["leg_l"], f, drot=(-0.64, 0, 0.12))
                set_pose(p["shin_l"], f, drot=(0.86, 0, 0))
                set_pose(p["leg_r"], f, drot=(0.50, 0, -0.12))
                set_pose(p["shin_r"], f, drot=(0.58, 0, 0))
                set_pose(p["cloak"], f, drot=(1.04, 0, 0.20))

            set_pose(p["body"], 21, dloc=(0, -0.09, -0.08), drot=(0.16, 0, 0.12))
            set_pose(p["chest"], 21, drot=(0.14, 0, 0.12))
            set_pose(p["arm_r"], 21, drot=(-0.92, -0.08, 0.08))
            set_pose(p["forearm_r"], 21, drot=(-0.34, 0, 0))
            set_pose(p["cloak"], 21, drot=(0.52, 0, 0.08))
            set_combat_ready(p, 29, archetype)

        # Skill_4: Blink Surge (23f, 0.73s) — phase-stretch spiral -> arrival burst & sanctuary arms-open
        def s4():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 7, dloc=(0, 0, 0.30), drot=(0.10, 0, math.pi), dscl=(0.82, 0.82, 1.15))
            set_pose(p["chest"], 7, drot=(0.08, 0, 0.25))
            set_pose(p["head"], 7, drot=(-0.10, 0, 0))
            set_pose(p["arm_l"], 7, drot=(-0.88, -0.32, 0))
            set_pose(p["forearm_l"], 7, drot=(-1.12, 0, 0))
            set_pose(p["arm_r"], 7, drot=(-1.05, 0.32, 0))
            set_pose(p["forearm_r"], 7, drot=(-1.12, 0, 0))
            set_pose(p["weapon"], 7, drot=(-0.32, 0, 0))
            set_pose(p["leg_l"], 7, drot=(-0.52, 0, 0))
            set_pose(p["shin_l"], 7, drot=(0.88, 0, 0))
            set_pose(p["leg_r"], 7, drot=(0.24, 0, 0))
            set_pose(p["shin_r"], 7, drot=(0.58, 0, 0))
            set_pose(p["cloak"], 7, drot=(0.65, 0, -0.45))

            set_pose(p["body"], 13, dloc=(0, -0.16, -0.06), drot=(0.14, 0, math.pi * 2.0), dscl=(1.06, 1.06, 0.95))
            set_pose(p["chest"], 13, drot=(-0.12, 0, 0))
            set_pose(p["head"], 13, drot=(-0.08, 0, 0))
            set_pose(p["arm_l"], 13, drot=(-0.68, 1.32, -0.16))
            set_pose(p["forearm_l"], 13, drot=(-0.24, 0, 0))
            set_pose(p["arm_r"], 13, drot=(-1.18, -1.05, 0.16))
            set_pose(p["forearm_r"], 13, drot=(-0.22, 0, 0))
            set_pose(p["weapon"], 13, drot=(0.42, 0, 0))
            set_pose(p["leg_l"], 13, drot=(-0.54, 0, 0.14))
            set_pose(p["shin_l"], 13, drot=(0.74, 0, 0))
            set_pose(p["leg_r"], 13, drot=(0.42, 0, -0.14))
            set_pose(p["shin_r"], 13, drot=(0.52, 0, 0))
            set_pose(p["cloak"], 13, drot=(1.02, 0, 0))

            set_combat_ready(p, 23, archetype)
            set_pose(p["body"], 23, dloc=(0, 0, -0.01), drot=(0.02, 0, math.pi * 2.0 - 0.06), dscl=(1, 1, 1))

        sharp_map = {"Skill_1": (11,), "Skill_2": (14,), "Skill_3": (15,), "Skill_4": (13,)}

    record_clip("Skill_1", objs, s1, sharp_frames=sharp_map["Skill_1"])
    record_clip("Skill_2", objs, s2, sharp_frames=sharp_map["Skill_2"])
    record_clip("Skill_3", objs, s3, sharp_frames=sharp_map["Skill_3"])
    record_clip("Skill_4", objs, s4, sharp_frames=sharp_map["Skill_4"])


# =============================================================================
# SKILL METADATA & CHARACTER PALETTES
# =============================================================================

SKILL_SETS = {
    "SWORDSMAN": [
        {
            "slot": 1,
            "slug": "dash_cleave",
            "name": {"vi": "Trảm Lướt", "en": "Dash Cleave"},
            "description": {
                "vi": "Lướt nhanh về phía trước và tung nhát chém xuyên phá kẻ địch trên đường đi.",
                "en": "Lunge forward with a heavy blade slash cutting through enemies in a line.",
            },
            "clip": "Skill_1",
            "staminaCost": 22,
            "cooldownSec": 4.0,
            "castTimeSec": 0.65,
            "dashDistance": 4.2,
            "vfxColorHex": "#38bdf8",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill1",
                    "shape": "BOX",
                    "width": 2.2,
                    "length": 4.4,
                    "radius": 2.2,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.9,
                    "offsetZ": 2.1,
                    "hitTimeSec": 0.28,
                    "damageMult": 1.45,
                    "knockback": 2.6,
                }
            ],
        },
        {
            "slot": 2,
            "slug": "radiant_whirlwind",
            "name": {"vi": "Lốc Xoáy Quang Kiếm", "en": "Radiant Whirlwind"},
            "description": {
                "vi": "Xoay tròn thanh kiếm 360° tạo cơn lốc ánh sáng chém toàn bộ kẻ địch xung quanh.",
                "en": "Spin 360° with a radiant blade vortex damaging all nearby foes.",
            },
            "clip": "Skill_2",
            "staminaCost": 28,
            "cooldownSec": 6.0,
            "castTimeSec": 0.8,
            "dashDistance": 0.0,
            "vfxColorHex": "#f59e0b",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill2",
                    "shape": "CIRCLE",
                    "radius": 3.4,
                    "width": 3.4,
                    "length": 3.4,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.85,
                    "offsetZ": 0.0,
                    "hitTimeSec": 0.34,
                    "damageMult": 1.65,
                    "knockback": 3.2,
                }
            ],
        },
        {
            "slot": 3,
            "slug": "crescent_wave",
            "name": {"vi": "Kiếm Khí Xé Gió", "en": "Crescent Wave"},
            "description": {
                "vi": "Bổ kiếm từ trên cao phóng ra luồng kiếm khí hình quạt cực mạnh phía trước.",
                "en": "Unleash an overhead crescent slash projecting a wide forward shockwave cone.",
            },
            "clip": "Skill_3",
            "staminaCost": 26,
            "cooldownSec": 5.5,
            "castTimeSec": 0.75,
            "dashDistance": 0.0,
            "vfxColorHex": "#fbbf24",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill3",
                    "shape": "CONE",
                    "radius": 5.2,
                    "angleDeg": 95,
                    "width": 3.0,
                    "length": 5.2,
                    "offsetX": 0.0,
                    "offsetY": 0.9,
                    "offsetZ": 0.4,
                    "hitTimeSec": 0.36,
                    "damageMult": 1.75,
                    "knockback": 3.5,
                }
            ],
        },
        {
            "slot": 4,
            "slug": "aegis_slam",
            "name": {"vi": "Thánh Kiếm Giáng Trần", "en": "Aegis Slam"},
            "description": {
                "vi": "Nhảy lên giáng kiếm xuống đất gây chấn động diện rộng và hồi một phần sinh lực.",
                "en": "Leap and slam your sword into the earth for massive AoE shockwave and self-rally.",
            },
            "clip": "Skill_4",
            "staminaCost": 36,
            "cooldownSec": 10.0,
            "castTimeSec": 0.9,
            "dashDistance": 1.5,
            "vfxColorHex": "#f97316",
            "statusEffect": {"type": "SHIELD_HEAL", "healPct": 0.12, "durationSec": 4.0},
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill4",
                    "shape": "CIRCLE",
                    "radius": 4.3,
                    "width": 4.3,
                    "length": 4.3,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.25,
                    "offsetZ": 1.1,
                    "hitTimeSec": 0.42,
                    "damageMult": 2.25,
                    "knockback": 4.6,
                }
            ],
        },
    ],
    "ROGUE": [
        {
            "slot": 1,
            "slug": "shadow_lunge",
            "name": {"vi": "Ám Ảnh Đột Kích", "en": "Shadow Lunge"},
            "description": {
                "vi": "Hóa bóng lao xuyên mục tiêu với tốc độ chớp nhoáng, gây chí mạng cao.",
                "en": "Blink-lunge through foes in a razor-thin shadow dash with lethal precision.",
            },
            "clip": "Skill_1",
            "staminaCost": 18,
            "cooldownSec": 3.2,
            "castTimeSec": 0.52,
            "dashDistance": 5.5,
            "vfxColorHex": "#a855f7",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill1",
                    "shape": "BOX",
                    "width": 1.8,
                    "length": 5.5,
                    "radius": 1.8,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.85,
                    "offsetZ": 2.6,
                    "hitTimeSec": 0.2,
                    "damageMult": 1.5,
                    "knockback": 1.8,
                }
            ],
        },
        {
            "slot": 2,
            "slug": "fan_of_daggers",
            "name": {"vi": "Phi Tiêu Bóng Tối", "en": "Fan of Daggers"},
            "description": {
                "vi": "Phóng 5 lưỡi dao bóng tối hình quạt tầm xa xuyên thấu mục tiêu phía trước.",
                "en": "Hurl 5 shadow daggers in a deadly spread fan toward your aim direction.",
            },
            "clip": "Skill_2",
            "staminaCost": 22,
            "cooldownSec": 4.5,
            "castTimeSec": 0.58,
            "dashDistance": -1.2,
            "vfxColorHex": "#ec4899",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill2",
                    "shape": "PROJECTILE",
                    "radius": 0.55,
                    "length": 11.0,
                    "width": 1.0,
                    "angleDeg": 52,
                    "projectileCount": 5,
                    "projectileSpeed": 22.0,
                    "offsetX": 0.0,
                    "offsetY": 1.05,
                    "offsetZ": 0.65,
                    "hitTimeSec": 0.25,
                    "damageMult": 0.85,
                    "knockback": 1.4,
                }
            ],
        },
        {
            "slot": 3,
            "slug": "twin_blade_flurry",
            "name": {"vi": "Vũ Điệu Song Đao", "en": "Twin Blade Flurry"},
            "description": {
                "vi": "Liên hoàn chém song đoản kiếm cực nhanh vào vùng quạt cận chiến.",
                "en": "Unleash a blinding twin-dagger flurry slicing everything in front of you.",
            },
            "clip": "Skill_3",
            "staminaCost": 24,
            "cooldownSec": 5.0,
            "castTimeSec": 0.68,
            "dashDistance": 0.8,
            "vfxColorHex": "#f43f5e",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill3",
                    "shape": "CONE",
                    "radius": 3.8,
                    "angleDeg": 120,
                    "width": 2.6,
                    "length": 3.8,
                    "offsetX": 0.0,
                    "offsetY": 0.9,
                    "offsetZ": 0.35,
                    "hitTimeSec": 0.28,
                    "damageMult": 1.9,
                    "knockback": 2.0,
                }
            ],
        },
        {
            "slot": 4,
            "slug": "phantom_veil",
            "name": {"vi": "Sương Mù Ẩn Thân", "en": "Phantom Veil"},
            "description": {
                "vi": "Kích nổ vòng khói bóng tối gây sát thương xung quanh và tăng mạnh tốc độ di chuyển.",
                "en": "Detonate a shadow-smoke ring around you, damaging foes and granting a burst of speed.",
            },
            "clip": "Skill_4",
            "staminaCost": 30,
            "cooldownSec": 9.0,
            "castTimeSec": 0.65,
            "dashDistance": 0.0,
            "vfxColorHex": "#8b5cf6",
            "statusEffect": {"type": "SPEED_STEALTH", "speedMult": 1.38, "durationSec": 4.0},
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill4",
                    "shape": "RING",
                    "innerRadius": 0.8,
                    "radius": 4.2,
                    "width": 4.2,
                    "length": 4.2,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.45,
                    "offsetZ": 0.0,
                    "hitTimeSec": 0.24,
                    "damageMult": 1.6,
                    "knockback": 3.8,
                }
            ],
        },
    ],
    "MAGE": [
        {
            "slot": 1,
            "slug": "astral_bolt",
            "name": {"vi": "Cầu Lửa Tinh Vân", "en": "Astral Bolt"},
            "description": {
                "vi": "Phóng 3 quả cầu năng lượng tinh quang bay xuyên về phía mục tiêu.",
                "en": "Fire a volley of 3 concentrated astral energy bolts along your aim.",
            },
            "clip": "Skill_1",
            "staminaCost": 20,
            "cooldownSec": 3.5,
            "castTimeSec": 0.6,
            "dashDistance": 0.0,
            "vfxColorHex": "#38bdf8",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill1",
                    "shape": "PROJECTILE",
                    "radius": 0.65,
                    "length": 14.0,
                    "width": 1.1,
                    "angleDeg": 24,
                    "projectileCount": 3,
                    "projectileSpeed": 19.0,
                    "offsetX": 0.0,
                    "offsetY": 1.15,
                    "offsetZ": 0.75,
                    "hitTimeSec": 0.26,
                    "damageMult": 1.1,
                    "knockback": 2.0,
                }
            ],
        },
        {
            "slot": 2,
            "slug": "arcane_nova",
            "name": {"vi": "Vòng Ấn Bùng Nổ", "en": "Arcane Nova"},
            "description": {
                "vi": "Giải phóng vòng ấn ma pháp đẩy lùi toàn bộ kẻ địch áp sát.",
                "en": "Release a pulsing arcane shock-ring knocking back surrounding enemies.",
            },
            "clip": "Skill_2",
            "staminaCost": 26,
            "cooldownSec": 6.0,
            "castTimeSec": 0.72,
            "dashDistance": 0.0,
            "vfxColorHex": "#818cf8",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill2",
                    "shape": "RING",
                    "innerRadius": 0.5,
                    "radius": 4.6,
                    "width": 4.6,
                    "length": 4.6,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.6,
                    "offsetZ": 0.0,
                    "hitTimeSec": 0.36,
                    "damageMult": 1.65,
                    "knockback": 5.2,
                }
            ],
        },
        {
            "slot": 3,
            "slug": "frost_tempest",
            "name": {"vi": "Bão Băng Thánh Điện", "en": "Frost Tempest"},
            "description": {
                "vi": "Triệu hồi cơn bão băng tinh thể phía trước gây sát thương diện rộng lớn.",
                "en": "Summon a crystalline frost tempest ahead dealing heavy area damage.",
            },
            "clip": "Skill_3",
            "staminaCost": 32,
            "cooldownSec": 7.5,
            "castTimeSec": 0.85,
            "dashDistance": 0.0,
            "vfxColorHex": "#22d3ee",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill3",
                    "shape": "CIRCLE",
                    "radius": 4.2,
                    "width": 4.2,
                    "length": 4.2,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.35,
                    "offsetZ": 4.5,
                    "hitTimeSec": 0.45,
                    "damageMult": 2.15,
                    "knockback": 2.4,
                }
            ],
        },
        {
            "slot": 4,
            "slug": "blink_surge",
            "name": {"vi": "Dịch Chuyển Thời Không", "en": "Blink Surge"},
            "description": {
                "vi": "Dịch chuyển chớp nhoáng về phía trước và kích nổ luồng tinh quang tại điểm đáp.",
                "en": "Phase-blink forward and detonate an astral surge at your arrival point.",
            },
            "clip": "Skill_4",
            "staminaCost": 28,
            "cooldownSec": 8.5,
            "castTimeSec": 0.6,
            "dashDistance": 6.5,
            "vfxColorHex": "#c084fc",
            "statusEffect": {"type": "SHIELD_HEAL", "healPct": 0.1, "durationSec": 3.5},
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill4",
                    "shape": "CIRCLE",
                    "radius": 3.6,
                    "width": 3.6,
                    "length": 3.6,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.5,
                    "offsetZ": 1.8,
                    "hitTimeSec": 0.3,
                    "damageMult": 1.8,
                    "knockback": 3.5,
                }
            ],
        },
    ],
}

TEMPLATE_SKILLS_DOC = {
    "vi": "File mẫu v3 (Blender 14-Joint Anatomical Rig). Cây khớp: PlayerRoot -> Body (Pelvis) -> [Chest -> (Head, Arm_L -> Forearm_L, Arm_R -> Forearm_R -> Weapon, Cloak, VFX_Origin), Leg_L -> Shin_L, Leg_R -> Shin_R] + 4 node Empty DMG_ZONE_Skill1..4 (kèm luminaDamageZone) + 10 animation mẫu 30 FPS (idle, walk, run, dodge, hurt, death, Skill_1..4). Hỗ trợ đầy đủ Kỹ Năng Đa Hiệu Ứng (effects[]) và tương thích ngược với model 7-node cũ.",
    "en": "v3 Blender 14-Joint Anatomical Rig Template. Hierarchy: PlayerRoot -> Body (Pelvis) -> [Chest -> (Head, Arm_L -> Forearm_L, Arm_R -> Forearm_R -> Weapon, Cloak, VFX_Origin), Leg_L -> Shin_L, Leg_R -> Shin_R] + 4 Empty markers DMG_ZONE_Skill1..4 (with luminaDamageZone) + 10 smooth 30 FPS sample clips (idle, walk, run, dodge, hurt, death, Skill_1..4). Full Multi-Effect skills[] support and backward-compatible with legacy 7-node rigs.",
    "hierarchy": "PlayerRoot -> Body -> [Chest -> (Head, Arm_L -> Forearm_L, Arm_R -> Forearm_R -> Weapon, Cloak, VFX_Origin), Leg_L -> Shin_L, Leg_R -> Shin_R]",
    "shapes": ["CIRCLE", "CONE", "BOX", "RING", "PROJECTILE", "SELF_BUFF"],
    "effectTypes": [
        "INSTANT_DAMAGE", "PERSISTENT_DOT", "SLOW_ZONE", "STUN_ROOT",
        "HEAL_ZONE", "BUFF_ZONE", "DEBUFF_VULNERABLE", "KNOCKBACK_PULL",
    ],
    "targetTeams": ["ENEMY", "ALLY", "SELF", "ALL"],
    "buffStats": ["SPEED", "ATK", "DAMAGE_REDUCTION", "STAMINA_REGEN"],
}

CHARACTER_SPECS = [
    {
        "filename": "char_swordsman_default.glb",
        "archetype": "SWORDSMAN",
        "variant": "DEFAULT",
        "palette": {
            "tunic": "#1f5f46",
            "tunic_dark": "#133d2d",
            "cloak": "#b91c1c",
            "armor": "#cbd5e1",
            "trim": "#f59e0b",
            "leather": "#5c3a21",
            "skin": "#f0c29e",
            "skin_shade": "#d49a76",
            "hair": "#3b2818",
            "iris": "#1d4ed8",
            "weapon": "#e2e8f0",
            "glow": "#38bdf8",
            "glow_strength": 1.9,
        },
    },
    {
        "filename": "char_swordsman_obsidian.glb",
        "archetype": "SWORDSMAN",
        "variant": "OBSIDIAN",
        "palette": {
            "tunic": "#18181b",
            "tunic_dark": "#09090b",
            "cloak": "#9a3412",
            "armor": "#27272a",
            "trim": "#f97316",
            "leather": "#1c1917",
            "skin": "#e2b49a",
            "skin_shade": "#c28c70",
            "hair": "#09090b",
            "iris": "#f97316",
            "weapon": "#3f3f46",
            "glow": "#f97316",
            "glow_strength": 3.5,
        },
    },
    {
        "filename": "char_rogue_default.glb",
        "archetype": "ROGUE",
        "variant": "DEFAULT",
        "palette": {
            "tunic": "#1e1b4b",
            "tunic_dark": "#110f2e",
            "cloak": "#312e81",
            "armor": "#334155",
            "trim": "#a855f7",
            "leather": "#1f2937",
            "skin": "#ecc3a5",
            "skin_shade": "#cb9a7c",
            "hair": "#111827",
            "iris": "#a855f7",
            "weapon": "#94a3b8",
            "glow": "#a855f7",
            "glow_strength": 2.5,
        },
    },
    {
        "filename": "char_rogue_bloodmoon.glb",
        "archetype": "ROGUE",
        "variant": "BLOODMOON",
        "palette": {
            "tunic": "#2a0a14",
            "tunic_dark": "#16050a",
            "cloak": "#881337",
            "armor": "#18181b",
            "trim": "#fbbf24",
            "leather": "#1c1917",
            "skin": "#f3d2be",
            "skin_shade": "#d4a68d",
            "hair": "#e2e8f0",
            "iris": "#fb7185",
            "weapon": "#e11d48",
            "glow": "#fb7185",
            "glow_strength": 3.6,
        },
    },
    {
        "filename": "char_mage_default.glb",
        "archetype": "MAGE",
        "variant": "DEFAULT",
        "palette": {
            "tunic": "#1d4ed8",
            "tunic_dark": "#142f85",
            "cloak": "#1e3a8a",
            "armor": "#dbeafe",
            "trim": "#facc15",
            "leather": "#3b2f63",
            "skin": "#f5cfb4",
            "skin_shade": "#d6a487",
            "hair": "#e2e8f0",
            "iris": "#38bdf8",
            "weapon": "#78350f",
            "glow": "#38bdf8",
            "glow_strength": 3.8,
        },
    },
    {
        "filename": "char_mage_ashfall.glb",
        "archetype": "MAGE",
        "variant": "ASHFALL",
        "palette": {
            "tunic": "#3b0764",
            "tunic_dark": "#23043d",
            "cloak": "#581c87",
            "armor": "#1f2937",
            "trim": "#f59e0b",
            "leather": "#27272a",
            "skin": "#e8c5b0",
            "skin_shade": "#c79a82",
            "hair": "#fef08a",
            "iris": "#f59e0b",
            "weapon": "#292524",
            "glow": "#f59e0b",
            "glow_strength": 4.2,
        },
    },
]


# =============================================================================
# ANATOMICAL 14-JOINT CHARACTER BUILDER
# =============================================================================

def build_character_model(spec: dict, export_template_gltf: bool = False, sync_player_fallback: bool = False):
    clear_scene()
    bpy.context.scene.render.fps = FPS
    archetype = spec["archetype"]
    variant = spec["variant"]
    p = spec["palette"]

    # Materials (preserve Mat_Cloak_Crimson and Mat_Sword_Silver for runtime tinting compatibility)
    mat_tunic = make_mat("Mat_Tunic", p["tunic"], roughness=0.76)
    mat_tunic_dark = make_mat("Mat_Tunic_Dark", p["tunic_dark"], roughness=0.82)
    mat_cloak = make_mat("Mat_Cloak_Crimson", p["cloak"], roughness=0.74, double_sided=True)
    mat_armor = make_mat("Mat_Armor", p["armor"], roughness=0.34, metallic=0.72)
    mat_trim = make_mat("Mat_Trim_Gold", p["trim"], roughness=0.28, metallic=0.82)
    mat_leather = make_mat("Mat_Leather", p["leather"], roughness=0.80)
    mat_skin = make_mat("Mat_Skin", p["skin"], roughness=0.62)
    mat_skin_shade = make_mat("Mat_Skin_Shade", p["skin_shade"], roughness=0.66)
    mat_hair = make_mat("Mat_Hair", p["hair"], roughness=0.68)
    mat_sclera = make_mat("Mat_Eye_Sclera", "#f8fafc", roughness=0.25)
    mat_iris = make_mat(
        "Mat_Eye_Iris",
        p["iris"],
        roughness=0.20,
        emission_hex=p["iris"] if variant in ("OBSIDIAN", "ASHFALL", "BLOODMOON") else None,
        emission_strength=1.8 if variant in ("OBSIDIAN", "ASHFALL", "BLOODMOON") else 0.0,
    )
    mat_dark = make_mat("Mat_Dark_Eye", "#0f172a", roughness=0.25)
    mat_weapon = make_mat("Mat_Sword_Silver", p["weapon"], roughness=0.24, metallic=0.88)
    mat_glow = make_mat(
        "Mat_Arcane_Glow",
        p["glow"],
        roughness=0.20,
        metallic=0.12,
        emission_hex=p["glow"],
        emission_strength=p["glow_strength"],
    )

    # Heroic Anatomical Proportions (~1.78m total height, Y=0 ground)
    HIP_Z = 0.90
    CHEST_Z = 1.04
    NECK_Z = 1.46
    SHOULDER_X = 0.235 if archetype != "ROGUE" else 0.215
    SHOULDER_Z = 1.37
    ELBOW_X = SHOULDER_X + 0.035
    ELBOW_Z = 1.10
    HAND_X = SHOULDER_X + 0.055
    HAND_Y = -0.045
    HAND_Z = 0.80
    HIP_X = 0.112
    KNEE_Z = 0.48
    CLOAK_POS = (0.0, 0.125, 1.38)
    HAND_R_POS = (-HAND_X, HAND_Y, HAND_Z)
    HAND_L_POS = (HAND_X, HAND_Y, HAND_Z)

    # Root Empty
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=(0, 0, 0))
    root = bpy.context.active_object
    root.name = "PlayerRoot"

    # =========================================================================
    # 1. BODY (Pelvis / Hips / Belt / Pouches / Tassets or Robe Skirt)
    # =========================================================================
    body_parts = [
        add_loft(
            "Pelvis_Core",
            [
                (0.80, 0.0, 0.005, 0.155, 0.105, 0.95),
                (0.88, 0.0, 0.002, 0.182, 0.122, 1.02),
                (0.96, 0.0, 0.000, 0.172, 0.118, 1.00),
                (1.05, 0.0, 0.000, 0.156, 0.108, 1.00),
            ],
            segs=14,
            mat=mat_tunic_dark,
        ),
        add_loft(
            "Waist_Belt",
            [
                (0.95, 0.0, 0.0, 0.184, 0.128),
                (0.99, 0.0, 0.0, 0.188, 0.132),
                (1.03, 0.0, 0.0, 0.180, 0.126),
            ],
            segs=14,
            mat=mat_leather,
        ),
        add_box("Belt_Buckle_Frame", loc=(0.0, -0.132, 0.99), scale=(0.088, 0.028, 0.072), mat=mat_trim, bevel=0.006),
        add_box("Belt_Buckle_Gem", loc=(0.0, -0.144, 0.99), scale=(0.038, 0.014, 0.038), mat=mat_glow, bevel=0.004),
        add_box("Hip_Pouch_L", loc=(0.185, -0.02, 0.94), rot=(0, 0.14, 0.15), scale=(0.055, 0.075, 0.095), mat=mat_leather, bevel=0.008),
        add_box("Hip_Pouch_Clasp_L", loc=(0.205, -0.03, 0.955), scale=(0.022, 0.024, 0.024), mat=mat_trim),
    ]

    if archetype == "SWORDSMAN":
        # Armored hip tassets + front/back split war-skirt
        for side_s in (-1, 1):
            body_parts.append(
                add_box(
                    f"Hip_Tasset_{'L' if side_s > 0 else 'R'}",
                    loc=(side_s * 0.185, -0.01, 0.82),
                    rot=(0.06, -side_s * 0.18, 0),
                    scale=(0.055, 0.165, 0.24),
                    mat=mat_armor,
                    bevel=0.008,
                )
            )
            body_parts.append(
                add_box(
                    f"Hip_Tasset_Trim_{'L' if side_s > 0 else 'R'}",
                    loc=(side_s * 0.205, -0.01, 0.72),
                    rot=(0.06, -side_s * 0.18, 0),
                    scale=(0.024, 0.172, 0.032),
                    mat=mat_trim,
                )
            )
        body_parts.append(
            add_box("Front_Tabard_Lower", loc=(0, -0.125, 0.78), rot=(-0.10, 0, 0), scale=(0.14, 0.024, 0.34), mat=mat_tunic, bevel=0.005)
        )
        body_parts.append(
            add_box("Front_Tabard_Border", loc=(0, -0.136, 0.63), rot=(-0.10, 0, 0), scale=(0.146, 0.016, 0.036), mat=mat_trim)
        )
    elif archetype == "ROGUE":
        # Sleek twin side coattails + throwing knife bandolier on hip
        for side_s in (-1, 1):
            body_parts.append(
                add_box(
                    f"Rogue_Hip_Flap_{'L' if side_s > 0 else 'R'}",
                    loc=(side_s * 0.165, 0.03, 0.80),
                    rot=(0.12, -side_s * 0.16, 0),
                    scale=(0.045, 0.14, 0.26),
                    mat=mat_cloak,
                    bevel=0.006,
                )
            )
        body_parts.append(add_box("Knife_Sheath_R", loc=(-0.18, 0.05, 0.90), rot=(0.45, 0.2, 0), scale=(0.04, 0.04, 0.16), mat=mat_leather, bevel=0.005))
        body_parts.append(add_box("Knife_Hilt_R", loc=(-0.18, 0.01, 0.98), rot=(0.45, 0.2, 0), scale=(0.028, 0.028, 0.055), mat=mat_trim))
    else:  # MAGE
        # Layered flowing arcane robe lower skirt + ornate front stole
        body_parts.extend([
            add_loft(
                "Mage_Robe_Lower",
                [
                    (0.28, 0.0, 0.015, 0.30, 0.23, 0.92),
                    (0.55, 0.0, 0.008, 0.24, 0.18, 0.96),
                    (0.80, 0.0, 0.002, 0.20, 0.14, 1.00),
                    (0.96, 0.0, 0.000, 0.18, 0.128, 1.00),
                ],
                segs=16,
                mat=mat_tunic,
                cap_bottom=False,
            ),
            add_loft(
                "Mage_Robe_Hem_Trim",
                [
                    (0.26, 0.0, 0.016, 0.312, 0.238, 0.92),
                    (0.32, 0.0, 0.014, 0.296, 0.226, 0.92),
                ],
                segs=16,
                mat=mat_trim,
                cap_bottom=False,
                cap_top=False,
            ),
            add_box("Mage_Front_Stole", loc=(0.0, -0.148, 0.68), rot=(-0.12, 0, 0), scale=(0.145, 0.022, 0.62), mat=mat_cloak, bevel=0.004),
            add_box("Mage_Stole_Sigil", loc=(0.0, -0.162, 0.62), rot=(-0.12, 0, 0), scale=(0.065, 0.014, 0.18), mat=mat_glow),
        ])

    body_obj = merge_with_pivot(body_parts, "Body", (0.0, 0.0, HIP_Z))

    # =========================================================================
    # 2. CHEST (Sculpted Upper Torso / Ribcage / Armor / Collar / Back Ornament)
    # =========================================================================
    chest_w = 0.215 if archetype == "SWORDSMAN" else (0.192 if archetype == "ROGUE" else 0.198)
    chest_parts = [
        add_loft(
            "Torso_Upper",
            [
                (1.02, 0.0, 0.000, 0.150, 0.105, 1.00),
                (1.14, 0.0, -0.004, chest_w * 0.86, 0.122, 1.08),
                (1.28, 0.0, -0.008, chest_w, 0.132, 1.14),  # sculpted pectoral/ribcage fullness
                (1.39, 0.0, -0.002, chest_w * 0.92, 0.112, 1.04),  # clavicle ridge
                (1.45, 0.0, 0.004, 0.095, 0.082, 0.98),  # trapezius into neck
            ],
            segs=14,
            mat=mat_tunic,
        ),
        add_torus("Neck_Collar_Trim", 0.098, 0.022, loc=(0.0, 0.0, 1.43), mat=mat_trim if archetype != "ROGUE" else mat_cloak),
    ]

    if archetype == "SWORDSMAN":
        chest_parts.extend([
            # Layered sculpted breastplate + pectoral bevel + shoulder baldric
            add_loft(
                "Cuirass_Plate",
                [
                    (1.06, 0.0, -0.006, 0.166, 0.118, 1.08),
                    (1.20, 0.0, -0.014, 0.205, 0.134, 1.16),
                    (1.33, 0.0, -0.012, 0.218, 0.138, 1.16),
                    (1.40, 0.0, -0.004, 0.165, 0.115, 1.02),
                ],
                segs=14,
                mat=mat_armor,
            ),
            add_box("Chest_Crest_Frame", loc=(0.0, -0.158, 1.27), rot=(0.08, 0, 0), scale=(0.115, 0.028, 0.145), mat=mat_trim, bevel=0.006),
            add_box("Chest_Crest_Core", loc=(0.0, -0.172, 1.27), rot=(0.08, 0, 0), scale=(0.056, 0.018, 0.086), mat=mat_glow if variant == "OBSIDIAN" else mat_cloak),
            add_box("Baldric_Strap", loc=(0.0, -0.138, 1.22), rot=(0.04, 0.66, 0), scale=(0.44, 0.028, 0.052), mat=mat_leather, bevel=0.005),
            add_box("Back_Scabbard_Mount", loc=(0.0, 0.135, 1.24), scale=(0.16, 0.04, 0.16), mat=mat_leather, bevel=0.008),
        ])
        if variant == "OBSIDIAN":
            # Volcanic jagged back blades & glowing chest ribs
            for side_s in (-1, 1):
                chest_parts.extend([
                    add_cone(f"Obsidian_Fin_{side_s}", 6, 0.052, 0.006, 0.34, loc=(side_s * 0.14, 0.15, 1.46), rot=(0.38, side_s * 0.38, 0), mat=mat_armor),
                    add_cone(f"Obsidian_Core_{side_s}", 6, 0.026, 0.004, 0.24, loc=(side_s * 0.14, 0.16, 1.45), rot=(0.38, side_s * 0.38, 0), mat=mat_glow),
                ])
    elif archetype == "ROGUE":
        chest_parts.extend([
            add_box("Leather_Harness_L", loc=(0.085, -0.125, 1.24), rot=(0.04, 0.28, 0), scale=(0.052, 0.026, 0.34), mat=mat_leather, bevel=0.004),
            add_box("Leather_Harness_R", loc=(-0.085, -0.125, 1.24), rot=(0.04, -0.28, 0), scale=(0.052, 0.026, 0.34), mat=mat_leather, bevel=0.004),
            add_box("Chest_Brooch", loc=(0.0, -0.138, 1.32), scale=(0.068, 0.026, 0.052), mat=mat_trim, bevel=0.005),
            add_torus("Scarf_Wrap_Lower", 0.145, 0.038, loc=(0.0, 0.005, 1.41), scale=(1.05, 0.92, 1.0), mat=mat_cloak),
            add_torus("Scarf_Wrap_Upper", 0.125, 0.032, loc=(0.0, 0.002, 1.45), scale=(1.02, 0.90, 1.0), mat=mat_cloak),
        ])
        if variant == "BLOODMOON":
            chest_parts.append(add_box("Bloodmoon_Talisman", loc=(0.0, -0.145, 1.20), scale=(0.055, 0.018, 0.14), mat=mat_glow, bevel=0.004))
    else:  # MAGE
        chest_parts.extend([
            add_loft(
                "Mage_Mantle_Shoulders",
                [
                    (1.26, 0.0, 0.0, 0.228, 0.148, 1.05),
                    (1.36, 0.0, 0.0, 0.242, 0.146, 1.04),
                    (1.42, 0.0, 0.006, 0.165, 0.118, 0.98),
                ],
                segs=14,
                mat=mat_cloak,
            ),
            add_box("Mage_Chest_Medallion", loc=(0.0, -0.146, 1.32), scale=(0.082, 0.026, 0.082), mat=mat_trim, bevel=0.006),
            add_sphere("Mage_Chest_Gem", 1, 0.026, loc=(0.0, -0.160, 1.32), mat=mat_glow),
            add_cone("Mage_High_Collar", 12, 0.145, 0.205, 0.16, loc=(0.0, 0.065, 1.47), rot=(0.24, 0, 0), scale=(1.05, 0.62, 1.0), mat=mat_cloak),
        ])
        if variant == "ASHFALL":
            chest_parts.extend([
                add_torus("Archmage_Halo", 0.30, 0.020, loc=(0.0, 0.20, 1.62), rot=(math.pi / 2, 0, 0), mat=mat_glow),
                add_torus("Archmage_Halo_Inner", 0.22, 0.012, loc=(0.0, 0.20, 1.62), rot=(math.pi / 2, 0, 0), mat=mat_trim),
            ])
        else:
            chest_parts.extend([
                add_sphere("Astral_Back_Orb", 2, 0.072, loc=(0.0, 0.22, 1.56), mat=mat_glow),
                add_torus("Astral_Orb_Ring", 0.115, 0.011, loc=(0.0, 0.22, 1.56), rot=(0.65, 0.45, 0), mat=mat_trim),
            ])

    chest_obj = merge_with_pivot(chest_parts, "Chest", (0.0, 0.0, CHEST_Z))

    # =========================================================================
    # 3. HEAD (Neck + Sculpted Cranium/Jaw/Nose/Eyes/Brows/Ears/Mouth + Headgear)
    # =========================================================================
    head_parts = [
        # Anatomical neck
        add_loft(
            "Neck_Column",
            [
                (1.42, 0.0, 0.005, 0.066, 0.062),
                (1.48, 0.0, 0.002, 0.056, 0.056),
                (1.53, 0.0, 0.000, 0.058, 0.060),
            ],
            segs=10,
            mat=mat_skin_shade,
        ),
        # Sculpted human head (chin -> jaw -> cheeks -> brow -> cranium)
        add_loft(
            "Head_Sculpt",
            [
                (1.505, 0.0, -0.022, 0.044, 0.052, 1.18),  # chin
                (1.545, 0.0, -0.010, 0.084, 0.095, 1.12),  # jawline / mouth
                (1.595, 0.0, -0.004, 0.104, 0.116, 1.06),  # cheekbones / nose
                (1.645, 0.0,  0.000, 0.108, 0.122, 1.04),  # brow / temples
                (1.705, 0.0,  0.008, 0.106, 0.120, 0.98),  # upper cranium
                (1.755, 0.0,  0.012, 0.072, 0.084, 0.96),  # crown
            ],
            segs=14,
            mat=mat_skin,
        ),
        # Sculpted nose bridge & tip
        add_cone("Nose_Bridge", 6, 0.018, 0.009, 0.048, loc=(0.0, -0.118, 1.598), rot=(0.24, 0, 0), scale=(0.82, 1.0, 1.0), mat=mat_skin_shade),
        # Subtle mouth/lips line
        add_box("Mouth_Line", loc=(0.0, -0.102, 1.548), scale=(0.046, 0.012, 0.010), mat=mat_skin_shade, bevel=0.003),
        # Sculpted Ears
        add_sphere("Ear_L", 1, 0.026, loc=(0.104, 0.006, 1.608), scale=(0.48, 0.78, 1.25), mat=mat_skin_shade),
        add_sphere("Ear_R", 1, 0.026, loc=(-0.104, 0.006, 1.608), scale=(0.48, 0.78, 1.25), mat=mat_skin_shade),
    ]

    # Detailed Eyes (Sclera + Iris + Pupil + Eyebrows) unless covered by full Obsidian visor
    if not (archetype == "SWORDSMAN" and variant == "OBSIDIAN"):
        for side_s, tag in ((1, "L"), (-1, "R")):
            ex = side_s * 0.042
            head_parts.extend([
                add_sphere(f"Eye_Sclera_{tag}", 1, 0.020, loc=(ex, -0.106, 1.622), scale=(1.12, 0.68, 0.78), mat=mat_sclera),
                add_sphere(f"Eye_Iris_{tag}", 1, 0.013, loc=(ex, -0.116, 1.622), scale=(0.95, 0.55, 0.95), mat=mat_iris),
                add_sphere(f"Eye_Pupil_{tag}", 1, 0.007, loc=(ex, -0.121, 1.622), scale=(0.9, 0.45, 0.9), mat=mat_dark),
                add_box(f"Eyebrow_{tag}", loc=(ex, -0.114, 1.644), rot=(0, -side_s * 0.14, 0), scale=(0.044, 0.016, 0.011), mat=mat_hair, bevel=0.002),
            ])

    # Archetype & Skin-Specific Hair / Helm / Hood / Hat
    if archetype == "SWORDSMAN":
        if variant == "OBSIDIAN":
            head_parts.extend([
                add_loft(
                    "Obsidian_Greathelm",
                    [
                        (1.50, 0.0, -0.010, 0.112, 0.126, 1.10),
                        (1.58, 0.0, -0.006, 0.128, 0.140, 1.12),
                        (1.67, 0.0,  0.002, 0.132, 0.145, 1.08),
                        (1.76, 0.0,  0.010, 0.105, 0.120, 1.00),
                        (1.80, 0.0,  0.014, 0.045, 0.055, 1.00),
                    ],
                    segs=14,
                    mat=mat_armor,
                ),
                add_box("Helm_Crest_Ridge", loc=(0.0, 0.01, 1.78), scale=(0.032, 0.22, 0.068), mat=mat_trim, bevel=0.006),
                add_box("Helm_Visor_Slit", loc=(0.0, -0.138, 1.622), scale=(0.145, 0.032, 0.026), mat=mat_glow, bevel=0.004),
                add_box("Helm_Cheek_Guard_L", loc=(0.092, -0.088, 1.56), rot=(0, 0, -0.35), scale=(0.045, 0.095, 0.11), mat=mat_armor, bevel=0.006),
                add_box("Helm_Cheek_Guard_R", loc=(-0.092, -0.088, 1.56), rot=(0, 0, 0.35), scale=(0.045, 0.095, 0.11), mat=mat_armor, bevel=0.006),
                add_cone("Helm_Horn_L", 8, 0.032, 0.006, 0.24, loc=(0.135, -0.01, 1.76), rot=(-0.20, 0.62, 0), mat=mat_trim),
                add_cone("Helm_Horn_R", 8, 0.032, 0.006, 0.24, loc=(-0.135, -0.01, 1.76), rot=(-0.20, -0.62, 0), mat=mat_trim),
            ])
        else:
            # Layered Ranger Hair + Crimson Headband + Trailing Tails
            head_parts.extend([
                add_sphere("Hair_Base_Cap", 2, 0.124, loc=(0.0, 0.016, 1.675), scale=(1.02, 1.10, 0.94), mat=mat_hair),
                add_cone("Hair_Bang_C", 6, 0.042, 0.008, 0.11, loc=(0.0, -0.102, 1.675), rot=(0.42, 0, 0), mat=mat_hair),
                add_cone("Hair_Bang_L", 6, 0.038, 0.008, 0.12, loc=(0.068, -0.082, 1.662), rot=(0.35, -0.32, 0), mat=mat_hair),
                add_cone("Hair_Bang_R", 6, 0.038, 0.008, 0.12, loc=(-0.068, -0.082, 1.662), rot=(0.35, 0.32, 0), mat=mat_hair),
                add_cone("Hair_Back_Spikes", 8, 0.095, 0.032, 0.18, loc=(0.0, 0.095, 1.61), rot=(-0.42, 0, 0), scale=(1.15, 0.65, 1.0), mat=mat_hair),
                add_torus("Ranger_Headband", 0.118, 0.018, loc=(0.0, 0.004, 1.672), scale=(1.02, 1.08, 1.0), mat=mat_cloak),
                add_box("Headband_Tail_L", loc=(0.038, 0.145, 1.58), rot=(-0.28, 0.14, 0), scale=(0.028, 0.012, 0.22), mat=mat_cloak),
                add_box("Headband_Tail_R", loc=(-0.032, 0.142, 1.56), rot=(-0.34, -0.12, 0), scale=(0.024, 0.012, 0.19), mat=mat_cloak),
            ])
    elif archetype == "ROGUE":
        if variant == "BLOODMOON":
            # Ornate Kitsune/Oni Half-Mask + Flowing Silver Hair
            head_parts.extend([
                add_sphere("Bloodmoon_Hair_Crown", 2, 0.126, loc=(0.0, 0.018, 1.678), scale=(1.02, 1.12, 0.96), mat=mat_hair),
                add_cone("Bloodmoon_Ponytail", 8, 0.056, 0.012, 0.32, loc=(0.0, 0.145, 1.56), rot=(-0.35, 0, 0), mat=mat_hair),
                add_box("Oni_HalfMask", loc=(0.0, -0.095, 1.555), scale=(0.165, 0.082, 0.092), mat=mat_armor, bevel=0.012),
                add_box("Oni_Mask_Trim", loc=(0.0, -0.135, 1.562), scale=(0.145, 0.016, 0.022), mat=mat_trim),
                add_cone("Kitsune_Ear_L", 6, 0.036, 0.005, 0.14, loc=(0.095, -0.03, 1.79), rot=(-0.12, 0.28, 0), mat=mat_trim),
                add_cone("Kitsune_Ear_R", 6, 0.036, 0.005, 0.14, loc=(-0.095, -0.03, 1.79), rot=(-0.12, -0.28, 0), mat=mat_trim),
                add_cone("Kitsune_Inner_L", 5, 0.020, 0.004, 0.10, loc=(0.095, -0.042, 1.78), rot=(-0.12, 0.28, 0), mat=mat_glow),
                add_cone("Kitsune_Inner_R", 5, 0.020, 0.004, 0.10, loc=(-0.095, -0.042, 1.78), rot=(-0.12, -0.28, 0), mat=mat_glow),
            ])
        else:
            # Contoured Assassin Hood + Lower Face Mask
            head_parts.extend([
                add_loft(
                    "Assassin_Hood",
                    [
                        (1.48, 0.0, 0.022, 0.136, 0.142, 0.72),
                        (1.60, 0.0, 0.016, 0.148, 0.158, 0.86),
                        (1.71, 0.0, 0.012, 0.140, 0.156, 0.98),
                        (1.79, 0.0, 0.045, 0.072, 0.108, 1.00),
                        (1.81, 0.0, 0.135, 0.018, 0.032, 1.00),
                    ],
                    segs=14,
                    mat=mat_cloak,
                ),
                add_box("Rogue_Face_Mask", loc=(0.0, -0.094, 1.552), scale=(0.156, 0.082, 0.088), mat=mat_leather, bevel=0.012),
                add_box("Rogue_Mask_Trim", loc=(0.0, -0.132, 1.588), scale=(0.128, 0.016, 0.014), mat=mat_trim),
            ])
    else:  # MAGE
        if variant == "ASHFALL":
            head_parts.extend([
                add_sphere("Ashfall_Hair", 2, 0.124, loc=(0.0, 0.016, 1.674), scale=(1.04, 1.10, 0.96), mat=mat_hair),
                add_cone("Ashfall_Hair_Back", 8, 0.088, 0.026, 0.24, loc=(0.0, 0.102, 1.58), rot=(-0.25, 0, 0), scale=(1.15, 0.58, 1.0), mat=mat_hair),
                add_torus("Sun_Crown_Band", 0.120, 0.018, loc=(0.0, 0.002, 1.718), mat=mat_trim),
                add_cone("Sun_Crown_Spire_C", 6, 0.026, 0.004, 0.17, loc=(0.0, -0.118, 1.80), mat=mat_glow),
                add_cone("Sun_Crown_Spire_L", 6, 0.022, 0.004, 0.13, loc=(0.086, -0.078, 1.78), rot=(0, 0.20, 0), mat=mat_trim),
                add_cone("Sun_Crown_Spire_R", 6, 0.022, 0.004, 0.13, loc=(-0.086, -0.078, 1.78), rot=(0, -0.20, 0), mat=mat_trim),
            ])
        else:
            # Detailed Hair + Classic Pointed Astral Wizard Hat
            head_parts.extend([
                add_sphere("Mage_Hair_Back", 2, 0.118, loc=(0.0, 0.024, 1.635), scale=(1.04, 1.08, 0.96), mat=mat_hair),
                add_cyl("Wizard_Hat_Brim", 18, 0.30, 0.022, loc=(0.0, 0.008, 1.725), rot=(-0.10, 0, 0), mat=mat_cloak),
                add_torus("Wizard_Hat_Brim_Trim", 0.298, 0.010, loc=(0.0, 0.008, 1.725), rot=(-0.10, 0, 0), mat=mat_trim),
                add_loft(
                    "Wizard_Hat_Cone",
                    [
                        (1.73, 0.0, 0.008, 0.138, 0.145),
                        (1.86, 0.0, 0.032, 0.095, 0.102),
                        (1.98, 0.0, 0.078, 0.048, 0.052),
                        (2.08, 0.0, 0.145, 0.010, 0.012),
                    ],
                    segs=14,
                    mat=mat_cloak,
                ),
                add_torus("Wizard_Hat_Band", 0.142, 0.016, loc=(0.0, 0.010, 1.748), rot=(-0.08, 0, 0), mat=mat_trim),
                add_box("Wizard_Hat_Clasp", loc=(0.0, -0.148, 1.756), scale=(0.042, 0.018, 0.042), mat=mat_glow, bevel=0.004),
            ])

    head_obj = merge_with_pivot(head_parts, "Head", (0.0, 0.0, NECK_Z))

    # =========================================================================
    # 4. ARMS (Arm_L/R = Shoulder + Upper Arm, Forearm_L/R = Elbow + Forearm + Hand/Fingers)
    # =========================================================================
    def build_arm_pair(side: str):
        sgn = 1.0 if side == "L" else -1.0
        sx = sgn * SHOULDER_X
        ex = sgn * ELBOW_X
        hx = sgn * HAND_X

        # Upper Arm (Shoulder -> Elbow)
        upper_parts = [
            add_loft(
                f"UpperArm_{side}",
                [
                    (ELBOW_Z, ex, 0.005, 0.048, 0.048),
                    (1.20, (sx + ex) * 0.5, 0.002, 0.058, 0.056),
                    (1.31, sx * 1.02, 0.0, 0.064, 0.062),
                    (SHOULDER_Z, sx, 0.0, 0.060, 0.058),
                ],
                segs=10,
                mat=mat_tunic,
            ),
            add_sphere(f"Elbow_Cap_{side}", 1, 0.050, loc=(ex, 0.008, ELBOW_Z), mat=mat_armor if archetype == "SWORDSMAN" else mat_leather),
        ]

        # Distinct Pauldrons per Archetype/Skin
        if archetype == "SWORDSMAN":
            upper_parts.extend([
                add_sphere(f"Pauldron_Main_{side}", 2, 0.095, loc=(sx * 1.06, 0.0, SHOULDER_Z + 0.018), scale=(1.12, 1.06, 0.88), mat=mat_armor),
                add_torus(f"Pauldron_Trim_{side}", 0.088, 0.014, loc=(sx * 1.08, 0.0, SHOULDER_Z - 0.025), rot=(0, -sgn * 0.35, 0), mat=mat_trim),
            ])
            if variant == "OBSIDIAN":
                upper_parts.append(
                    add_cone(f"Pauldron_Spike_{side}", 6, 0.026, 0.004, 0.14, loc=(sx * 1.38, 0.0, SHOULDER_Z + 0.075), rot=(0, sgn * 0.72, 0), mat=mat_trim)
                )
        elif archetype == "ROGUE":
            upper_parts.append(
                add_sphere(f"Rogue_Pad_{side}", 2, 0.074, loc=(sx * 1.04, 0.0, SHOULDER_Z + 0.010), scale=(1.08, 1.02, 0.76), mat=mat_leather)
            )
            upper_parts.append(
                add_box(f"Rogue_Pad_Strap_{side}", loc=(sx * 1.06, 0.0, SHOULDER_Z - 0.01), scale=(0.09, 0.095, 0.018), mat=mat_trim)
            )
        else:  # MAGE
            upper_parts.append(
                add_sphere(f"Mage_Sleeve_Cap_{side}", 2, 0.082, loc=(sx * 1.05, 0.0, SHOULDER_Z + 0.012), scale=(1.10, 1.04, 0.82), mat=mat_cloak)
            )
            upper_parts.append(
                add_torus(f"Mage_Sleeve_Ring_{side}", 0.072, 0.012, loc=(sx * 1.06, 0.0, SHOULDER_Z - 0.03), rot=(0, -sgn * 0.25, 0), mat=mat_trim)
            )

        arm_obj = merge_with_pivot(upper_parts, f"Arm_{side}", (sx, 0.0, SHOULDER_Z))

        # Forearm + Wrist + Sculpted Hand (Palm + Thumb + Curled Fingers)
        bracer_mat = mat_armor if archetype == "SWORDSMAN" else (mat_leather if archetype == "ROGUE" else mat_cloak)
        hand_mat = mat_armor if (archetype == "SWORDSMAN" and variant == "OBSIDIAN") else (mat_leather if archetype == "ROGUE" else mat_skin)
        forearm_parts = [
            add_loft(
                f"Forearm_Tube_{side}",
                [
                    (HAND_Z + 0.045, hx, HAND_Y * 0.65, 0.040, 0.038),
                    (0.95, (ex + hx) * 0.5, HAND_Y * 0.35, 0.052 if archetype != "MAGE" else 0.068, 0.050 if archetype != "MAGE" else 0.066),
                    (ELBOW_Z, ex, 0.005, 0.048, 0.048),
                ],
                segs=10,
                mat=bracer_mat,
            ),
            add_torus(f"Wrist_Cuff_{side}", 0.044, 0.010, loc=(hx, HAND_Y * 0.72, HAND_Z + 0.048), mat=mat_trim),
            # Sculpted Palm
            add_box(f"Hand_Palm_{side}", loc=(hx, HAND_Y, HAND_Z), scale=(0.048, 0.072, 0.078), mat=hand_mat, bevel=0.010),
            # Articulated Thumb
            add_box(f"Hand_Thumb_{side}", loc=(hx - sgn * 0.026, HAND_Y - 0.028, HAND_Z - 0.012), rot=(0.45, sgn * 0.35, 0), scale=(0.022, 0.042, 0.026), mat=hand_mat, bevel=0.005),
            # Curled Finger Cluster (Index / Middle / Ring / Pinky ridges)
            add_box(f"Hand_Fingers_Upper_{side}", loc=(hx, HAND_Y - 0.024, HAND_Z - 0.048), rot=(0.35, 0, 0), scale=(0.044, 0.038, 0.044), mat=hand_mat, bevel=0.007),
            add_box(f"Hand_Fingers_Tip_{side}", loc=(hx, HAND_Y - 0.012, HAND_Z - 0.072), rot=(0.95, 0, 0), scale=(0.040, 0.026, 0.032), mat=hand_mat, bevel=0.005),
        ]

        # Rogue carries a detailed off-hand curved dagger in Left Hand!
        if archetype == "ROGUE" and side == "L":
            forearm_parts.extend([
                add_cyl("Dagger_L_Grip", 8, 0.018, 0.14, loc=(hx, HAND_Y - 0.02, HAND_Z - 0.02), rot=(math.pi / 2, 0, 0), mat=mat_leather),
                add_box("Dagger_L_Guard", loc=(hx, HAND_Y - 0.09, HAND_Z - 0.02), scale=(0.095, 0.022, 0.032), mat=mat_trim, bevel=0.004),
                add_cone("Dagger_L_Blade", 4, 0.042, 0.004, 0.48, loc=(hx, HAND_Y - 0.34, HAND_Z - 0.02), rot=(math.pi / 2, 0, 0), scale=(0.35, 1.0, 1.0), mat=mat_glow if variant == "BLOODMOON" else mat_weapon),
            ])

        forearm_obj = merge_with_pivot(forearm_parts, f"Forearm_{side}", (ex, 0.005, ELBOW_Z))
        return arm_obj, forearm_obj

    arm_l_obj, forearm_l_obj = build_arm_pair("L")
    arm_r_obj, forearm_r_obj = build_arm_pair("R")

    # =========================================================================
    # 5. RIGHT-HAND WEAPON (Detailed Multi-Part Class Weapons)
    # =========================================================================
    wx, wy, wz = HAND_R_POS
    if archetype == "SWORDSMAN":
        blade_len = 1.18 if variant == "OBSIDIAN" else 1.02
        blade_w = 0.074 if variant == "OBSIDIAN" else 0.054
        weapon_parts = [
            add_cyl("Sword_Grip", 10, 0.022, 0.24, loc=(wx, wy + 0.07, wz), rot=(math.pi / 2, 0, 0), mat=mat_leather),
            add_sphere("Sword_Pommel", 1, 0.036, loc=(wx, wy + 0.20, wz), mat=mat_trim),
            add_box("Sword_Guard_Center", loc=(wx, wy - 0.055, wz), scale=(0.26, 0.042, 0.052), mat=mat_trim, bevel=0.006),
            add_cone("Sword_Guard_Wing_L", 6, 0.026, 0.006, 0.12, loc=(wx + 0.14, wy - 0.08, wz), rot=(0.4, 0, -1.2), mat=mat_trim),
            add_cone("Sword_Guard_Wing_R", 6, 0.026, 0.006, 0.12, loc=(wx - 0.14, wy - 0.08, wz), rot=(0.4, 0, 1.2), mat=mat_trim),
            add_cone("Sword_Blade", 4, blade_w, 0.005, blade_len, loc=(wx, wy - 0.07 - blade_len * 0.5, wz), rot=(math.pi / 2, 0, 0), scale=(1.0, 0.26, 1.0), mat=mat_weapon),
            add_box("Sword_Rune_Fuller", loc=(wx, wy - 0.07 - blade_len * 0.42, wz), scale=(0.022, blade_len * 0.72, 0.026), mat=mat_glow),
        ]
    elif archetype == "ROGUE":
        weapon_parts = [
            add_cyl("Dagger_R_Grip", 8, 0.018, 0.15, loc=(wx, wy + 0.04, wz), rot=(math.pi / 2, 0, 0), mat=mat_leather),
            add_sphere("Dagger_R_Pommel", 1, 0.026, loc=(wx, wy + 0.12, wz), mat=mat_trim),
            add_box("Dagger_R_Guard", loc=(wx, wy - 0.04, wz), scale=(0.12, 0.026, 0.034), mat=mat_trim, bevel=0.004),
            add_cone("Dagger_R_Blade", 4, 0.046, 0.004, 0.54, loc=(wx, wy - 0.31, wz), rot=(math.pi / 2, 0, 0), scale=(0.36, 1.0, 1.0), mat=mat_glow if variant == "BLOODMOON" else mat_weapon),
            add_box("Dagger_R_Edge_Glow", loc=(wx, wy - 0.26, wz), scale=(0.014, 0.34, 0.018), mat=mat_glow),
        ]
    else:  # MAGE
        weapon_parts = [
            add_cyl("Staff_Shaft", 10, 0.022, 1.66, loc=(wx, wy - 0.18, wz + 0.26), rot=(0.20, 0, 0), mat=mat_weapon),
            add_torus("Staff_Grip_Wrap", 0.028, 0.008, loc=(wx, wy - 0.02, wz + 0.04), rot=(0.20, 0, 0), mat=mat_leather),
            add_torus("Staff_Crown_Outer", 0.125, 0.018, loc=(wx, wy - 0.36, wz + 1.08), rot=(0, math.pi / 2, 0), mat=mat_trim),
            add_torus("Staff_Crown_Inner", 0.085, 0.012, loc=(wx, wy - 0.36, wz + 1.08), rot=(0.55, 0.35, 0), mat=mat_trim),
            add_sphere("Staff_Crystal", 1, 0.088, loc=(wx, wy - 0.36, wz + 1.08), scale=(0.82, 0.82, 1.25), mat=mat_glow),
        ]

    weapon_obj = merge_with_pivot(weapon_parts, "Weapon", HAND_R_POS)

    # =========================================================================
    # 6. INDEPENDENT FLOWING CLOAK (Upper-back collar pivot)
    # =========================================================================
    if archetype == "ROGUE":
        # Twin split assassin mantle tails
        cloak_parts = [
            add_draped_cape(
                "Rogue_Mantle_L",
                [
                    (1.38, 0.12, 0.09, 0.02, 0.005),
                    (1.12, 0.17, 0.11, 0.03, 0.012),
                    (0.76, 0.22, 0.10, 0.04, 0.018),
                    (0.42, 0.25, 0.05, 0.02, 0.012),
                ],
                cols=5,
                mat=mat_cloak,
            ),
        ]
        # Shift left mantle slightly +X and add mirrored right mantle
        for v in cloak_parts[0].data.vertices:
            v.co.x += 0.10
        cloak_parts[0].data.update()
        rm = add_draped_cape(
            "Rogue_Mantle_R",
            [
                (1.38, 0.12, 0.09, 0.02, 0.005),
                (1.12, 0.17, 0.11, 0.03, 0.012),
                (0.76, 0.22, 0.10, 0.04, 0.018),
                (0.42, 0.25, 0.05, 0.02, 0.012),
            ],
            cols=5,
            mat=mat_cloak,
        )
        for v in rm.data.vertices:
            v.co.x -= 0.10
        rm.data.update()
        cloak_parts.append(rm)
    else:
        cape_bottom = 0.26 if archetype == "MAGE" else 0.34
        cape_w = 0.36 if archetype == "MAGE" else 0.32
        cloak_parts = [
            add_draped_cape(
                "Hero_Cape_Main",
                [
                    (1.38, 0.125, 0.20, 0.02, 0.006),
                    (1.10, 0.180, 0.25, 0.04, 0.016),
                    (0.72, 0.225, cape_w * 0.92, 0.05, 0.024),
                    (cape_bottom, 0.265, cape_w, 0.06, 0.028),
                ],
                cols=8,
                mat=mat_cloak,
            ),
            add_box("Cape_Clasp_L", loc=(0.135, -0.06, 1.385), scale=(0.038, 0.022, 0.038), mat=mat_trim, bevel=0.004),
            add_box("Cape_Clasp_R", loc=(-0.135, -0.06, 1.385), scale=(0.038, 0.022, 0.038), mat=mat_trim, bevel=0.004),
        ]

    cloak_obj = merge_with_pivot(cloak_parts, "Cloak", CLOAK_POS)

    # =========================================================================
    # 7. LEGS (Leg_L/R = Thigh + Knee Pad, Shin_L/R = Calf + Greave + Ankle + Sculpted Boot)
    # =========================================================================
    def build_leg_pair(side: str):
        sgn = 1.0 if side == "L" else -1.0
        lx = sgn * HIP_X
        thigh_mat = mat_tunic_dark if archetype != "SWORDSMAN" else mat_tunic
        greave_mat = mat_armor if archetype == "SWORDSMAN" else mat_leather

        thigh_parts = [
            add_loft(
                f"Thigh_{side}",
                [
                    (KNEE_Z, lx, 0.004, 0.062, 0.064, 1.04),
                    (0.66, lx, -0.004, 0.076, 0.080, 1.12),  # quadriceps fullness
                    (0.82, lx, 0.000, 0.086, 0.088, 1.05),
                    (HIP_Z, lx, 0.002, 0.082, 0.084, 1.00),
                ],
                segs=10,
                mat=thigh_mat,
            ),
            add_sphere(f"Knee_Guard_{side}", 1, 0.056, loc=(lx, -0.044, KNEE_Z + 0.010), scale=(0.92, 0.65, 1.05), mat=mat_armor if archetype != "MAGE" else mat_trim),
        ]
        leg_obj = merge_with_pivot(thigh_parts, f"Leg_{side}", (lx, 0.0, HIP_Z))

        shin_parts = [
            # Sculpted calf muscle tapering to ankle
            add_loft(
                f"Shin_Calf_{side}",
                [
                    (0.11, lx, 0.008, 0.046, 0.050, 0.96),   # ankle
                    (0.24, lx, 0.012, 0.056, 0.062, 0.90),   # lower calf
                    (0.36, lx, 0.015, 0.066, 0.074, 0.88),   # gastrocnemius calf bulge (+Y back)
                    (KNEE_Z, lx, 0.004, 0.060, 0.062, 1.00),  # knee joint
                ],
                segs=10,
                mat=greave_mat,
            ),
            add_torus(f"Boot_Cuff_{side}", 0.066, 0.014, loc=(lx, 0.010, 0.35), mat=mat_trim),
            # Sculpted Boot (Heel + Instep + Contoured Toe Box + Distinct Sole)
            add_box(f"Boot_Heel_{side}", loc=(lx, 0.016, 0.058), scale=(0.098, 0.115, 0.098), mat=mat_leather, bevel=0.014),
            add_box(f"Boot_Toe_{side}", loc=(lx, -0.068, 0.044), rot=(0.10, 0, 0), scale=(0.094, 0.125, 0.068), mat=mat_leather, bevel=0.016),
            add_box(f"Boot_Sole_{side}", loc=(lx, -0.025, 0.013), scale=(0.106, 0.235, 0.026), mat=mat_tunic_dark, bevel=0.004),
            add_box(f"Boot_ToeCap_{side}", loc=(lx, -0.108, 0.040), scale=(0.078, 0.052, 0.048), mat=mat_armor if archetype == "SWORDSMAN" else mat_trim, bevel=0.008),
        ]
        shin_obj = merge_with_pivot(shin_parts, f"Shin_{side}", (lx, 0.004, KNEE_Z))
        return leg_obj, shin_obj

    leg_l_obj, shin_l_obj = build_leg_pair("L")
    leg_r_obj, shin_r_obj = build_leg_pair("R")

    # =========================================================================
    # 8. SOCKETS & DAMAGE ZONE MARKERS
    # =========================================================================
    vfx_pos = (0.0, 0.0, 1.18)
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=vfx_pos)
    vfx_origin = bpy.context.active_object
    vfx_origin.name = "VFX_Origin"

    skills_data = SKILL_SETS[archetype]
    dmg_zone_nodes = []
    for sk in skills_data:
        for dz in sk["damageZones"]:
            bx = float(dz.get("offsetX", 0.0))
            by = -float(dz.get("offsetZ", 0.0))
            bz = float(dz.get("offsetY", 0.5))
            bpy.ops.object.empty_add(type="CUBE", location=(bx, by, bz))
            marker = bpy.context.active_object
            marker.name = dz["nodeName"]
            r = float(dz.get("radius", 2.0))
            marker.scale = (float(dz.get("width", r)), float(dz.get("length", r)), 1.0)
            marker["luminaDamageZone"] = json.dumps({
                "skillSlot": sk["slot"],
                "skillSlug": sk["slug"],
                "shape": dz["shape"],
                "radius": dz.get("radius", 2.5),
                "innerRadius": dz.get("innerRadius", 0.0),
                "angleDeg": dz.get("angleDeg", 360),
                "width": dz.get("width", 2.0),
                "length": dz.get("length", 3.5),
                "offsetX": dz.get("offsetX", 0.0),
                "offsetY": dz.get("offsetY", 0.5),
                "offsetZ": dz.get("offsetZ", 0.0),
                "hitTimeSec": dz.get("hitTimeSec", 0.28),
                "damageMult": dz.get("damageMult", 1.5),
                "knockback": dz.get("knockback", 2.0),
                "projectileCount": dz.get("projectileCount", 1),
                "projectileSpeed": dz.get("projectileSpeed", 18.0),
                "staminaCost": sk["staminaCost"],
                "cooldownSec": sk["cooldownSec"],
                "vfxColorHex": sk["vfxColorHex"],
            })
            dmg_zone_nodes.append((marker, (bx, by, bz)))

    root["luminaCharacterSkills"] = json.dumps(skills_data, ensure_ascii=False)
    if export_template_gltf:
        root["luminaCharacterSkillsDoc"] = json.dumps(TEMPLATE_SKILLS_DOC, ensure_ascii=False)

    # =========================================================================
    # 9. ASSEMBLE 14-JOINT HIERARCHY
    # =========================================================================
    root_p = (0.0, 0.0, 0.0)
    body_p = (0.0, 0.0, HIP_Z)
    chest_p = (0.0, 0.0, CHEST_Z)
    head_p = (0.0, 0.0, NECK_Z)
    arm_l_p = (SHOULDER_X, 0.0, SHOULDER_Z)
    forearm_l_p = (ELBOW_X, 0.005, ELBOW_Z)
    arm_r_p = (-SHOULDER_X, 0.0, SHOULDER_Z)
    forearm_r_p = (-ELBOW_X, 0.005, ELBOW_Z)
    leg_l_p = (HIP_X, 0.0, HIP_Z)
    shin_l_p = (HIP_X, 0.004, KNEE_Z)
    leg_r_p = (-HIP_X, 0.0, HIP_Z)
    shin_r_p = (-HIP_X, 0.004, KNEE_Z)

    parent_keep_world(body_obj, root, body_p, root_p)
    parent_keep_world(chest_obj, body_obj, chest_p, body_p)
    parent_keep_world(head_obj, chest_obj, head_p, chest_p)
    parent_keep_world(arm_l_obj, chest_obj, arm_l_p, chest_p)
    parent_keep_world(forearm_l_obj, arm_l_obj, forearm_l_p, arm_l_p)
    parent_keep_world(arm_r_obj, chest_obj, arm_r_p, chest_p)
    parent_keep_world(forearm_r_obj, arm_r_obj, forearm_r_p, arm_r_p)
    parent_keep_world(weapon_obj, forearm_r_obj, HAND_R_POS, forearm_r_p)
    parent_keep_world(cloak_obj, chest_obj, CLOAK_POS, chest_p)
    parent_keep_world(vfx_origin, chest_obj, vfx_pos, chest_p)
    parent_keep_world(leg_l_obj, body_obj, leg_l_p, body_p)
    parent_keep_world(shin_l_obj, leg_l_obj, shin_l_p, leg_l_p)
    parent_keep_world(leg_r_obj, body_obj, leg_r_p, body_p)
    parent_keep_world(shin_r_obj, leg_r_obj, shin_r_p, leg_r_p)
    for marker, pos in dmg_zone_nodes:
        parent_keep_world(marker, root, pos, root_p)

    bpy.context.view_layer.update()

    # =========================================================================
    # 10. AUTHOR 10 FLUID 14-JOINT NLA ANIMATIONS
    # =========================================================================
    build_shared_animations(
        {
            "body": body_obj,
            "chest": chest_obj,
            "head": head_obj,
            "arm_l": arm_l_obj,
            "forearm_l": forearm_l_obj,
            "arm_r": arm_r_obj,
            "forearm_r": forearm_r_obj,
            "weapon": weapon_obj,
            "leg_l": leg_l_obj,
            "shin_l": shin_l_obj,
            "leg_r": leg_r_obj,
            "shin_r": shin_r_obj,
            "cloak": cloak_obj,
        },
        archetype,
    )

    # Count total triangles for performance budget check
    total_tris = sum(len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == "MESH" and o.data)

    # Export GLB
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
        export_texcoords=False,
        export_extras=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="",
        export_optimize_animation_size=True,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[Characters] Exported {spec['filename']} ({size_kb:.1f} KB, ~{total_tris} tris)")

    if sync_player_fallback:
        for fallback_name in ("player.glb", "player_warden.glb"):
            dst = os.path.join(PUBLIC_MODELS_DIR, fallback_name)
            shutil.copy2(out_path, dst)
            print(f"[Characters] Synced fallback {fallback_name} ({size_kb:.1f} KB)")

    if export_template_gltf:
        os.makedirs(TEMPLATE_DIR, exist_ok=True)
        tpl_path = os.path.join(TEMPLATE_DIR, "lumina_character_hero_template.gltf")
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
        # Inline external .bin buffer into self-contained base64 data URI for single-file .gltf download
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
        print(f"[Characters] Exported Blender Template lumina_character_hero_template.gltf ({tpl_kb:.1f} KB)")


def main():
    for idx, spec in enumerate(CHARACTER_SPECS):
        is_canonical = spec["filename"] == "char_swordsman_default.glb"
        build_character_model(
            spec,
            export_template_gltf=is_canonical,
            sync_player_fallback=is_canonical,
        )
    print(f"[Characters] Done! Generated {len(CHARACTER_SPECS)} realistic 14-joint character GLBs + template in {OUT_DIR}")


if __name__ == "__main__":
    main()
