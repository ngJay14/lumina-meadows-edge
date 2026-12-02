import bpy
import bmesh
import math
import os
import random
from mathutils import Vector, Euler, Matrix

OUT_DIR = "/Users/nguyen/Documents/Personal projects/3d-game/public/ui"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    return ((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92


def hex_to_rgba(hex_str):
    h = hex_str.lstrip("#")
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, 1.0)


def make_mat(name, color_hex, roughness=0.78, metallic=0.0, emission_hex=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission_hex and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = hex_to_rgba(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_flat(obj):
    if obj.type == "MESH" and obj.data:
        for poly in obj.data.polygons:
            poly.use_smooth = False


def add_beveled_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel_w=0.04, bevel_segs=1, mat=None, jitter=0.0, seed=1):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel_w > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_w,
            offset_type="OFFSET",
            segments=bevel_segs,
            profile=0.5,
            affect="EDGES",
        )
    if jitter > 0:
        rng = random.Random(seed)
        for v in bm.verts:
            v.co.x += rng.uniform(-jitter, jitter)
            v.co.y += rng.uniform(-jitter, jitter)
            v.co.z += rng.uniform(-jitter * 0.4, jitter * 0.4)
    if rot != (0, 0, 0):
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler(rot).to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_extruded_polygon(name, pts_2d, depth, z_center=0.0, bevel_w=0.03, mat=None):
    """Creates a front-facing (XY plane) extruded low-poly plate with beveled edges."""
    bm = bmesh.new()
    half_d = depth * 0.5
    front_verts = [bm.verts.new((x, y, z_center + half_d)) for (x, y) in pts_2d]
    back_verts = [bm.verts.new((x, y, z_center - half_d)) for (x, y) in pts_2d]
    bm.faces.new(front_verts)
    bm.faces.new(list(reversed(back_verts)))
    n = len(pts_2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([front_verts[i], back_verts[i], back_verts[j], front_verts[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel_w > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_w,
            offset_type="OFFSET",
            segments=1,
            profile=0.5,
            affect="EDGES",
        )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_rivet(name, loc, radius=0.075, height=0.06, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=6,
        radius1=radius,
        radius2=radius * 0.62,
        depth=height,
    )
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_leaf(name, loc, rot_z, scale=1.0, tilt_x=0.22, mat=None):
    """Stylized low-poly diamond leaf facing +Z."""
    bm = bmesh.new()
    w = 0.16 * scale
    l = 0.36 * scale
    t = 0.045 * scale
    # 6 vertices forming a crisp faceted diamond leaf
    v_base = bm.verts.new((0, 0, 0))
    v_tip = bm.verts.new((0, l, 0.03 * scale))
    v_l = bm.verts.new((-w, l * 0.45, -0.01 * scale))
    v_r = bm.verts.new((w, l * 0.45, -0.01 * scale))
    v_top = bm.verts.new((0, l * 0.45, t))
    v_bot = bm.verts.new((0, l * 0.45, -t * 0.7))

    bm.faces.new([v_base, v_r, v_top])
    bm.faces.new([v_base, v_top, v_l])
    bm.faces.new([v_top, v_r, v_tip])
    bm.faces.new([v_top, v_tip, v_l])
    bm.faces.new([v_base, v_bot, v_r])
    bm.faces.new([v_base, v_l, v_bot])
    bm.faces.new([v_bot, v_tip, v_r])
    bm.faces.new([v_bot, v_l, v_tip])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler((tilt_x, 0, rot_z)).to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_berry(name, loc, radius=0.055, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radius)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_vine_segment(name, p0, p1, radius=0.032, mat=None):
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = diff.length
    mid = (v0 + v1) * 0.5
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=5, radius1=radius, radius2=radius * 0.85, depth=length)
    quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=quat.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=mid)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def setup_studio_render(res_x, res_y, ortho_scale):
    scene = bpy.context.scene

    # Use Blender 5.2 EEVEE (fast, crisp flat-shaded bevel highlights & soft shadows)
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    # Vibrant stylized color transform (Standard preserves exact hex hues cleanly for UI!)
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.05

    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 32

    # Soft ambient world fill so dark wood never crushes to pure black
    world = bpy.data.worlds.new("UI_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_rgba("#38312A")
        bg.inputs["Strength"].default_value = 0.65

    # Orthographic Front Camera looking straight down -Z onto the XY plane
    cam_data = bpy.data.cameras.new("UI_Ortho_Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("UI_Ortho_Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    cam_obj.location = (0, 0, 12.0)
    cam_obj.rotation_euler = (0, 0, 0)
    scene.camera = cam_obj

    # Soft top-down key light (angled from above-front-left to catch top bevels cleanly!)
    def add_area_light(name, loc, rot_deg, energy, size_x, size_y, color_hex):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.shape = "RECTANGLE"
        ld.size = size_x
        ld.size_y = size_y
        ld.color = hex_to_rgba(color_hex)[:3]
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        return lo

    # Key light from top-front (warm meadow sunlight)
    add_area_light("Key_Top", (-1.8, 5.2, 7.5), (-34, -14, 0), 340, 6.0, 4.0, "#FFF3DC")
    # Soft front fill so center wood face has even readable tone
    add_area_light("Fill_Front", (0.8, -1.2, 9.0), (8, 6, 0), 145, 7.5, 6.0, "#F5E6D3")
    # Warm gold-amber rim light from bottom-right for subtle 3D separation
    add_area_light("Rim_Warm", (4.5, -4.5, 4.2), (38, 32, 0), 120, 4.0, 3.0, "#FFD89B")


def render_to(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"[RENDERED] {path}")


# =====================================================================
# 1. MAIN MENU BOARD (public/ui/menu_board.png) — 1280 x 1080
# =====================================================================
def build_and_render_menu_board():
    clear_scene()
    W, H = 8.4, 7.0  # ~ 1.2:1 landscape-friendly board matching 1280x1080
    setup_studio_render(1280, 1080, ortho_scale=9.25)

    # Rich Lumina materials
    mat_plank_1 = make_mat("Wood_Dark_1", "#231A14", roughness=0.84)
    mat_plank_2 = make_mat("Wood_Dark_2", "#281E17", roughness=0.82)
    mat_plank_3 = make_mat("Wood_Dark_3", "#1E1611", roughness=0.86)
    mat_frame_wood = make_mat("Frame_Oak", "#4B3321", roughness=0.76)
    mat_frame_stone = make_mat("Frame_Stone", "#5C635D", roughness=0.88)
    mat_moss = make_mat("Moss_Accent", "#487A3F", roughness=0.90)
    mat_bronze = make_mat("Bronze_Trim", "#D49B35", roughness=0.38, metallic=0.68, emission_hex="#E8A838", emission_strength=0.14)
    mat_gold_rivet = make_mat("Gold_Rivet", "#F2BE4F", roughness=0.30, metallic=0.78, emission_hex="#F59E0B", emission_strength=0.18)
    mat_leaf_dark = make_mat("Leaf_Dark", "#256433", roughness=0.78)
    mat_leaf_bright = make_mat("Leaf_Bright", "#3E9B4B", roughness=0.72)
    mat_vine = make_mat("Vine_Stem", "#2F5E28", roughness=0.84)
    mat_bud = make_mat("Glow_Bud", "#FDE047", roughness=0.35, emission_hex="#FACC15", emission_strength=1.2)

    # Dark backing slab behind plank seams so zero light leaks through gaps
    add_beveled_box("Board_Backing", (W - 0.5, H - 0.5, 0.22), loc=(0, 0, -0.14), bevel_w=0.04, mat=mat_plank_3)

    # Horizontal hand-hewn dark oak planks (slightly uneven widths & edges)
    plank_count = 9
    inner_w = W - 0.82
    inner_h = H - 0.82
    plank_h = inner_h / plank_count
    plank_mats = [mat_plank_1, mat_plank_2, mat_plank_3]
    rng = random.Random(42)

    for i in range(plank_count):
        cy = -inner_h * 0.5 + (i + 0.5) * plank_h
        # Slight hand-crafted variation in thickness & bevel
        w_var = inner_w + rng.uniform(-0.04, 0.04)
        h_var = plank_h - 0.032
        z_var = rng.uniform(-0.015, 0.015)
        add_beveled_box(
            f"Plank_{i}",
            (w_var, h_var, 0.20),
            loc=(rng.uniform(-0.02, 0.02), cy, z_var),
            bevel_w=0.032,
            mat=plank_mats[i % 3],
            jitter=0.008,
            seed=100 + i,
        )

    # Inner recessed warm bronze molding line separating wood face & thick outer border
    rim_t = 0.09
    add_beveled_box("InnerRim_Top", (inner_w + 0.14, rim_t, 0.16), loc=(0, inner_h * 0.5 + 0.03, 0.13), bevel_w=0.02, mat=mat_bronze)
    add_beveled_box("InnerRim_Bot", (inner_w + 0.14, rim_t, 0.16), loc=(0, -inner_h * 0.5 - 0.03, 0.13), bevel_w=0.02, mat=mat_bronze)
    add_beveled_box("InnerRim_L", (rim_t, inner_h + 0.14, 0.16), loc=(-inner_w * 0.5 - 0.03, 0, 0.13), bevel_w=0.02, mat=mat_bronze)
    add_beveled_box("InnerRim_R", (rim_t, inner_h + 0.14, 0.16), loc=(inner_w * 0.5 + 0.03, 0, 0.13), bevel_w=0.02, mat=mat_bronze)

    # Outer thick beveled handcrafted frame: segmented mossy stone & warm oak blocks
    frame_t = 0.44
    # Top & Bottom segmented oak/stone border beams
    top_segs = 5
    seg_w = (W - 0.4) / top_segs
    for side_y in (H * 0.5 - frame_t * 0.46, -H * 0.5 + frame_t * 0.46):
        for s in range(top_segs):
            sx = -(W - 0.4) * 0.5 + (s + 0.5) * seg_w
            is_stone = (s == 0 or s == top_segs - 1 or s == 2)
            add_beveled_box(
                f"FrameH_{side_y:.1f}_{s}",
                (seg_w - 0.03, frame_t + rng.uniform(-0.02, 0.03), 0.44),
                loc=(sx, side_y, 0.14),
                bevel_w=0.065,
                mat=mat_frame_stone if is_stone else mat_frame_wood,
                jitter=0.018,
                seed=200 + s + (10 if side_y > 0 else 0),
            )

    # Left & Right segmented oak/stone border beams
    side_segs = 4
    seg_h = (H - frame_t * 1.9) / side_segs
    for side_x in (-W * 0.5 + frame_t * 0.46, W * 0.5 - frame_t * 0.46):
        for s in range(side_segs):
            sy = -(H - frame_t * 1.9) * 0.5 + (s + 0.5) * seg_h
            is_stone = (s % 2 == 1)
            add_beveled_box(
                f"FrameV_{side_x:.1f}_{s}",
                (frame_t + rng.uniform(-0.02, 0.03), seg_h - 0.03, 0.44),
                loc=(side_x, sy, 0.14),
                bevel_w=0.065,
                mat=mat_frame_stone if is_stone else mat_frame_wood,
                jitter=0.018,
                seed=300 + s + (10 if side_x > 0 else 0),
            )

    # Subtle mossy patches hugging outer stone segments
    moss_spots = [
        (-W * 0.5 + 0.25, H * 0.5 - 0.95, (0.32, 0.55, 0.14)),
        (-W * 0.5 + 1.15, H * 0.5 - 0.22, (0.62, 0.28, 0.14)),
        (W * 0.5 - 0.24, -H * 0.5 + 0.95, (0.30, 0.58, 0.14)),
        (W * 0.5 - 1.25, -H * 0.5 + 0.22, (0.65, 0.26, 0.14)),
        (W * 0.5 - 0.22, H * 0.5 - 1.6, (0.24, 0.42, 0.12)),
    ]
    for idx, (mx, my, msz) in enumerate(moss_spots):
        add_beveled_box(f"Moss_{idx}", msz, loc=(mx, my, 0.34), bevel_w=0.05, mat=mat_moss, jitter=0.02, seed=400 + idx)

    # 4 Ornate Bronze/Gold L-Shaped Corner Brackets + Low-Poly Rivets
    corners = [(-1, 1), (1, 1), (-1, -1), (1, -1)]
    for ci, (sx, sy) in enumerate(corners):
        cx = sx * (W * 0.5 - 0.20)
        cy = sy * (H * 0.5 - 0.20)
        # Corner square cap
        add_beveled_box(f"CornerCap_{ci}", (0.64, 0.64, 0.22), loc=(cx, cy, 0.36), bevel_w=0.055, mat=mat_bronze)
        # Horizontal arm
        add_beveled_box(f"CornerArmH_{ci}", (0.85, 0.34, 0.16), loc=(cx - sx * 0.56, cy + sy * 0.04, 0.35), bevel_w=0.04, mat=mat_bronze)
        # Vertical arm
        add_beveled_box(f"CornerArmV_{ci}", (0.34, 0.85, 0.16), loc=(cx + sx * 0.04, cy - sy * 0.56, 0.35), bevel_w=0.04, mat=mat_bronze)
        # 3 Raised Gold Rivets per corner
        add_rivet(f"Rivet_C_{ci}", (cx, cy, 0.49), radius=0.085, height=0.08, mat=mat_gold_rivet)
        add_rivet(f"Rivet_H_{ci}", (cx - sx * 0.78, cy + sy * 0.04, 0.45), radius=0.062, height=0.06, mat=mat_gold_rivet)
        add_rivet(f"Rivet_V_{ci}", (cx + sx * 0.04, cy - sy * 0.78, 0.45), radius=0.062, height=0.06, mat=mat_gold_rivet)

    # Stylized Low-Poly Vines & Leaves on TOP-LEFT and BOTTOM-RIGHT corners
    # Top-Left cluster
    tl_x, tl_y = -W * 0.5 + 0.18, H * 0.5 - 0.18
    add_vine_segment("Vine_TL_1", (tl_x + 0.05, tl_y - 0.10, 0.46), (tl_x + 0.95, tl_y + 0.02, 0.48), 0.036, mat_vine)
    add_vine_segment("Vine_TL_2", (tl_x + 0.95, tl_y + 0.02, 0.48), (tl_x + 1.65, tl_y - 0.18, 0.46), 0.028, mat_vine)
    add_vine_segment("Vine_TL_3", (tl_x + 0.05, tl_y - 0.10, 0.46), (tl_x - 0.02, tl_y - 1.15, 0.47), 0.034, mat_vine)
    add_vine_segment("Vine_TL_4", (tl_x - 0.02, tl_y - 1.15, 0.47), (tl_x + 0.18, tl_y - 1.85, 0.44), 0.026, mat_vine)

    tl_leaves = [
        ((tl_x + 0.35, tl_y + 0.08, 0.50), -0.35, 1.35, mat_leaf_bright),
        ((tl_x + 0.78, tl_y - 0.05, 0.51), -1.85, 1.15, mat_leaf_dark),
        ((tl_x + 1.25, tl_y + 0.06, 0.50), -0.55, 1.10, mat_leaf_bright),
        ((tl_x + 1.60, tl_y - 0.16, 0.48), -1.25, 0.92, mat_leaf_dark),
        ((tl_x - 0.12, tl_y - 0.48, 0.51), 1.05, 1.25, mat_leaf_dark),
        ((tl_x + 0.12, tl_y - 0.95, 0.50), -1.45, 1.15, mat_leaf_bright),
        ((tl_x - 0.06, tl_y - 1.48, 0.49), 1.35, 1.00, mat_leaf_bright),
        ((tl_x + 0.18, tl_y - 1.82, 0.46), -2.45, 0.85, mat_leaf_dark),
    ]
    for idx, (pos, rz, sc, lmat) in enumerate(tl_leaves):
        add_leaf(f"Leaf_TL_{idx}", pos, rz, sc, mat=lmat)
    add_berry("Bud_TL_1", (tl_x + 0.55, tl_y + 0.02, 0.54), 0.062, mat_bud)
    add_berry("Bud_TL_2", (tl_x + 0.05, tl_y - 0.72, 0.54), 0.055, mat_bud)

    # Bottom-Right cluster
    br_x, br_y = W * 0.5 - 0.18, -H * 0.5 + 0.18
    add_vine_segment("Vine_BR_1", (br_x - 0.05, br_y + 0.10, 0.46), (br_x - 0.95, br_y - 0.04, 0.48), 0.036, mat_vine)
    add_vine_segment("Vine_BR_2", (br_x - 0.95, br_y - 0.04, 0.48), (br_x - 1.72, br_y + 0.16, 0.45), 0.028, mat_vine)
    add_vine_segment("Vine_BR_3", (br_x - 0.05, br_y + 0.10, 0.46), (br_x + 0.02, br_y + 1.15, 0.47), 0.034, mat_vine)
    add_vine_segment("Vine_BR_4", (br_x + 0.02, br_y + 1.15, 0.47), (br_x - 0.16, br_y + 1.82, 0.44), 0.025, mat_vine)

    br_leaves = [
        ((br_x - 0.38, br_y - 0.08, 0.50), 2.75, 1.32, mat_leaf_bright),
        ((br_x - 0.82, br_y + 0.06, 0.51), 1.15, 1.15, mat_leaf_dark),
        ((br_x - 1.32, br_y - 0.04, 0.50), 2.55, 1.08, mat_leaf_bright),
        ((br_x - 1.68, br_y + 0.15, 0.48), 1.85, 0.90, mat_leaf_dark),
        ((br_x + 0.12, br_y + 0.48, 0.51), -2.05, 1.22, mat_leaf_dark),
        ((br_x - 0.12, br_y + 0.98, 0.50), 1.55, 1.12, mat_leaf_bright),
        ((br_x + 0.06, br_y + 1.48, 0.49), -1.75, 0.96, mat_leaf_bright),
        ((br_x - 0.16, br_y + 1.80, 0.46), 0.72, 0.82, mat_leaf_dark),
    ]
    for idx, (pos, rz, sc, lmat) in enumerate(br_leaves):
        add_leaf(f"Leaf_BR_{idx}", pos, rz, sc, mat=lmat)
    add_berry("Bud_BR_1", (br_x - 0.58, br_y - 0.02, 0.54), 0.062, mat_bud)
    add_berry("Bud_BR_2", (br_x - 0.04, br_y + 0.74, 0.54), 0.055, mat_bud)

    render_to("menu_board.png")


# =====================================================================
# 2. TITLE BANNER (public/ui/title_banner.png) — 1200 x 300
# Swallowtail carved oak ribbon banner with antique gold rim (#E8A838)
# =====================================================================
def build_and_render_title_banner():
    clear_scene()
    setup_studio_render(1200, 300, ortho_scale=9.6)

    mat_wood_deep = make_mat("Banner_Wood", "#2B1C12", roughness=0.78)
    mat_wood_tail = make_mat("Banner_Tail", "#3C2617", roughness=0.80)
    mat_gold = make_mat("Banner_Gold", "#E8A838", roughness=0.34, metallic=0.72, emission_hex="#F59E0B", emission_strength=0.18)
    mat_rivet = make_mat("Banner_Rivet", "#FDE047", roughness=0.28, metallic=0.82, emission_hex="#FACC15", emission_strength=0.22)
    mat_leaf = make_mat("Banner_Leaf", "#348C42", roughness=0.75)

    # Outer gold swallowtail backing frame
    tail_outer = [
        (-4.55, 0.84),
        (4.55, 0.84),
        (4.02, 0.0),
        (4.55, -0.84),
        (-4.55, -0.84),
        (-4.02, 0.0),
    ]
    add_extruded_polygon("Tail_Gold_Rim", tail_outer, depth=0.22, z_center=0.0, bevel_w=0.04, mat=mat_gold)

    # Inner dark-oak swallowtail wings
    tail_inner = [
        (-4.35, 0.70),
        (4.35, 0.70),
        (3.86, 0.0),
        (4.35, -0.70),
        (-4.35, -0.70),
        (-3.86, 0.0),
    ]
    add_extruded_polygon("Tail_Wood_Fill", tail_inner, depth=0.24, z_center=0.06, bevel_w=0.03, mat=mat_wood_tail)

    # Raised center carved medallion / nameplate slab with chamfered corners
    cw, ch, cut = 3.55, 0.94, 0.24
    center_gold = [
        (-cw + cut, ch),
        (cw - cut, ch),
        (cw, ch - cut),
        (cw, -ch + cut),
        (cw - cut, -ch),
        (-cw + cut, -ch),
        (-cw, -ch + cut),
        (-cw, ch - cut),
    ]
    add_extruded_polygon("Center_Gold_Frame", center_gold, depth=0.28, z_center=0.18, bevel_w=0.045, mat=mat_gold)

    iw, ih, icut = cw - 0.15, ch - 0.15, 0.20
    center_wood = [
        (-iw + icut, ih),
        (iw - icut, ih),
        (iw, ih - icut),
        (iw, -ih + icut),
        (iw - icut, -ih),
        (-iw + icut, -ih),
        (-iw, -ih + icut),
        (-iw, ih - icut),
    ]
    add_extruded_polygon("Center_Wood_Face", center_wood, depth=0.28, z_center=0.25, bevel_w=0.03, mat=mat_wood_deep)

    # Decorative gold diamond crest at top center + 4 corner studs
    crest = [(0, 1.18), (0.34, 0.94), (0, 0.72), (-0.34, 0.94)]
    add_extruded_polygon("Top_Crest", crest, depth=0.16, z_center=0.38, bevel_w=0.03, mat=mat_gold)
    add_rivet("Crest_Gem", (0, 0.94, 0.48), radius=0.09, height=0.08, mat=mat_rivet)

    for sx in (-1, 1):
        add_rivet(f"Banner_Riv_T_{sx}", (sx * 3.16, 0.56, 0.42), radius=0.068, height=0.06, mat=mat_rivet)
        add_rivet(f"Banner_Riv_B_{sx}", (sx * 3.16, -0.56, 0.42), radius=0.068, height=0.06, mat=mat_rivet)
        # Small stylized leaves framing banner shoulders
        add_leaf(f"Banner_Leaf_{sx}", (sx * 3.56, 0.62, 0.36), -sx * 0.75, scale=0.88, mat=mat_leaf)

    render_to("title_banner.png")


# =====================================================================
# 3. PRIMARY BUTTONS (btn_primary.png & btn_pvp.png) — 960 x 210
# Chamfered low-poly beveled plaque with 2 end rivets
# =====================================================================
def build_and_render_button(filename, face_hex, rim_hex, rivet_hex, emission_hex, emission_str):
    clear_scene()
    setup_studio_render(960, 210, ortho_scale=8.4)

    mat_rim = make_mat("Btn_Rim", rim_hex, roughness=0.36, metallic=0.68, emission_hex=emission_hex, emission_strength=emission_str)
    mat_face = make_mat("Btn_Face", face_hex, roughness=0.48, metallic=0.18, emission_hex=emission_hex, emission_strength=emission_str * 0.8)
    mat_rivet = make_mat("Btn_Rivet", rivet_hex, roughness=0.25, metallic=0.82, emission_hex=rivet_hex, emission_strength=0.18)

    w, h, cut = 3.98, 0.80, 0.24
    outer = [
        (-w + cut, h),
        (w - cut, h),
        (w, h - cut),
        (w, -h + cut),
        (w - cut, -h),
        (-w + cut, -h),
        (-w, -h + cut),
        (-w, h - cut),
    ]
    add_extruded_polygon("Btn_Outer_Rim", outer, depth=0.32, z_center=0.0, bevel_w=0.06, mat=mat_rim)

    iw, ih, icut = w - 0.14, h - 0.13, 0.18
    inner = [
        (-iw + icut, ih),
        (iw - icut, ih),
        (iw, ih - icut),
        (iw, -ih + icut),
        (iw - icut, -ih),
        (-iw + icut, -ih),
        (-iw, -ih + icut),
        (-iw, ih - icut),
    ]
    add_extruded_polygon("Btn_Inner_Face", inner, depth=0.28, z_center=0.09, bevel_w=0.055, mat=mat_face)

    # Subtle carved bronze end-caps & 2 raised low-poly rivets at both ends
    for sx in (-1, 1):
        add_beveled_box(f"Btn_Cap_{sx}", (0.30, 0.64, 0.12), loc=(sx * (w - 0.42), 0, 0.22), bevel_w=0.03, mat=mat_rim)
        add_rivet(f"Btn_Riv_{sx}", (sx * (w - 0.42), 0, 0.30), radius=0.09, height=0.07, mat=mat_rivet)

    render_to(filename)


# =====================================================================
# 4. TAB PILLS (tab_pill.png & tab_pill_active.png) — 520 x 140
# Compact low-poly beveled stone/oak pill plaques
# =====================================================================
def build_and_render_tab_pill(filename, face_hex, rim_hex, rivet_hex, active=False):
    clear_scene()
    setup_studio_render(520, 140, ortho_scale=6.4)

    mat_rim = make_mat(
        "Tab_Rim",
        rim_hex,
        roughness=0.38 if active else 0.72,
        metallic=0.65 if active else 0.28,
        emission_hex=rim_hex if active else None,
        emission_strength=0.22 if active else 0.0,
    )
    mat_face = make_mat(
        "Tab_Face",
        face_hex,
        roughness=0.50 if active else 0.82,
        metallic=0.14 if active else 0.05,
        emission_hex=face_hex if active else None,
        emission_strength=0.12 if active else 0.0,
    )
    mat_rivet = make_mat("Tab_Rivet", rivet_hex, roughness=0.32, metallic=0.75)

    w, h, cut = 2.98, 0.72, 0.34
    outer = [
        (-w + cut, h),
        (w - cut, h),
        (w, h - cut),
        (w, -h + cut),
        (w - cut, -h),
        (-w + cut, -h),
        (-w, -h + cut),
        (-w, h - cut),
    ]
    add_extruded_polygon("Tab_Outer", outer, depth=0.28, z_center=0.0, bevel_w=0.055, mat=mat_rim)

    iw, ih, icut = w - 0.13, h - 0.12, 0.26
    inner = [
        (-iw + icut, ih),
        (iw - icut, ih),
        (iw, ih - icut),
        (iw, -ih + icut),
        (iw - icut, -ih),
        (-iw + icut, -ih),
        (-iw, -ih + icut),
        (-iw, ih - icut),
    ]
    add_extruded_polygon("Tab_Inner", inner, depth=0.26, z_center=0.07, bevel_w=0.045, mat=mat_face)

    # Small end rivets
    for sx in (-1, 1):
        add_rivet(f"Tab_Riv_{sx}", (sx * (w - 0.38), 0, 0.23), radius=0.068, height=0.055, mat=mat_rivet)

    render_to(filename)


if __name__ == "__main__":
    build_and_render_menu_board()
    build_and_render_title_banner()
    build_and_render_button("btn_primary.png", "#E08E0B", "#F6C453", "#FFF3B0", "#F59E0B", 0.18)
    build_and_render_button("btn_pvp.png", "#8B245C", "#E8A838", "#FDE047", "#D946EF", 0.16)
    build_and_render_tab_pill("tab_pill.png", "#33261E", "#5A483A", "#9E825E", active=False)
    build_and_render_tab_pill("tab_pill_active.png", "#D98A16", "#F7CA59", "#FEF08A", active=True)
    print("ALL 6 STYLIZED LOW-POLY UI PNG ASSETS RENDERED SUCCESSFULLY!")
