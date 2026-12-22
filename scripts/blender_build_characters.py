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


_TEX_CACHE: dict = {}


def _hash2(ix: int, iy: int, seed: int) -> float:
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return n / 4294967295.0


def _tile_noise(u: float, v: float, freq: int, seed: int) -> float:
    x = u * freq
    y = v * freq
    ix = int(math.floor(x))
    iy = int(math.floor(y))
    tx = x - ix
    ty = y - iy
    ux = tx * tx * (3.0 - 2.0 * tx)
    uy = ty * ty * (3.0 - 2.0 * ty)
    x0, x1 = ix % freq, (ix + 1) % freq
    y0, y1 = iy % freq, (iy + 1) % freq
    a = _hash2(x0, y0, seed)
    b = _hash2(x1, y0, seed)
    c = _hash2(x0, y1, seed)
    d = _hash2(x1, y1, seed)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


def get_or_build_pbr_image(mat_name: str, hex_color: str, tex_kind: str, base_roughness: float):
    """Generates a compact 96x96 seamless procedural PBR albedo image packed into the GLB."""
    key = (hex_color.lower(), tex_kind)
    cached = _TEX_CACHE.get(key)
    if cached is not None and cached.name in bpy.data.images:
        return cached

    size = 96
    h = hex_color.lstrip("#")
    r0 = int(h[0:2], 16) / 255.0
    g0 = int(h[2:4], 16) / 255.0
    b0 = int(h[4:6], 16) / 255.0

    img = bpy.data.images.new(name=f"Tex_{tex_kind}_{h}", width=size, height=size, alpha=False)
    pixels = [0.0] * (size * size * 4)

    for y in range(size):
        v = y / size
        for x in range(size):
            u = x / size
            if tex_kind == "cloth":
                weave = (math.sin(u * math.pi * 32.0) * math.sin(v * math.pi * 32.0)) * 0.032
                fbm = (_tile_noise(u, v, 6, 11) * 0.65 + _tile_noise(u, v, 12, 23) * 0.35 - 0.5) * 0.085
                delta = weave + fbm
            elif tex_kind == "leather":
                grain = (_tile_noise(u, v, 10, 41) * 0.6 + _tile_noise(u, v, 20, 59) * 0.4 - 0.5) * 0.11
                crease = math.sin(v * math.pi * 10.0 + _tile_noise(u, v, 4, 67) * 3.0) * 0.025
                delta = grain + crease
            elif tex_kind == "metal":
                brush = (_tile_noise(u * 0.5, v * 2.0, 14, 83) - 0.5) * 0.10
                sheen = math.sin(v * math.pi * 6.0) * 0.045
                delta = brush + sheen
            elif tex_kind == "hair":
                strands = (math.sin(u * math.pi * 36.0 + _tile_noise(u, v, 4, 101) * 2.4) * 0.055)
                grad = (v - 0.5) * 0.08
                delta = strands + grad
            elif tex_kind == "fur":
                tuft = (_tile_noise(u, v, 12, 127) * 0.55 + _tile_noise(u, v, 24, 139) * 0.45 - 0.5) * 0.13
                delta = tuft
            else:  # skin — ultra-smooth soft tonal warmth
                soft = (_tile_noise(u, v, 4, 151) - 0.5) * 0.035 + (v - 0.5) * 0.028
                delta = soft

            rr = max(0.0, min(1.0, r0 * (1.0 + delta)))
            gg = max(0.0, min(1.0, g0 * (1.0 + delta)))
            bb = max(0.0, min(1.0, b0 * (1.0 + delta)))
            idx = (y * size + x) * 4
            pixels[idx] = rr
            pixels[idx + 1] = gg
            pixels[idx + 2] = bb
            pixels[idx + 3] = 1.0

    img.pixels.foreach_set(pixels)
    img.pack()
    _TEX_CACHE[key] = img
    return img


def assign_box_uvs(mesh, uv_scale: float = 2.4):
    """Generates clean tri-planar / box-projected UV coordinates for seamless procedural textures."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * uv_scale, co.y * uv_scale
            elif ax >= ay and ax >= az:
                u, v = co.y * uv_scale, co.z * uv_scale
            else:
                u, v = co.x * uv_scale, co.z * uv_scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def clear_scene():
    _TEX_CACHE.clear()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.actions, bpy.data.cameras, bpy.data.lights):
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
    tex_kind: str | None = None,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")

    # Infer subtle procedural PBR texture kind from material name when not explicitly set
    inferred_kind = tex_kind
    if inferred_kind is None and not (emission_hex and emission_strength > 0.0):
        low = name.lower()
        if "skin" in low:
            inferred_kind = "skin"
        elif "hair" in low:
            inferred_kind = "hair"
        elif "fur" in low:
            inferred_kind = "fur"
        elif "leather" in low:
            inferred_kind = "leather"
        elif "armor" in low or "trim" in low or "sword" in low or "weapon" in low or metallic >= 0.4:
            inferred_kind = "metal"
        elif "tunic" in low or "cloak" in low or "accent" in low:
            inferred_kind = "cloth"

    if inferred_kind:
        img = get_or_build_pbr_image(name, hex_color, inferred_kind, roughness)
        tex_node = nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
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


def smooth_obj(obj, smooth: bool = True):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = smooth


def apply_smooth_auto_normals(obj, split_angle_deg: float = 42.0):
    """Applies silky smooth shading across curved surfaces while preserving crisp specular ridges > 42°."""
    if obj.type != "MESH" or not obj.data:
        return
    smooth_obj(obj, True)
    assign_box_uvs(obj.data, uv_scale=2.2)
    # Apply EdgeSplit modifier on sharp creases only so organic faces/limbs/cloth stay completely smooth
    mod = obj.modifiers.new(name="AutoSmoothSplit", type="EDGE_SPLIT")
    mod.use_edge_angle = True
    mod.split_angle = math.radians(split_angle_deg)
    mod.use_edge_sharp = False
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
    except Exception:
        pass


def add_loft(name: str, rings: list, segs: int = 12, mat=None, cap_bottom: bool = True, cap_top: bool = True, smooth: bool = True):
    """
    Build a smooth, refined stylized hero lofted mesh from a list of rings:
      ring = (z, cx, cy, rx, ry) or (z, cx, cy, rx, ry, y_front_scale)
    """
    lp_segs = max(12, min(18, int(round(segs * 1.55))))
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
    smooth_obj(obj, True)
    return obj


def add_draped_cape(name: str, rows: list, cols: int = 8, thickness: float = 0.012, mat=None):
    """
    Build a smooth flowing cloth cape/mantle with soft curved drapes.
      rows = list of (z, y_center, half_width, arch_y, fold_amp)
    """
    lp_cols = max(8, min(12, int(cols) * 2))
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
    smooth_obj(obj, True)
    return obj


def add_box(name, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, bevel: float = 0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # Softly bevel edges so armor plates, cuffs, boots & hair locks look smooth & refined rather than blocky
    min_dim = min(abs(scale[0]), abs(scale[1]), abs(scale[2]))
    bev = bevel if bevel > 0.0 else min(0.011, min_dim * 0.16)
    if bev >= 0.002:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        try:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bev, segments=2, affect="EDGES", clamp_overlap=True)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(o.data)
        finally:
            bm.free()
    smooth_obj(o, True)
    return o


def add_cyl(name, verts, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    lp_verts = max(12, min(16, int(verts) * 2))
    bpy.ops.mesh.primitive_cylinder_add(vertices=lp_verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_obj(o, True)
    return o


def add_cone(name, verts, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    # Preserve 4-sided diamond sword/dagger blades; smooth out organic cones (hats, plumes, hair tips)
    lp_verts = 4 if int(verts) <= 4 else max(10, min(14, int(verts) * 2))
    bpy.ops.mesh.primitive_cone_add(vertices=lp_verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_obj(o, lp_verts > 4)
    return o


def add_sphere(name, subdiv, radius, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    # Smooth UV sphere so heads, cheeks, pauldrons & hair look silky instead of faceted triangles
    segs = 10 if radius <= 0.032 else 16
    rings = 8 if radius <= 0.032 else 12
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_obj(o, True)
    return o


def add_torus(name, major_r, minor_r, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, maj_seg=14, min_seg=8):
    lp_maj = max(12, min(16, int(maj_seg) * 2))
    lp_min = max(6, min(10, int(min_seg) * 2))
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
    smooth_obj(o, True)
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
    elif archetype == "RANGER":
        set_pose(p["body"], frame, dloc=(0, 0, -0.04), drot=(0.08, 0, -0.22), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["chest"], frame, drot=(0.05, 0, 0.20), dscl=(1, 1, 1), key_scale=True)
        set_pose(p["head"], frame, drot=(-0.06, 0, 0.04))
        set_pose(p["arm_l"], frame, drot=(-0.72, 0.24, 0.08))
        set_pose(p["forearm_l"], frame, drot=(-0.48, 0, 0.14))
        set_pose(p["arm_r"], frame, drot=(-0.45, -0.18, -0.06))
        set_pose(p["forearm_r"], frame, drot=(-0.82, 0, -0.12))
        set_pose(p["weapon"], frame, drot=(0.08, 0, 0))
        set_pose(p["leg_l"], frame, drot=(-0.18, 0.04, 0.05))
        set_pose(p["shin_l"], frame, drot=(0.24, 0, 0))
        set_pose(p["leg_r"], frame, drot=(0.14, -0.04, -0.05))
        set_pose(p["shin_r"], frame, drot=(0.18, 0, 0))
        set_pose(p["cloak"], frame, drot=(0.12, 0, 0))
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

    elif archetype == "RANGER":
        # Authentic archer form: Left arm aims bow steadily forward, Right arm draws bowstring back to cheek!
        # Skill_1: Piercing Shot (22f) — deep bow draw -> snappy power release
        def s1():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 7, dloc=(0, 0.08, -0.06), drot=(0.06, 0, 0.45), dscl=(0.94, 0.94, 1.06))
            set_pose(p["chest"], 7, drot=(0.04, 0, 0.35))
            set_pose(p["head"], 7, drot=(-0.04, 0, -0.72))
            set_pose(p["arm_l"], 7, drot=(-1.48, 0.14, -0.06))
            set_pose(p["forearm_l"], 7, drot=(-0.10, 0, 0))
            set_pose(p["arm_r"], 7, drot=(-0.92, -0.38, 0.18))
            set_pose(p["forearm_r"], 7, drot=(-1.58, 0, -0.25))
            set_pose(p["cloak"], 7, drot=(0.24, 0, 0.22))
            for f, hold in [(12, 1.0), (13, 1.04)]:
                set_pose(p["body"], f, dloc=(0, 0.16 * hold, -0.02), drot=(-0.10, 0, 0.25), dscl=(1.08, 1.08, 0.94))
                set_pose(p["chest"], f, drot=(-0.14, 0, 0.18))
                set_pose(p["arm_l"], f, drot=(-1.62, 0.18, -0.08))
                set_pose(p["arm_r"], f, drot=(0.24, -0.78, 0.12))
                set_pose(p["forearm_r"], f, drot=(-0.35, 0, 0))
                set_pose(p["cloak"], f, drot=(0.72, 0, -0.24))
            set_combat_ready(p, 22, archetype)

        # Skill_2: Arrow Rain (26f) — aim bow skyward with Left arm, draw & loose high volley with Right arm
        def s2():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 8, dloc=(0, 0.04, -0.08), drot=(-0.22, 0, 0.28))
            set_pose(p["chest"], 8, drot=(-0.28, 0, 0.20))
            set_pose(p["head"], 8, drot=(-0.38, 0, -0.36))
            set_pose(p["arm_l"], 8, drot=(-2.45, 0.12, -0.05))
            set_pose(p["forearm_l"], 8, drot=(-0.14, 0, 0))
            set_pose(p["arm_r"], 8, drot=(-1.85, -0.24, -0.10))
            set_pose(p["forearm_r"], 8, drot=(-1.45, 0, -0.20))
            set_pose(p["cloak"], 8, drot=(0.28, 0, 0))
            for f, hold in [(14, 1.0), (15, 1.03)]:
                set_pose(p["body"], f, dloc=(0, 0.06, 0.14), drot=(-0.28, 0, 0.15), dscl=(1.06, 1.06, 0.94))
                set_pose(p["arm_l"], f, drot=(-2.65, 0.15, -0.08))
                set_pose(p["arm_r"], f, drot=(-0.65, -0.88, 0.15))
                set_pose(p["cloak"], f, drot=(0.82, 0, 0))
            set_combat_ready(p, 26, archetype)

        # Skill_3: Evasive Leap (22f) — agile back-vault firing a parting shot forward
        def s3():
            set_combat_ready(p, 1, archetype)
            set_pose(p["body"], 5, dloc=(0, 0.0, -0.16), drot=(0.24, 0, 0), dscl=(1.12, 1.12, 0.86))
            set_pose(p["body"], 11, dloc=(0, 0.36, 0.42), drot=(-0.26, 0, 0), dscl=(0.92, 0.92, 1.10))
            set_pose(p["arm_l"], 11, drot=(-1.55, 0.18, -0.06))
            set_pose(p["arm_r"], 11, drot=(-0.45, -0.72, 0.12))
            set_pose(p["leg_l"], 11, drot=(-0.65, 0, 0.12))
            set_pose(p["leg_r"], 11, drot=(0.45, 0, -0.12))
            set_pose(p["cloak"], 11, drot=(1.15, 0, 0))
            set_pose(p["body"], 17, dloc=(0, 0.12, -0.10), drot=(0.14, 0, 0), dscl=(1.08, 1.08, 0.92))
            set_combat_ready(p, 22, archetype)

        # Skill_4: Starlight Barrage (28f) — 3 rapid sweeping consecutive bow releases
        def s4():
            set_combat_ready(p, 1, archetype)
            for idx, f in enumerate((7, 13, 19)):
                yaw = 0.35 - idx * 0.25
                set_pose(p["body"], f - 2, dloc=(0, 0.04, -0.05), drot=(0.06, 0, yaw + 0.15))
                set_pose(p["arm_l"], f - 2, drot=(-1.48, 0.10, 0))
                set_pose(p["arm_r"], f - 2, drot=(-0.82, -0.30, 0))
                set_pose(p["forearm_r"], f - 2, drot=(-1.48, 0, -0.22))
                set_pose(p["body"], f, dloc=(0, 0.12, 0.04), drot=(-0.08, 0, yaw), dscl=(1.06, 1.06, 0.94))
                set_pose(p["arm_l"], f, drot=(-1.62, 0.18, -0.06))
                set_pose(p["arm_r"], f, drot=(0.20, -0.76, 0.10))
                set_pose(p["forearm_r"], f, drot=(-0.32, 0, 0))
                set_pose(p["cloak"], f, drot=(0.68, 0, yaw * 0.6))
            set_combat_ready(p, 28, archetype)

        sharp_map = {"Skill_1": (12,), "Skill_2": (14,), "Skill_3": (11,), "Skill_4": (7, 13, 19)}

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
    "RANGER": [
        {
            "slot": 1,
            "slug": "piercing_arrow",
            "name": {"vi": "Mũi Tên Xuyên Phá", "en": "Piercing Arrow"},
            "description": {
                "vi": "Kéo căng dây cung bắn loạt mũi tên xuyên phá tầm xa với sát thương chí mạng cao.",
                "en": "Draw deep and loose piercing arrows at high velocity.",
            },
            "clip": "Skill_1",
            "staminaCost": 20,
            "cooldownSec": 3.8,
            "castTimeSec": 0.60,
            "dashDistance": 0,
            "vfxColorHex": "#4ade80",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill1",
                    "shape": "PROJECTILE",
                    "radius": 0.6,
                    "width": 1.0,
                    "length": 16.0,
                    "angleDeg": 18,
                    "projectileCount": 3,
                    "projectileSpeed": 24.0,
                    "offsetX": 0.0,
                    "offsetY": 0.95,
                    "offsetZ": 0.75,
                    "hitTimeSec": 0.26,
                    "damageMult": 1.35,
                    "knockback": 2.2,
                }
            ],
        },
        {
            "slot": 2,
            "slug": "arrow_rain",
            "name": {"vi": "Mưa Tên Thảo Nguyên", "en": "Arrow Rain"},
            "description": {
                "vi": "Bắn vồng lên trời tạo cơn mưa tên diện rộng gây sát thương và làm chậm kẻ địch.",
                "en": "Rain a volley of arrows onto target ground, damaging and slowing enemies.",
            },
            "clip": "Skill_2",
            "staminaCost": 28,
            "cooldownSec": 6.5,
            "castTimeSec": 0.75,
            "dashDistance": 0,
            "vfxColorHex": "#22c55e",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill2",
                    "shape": "CIRCLE",
                    "radius": 4.2,
                    "width": 4.2,
                    "length": 4.2,
                    "angleDeg": 360,
                    "offsetX": 0.0,
                    "offsetY": 0.35,
                    "offsetZ": 5.0,
                    "hitTimeSec": 0.42,
                    "damageMult": 1.75,
                    "knockback": 2.0,
                }
            ],
        },
        {
            "slot": 3,
            "slug": "evasive_leap",
            "name": {"vi": "Bước Nhảy Rút Lui", "en": "Evasive Leap"},
            "description": {
                "vi": "Nhảy lùi linh hoạt né đòn, tăng tốc độ di chuyển và bắn 3 mũi tên cản đường.",
                "en": "Vault backward gracefully, boosting speed while firing cover shots.",
            },
            "clip": "Skill_3",
            "staminaCost": 22,
            "cooldownSec": 5.5,
            "castTimeSec": 0.55,
            "dashDistance": -4.0,
            "vfxColorHex": "#38bdf8",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill3",
                    "shape": "CONE",
                    "radius": 4.5,
                    "width": 2.8,
                    "length": 4.5,
                    "angleDeg": 70,
                    "offsetX": 0.0,
                    "offsetY": 0.8,
                    "offsetZ": 0.8,
                    "hitTimeSec": 0.24,
                    "damageMult": 1.25,
                    "knockback": 3.4,
                }
            ],
        },
        {
            "slot": 4,
            "slug": "starlight_barrage",
            "name": {"vi": "Liên Xạ Ánh Sao", "en": "Starlight Barrage"},
            "description": {
                "vi": "Phóng loạt 7 mũi tên ánh sao hình quạt xuyên phá toàn bộ kẻ địch phía trước.",
                "en": "Unleash a sweeping 7-arrow celestial fan volley tearing through foes.",
            },
            "clip": "Skill_4",
            "staminaCost": 34,
            "cooldownSec": 9.0,
            "castTimeSec": 0.82,
            "dashDistance": 0,
            "vfxColorHex": "#c084fc",
            "damageZones": [
                {
                    "nodeName": "DMG_ZONE_Skill4",
                    "shape": "PROJECTILE",
                    "radius": 0.7,
                    "width": 1.2,
                    "length": 18.0,
                    "angleDeg": 48,
                    "projectileCount": 7,
                    "projectileSpeed": 25.0,
                    "offsetX": 0.0,
                    "offsetY": 0.95,
                    "offsetZ": 0.75,
                    "hitTimeSec": 0.34,
                    "damageMult": 1.55,
                    "knockback": 2.6,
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
        "base_name": "char_swordsman_default",
        "archetype": "SWORDSMAN",
        "variant": "DEFAULT",
        "palette": {
            "tunic": "#677873",       # Slate-sage segmented tunic (Ref #4)
            "tunic_dark": "#1c2226",  # Dark charcoal trousers & underlayer
            "cloak": "#414e52",       # Weathered slate-grey cloak
            "armor": "#b8c4ce",       # Brushed steel plates & buckle
            "trim": "#cbd5e1",        # Silver-steel trim
            "leather": "#8a4f2d",     # Warm chestnut leather duster & boots
            "fur": "#d8c4a6",         # Cream-beige fur collar & boot cuffs
            "accent": "#3e271a",      # Dark espresso straps & gloves
            "skin": "#e8b996",
            "skin_shade": "#c7916d",
            "hair": "#cbb084",        # Sandy-blonde swept hair (Ref #4)
            "iris": "#2563eb",
            "weapon": "#dce4ec",
            "glow": "#38bdf8",
            "glow_strength": 1.6,
        },
    },
    {
        "base_name": "char_swordsman_obsidian",
        "archetype": "SWORDSMAN",
        "variant": "OBSIDIAN",
        "palette": {
            "tunic": "#1c1c21",
            "tunic_dark": "#0b0b0e",
            "cloak": "#7c2d12",
            "armor": "#2b2b33",
            "trim": "#f97316",
            "leather": "#3b1d14",
            "fur": "#44403c",
            "accent": "#18181b",
            "skin": "#dfb092",
            "skin_shade": "#be8a6c",
            "hair": "#111827",
            "iris": "#f97316",
            "weapon": "#3f3f46",
            "glow": "#f97316",
            "glow_strength": 3.4,
        },
    },
    {
        "base_name": "char_rogue_default",
        "archetype": "ROGUE",
        "variant": "DEFAULT",
        "palette": {
            "tunic": "#6c3c20",       # Chestnut brown leather brigandine (Ref #1)
            "tunic_dark": "#1b1e23",  # Charcoal trousers & face mask
            "cloak": "#c8a477",       # Warm sand/tan draped hood & scarf (Ref #1)
            "armor": "#9aa6b2",       # 3-tier steel lamellar pauldrons (Ref #1)
            "trim": "#d6dde5",        # Steel belt buckle & rivets
            "leather": "#7a4424",     # Strapped leather boots & bracers
            "fur": "#dfd0b4",         # Cream-tan under-sleeves & ragged tassets
            "accent": "#a855f7",      # Subtle shadow-amethyst clasp
            "skin": "#e6b895",
            "skin_shade": "#c5926f",
            "hair": "#2c221e",
            "iris": "#a855f7",
            "weapon": "#94a3b8",
            "glow": "#a855f7",
            "glow_strength": 2.4,
        },
    },
    {
        "base_name": "char_rogue_bloodmoon",
        "archetype": "ROGUE",
        "variant": "BLOODMOON",
        "palette": {
            "tunic": "#2a0c16",
            "tunic_dark": "#12070c",
            "cloak": "#881337",
            "armor": "#27272a",
            "trim": "#fbbf24",
            "leather": "#3b111d",
            "fur": "#4c1d2e",
            "accent": "#fb7185",
            "skin": "#f0ccb6",
            "skin_shade": "#cfa086",
            "hair": "#e2e8f0",
            "iris": "#fb7185",
            "weapon": "#e11d48",
            "glow": "#fb7185",
            "glow_strength": 3.5,
        },
    },
    {
        "base_name": "char_mage_default",
        "archetype": "MAGE",
        "variant": "DEFAULT",
        "palette": {
            "tunic": "#455670",       # Slate-navy wizard robe (Ref #3)
            "tunic_dark": "#263245",  # Deep navy inner shadow folds
            "cloak": "#4e6280",       # Hooked wide-brim wizard hat & cloak
            "armor": "#e6ddc6",       # Ivory-cream wide flared bell sleeves (Ref #3)
            "trim": "#e6a83a",        # Rich golden hatband, trim & tabard (Ref #3)
            "leather": "#734424",     # Leather belt & boots
            "fur": "#d8ccb2",         # Cream sleeve stripe accent
            "accent": "#38bdf8",      # Arcane cyan gem
            "skin": "#f0c4a4",
            "skin_shade": "#cf9a78",
            "hair": "#eef2f6",        # Long faceted silver-white beard/hair (Ref #3)
            "iris": "#38bdf8",
            "weapon": "#6e3f21",
            "glow": "#38bdf8",
            "glow_strength": 3.6,
        },
    },
    {
        "base_name": "char_mage_ashfall",
        "archetype": "MAGE",
        "variant": "ASHFALL",
        "palette": {
            "tunic": "#3b105e",
            "tunic_dark": "#210738",
            "cloak": "#581c87",
            "armor": "#d8cfc2",
            "trim": "#f59e0b",
            "leather": "#292524",
            "fur": "#b45309",
            "accent": "#f97316",
            "skin": "#e8c2ab",
            "skin_shade": "#c5967e",
            "hair": "#fef08a",
            "iris": "#f59e0b",
            "weapon": "#292524",
            "glow": "#f59e0b",
            "glow_strength": 4.0,
        },
    },
    {
        "base_name": "char_ranger_default",
        "archetype": "RANGER",
        "variant": "DEFAULT",
        "palette": {
            "tunic": "#8b5435",       # Fitted chestnut leather corset/tunic (Ref #2)
            "tunic_dark": "#4e2e1c",  # Dark leather belts & quiver straps
            "cloak": "#4a735c",       # Forest-sage shoulder capelet & chevron cloak (Ref #2)
            "armor": "#e0d6c2",       # Ivory sleeves & striped legging wraps
            "trim": "#c9a66b",        # Warm bronze buckles & arrow fletchings
            "leather": "#744325",     # Tall boots & diagonal quiver
            "fur": "#d9ccb6",         # Cream boot cuffs & corset diamond lacing
            "accent": "#2f5241",      # Deep forest green cloak chevron shade
            "skin": "#f2c8a4",
            "skin_shade": "#d49e77",
            "hair": "#a3876e",        # Sandy-brown faceted elf hair (Ref #2)
            "iris": "#22c55e",
            "weapon": "#8a5228",
            "glow": "#4ade80",
            "glow_strength": 2.0,
        },
    },
    {
        "base_name": "char_ranger_starlight",
        "archetype": "RANGER",
        "variant": "STARLIGHT",
        "palette": {
            "tunic": "#312e81",
            "tunic_dark": "#17153b",
            "cloak": "#4338ca",
            "armor": "#e2e8f0",
            "trim": "#c084fc",
            "leather": "#2e2a6b",
            "fur": "#cbd5e1",
            "accent": "#38bdf8",
            "skin": "#f4d2bc",
            "skin_shade": "#d5a78d",
            "hair": "#e0e7ff",
            "iris": "#c084fc",
            "weapon": "#38bdf8",
            "glow": "#c084fc",
            "glow_strength": 3.5,
        },
    },
]


# =============================================================================
# HEROIC FACETED LOW-POLY 14-JOINT CHARACTER BUILDER (MALE & FEMALE)
# =============================================================================

def build_character_model(
    spec: dict,
    gender: str = "MALE",
    export_template_gltf: bool = False,
    sync_player_fallback: bool = False,
):
    clear_scene()
    bpy.context.scene.render.fps = FPS
    archetype = spec["archetype"]
    variant = spec["variant"]
    is_female = gender.upper() == "FEMALE"
    p = spec["palette"]
    filename = f"{spec['base_name']}{'_female' if is_female else ''}.glb"

    # Crisp Low-Poly Matte/Metallic PBR Materials (preserve Mat_Cloak_Crimson & Mat_Sword_Silver for runtime tinting)
    mat_tunic = make_mat("Mat_Tunic", p["tunic"], roughness=0.80)
    mat_tunic_dark = make_mat("Mat_Tunic_Dark", p["tunic_dark"], roughness=0.85)
    mat_cloak = make_mat("Mat_Cloak_Crimson", p["cloak"], roughness=0.78, double_sided=True)
    mat_armor = make_mat("Mat_Armor", p["armor"], roughness=0.36, metallic=0.68 if archetype in ("SWORDSMAN", "ROGUE") else 0.08)
    mat_trim = make_mat("Mat_Trim_Gold", p["trim"], roughness=0.32, metallic=0.78)
    mat_leather = make_mat("Mat_Leather", p["leather"], roughness=0.82)
    mat_fur = make_mat("Mat_Fur_Cream", p.get("fur", "#d8c4a6"), roughness=0.88)
    mat_accent = make_mat("Mat_Accent", p.get("accent", p["tunic_dark"]), roughness=0.75)
    mat_skin = make_mat("Mat_Skin", p["skin"], roughness=0.68)
    mat_skin_shade = make_mat("Mat_Skin_Shade", p["skin_shade"], roughness=0.72)
    mat_hair = make_mat("Mat_Hair", p["hair"], roughness=0.74)
    mat_sclera = make_mat("Mat_Eye_Sclera", "#f8fafc", roughness=0.25)
    mat_iris = make_mat(
        "Mat_Eye_Iris",
        p["iris"],
        roughness=0.22,
        emission_hex=p["iris"] if variant in ("OBSIDIAN", "ASHFALL", "BLOODMOON") else None,
        emission_strength=1.8 if variant in ("OBSIDIAN", "ASHFALL", "BLOODMOON") else 0.0,
    )
    mat_dark = make_mat("Mat_Dark_Eye", "#0f172a", roughness=0.30)
    mat_weapon = make_mat("Mat_Sword_Silver", p["weapon"], roughness=0.26, metallic=0.82 if archetype in ("SWORDSMAN", "ROGUE") else 0.15)
    mat_glow = make_mat(
        "Mat_Arcane_Glow",
        p["glow"],
        roughness=0.20,
        metallic=0.12,
        emission_hex=p["glow"],
        emission_strength=p["glow_strength"],
    )

    # Heroic Stylized Low-Poly Proportions (~1.80m Male / ~1.72m Female, Y=0 ground)
    # Gender-differentiated silhouette ratios (slimmer shoulders/waist & graceful hips for Female)
    h_scale = 0.96 if is_female else 1.00
    HIP_Z = 0.91 * h_scale
    CHEST_Z = 1.05 * h_scale
    NECK_Z = 1.47 * h_scale
    base_shoulder_x = 0.238 if archetype == "SWORDSMAN" else (0.215 if archetype == "ROGUE" else 0.222)
    SHOULDER_X = base_shoulder_x * (0.84 if is_female else 1.0)
    SHOULDER_Z = 1.38 * h_scale
    ELBOW_X = SHOULDER_X + (0.028 if is_female else 0.036)
    ELBOW_Z = 1.11 * h_scale
    HAND_X = SHOULDER_X + (0.044 if is_female else 0.056)
    HAND_Y = -0.045
    HAND_Z = 0.81 * h_scale
    HIP_X = 0.106 if is_female else 0.114
    KNEE_Z = 0.48 * h_scale
    CLOAK_POS = (0.0, 0.120, 1.39 * h_scale)
    HAND_R_POS = (-HAND_X, HAND_Y, HAND_Z)
    HAND_L_POS = (HAND_X, HAND_Y, HAND_Z)

    waist_rx = 0.122 if is_female else 0.148
    pelvis_rx = 0.168 if is_female else 0.172
    chest_w = (0.176 if is_female else 0.214) if archetype == "SWORDSMAN" else (
        (0.162 if is_female else 0.194) if archetype in ("ROGUE", "RANGER") else (0.170 if is_female else 0.200)
    )
    limb_s = 0.84 if is_female else 1.00

    # Root Empty
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=(0, 0, 0))
    root = bpy.context.active_object
    root.name = "PlayerRoot"

    # =========================================================================
    # 1. BODY (Pelvis / Multi-Belt / Pouches / Split Duster or Swallowtail or Robe)
    # =========================================================================
    body_parts = [
        add_loft(
            "Pelvis_Core",
            [
                (0.80 * h_scale, 0.0, 0.004, pelvis_rx * 0.90, 0.098, 0.96),
                (0.89 * h_scale, 0.0, 0.002, pelvis_rx, 0.114, 1.02),
                (0.97 * h_scale, 0.0, 0.000, waist_rx * 1.08, 0.106, 1.00),
                (1.05 * h_scale, 0.0, 0.000, waist_rx, 0.098, 1.00),
            ],
            segs=8,
            mat=mat_tunic_dark,
        ),
        add_loft(
            "Waist_Belt",
            [
                (0.95 * h_scale, 0.0, 0.0, waist_rx * 1.18, 0.118),
                (1.00 * h_scale, 0.0, 0.0, waist_rx * 1.22, 0.122),
                (1.04 * h_scale, 0.0, 0.0, waist_rx * 1.15, 0.116),
            ],
            segs=8,
            mat=mat_leather,
        ),
        add_box("Belt_Buckle_Frame", loc=(0.0, -0.126, 0.995 * h_scale), scale=(0.082, 0.026, 0.068), mat=mat_trim),
        add_box("Belt_Buckle_Inner", loc=(0.0, -0.136, 0.995 * h_scale), scale=(0.042, 0.014, 0.036), mat=mat_tunic_dark),
    ]

    if archetype == "SWORDSMAN":
        # Ref #4: Dual utility belt + hip pouches + long split brown leather coat-tails/duster
        body_parts.extend([
            add_loft(
                "Lower_Belt_Strap",
                [
                    (0.89 * h_scale, 0.0, 0.0, pelvis_rx * 1.06, 0.118),
                    (0.93 * h_scale, 0.0, 0.0, pelvis_rx * 1.08, 0.120),
                ],
                segs=8,
                mat=mat_accent,
            ),
            add_box("Hip_Pouch_L", loc=(pelvis_rx * 1.02, -0.04, 0.93 * h_scale), rot=(0, 0.12, 0.18), scale=(0.064, 0.088, 0.11), mat=mat_leather),
            add_box("Hip_Pouch_Flap_L", loc=(pelvis_rx * 1.05, -0.05, 0.965 * h_scale), scale=(0.068, 0.092, 0.036), mat=mat_accent),
            add_box("Hip_Pouch_R", loc=(-pelvis_rx * 1.02, -0.02, 0.92 * h_scale), rot=(0, -0.12, -0.15), scale=(0.056, 0.078, 0.096), mat=mat_leather),
            # Front split brown leather duster flaps (iconic Ref #4 silhouette)
            add_box("Duster_Front_L", loc=(0.095, -0.118, 0.67 * h_scale), rot=(-0.07, 0.0, -0.12), scale=(0.115, 0.026, 0.54 * h_scale), mat=mat_leather),
            add_box("Duster_Front_R", loc=(-0.095, -0.118, 0.67 * h_scale), rot=(-0.07, 0.0, 0.12), scale=(0.115, 0.026, 0.54 * h_scale), mat=mat_leather),
            # Side & back long slate-grey coat skirt
            add_loft(
                "Coat_Back_Skirt",
                [
                    (0.42 * h_scale, 0.0, 0.055, pelvis_rx * 1.32, 0.145, 0.35),
                    (0.68 * h_scale, 0.0, 0.030, pelvis_rx * 1.18, 0.132, 0.55),
                    (0.94 * h_scale, 0.0, 0.006, pelvis_rx * 1.04, 0.118, 0.85),
                ],
                segs=8,
                mat=mat_tunic,
                cap_bottom=False,
            ),
        ])
    elif archetype == "ROGUE":
        # Ref #1: Split ragged cloth tassets (cream/tan panels) + leather pouches + hip dagger scabbard
        body_parts.extend([
            add_box("Rogue_Pouch_L", loc=(pelvis_rx * 1.06, -0.05, 0.94 * h_scale), rot=(0.08, 0.16, 0.25), scale=(0.072, 0.092, 0.105), mat=mat_leather),
            add_box("Rogue_Pouch_Back", loc=(-0.08, 0.135, 0.88 * h_scale), rot=(0.14, 0, 0), scale=(0.135, 0.062, 0.115), mat=mat_leather),
            add_box("Rogue_Hip_Scabbard", loc=(pelvis_rx * 1.05, 0.02, 0.78 * h_scale), rot=(0.48, 0.18, 0), scale=(0.036, 0.048, 0.36), mat=mat_tunic_dark),
            add_box("Rogue_Scabbard_Hilt", loc=(pelvis_rx * 1.08, -0.08, 0.93 * h_scale), rot=(0.48, 0.18, 0), scale=(0.028, 0.072, 0.09), mat=mat_trim),
        ])
        # Ragged multi-panel cloth tassets (front, sides, back)
        for idx_p, (px, py, pz, rx, ry, rz, pw, ph, pmat) in enumerate([
            (0.068, -0.122, 0.76 * h_scale, -0.09, 0.0, -0.08, 0.078, 0.34 * h_scale, mat_fur),
            (-0.068, -0.122, 0.75 * h_scale, -0.09, 0.0, 0.08, 0.078, 0.36 * h_scale, mat_fur),
            (0.0, -0.128, 0.79 * h_scale, -0.10, 0.0, 0.0, 0.062, 0.28 * h_scale, mat_cloak),
            (pelvis_rx * 0.98, 0.02, 0.76 * h_scale, 0.05, -0.16, 0.0, 0.042, 0.34 * h_scale, mat_cloak),
            (-pelvis_rx * 0.98, 0.02, 0.76 * h_scale, 0.05, 0.16, 0.0, 0.042, 0.34 * h_scale, mat_cloak),
            (0.0, 0.118, 0.77 * h_scale, 0.14, 0.0, 0.0, 0.24, 0.32 * h_scale, mat_leather),
        ]):
            body_parts.append(add_box(f"Rogue_Tasset_{idx_p}", loc=(px, py, pz), rot=(rx, ry, rz), scale=(pw, 0.024, ph), mat=pmat))
    elif archetype == "RANGER":
        # Ref #2: Dual leather waist belts + hip pouch + split brown swallowtail panels + green chevron back tail
        body_parts.extend([
            add_loft(
                "Ranger_Second_Belt",
                [
                    (0.90 * h_scale, 0.0, 0.0, pelvis_rx * 1.05, 0.116),
                    (0.94 * h_scale, 0.0, 0.0, pelvis_rx * 1.06, 0.118),
                ],
                segs=8,
                mat=mat_tunic_dark,
            ),
            add_box("Ranger_Hip_Pouch", loc=(pelvis_rx * 1.05, -0.02, 0.89 * h_scale), rot=(0.06, 0.18, 0.12), scale=(0.062, 0.082, 0.095), mat=mat_leather),
            # Front/side flared leather tunic panels
            add_box("Ranger_Skirt_FL", loc=(0.105, -0.108, 0.73 * h_scale), rot=(-0.10, -0.12, -0.22), scale=(0.125, 0.024, 0.38 * h_scale), mat=mat_tunic),
            add_box("Ranger_Skirt_FR", loc=(-0.105, -0.108, 0.73 * h_scale), rot=(-0.10, 0.12, 0.22), scale=(0.125, 0.024, 0.38 * h_scale), mat=mat_tunic),
            # Pointed green swallowtail coat behind hips (Ref #2 back view!)
            add_cone("Ranger_Back_Tail_Main", 4, 0.24, 0.025, 0.62 * h_scale, loc=(0.0, 0.115, 0.64 * h_scale), rot=(math.pi + 0.16, 0, math.pi / 4), scale=(1.15, 0.28, 1.0), mat=mat_cloak),
            add_cone("Ranger_Back_Tail_Shade", 4, 0.16, 0.020, 0.48 * h_scale, loc=(0.0, 0.128, 0.68 * h_scale), rot=(math.pi + 0.16, 0, math.pi / 4), scale=(1.05, 0.24, 1.0), mat=mat_accent),
        ])
    else:  # MAGE
        # Ref #3: Full-length faceted navy robe skirt + ivory side panels + ornate gold diamond central tabard
        body_parts.extend([
            add_loft(
                "Mage_Robe_Lower",
                [
                    (0.18 * h_scale, 0.0, 0.012, 0.31, 0.23, 0.94),
                    (0.48 * h_scale, 0.0, 0.008, 0.25, 0.18, 0.96),
                    (0.76 * h_scale, 0.0, 0.004, 0.20, 0.14, 1.00),
                    (0.96 * h_scale, 0.0, 0.000, waist_rx * 1.18, 0.120, 1.00),
                ],
                segs=8,
                mat=mat_tunic,
                cap_bottom=False,
            ),
            # Ivory side trim strips down the front of the robe
            add_box("Mage_Robe_Panel_L", loc=(0.115, -0.145, 0.56 * h_scale), rot=(-0.14, 0, -0.06), scale=(0.075, 0.024, 0.72 * h_scale), mat=mat_armor),
            add_box("Mage_Robe_Panel_R", loc=(-0.115, -0.145, 0.56 * h_scale), rot=(-0.14, 0, 0.06), scale=(0.075, 0.024, 0.72 * h_scale), mat=mat_armor),
            # Ornate golden central tabard with diamond lattice emblem (Ref #3)
            add_box("Mage_Gold_Tabard", loc=(0.0, -0.156, 0.56 * h_scale), rot=(-0.14, 0, 0), scale=(0.115, 0.026, 0.74 * h_scale), mat=mat_trim),
            add_box("Mage_Tabard_Diamond1", loc=(0.0, -0.172, 0.42 * h_scale), rot=(-0.14, math.pi / 4, 0), scale=(0.055, 0.016, 0.055), mat=mat_tunic_dark),
            add_box("Mage_Tabard_Diamond2", loc=(0.0, -0.168, 0.52 * h_scale), rot=(-0.14, math.pi / 4, 0), scale=(0.048, 0.016, 0.048), mat=mat_glow),
            add_loft(
                "Mage_Robe_Hem_Gold",
                [
                    (0.16 * h_scale, 0.0, 0.012, 0.322, 0.238, 0.94),
                    (0.22 * h_scale, 0.0, 0.011, 0.308, 0.228, 0.94),
                ],
                segs=8,
                mat=mat_trim,
                cap_bottom=False,
                cap_top=False,
            ),
        ])

    body_obj = merge_with_pivot(body_parts, "Body", (0.0, 0.0, HIP_Z))

    # =========================================================================
    # 2. CHEST (Heroic Faceted Torso / Fur Collar / Brigandine / Corset / Robe Mantle)
    # =========================================================================
    chest_front_scale = 1.24 if is_female else 1.12
    chest_parts = [
        add_loft(
            "Torso_Upper",
            [
                (1.03 * h_scale, 0.0, 0.000, waist_rx, 0.098, 1.00),
                (1.16 * h_scale, 0.0, -0.004, chest_w * 0.88, 0.118, chest_front_scale * 0.95),
                (1.29 * h_scale, 0.0, -0.008, chest_w, 0.128, chest_front_scale),
                (1.40 * h_scale, 0.0, -0.002, chest_w * 0.90, 0.106, 1.02),
                (1.46 * h_scale, 0.0, 0.004, 0.088, 0.076, 0.98),
            ],
            segs=8,
            mat=mat_tunic,
        ),
    ]

    if archetype == "SWORDSMAN":
        # Ref #4: Thick sculpted faceted fur mantle/collar + diagonal leather chest strap + metallic clasps
        chest_parts.extend([
            add_box("Swordsman_Cross_Strap", loc=(0.0, -0.128, 1.22 * h_scale), rot=(0.05, 0.68, 0), scale=(0.40, 0.028, 0.048), mat=mat_leather),
            add_box("Swordsman_Strap_Buckle", loc=(-0.04, -0.142, 1.24 * h_scale), rot=(0.05, 0.68, 0), scale=(0.058, 0.022, 0.058), mat=mat_trim),
            add_box("Swordsman_VNeck", loc=(0.0, -0.118, 1.35 * h_scale), rot=(0.12, 0, 0), scale=(0.11, 0.028, 0.12), mat=mat_tunic_dark),
            # Thick angular low-poly fur collar around shoulders (Ref #4 center model!)
            add_loft(
                "Fur_Collar_Main",
                [
                    (1.26 * h_scale, 0.0, 0.008, chest_w * 1.18, 0.158, 0.85),
                    (1.36 * h_scale, 0.0, 0.012, chest_w * 1.32, 0.175, 0.92),
                    (1.46 * h_scale, 0.0, 0.018, chest_w * 1.08, 0.145, 0.78),
                ],
                segs=8,
                mat=mat_fur if variant == "DEFAULT" else mat_armor,
            ),
            add_box("Fur_Lapel_L", loc=(0.12, -0.112, 1.32 * h_scale), rot=(0.16, 0.25, -0.35), scale=(0.11, 0.075, 0.18), mat=mat_fur if variant == "DEFAULT" else mat_armor),
            add_box("Fur_Lapel_R", loc=(-0.12, -0.112, 1.32 * h_scale), rot=(0.16, -0.25, 0.35), scale=(0.11, 0.075, 0.18), mat=mat_fur if variant == "DEFAULT" else mat_armor),
        ])
        if variant == "OBSIDIAN":
            for side_s in (-1, 1):
                chest_parts.extend([
                    add_cone(f"Obsidian_Fin_{side_s}", 5, 0.052, 0.006, 0.34, loc=(side_s * 0.14, 0.15, 1.46 * h_scale), rot=(0.38, side_s * 0.38, 0), mat=mat_armor),
                    add_cone(f"Obsidian_Core_{side_s}", 5, 0.024, 0.004, 0.22, loc=(side_s * 0.14, 0.16, 1.45 * h_scale), rot=(0.38, side_s * 0.38, 0), mat=mat_glow),
                ])
    elif archetype == "ROGUE":
        # Ref #1: Thick angular draped cowl scarf + diagonal chest belt with metallic buckle
        chest_parts.extend([
            add_loft(
                "Rogue_Scarf_Drape",
                [
                    (1.26 * h_scale, 0.0, -0.015, chest_w * 0.92, 0.135, 1.18),
                    (1.36 * h_scale, 0.0, 0.000, chest_w * 1.12, 0.148, 1.08),
                    (1.44 * h_scale, 0.0, 0.008, 0.142, 0.132, 1.02),
                ],
                segs=8,
                mat=mat_cloak,
            ),
            add_box("Rogue_Cross_Belt", loc=(0.0, -0.128, 1.19 * h_scale), rot=(0.04, -0.58, 0), scale=(0.38, 0.028, 0.046), mat=mat_leather),
            add_box("Rogue_Belt_Clasp", loc=(0.05, -0.140, 1.24 * h_scale), rot=(0.04, -0.58, 0), scale=(0.052, 0.022, 0.052), mat=mat_trim),
        ])
        if variant == "BLOODMOON":
            chest_parts.append(add_box("Bloodmoon_Talisman", loc=(0.0, -0.142, 1.18 * h_scale), scale=(0.052, 0.018, 0.13), mat=mat_glow))
    elif archetype == "RANGER":
        # Ref #2: Layered forest-green shoulder capelet + diamond laced chest + diagonal quiver full of arrows!
        chest_parts.extend([
            add_loft(
                "Ranger_Capelet",
                [
                    (1.30 * h_scale, 0.0, 0.004, chest_w * 1.16, 0.142, 0.92),
                    (1.39 * h_scale, 0.0, 0.006, chest_w * 1.20, 0.140, 0.96),
                    (1.45 * h_scale, 0.0, 0.008, 0.132, 0.118, 0.98),
                ],
                segs=8,
                mat=mat_cloak,
            ),
            # Cream diamond lacing down chest corset (Ref #2 front!)
            add_box("Ranger_Corset_Diamond1", loc=(0.0, -0.135, 1.29 * h_scale), rot=(0.08, math.pi / 4, 0), scale=(0.042, 0.016, 0.042), mat=mat_fur),
            add_box("Ranger_Corset_Diamond2", loc=(0.0, -0.132, 1.22 * h_scale), rot=(0.08, math.pi / 4, 0), scale=(0.036, 0.016, 0.036), mat=mat_fur),
            add_box("Ranger_Brooch", loc=(0.0, -0.138, 1.36 * h_scale), scale=(0.055, 0.022, 0.048), mat=mat_trim),
            # Iconic diagonal leather quiver across back (Ref #2 back & side views!)
            add_cyl("Back_Quiver_Tube", 6, 0.068, 0.56, loc=(-0.05, 0.165, 1.24 * h_scale), rot=(0.15, 0.56, 0), mat=mat_leather),
            add_box("Back_Quiver_Band", loc=(-0.05, 0.168, 1.24 * h_scale), rot=(0.15, 0.56, 0), scale=(0.15, 0.15, 0.045), mat=mat_tunic_dark),
            add_torus("Quiver_Rim", 0.072, 0.014, loc=(-0.18, 0.135, 1.46 * h_scale), rot=(0.15, 0.56, 0), mat=mat_trim),
        ])
        for a_i, (ax, ay) in enumerate(((-0.22, 0.14), (-0.18, 0.16), (-0.15, 0.12), (-0.20, 0.11))):
            chest_parts.append(add_cyl(f"Quiver_Arrow_{a_i}", 5, 0.011, 0.22, loc=(ax, ay, 1.54 * h_scale), rot=(0.15, 0.56, 0), mat=mat_glow if variant == "STARLIGHT" else mat_fur))
    else:  # MAGE
        # Ref #3: Gold-trimmed layered shoulder mantle + high collar + front lapel
        chest_parts.extend([
            add_loft(
                "Mage_Mantle_Shoulders",
                [
                    (1.25 * h_scale, 0.0, 0.0, chest_w * 1.18, 0.146, 1.04),
                    (1.36 * h_scale, 0.0, 0.0, chest_w * 1.24, 0.144, 1.04),
                    (1.43 * h_scale, 0.0, 0.006, 0.152, 0.116, 0.98),
                ],
                segs=8,
                mat=mat_cloak,
            ),
            add_loft(
                "Mage_Mantle_Gold_Trim",
                [
                    (1.23 * h_scale, 0.0, 0.0, chest_w * 1.21, 0.150, 1.04),
                    (1.27 * h_scale, 0.0, 0.0, chest_w * 1.19, 0.148, 1.04),
                ],
                segs=8,
                mat=mat_trim,
            ),
            add_box("Mage_Chest_Tabard_Top", loc=(0.0, -0.134, 1.18 * h_scale), scale=(0.095, 0.024, 0.28 * h_scale), mat=mat_trim),
            add_box("Mage_Chest_Medallion", loc=(0.0, -0.142, 1.32 * h_scale), scale=(0.072, 0.024, 0.072), mat=mat_trim),
            add_sphere("Mage_Chest_Gem", 1, 0.024, loc=(0.0, -0.154, 1.32 * h_scale), mat=mat_glow),
        ])
        if variant == "ASHFALL":
            chest_parts.extend([
                add_torus("Archmage_Halo", 0.30, 0.020, loc=(0.0, 0.20, 1.62 * h_scale), rot=(math.pi / 2, 0, 0), mat=mat_glow, maj_seg=8, min_seg=4),
                add_torus("Archmage_Halo_Inner", 0.22, 0.012, loc=(0.0, 0.20, 1.62 * h_scale), rot=(math.pi / 2, 0, 0), mat=mat_trim, maj_seg=8, min_seg=4),
            ])

    chest_obj = merge_with_pivot(chest_parts, "Chest", (0.0, 0.0, CHEST_Z))

    # =========================================================================
    # 3. HEAD (Chiseled Angular Low-Poly Face + Gender Hair/Beard + Iconic Headgear)
    # =========================================================================
    jaw_w = 0.072 if is_female else 0.084
    cheek_w = 0.094 if is_female else 0.104
    head_parts = [
        add_loft(
            "Neck_Column",
            [
                (1.42 * h_scale, 0.0, 0.005, 0.056 if is_female else 0.066, 0.056 if is_female else 0.062),
                (1.49 * h_scale, 0.0, 0.002, 0.048 if is_female else 0.056, 0.048 if is_female else 0.056),
                (1.54 * h_scale, 0.0, 0.000, 0.050 if is_female else 0.058, 0.052 if is_female else 0.060),
            ],
            segs=6,
            mat=mat_skin_shade,
        ),
        add_loft(
            "Head_Sculpt",
            [
                (1.515 * h_scale, 0.0, -0.022, 0.036 if is_female else 0.044, 0.048, 1.18),  # angular chin
                (1.555 * h_scale, 0.0, -0.010, jaw_w, 0.092, 1.12),                          # jaw
                (1.605 * h_scale, 0.0, -0.004, cheek_w, 0.112, 1.06),                        # cheekbones
                (1.655 * h_scale, 0.0,  0.000, cheek_w * 1.04, 0.118, 1.04),                 # brow
                (1.715 * h_scale, 0.0,  0.008, cheek_w * 1.00, 0.116, 0.98),                 # upper cranium
                (1.765 * h_scale, 0.0,  0.012, 0.068, 0.080, 0.96),                          # crown
            ],
            segs=8,
            mat=mat_skin,
        ),
        add_cone("Nose_Bridge", 4, 0.016, 0.007, 0.046, loc=(0.0, -0.114, 1.605 * h_scale), rot=(0.24, 0, 0), scale=(0.75, 1.0, 1.0), mat=mat_skin_shade),
        add_box("Mouth_Line", loc=(0.0, -0.098, 1.556 * h_scale), scale=(0.040 if is_female else 0.046, 0.012, 0.009), mat=mat_skin_shade),
    ]

    # Pointed Elf Ears for Ranger (Ref #2), sculpted human ears for others
    if archetype == "RANGER":
        head_parts.extend([
            add_cone("Elf_Ear_L", 4, 0.022, 0.004, 0.11, loc=(cheek_w + 0.038, 0.002, 1.622 * h_scale), rot=(-0.18, 1.25, 0.15), mat=mat_skin),
            add_cone("Elf_Ear_R", 4, 0.022, 0.004, 0.11, loc=(-(cheek_w + 0.038), 0.002, 1.622 * h_scale), rot=(-0.18, -1.25, -0.15), mat=mat_skin),
        ])
    else:
        head_parts.extend([
            add_box("Ear_L", loc=(cheek_w + 0.004, 0.006, 1.615 * h_scale), scale=(0.022, 0.036, 0.056), mat=mat_skin_shade),
            add_box("Ear_R", loc=(-(cheek_w + 0.004), 0.006, 1.615 * h_scale), scale=(0.022, 0.036, 0.056), mat=mat_skin_shade),
        ])

    # Crisp stylized dark eyes & brows (unless full Obsidian visor or shadowed Mage brim)
    if not (archetype == "SWORDSMAN" and variant == "OBSIDIAN"):
        for side_s, tag in ((1, "L"), (-1, "R")):
            ex = side_s * (0.038 if is_female else 0.042)
            head_parts.extend([
                add_box(f"Eye_Socket_{tag}", loc=(ex, -0.104, 1.630 * h_scale), scale=(0.036, 0.018, 0.020), mat=mat_dark),
                add_box(f"Eye_Iris_{tag}", loc=(ex, -0.112, 1.630 * h_scale), scale=(0.018, 0.010, 0.016), mat=mat_iris),
                add_box(f"Eyebrow_{tag}", loc=(ex, -0.112, 1.652 * h_scale), rot=(0, -side_s * 0.16, 0), scale=(0.044, 0.016, 0.011), mat=mat_hair),
            ])

    # Archetype + Gender Specific Hair, Beard & Headgear
    if archetype == "SWORDSMAN":
        if variant == "OBSIDIAN":
            head_parts.extend([
                add_loft(
                    "Obsidian_Greathelm",
                    [
                        (1.51 * h_scale, 0.0, -0.010, 0.108, 0.122, 1.10),
                        (1.59 * h_scale, 0.0, -0.006, 0.124, 0.136, 1.12),
                        (1.68 * h_scale, 0.0,  0.002, 0.128, 0.142, 1.08),
                        (1.77 * h_scale, 0.0,  0.010, 0.100, 0.116, 1.00),
                        (1.81 * h_scale, 0.0,  0.014, 0.042, 0.052, 1.00),
                    ],
                    segs=8,
                    mat=mat_armor,
                ),
                add_box("Helm_Crest_Ridge", loc=(0.0, 0.01, 1.79 * h_scale), scale=(0.030, 0.22, 0.064), mat=mat_trim),
                add_box("Helm_Visor_Slit", loc=(0.0, -0.134, 1.630 * h_scale), scale=(0.142, 0.030, 0.024), mat=mat_glow),
                add_cone("Helm_Horn_L", 5, 0.030, 0.005, 0.24, loc=(0.13, -0.01, 1.77 * h_scale), rot=(-0.20, 0.62, 0), mat=mat_trim),
                add_cone("Helm_Horn_R", 5, 0.030, 0.005, 0.24, loc=(-0.13, -0.01, 1.77 * h_scale), rot=(-0.20, -0.62, 0), mat=mat_trim),
            ])
            if is_female:
                head_parts.append(add_cone("Obsidian_Helm_Plume", 5, 0.056, 0.012, 0.36, loc=(0.0, 0.15, 1.62 * h_scale), rot=(-0.38, 0, 0), mat=mat_glow))
        else:
            # Ref #4: Swept-back angular blonde/sandy hair (Male) OR high battle-ponytail + side locks (Female)
            head_parts.extend([
                add_loft(
                    "Swordsman_Hair_Crown",
                    [
                        (1.62 * h_scale, 0.0, 0.016, cheek_w * 1.12, 0.128, 0.85),
                        (1.70 * h_scale, 0.0, 0.016, cheek_w * 1.18, 0.136, 0.96),
                        (1.77 * h_scale, 0.0, 0.020, cheek_w * 0.96, 0.118, 0.98),
                        (1.81 * h_scale, 0.0, 0.026, 0.048, 0.068, 1.00),
                    ],
                    segs=8,
                    mat=mat_hair,
                ),
                add_cone("Hair_Swept_L", 4, 0.044, 0.008, 0.14, loc=(0.078, -0.045, 1.69 * h_scale), rot=(-0.45, -0.35, 0.25), mat=mat_hair),
                add_cone("Hair_Swept_R", 4, 0.044, 0.008, 0.14, loc=(-0.078, -0.045, 1.69 * h_scale), rot=(-0.45, 0.35, -0.25), mat=mat_hair),
                add_cone("Hair_Back_Layer", 5, 0.095, 0.032, 0.20, loc=(0.0, 0.095, 1.60 * h_scale), rot=(-0.32, 0, 0), scale=(1.12, 0.62, 1.0), mat=mat_hair),
            ])
            if is_female:
                head_parts.extend([
                    add_cone("Female_Warrior_Ponytail", 5, 0.062, 0.014, 0.42, loc=(0.0, 0.145, 1.56 * h_scale), rot=(-0.32, 0, 0), mat=mat_hair),
                    add_box("Female_SideLock_L", loc=(0.088, -0.055, 1.57 * h_scale), rot=(0.08, 0, -0.10), scale=(0.028, 0.036, 0.18), mat=mat_hair),
                    add_box("Female_SideLock_R", loc=(-0.088, -0.055, 1.57 * h_scale), rot=(0.08, 0, 0.10), scale=(0.028, 0.036, 0.18), mat=mat_hair),
                ])
    elif archetype == "ROGUE":
        # Ref #1: Angular draped faceted hood/cowl + dark lower face mask covering nose & mouth!
        head_parts.extend([
            add_loft(
                "Rogue_Faceted_Hood",
                [
                    (1.48 * h_scale, 0.0, 0.018, 0.136, 0.146, 0.72),
                    (1.60 * h_scale, 0.0, 0.014, 0.152, 0.166, 0.90),
                    (1.73 * h_scale, 0.0, 0.012, 0.144, 0.162, 1.04),
                    (1.83 * h_scale, 0.0, 0.038, 0.082, 0.118, 1.04),
                    (1.86 * h_scale, 0.0, 0.115, 0.022, 0.036, 1.00),
                ],
                segs=7,
                mat=mat_cloak,
            ),
            # Dark cloth mask covering nose & mouth (Ref #1)
            add_box("Rogue_Face_Mask", loc=(0.0, -0.094, 1.565 * h_scale), scale=(0.148, 0.084, 0.094), mat=mat_tunic_dark),
            add_box("Rogue_Mask_Bridge", loc=(0.0, -0.128, 1.602 * h_scale), scale=(0.118, 0.018, 0.016), mat=mat_trim if variant == "BLOODMOON" else mat_tunic_dark),
        ])
        if is_female:
            # Flowing hair strands peeking from beneath the hood
            head_parts.extend([
                add_cone("Rogue_Fem_Strand_L", 4, 0.030, 0.006, 0.24, loc=(0.092, -0.055, 1.54 * h_scale), rot=(0.14, 0.10, -0.12), mat=mat_hair),
                add_cone("Rogue_Fem_Strand_R", 4, 0.030, 0.006, 0.24, loc=(-0.092, -0.055, 1.54 * h_scale), rot=(0.14, -0.10, 0.12), mat=mat_hair),
            ])
        if variant == "BLOODMOON":
            head_parts.extend([
                add_cone("Kitsune_Ear_L", 4, 0.034, 0.005, 0.14, loc=(0.095, -0.02, 1.84 * h_scale), rot=(-0.12, 0.28, 0), mat=mat_trim),
                add_cone("Kitsune_Ear_R", 4, 0.034, 0.005, 0.14, loc=(-0.095, -0.02, 1.84 * h_scale), rot=(-0.12, -0.28, 0), mat=mat_trim),
                add_cone("Kitsune_Inner_L", 4, 0.018, 0.004, 0.095, loc=(0.095, -0.032, 1.83 * h_scale), rot=(-0.12, 0.28, 0), mat=mat_glow),
                add_cone("Kitsune_Inner_R", 4, 0.018, 0.004, 0.095, loc=(-0.095, -0.032, 1.83 * h_scale), rot=(-0.12, -0.28, 0), mat=mat_glow),
            ])
    elif archetype == "RANGER":
        # Ref #2: Layered faceted elf hair + high ponytail (Female) or swept ranger locks (Male)
        head_parts.extend([
            add_loft(
                "Ranger_Hair_Crown",
                [
                    (1.62 * h_scale, 0.0, 0.016, cheek_w * 1.12, 0.124, 0.85),
                    (1.71 * h_scale, 0.0, 0.016, cheek_w * 1.16, 0.132, 0.96),
                    (1.78 * h_scale, 0.0, 0.018, cheek_w * 0.86, 0.108, 0.98),
                ],
                segs=7,
                mat=mat_hair,
            ),
            add_cone("Ranger_Bang_L", 4, 0.036, 0.008, 0.20, loc=(0.072, -0.078, 1.62 * h_scale), rot=(0.15, -0.18, 0), mat=mat_hair),
            add_cone("Ranger_Bang_R", 4, 0.036, 0.008, 0.20, loc=(-0.072, -0.078, 1.62 * h_scale), rot=(0.15, 0.18, 0), mat=mat_hair),
        ])
        if is_female:
            # Signature high faceted elf ponytail draping down the back (Ref #2!)
            head_parts.extend([
                add_box("Elf_Ponytail_Knot", loc=(0.0, 0.128, 1.71 * h_scale), scale=(0.075, 0.075, 0.095), mat=mat_hair),
                add_cone("Elf_Ponytail_Main", 5, 0.105, 0.018, 0.54, loc=(0.0, 0.145, 1.48 * h_scale), rot=(math.pi - 0.18, 0, 0), scale=(1.15, 0.65, 1.0), mat=mat_hair),
            ])
        else:
            head_parts.extend([
                add_cone("Male_Elf_BackHair", 5, 0.092, 0.025, 0.24, loc=(0.0, 0.098, 1.59 * h_scale), rot=(-0.28, 0, 0), scale=(1.12, 0.62, 1.0), mat=mat_hair),
            ])
        if variant == "STARLIGHT":
            head_parts.extend([
                add_torus("Starlight_Circlet", 0.116, 0.016, loc=(0.0, 0.002, 1.71 * h_scale), mat=mat_armor, maj_seg=8, min_seg=4),
                add_cone("Starlight_Crescent_L", 4, 0.020, 0.004, 0.14, loc=(0.076, -0.092, 1.78 * h_scale), rot=(0, 0.32, 0), mat=mat_glow),
                add_cone("Starlight_Crescent_R", 4, 0.020, 0.004, 0.14, loc=(-0.076, -0.092, 1.78 * h_scale), rot=(0, -0.32, 0), mat=mat_glow),
            ])
    else:  # MAGE
        # Ref #3: Tall hooked/bent wide-brim wizard hat with golden band + long white faceted beard (Male) OR flowing hair (Female)
        head_parts.extend([
            add_cone("Wizard_Hat_Brim", 8, 0.35, 0.14, 0.045, loc=(0.0, 0.006, 1.735 * h_scale), rot=(-0.08, 0, 0), mat=mat_cloak),
            add_loft(
                "Wizard_Hat_Band",
                [
                    (1.745 * h_scale, 0.0, 0.008, 0.148, 0.152),
                    (1.805 * h_scale, 0.0, 0.014, 0.132, 0.136),
                ],
                segs=8,
                mat=mat_trim,
            ),
            # Iconic hooked/bent wizard hat spire (Ref #3!)
            add_loft(
                "Wizard_Hat_Spire",
                [
                    (1.80 * h_scale, 0.0, 0.014, 0.130, 0.134),
                    (1.94 * h_scale, 0.0, 0.032, 0.088, 0.092),
                    (2.06 * h_scale, 0.0, 0.092, 0.048, 0.052),
                    (2.02 * h_scale, 0.0, 0.195, 0.022, 0.024),
                    (1.94 * h_scale, 0.0, 0.255, 0.006, 0.008),
                ],
                segs=7,
                mat=mat_cloak,
            ),
            # Flowing hair out the back beneath the wizard hat
            add_cone("Mage_Back_Hair", 5, 0.125, 0.022, 0.44, loc=(0.0, 0.118, 1.50 * h_scale), rot=(math.pi - 0.18, 0, 0), scale=(1.18, 0.60, 1.0), mat=mat_hair),
        ])
        if not is_female:
            # Iconic long angular faceted wizard beard (Ref #3 Male!)
            head_parts.extend([
                add_cone("Wizard_Beard_Main", 5, 0.105, 0.014, 0.46, loc=(0.0, -0.105, 1.38 * h_scale), rot=(math.pi + 0.08, 0, 0), scale=(1.02, 0.62, 1.0), mat=mat_hair),
                add_cone("Wizard_Mustache_L", 4, 0.032, 0.008, 0.12, loc=(0.045, -0.118, 1.55 * h_scale), rot=(0.25, 0.45, -0.35), mat=mat_hair),
                add_cone("Wizard_Mustache_R", 4, 0.032, 0.008, 0.12, loc=(-0.045, -0.118, 1.55 * h_scale), rot=(0.25, -0.45, 0.35), mat=mat_hair),
            ])
        else:
            # Female Mage: graceful long side locks framing face instead of beard
            head_parts.extend([
                add_cone("Mage_Fem_Lock_L", 4, 0.038, 0.008, 0.32, loc=(0.090, -0.055, 1.52 * h_scale), rot=(math.pi + 0.10, 0, -0.08), mat=mat_hair),
                add_cone("Mage_Fem_Lock_R", 4, 0.038, 0.008, 0.32, loc=(-0.090, -0.055, 1.52 * h_scale), rot=(math.pi + 0.10, 0, 0.08), mat=mat_hair),
            ])

    head_obj = merge_with_pivot(head_parts, "Head", (0.0, 0.0, NECK_Z))

    # =========================================================================
    # 4. ARMS (Faceted Pauldrons / Lamellar Plates / Bell Sleeves + Sculpted Hands)
    # =========================================================================
    def build_arm_pair(side: str):
        sgn = 1.0 if side == "L" else -1.0
        sx = sgn * SHOULDER_X
        ex = sgn * ELBOW_X
        hx = sgn * HAND_X
        sleeve_mat = mat_fur if archetype == "ROGUE" else (mat_armor if archetype in ("RANGER", "MAGE") else mat_tunic)

        upper_parts = [
            add_loft(
                f"UpperArm_{side}",
                [
                    (ELBOW_Z, ex, 0.005, 0.046 * limb_s, 0.046 * limb_s),
                    (1.22 * h_scale, (sx + ex) * 0.5, 0.002, 0.056 * limb_s, 0.054 * limb_s),
                    (1.32 * h_scale, sx * 1.02, 0.0, 0.062 * limb_s, 0.060 * limb_s),
                    (SHOULDER_Z, sx, 0.0, 0.058 * limb_s, 0.056 * limb_s),
                ],
                segs=7,
                mat=sleeve_mat,
            ),
        ]

        if archetype == "ROGUE":
            # Ref #1: Iconic 3-tier layered steel lamellar pauldrons!
            for tier in range(3):
                tz = SHOULDER_Z + 0.035 - tier * 0.052
                tx = sx * (1.02 + tier * 0.11)
                tw = (0.098 - tier * 0.008) * limb_s
                upper_parts.append(
                    add_box(
                        f"Lamellar_Plate_{side}_{tier}",
                        loc=(tx, 0.0, tz),
                        rot=(0.0, -sgn * (0.38 + tier * 0.14), 0.0),
                        scale=(tw, 0.145 * limb_s, 0.044),
                        mat=mat_armor,
                    )
                )
        elif archetype == "SWORDSMAN":
            upper_parts.extend([
                add_box(f"Pauldron_Main_{side}", loc=(sx * 1.08, 0.0, SHOULDER_Z + 0.018), rot=(0, -sgn * 0.28, 0), scale=(0.11 * limb_s, 0.14 * limb_s, 0.09), mat=mat_armor if variant == "OBSIDIAN" else mat_leather),
                add_box(f"Pauldron_Rim_{side}", loc=(sx * 1.12, 0.0, SHOULDER_Z - 0.025), rot=(0, -sgn * 0.32, 0), scale=(0.115 * limb_s, 0.145 * limb_s, 0.022), mat=mat_trim),
            ])
            if variant == "OBSIDIAN":
                upper_parts.append(
                    add_cone(f"Pauldron_Spike_{side}", 4, 0.024, 0.004, 0.14, loc=(sx * 1.38, 0.0, SHOULDER_Z + 0.075), rot=(0, sgn * 0.72, 0), mat=mat_trim)
                )
        elif archetype == "RANGER":
            # Ref #2: Layered forest-green shoulder cap over ivory sleeve
            upper_parts.append(
                add_box(f"Ranger_Shoulder_{side}", loc=(sx * 1.05, 0.0, SHOULDER_Z + 0.012), rot=(0, -sgn * 0.30, 0), scale=(0.096 * limb_s, 0.125 * limb_s, 0.075), mat=mat_cloak)
            )
            upper_parts.append(
                add_box(f"Ranger_Shoulder_Tier2_{side}", loc=(sx * 1.12, 0.0, SHOULDER_Z - 0.032), rot=(0, -sgn * 0.36, 0), scale=(0.092 * limb_s, 0.118 * limb_s, 0.042), mat=mat_accent)
            )
        else:  # MAGE
            # Ref #3: Gold-trimmed navy shoulder cap over wide ivory bell sleeve
            upper_parts.extend([
                add_box(f"Mage_Cap_{side}", loc=(sx * 1.06, 0.0, SHOULDER_Z + 0.010), rot=(0, -sgn * 0.25, 0), scale=(0.105 * limb_s, 0.135 * limb_s, 0.085), mat=mat_cloak),
                add_box(f"Mage_Cap_Trim_{side}", loc=(sx * 1.10, 0.0, SHOULDER_Z - 0.036), rot=(0, -sgn * 0.28, 0), scale=(0.110 * limb_s, 0.140 * limb_s, 0.022), mat=mat_trim),
            ])

        arm_obj = merge_with_pivot(upper_parts, f"Arm_{side}", (sx, 0.0, SHOULDER_Z))

        # Forearm: wide flared bell sleeves for Mage (Ref #3), leather gauntlets/bracers for others
        bracer_mat = mat_armor if archetype == "MAGE" else mat_leather
        hand_mat = mat_armor if (archetype == "SWORDSMAN" and variant == "OBSIDIAN") else (mat_accent if archetype == "SWORDSMAN" else mat_skin)
        if archetype == "MAGE":
            forearm_tube = add_loft(
                f"Mage_BellSleeve_{side}",
                [
                    (HAND_Z + 0.035, hx, HAND_Y * 0.65, 0.095 * limb_s, 0.108 * limb_s),
                    (0.96 * h_scale, (ex + hx) * 0.5, HAND_Y * 0.35, 0.076 * limb_s, 0.082 * limb_s),
                    (ELBOW_Z, ex, 0.005, 0.052 * limb_s, 0.052 * limb_s),
                ],
                segs=7,
                mat=mat_armor,
            )
            cuff_ring = add_loft(
                f"Mage_Sleeve_Band_{side}",
                [
                    (HAND_Z + 0.030, hx, HAND_Y * 0.65, 0.099 * limb_s, 0.112 * limb_s),
                    (HAND_Z + 0.065, hx, HAND_Y * 0.58, 0.092 * limb_s, 0.104 * limb_s),
                ],
                segs=7,
                mat=mat_tunic,
            )
        else:
            forearm_tube = add_loft(
                f"Forearm_Bracer_{side}",
                [
                    (HAND_Z + 0.045, hx, HAND_Y * 0.65, 0.042 * limb_s, 0.040 * limb_s),
                    (0.96 * h_scale, (ex + hx) * 0.5, HAND_Y * 0.35, 0.056 * limb_s, 0.054 * limb_s),
                    (ELBOW_Z, ex, 0.005, 0.050 * limb_s, 0.048 * limb_s),
                ],
                segs=7,
                mat=bracer_mat,
            )
            cuff_ring = add_box(f"Wrist_Cuff_{side}", loc=(hx, HAND_Y * 0.65, HAND_Z + 0.055), scale=(0.098 * limb_s, 0.094 * limb_s, 0.028), mat=mat_tunic_dark if archetype == "ROGUE" else mat_trim)

        forearm_parts = [
            forearm_tube,
            cuff_ring,
            add_box(f"Hand_Palm_{side}", loc=(hx, HAND_Y, HAND_Z), scale=(0.048 * limb_s, 0.070 * limb_s, 0.076 * limb_s), mat=hand_mat),
            add_box(f"Hand_Thumb_{side}", loc=(hx - sgn * 0.024 * limb_s, HAND_Y - 0.026, HAND_Z - 0.012), rot=(0.45, sgn * 0.35, 0), scale=(0.020 * limb_s, 0.038 * limb_s, 0.024 * limb_s), mat=hand_mat),
            add_box(f"Hand_Fingers_{side}", loc=(hx, HAND_Y - 0.022, HAND_Z - 0.048), rot=(0.38, 0, 0), scale=(0.044 * limb_s, 0.036 * limb_s, 0.048 * limb_s), mat=hand_mat),
        ]

        forearm_obj = merge_with_pivot(forearm_parts, f"Forearm_{side}", (ex, 0.005, ELBOW_Z))
        return arm_obj, forearm_obj

    arm_l_obj, forearm_l_obj = build_arm_pair("L")
    arm_r_obj, forearm_r_obj = build_arm_pair("R")

    # =========================================================================
    # 5. CLASS-MATCHING WEAPON PREVIEW NODE (Hidden in-game when Weapon GLB loads)
    # =========================================================================
    wx, wy, wz = HAND_R_POS
    if archetype == "SWORDSMAN":
        blade_len = 1.16 if variant == "OBSIDIAN" else 1.04
        blade_w = 0.068 if variant == "OBSIDIAN" else 0.052
        weapon_parts = [
            add_cyl("Sword_Grip", 6, 0.020, 0.24, loc=(wx, wy + 0.07, wz), rot=(math.pi / 2, 0, 0), mat=mat_leather),
            add_box("Sword_Pommel", loc=(wx, wy + 0.20, wz), rot=(0, math.pi / 4, 0), scale=(0.048, 0.042, 0.048), mat=mat_trim),
            add_box("Sword_Guard_Center", loc=(wx, wy - 0.055, wz), scale=(0.24, 0.038, 0.046), mat=mat_trim),
            add_cone("Sword_Blade", 4, blade_w, 0.005, blade_len, loc=(wx, wy - 0.07 - blade_len * 0.5, wz), rot=(math.pi / 2, 0, 0), scale=(1.0, 0.24, 1.0), mat=mat_weapon),
            add_box("Sword_Rune_Fuller", loc=(wx, wy - 0.07 - blade_len * 0.40, wz), scale=(0.018, blade_len * 0.68, 0.022), mat=mat_glow if variant == "OBSIDIAN" else mat_trim),
        ]
    elif archetype == "ROGUE":
        weapon_parts = [
            add_cyl("Dagger_R_Grip", 6, 0.017, 0.15, loc=(wx, wy + 0.04, wz), rot=(math.pi / 2, 0, 0), mat=mat_leather),
            add_box("Dagger_R_Pommel", loc=(wx, wy + 0.12, wz), scale=(0.034, 0.028, 0.034), mat=mat_trim),
            add_box("Dagger_R_Guard", loc=(wx, wy - 0.04, wz), scale=(0.11, 0.024, 0.032), mat=mat_trim),
            add_cone("Dagger_R_Blade", 4, 0.044, 0.004, 0.52, loc=(wx, wy - 0.30, wz), rot=(math.pi / 2, 0, 0), scale=(0.34, 1.0, 1.0), mat=mat_glow if variant == "BLOODMOON" else mat_weapon),
        ]
    elif archetype == "RANGER":
        weapon_parts = [
            add_cyl("Bow_Grip", 6, 0.024, 0.22, loc=(wx, wy - 0.05, wz), mat=mat_leather),
            add_box("Bow_Limb_Up", loc=(wx, wy - 0.10, wz + 0.26), rot=(-0.26, 0, 0), scale=(0.038, 0.050, 0.40), mat=mat_weapon),
            add_box("Bow_Limb_UpTip", loc=(wx, wy - 0.02, wz + 0.54), rot=(0.34, 0, 0), scale=(0.030, 0.038, 0.36), mat=mat_weapon),
            add_box("Bow_Limb_Dn", loc=(wx, wy - 0.10, wz - 0.26), rot=(0.26, 0, 0), scale=(0.038, 0.050, 0.40), mat=mat_weapon),
            add_box("Bow_Limb_DnTip", loc=(wx, wy - 0.02, wz - 0.54), rot=(-0.34, 0, 0), scale=(0.030, 0.038, 0.36), mat=mat_weapon),
            add_cyl("Bow_String", 4, 0.006, 1.32, loc=(wx, wy + 0.06, wz), mat=mat_fur),
        ]
    else:  # MAGE
        # Ref #3: Tall wizard staff with faceted spear-crystal tip & gold cross-wraps
        weapon_parts = [
            add_cyl("Staff_Shaft", 6, 0.020, 1.82, loc=(wx, wy - 0.16, wz + 0.28), rot=(0.16, 0, 0), mat=mat_weapon),
            add_box("Staff_Collar_Gold", loc=(wx, wy - 0.29, wz + 0.94), rot=(0.16, 0, 0), scale=(0.14, 0.036, 0.048), mat=mat_trim),
            add_cone("Staff_Crystal_Top", 5, 0.068, 0.004, 0.36, loc=(wx, wy - 0.33, wz + 1.18), rot=(0.16, 0, 0), mat=mat_glow),
            add_cone("Staff_Crystal_Bot", 5, 0.068, 0.008, 0.14, loc=(wx, wy - 0.29, wz + 0.94), rot=(math.pi + 0.16, 0, 0), mat=mat_glow),
        ]

    weapon_obj = merge_with_pivot(weapon_parts, "Weapon", HAND_R_POS)

    # =========================================================================
    # 6. INDEPENDENT FLOWING CLOAK (Faceted Low-Poly Back Drape)
    # =========================================================================
    if archetype == "ROGUE":
        # Compact angular back cowl tail (Ref #1 back view — doesn't cover the lamellar pauldrons or pouches!)
        cloak_parts = [
            add_draped_cape(
                "Rogue_Cowl_Tail",
                [
                    (1.40 * h_scale, 0.115, 0.17, 0.02, 0.004),
                    (1.22 * h_scale, 0.145, 0.15, 0.03, 0.008),
                    (1.06 * h_scale, 0.155, 0.06, 0.02, 0.006),
                ],
                cols=4,
                mat=mat_cloak,
            ),
        ]
    elif archetype == "RANGER":
        # Short green capelet back drape (under the diagonal quiver)
        cloak_parts = [
            add_draped_cape(
                "Ranger_Back_Capelet",
                [
                    (1.38 * h_scale, 0.118, 0.19, 0.02, 0.004),
                    (1.16 * h_scale, 0.155, 0.22, 0.03, 0.010),
                    (0.95 * h_scale, 0.175, 0.14, 0.03, 0.010),
                ],
                cols=4,
                mat=mat_cloak,
            ),
        ]
    else:
        cape_bottom = 0.20 * h_scale if archetype == "MAGE" else 0.36 * h_scale
        cape_w = 0.34 if archetype == "MAGE" else 0.30
        cloak_parts = [
            add_draped_cape(
                "Hero_Cape_Main",
                [
                    (1.39 * h_scale, 0.120, 0.20, 0.02, 0.005),
                    (1.10 * h_scale, 0.172, 0.24, 0.04, 0.014),
                    (0.72 * h_scale, 0.215, cape_w * 0.90, 0.05, 0.020),
                    (cape_bottom, 0.250, cape_w, 0.05, 0.024),
                ],
                cols=5,
                mat=mat_cloak,
            ),
        ]

    cloak_obj = merge_with_pivot(cloak_parts, "Cloak", CLOAK_POS)

    # =========================================================================
    # 7. LEGS (Faceted Trousers/Leggings + Fur-Cuffed or Strapped Tall Boots)
    # =========================================================================
    def build_leg_pair(side: str):
        sgn = 1.0 if side == "L" else -1.0
        lx = sgn * HIP_X
        thigh_mat = mat_armor if archetype == "RANGER" else mat_tunic_dark

        thigh_parts = [
            add_loft(
                f"Thigh_{side}",
                [
                    (KNEE_Z, lx, 0.004, 0.060 * limb_s, 0.062 * limb_s, 1.04),
                    (0.67 * h_scale, lx, -0.004, 0.076 * limb_s, 0.080 * limb_s, 1.10),
                    (0.83 * h_scale, lx, 0.000, 0.086 * limb_s, 0.088 * limb_s, 1.04),
                    (HIP_Z, lx, 0.002, 0.082 * limb_s, 0.084 * limb_s, 1.00),
                ],
                segs=7,
                mat=thigh_mat,
            ),
        ]
        if archetype == "RANGER":
            # Striped leather wrap bands on Ranger thighs (Ref #2)
            thigh_parts.append(
                add_loft(
                    f"Ranger_LegBand_{side}",
                    [
                        (0.62 * h_scale, lx, 0.0, 0.079 * limb_s, 0.083 * limb_s),
                        (0.70 * h_scale, lx, 0.0, 0.082 * limb_s, 0.086 * limb_s),
                    ],
                    segs=7,
                    mat=mat_tunic,
                )
            )
        leg_obj = merge_with_pivot(thigh_parts, f"Leg_{side}", (lx, 0.0, HIP_Z))

        shin_parts = [
            add_loft(
                f"Shin_BootShaft_{side}",
                [
                    (0.11 * h_scale, lx, 0.008, 0.048 * limb_s, 0.052 * limb_s, 0.96),
                    (0.26 * h_scale, lx, 0.010, 0.058 * limb_s, 0.064 * limb_s, 0.92),
                    (0.39 * h_scale, lx, 0.012, 0.068 * limb_s, 0.074 * limb_s, 0.90),
                    (KNEE_Z, lx, 0.004, 0.062 * limb_s, 0.064 * limb_s, 1.00),
                ],
                segs=7,
                mat=mat_leather,
            ),
            # Angular low-poly boot foot (Heel + Toe + Sole)
            add_box(f"Boot_Heel_{side}", loc=(lx, 0.016, 0.056), scale=(0.094 * limb_s, 0.112, 0.094), mat=mat_leather),
            add_box(f"Boot_Toe_{side}", loc=(lx, -0.068, 0.042), rot=(0.12, 0, 0), scale=(0.088 * limb_s, 0.128, 0.064), mat=mat_leather),
            add_box(f"Boot_Sole_{side}", loc=(lx, -0.025, 0.012), scale=(0.102 * limb_s, 0.236, 0.024), mat=mat_tunic_dark),
        ]
        # Iconic fur cuffs for Swordsman (Ref #4) & Ranger (Ref #2), leather straps for Rogue (Ref #1)
        if archetype in ("SWORDSMAN", "RANGER"):
            shin_parts.append(
                add_loft(
                    f"Boot_FurCuff_{side}",
                    [
                        (0.34 * h_scale, lx, 0.008, 0.082 * limb_s, 0.086 * limb_s),
                        (0.42 * h_scale, lx, 0.008, 0.092 * limb_s, 0.096 * limb_s),
                        (0.46 * h_scale, lx, 0.006, 0.074 * limb_s, 0.078 * limb_s),
                    ],
                    segs=7,
                    mat=mat_fur,
                )
            )
        else:
            shin_parts.extend([
                add_box(f"Boot_Strap1_{side}", loc=(lx, 0.006, 0.38 * h_scale), scale=(0.145 * limb_s, 0.155 * limb_s, 0.032), mat=mat_tunic_dark),
                add_box(f"Boot_Strap2_{side}", loc=(lx, 0.008, 0.26 * h_scale), scale=(0.128 * limb_s, 0.138 * limb_s, 0.026), mat=mat_tunic_dark),
            ])

        shin_obj = merge_with_pivot(shin_parts, f"Shin_{side}", (lx, 0.004, KNEE_Z))
        return leg_obj, shin_obj

    leg_l_obj, shin_l_obj = build_leg_pair("L")
    leg_r_obj, shin_r_obj = build_leg_pair("R")

    # =========================================================================
    # 8. SOCKETS & DAMAGE ZONE MARKERS
    # =========================================================================
    vfx_pos = (0.0, 0.0, 1.18 * h_scale)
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
    # 9. HEROIC 14-JOINT HIERARCHY & SMOOTH PBR NORMAL POLISH
    # =========================================================================
    for obj in list(bpy.data.objects):
        if obj.type == "MESH":
            # Smooth normals + tri-planar UVs; crisp 42° auto-split preserves tailored armor/blade ridges
            angle = 34.0 if obj.name == "Weapon" else 44.0
            apply_smooth_auto_normals(obj, split_angle_deg=angle)

    root_p = (0.0, 0.0, 0.0)
    body_p = (0.0, 0.0, HIP_Z)
    chest_p = (0.0, 0.0, CHEST_Z)
    head_p = (0.0, 0.0, NECK_Z)
    arm_l_p = (SHOULDER_X, 0.0, SHOULDER_Z)
    forearm_l_p = (ELBOW_X, 0.005, ELBOW_Z)
    arm_r_p = (-SHOULDER_X, 0.0, SHOULDER_Z)
    forearm_r_p = (-ELBOW_X, 0.005, ELBOW_Z)
    hand_r_p = HAND_R_POS
    hand_l_p = HAND_L_POS
    cloak_p = CLOAK_POS
    leg_l_p = (HIP_X, 0.0, HIP_Z)
    shin_l_p = (HIP_X, 0.004, KNEE_Z)
    leg_r_p = (-HIP_X, 0.0, HIP_Z)
    shin_r_p = (-HIP_X, 0.004, KNEE_Z)

    # Dedicated Offhand socket on Left Hand for Shields, Orbs, Grimoires, Crossbows & Offhand Daggers
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=hand_l_p)
    offhand_socket = bpy.context.active_object
    offhand_socket.name = "Offhand"

    parent_keep_world(body_obj, root, body_p, root_p)
    parent_keep_world(chest_obj, body_obj, chest_p, body_p)
    parent_keep_world(head_obj, chest_obj, head_p, chest_p)
    parent_keep_world(arm_l_obj, chest_obj, arm_l_p, chest_p)
    parent_keep_world(forearm_l_obj, arm_l_obj, forearm_l_p, arm_l_p)
    parent_keep_world(offhand_socket, forearm_l_obj, hand_l_p, forearm_l_p)
    parent_keep_world(arm_r_obj, chest_obj, arm_r_p, chest_p)
    parent_keep_world(forearm_r_obj, arm_r_obj, forearm_r_p, arm_r_p)
    parent_keep_world(weapon_obj, forearm_r_obj, hand_r_p, forearm_r_p)
    parent_keep_world(cloak_obj, chest_obj, cloak_p, chest_p)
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

    total_tris = sum(len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == "MESH" and o.data)

    # Export GLB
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
    print(f"[Characters] Exported {filename} ({size_kb:.1f} KB, ~{total_tris} tris)")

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
    count = 0
    for spec in CHARACTER_SPECS:
        for gender in ("MALE", "FEMALE"):
            is_canonical = spec["base_name"] == "char_swordsman_default" and gender == "MALE"
            build_character_model(
                spec,
                gender=gender,
                export_template_gltf=is_canonical,
                sync_player_fallback=is_canonical,
            )
            count += 1
    print(f"[Characters] Done! Generated {count} heroic faceted low-poly character GLBs (Male & Female) + template in {OUT_DIR}")


if __name__ == "__main__":
    main()
