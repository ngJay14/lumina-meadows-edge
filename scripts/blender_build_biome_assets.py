"""
Lumina: Meadow's Edge — 20 Stylized High-Detail Biome-Themed Open World Map Assets (Blender Headless)
Generates 2 distinctive, multi-layered hero-quality .glb assets for each of the 10 biomes into public/models/:
  1.  prop_camp_tent.glb         (The Greenwood — canvas A-frame tent + campfire + pot + bedroll + logs)
  2.  prop_wooden_signpost.glb   (The Greenwood — carved timber post + iron bands + 3 signs + hanging lantern)
  3.  prop_snow_pine.glb         (Snowfell Hills — gnarled trunk + 6 organic drooping bough tiers + snowdrifts + icicles)
  4.  prop_ice_crystal.glb       (Snowfell Hills — fractured frost basalt + 7 faceted spires + inner glow + floating shards)
  5.  prop_sakura_tree.glb       (Cherry Grove — S-curved trunk + roots + 4 twisted limbs + 16 multi-tone blossom clouds + petals)
  6.  prop_stone_lantern.glb     (Cherry Grove — authentic mossy Japanese Toro lantern + carved lattice + warm flame + pagoda roof)
  7.  prop_giant_glowshroom.glb  (Mushroom Hollow — curved ribbed stem + veil + fluted glowing cap + underside gills + baby shrooms)
  8.  prop_spore_pod.glb         (Mushroom Hollow — 5 curled calyx petals + pulsing luminescent bounce sac + floating spores)
  9.  prop_maple_tree.glb        (Autumn Wood — fluted bark trunk + roots + forked branches + layered crimson/amber/gold canopy)
  10. prop_fallen_log.glb        (Autumn Wood — hollow bark-ridged trunk + splintered ends + moss blanket + shelf fungi + ferns)
  11. prop_bamboo_cluster.glb    (Bamboo Hush — 10 curved segmented culms with raised nodes + twigs + layered leaf fans + rocks)
  12. prop_bamboo_shrine.glb     (Bamboo Hush — stepped stone dais + lashed bamboo posts + shimenawa + double-eave roof + jade orb)
  13. prop_cypress_tree.glb      (Misty Fen — fluted buttress roots + cypress knees + wide swamp canopy + hanging Spanish moss)
  14. prop_swamp_reed.glb        (Misty Fen — mossy mud tussock + arched sedge blades + 14 cattails + lily pads)
  15. prop_desert_cactus.glb     (Red Dunes — 12-ribbed saguaro + 3 curved arms + golden crown blossoms + sandstone rubble)
  16. prop_sandstone_arch.glb    (Red Dunes — horizontally stratified red/ochre/terracotta wind-carved natural arch + talus rocks)
  17. prop_sunflower_patch.glb   (Flower Meadow — 7 varied leafy stalks + dark seeded disks + double-layer golden petals)
  18. prop_meadow_windmill.glb   (Flower Meadow — stone plinth + timber-framed octagonal tower + arched door + 4 latticed sail blades)
  19. prop_palm_tree.glb         (The Quiet Shore — curved ringed trunk + coconuts + 10 arched pinnate fronds with leaflets)
  20. prop_driftwood_boat.glb    (The Quiet Shore — clinker-planked curved hull + ribs + benches + oar + coiled rope + mooring post)
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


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


def join_objects(objs: list, name: str):
    valid = [o for o in objs if o is not None]
    if not valid:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    if len(valid) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


def ground_object(obj, z_offset: float = 0.0):
    bpy.context.view_layer.update()
    min_z = min((obj.matrix_world @ Vector(b)).z for b in obj.bound_box)
    obj.location.z -= min_z - z_offset
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)


def export_glb(filename: str):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"  [OK] {filename:<30s} ({size_kb:5.1f} KB)")


def add_box(size=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.0, name="Box"):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if mat:
        set_mat(obj, mat)
    return obj


def add_cyl(r1=0.5, r2=0.5, depth=1.0, verts=12, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, smooth=True, name="Cyl"):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    set_smooth(obj, smooth)
    if mat:
        set_mat(obj, mat)
    return obj


def add_ico(radius=0.5, subdiv=2, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), mat=None, noise=0.0, seed=0, smooth=True, name="Ico"):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if noise > 0:
        rng = random.Random(seed)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for v in bm.verts:
            f = 1.0 + rng.uniform(-noise, noise)
            v.co *= f
        bm.to_mesh(obj.data)
        bm.free()
    set_smooth(obj, smooth)
    if mat:
        set_mat(obj, mat)
    return obj


def add_curved_tube(points, radii, verts=10, mat=None, cap_ends=True, smooth=True, flute_amp=0.0, flute_freq=6, name="Tube"):
    """Build a smooth lofted curved tube along 3D points with per-station radii and optional fluting."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    rings = []
    n = len(points)
    prev_up = Vector((0, 0, 1))
    for i, pt in enumerate(points):
        p = Vector(pt)
        if i == 0:
            tangent = (Vector(points[1]) - p).normalized()
        elif i == n - 1:
            tangent = (p - Vector(points[i - 1])).normalized()
        else:
            tangent = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((0, 0, 1))

        ref = Vector((1, 0, 0)) if abs(tangent.dot(Vector((0, 0, 1)))) > 0.92 else Vector((0, 0, 1))
        side = tangent.cross(ref).normalized()
        up = side.cross(tangent).normalized()
        if i > 0 and up.dot(prev_up) < 0:
            up = -up
            side = -side
        prev_up = up

        r = radii[i]
        ring = []
        for k in range(verts):
            ang = (k / verts) * math.tau
            flute = 1.0 + (flute_amp * math.cos(ang * flute_freq) if flute_amp > 0 else 0.0)
            offset = (side * math.cos(ang) + up * math.sin(ang)) * (r * flute)
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(n - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for k in range(verts):
            kn = (k + 1) % verts
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    if cap_ends and len(rings) >= 2:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(obj, smooth)
    if mat:
        set_mat(obj, mat)
    return obj


def add_leaf_cloud(loc, radius, mat, seed=1, stretch=(1.2, 1.0, 0.72), lobes=4):
    """Create a rich multi-lobe stylized foliage cluster instead of a single sphere."""
    rng = random.Random(seed)
    parts = []
    parts.append(add_ico(radius, 2, loc=loc, scale=stretch, mat=mat, noise=0.14, seed=seed, smooth=False))
    for i in range(lobes):
        ang = (i / lobes) * math.tau + rng.uniform(-0.3, 0.3)
        dist = radius * rng.uniform(0.42, 0.65)
        ox = loc[0] + math.cos(ang) * dist * stretch[0]
        oy = loc[1] + math.sin(ang) * dist * stretch[1]
        oz = loc[2] + rng.uniform(-0.18, 0.22) * radius
        sub_r = radius * rng.uniform(0.55, 0.78)
        parts.append(add_ico(sub_r, 1, loc=(ox, oy, oz), scale=stretch, mat=mat, noise=0.12, seed=seed + i + 10, smooth=False))
    return parts


# ---------------------------------------------------------------------------
# 1. THE GREENWOOD — prop_camp_tent.glb
# ---------------------------------------------------------------------------
def build_camp_tent():
    clear_scene()
    m_canvas = make_mat("Mat_Tent_Canvas", "#EFE2C6", roughness=0.88, double_sided=True)
    m_trim = make_mat("Mat_Tent_Trim", "#B93B2C", roughness=0.80, double_sided=True)
    m_inner = make_mat("Mat_Tent_Inner", "#5B4837", roughness=0.92, double_sided=True)
    m_wood = make_mat("Mat_Tent_Wood", "#6B4423", roughness=0.86)
    m_rope = make_mat("Mat_Tent_Rope", "#C8A97E", roughness=0.90)
    m_stone = make_mat("Mat_Tent_Stone", "#74797E", roughness=0.92)
    m_iron = make_mat("Mat_Tent_Iron", "#2C3036", roughness=0.45, metallic=0.85)
    m_ember = make_mat("Mat_Tent_Ember", "#FF7B1C", roughness=0.35, emission_hex="#FF5A1F", emission_strength=3.6)
    m_flame = make_mat("Mat_Tent_Flame", "#FFD166", roughness=0.25, emission_hex="#FFB703", emission_strength=4.2)
    m_bedroll = make_mat("Mat_Tent_Bedroll", "#2E6F5E", roughness=0.88)

    parts = []
    # Main A-frame canvas tent (sculpted slight sag)
    for side in (-1, 1):
        parts.append(add_box((0.08, 2.35, 1.98), loc=(side * 0.72, -0.15, 0.88), rot=(0, side * 0.68, 0), mat=m_canvas, bevel=0.02))
        parts.append(add_box((0.10, 2.38, 0.24), loc=(side * 1.24, -0.15, 0.22), rot=(0, side * 0.68, 0), mat=m_trim, bevel=0.015))
    # Back triangle wall + interior floor mat
    parts.append(add_cyl(1.42, 0.03, 1.72, verts=3, loc=(0, -1.28, 0.86), rot=(0, 0, math.pi / 2), mat=m_canvas, smooth=False))
    parts.append(add_box((2.15, 2.2, 0.06), loc=(0, -0.15, 0.03), mat=m_inner, bevel=0.01))
    # Rolled front door flaps
    for side in (-1, 1):
        parts.append(add_cyl(0.10, 0.09, 1.75, verts=10, loc=(side * 0.76, 1.02, 0.84), rot=(0, side * 0.68, 0), mat=m_trim))
    # Bedroll inside tent
    parts.append(add_cyl(0.18, 0.18, 0.95, verts=12, loc=(-0.38, -0.45, 0.22), rot=(0, math.pi / 2, 0.15), mat=m_bedroll))
    parts.append(add_box((0.72, 1.35, 0.08), loc=(0.35, -0.25, 0.10), mat=m_bedroll, bevel=0.02))
    # Ridge pole & A-frame crossed front/back poles
    parts.append(add_cyl(0.055, 0.055, 2.75, verts=10, loc=(0, -0.15, 1.72), rot=(math.pi / 2, 0, 0), mat=m_wood))
    for y in (-1.32, 1.04):
        for side in (-1, 1):
            parts.append(add_cyl(0.048, 0.042, 2.18, verts=8, loc=(side * 0.66, y, 0.94), rot=(0, side * 0.58, 0), mat=m_wood))
    # Guy ropes & wooden ground pegs
    for y in (-1.15, 0.88):
        for side in (-1, 1):
            parts.append(add_cyl(0.012, 0.012, 0.78, verts=6, loc=(side * 1.56, y, 0.28), rot=(0, side * 0.85, 0), mat=m_rope))
            parts.append(add_cyl(0.028, 0.018, 0.24, verts=6, loc=(side * 1.82, y, 0.10), rot=(0, -side * 0.25, 0), mat=m_wood))

    # Campfire ring in front
    fx, fy = 0.05, 1.95
    for i in range(11):
        ang = (i / 11) * math.tau
        parts.append(add_ico(0.14 + (i % 3) * 0.02, 1, loc=(fx + math.cos(ang) * 0.56, fy + math.sin(ang) * 0.56, 0.09), scale=(1.25, 0.95, 0.68), mat=m_stone, noise=0.18, seed=i + 3, smooth=False))
    # Crossed burning logs & glowing embers + flame tongues
    for a in (0.2, 1.25, 2.3):
        parts.append(add_cyl(0.075, 0.065, 0.76, verts=8, loc=(fx, fy, 0.10), rot=(math.pi / 2 - 0.15, 0, a), mat=m_wood))
    parts.append(add_ico(0.26, 2, loc=(fx, fy, 0.14), scale=(1.1, 1.1, 0.55), mat=m_ember, noise=0.16, seed=9))
    for i, (dx, dy, h) in enumerate([(0, 0, 0.38), (0.09, 0.05, 0.26), (-0.08, 0.06, 0.28)]):
        parts.append(add_cyl(0.11, 0.01, h, verts=7, loc=(fx + dx, fy + dy, 0.24 + h * 0.35), rot=(0.08 * i, -0.06 * i, i), mat=m_flame))
    # Cooking tripod + iron cauldron
    for i in range(3):
        ang = (i / 3) * math.tau + 0.4
        parts.append(add_cyl(0.026, 0.022, 1.38, verts=6, loc=(fx + math.cos(ang) * 0.32, fy + math.sin(ang) * 0.32, 0.62), rot=(math.sin(ang) * 0.42, -math.cos(ang) * 0.42, 0), mat=m_wood))
    parts.append(add_cyl(0.01, 0.01, 0.46, verts=6, loc=(fx, fy, 0.92), mat=m_iron))
    parts.append(add_ico(0.22, 2, loc=(fx, fy, 0.62), scale=(1.0, 1.0, 0.82), mat=m_iron))
    parts.append(add_cyl(0.23, 0.21, 0.06, verts=14, loc=(fx, fy, 0.74), mat=m_iron))

    # Stacked firewood pile beside tent
    for row, count in enumerate((3, 2, 1)):
        for c in range(count):
            lx = -1.62 + (c - (count - 1) * 0.5) * 0.17
            lz = 0.09 + row * 0.14
            parts.append(add_cyl(0.078, 0.072, 0.72, verts=8, loc=(lx, 0.45, lz), rot=(math.pi / 2, 0, 0.08), mat=m_wood))

    root = join_objects(parts, "Prop_CampTent")
    ground_object(root)
    export_glb("prop_camp_tent.glb")


# ---------------------------------------------------------------------------
# 2. THE GREENWOOD — prop_wooden_signpost.glb
# ---------------------------------------------------------------------------
def build_wooden_signpost():
    clear_scene()
    m_post = make_mat("Mat_Sign_Post", "#634128", roughness=0.88)
    m_plank = make_mat("Mat_Sign_Plank", "#9E7246", roughness=0.82)
    m_plank_alt = make_mat("Mat_Sign_PlankAlt", "#8A6038", roughness=0.84)
    m_iron = make_mat("Mat_Sign_Iron", "#363B42", roughness=0.42, metallic=0.85)
    m_glow = make_mat("Mat_Sign_LanternGlow", "#FFE082", roughness=0.25, emission_hex="#FFB300", emission_strength=3.4)
    m_stone = make_mat("Mat_Sign_Stone", "#78807C", roughness=0.92)
    m_moss = make_mat("Mat_Sign_Moss", "#4D8B46", roughness=0.88)

    parts = []
    # Base stones & moss tuft
    for i in range(6):
        ang = (i / 6) * math.tau + 0.2
        parts.append(add_ico(0.18 + (i % 2) * 0.05, 1, loc=(math.cos(ang) * 0.22, math.sin(ang) * 0.22, 0.10), scale=(1.2, 0.95, 0.65), mat=m_stone, noise=0.18, seed=i + 20, smooth=False))
    parts.append(add_ico(0.22, 1, loc=(0.14, -0.15, 0.14), scale=(1.3, 1.0, 0.45), mat=m_moss, noise=0.16, seed=31, smooth=False))

    # Main beveled square timber post + peaked cap
    parts.append(add_box((0.20, 0.20, 2.38), loc=(0, 0, 1.19), rot=(0, 0.025, 0), mat=m_post, bevel=0.025))
    parts.append(add_cyl(0.18, 0.02, 0.22, verts=4, loc=(0.03, 0, 2.46), rot=(0, 0, math.pi / 4), mat=m_post, smooth=False))
    # Iron reinforcement bands
    for z in (0.45, 1.32, 2.16):
        parts.append(add_box((0.23, 0.23, 0.07), loc=(z * 0.012, 0, z), mat=m_iron, bevel=0.008))

    # 3 directional arrow boards with pointed tips & iron nails
    boards = [
        (1.94, 0.22, 0.06, 1, m_plank),
        (1.56, -0.35, -0.05, -1, m_plank_alt),
        (1.20, 0.85, 0.04, 1, m_plank),
    ]
    for z, yaw, tilt, side, mat in boards:
        bx = side * 0.34 * math.cos(yaw)
        by = side * 0.34 * math.sin(yaw)
        parts.append(add_box((0.86, 0.06, 0.24), loc=(bx, by, z), rot=(0, tilt, yaw), mat=mat, bevel=0.012))
        tip_x = side * 0.82 * math.cos(yaw)
        tip_y = side * 0.82 * math.sin(yaw)
        parts.append(add_cyl(0.14, 0.01, 0.18, verts=4, loc=(tip_x, tip_y, z - side * 0.02), rot=(0, side * math.pi / 2 + tilt, yaw), mat=mat, smooth=False))
        # Nail heads
        for nz in (-0.06, 0.06):
            parts.append(add_ico(0.022, 1, loc=(0.09 * math.cos(yaw), 0.09 * math.sin(yaw), z + nz), mat=m_iron))

    # Iron hanging arm & swinging brass lantern
    parts.append(add_box((0.52, 0.04, 0.04), loc=(-0.28, 0, 2.22), mat=m_iron, bevel=0.006))
    parts.append(add_box((0.26, 0.035, 0.035), loc=(-0.16, 0, 2.10), rot=(0, -0.78, 0), mat=m_iron))
    lx, lz = -0.50, 1.94
    parts.append(add_cyl(0.012, 0.012, 0.20, verts=6, loc=(lx, 0, 2.12), mat=m_iron))
    parts.append(add_cyl(0.14, 0.04, 0.11, verts=6, loc=(lx, 0, 2.02), mat=m_iron, smooth=False))
    parts.append(add_cyl(0.10, 0.09, 0.20, verts=6, loc=(lx, 0, 1.88), mat=m_glow, smooth=False))
    parts.append(add_cyl(0.12, 0.10, 0.05, verts=6, loc=(lx, 0, 1.76), mat=m_iron, smooth=False))

    root = join_objects(parts, "Prop_WoodenSignpost")
    ground_object(root)
    export_glb("prop_wooden_signpost.glb")


# ---------------------------------------------------------------------------
# 3. SNOWFELL HILLS — prop_snow_pine.glb
# ---------------------------------------------------------------------------
def build_snow_pine():
    clear_scene()
    m_bark = make_mat("Mat_SnowPine_Bark", "#4A3528", roughness=0.92)
    m_needles_dark = make_mat("Mat_SnowPine_NeedleDark", "#1F443A", roughness=0.84)
    m_needles = make_mat("Mat_SnowPine_Needle", "#2E5E4F", roughness=0.80)
    m_snow = make_mat("Mat_SnowPine_Snow", "#F1F7FC", roughness=0.58)
    m_ice = make_mat("Mat_SnowPine_Ice", "#BAE6FD", roughness=0.18, emission_hex="#7DD3FC", emission_strength=0.35)

    parts = []
    # Curved tapering bark trunk + root flares
    trunk_pts = [(0, 0, 0), (0.04, 0.02, 1.2), (-0.03, 0.05, 2.6), (0.02, -0.02, 4.1), (0, 0, 5.1)]
    trunk_r = [0.32, 0.24, 0.17, 0.10, 0.04]
    parts.append(add_curved_tube(trunk_pts, trunk_r, verts=9, mat=m_bark, flute_amp=0.08, flute_freq=5))
    for i in range(4):
        ang = (i / 4) * math.tau + 0.35
        r_pts = [(math.cos(ang) * 0.14, math.sin(ang) * 0.14, 0.45), (math.cos(ang) * 0.38, math.sin(ang) * 0.38, 0.14), (math.cos(ang) * 0.56, math.sin(ang) * 0.56, 0.02)]
        parts.append(add_curved_tube(r_pts, [0.11, 0.08, 0.03], verts=6, mat=m_bark))

    # 6 organic drooping bough tiers (radial clusters of angled branch wedges + snow pads)
    tiers = [
        (1.32, 1.72, 8, m_needles_dark),
        (2.05, 1.48, 8, m_needles_dark),
        (2.74, 1.24, 7, m_needles),
        (3.38, 0.98, 7, m_needles),
        (3.96, 0.72, 6, m_needles),
        (4.48, 0.46, 5, m_needles),
    ]
    rng = random.Random(103)
    for t_idx, (z, spread, branches, n_mat) in enumerate(tiers):
        # Inner core skirt
        parts.append(add_cyl(spread * 0.72, spread * 0.18, 0.78, verts=8, loc=(0, 0, z + 0.12), mat=n_mat, smooth=False))
        for b in range(branches):
            ang = (b / branches) * math.tau + t_idx * 0.42 + rng.uniform(-0.12, 0.12)
            blen = spread * rng.uniform(0.88, 1.12)
            bx = math.cos(ang) * blen * 0.52
            by = math.sin(ang) * blen * 0.52
            droop = 0.28 + rng.uniform(0.0, 0.12)
            # Pine bough pad
            parts.append(add_ico(blen * 0.34, 1, loc=(bx, by, z - droop * 0.4), scale=(1.35, 0.85, 0.46), rot=(0, droop, ang), mat=n_mat, noise=0.14, seed=t_idx * 20 + b, smooth=False))
            # Thick snow blanket draped on top of bough
            parts.append(add_ico(blen * 0.31, 1, loc=(bx * 1.03, by * 1.03, z - droop * 0.22 + 0.14), scale=(1.30, 0.82, 0.32), rot=(0, droop * 0.9, ang), mat=m_snow, noise=0.10, seed=t_idx * 40 + b, smooth=False))
            # Occasional hanging icicle under lower tiers
            if t_idx < 3 and b % 3 == 0:
                ix = math.cos(ang) * blen * 0.78
                iy = math.sin(ang) * blen * 0.78
                parts.append(add_cyl(0.035, 0.004, 0.26, verts=5, loc=(ix, iy, z - droop - 0.12), mat=m_ice, smooth=False))

    # Snow-capped spire tip
    parts.append(add_cyl(0.32, 0.02, 0.82, verts=7, loc=(0, 0, 4.98), mat=m_snow, smooth=False))
    # Snow drift mound at tree base
    parts.append(add_ico(0.76, 2, loc=(0.08, -0.05, 0.08), scale=(1.2, 1.05, 0.32), mat=m_snow, noise=0.12, seed=77))

    root = join_objects(parts, "Prop_SnowPine")
    ground_object(root)
    export_glb("prop_snow_pine.glb")


# ---------------------------------------------------------------------------
# 4. SNOWFELL HILLS — prop_ice_crystal.glb
# ---------------------------------------------------------------------------
def build_ice_crystal():
    clear_scene()
    m_rock = make_mat("Mat_Ice_Rock", "#4B5D73", roughness=0.90)
    m_snow = make_mat("Mat_Ice_Snow", "#EAF4FC", roughness=0.62)
    m_ice_outer = make_mat("Mat_Ice_Crystal", "#7DD3FC", roughness=0.14, metallic=0.08, emission_hex="#38BDF8", emission_strength=1.15)
    m_ice_core = make_mat("Mat_Ice_Core", "#E0F2FE", roughness=0.08, emission_hex="#BAE6FD", emission_strength=2.6)

    parts = []
    # Fractured basalt rock pedestal + snow collar
    for i in range(6):
        ang = (i / 6) * math.tau
        parts.append(add_ico(0.42 + (i % 2) * 0.12, 1, loc=(math.cos(ang) * 0.42, math.sin(ang) * 0.42, 0.16), scale=(1.2, 0.95, 0.65), mat=m_rock, noise=0.22, seed=i + 5, smooth=False))
    parts.append(add_ico(0.68, 2, loc=(0, 0, 0.24), scale=(1.15, 1.05, 0.42), mat=m_snow, noise=0.15, seed=19))

    # 7 asymmetric hexagonal faceted prism spires with chiseled pyramid tips
    spires = [
        (0.0, 0.0, 2.35, 0.32, (0.04, -0.03, 0.2), m_ice_core),
        (0.42, 0.18, 1.72, 0.23, (0.20, 0.28, 0.7), m_ice_outer),
        (-0.38, 0.26, 1.56, 0.22, (-0.22, -0.25, 1.4), m_ice_outer),
        (0.14, -0.44, 1.38, 0.20, (0.30, -0.14, 2.1), m_ice_outer),
        (-0.30, -0.34, 1.15, 0.18, (-0.26, 0.20, 2.9), m_ice_outer),
        (0.56, -0.20, 0.95, 0.15, (0.34, 0.26, 0.4), m_ice_outer),
        (-0.52, -0.02, 0.88, 0.14, (-0.32, -0.12, 1.8), m_ice_outer),
    ]
    for sx, sy, h, r, rot, mat in spires:
        shaft_h = h * 0.74
        tip_h = h * 0.26
        shaft = add_cyl(r * 0.92, r * 1.06, shaft_h, verts=6, loc=(0, 0, shaft_h * 0.5), mat=mat, smooth=False)
        tip = add_cyl(r * 1.06, 0.01, tip_h, verts=6, loc=(0, 0, shaft_h + tip_h * 0.5), mat=mat, smooth=False)
        spire = join_objects([shaft, tip], "Spire")
        spire.location = (sx, sy, 0.18)
        spire.rotation_euler = rot
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        parts.append(spire)

    # 3 floating micro crystal shards orbiting near top
    for i, (fx, fy, fz) in enumerate([(0.55, 0.35, 1.95), (-0.48, -0.25, 1.65), (0.12, -0.52, 2.15)]):
        parts.append(add_ico(0.10, 0, loc=(fx, fy, fz), scale=(0.65, 0.65, 1.65), rot=(0.4 * i, 0.3, i), mat=m_ice_core, smooth=False))

    root = join_objects(parts, "Prop_IceCrystal")
    ground_object(root)
    export_glb("prop_ice_crystal.glb")


# ---------------------------------------------------------------------------
# 5. CHERRY GROVE — prop_sakura_tree.glb
# ---------------------------------------------------------------------------
def build_sakura_tree():
    clear_scene()
    m_bark = make_mat("Mat_Sakura_Bark", "#4A2E2A", roughness=0.90)
    m_pink_deep = make_mat("Mat_Sakura_Deep", "#F472B6", roughness=0.78)
    m_pink_mid = make_mat("Mat_Sakura_Mid", "#F9A8D4", roughness=0.76)
    m_pink_light = make_mat("Mat_Sakura_Light", "#FCE7F3", roughness=0.74)

    parts = []
    # Graceful S-curved cherry trunk
    trunk_pts = [(0, 0, 0), (0.14, 0.05, 0.8), (0.24, 0.10, 1.65), (0.06, 0.02, 2.45), (-0.06, -0.04, 3.05)]
    trunk_r = [0.36, 0.27, 0.23, 0.19, 0.14]
    parts.append(add_curved_tube(trunk_pts, trunk_r, verts=10, mat=m_bark, flute_amp=0.07, flute_freq=6))

    # Spreading surface roots
    for i in range(5):
        ang = (i / 5) * math.tau + 0.2
        r_pts = [(math.cos(ang) * 0.18, math.sin(ang) * 0.18, 0.42), (math.cos(ang) * 0.52, math.sin(ang) * 0.52, 0.14), (math.cos(ang) * 0.78, math.sin(ang) * 0.78, 0.02)]
        parts.append(add_curved_tube(r_pts, [0.12, 0.08, 0.03], verts=6, mat=m_bark))

    # 4 graceful sweeping limbs
    limbs = [
        [(0.12, 0.04, 2.15), (0.85, 0.35, 2.75), (1.58, 0.52, 3.25)],
        [(0.06, 0.02, 2.30), (-0.75, 0.62, 2.95), (-1.45, 0.92, 3.38)],
        [(-0.02, -0.02, 2.42), (-0.52, -0.82, 3.05), (-1.08, -1.35, 3.45)],
        [(0.04, -0.04, 2.25), (0.72, -0.68, 2.85), (1.35, -1.08, 3.22)],
    ]
    for pts in limbs:
        parts.append(add_curved_tube(pts, [0.14, 0.10, 0.05], verts=7, mat=m_bark))

    # 12 layered multi-tone blossom clouds
    clouds = [
        ((0.0, 0.0, 4.18), 1.05, m_pink_light),
        ((1.42, 0.48, 3.45), 0.92, m_pink_mid),
        ((-1.32, 0.85, 3.58), 0.90, m_pink_mid),
        ((-0.95, -1.22, 3.60), 0.86, m_pink_deep),
        ((1.22, -0.96, 3.40), 0.84, m_pink_deep),
        ((0.68, 1.15, 3.72), 0.78, m_pink_light),
        ((-0.55, 1.32, 3.65), 0.72, m_pink_mid),
        ((0.25, -1.35, 3.55), 0.76, m_pink_light),
        ((1.85, -0.15, 3.12), 0.66, m_pink_deep),
        ((-1.72, -0.22, 3.20), 0.68, m_pink_deep),
    ]
    for idx, (pos, r, mat) in enumerate(clouds):
        parts.extend(add_leaf_cloud(pos, r, mat, seed=200 + idx, stretch=(1.28, 1.12, 0.66), lobes=3))

    # Fallen sakura petal patches on ground
    rng = random.Random(299)
    for i in range(14):
        ang = rng.uniform(0, math.tau)
        dist = rng.uniform(0.75, 2.05)
        parts.append(add_ico(rng.uniform(0.08, 0.15), 1, loc=(math.cos(ang) * dist, math.sin(ang) * dist, 0.02), scale=(1.4, 0.9, 0.12), rot=(0, 0, rng.uniform(0, 3.14)), mat=m_pink_mid if i % 2 == 0 else m_pink_light))

    root = join_objects(parts, "Prop_SakuraTree")
    ground_object(root)
    export_glb("prop_sakura_tree.glb")


# ---------------------------------------------------------------------------
# 6. CHERRY GROVE — prop_stone_lantern.glb
# ---------------------------------------------------------------------------
def build_stone_lantern():
    clear_scene()
    m_stone = make_mat("Mat_Lantern_Stone", "#8B9196", roughness=0.92)
    m_stone_dark = make_mat("Mat_Lantern_StoneDark", "#676E73", roughness=0.94)
    m_moss = make_mat("Mat_Lantern_Moss", "#4D8A4E", roughness=0.88)
    m_glow = make_mat("Mat_Lantern_Glow", "#FFE082", roughness=0.2, emission_hex="#FFB300", emission_strength=4.0)

    parts = []
    # Hexagonal stepped plinth & lotus base
    parts.append(add_cyl(0.62, 0.56, 0.18, verts=6, loc=(0, 0, 0.09), mat=m_stone_dark, smooth=False))
    parts.append(add_cyl(0.46, 0.36, 0.16, verts=6, loc=(0, 0, 0.26), mat=m_stone, smooth=False))
    # Waisted shaft with collar ring
    parts.append(add_cyl(0.22, 0.18, 0.48, verts=8, loc=(0, 0, 0.58), mat=m_stone, smooth=False))
    parts.append(add_cyl(0.24, 0.24, 0.07, verts=8, loc=(0, 0, 0.72), mat=m_stone_dark, smooth=False))
    parts.append(add_cyl(0.18, 0.24, 0.46, verts=8, loc=(0, 0, 1.05), mat=m_stone, smooth=False))
    # Carved lotus platform (chudai)
    parts.append(add_cyl(0.26, 0.44, 0.18, verts=6, loc=(0, 0, 1.36), mat=m_stone, smooth=False))
    parts.append(add_cyl(0.46, 0.46, 0.08, verts=6, loc=(0, 0, 1.49), mat=m_stone_dark, smooth=False))
    # Firebox (hibukuro): glowing warm paper/flame core + 6 carved stone corner mullions
    parts.append(add_cyl(0.24, 0.24, 0.42, verts=6, loc=(0, 0, 1.74), mat=m_glow, smooth=False))
    for i in range(6):
        ang = (i / 6) * math.tau
        parts.append(add_box((0.065, 0.065, 0.46), loc=(math.cos(ang) * 0.30, math.sin(ang) * 0.30, 1.75), rot=(0, 0, ang), mat=m_stone_dark, bevel=0.008))
    # Sweeping upturned pagoda roof (kasa) + eaves
    parts.append(add_cyl(0.76, 0.46, 0.14, verts=6, loc=(0, 0, 2.04), mat=m_stone, smooth=False))
    parts.append(add_cyl(0.56, 0.16, 0.28, verts=6, loc=(0, 0, 2.24), mat=m_stone, smooth=False))
    # Upturned corner tips
    for i in range(6):
        ang = (i / 6) * math.tau + math.pi / 6
        parts.append(add_box((0.14, 0.10, 0.06), loc=(math.cos(ang) * 0.68, math.sin(ang) * 0.68, 2.04), rot=(0, -0.35, ang), mat=m_stone_dark, bevel=0.01))
    # Lotus jewel finial (hoju)
    parts.append(add_cyl(0.14, 0.10, 0.08, verts=8, loc=(0, 0, 2.42), mat=m_stone_dark, smooth=False))
    parts.append(add_ico(0.12, 2, loc=(0, 0, 2.55), scale=(0.85, 0.85, 1.35), mat=m_stone))
    # Moss patches clinging to plinth & roof
    parts.append(add_ico(0.24, 1, loc=(0.30, 0.24, 0.22), scale=(1.2, 0.9, 0.45), mat=m_moss, noise=0.18, seed=11, smooth=False))
    parts.append(add_ico(0.22, 1, loc=(-0.28, 0.22, 2.18), scale=(1.3, 0.9, 0.35), mat=m_moss, noise=0.16, seed=12, smooth=False))

    root = join_objects(parts, "Prop_StoneLantern")
    ground_object(root)
    export_glb("prop_stone_lantern.glb")


# ---------------------------------------------------------------------------
# 7. MUSHROOM HOLLOW — prop_giant_glowshroom.glb
# ---------------------------------------------------------------------------
def build_giant_glowshroom():
    clear_scene()
    m_stem = make_mat("Mat_Shroom_Stem", "#DDD6FE", roughness=0.72)
    m_cap = make_mat("Mat_Shroom_Cap", "#6D28D9", roughness=0.45, emission_hex="#4C1D95", emission_strength=0.45)
    m_gill = make_mat("Mat_Shroom_Gill", "#67E8F9", roughness=0.30, emission_hex="#22D3EE", emission_strength=2.4)
    m_spot = make_mat("Mat_Shroom_Spot", "#A5F3FC", roughness=0.22, emission_hex="#38BDF8", emission_strength=3.0)
    m_moss = make_mat("Mat_Shroom_Moss", "#3B6B4C", roughness=0.88)

    parts = []
    # Curved fluted main stem + veil skirt ring
    stem_pts = [(0, 0, 0), (0.08, 0.04, 0.85), (0.20, 0.10, 1.80), (0.14, 0.06, 2.75), (0.04, 0.02, 3.45)]
    stem_r = [0.48, 0.32, 0.26, 0.24, 0.34]
    parts.append(add_curved_tube(stem_pts, stem_r, verts=12, mat=m_stem, flute_amp=0.06, flute_freq=10))
    parts.append(add_cyl(0.46, 0.28, 0.24, verts=12, loc=(0.17, 0.08, 2.38), mat=m_stem))

    # Sculpted wavy dome cap
    cap = add_ico(1.68, 3, loc=(0.04, 0.02, 3.68), scale=(1.12, 1.08, 0.56), mat=m_cap, noise=0.04, seed=41)
    bm = bmesh.new()
    bm.from_mesh(cap.data)
    for v in bm.verts:
        if v.co.z < 3.45:
            v.co.z = 3.45 + 0.09 * math.sin(math.atan2(v.co.y, v.co.x) * 7.0)
    bm.to_mesh(cap.data)
    bm.free()
    set_smooth(cap, True)
    parts.append(cap)

    # Radiant radial underside gills
    parts.append(add_cyl(1.62, 0.32, 0.16, verts=18, loc=(0.04, 0.02, 3.40), mat=m_gill))
    for i in range(12):
        ang = (i / 12) * math.tau
        parts.append(add_box((1.22, 0.035, 0.12), loc=(0.04 + math.cos(ang) * 0.88, 0.02 + math.sin(ang) * 0.88, 3.38), rot=(0, 0.08, ang), mat=m_gill))

    # Glowing bioluminescent spots across cap
    rng = random.Random(44)
    for i in range(13):
        ang = (i / 13) * math.tau + rng.uniform(-0.15, 0.15)
        ring = rng.uniform(0.45, 1.48)
        z = 4.38 - (ring / 1.75) ** 2 * 0.78
        parts.append(add_ico(rng.uniform(0.11, 0.21), 1, loc=(0.04 + math.cos(ang) * ring, 0.02 + math.sin(ang) * ring, z), scale=(1.2, 1.0, 0.45), mat=m_spot))

    # 3 baby glowing mushrooms + moss cushion at base
    parts.append(add_ico(0.75, 2, loc=(0, 0, 0.12), scale=(1.2, 1.1, 0.35), mat=m_moss, noise=0.16, seed=49))
    for bx, by, sc, lean in [(0.74, 0.36, 0.40, 0.18), (-0.64, -0.42, 0.32, -0.15), (0.32, -0.72, 0.28, 0.12)]:
        parts.append(add_cyl(0.18 * sc, 0.12 * sc, 1.65 * sc, verts=8, loc=(bx, by, 0.82 * sc), rot=(lean, 0, 0), mat=m_stem))
        parts.append(add_ico(0.78 * sc, 2, loc=(bx, by + lean * 0.2, 1.65 * sc), scale=(1.1, 1.0, 0.55), mat=m_cap))
        parts.append(add_cyl(0.72 * sc, 0.15 * sc, 0.10 * sc, verts=10, loc=(bx, by + lean * 0.2, 1.52 * sc), mat=m_gill))

    root = join_objects(parts, "Prop_GiantGlowshroom")
    ground_object(root)
    export_glb("prop_giant_glowshroom.glb")


# ---------------------------------------------------------------------------
# 8. MUSHROOM HOLLOW — prop_spore_pod.glb
# ---------------------------------------------------------------------------
def build_spore_pod():
    clear_scene()
    m_base = make_mat("Mat_Spore_Base", "#3B1E66", roughness=0.78)
    m_petal = make_mat("Mat_Spore_Petal", "#5B21B6", roughness=0.62, emission_hex="#4C1D95", emission_strength=0.35)
    m_sac = make_mat("Mat_Spore_Sac", "#BEF264", roughness=0.22, emission_hex="#84CC16", emission_strength=2.6)
    m_ring = make_mat("Mat_Spore_Ring", "#D9F99D", roughness=0.20, emission_hex="#A3E635", emission_strength=3.4)

    parts = []
    # Rooted fungal pedestal
    parts.append(add_cyl(0.88, 0.62, 0.34, verts=12, loc=(0, 0, 0.17), mat=m_base))
    for i in range(6):
        ang = (i / 6) * math.tau
        pts = [(math.cos(ang) * 0.52, math.sin(ang) * 0.52, 0.22), (math.cos(ang) * 0.96, math.sin(ang) * 0.96, 0.08), (math.cos(ang) * 1.18, math.sin(ang) * 1.18, 0.02)]
        parts.append(add_curved_tube(pts, [0.11, 0.07, 0.03], verts=6, mat=m_base))

    # 5 curled calyx petals cradling the bounce sac
    for i in range(5):
        ang = (i / 5) * math.tau
        px = math.cos(ang) * 0.68
        py = math.sin(ang) * 0.68
        parts.append(add_ico(0.46, 2, loc=(px, py, 0.52), scale=(0.85, 0.45, 1.35), rot=(0, 0.48, ang), mat=m_petal, noise=0.06, seed=80 + i))

    # Translucent elastic glowing chartreuse bounce sac + pulsing ring rim
    parts.append(add_ico(0.76, 3, loc=(0, 0, 0.68), scale=(1.12, 1.12, 0.72), mat=m_sac))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.58, minor_radius=0.055, location=(0, 0, 0.98))
    torus = bpy.context.active_object
    set_smooth(torus, True)
    set_mat(torus, m_ring)
    parts.append(torus)

    # Floating glowing spore motes hovering above pod
    for i, (dx, dy, dz) in enumerate([(0.32, 0.22, 1.32), (-0.36, 0.18, 1.48), (0.08, -0.34, 1.38), (-0.15, -0.18, 1.62)]):
        parts.append(add_ico(0.075, 1, loc=(dx, dy, dz), mat=m_ring))

    root = join_objects(parts, "Prop_SporePod")
    ground_object(root)
    export_glb("prop_spore_pod.glb")


# ---------------------------------------------------------------------------
# 9. AUTUMN WOOD — prop_maple_tree.glb
# ---------------------------------------------------------------------------
def build_maple_tree():
    clear_scene()
    m_bark = make_mat("Mat_Maple_Bark", "#4A3122", roughness=0.92)
    m_crimson = make_mat("Mat_Maple_Crimson", "#B91C1C", roughness=0.78)
    m_orange = make_mat("Mat_Maple_Orange", "#EA580C", roughness=0.76)
    m_gold = make_mat("Mat_Maple_Gold", "#F59E0B", roughness=0.74)

    parts = []
    # Fluted gnarled maple trunk + exposed roots
    trunk_pts = [(0, 0, 0), (-0.06, 0.04, 0.95), (0.04, -0.05, 1.95), (0.02, 0.02, 2.75)]
    parts.append(add_curved_tube(trunk_pts, [0.42, 0.30, 0.24, 0.18], verts=10, mat=m_bark, flute_amp=0.10, flute_freq=7))
    for i in range(5):
        ang = (i / 5) * math.tau + 0.15
        r_pts = [(math.cos(ang) * 0.20, math.sin(ang) * 0.20, 0.42), (math.cos(ang) * 0.56, math.sin(ang) * 0.56, 0.15), (math.cos(ang) * 0.82, math.sin(ang) * 0.82, 0.02)]
        parts.append(add_curved_tube(r_pts, [0.13, 0.09, 0.03], verts=6, mat=m_bark))

    # 4 heavy spreading autumn limbs
    limbs = [
        [(0.02, 0.0, 2.25), (0.78, 0.42, 2.95), (1.42, 0.65, 3.42)],
        [(0.02, 0.0, 2.32), (-0.82, 0.52, 3.00), (-1.40, 0.88, 3.45)],
        [(0.0, -0.02, 2.20), (-0.58, -0.82, 2.88), (-1.05, -1.35, 3.35)],
        [(0.04, -0.02, 2.28), (0.74, -0.68, 2.92), (1.28, -1.12, 3.30)],
    ]
    for pts in limbs:
        parts.append(add_curved_tube(pts, [0.15, 0.10, 0.05], verts=7, mat=m_bark))

    # Layered multi-tone crimson/orange/gold foliage clusters
    clusters = [
        ((0.0, 0.0, 4.35), 1.15, m_gold),
        ((1.28, 0.55, 3.62), 0.96, m_orange),
        ((-1.25, 0.78, 3.68), 0.95, m_crimson),
        ((-0.92, -1.18, 3.58), 0.92, m_orange),
        ((1.12, -0.96, 3.55), 0.88, m_crimson),
        ((0.55, 1.18, 3.85), 0.82, m_gold),
        ((-0.45, -1.28, 3.82), 0.80, m_gold),
        ((1.65, -0.18, 3.28), 0.72, m_crimson),
        ((-1.62, -0.15, 3.32), 0.74, m_orange),
    ]
    for idx, (pos, r, mat) in enumerate(clusters):
        parts.extend(add_leaf_cloud(pos, r, mat, seed=300 + idx, stretch=(1.22, 1.10, 0.72), lobes=3))

    # Fallen autumn leaf carpet around roots
    rng = random.Random(319)
    for i in range(12):
        ang = rng.uniform(0, math.tau)
        dist = rng.uniform(0.75, 1.95)
        lmat = (m_crimson, m_orange, m_gold)[i % 3]
        parts.append(add_ico(rng.uniform(0.10, 0.18), 1, loc=(math.cos(ang) * dist, math.sin(ang) * dist, 0.02), scale=(1.5, 1.0, 0.12), rot=(0, 0, rng.uniform(0, 3.14)), mat=lmat))

    root = join_objects(parts, "Prop_MapleTree")
    ground_object(root)
    export_glb("prop_maple_tree.glb")


# ---------------------------------------------------------------------------
# 10. AUTUMN WOOD — prop_fallen_log.glb
# ---------------------------------------------------------------------------
def build_fallen_log():
    clear_scene()
    m_bark = make_mat("Mat_Log_Bark", "#523523", roughness=0.92)
    m_inner = make_mat("Mat_Log_Inner", "#8B6242", roughness=0.86)
    m_moss = make_mat("Mat_Log_Moss", "#4B833E", roughness=0.88)
    m_fungi = make_mat("Mat_Log_Fungi", "#E2A85A", roughness=0.72)
    m_fern = make_mat("Mat_Log_Fern", "#3D7A39", roughness=0.80, double_sided=True)

    parts = []
    # Slight curved fluted fallen trunk
    log_pts = [(-1.68, -0.06, 0.38), (-0.82, 0.04, 0.40), (0.08, 0.08, 0.39), (0.98, 0.02, 0.36), (1.72, -0.05, 0.33)]
    parts.append(add_curved_tube(log_pts, [0.44, 0.41, 0.39, 0.36, 0.33], verts=12, mat=m_bark, flute_amp=0.07, flute_freq=8))
    # Inner wood end-caps & splintered broken stubs
    parts.append(add_cyl(0.32, 0.32, 0.08, verts=12, loc=(-1.68, -0.06, 0.38), rot=(0, math.pi / 2, 0), mat=m_inner))
    parts.append(add_cyl(0.24, 0.24, 0.08, verts=12, loc=(1.72, -0.05, 0.33), rot=(0, math.pi / 2, 0), mat=m_inner))
    # Broken side branch stubs
    parts.append(add_cyl(0.14, 0.07, 0.62, verts=8, loc=(-0.48, 0.38, 0.58), rot=(0.95, 0.25, 0.3), mat=m_bark))
    parts.append(add_cyl(0.11, 0.05, 0.48, verts=8, loc=(0.72, -0.32, 0.52), rot=(-0.88, -0.2, 0.4), mat=m_bark))
    # Lush moss cushions draped across the top
    for mx, my, mz, sx in [(-0.78, 0.06, 0.74, 0.65), (0.12, 0.10, 0.72, 0.78), (0.95, 0.02, 0.66, 0.56)]:
        parts.append(add_ico(0.34, 2, loc=(mx, my, mz), scale=(sx / 0.34, 0.92, 0.34), mat=m_moss, noise=0.14, seed=int(abs(mx * 100))))
    # Bracket shelf mushrooms growing in clusters along side
    for fx, fy, fz, sc in [(-0.22, -0.36, 0.44, 0.16), (-0.06, -0.38, 0.36, 0.12), (0.48, 0.36, 0.42, 0.15), (0.64, 0.34, 0.34, 0.11)]:
        parts.append(add_ico(sc, 1, loc=(fx, fy, fz), scale=(1.2, 1.35, 0.30), mat=m_fungi))
    # Small woodland fern fronds at base
    for i in range(6):
        ang = (i / 6) * math.tau + 0.3
        parts.append(add_box((0.52, 0.14, 0.02), loc=(-1.12 + math.cos(ang) * 0.24, 0.42 + math.sin(ang) * 0.24, 0.18), rot=(0.25, -0.42, ang), mat=m_fern))

    root = join_objects(parts, "Prop_FallenLog")
    ground_object(root)
    export_glb("prop_fallen_log.glb")


# ---------------------------------------------------------------------------
# 11. BAMBOO HUSH — prop_bamboo_cluster.glb
# ---------------------------------------------------------------------------
def build_bamboo_cluster():
    clear_scene()
    m_stalk = make_mat("Mat_Bamboo_Stalk", "#5FA838", roughness=0.52)
    m_node = make_mat("Mat_Bamboo_Node", "#3D7525", roughness=0.64)
    m_leaf = make_mat("Mat_Bamboo_Leaf", "#84CC16", roughness=0.68, double_sided=True)
    m_leaf_dark = make_mat("Mat_Bamboo_LeafDark", "#4D7C0F", roughness=0.72, double_sided=True)
    m_stone = make_mat("Mat_Bamboo_Stone", "#6B746E", roughness=0.92)

    parts = []
    # Mossy stones at base
    for i in range(4):
        ang = (i / 4) * math.tau + 0.5
        parts.append(add_ico(0.28 + (i % 2) * 0.08, 1, loc=(math.cos(ang) * 0.42, math.sin(ang) * 0.42, 0.12), scale=(1.25, 0.95, 0.58), mat=m_stone, noise=0.18, seed=110 + i, smooth=False))

    # 10 gracefully curved segmented bamboo culms with raised node rings & leafy branch fans
    stalks = [
        (0.00, 0.00, 5.4, 0.078, 0.06, 0.04),
        (0.32, 0.18, 4.9, 0.072, 0.12, 0.08),
        (-0.28, 0.24, 5.1, 0.074, -0.10, 0.09),
        (0.18, -0.32, 4.5, 0.066, 0.09, -0.12),
        (-0.34, -0.22, 4.7, 0.068, -0.11, -0.08),
        (0.54, -0.06, 3.8, 0.058, 0.15, -0.04),
        (-0.08, 0.52, 4.2, 0.062, -0.04, 0.14),
        (-0.56, 0.06, 3.6, 0.056, -0.16, 0.04),
        (0.42, 0.42, 3.4, 0.054, 0.14, 0.12),
        (-0.22, -0.50, 3.9, 0.060, -0.08, -0.14),
    ]
    for s_idx, (sx, sy, h, r, bx, by) in enumerate(stalks):
        segs = 6
        pts = []
        radii = []
        for k in range(segs + 1):
            t = k / segs
            pts.append((sx + bx * t * t * 3.0, sy + by * t * t * 3.0, h * t))
            radii.append(r * (1.0 - 0.35 * t))
        parts.append(add_curved_tube(pts, radii, verts=8, mat=m_stalk))

        # Raised node rings along culm
        for k in range(1, segs):
            px, py, pz = pts[k]
            nr = radii[k] * 1.24
            parts.append(add_cyl(nr, nr, 0.045, verts=8, loc=(px, py, pz), mat=m_node))
            # Upper node leaf fans
            if k >= 3:
                for side in range(2):
                    yaw = s_idx * 1.1 + k * 0.9 + side * math.pi
                    lx = px + math.cos(yaw) * 0.36
                    ly = py + math.sin(yaw) * 0.36
                    lmat = m_leaf if (k + side) % 2 == 0 else m_leaf_dark
                    parts.append(add_ico(0.32, 1, loc=(lx, ly, pz + 0.08), scale=(1.55, 0.52, 0.24), rot=(0.25, 0.18, yaw), mat=lmat, noise=0.10, seed=s_idx * 10 + k, smooth=False))

    root = join_objects(parts, "Prop_BambooCluster")
    ground_object(root)
    export_glb("prop_bamboo_cluster.glb")


# ---------------------------------------------------------------------------
# 12. BAMBOO HUSH — prop_bamboo_shrine.glb
# ---------------------------------------------------------------------------
def build_bamboo_shrine():
    clear_scene()
    m_stone = make_mat("Mat_BShrine_Stone", "#7C8782", roughness=0.92)
    m_bamboo = make_mat("Mat_BShrine_Bamboo", "#5A8F3D", roughness=0.58)
    m_rope = make_mat("Mat_BShrine_Rope", "#D6B77A", roughness=0.88)
    m_roof = make_mat("Mat_BShrine_Roof", "#2C593A", roughness=0.78)
    m_paper = make_mat("Mat_BShrine_Paper", "#F8FAFC", roughness=0.85, double_sided=True)
    m_jade = make_mat("Mat_BShrine_Jade", "#2DD4BF", roughness=0.16, emission_hex="#14B8A6", emission_strength=3.2)

    parts = []
    # Two-tier stone stepped dais
    parts.append(add_box((2.45, 2.45, 0.20), loc=(0, 0, 0.10), mat=m_stone, bevel=0.03))
    parts.append(add_box((1.95, 1.95, 0.18), loc=(0, 0, 0.29), mat=m_stone, bevel=0.025))
    # Front stone step
    parts.append(add_box((1.05, 0.45, 0.14), loc=(0, 1.32, 0.07), mat=m_stone, bevel=0.02))

    # 4 corner bamboo pillars with rope lashings
    for sx in (-0.76, 0.76):
        for sy in (-0.76, 0.76):
            parts.append(add_cyl(0.095, 0.085, 2.15, verts=10, loc=(sx, sy, 1.42), mat=m_bamboo))
            for rz in (0.55, 1.42, 2.28):
                parts.append(add_cyl(0.115, 0.115, 0.07, verts=10, loc=(sx, sy, rz), mat=m_rope))
    # Horizontal top beams & cross braces
    for sy in (-0.76, 0.76):
        parts.append(add_cyl(0.07, 0.07, 1.85, verts=8, loc=(0, sy, 2.34), rot=(0, math.pi / 2, 0), mat=m_bamboo))
    for sx in (-0.76, 0.76):
        parts.append(add_cyl(0.07, 0.07, 1.85, verts=8, loc=(sx, 0, 2.34), rot=(math.pi / 2, 0, 0), mat=m_bamboo))

    # Sacred shimenawa braided rope & 3 white shide paper talismans across front
    parts.append(add_curved_tube([(-0.76, 0.76, 2.16), (0, 0.80, 1.98), (0.76, 0.76, 2.16)], [0.05, 0.09, 0.05], verts=8, mat=m_rope))
    for px in (-0.36, 0.0, 0.36):
        parts.append(add_box((0.09, 0.015, 0.26), loc=(px, 0.80, 1.84), rot=(0.06, 0, 0.15 * px), mat=m_paper))

    # Double-eave curved pavilion roof + bamboo ridge
    parts.append(add_cyl(1.82, 0.72, 0.56, verts=4, loc=(0, 0, 2.66), rot=(0, 0, math.pi / 4), mat=m_roof, smooth=False))
    parts.append(add_cyl(1.22, 0.14, 0.52, verts=4, loc=(0, 0, 3.16), rot=(0, 0, math.pi / 4), mat=m_roof, smooth=False))
    parts.append(add_cyl(0.08, 0.08, 0.45, verts=8, loc=(0, 0, 3.44), rot=(0, math.pi / 2, 0), mat=m_bamboo))

    # Central stone pedestal + hovering jade wind-chime orb
    parts.append(add_cyl(0.32, 0.24, 0.42, verts=8, loc=(0, 0, 0.59), mat=m_stone, smooth=False))
    parts.append(add_cyl(0.014, 0.014, 0.78, verts=6, loc=(0, 0, 1.98), mat=m_rope))
    parts.append(add_ico(0.28, 2, loc=(0, 0, 1.48), mat=m_jade))

    root = join_objects(parts, "Prop_BambooShrine")
    ground_object(root)
    export_glb("prop_bamboo_shrine.glb")


# ---------------------------------------------------------------------------
# 13. MISTY FEN — prop_cypress_tree.glb
# ---------------------------------------------------------------------------
def build_cypress_tree():
    clear_scene()
    m_bark = make_mat("Mat_Cypress_Bark", "#4B443B", roughness=0.94)
    m_canopy = make_mat("Mat_Cypress_Canopy", "#3E5C45", roughness=0.84)
    m_canopy_dark = make_mat("Mat_Cypress_CanopyDark", "#2B4434", roughness=0.88)
    m_moss = make_mat("Mat_Cypress_Moss", "#7F9B6C", roughness=0.86, double_sided=True)

    parts = []
    # Flared buttress trunk
    trunk_pts = [(0, 0, 0), (0.06, -0.04, 1.1), (-0.08, 0.06, 2.2), (0.02, 0.02, 3.15)]
    parts.append(add_curved_tube(trunk_pts, [0.68, 0.36, 0.25, 0.18], verts=10, mat=m_bark, flute_amp=0.16, flute_freq=6))

    # 6 dramatic buttress roots + cypress "knees" poking out of mud
    for i in range(6):
        ang = (i / 6) * math.tau + 0.2
        r_pts = [(math.cos(ang) * 0.28, math.sin(ang) * 0.28, 0.92), (math.cos(ang) * 0.72, math.sin(ang) * 0.72, 0.26), (math.cos(ang) * 1.15, math.sin(ang) * 1.15, 0.02)]
        parts.append(add_curved_tube(r_pts, [0.18, 0.12, 0.04], verts=6, mat=m_bark))
        if i % 2 == 0:
            kx, ky = math.cos(ang + 0.35) * 1.12, math.sin(ang + 0.35) * 1.12
            parts.append(add_cyl(0.09, 0.03, 0.42, verts=7, loc=(kx, ky, 0.20), mat=m_bark))

    # Wide gnarled limbs
    for i in range(4):
        ang = (i / 4) * math.tau + 0.45
        l_pts = [(0, 0, 2.55), (math.cos(ang) * 0.92, math.sin(ang) * 0.92, 3.10), (math.cos(ang) * 1.65, math.sin(ang) * 1.65, 3.35)]
        parts.append(add_curved_tube(l_pts, [0.14, 0.09, 0.04], verts=6, mat=m_bark))

    # Broad flat-topped swamp canopy
    canopies = [
        ((0, 0, 3.92), 1.32, m_canopy),
        ((1.48, 0.65, 3.55), 0.95, m_canopy_dark),
        ((-1.42, 0.72, 3.58), 0.92, m_canopy),
        ((-0.78, -1.35, 3.52), 0.94, m_canopy_dark),
        ((0.92, -1.25, 3.50), 0.90, m_canopy),
    ]
    for idx, (pos, r, mat) in enumerate(canopies):
        parts.extend(add_leaf_cloud(pos, r, mat, seed=400 + idx, stretch=(1.35, 1.25, 0.46), lobes=3))

    # Draped curtains of hanging Spanish moss
    rng = random.Random(433)
    for i in range(14):
        ang = (i / 14) * math.tau + rng.uniform(-0.15, 0.15)
        rad = rng.uniform(0.85, 1.85)
        h = rng.uniform(0.95, 1.65)
        parts.append(add_cyl(0.09, 0.02, h, verts=5, loc=(math.cos(ang) * rad, math.sin(ang) * rad, 3.25 - h * 0.5), mat=m_moss, smooth=False))

    root = join_objects(parts, "Prop_CypressTree")
    ground_object(root)
    export_glb("prop_cypress_tree.glb")


# ---------------------------------------------------------------------------
# 14. MISTY FEN — prop_swamp_reed.glb
# ---------------------------------------------------------------------------
def build_swamp_reed():
    clear_scene()
    m_mud = make_mat("Mat_Reed_Mud", "#3C463B", roughness=0.92)
    m_stalk = make_mat("Mat_Reed_Stalk", "#4E7843", roughness=0.78, double_sided=True)
    m_blade = make_mat("Mat_Reed_Blade", "#65934F", roughness=0.74, double_sided=True)
    m_cattail = make_mat("Mat_Reed_Cattail", "#5C341E", roughness=0.90)
    m_lily = make_mat("Mat_Reed_Lily", "#3B7A4A", roughness=0.65)

    parts = []
    # Mossy mud tussock base + lily pads
    parts.append(add_ico(0.92, 2, loc=(0, 0, 0.06), scale=(1.25, 1.15, 0.22), mat=m_mud, noise=0.14, seed=140))
    for lx, ly, lr in [(0.92, 0.35, 0.26), (-0.84, -0.45, 0.22), (0.25, -0.95, 0.24)]:
        parts.append(add_cyl(lr, lr, 0.02, verts=10, loc=(lx, ly, 0.02), mat=m_lily))

    rng = random.Random(144)
    # 14 cattail reeds with curved stems and velvety brown heads
    for i in range(14):
        ang = rng.uniform(0, math.tau)
        dist = rng.uniform(0.08, 0.78)
        h = rng.uniform(1.35, 2.25)
        lean_x = math.cos(ang) * rng.uniform(0.10, 0.36)
        lean_y = math.sin(ang) * rng.uniform(0.10, 0.36)
        sx, sy = math.cos(ang) * dist, math.sin(ang) * dist
        pts = [(sx, sy, 0.04), (sx + lean_x * 0.45, sy + lean_y * 0.45, h * 0.55), (sx + lean_x, sy + lean_y, h)]
        parts.append(add_curved_tube(pts, [0.026, 0.020, 0.012], verts=6, mat=m_stalk))
        # Cattail cylinder head near top
        cx, cy, cz = sx + lean_x * 0.85, sy + lean_y * 0.85, h * 0.84
        parts.append(add_cyl(0.052, 0.048, 0.30, verts=8, loc=(cx, cy, cz), rot=(lean_y * 0.4, -lean_x * 0.4, 0), mat=m_cattail))

    # 22 arching sedge leaf blades for lush stealth silhouette
    for i in range(22):
        ang = (i / 22) * math.tau + rng.uniform(-0.1, 0.1)
        dist = rng.uniform(0.18, 0.88)
        h = rng.uniform(0.95, 1.75)
        sx, sy = math.cos(ang) * dist, math.sin(ang) * dist
        parts.append(add_box((0.08, 0.016, h), loc=(sx + math.cos(ang) * 0.24, sy + math.sin(ang) * 0.24, h * 0.44), rot=(math.sin(ang) * 0.38, -math.cos(ang) * 0.38, ang), mat=m_blade))

    root = join_objects(parts, "Prop_SwampReed")
    ground_object(root)
    export_glb("prop_swamp_reed.glb")


# ---------------------------------------------------------------------------
# 15. RED DUNES — prop_desert_cactus.glb
# ---------------------------------------------------------------------------
def build_desert_cactus():
    clear_scene()
    m_cactus = make_mat("Mat_Cactus_Body", "#3F7D47", roughness=0.78)
    m_flower = make_mat("Mat_Cactus_Flower", "#FACC15", roughness=0.45, emission_hex="#EAB308", emission_strength=0.45)
    m_sand_rock = make_mat("Mat_Cactus_Rock", "#B4603C", roughness=0.92)

    parts = []
    # Red sandstone rubble at base
    for i in range(5):
        ang = (i / 5) * math.tau + 0.3
        parts.append(add_ico(0.24 + (i % 2) * 0.08, 1, loc=(math.cos(ang) * 0.46, math.sin(ang) * 0.46, 0.12), scale=(1.35, 0.95, 0.55), mat=m_sand_rock, noise=0.20, seed=150 + i, smooth=False))

    # 12-ribbed fluted main saguaro column
    main_pts = [(0, 0, 0), (0.02, 0, 1.0), (0, 0.02, 2.1), (0, 0, 3.05)]
    parts.append(add_curved_tube(main_pts, [0.30, 0.29, 0.27, 0.22], verts=18, mat=m_cactus, flute_amp=0.11, flute_freq=9))
    parts.append(add_ico(0.22, 2, loc=(0, 0, 3.08), scale=(1.0, 1.0, 0.72), mat=m_cactus))

    # 3 asymmetrical curved ribbed arms
    arms = [
        ([(0.20, 0.0, 1.35), (0.68, 0.04, 1.48), (0.80, 0.05, 1.98), (0.78, 0.05, 2.58)], [0.20, 0.18, 0.17, 0.15]),
        ([(-0.20, 0.08, 1.72), (-0.64, 0.18, 1.84), (-0.74, 0.22, 2.28), (-0.72, 0.22, 2.75)], [0.18, 0.16, 0.15, 0.13]),
        ([(0.05, -0.20, 1.08), (0.14, -0.58, 1.22), (0.18, -0.66, 1.65), (0.18, -0.64, 2.02)], [0.16, 0.14, 0.13, 0.12]),
    ]
    for pts, rads in arms:
        parts.append(add_curved_tube(pts, rads, verts=14, mat=m_cactus, flute_amp=0.10, flute_freq=7))
        tip = pts[-1]
        parts.append(add_ico(rads[-1], 2, loc=tip, scale=(1.0, 1.0, 0.75), mat=m_cactus))
        # Crown of desert blossoms on each tip
        for k in range(4):
            a = (k / 4) * math.tau
            parts.append(add_ico(0.075, 1, loc=(tip[0] + math.cos(a) * 0.09, tip[1] + math.sin(a) * 0.09, tip[2] + 0.12), scale=(1.0, 1.0, 0.65), mat=m_flower))

    # Main crown blossoms
    for k in range(5):
        a = (k / 5) * math.tau
        parts.append(add_ico(0.09, 1, loc=(math.cos(a) * 0.11, math.sin(a) * 0.11, 3.24), scale=(1.0, 1.0, 0.68), mat=m_flower))

    root = join_objects(parts, "Prop_DesertCactus")
    ground_object(root)
    export_glb("prop_desert_cactus.glb")


# ---------------------------------------------------------------------------
# 16. RED DUNES — prop_sandstone_arch.glb
# ---------------------------------------------------------------------------
def build_sandstone_arch():
    clear_scene()
    m_red = make_mat("Mat_Arch_Red", "#B54A2C", roughness=0.92)
    m_ochre = make_mat("Mat_Arch_Ochre", "#D27944", roughness=0.90)
    m_dark = make_mat("Mat_Arch_Dark", "#8A3520", roughness=0.94)
    m_scrub = make_mat("Mat_Arch_Scrub", "#7E8C4B", roughness=0.86)

    parts = []
    # Horizontally stratified sedimentary arch built from sculpted rock slabs along an asymmetric arc
    stations = 15
    for i in range(stations):
        t = i / (stations - 1)
        ang = math.pi * t
        x = -2.35 * math.cos(ang)
        z = 0.25 + 3.15 * math.sin(ang) + (0.18 if t > 0.5 else 0.0) * math.sin(ang * 2)
        y = 0.14 * math.sin(t * math.pi * 2)
        thick = 0.92 - 0.36 * math.sin(ang)
        depth = 1.05 - 0.28 * math.sin(ang)
        mat = (m_dark, m_red, m_ochre)[i % 3]
        parts.append(add_ico(thick, 2, loc=(x, y, z), scale=(1.15, depth / thick, 0.72), rot=(0, (t - 0.5) * 1.4, 0), mat=mat, noise=0.16, seed=160 + i, smooth=False))

    # Broad stepped sedimentary base buttresses & talus boulders
    for side in (-1, 1):
        for tier, (w, d, h, z, mat) in enumerate([
            (1.65, 1.45, 0.55, 0.28, m_dark),
            (1.38, 1.25, 0.48, 0.76, m_red),
            (1.12, 1.08, 0.42, 1.18, m_ochre),
        ]):
            parts.append(add_ico(0.72, 1, loc=(side * 2.38, 0.05 * side, z), scale=(w / 1.44, d / 1.44, h / 1.44), mat=mat, noise=0.18, seed=180 + tier * 5 + side, smooth=False))
        parts.append(add_ico(0.42, 1, loc=(side * 3.15, 0.48 * side, 0.22), scale=(1.3, 1.0, 0.65), mat=m_red, noise=0.22, seed=195 + side, smooth=False))
        parts.append(add_ico(0.28, 1, loc=(side * 2.75, -0.72 * side, 0.18), scale=(1.2, 0.9, 0.7), mat=m_scrub, noise=0.22, seed=199 + side, smooth=False))

    root = join_objects(parts, "Prop_SandstoneArch")
    ground_object(root)
    export_glb("prop_sandstone_arch.glb")


# ---------------------------------------------------------------------------
# 17. FLOWER MEADOW — prop_sunflower_patch.glb
# ---------------------------------------------------------------------------
def build_sunflower_patch():
    clear_scene()
    m_stem = make_mat("Mat_Sun_Stem", "#488535", roughness=0.80)
    m_leaf = make_mat("Mat_Sun_Leaf", "#5EA340", roughness=0.76, double_sided=True)
    m_center = make_mat("Mat_Sun_Center", "#472512", roughness=0.92)
    m_petal = make_mat("Mat_Sun_Petal", "#FACC15", roughness=0.52)
    m_petal_inner = make_mat("Mat_Sun_PetalInner", "#F59E0B", roughness=0.56)

    parts = []
    flowers = [
        (0.00, 0.00, 1.65, 0.26, 0.18),
        (0.38, 0.22, 1.42, 0.23, 0.82),
        (-0.36, 0.24, 1.36, 0.22, -0.65),
        (0.24, -0.36, 1.24, 0.20, 1.45),
        (-0.28, -0.30, 1.18, 0.20, -1.35),
        (0.54, -0.10, 1.02, 0.18, 0.40),
        (-0.52, -0.02, 1.08, 0.19, -0.95),
    ]
    for f_idx, (fx, fy, h, r, yaw) in enumerate(flowers):
        pts = [(fx, fy, 0.0), (fx + math.cos(yaw) * 0.06, fy + math.sin(yaw) * 0.06, h * 0.55), (fx + math.cos(yaw) * 0.10, fy + math.sin(yaw) * 0.10, h)]
        parts.append(add_curved_tube(pts, [0.042, 0.034, 0.026], verts=7, mat=m_stem))
        # Broad heart leaves along stalk
        for lz_ratio, side in ((0.35, 1), (0.62, -1)):
            la = yaw + side * 1.4
            parts.append(add_ico(0.18, 1, loc=(fx + math.cos(la) * 0.18, fy + math.sin(la) * 0.18, h * lz_ratio), scale=(1.45, 0.85, 0.14), rot=(0.25, 0.15, la), mat=m_leaf))

        # Flower head tilted toward sun
        hx, hy, hz = pts[-1]
        head_parts = []
        head_parts.append(add_cyl(r * 0.72, r * 0.68, 0.08, verts=12, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), mat=m_center))
        # Outer & inner layered petals
        for p in range(12):
            ang = (p / 12) * math.tau
            head_parts.append(add_ico(r * 0.34, 1, loc=(math.cos(ang) * r * 0.92, 0.01, math.sin(ang) * r * 0.92), scale=(1.45, 0.18, 0.52), rot=(0, -ang, 0), mat=m_petal))
        for p in range(8):
            ang = (p / 8) * math.tau + 0.2
            head_parts.append(add_ico(r * 0.26, 1, loc=(math.cos(ang) * r * 0.72, 0.03, math.sin(ang) * r * 0.72), scale=(1.3, 0.16, 0.45), rot=(0, -ang, 0), mat=m_petal_inner))
        head = join_objects(head_parts, f"SunHead_{f_idx}")
        head.location = (hx, hy, hz)
        head.rotation_euler = (-0.42, 0, yaw)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        parts.append(head)

    root = join_objects(parts, "Prop_SunflowerPatch")
    ground_object(root)
    export_glb("prop_sunflower_patch.glb")


# ---------------------------------------------------------------------------
# 18. FLOWER MEADOW — prop_meadow_windmill.glb
# ---------------------------------------------------------------------------
def build_meadow_windmill():
    clear_scene()
    m_stone = make_mat("Mat_Mill_Stone", "#8B8E8F", roughness=0.92)
    m_plaster = make_mat("Mat_Mill_Plaster", "#F4EAD5", roughness=0.86)
    m_wood = make_mat("Mat_Mill_Wood", "#7A4F2B", roughness=0.84)
    m_roof = make_mat("Mat_Mill_Roof", "#A93B2C", roughness=0.76)
    m_sail = make_mat("Mat_Mill_Sail", "#FFF9EC", roughness=0.80, double_sided=True)
    m_glow = make_mat("Mat_Mill_Window", "#FDE047", roughness=0.25, emission_hex="#FACC15", emission_strength=2.2)

    parts = []
    # Stone foundation plinth + doorstep
    parts.append(add_cyl(1.42, 1.32, 0.72, verts=8, loc=(0, 0, 0.36), mat=m_stone, smooth=False))
    parts.append(add_box((0.88, 0.42, 0.16), loc=(0, 1.42, 0.08), mat=m_stone, bevel=0.02))
    # Tapered plaster octagonal tower
    parts.append(add_cyl(1.26, 0.88, 3.15, verts=8, loc=(0, 0, 2.28), mat=m_plaster, smooth=False))
    # Timber corner posts & horizontal belt beams
    for i in range(8):
        ang = (i / 8) * math.tau + math.pi / 8
        parts.append(add_box((0.10, 0.10, 3.18), loc=(math.cos(ang) * 1.06, math.sin(ang) * 1.06, 2.28), rot=(math.sin(ang) * 0.11, -math.cos(ang) * 0.11, ang), mat=m_wood))
    for z, r in ((0.76, 1.30), (2.25, 1.12), (3.82, 0.94)):
        parts.append(add_cyl(r, r, 0.10, verts=8, loc=(0, 0, z), mat=m_wood, smooth=False))

    # Arched wooden door on front + glowing shuttered window
    parts.append(add_box((0.68, 0.16, 1.12), loc=(0, 1.24, 0.72), mat=m_wood, bevel=0.02))
    parts.append(add_box((0.46, 0.12, 0.50), loc=(0, 1.06, 2.35), mat=m_glow, bevel=0.01))
    parts.append(add_box((0.54, 0.14, 0.08), loc=(0, 1.08, 2.08), mat=m_wood))
    parts.append(add_box((0.54, 0.14, 0.08), loc=(0, 1.08, 2.62), mat=m_wood))

    # Shingled conical cap roof + finial
    parts.append(add_cyl(1.18, 0.08, 1.35, verts=8, loc=(0, 0, 4.52), mat=m_roof, smooth=False))
    parts.append(add_ico(0.12, 1, loc=(0, 0, 5.24), mat=m_wood))

    # Windmill rotor hub + 4 detailed latticed sail blades
    hub_y, hub_z = 1.12, 3.68
    parts.append(add_cyl(0.20, 0.18, 0.56, verts=10, loc=(0, hub_y - 0.12, hub_z), rot=(math.pi / 2, 0, 0), mat=m_wood))
    for i in range(4):
        ang = i * (math.pi / 2) + 0.38
        blade_parts = []
        # Main spar
        blade_parts.append(add_box((0.09, 0.07, 2.28), loc=(0, 0, 1.14), mat=m_wood))
        # Latticed sail cloth & crossbars
        blade_parts.append(add_box((0.52, 0.025, 1.72), loc=(0.28, 0.02, 1.34), rot=(0, 0, 0.06), mat=m_sail))
        for rz in (0.58, 0.96, 1.34, 1.72, 2.12):
            blade_parts.append(add_box((0.56, 0.045, 0.045), loc=(0.28, 0, rz), mat=m_wood))
        blade = join_objects(blade_parts, f"Blade_{i}")
        blade.location = (0, hub_y + 0.12, hub_z)
        blade.rotation_euler = (0, ang, 0)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        parts.append(blade)

    root = join_objects(parts, "Prop_MeadowWindmill")
    ground_object(root)
    export_glb("prop_meadow_windmill.glb")


# ---------------------------------------------------------------------------
# 19. THE QUIET SHORE — prop_palm_tree.glb
# ---------------------------------------------------------------------------
def build_palm_tree():
    clear_scene()
    m_trunk = make_mat("Mat_Palm_Trunk", "#946A45", roughness=0.90)
    m_ring = make_mat("Mat_Palm_Ring", "#755032", roughness=0.94)
    m_frond = make_mat("Mat_Palm_Frond", "#4A9E3C", roughness=0.72, double_sided=True)
    m_frond_light = make_mat("Mat_Palm_FrondLight", "#6CC24A", roughness=0.68, double_sided=True)
    m_coco = make_mat("Mat_Palm_Coconut", "#5C351B", roughness=0.84)

    parts = []
    # Gracefully arcing ringed palm trunk
    segs = 11
    pts = []
    radii = []
    for k in range(segs + 1):
        t = k / segs
        x = 0.92 * (t ** 1.55)
        y = 0.22 * math.sin(t * math.pi)
        z = 4.55 * t
        pts.append((x, y, z))
        radii.append(0.30 * (1.0 - 0.52 * t))
    parts.append(add_curved_tube(pts, radii, verts=10, mat=m_trunk))
    # Stacked bark collar rings along trunk
    for k in range(1, segs):
        px, py, pz = pts[k]
        r = radii[k] * 1.14
        parts.append(add_cyl(r, r * 0.94, 0.14, verts=9, loc=(px, py, pz), mat=m_ring, smooth=False))

    top_x, top_y, top_z = pts[-1]
    # Cluster of 5 coconuts tucked under crown
    for i in range(5):
        a = (i / 5) * math.tau
        parts.append(add_ico(0.14, 2, loc=(top_x + math.cos(a) * 0.24, top_y + math.sin(a) * 0.24, top_z - 0.14), scale=(0.95, 0.95, 1.18), mat=m_coco))

    # 10 arched pinnate palm fronds with curved ribs & leaflet segments
    for i in range(10):
        yaw = (i / 10) * math.tau + (0.15 if i % 2 == 0 else 0.0)
        tier_z = 0.16 if i % 2 == 0 else -0.02
        length = 2.15 if i % 2 == 0 else 1.85
        f_mat = m_frond_light if i % 2 == 0 else m_frond
        f_pts = []
        for s in range(5):
            st = s / 4
            dist = st * length
            arc_z = math.sin(st * math.pi * 0.72) * 0.62 - (st ** 2) * 0.85
            f_pts.append((top_x + math.cos(yaw) * dist, top_y + math.sin(yaw) * dist, top_z + tier_z + arc_z))
        parts.append(add_curved_tube(f_pts, [0.05, 0.04, 0.032, 0.022, 0.01], verts=5, mat=m_frond))
        # Leaflet blades along each frond
        for s in range(1, 5):
            px, py, pz = f_pts[s]
            width = 0.56 * math.sin((s / 4.5) * math.pi)
            for side in (-1, 1):
                lx = px - math.sin(yaw) * side * width * 0.55
                ly = py + math.cos(yaw) * side * width * 0.55
                parts.append(add_box((0.46, width, 0.02), loc=(lx, ly, pz - 0.08), rot=(side * 0.42, 0.18 * s, yaw), mat=f_mat))

    root = join_objects(parts, "Prop_PalmTree")
    ground_object(root)
    export_glb("prop_palm_tree.glb")


# ---------------------------------------------------------------------------
# 20. THE QUIET SHORE — prop_driftwood_boat.glb
# ---------------------------------------------------------------------------
def build_driftwood_boat():
    clear_scene()
    m_hull = make_mat("Mat_Boat_Hull", "#8C694A", roughness=0.90)
    m_trim = make_mat("Mat_Boat_Trim", "#5E432C", roughness=0.88)
    m_oar = make_mat("Mat_Boat_Oar", "#B58E63", roughness=0.82)
    m_rope = make_mat("Mat_Boat_Rope", "#D6C29F", roughness=0.92)
    m_post = make_mat("Mat_Boat_Post", "#6E5238", roughness=0.92)

    parts = []
    # Curved clinker-planked open hull via bmesh lofting
    mesh = bpy.data.meshes.new("BoatHull")
    hull = bpy.data.objects.new("BoatHull", mesh)
    bpy.context.collection.objects.link(hull)
    bm = bmesh.new()

    stations = [
        (-1.62, 0.08, 0.54, 0.24),
        (-1.12, 0.56, 0.48, 0.04),
        (-0.35, 0.80, 0.44, 0.00),
        (0.45, 0.78, 0.44, 0.00),
        (1.18, 0.52, 0.48, 0.06),
        (1.68, 0.06, 0.58, 0.26),
    ]
    outer_rings = []
    inner_rings = []
    for x, w, top_z, bot_z in stations:
        prof = [
            (x, -w, top_z),
            (x, -w * 0.84, (top_z + bot_z) * 0.42),
            (x, -w * 0.42, bot_z),
            (x, w * 0.42, bot_z),
            (x, w * 0.84, (top_z + bot_z) * 0.42),
            (x, w, top_z),
        ]
        outer_rings.append([bm.verts.new(Vector(p)) for p in prof])
        inner_prof = [
            (x, -w * 0.88, top_z - 0.02),
            (x, -w * 0.72, (top_z + bot_z) * 0.46),
            (x, -w * 0.36, bot_z + 0.07),
            (x, w * 0.36, bot_z + 0.07),
            (x, w * 0.72, (top_z + bot_z) * 0.46),
            (x, w * 0.88, top_z - 0.02),
        ]
        inner_rings.append([bm.verts.new(Vector(p)) for p in inner_prof])

    for i in range(len(stations) - 1):
        for k in range(5):
            bm.faces.new((outer_rings[i][k], outer_rings[i + 1][k], outer_rings[i + 1][k + 1], outer_rings[i][k + 1]))
            bm.faces.new((inner_rings[i][k + 1], inner_rings[i + 1][k + 1], inner_rings[i + 1][k], inner_rings[i][k]))
        # Gunwale top rim left & right
        bm.faces.new((outer_rings[i][0], inner_rings[i][0], inner_rings[i + 1][0], outer_rings[i + 1][0]))
        bm.faces.new((outer_rings[i][5], outer_rings[i + 1][5], inner_rings[i + 1][5], inner_rings[i][5]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(hull, False)
    set_mat(hull, m_hull)
    parts.append(hull)

    # Interior floor planks & 2 thwart benches
    parts.append(add_box((2.15, 0.72, 0.06), loc=(0.02, 0, 0.09), mat=m_trim))
    parts.append(add_box((0.28, 1.44, 0.06), loc=(-0.38, 0, 0.34), mat=m_trim, bevel=0.01))
    parts.append(add_box((0.28, 1.38, 0.06), loc=(0.48, 0, 0.34), mat=m_trim, bevel=0.01))
    # Wooden oar resting diagonally across gunwale
    parts.append(add_cyl(0.026, 0.024, 2.05, verts=8, loc=(0.12, 0.24, 0.46), rot=(0.14, 1.44, 0.45), mat=m_oar))
    parts.append(add_box((0.52, 0.16, 0.025), loc=(1.04, 0.56, 0.56), rot=(0.14, 0.12, 0.45), mat=m_oar, bevel=0.006))
    # Weathered mooring post & coiled rope at bow
    parts.append(add_cyl(0.10, 0.085, 0.86, verts=8, loc=(2.05, 0.32, 0.40), rot=(0.08, -0.10, 0), mat=m_post))
    parts.append(add_curved_tube([(1.64, 0.0, 0.52), (1.84, 0.16, 0.44), (2.05, 0.32, 0.54)], [0.022, 0.020, 0.022], verts=6, mat=m_rope))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.14, minor_radius=0.028, location=(2.05, 0.32, 0.55))
    coil = bpy.context.active_object
    set_mat(coil, m_rope)
    parts.append(coil)

    root = join_objects(parts, "Prop_DriftwoodBoat")
    root.rotation_euler = (0.04, 0.08, 0.18)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    ground_object(root)
    export_glb("prop_driftwood_boat.glb")


def main():
    print("=== Building 20 High-Detail Stylized Biome Map Assets ===")
    builders = [
        build_camp_tent,
        build_wooden_signpost,
        build_snow_pine,
        build_ice_crystal,
        build_sakura_tree,
        build_stone_lantern,
        build_giant_glowshroom,
        build_spore_pod,
        build_maple_tree,
        build_fallen_log,
        build_bamboo_cluster,
        build_bamboo_shrine,
        build_cypress_tree,
        build_swamp_reed,
        build_desert_cactus,
        build_sandstone_arch,
        build_sunflower_patch,
        build_meadow_windmill,
        build_palm_tree,
        build_driftwood_boat,
    ]
    for fn in builders:
        fn()
    print("=== All 20 High-Detail Biome Assets Generated Successfully ===")


if __name__ == "__main__":
    main()
