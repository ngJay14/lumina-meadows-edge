"""
Lumina: Meadow's Edge — High-Craft Stylized Blender 5.2 Open World Asset Builder
Replaces the 6 Open World GLBs with detailed, smoothly shaded, beveled stylized meshes
optimized for both Desktop & Mobile GPUs (clean vertex budgets, smooth-by-angle normals):

  1. public/models/teleport_portal.glb      (keeps Portal_Ring & Portal_Vortex pivots + Rune/Vortex mats)
  2. public/models/prop_oak_tree.glb        (gnarled root trunk + sculpted layered Ghibli canopy)
  3. public/models/prop_ruin_arch.glb       (fluted temple columns + beveled voussoir stone arch + moss/vines)
  4. public/models/prop_mushroom_cluster.glb (curved stems + glowing gills + spotted domed caps + mossy tuft)
  5. public/models/prop_flower_bush.glb     (smooth multi-lobe shrub + sculpted 5-petal wildflowers)
  6. public/models/prop_mountain_ridge.glb  (layered alpine crags + snow-dusted peaks + mossy foothills)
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
    roughness: float = 0.80,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
    double_sided: bool = False,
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


def apply_bevel_and_autosmooth(obj, bevel_width: float = 0.025, segments: int = 2, split_deg: float = 42.0):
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


def smooth_organic_displace(obj, amp: float = 0.08, freq: float = 2.4, seed: int = 1, z_flatten: float = 1.0):
    """Smooth continuous sinusoidal multi-octave displacement (watertight, zero jagged spikes!)."""
    rng = random.Random(seed)
    p1 = (rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28))
    p2 = (rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28))
    mesh = obj.data
    for v in mesh.vertices:
        co = v.co
        n1 = (
            math.sin(co.x * freq + p1[0]) * math.cos(co.y * freq + p1[1])
            + math.sin(co.z * freq * 1.15 + p1[2]) * 0.65
        )
        n2 = (
            math.cos(co.x * freq * 2.1 + p2[0]) * math.sin(co.z * freq * 1.9 + p2[2])
            + math.sin(co.y * freq * 2.3 + p2[1]) * 0.5
        ) * 0.35
        d = (n1 + n2) * amp
        radial = co.normalized() if co.length > 1e-5 else Vector((0, 0, 1))
        v.co = Vector((co.x + radial.x * d, co.y + radial.y * d, (co.z + radial.z * d) * z_flatten))
    mesh.update()
    set_smooth(obj, True)
    return obj


def add_tube_along_curve(
    name: str,
    points: list[tuple[float, float, float, float]],
    sides: int = 12,
    mat=None,
    cap_bottom: bool = True,
    cap_top: bool = True,
    twist_rad: float = 0.0,
    bark_ridge_amp: float = 0.0,
    bark_ridges: int = 5,
):
    """Build a smooth lofted organic tube from (x, y, z, radius) control rings."""
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    rings = []
    n_pts = len(points)
    for i, (px, py, pz, r) in enumerate(points):
        t = i / max(1, n_pts - 1)
        center = Vector((px, py, pz))
        if i == 0:
            tangent = (Vector(points[1][:3]) - center).normalized()
        elif i == n_pts - 1:
            tangent = (center - Vector(points[i - 1][:3])).normalized()
        else:
            tangent = (Vector(points[i + 1][:3]) - Vector(points[i - 1][:3])).normalized()
        if tangent.length < 1e-5:
            tangent = Vector((0, 0, 1))
        ref = Vector((1, 0, 0)) if abs(tangent.z) > 0.92 else Vector((0, 0, 1))
        u_ax = tangent.cross(ref).normalized()
        v_ax = tangent.cross(u_ax).normalized()

        ring = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0 + t * twist_rad
            ridge = 1.0 + bark_ridge_amp * math.sin(ang * bark_ridges + t * 2.2) * (1.0 - t * 0.5)
            rr = r * ridge
            pos = center + (u_ax * math.cos(ang) + v_ax * math.sin(ang)) * rr
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_bottom and len(rings) > 0:
        bm.faces.new(tuple(reversed(rings[0])))
    if cap_top and len(rings) > 0:
        bm.faces.new(tuple(rings[-1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        set_mat(obj, mat)
    set_smooth(obj, True)
    return obj


def join_objects(objs, target_name: str, pivot_world: tuple[float, float, float] = (0.0, 0.0, 0.0)):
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
    if pivot_world != (0.0, 0.0, 0.0):
        p = Vector(pivot_world)
        for v in joined.data.vertices:
            v.co -= p
        joined.data.update()
        joined.location = p
    else:
        joined.location = (0.0, 0.0, 0.0)
    joined.rotation_euler = (0.0, 0.0, 0.0)
    joined.scale = (1.0, 1.0, 1.0)
    return joined


def export_glb(filename: str):
    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    tris = sum(
        sum(len(p.vertices) - 2 for p in o.data.polygons)
        for o in bpy.context.scene.objects
        if o.type == "MESH" and o.data
    )
    print(f"[Blender OpenWorld] Exported {filename:28s} | {size_kb:6.1f} KB | {tris:5d} tris")


# ============================================================================
# 1. teleport_portal.glb — Ancient Sanctum Stargate + Rotating Rune Ring + Vortex
# ============================================================================
def build_teleport_portal():
    clear_scene()
    mat_stone_dark = make_mat("Mat_Portal_StoneDark", "#3B4252", roughness=0.84, metallic=0.05)
    mat_stone_mid = make_mat("Mat_Portal_Stone", "#5E6B7E", roughness=0.78, metallic=0.04)
    mat_stone_trim = make_mat("Mat_Portal_TrimGold", "#C89D54", roughness=0.40, metallic=0.72)
    mat_moss = make_mat("Mat_Portal_Moss", "#4C8C3A", roughness=0.88)
    # Material names MUST contain 'Rune' and 'Vortex' for dynamic Sanctum tinting in InteractiveWorldEntities.tsx!
    mat_rune = make_mat(
        "Mat_Portal_Rune", "#38BDF8", roughness=0.22, metallic=0.2, emission_hex="#38BDF8", emission_strength=2.2
    )
    mat_vortex = make_mat(
        "Mat_Portal_Vortex",
        "#7DD3FC",
        roughness=0.12,
        metallic=0.0,
        emission_hex="#38BDF8",
        emission_strength=1.9,
        alpha=0.72,
        double_sided=True,
    )

    static_parts = []

    # Stepped octagonal beveled dais (base strictly at z = 0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=2.05, depth=0.22, location=(0, 0, 0.11), rotation=(0, 0, math.pi / 8))
    base1 = bpy.context.active_object
    set_mat(base1, mat_stone_dark)
    apply_bevel_and_autosmooth(base1, 0.04, 2, 42)
    static_parts.append(base1)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=1.64, depth=0.18, location=(0, 0, 0.30), rotation=(0, 0, math.pi / 8))
    base2 = bpy.context.active_object
    set_mat(base2, mat_stone_mid)
    apply_bevel_and_autosmooth(base2, 0.035, 2, 42)
    static_parts.append(base2)

    # Golden inlaid ring on dais floor
    bpy.ops.mesh.primitive_torus_add(
        major_radius=1.32, minor_radius=0.045, major_segments=24, minor_segments=8, location=(0, 0, 0.39)
    )
    inlay = bpy.context.active_object
    set_mat(inlay, mat_stone_trim)
    set_smooth(inlay, True)
    static_parts.append(inlay)

    # Glowing floor sigil ring inside dais
    bpy.ops.mesh.primitive_torus_add(
        major_radius=1.08, minor_radius=0.025, major_segments=24, minor_segments=8, location=(0, 0, 0.40)
    )
    floor_rune = bpy.context.active_object
    set_mat(floor_rune, mat_rune)
    set_smooth(floor_rune, True)
    static_parts.append(floor_rune)

    # Twin sculpted beveled stone monoliths flanking the ring (x = ±1.26)
    for sign in (-1.0, 1.0):
        # Plinth foot
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sign * 1.24, 0, 0.56))
        foot = bpy.context.active_object
        foot.scale = (0.64, 0.66, 0.36)
        set_mat(foot, mat_stone_dark)
        apply_bevel_and_autosmooth(foot, 0.035, 2, 42)
        static_parts.append(foot)

        # Tapered pillar shaft (slightly leaning inward like ancient shrine gate)
        bpy.ops.mesh.primitive_cone_add(
            vertices=8, radius1=0.30, radius2=0.24, depth=2.30,
            location=(sign * 1.20, 0, 1.82), rotation=(0, sign * math.radians(4.5), math.pi / 8)
        )
        shaft = bpy.context.active_object
        set_mat(shaft, mat_stone_mid)
        apply_bevel_and_autosmooth(shaft, 0.025, 2, 44)
        static_parts.append(shaft)

        # Bronze collar bands around each pillar
        for bz, br in ((1.02, 0.31), (2.42, 0.27)):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=16, radius=br, depth=0.10,
                location=(sign * (1.23 - (bz - 1.0) * 0.045), 0, bz),
                rotation=(0, sign * math.radians(4.5), 0)
            )
            band = bpy.context.active_object
            set_mat(band, mat_stone_trim)
            apply_bevel_and_autosmooth(band, 0.015, 1, 45)
            static_parts.append(band)

        # Recessed glowing vertical rune strips on front & back of pillar
        for y_side in (-0.23, 0.23):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sign * 1.20, y_side, 1.75))
            strip = bpy.context.active_object
            strip.scale = (0.06, 0.05, 1.12)
            strip.rotation_euler = (0, sign * math.radians(4.5), 0)
            set_mat(strip, mat_rune)
            apply_bevel_and_autosmooth(strip, 0.01, 1, 45)
            static_parts.append(strip)

        # Pillar capital cap
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sign * 1.12, 0, 3.04))
        cap = bpy.context.active_object
        cap.scale = (0.58, 0.58, 0.22)
        set_mat(cap, mat_stone_dark)
        apply_bevel_and_autosmooth(cap, 0.03, 2, 42)
        static_parts.append(cap)

    # Sculpted curved stone outer arch segments crowning the portal (center z = 1.85, r = 1.30)
    arch_center_z = 1.88
    arch_r = 1.32
    for idx in range(7):
        ang = math.radians(28 + idx * 20.6)  # ~28° -> ~152°
        ax = math.cos(ang) * arch_r
        az = arch_center_z + math.sin(ang) * arch_r
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ax, 0, az))
        block = bpy.context.active_object
        is_key = idx == 3
        block.scale = (0.48 if is_key else 0.44, 0.56 if is_key else 0.48, 0.50 if is_key else 0.36)
        block.rotation_euler = (0, -(ang - math.pi / 2), 0)
        set_mat(block, mat_stone_dark if idx % 2 == 0 else mat_stone_mid)
        apply_bevel_and_autosmooth(block, 0.03, 2, 42)
        static_parts.append(block)

    # Floating Crown Crystal at top of arch
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.20, radius2=0.0, depth=0.38, location=(0, 0, 3.68))
    c_top = bpy.context.active_object
    set_mat(c_top, mat_rune)
    apply_bevel_and_autosmooth(c_top, 0.01, 1, 30)
    static_parts.append(c_top)

    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.20, radius2=0.0, depth=0.28, location=(0, 0, 3.35), rotation=(math.pi, 0, 0))
    c_bot = bpy.context.active_object
    set_mat(c_bot, mat_rune)
    apply_bevel_and_autosmooth(c_bot, 0.01, 1, 30)
    static_parts.append(c_bot)

    # Organic smooth moss cushions around base stones
    for mx, my, mz, sr, seed in (
        (-1.42, 0.28, 0.38, 0.28, 11),
        (1.38, -0.24, 0.36, 0.25, 23),
        (-1.02, -0.45, 0.35, 0.20, 37),
        (1.18, 0.40, 0.40, 0.22, 41),
    ):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=sr, location=(mx, my, mz))
        moss = bpy.context.active_object
        moss.scale = (1.25, 1.05, 0.52)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        smooth_organic_displace(moss, amp=0.035, freq=4.5, seed=seed)
        set_mat(moss, mat_moss)
        static_parts.append(moss)

    join_objects(static_parts, "Portal_Frame", (0.0, 0.0, 0.0))

    # ------------------------------------------------------------------------
    # Animated Node 1: "Portal_Ring" pivoted at (0, 0, 1.85) in Blender Z-up
    # Lies in XZ plane (facing -Y/+Y => facing +Z/-Z in Three.js) so Three.js rotation.z spins cleanly!
    # ------------------------------------------------------------------------
    ring_pivot = (0.0, 0.0, 1.85)
    ring_parts = []
    bpy.ops.mesh.primitive_torus_add(
        major_radius=1.00, minor_radius=0.055, major_segments=28, minor_segments=10,
        location=ring_pivot, rotation=(math.pi / 2, 0, 0)
    )
    torus_main = bpy.context.active_object
    set_mat(torus_main, mat_rune)
    set_smooth(torus_main, True)
    ring_parts.append(torus_main)

    bpy.ops.mesh.primitive_torus_add(
        major_radius=1.08, minor_radius=0.028, major_segments=28, minor_segments=8,
        location=ring_pivot, rotation=(math.pi / 2, 0, 0)
    )
    torus_gold = bpy.context.active_object
    set_mat(torus_gold, mat_stone_trim)
    set_smooth(torus_gold, True)
    ring_parts.append(torus_gold)

    # 8 floating rune diamond nodes orbiting the ring
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        rx = math.cos(ang) * 0.98
        rz = ring_pivot[2] + math.sin(ang) * 0.98
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(rx, 0, rz))
        node = bpy.context.active_object
        node.scale = (0.14, 0.08, 0.14)
        node.rotation_euler = (0, -ang + math.pi / 4, 0)
        set_mat(node, mat_rune if i % 2 == 0 else mat_stone_trim)
        apply_bevel_and_autosmooth(node, 0.012, 1, 45)
        ring_parts.append(node)

    join_objects(ring_parts, "Portal_Ring", ring_pivot)

    # ------------------------------------------------------------------------
    # Animated Node 2: "Portal_Vortex" pivoted at (0, 0, 1.85)
    # ------------------------------------------------------------------------
    vortex_parts = []
    # Main swirling translucent energy disc (with gentle spiral z-wave in XZ plane)
    mesh_v = bpy.data.meshes.new("Vortex_Disc_Mesh")
    obj_v = bpy.data.objects.new("Vortex_Disc", mesh_v)
    bpy.context.collection.objects.link(obj_v)
    bm = bmesh.new()
    segs = 24
    rings_r = [0.0, 0.24, 0.52, 0.78, 0.95]
    center_v = bm.verts.new((0.0, 0.0, ring_pivot[2]))
    ring_vs = []
    for ri, r in enumerate(rings_r[1:]):
        rv = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            wave_y = math.sin(ang * 3.0 + ri * 1.1) * 0.045 * (1.0 - r * 0.65)
            rv.append(bm.verts.new((math.cos(ang) * r, wave_y, ring_pivot[2] + math.sin(ang) * r)))
        ring_vs.append(rv)
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_v, ring_vs[0][s], ring_vs[0][sn]))
    for ri in range(len(ring_vs) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ring_vs[ri][s], ring_vs[ri + 1][s], ring_vs[ri + 1][sn], ring_vs[ri][sn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh_v)
    bm.free()
    set_mat(obj_v, mat_vortex)
    set_smooth(obj_v, True)
    vortex_parts.append(obj_v)

    # 3 spiral luminous energy ribbons inside the portal
    for arm in range(3):
        base_ang = (arm / 3.0) * math.pi * 2.0
        pts = []
        for k in range(10):
            t = k / 9.0
            r = 0.14 + t * 0.76
            a = base_ang + t * 2.15
            rad = 0.045 * math.sin(t * math.pi) + 0.012
            pts.append((math.cos(a) * r, math.sin(t * math.pi) * 0.055, ring_pivot[2] + math.sin(a) * r, rad))
        ribbon = add_tube_along_curve(f"Vortex_Spiral_{arm}", pts, sides=6, mat=mat_rune)
        vortex_parts.append(ribbon)

    join_objects(vortex_parts, "Portal_Vortex", ring_pivot)
    export_glb("teleport_portal.glb")


# ============================================================================
# 2. prop_oak_tree.glb — Gnarled Ancient Oak + Sculpted Smooth Ghibli Canopy
# ============================================================================
def build_oak_tree():
    clear_scene()
    mat_bark = make_mat("Mat_Oak_Bark", "#6A4528", roughness=0.90)
    mat_bark_dark = make_mat("Mat_Oak_BarkDark", "#4E321C", roughness=0.93)
    mat_leaf_deep = make_mat("Mat_Oak_LeafDark", "#255E43", roughness=0.84)
    mat_leaf_mid = make_mat("Mat_Oak_LeafMid", "#3E8B5C", roughness=0.80)
    mat_leaf_sun = make_mat("Mat_Oak_LeafTop", "#72B862", roughness=0.76)
    mat_leaf_gold = make_mat("Mat_Oak_LeafHighlight", "#9AD064", roughness=0.74)

    parts = []

    # Main gnarled twisting trunk (z = 0.0 -> 2.85)
    trunk = add_tube_along_curve(
        "Oak_Trunk",
        [
            (0.00, 0.00, -0.05, 0.56),
            (0.02, 0.01, 0.35, 0.43),
            (-0.04, 0.03, 0.95, 0.36),
            (-0.02, -0.02, 1.65, 0.31),
            (0.04, 0.02, 2.35, 0.27),
            (0.06, 0.01, 2.90, 0.19),
        ],
        sides=12,
        mat=mat_bark,
        twist_rad=0.65,
        bark_ridge_amp=0.11,
        bark_ridges=6,
    )
    parts.append(trunk)

    # 5 flared organic roots gripping the meadow ground
    for i in range(5):
        ang = (i / 5.0) * math.pi * 2.0 + 0.3
        ca, sa = math.cos(ang), math.sin(ang)
        root = add_tube_along_curve(
            f"Oak_Root_{i}",
            [
                (ca * 0.24, sa * 0.24, 0.52, 0.17),
                (ca * 0.50, sa * 0.50, 0.24, 0.14),
                (ca * 0.78, sa * 0.78, 0.06, 0.09),
                (ca * 0.96, sa * 0.96, -0.04, 0.045),
            ],
            sides=8,
            mat=mat_bark_dark,
        )
        parts.append(root)

    # 4 sweeping primary boughs supporting the broad canopy
    bough_specs = [
        [(0.0, 0.0, 2.05, 0.22), (-0.48, 0.22, 2.55, 0.16), (-1.02, 0.44, 2.95, 0.10)],
        [(0.02, 0.0, 2.15, 0.21), (0.55, -0.25, 2.65, 0.15), (1.08, -0.45, 3.05, 0.095)],
        [(0.0, 0.02, 2.25, 0.19), (0.18, 0.58, 2.82, 0.14), (0.35, 1.05, 3.22, 0.085)],
        [(0.0, -0.02, 2.20, 0.18), (-0.25, -0.58, 2.74, 0.13), (-0.45, -1.02, 3.12, 0.08)],
    ]
    for bi, bpts in enumerate(bough_specs):
        parts.append(add_tube_along_curve(f"Oak_Bough_{bi}", bpts, sides=8, mat=mat_bark))

    # Rich layered smooth Ghibli canopy puffs (12 overlapping organic clouds)
    canopy_specs = [
        # Lower shadow foliage ring
        (-1.12, 0.45, 3.05, 1.02, (1.12, 1.05, 0.78), mat_leaf_deep, 11),
        (1.12, -0.42, 3.10, 0.98, (1.10, 1.06, 0.78), mat_leaf_deep, 17),
        (0.32, 1.08, 3.20, 0.96, (1.08, 1.04, 0.76), mat_leaf_deep, 23),
        (-0.42, -1.05, 3.12, 0.94, (1.08, 1.06, 0.76), mat_leaf_deep, 29),
        # Lush mid-canopy clouds
        (0.0, 0.0, 3.68, 1.34, (1.18, 1.14, 0.84), mat_leaf_mid, 37),
        (-0.85, -0.55, 3.65, 0.96, (1.10, 1.02, 0.80), mat_leaf_mid, 43),
        (0.88, 0.62, 3.72, 0.98, (1.12, 1.05, 0.80), mat_leaf_mid, 53),
        (0.85, -0.82, 3.55, 0.84, (1.06, 1.02, 0.78), mat_leaf_mid, 61),
        (-0.78, 0.88, 3.58, 0.86, (1.08, 1.00, 0.78), mat_leaf_mid, 67),
        # Sunlit upper crown puffs
        (-0.32, 0.18, 4.42, 0.92, (1.16, 1.08, 0.74), mat_leaf_sun, 73),
        (0.45, -0.22, 4.38, 0.86, (1.12, 1.08, 0.74), mat_leaf_sun, 79),
        (0.05, 0.04, 4.85, 0.68, (1.18, 1.12, 0.66), mat_leaf_gold, 89),
    ]
    for ci, (cx, cy, cz, r, sc, mat, seed) in enumerate(canopy_specs):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(cx, cy, cz))
        puff = bpy.context.active_object
        puff.name = f"Oak_Canopy_{ci}"
        puff.scale = sc
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        smooth_organic_displace(puff, amp=0.11, freq=2.2, seed=seed)
        set_mat(puff, mat)
        parts.append(puff)

    join_objects(parts, "Oak_Tree")
    export_glb("prop_oak_tree.glb")


# ============================================================================
# 3. prop_ruin_arch.glb — Fluted Ancient Temple Archway + Voussoir Blocks + Moss
# ============================================================================
def build_ruin_arch():
    clear_scene()
    mat_stone = make_mat("Mat_Ruin_Stone", "#8A8277", roughness=0.88)
    mat_stone_dark = make_mat("Mat_Ruin_Dark", "#5D574F", roughness=0.92)
    mat_stone_warm = make_mat("Mat_Ruin_Trim", "#A89E8E", roughness=0.84)
    mat_moss = make_mat("Mat_Ruin_Moss", "#4E8235", roughness=0.90)
    mat_rune_seal = make_mat(
        "Mat_Ruin_Seal", "#38BDF8", roughness=0.35, emission_hex="#0EA5E9", emission_strength=1.15
    )

    parts = []
    # Twin stepped plinths & fluted columns at x = ±1.65 (clean 2.5m walkable clearance!)
    for sign in (-1.0, 1.0):
        px = sign * 1.65
        # Lower stepped plinth
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, 0, 0.16))
        p1 = bpy.context.active_object
        p1.scale = (1.06, 1.06, 0.32)
        set_mat(p1, mat_stone_dark)
        apply_bevel_and_autosmooth(p1, 0.035, 2, 42)
        parts.append(p1)

        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, 0, 0.42))
        p2 = bpy.context.active_object
        p2.scale = (0.86, 0.86, 0.22)
        set_mat(p2, mat_stone)
        apply_bevel_and_autosmooth(p2, 0.03, 2, 42)
        parts.append(p2)

        # Stacked weathered drum stones (built centered at column x = px)
        drum_heights = [0.68, 0.68, 0.66, 0.64]
        cur_z = 0.53
        for di, dh in enumerate(drum_heights):
            # Subtle fluted 16-sided stone column drum
            ox = px + (0.015 if di % 2 == 1 else -0.012) * sign
            drum = add_tube_along_curve(
                f"Ruin_Drum_{sign}_{di}",
                [(ox, 0, cur_z, 0.35 - di * 0.01), (ox, 0, cur_z + dh - 0.015, 0.34 - di * 0.01)],
                sides=16,
                mat=mat_stone if di % 2 == 0 else mat_stone_warm,
                bark_ridge_amp=0.045,
                bark_ridges=8,
            )
            apply_bevel_and_autosmooth(drum, 0.012, 1, 45)
            parts.append(drum)
            cur_z += dh

        # Carved Doric capital crown
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(px, 0, 3.22))
        cap = bpy.context.active_object
        cap.scale = (0.94, 0.94, 0.26)
        set_mat(cap, mat_stone_dark)
        apply_bevel_and_autosmooth(cap, 0.035, 2, 42)
        parts.append(cap)

    # Arched Voussoir Stone Blocks spanning between columns (x = -1.65 .. +1.65)
    # Stagger alternating Y depths (0.80 vs 0.72, keystone 0.88) and keep clean tangential spacing
    # so adjacent voussoir front/back faces are NEVER coplanar (eliminates upper-arch Z-fighting!)
    arch_r = 1.65
    arch_z0 = 2.95
    num_stones = 9
    for idx in range(num_stones):
        ang = math.radians(18 + idx * (144.0 / (num_stones - 1)))
        ax = math.cos(ang) * arch_r
        az = arch_z0 + math.sin(ang) * 1.18
        is_keystone = idx == num_stones // 2
        depth_y = 0.88 if is_keystone else (0.80 if idx % 2 == 0 else 0.72)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ax, 0, az))
        stone = bpy.context.active_object
        stone.scale = (
            0.52 if is_keystone else 0.48,
            depth_y,
            0.66 if is_keystone else 0.47,
        )
        stone.rotation_euler = (0, -(ang - math.pi / 2) * 0.72, 0)
        set_mat(stone, mat_stone_warm if is_keystone else (mat_stone if idx % 2 == 0 else mat_stone_dark))
        apply_bevel_and_autosmooth(stone, 0.032, 2, 42)
        parts.append(stone)

    # Glowing ancient seal set proud of both sides of the keystone (keystone front/back is y = ±0.44)
    for ys in (-0.465, 0.465):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=6, radius=0.14, depth=0.045, location=(0, ys, arch_z0 + 1.18), rotation=(math.pi / 2, 0, 0)
        )
        seal = bpy.context.active_object
        set_mat(seal, mat_rune_seal)
        apply_bevel_and_autosmooth(seal, 0.01, 1, 40)
        parts.append(seal)

    # Draping smooth emerald moss pillows across the upper arch & base
    moss_spots = [
        (-1.15, 0.06, 3.85, 0.36, (1.45, 1.12, 0.46), 19),
        (-0.55, -0.05, 4.18, 0.34, (1.38, 1.08, 0.44), 31),
        (1.25, 0.08, 3.65, 0.30, (1.28, 1.05, 0.45), 47),
        (-2.05, 0.25, 0.28, 0.34, (1.25, 1.10, 0.55), 59),
        (2.15, -0.22, 0.26, 0.38, (1.35, 1.10, 0.52), 71),
    ]
    for mx, my, mz, mr, msc, seed in moss_spots:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=mr, location=(mx, my, mz))
        m = bpy.context.active_object
        m.scale = msc
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        smooth_organic_displace(m, amp=0.04, freq=4.0, seed=seed)
        set_mat(m, mat_moss)
        parts.append(m)

    # Climbing vine tendrils curving around the left column
    vine_pts = []
    for k in range(11):
        t = k / 10.0
        ang = t * math.pi * 2.4
        vx = -1.65 + math.cos(ang) * 0.39
        vy = math.sin(ang) * 0.39
        vz = 0.38 + t * 2.85
        vine_pts.append((vx, vy, vz, 0.036 * (1.0 - t * 0.35)))
    parts.append(add_tube_along_curve("Ruin_Vine", vine_pts, sides=6, mat=mat_moss))

    # Fallen carved rubble blocks near right foot
    for rx, ry, rz, rs, rotz in ((2.38, 0.34, 0.20, (0.58, 0.44, 0.38), 0.55), (2.52, -0.28, 0.14, (0.36, 0.32, 0.26), 1.15)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(rx, ry, rz), rotation=(0.12, 0.08, rotz))
        rb = bpy.context.active_object
        rb.scale = rs
        set_mat(rb, mat_stone)
        apply_bevel_and_autosmooth(rb, 0.035, 2, 42)
        parts.append(rb)

    join_objects(parts, "Ruin_Arch")
    export_glb("prop_ruin_arch.glb")


# ============================================================================
# 4. prop_mushroom_cluster.glb — Bioluminescent Fantasy Mushroom Fairy Cluster
# ============================================================================
def add_sculpted_mushroom(name, base_xy, height, cap_r, lean_xy, stalk_mat, cap_mat, gill_mat, spot_mat):
    parts = []
    bx, by = base_xy
    lx, ly = lean_xy
    # Organic curved tapered stalk with bulbous root
    stalk = add_tube_along_curve(
        f"{name}_Stalk",
        [
            (bx, by, -0.02, cap_r * 0.32),
            (bx + lx * 0.25, by + ly * 0.25, height * 0.28, cap_r * 0.23),
            (bx + lx * 0.65, by + ly * 0.65, height * 0.66, cap_r * 0.19),
            (bx + lx, by + ly, height * 0.98, cap_r * 0.22),
        ],
        sides=12,
        mat=stalk_mat,
    )
    parts.append(stalk)

    # Smooth sculpted bell/dome mushroom cap built from lathe profile
    cap_x = bx + lx
    cap_y = by + ly
    cap_z = height * 0.96
    tilt_x = -ly * 0.65
    tilt_y = lx * 0.65
    tilt_m = Euler((tilt_x, tilt_y, 0.0), "XYZ").to_matrix().to_4x4()

    mesh_c = bpy.data.meshes.new(f"{name}_Cap_Mesh")
    obj_c = bpy.data.objects.new(f"{name}_Cap", mesh_c)
    bpy.context.collection.objects.link(obj_c)
    bm = bmesh.new()
    segs = 18
    # (radius_mult, height_mult) profile from underside gill inner edge -> curled rim -> rounded dome -> peak
    profile = [
        (0.24, -0.02),
        (0.68, -0.01),
        (1.02, 0.02),
        (1.00, 0.12),
        (0.84, 0.32),
        (0.54, 0.50),
        (0.22, 0.60),
    ]
    rings = []
    for rm, hm in profile:
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            wobble = 1.0 + 0.045 * math.sin(ang * 3.0 + bx * 5.0)
            pt = Vector((math.cos(ang) * cap_r * rm * wobble, math.sin(ang) * cap_r * rm * wobble, cap_r * hm))
            pt = (tilt_m @ pt) + Vector((cap_x, cap_y, cap_z))
            ring.append(bm.verts.new(pt))
        rings.append(ring)
    apex = bm.verts.new((tilt_m @ Vector((0, 0, cap_r * 0.64))) + Vector((cap_x, cap_y, cap_z)))
    for ri in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[ri][s], rings[ri][sn], rings[ri + 1][sn], rings[ri + 1][s]))
            # First two rings are glowing underside gills!
            f.material_index = 1 if ri < 2 else 0
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm.faces.new((rings[-1][s], rings[-1][sn], apex))
        f.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh_c)
    bm.free()
    obj_c.data.materials.append(cap_mat)
    obj_c.data.materials.append(gill_mat)
    set_smooth(obj_c, True)
    parts.append(obj_c)

    # Bioluminescent dappled spots nestled smoothly on the dome cap
    for si in range(5):
        ang = si * 1.28 + bx * 4.0
        elev = 0.28 + (si % 2) * 0.18
        sr = cap_r * (0.76 - elev * 0.65)
        sz = cap_r * (0.14 + elev * 0.78)
        local = Vector((math.cos(ang) * sr, math.sin(ang) * sr, sz))
        world = (tilt_m @ local) + Vector((cap_x, cap_y, cap_z))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=cap_r * 0.12, location=world)
        sp = bpy.context.active_object
        sp.scale = (1.0, 1.0, 0.55)
        sp.rotation_euler = (tilt_x, tilt_y, ang)
        set_mat(sp, spot_mat)
        set_smooth(sp, True)
        parts.append(sp)

    return parts


def build_mushroom_cluster():
    clear_scene()
    mat_stalk = make_mat("Mat_Shroom_Stalk", "#F3EBDC", roughness=0.78)
    mat_moss = make_mat("Mat_Shroom_Moss", "#3F7A36", roughness=0.90)
    mat_cap_cyan = make_mat(
        "Mat_Shroom_CapCyan", "#14B8A6", roughness=0.38, emission_hex="#0D9488", emission_strength=0.65
    )
    mat_gill_cyan = make_mat(
        "Mat_Shroom_GillCyan", "#67E8F9", roughness=0.25, emission_hex="#22D3EE", emission_strength=1.55
    )
    mat_cap_amber = make_mat(
        "Mat_Shroom_CapAmber", "#F59E0B", roughness=0.40, emission_hex="#D97706", emission_strength=0.60
    )
    mat_gill_amber = make_mat(
        "Mat_Shroom_GillAmber", "#FDE68A", roughness=0.25, emission_hex="#FBBF24", emission_strength=1.45
    )
    mat_spot = make_mat(
        "Mat_Shroom_Spot", "#E0F2FE", roughness=0.25, emission_hex="#BAE6FD", emission_strength=1.6
    )

    parts = []
    # Soft mossy woodland mound base
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.48, location=(0.04, 0.04, 0.04))
    mound = bpy.context.active_object
    mound.scale = (1.28, 1.15, 0.28)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_organic_displace(mound, amp=0.028, freq=4.5, seed=13)
    set_mat(mound, mat_moss)
    parts.append(mound)

    specs = [
        ("Shroom_1", (0.00, 0.00), 0.64, 0.36, (-0.06, -0.04), mat_cap_cyan, mat_gill_cyan),
        ("Shroom_2", (0.34, 0.14), 0.46, 0.27, (0.10, 0.05), mat_cap_amber, mat_gill_amber),
        ("Shroom_3", (-0.28, 0.19), 0.34, 0.21, (-0.08, 0.07), mat_cap_cyan, mat_gill_cyan),
        ("Shroom_4", (0.14, -0.26), 0.29, 0.18, (0.05, -0.08), mat_cap_amber, mat_gill_amber),
        ("Shroom_5", (-0.20, -0.18), 0.22, 0.14, (-0.06, -0.06), mat_cap_cyan, mat_gill_cyan),
    ]
    for nm, xy, h, cr, lean, cmat, gmat in specs:
        parts.extend(add_sculpted_mushroom(nm, xy, h, cr, lean, mat_stalk, cmat, gmat, mat_spot))

    join_objects(parts, "Mushroom_Cluster")
    export_glb("prop_mushroom_cluster.glb")


# ============================================================================
# 5. prop_flower_bush.glb — Smooth Sculpted Wildflower Shrub + 3D 5-Petal Blossoms
# ============================================================================
def add_3d_flower(name, loc, normal_rot, radius, petal_mat, center_mat):
    parts = []
    # Golden stamen center dome
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=radius * 0.34, location=loc, rotation=normal_rot)
    core = bpy.context.active_object
    core.scale = (1.0, 1.0, 0.65)
    set_mat(core, center_mat)
    set_smooth(core, True)
    parts.append(core)

    rot_m = Euler(normal_rot, "XYZ").to_matrix().to_4x4()
    for p in range(5):
        ang = (p / 5.0) * math.pi * 2.0
        offset = rot_m @ Vector((math.cos(ang) * radius * 0.56, math.sin(ang) * radius * 0.56, -radius * 0.04))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=radius * 0.38, location=Vector(loc) + offset)
        pet = bpy.context.active_object
        pet.scale = (1.15, 0.72, 0.30)
        pet.rotation_euler = (Euler(normal_rot, "XYZ").to_matrix() @ Euler((0, 0.18, ang), "XYZ").to_matrix()).to_euler()
        set_mat(pet, petal_mat)
        set_smooth(pet, True)
        parts.append(pet)
    return parts


def build_flower_bush():
    clear_scene()
    mat_leaf_dark = make_mat("Mat_FlowerBush_Leaf", "#2E6D33", roughness=0.84)
    mat_leaf_mid = make_mat("Mat_FlowerBush_LeafMid", "#4A9036", roughness=0.80)
    mat_leaf_bright = make_mat("Mat_FlowerBush_LeafLight", "#76B840", roughness=0.76)
    mat_pink = make_mat("Mat_Flower_Pink", "#F472B6", roughness=0.45, emission_hex="#EC4899", emission_strength=0.22)
    mat_gold = make_mat("Mat_Flower_Gold", "#FACC15", roughness=0.45, emission_hex="#EAB308", emission_strength=0.25)
    mat_lavender = make_mat("Mat_Flower_Lavender", "#C084FC", roughness=0.45, emission_hex="#A855F7", emission_strength=0.22)
    mat_stamen = make_mat("Mat_Flower_Center", "#FEF08A", roughness=0.40, emission_hex="#FACC15", emission_strength=0.35)

    parts = []
    # 7 overlapping smooth organic shrub puffs
    shrub_lobes = [
        (0.00, 0.00, 0.42, 0.56, (1.22, 1.16, 0.80), mat_leaf_dark, 101),
        (0.42, 0.16, 0.32, 0.42, (1.12, 1.06, 0.78), mat_leaf_mid, 113),
        (-0.42, -0.14, 0.34, 0.44, (1.14, 1.08, 0.78), mat_leaf_mid, 127),
        (0.14, -0.38, 0.30, 0.38, (1.10, 1.05, 0.76), mat_leaf_dark, 139),
        (-0.16, 0.36, 0.32, 0.40, (1.12, 1.06, 0.76), mat_leaf_mid, 149),
        (0.06, 0.04, 0.64, 0.36, (1.18, 1.12, 0.72), mat_leaf_bright, 163),
        (-0.24, 0.12, 0.54, 0.30, (1.12, 1.06, 0.74), mat_leaf_bright, 173),
    ]
    for li, (lx, ly, lz, lr, lsc, mat, seed) in enumerate(shrub_lobes):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=lr, location=(lx, ly, lz))
        lobe = bpy.context.active_object
        lobe.scale = lsc
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        smooth_organic_displace(lobe, amp=0.055, freq=3.6, seed=seed)
        set_mat(lobe, mat)
        parts.append(lobe)

    # 9 vibrant sculpted 5-petal 3D wildflowers perched cleanly on top of the shrub surface
    flower_spots = [
        ((-0.22, 0.20, 0.90), (0.28, -0.24, 0.2), 0.17, mat_pink),
        ((0.24, -0.14, 0.92), (-0.22, 0.28, 0.8), 0.16, mat_gold),
        ((0.02, 0.02, 0.95), (0.05, 0.06, 1.4), 0.16, mat_lavender),
        ((0.58, 0.22, 0.68), (0.25, 0.58, 1.2), 0.15, mat_lavender),
        ((-0.55, -0.22, 0.70), (-0.28, -0.55, 0.5), 0.15, mat_gold),
        ((0.04, 0.52, 0.72), (0.62, 0.05, 1.7), 0.15, mat_pink),
        ((0.18, -0.52, 0.66), (-0.62, 0.22, 2.3), 0.15, mat_lavender),
        ((-0.40, 0.38, 0.68), (0.48, -0.44, 0.9), 0.14, mat_gold),
        ((0.46, -0.34, 0.64), (-0.42, 0.52, 2.8), 0.14, mat_pink),
    ]
    for fi, (floc, frot, frad, fmat) in enumerate(flower_spots):
        parts.extend(add_3d_flower(f"Flower_{fi}", floc, frot, frad, fmat, mat_stamen))

    join_objects(parts, "Flower_Bush")
    export_glb("prop_flower_bush.glb")


# ============================================================================
# 6. prop_mountain_ridge.glb — Stylized Alpine Cliff Crags + Snow Caps + Foothills
# ============================================================================
def build_sculpted_peak(name, center_xy, base_r, height, seed, rock_mat, snow_mat, moss_mat):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    rng = random.Random(seed)
    sides = 14
    # Multi-tier ridge profile from wide foothill apron -> mid crag strata -> sharp alpine summit
    tiers = [
        (0.00, 1.15),
        (0.16, 0.94),
        (0.38, 0.72),
        (0.62, 0.48),
        (0.84, 0.24),
    ]
    ridge_angles = [rng.uniform(0, 6.28) for _ in range(3)]
    rings = []
    for ti, (hf, rf) in enumerate(tiers):
        ring = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0 + ti * 0.14
            # Strong stylized alpine ridge ribs
            rib = 1.0 + 0.18 * math.cos(ang * 3.0 + ridge_angles[0]) + 0.10 * math.sin(ang * 5.0 + ridge_angles[1])
            jitter = 1.0 + rng.uniform(-0.07, 0.07)
            rr = base_r * rf * rib * jitter
            zz = height * hf + (rng.uniform(-0.22, 0.22) * height * 0.08 if ti > 0 else 0.0)
            ring.append(bm.verts.new((center_xy[0] + math.cos(ang) * rr, center_xy[1] + math.sin(ang) * rr, zz)))
        rings.append(ring)

    apex = bm.verts.new((center_xy[0] + rng.uniform(-0.4, 0.4), center_xy[1] + rng.uniform(-0.4, 0.4), height))
    for ti in range(len(rings) - 1):
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((rings[ti][s], rings[ti][sn], rings[ti + 1][sn], rings[ti + 1][s]))
            # Lower foothill band = meadow moss, middle = slate rock, upper = snow-dusted summit!
            f.material_index = 2 if ti == 0 else (1 if ti >= 3 else 0)
    for s in range(sides):
        sn = (s + 1) % sides
        f = bm.faces.new((rings[-1][s], rings[-1][sn], apex))
        f.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.data.materials.append(rock_mat)
    obj.data.materials.append(snow_mat)
    obj.data.materials.append(moss_mat)
    # Crisp alpine rock bevel feel using smooth-by-angle 34°
    apply_bevel_and_autosmooth(obj, bevel_width=0.0, segments=1, split_deg=34.0)
    return obj


def build_mountain_ridge():
    clear_scene()
    mat_rock_main = make_mat("Mat_Mountain_Rock", "#4E5B6B", roughness=0.92)
    mat_rock_light = make_mat("Mat_Mountain_Highlight", "#69798C", roughness=0.88)
    mat_snow = make_mat("Mat_Mountain_Snow", "#D8E4EE", roughness=0.72)
    mat_moss = make_mat("Mat_Mountain_Moss", "#46702D", roughness=0.92)

    parts = [
        build_sculpted_peak("Peak_Main", (0.0, 0.0), 7.2, 13.0, 131, mat_rock_main, mat_snow, mat_moss),
        build_sculpted_peak("Peak_Left", (-5.4, 1.4), 5.6, 9.4, 149, mat_rock_light, mat_snow, mat_moss),
        build_sculpted_peak("Peak_Right", (5.2, -1.0), 5.4, 8.8, 163, mat_rock_main, mat_snow, mat_moss),
        build_sculpted_peak("Peak_Shoulder", (-1.8, -3.2), 4.6, 5.4, 179, mat_rock_light, mat_rock_light, mat_moss),
    ]
    join_objects(parts, "Mountain_Ridge")
    export_glb("prop_mountain_ridge.glb")


if __name__ == "__main__":
    import sys
    argv = sys.argv
    only = argv[argv.index("--only") + 1] if "--only" in argv and argv.index("--only") + 1 < len(argv) else None
    if only == "ruin_arch":
        build_ruin_arch()
        print("[Blender OpenWorld] prop_ruin_arch.glb exported successfully!")
    else:
        build_teleport_portal()
        build_oak_tree()
        build_ruin_arch()
        build_mushroom_cluster()
        build_flower_bush()
        build_mountain_ridge()
        print("[Blender OpenWorld] All 6 Open World assets exported successfully!")
