"""
Lumina: Meadow's Edge — High-Craft Articulated Stylized Warden Generator (Blender 5.2 LTS)
Produces public/models/player.glb with smooth organic cloth, beveled armor/sword details,
auto-smooth normals, and exact hierarchy & joint origins for Procedural Animation in Three.js:

  PlayerRoot (Empty at (0, 0, 0) under feet soles, facing -Y in Blender => +Z in Three.js)
   └── Body        (Origin at hip center: (0, 0, 0.56))
        ├── Head   (Origin at neck joint: (0, 0, 1.24))
        ├── Arm_L  (Origin at left shoulder: (+0.275, 0, 1.18))
        ├── Arm_R  (Origin at right shoulder: (-0.275, 0, 1.18))
        │    └── Weapon (Origin at grip inside right hand palm: (-0.315, -0.02, 0.72))
        ├── Leg_L  (Origin at left hip: (+0.135, 0, 0.56), child of Body)
        └── Leg_R  (Origin at right hip: (-0.135, 0, 0.56), child of Body)

Material prefixes preserved for dynamic tinting in WardenModel.tsx:
  - Mat_Cloak_Crimson*  -> tinted with player's cloakColor
  - Mat_Sword_Silver*   -> tinted with equipped melee weapon color & Legendary glow
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(PROJECT_ROOT, "public", "models", "player.glb")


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
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def make_mat(
    name: str,
    hex_color: str,
    roughness: float = 0.75,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
    double_sided: bool = False,
):
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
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
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = hex_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def set_smooth(obj, smooth: bool = True):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = smooth


def bevel_and_autosmooth(obj, bevel_width: float = 0.008, segments: int = 2, split_deg: float = 42.0):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_width > 0.0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_width
        bev.segments = segments
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(32.0)
        bev.use_clamp_overlap = True
        bpy.ops.object.modifier_apply(modifier=bev.name)
    set_smooth(obj, True)
    if split_deg < 179.0:
        es = obj.modifiers.new(name="EdgeSplit", type="EDGE_SPLIT")
        es.use_edge_angle = True
        es.split_angle = math.radians(split_deg)
        es.use_edge_sharp = False
        bpy.ops.object.modifier_apply(modifier=es.name)
    return obj


def add_smooth_cone(name, verts, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, split_deg=44.0):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bevel_and_autosmooth(o, 0.0, 1, split_deg)
    return o


def add_smooth_cyl(name, verts, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, split_deg=44.0):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bevel_and_autosmooth(o, 0.0, 1, split_deg)
    return o


def add_beveled_box(name, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    bevel_and_autosmooth(o, bevel, 2, 42.0)
    return o


def add_smooth_sphere(name, subdiv=2, radius=0.1, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=subdiv, radius=radius, location=loc, rotation=rot
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    set_smooth(o, True)
    return o


def add_lofted_rings(name: str, rings_spec, sides: int = 20, mat=None, cap_bottom=True, cap_top=True, pleat_amp=0.0, pleat_count=6):
    """
    rings_spec: list of (z, rx, ry, y_offset, pleat_weight)
    Creates a smooth sculpted cloth/body shell with optional subtle pleats.
    """
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    ring_verts = []
    for z, rx, ry, y_off, pw in rings_spec:
        rv = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0
            pleat = 1.0 + pleat_amp * pw * math.sin(ang * pleat_count)
            x = math.cos(ang) * rx * pleat
            y = y_off + math.sin(ang) * ry * pleat
            rv.append(bm.verts.new((x, y, z)))
        ring_verts.append(rv)

    for i in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[i], ring_verts[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_bottom and ring_verts:
        bm.faces.new(tuple(reversed(ring_verts[0])))
    if cap_top and ring_verts:
        bm.faces.new(tuple(ring_verts[-1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        set_mat(obj, mat)
    bevel_and_autosmooth(obj, 0.0, 1, 52.0)
    return obj


def create_flowing_cape(name: str, mat_cloth, mat_trim):
    """Sculpted curved fantasy cloak cape flowing down the back (+Y) with soft wind folds & golden hem."""
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    # Rows from upper shoulder collar down to mid-calf
    rows = [
        # (z, y_center, half_width, arch_depth, wave_amp)
        (1.22, 0.145, 0.215, 0.065, 0.004),
        (1.04, 0.195, 0.255, 0.070, 0.010),
        (0.84, 0.245, 0.290, 0.075, 0.016),
        (0.62, 0.295, 0.325, 0.080, 0.022),
        (0.42, 0.345, 0.355, 0.085, 0.026),
        (0.36, 0.360, 0.365, 0.088, 0.028),  # Golden hem trim strip
    ]
    cols = 11
    thickness = 0.022
    front_grid = []
    back_grid = []

    for z, yc, hw, arch, wamp in rows:
        frow = []
        brow = []
        for c in range(cols):
            u = (c / (cols - 1)) * 2.0 - 1.0  # -1 .. +1
            x = u * hw
            # Curve gently around the back + subtle cloth drape waves
            curve_y = yc - (1.0 - u * u) * 0.0 + (u * u) * (-arch)
            wave = math.cos(u * math.pi * 2.0) * wamp
            y_outer = curve_y + wave
            y_inner = y_outer - thickness
            frow.append(bm.verts.new((x, y_inner, z)))
            brow.append(bm.verts.new((x, y_outer, z)))
        front_grid.append(frow)
        back_grid.append(brow)

    for r in range(len(rows) - 1):
        is_trim = r == len(rows) - 2
        mat_idx = 1 if is_trim else 0
        for c in range(cols - 1):
            f1 = bm.faces.new((back_grid[r][c], back_grid[r][c + 1], back_grid[r + 1][c + 1], back_grid[r + 1][c]))
            f2 = bm.faces.new((front_grid[r][c + 1], front_grid[r][c], front_grid[r + 1][c], front_grid[r + 1][c + 1]))
            f1.material_index = mat_idx
            f2.material_index = mat_idx

    # Close side edges & bottom hem
    for r in range(len(rows) - 1):
        is_trim = r == len(rows) - 2
        mat_idx = 1 if is_trim else 0
        fL = bm.faces.new((front_grid[r][0], back_grid[r][0], back_grid[r + 1][0], front_grid[r + 1][0]))
        fR = bm.faces.new((back_grid[r][-1], front_grid[r][-1], front_grid[r + 1][-1], back_grid[r + 1][-1]))
        fL.material_index = mat_idx
        fR.material_index = mat_idx
    for c in range(cols - 1):
        fb = bm.faces.new((back_grid[-1][c], back_grid[-1][c + 1], front_grid[-1][c + 1], front_grid[-1][c]))
        ft = bm.faces.new((front_grid[0][c], front_grid[0][c + 1], back_grid[0][c + 1], back_grid[0][c]))
        fb.material_index = 1
        ft.material_index = 0

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.data.materials.append(mat_cloth)
    obj.data.materials.append(mat_trim)
    bevel_and_autosmooth(obj, 0.0, 1, 55.0)
    return obj


def create_sculpted_hood(name: str, mat_hood, mat_trim):
    """Smooth 20-sided sculpted fantasy hood with rolled golden-trimmed brim & tapered tail."""
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    rings = [
        # (cy, cz, rx, rz_top, rz_bot, brim_visor)
        (-0.188, 1.448, 0.180, 0.214, 0.160, 0.048),  # Front outer golden trim edge
        (-0.150, 1.456, 0.194, 0.228, 0.174, 0.036),  # Rolled brim crest
        (-0.045, 1.466, 0.212, 0.236, 0.192, 0.008),  # Crown peak (reaches ~1.702m!)
        (0.085, 1.454, 0.196, 0.216, 0.182, 0.0),
        (0.205, 1.425, 0.132, 0.148, 0.130, 0.0),
        (0.285, 1.390, 0.064, 0.076, 0.068, 0.0),
    ]
    sides = 20
    ring_verts = []

    for r_idx, (cy, cz, rx, rz_top, rz_bot, visor) in enumerate(rings):
        verts = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0
            ca, sa = math.cos(ang), math.sin(ang)
            x = ca * rx
            # Slight pointed hood crest on top center
            crest_boost = 0.014 * max(0.0, sa) ** 3 if r_idx in (1, 2, 3) else 0.0
            z = cz + (sa * rz_top + crest_boost if sa >= 0 else sa * rz_bot)
            y = cy - (visor * max(0.0, sa) ** 1.4 if visor > 0 else 0.0)
            verts.append(bm.verts.new((x, y, z)))
        ring_verts.append(verts)

    for r_idx in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[r_idx], ring_verts[r_idx + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = 1 if r_idx == 0 else 0

    tip = bm.verts.new((0.0, 0.345, 1.355))
    for s in range(sides):
        sn = (s + 1) % sides
        f = bm.faces.new((ring_verts[-1][s], ring_verts[-1][sn], tip))
        f.material_index = 0

    # Deep dark inner hood lining fold
    inner_front = []
    for s in range(sides):
        v = ring_verts[0][s].co
        inner_front.append(bm.verts.new((v.x * 0.84, v.y + 0.075, 1.448 + (v.z - 1.448) * 0.84)))
    for s in range(sides):
        sn = (s + 1) % sides
        f = bm.faces.new((ring_verts[0][sn], ring_verts[0][s], inner_front[s], inner_front[sn]))
        f.material_index = 0

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.data.materials.append(mat_hood)
    obj.data.materials.append(mat_trim)
    set_smooth(obj, True)
    return obj


def create_hero_broadsword(hx, hy, hz, mat_blade, mat_gold, mat_grip, mat_gem):
    """High-craft stylized RPG broadsword with beveled fuller blade, winged crossguard & crystal inlay."""
    parts = []
    # Contoured leather-wrapped grip
    parts.append(add_smooth_cyl("Weapon_Grip", 14, 0.023, 0.24, loc=(hx, hy, hz), rot=(math.pi / 2.0, 0, 0), mat=mat_grip))
    # Subtle grip wrap rings
    for dy in (-0.07, -0.02, 0.03, 0.08):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.025, minor_radius=0.0055, major_segments=14, minor_segments=6,
            location=(hx, hy + dy, hz), rotation=(math.pi / 2.0, 0, 0)
        )
        wr = bpy.context.active_object
        set_mat(wr, mat_gold if dy == 0.08 else mat_grip)
        set_smooth(wr, True)
        parts.append(wr)

    # Faceted ornate golden pommel
    parts.append(add_smooth_sphere("Weapon_Pommel", 2, 0.044, loc=(hx, hy + 0.145, hz), scale=(1.05, 0.92, 1.05), mat=mat_gold))

    # Central crossguard housing + beveled swept wings
    parts.append(add_beveled_box("Weapon_GuardCore", loc=(hx, hy - 0.14, hz), scale=(0.13, 0.068, 0.076), mat=mat_gold, bevel=0.012))
    for sign in (-1.0, 1.0):
        wing = add_beveled_box(
            f"Weapon_Wing_{sign}",
            loc=(hx + sign * 0.115, hy - 0.158, hz),
            rot=(0, 0, sign * math.radians(-16)),
            scale=(0.145, 0.046, 0.056),
            mat=mat_gold,
            bevel=0.010,
        )
        parts.append(wing)

    # Glowing spirit gem inset on both sides of the crossguard
    for sz in (-0.038, 0.038):
        parts.append(add_smooth_sphere(f"Weapon_Gem_{sz}", 1, 0.022, loc=(hx, hy - 0.14, hz + sz), scale=(1.1, 1.1, 0.45), mat=mat_gem))

    # Sculpted fuller-grooved beveled silver blade extending forward along -Y
    blade_mesh = bpy.data.meshes.new("Weapon_Blade_Mesh")
    blade_obj = bpy.data.objects.new("Weapon_Blade", blade_mesh)
    bpy.context.collection.objects.link(blade_obj)
    bm = bmesh.new()
    # 8-vertex cross-section per ring for crisp beveled edge + subtle central ridge
    rings = [
        (hy - 0.165, 0.072, 0.025, 0.028),
        (hy - 0.360, 0.070, 0.024, 0.026),
        (hy - 0.640, 0.064, 0.022, 0.023),
        (hy - 0.890, 0.048, 0.017, 0.018),
    ]
    rverts = []
    for y_pos, hw, ht, ridge_w in rings:
        rverts.append([
            bm.verts.new((hx + hw, y_pos, hz)),               # Right razor edge
            bm.verts.new((hx + ridge_w, y_pos, hz + ht)),     # Top-right bevel
            bm.verts.new((hx, y_pos, hz + ht * 0.72)),        # Central fuller groove top
            bm.verts.new((hx - ridge_w, y_pos, hz + ht)),     # Top-left bevel
            bm.verts.new((hx - hw, y_pos, hz)),               # Left razor edge
            bm.verts.new((hx - ridge_w, y_pos, hz - ht)),     # Bot-left bevel
            bm.verts.new((hx, y_pos, hz - ht * 0.72)),        # Central fuller groove bot
            bm.verts.new((hx + ridge_w, y_pos, hz - ht)),     # Bot-right bevel
        ])
    n_s = 8
    for i in range(len(rverts) - 1):
        for j in range(n_s):
            jn = (j + 1) % n_s
            bm.faces.new((rverts[i][j], rverts[i][jn], rverts[i + 1][jn], rverts[i + 1][j]))
    tip = bm.verts.new((hx, hy - 1.09, hz))
    for j in range(n_s):
        jn = (j + 1) % n_s
        bm.faces.new((rverts[-1][j], rverts[-1][jn], tip))
    bm.faces.new(tuple(reversed(rverts[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(blade_mesh)
    bm.free()
    set_mat(blade_obj, mat_blade)
    bevel_and_autosmooth(blade_obj, 0.0, 1, 32.0)
    parts.append(blade_obj)
    return parts


def merge_with_pivot(objs, target_name: str, pivot_world: tuple[float, float, float]):
    """Bake pieces into world space, join into one clean mesh, shift Origin strictly to pivot_world."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()

    joined = bpy.context.active_object
    joined.name = target_name
    joined.data.name = f"{target_name}_Mesh"

    pivot = Vector(pivot_world)
    for v in joined.data.vertices:
        v.co -= pivot
    joined.data.update()

    joined.location = pivot
    joined.rotation_euler = (0.0, 0.0, 0.0)
    joined.scale = (1.0, 1.0, 1.0)
    return joined


def parent_keep_world(child, parent, child_world_pivot, parent_world_pivot):
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.location = Vector(child_world_pivot) - Vector(parent_world_pivot)
    child.rotation_euler = (0.0, 0.0, 0.0)
    child.scale = (1.0, 1.0, 1.0)


def build_articulated_player():
    clear_scene()

    # Refined Stylized PBR Materials (exact prefixes preserved for WardenModel.tsx!)
    mat_crimson = make_mat("Mat_Cloak_Crimson", "#B83227", roughness=0.78)
    mat_crimson_trim = make_mat("Mat_Cloak_CrimsonAccent", "#8F221A", roughness=0.82)
    mat_gold = make_mat("Mat_Trim_GoldBronze", "#DFB84B", roughness=0.34, metallic=0.72)
    mat_belt = make_mat("Mat_Belt_Brown", "#6D4632", roughness=0.76)
    mat_face_dark = make_mat("Mat_Face_Shadow", "#14141E", roughness=0.92)
    mat_eye_glow = make_mat(
        "Mat_Eye_WarmGlow", "#FFF7D6", roughness=0.25, emission_hex="#FFE8A3", emission_strength=3.4
    )
    mat_spirit_gem = make_mat(
        "Mat_Spirit_Gem", "#38BDF8", roughness=0.18, metallic=0.15, emission_hex="#38BDF8", emission_strength=2.2
    )
    mat_leather = make_mat("Mat_Leather_Dark", "#2A1E1A", roughness=0.72)
    mat_leather_mid = make_mat("Mat_Leather_Mid", "#433029", roughness=0.74)
    mat_blade = make_mat("Mat_Sword_Silver", "#EFF4F7", roughness=0.18, metallic=0.86)
    mat_sword_gold = make_mat("Mat_Sword_Gold", "#EFC23A", roughness=0.28, metallic=0.82)
    mat_sword_grip = make_mat("Mat_Sword_Grip", "#4E342E", roughness=0.82)

    # Exact Joint Pivot World Coordinates (Blender Z-up, facing -Y => +Z in Three.js)
    HIP_Z = 0.56
    NECK_Z = 1.24
    SHOULDER_X = 0.275
    SHOULDER_Z = 1.18
    HAND_R_POS = (-0.315, -0.02, 0.72)

    # 1. Root Empty "PlayerRoot" at (0, 0, 0)
    root = bpy.data.objects.new("PlayerRoot", None)
    root.empty_display_type = "ARROWS"
    root.empty_display_size = 0.35
    root.location = (0.0, 0.0, 0.0)
    bpy.context.collection.objects.link(root)

    # -----------------------------------------------------------------------
    # 2. "Body" (Pleated Tunic + Flowing Cape + Harness + Pauldrons + Belt Pouch)
    # -----------------------------------------------------------------------
    body_parts = [
        # Pleated flared lower tunic skirt (z = 0.42 -> 0.88)
        add_lofted_rings(
            "Cloak_Skirt",
            [
                (0.435, 0.345, 0.300, 0.012, 1.0),
                (0.560, 0.300, 0.262, 0.010, 0.75),
                (0.720, 0.258, 0.224, 0.006, 0.40),
                (0.875, 0.226, 0.194, 0.002, 0.10),
            ],
            sides=24,
            mat=mat_crimson,
            pleat_amp=0.032,
            pleat_count=8,
        ),
        # Golden-bronze embroidered bottom hem band
        add_lofted_rings(
            "Cloak_Hem_Gold",
            [
                (0.408, 0.362, 0.314, 0.012, 1.0),
                (0.452, 0.348, 0.303, 0.012, 0.95),
            ],
            sides=24,
            mat=mat_gold,
            pleat_amp=0.032,
            pleat_count=8,
        ),
        # Sculpted upper chest tunic
        add_lofted_rings(
            "Torso_Upper",
            [
                (0.860, 0.222, 0.188, 0.0, 0.0),
                (1.010, 0.246, 0.205, -0.005, 0.0),
                (1.160, 0.272, 0.214, -0.002, 0.0),
                (1.250, 0.218, 0.185, 0.004, 0.0),
            ],
            sides=20,
            mat=mat_crimson,
        ),
        # Layered traveler's shoulder mantle
        add_lofted_rings(
            "Shoulder_Mantle",
            [
                (1.095, 0.326, 0.270, 0.014, 0.6),
                (1.175, 0.300, 0.250, 0.012, 0.3),
                (1.265, 0.210, 0.190, 0.008, 0.0),
            ],
            sides=20,
            mat=mat_crimson_trim,
            pleat_amp=0.018,
            pleat_count=6,
        ),
        # Golden trim around shoulder mantle edge
        add_lofted_rings(
            "Mantle_Trim",
            [
                (1.084, 0.332, 0.275, 0.014, 0.6),
                (1.106, 0.327, 0.271, 0.014, 0.6),
            ],
            sides=20,
            mat=mat_gold,
            pleat_amp=0.018,
            pleat_count=6,
        ),
        # Flowing curved fantasy back cape with golden lower trim
        create_flowing_cape("Back_Cape", mat_crimson, mat_gold),
        # Center ornamental golden-trimmed waist sash hugging the flared skirt cleanly
        add_beveled_box(
            "Front_Sash",
            loc=(0.0, -0.258, 0.665),
            rot=(math.radians(-16.5), 0, 0),
            scale=(0.098, 0.022, 0.375),
            mat=mat_crimson_trim,
            bevel=0.008,
        ),
        add_beveled_box(
            "Front_SashTrim",
            loc=(0.0, -0.312, 0.490),
            rot=(math.radians(-16.5), 0, 0),
            scale=(0.104, 0.026, 0.044),
            mat=mat_gold,
            bevel=0.006,
        ),
        # Contoured waist belt
        add_lofted_rings(
            "Waist_Belt",
            [
                (0.842, 0.246, 0.212, 0.004, 0.0),
                (0.892, 0.244, 0.210, 0.004, 0.0),
                (0.935, 0.238, 0.206, 0.004, 0.0),
            ],
            sides=20,
            mat=mat_belt,
        ),
        # Ornate beveled golden belt buckle + inner clasp + flanking studs
        add_beveled_box("Belt_Buckle", loc=(0, -0.216, 0.888), scale=(0.112, 0.038, 0.114), mat=mat_gold, bevel=0.010),
        add_beveled_box("Belt_BuckleInlay", loc=(0, -0.228, 0.888), scale=(0.056, 0.025, 0.060), mat=mat_leather, bevel=0.005),
        add_smooth_sphere("Belt_StudL", 1, 0.016, loc=(0.145, -0.185, 0.888), scale=(1.0, 0.6, 1.0), mat=mat_gold),
        add_smooth_sphere("Belt_StudR", 1, 0.016, loc=(-0.145, -0.185, 0.888), scale=(1.0, 0.6, 1.0), mat=mat_gold),
        # Adventurer's leather side pouch on right hip
        add_beveled_box("Hip_Pouch", loc=(-0.248, -0.055, 0.835), rot=(0, math.radians(10), math.radians(-14)), scale=(0.078, 0.112, 0.125), mat=mat_leather_mid, bevel=0.016),
        add_beveled_box("Hip_PouchClasp", loc=(-0.285, -0.055, 0.845), rot=(0, math.radians(10), math.radians(-14)), scale=(0.018, 0.030, 0.032), mat=mat_gold, bevel=0.004),
        # Heroic golden chest brooch with glowing spirit gem (cleanly above mantle gold trim!)
        add_smooth_cyl("Chest_Brooch", 16, 0.052, 0.028, loc=(0, -0.228, 1.198), rot=(math.pi / 2, 0, 0), mat=mat_gold),
        add_smooth_sphere("Chest_BroochGem", 2, 0.032, loc=(0, -0.242, 1.198), scale=(1.0, 0.55, 1.0), mat=mat_spirit_gem),
    ]
    body_obj = merge_with_pivot(body_parts, "Body", (0.0, 0.0, HIP_Z))

    # -----------------------------------------------------------------------
    # 3. "Head" (Smooth Sculpted Hood + Cowl Scarf + Shadow Face + Glowing Eyes)
    # -----------------------------------------------------------------------
    head_parts = [
        create_sculpted_hood("Warden_Hood", mat_crimson, mat_gold),
        # Thick wrapped cowl scarf around neck
        add_lofted_rings(
            "Neck_Scarf",
            [
                (1.215, 0.222, 0.210, 0.004, 0.0),
                (1.275, 0.234, 0.222, 0.002, 0.0),
                (1.345, 0.194, 0.186, 0.000, 0.0),
            ],
            sides=20,
            mat=mat_crimson,
        ),
        # Smooth dark mystic visage recessed inside hood
        add_smooth_sphere("Inner_Face_Dark", 2, 0.148, loc=(0, -0.022, 1.448), scale=(0.94, 0.92, 1.06), mat=mat_face_dark),
        # Crisp luminous almond spirit eyes
        add_smooth_sphere("Eye_R", 2, 0.027, loc=(-0.054, -0.150, 1.454), rot=(0, math.radians(-12), math.radians(10)), scale=(1.22, 0.36, 0.62), mat=mat_eye_glow),
        add_smooth_sphere("Eye_L", 2, 0.027, loc=(0.054, -0.150, 1.454), rot=(0, math.radians(12), math.radians(-10)), scale=(1.22, 0.36, 0.62), mat=mat_eye_glow),
    ]
    head_obj = merge_with_pivot(head_parts, "Head", (0.0, 0.0, NECK_Z))

    # -----------------------------------------------------------------------
    # 4. "Arm_L" (+X) & "Arm_R" (-X) — Smooth Sleeves + Pauldrons + Gauntlets + Hands
    # -----------------------------------------------------------------------
    arm_objs = {}
    for label, sign in (("L", 1.0), ("R", -1.0)):
        sx = sign * SHOULDER_X
        arm_parts = [
            # Curved layered bronze-trimmed shoulder pauldron
            add_smooth_sphere(
                f"Pauldron_{label}", 2, 0.108,
                loc=(sx + sign * 0.015, 0.0, SHOULDER_Z + 0.012),
                rot=(0, sign * math.radians(16), 0),
                scale=(1.08, 1.10, 0.78),
                mat=mat_leather_mid,
            ),
            add_smooth_cyl(
                f"Pauldron_Trim_{label}", 16, 0.105, 0.022,
                loc=(sx + sign * 0.024, 0.0, SHOULDER_Z - 0.030),
                rot=(0, sign * math.radians(16), 0),
                mat=mat_gold,
            ),
            # Smooth tapered cloth upper sleeve
            add_smooth_cone(
                f"Sleeve_{label}", 16, 0.068, 0.092, 0.22,
                loc=(sx + sign * 0.018, 0.0, SHOULDER_Z - 0.125),
                rot=(0, sign * math.radians(6), 0),
                mat=mat_crimson,
            ),
            # Folded leather gauntlet cuff + golden wrist band
            add_smooth_cone(
                f"Glove_Cuff_{label}", 16, 0.072, 0.092, 0.088,
                loc=(sx + sign * 0.028, 0.0, SHOULDER_Z - 0.245),
                rot=(0, sign * math.radians(6), 0),
                mat=mat_leather_mid,
            ),
            add_smooth_cyl(
                f"Gauntlet_Ring_{label}", 16, 0.080, 0.020,
                loc=(sx + sign * 0.031, -0.002, SHOULDER_Z - 0.278),
                rot=(0, sign * math.radians(6), 0),
                mat=mat_gold,
            ),
            # Armored forearm bracer
            add_smooth_cone(
                f"Forearm_{label}", 16, 0.056, 0.069, 0.165,
                loc=(sx + sign * 0.036, -0.008, SHOULDER_Z - 0.345),
                rot=(math.radians(-6), sign * math.radians(5), 0),
                mat=mat_leather,
            ),
            # Sculpted gloved palm + knuckle guard + thumb
            add_beveled_box(
                f"Hand_Palm_{label}",
                loc=(sx + sign * 0.040, -0.018, SHOULDER_Z - 0.452),
                scale=(0.078, 0.094, 0.104),
                mat=mat_leather,
                bevel=0.022,
            ),
            add_beveled_box(
                f"Hand_Knuckle_{label}",
                loc=(sx + sign * 0.055, -0.028, SHOULDER_Z - 0.455),
                scale=(0.044, 0.064, 0.032),
                mat=mat_gold,
                bevel=0.006,
            ),
            add_smooth_sphere(
                f"Hand_Thumb_{label}", 1, 0.030,
                loc=(sx + sign * 0.012, -0.055, SHOULDER_Z - 0.435),
                scale=(0.9, 1.3, 0.9),
                mat=mat_leather,
            ),
        ]
        arm_objs[label] = merge_with_pivot(arm_parts, f"Arm_{label}", (sx, 0.0, SHOULDER_Z))

    arm_l_obj = arm_objs["L"]
    arm_r_obj = arm_objs["R"]

    # -----------------------------------------------------------------------
    # 5. "Weapon" (Child of Arm_R), Origin strictly at HAND_R_POS!
    # -----------------------------------------------------------------------
    weapon_parts = create_hero_broadsword(*HAND_R_POS, mat_blade, mat_sword_gold, mat_sword_grip, mat_spirit_gem)
    weapon_obj = merge_with_pivot(weapon_parts, "Weapon", HAND_R_POS)

    # -----------------------------------------------------------------------
    # 6. "Leg_L" (+X) & "Leg_R" (-X) — Tailored Trousers + Knee Guards + Ranger Boots
    # -----------------------------------------------------------------------
    leg_objs = {}
    for label, sx in (("L", 0.135), ("R", -0.135)):
        leg_parts = [
            # Smooth upper thigh
            add_smooth_cone(f"Leg_Upper_{label}", 16, 0.082, 0.098, 0.27, loc=(sx, 0.005, 0.435), mat=mat_leather_mid),
            # Sleek beveled bronze boot buckle / shin crest sitting cleanly on boot cuff
            add_beveled_box(
                f"Knee_Guard_{label}",
                loc=(sx, -0.095, 0.285),
                scale=(0.064, 0.026, 0.068),
                mat=mat_gold,
                bevel=0.008,
            ),
            # Turned-down ranger boot cuff
            add_smooth_cone(f"Boot_Cuff_{label}", 16, 0.086, 0.106, 0.086, loc=(sx, 0.005, 0.295), mat=mat_leather_mid),
            # Contoured lower boot shaft
            add_smooth_cone(f"Boot_Shaft_{label}", 16, 0.078, 0.082, 0.185, loc=(sx, 0.004, 0.178), mat=mat_leather),
            # Rounded beveled boot foot resting cleanly on sole (z = 0.000)
            add_beveled_box(
                f"Boot_Sole_{label}",
                loc=(sx, -0.052, 0.018),
                scale=(0.138, 0.278, 0.036),
                mat=mat_face_dark,
                bevel=0.008,
            ),
            add_beveled_box(
                f"Boot_Foot_{label}",
                loc=(sx, -0.044, 0.064),
                scale=(0.132, 0.242, 0.082),
                mat=mat_leather,
                bevel=0.024,
            ),
            add_smooth_sphere(
                f"Boot_ToeCap_{label}", 2, 0.068,
                loc=(sx, -0.152, 0.052),
                scale=(0.98, 1.15, 0.66),
                mat=mat_leather_mid,
            ),
        ]
        leg_objs[label] = merge_with_pivot(leg_parts, f"Leg_{label}", (sx, 0.0, HIP_Z))

    leg_l_obj = leg_objs["L"]
    leg_r_obj = leg_objs["R"]

    # -----------------------------------------------------------------------
    # 7. Assemble Clean Articulated Hierarchy (Preserve exact joint Origins!)
    # -----------------------------------------------------------------------
    root_p = (0.0, 0.0, 0.0)
    body_p = (0.0, 0.0, HIP_Z)
    head_p = (0.0, 0.0, NECK_Z)
    arm_l_p = (SHOULDER_X, 0.0, SHOULDER_Z)
    arm_r_p = (-SHOULDER_X, 0.0, SHOULDER_Z)
    leg_l_p = (0.135, 0.0, HIP_Z)
    leg_r_p = (-0.135, 0.0, HIP_Z)

    parent_keep_world(body_obj, root, body_p, root_p)
    parent_keep_world(leg_l_obj, body_obj, leg_l_p, body_p)
    parent_keep_world(leg_r_obj, body_obj, leg_r_p, body_p)
    parent_keep_world(head_obj, body_obj, head_p, body_p)
    parent_keep_world(arm_l_obj, body_obj, arm_l_p, body_p)
    parent_keep_world(arm_r_obj, body_obj, arm_r_p, body_p)
    parent_keep_world(weapon_obj, arm_r_obj, HAND_R_POS, arm_r_p)

    bpy.context.view_layer.update()

    all_meshes = [body_obj, head_obj, arm_l_obj, arm_r_obj, weapon_obj, leg_l_obj, leg_r_obj]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    min_z = float("inf")
    max_z = float("-inf")
    total_tris = 0
    for o in [body_obj, head_obj, arm_l_obj, arm_r_obj, leg_l_obj, leg_r_obj]:
        for v in o.data.vertices:
            wz = (o.matrix_world @ v.co).z
            min_z = min(min_z, wz)
            max_z = max(max_z, wz)
    for o in all_meshes:
        total_tris += sum(len(p.vertices) - 2 for p in o.data.polygons)

    print(f"[Articulated Player] Height: {max_z - min_z:.4f}m (z: {min_z:.4f} -> {max_z:.4f}) | {total_tris} tris")
    for o in [root, *all_meshes]:
        pname = o.parent.name if o.parent else "SCENE"
        print(f"  {o.name:12s} parent={pname:10s} localPos={tuple(round(c, 3) for c in o.location)} scale={tuple(round(c, 2) for c in o.scale)}")

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f"[Articulated Player] Exported cleanly to: {OUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    build_articulated_player()
