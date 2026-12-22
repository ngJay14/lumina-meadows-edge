"""
Lumina: Meadow's Edge — Core & Landmark Map Assets High-Detail Upgrade (Blender Headless)
Upgrades the 12 foundational map assets across all biomes in public/models/:
  1.  prop_pine_tree.glb          (Multi-bough conifer with root flare & layered needle clusters)
  2.  prop_oak_tree.glb           (Gnarled ancient oak with spreading limbs & multi-lobe canopy)
  3.  prop_rock.glb               (Stratified mossy wilderness boulder cluster + pebbles)
  4.  prop_mushroom_cluster.glb   (Bioluminescent forest mushroom cluster on mossy root)
  5.  prop_flower_bush.glb        (Lush leafy wildflower bush with multi-color blossoms)
  6.  prop_ruin_arch.glb          (Carved weathered sandstone/marble ruin arch with keystone & vines)
  7.  stealth_bush.glb            (Dense multi-layer tactical concealment fern/shrub ring)
  8.  mud_puddle.glb              (Organic layered mire puddle with glossy center & mossy rim)
  9.  prop_shrine.glb             (Spirit Healing Shrine — tiered lotus altar + glowing crystal spire)
  10. wind_shrine.glb             (Wind Boost Shrine — carved obelisk with floating rune rings)
  11. forge_altar.glb             (Ancient Forge Altar — stone hearth + glowing coals + iron anvil + hammer)
  12. torch.glb                   (Wayfarer Torch Beacon — stone base + iron brazier + glowing flame)
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Vector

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


def make_mat(name, hex_color, roughness=0.82, metallic=0.0, emission_hex=None, emission_strength=0.0, double_sided=False):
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


def set_smooth(obj, smooth=True):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = smooth


def join_objects(objs, name):
    valid = [o for o in objs if o is not None]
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


def ground_object(obj, z_offset=0.0):
    bpy.context.view_layer.update()
    min_z = min((obj.matrix_world @ Vector(b)).z for b in obj.bound_box)
    obj.location.z -= min_z - z_offset
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"  [OK] {filename:<30s} ({os.path.getsize(out_path) / 1024.0:5.1f} KB)")


def add_box(size=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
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


def add_cyl(r1=0.5, r2=0.5, depth=1.0, verts=12, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, smooth=True):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    set_smooth(obj, smooth)
    if mat:
        set_mat(obj, mat)
    return obj


def add_ico(radius=0.5, subdiv=2, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), mat=None, noise=0.0, seed=0, smooth=True):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if noise > 0:
        rng = random.Random(seed)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for v in bm.verts:
            v.co *= 1.0 + rng.uniform(-noise, noise)
        bm.to_mesh(obj.data)
        bm.free()
    set_smooth(obj, smooth)
    if mat:
        set_mat(obj, mat)
    return obj


def add_curved_tube(points, radii, verts=10, mat=None, smooth=True, flute_amp=0.0, flute_freq=6):
    mesh = bpy.data.meshes.new("Tube")
    obj = bpy.data.objects.new("Tube", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    n = len(points)
    prev_up = Vector((0, 0, 1))
    for i, pt in enumerate(points):
        p = Vector(pt)
        tangent = (Vector(points[min(n - 1, i + 1)]) - Vector(points[max(0, i - 1)])).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((0, 0, 1))
        ref = Vector((1, 0, 0)) if abs(tangent.dot(Vector((0, 0, 1)))) > 0.92 else Vector((0, 0, 1))
        side = tangent.cross(ref).normalized()
        up = side.cross(tangent).normalized()
        if i > 0 and up.dot(prev_up) < 0:
            up = -up
            side = -side
        prev_up = up
        ring = []
        for k in range(verts):
            ang = (k / verts) * math.tau
            flute = 1.0 + (flute_amp * math.cos(ang * flute_freq) if flute_amp > 0 else 0.0)
            ring.append(bm.verts.new(p + (side * math.cos(ang) + up * math.sin(ang)) * (radii[i] * flute)))
        rings.append(ring)
    for i in range(n - 1):
        for k in range(verts):
            kn = (k + 1) % verts
            bm.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(obj, smooth)
    if mat:
        set_mat(obj, mat)
    return obj


# 1. prop_pine_tree.glb
def build_pine_tree():
    clear_scene()
    m_bark = make_mat("Mat_Pine_Bark", "#523826", roughness=0.92)
    m_dark = make_mat("Mat_Pine_LeafDark", "#2A5E3D", roughness=0.84)
    m_mid = make_mat("Mat_Pine_LeafMid", "#3E7D4B", roughness=0.80)
    m_light = make_mat("Mat_Pine_LeafLight", "#5EA35B", roughness=0.76)

    parts = []
    parts.append(add_curved_tube([(0, 0, 0), (0.04, 0.02, 1.3), (-0.02, 0.04, 2.7), (0, 0, 4.4)], [0.30, 0.22, 0.14, 0.04], verts=9, mat=m_bark, flute_amp=0.08, flute_freq=5))
    for i in range(4):
        ang = (i / 4) * math.tau + 0.3
        parts.append(add_curved_tube([(math.cos(ang) * 0.14, math.sin(ang) * 0.14, 0.42), (math.cos(ang) * 0.46, math.sin(ang) * 0.46, 0.06)], [0.11, 0.04], verts=6, mat=m_bark))

    tiers = [(1.25, 1.62, 8, m_dark), (1.98, 1.38, 7, m_dark), (2.68, 1.12, 7, m_mid), (3.34, 0.86, 6, m_mid), (3.92, 0.58, 5, m_light)]
    rng = random.Random(501)
    for idx, (z, spread, n_b, mat) in enumerate(tiers):
        parts.append(add_cyl(spread * 0.68, spread * 0.16, 0.72, verts=8, loc=(0, 0, z + 0.14), mat=mat, smooth=False))
        for b in range(n_b):
            ang = (b / n_b) * math.tau + idx * 0.45
            blen = spread * rng.uniform(0.88, 1.10)
            parts.append(add_ico(blen * 0.34, 1, loc=(math.cos(ang) * blen * 0.52, math.sin(ang) * blen * 0.52, z - 0.10), scale=(1.35, 0.84, 0.48), rot=(0, 0.28, ang), mat=mat, noise=0.14, seed=idx * 20 + b, smooth=False))
    parts.append(add_cyl(0.32, 0.02, 0.78, verts=7, loc=(0, 0, 4.54), mat=m_light, smooth=False))

    root = join_objects(parts, "Prop_PineTree")
    ground_object(root)
    export_glb("prop_pine_tree.glb")


# 2. prop_oak_tree.glb
def build_oak_tree():
    clear_scene()
    m_bark = make_mat("Mat_Oak_Bark", "#583B28", roughness=0.92)
    m_dark = make_mat("Mat_Oak_LeafDark", "#3B6E3A", roughness=0.84)
    m_mid = make_mat("Mat_Oak_LeafMid", "#559449", roughness=0.80)
    m_light = make_mat("Mat_Oak_LeafLight", "#76B85C", roughness=0.76)

    parts = []
    parts.append(add_curved_tube([(0, 0, 0), (0.06, -0.04, 1.0), (-0.04, 0.05, 2.0), (0, 0, 2.75)], [0.46, 0.34, 0.27, 0.20], verts=10, mat=m_bark, flute_amp=0.10, flute_freq=6))
    for i in range(5):
        ang = (i / 5) * math.tau + 0.1
        parts.append(add_curved_tube([(math.cos(ang) * 0.22, math.sin(ang) * 0.22, 0.50), (math.cos(ang) * 0.62, math.sin(ang) * 0.62, 0.16), (math.cos(ang) * 0.90, math.sin(ang) * 0.90, 0.02)], [0.15, 0.09, 0.03], verts=6, mat=m_bark))
    for i in range(4):
        ang = (i / 4) * math.tau + 0.4
        parts.append(add_curved_tube([(0, 0, 2.25), (math.cos(ang) * 0.85, math.sin(ang) * 0.85, 2.95), (math.cos(ang) * 1.45, math.sin(ang) * 1.45, 3.38)], [0.16, 0.10, 0.05], verts=7, mat=m_bark))

    canopies = [
        ((0, 0, 4.22), 1.24, m_light),
        ((1.28, 0.55, 3.55), 0.98, m_mid),
        ((-1.25, 0.68, 3.58), 0.96, m_dark),
        ((-0.82, -1.18, 3.50), 0.94, m_mid),
        ((1.05, -0.95, 3.48), 0.92, m_dark),
        ((0.42, 1.25, 3.82), 0.82, m_light),
        ((-0.45, -1.20, 3.78), 0.80, m_light),
    ]
    for idx, (pos, r, mat) in enumerate(canopies):
        parts.append(add_ico(r, 2, loc=pos, scale=(1.22, 1.12, 0.72), mat=mat, noise=0.14, seed=520 + idx, smooth=False))

    root = join_objects(parts, "Prop_OakTree")
    ground_object(root)
    export_glb("prop_oak_tree.glb")


# 3. prop_rock.glb
def build_rock():
    clear_scene()
    m_stone = make_mat("Mat_Rock_Main", "#7C8388", roughness=0.92)
    m_dark = make_mat("Mat_Rock_Dark", "#5D6469", roughness=0.94)
    m_moss = make_mat("Mat_Rock_Moss", "#528246", roughness=0.88)

    parts = [
        add_ico(1.08, 2, loc=(0, 0, 0.62), scale=(1.18, 0.94, 0.76), mat=m_stone, noise=0.22, seed=601, smooth=False),
        add_ico(0.68, 2, loc=(0.82, 0.36, 0.36), scale=(1.15, 0.90, 0.68), mat=m_dark, noise=0.20, seed=602, smooth=False),
        add_ico(0.56, 1, loc=(-0.78, -0.32, 0.32), scale=(1.22, 0.88, 0.64), mat=m_stone, noise=0.22, seed=603, smooth=False),
        add_ico(0.32, 1, loc=(0.32, -0.82, 0.16), scale=(1.25, 0.95, 0.55), mat=m_dark, noise=0.20, seed=604, smooth=False),
        add_ico(0.54, 2, loc=(-0.12, 0.14, 1.18), scale=(1.25, 1.02, 0.28), mat=m_moss, noise=0.14, seed=605, smooth=False),
    ]
    root = join_objects(parts, "Prop_Rock")
    ground_object(root)
    export_glb("prop_rock.glb")


# 4. prop_mushroom_cluster.glb
def build_mushroom_cluster():
    clear_scene()
    m_stem = make_mat("Mat_Mush_Stem", "#EDE7DC", roughness=0.78)
    m_cap = make_mat("Mat_Mush_Cap", "#C84B31", roughness=0.58)
    m_spot = make_mat("Mat_Mush_Spot", "#FFF8E7", roughness=0.50, emission_hex="#FFE8A3", emission_strength=0.65)
    m_moss = make_mat("Mat_Mush_Moss", "#487A40", roughness=0.88)

    parts = [add_ico(0.58, 2, loc=(0, 0, 0.08), scale=(1.2, 1.05, 0.28), mat=m_moss, noise=0.14, seed=610)]
    shrooms = [(0, 0, 0.88, 0.44, 0.08), (0.42, 0.22, 0.62, 0.32, -0.14), (-0.36, -0.24, 0.54, 0.28, 0.16), (0.18, -0.38, 0.42, 0.22, -0.10)]
    for idx, (x, y, h, r, tilt) in enumerate(shrooms):
        parts.append(add_curved_tube([(x, y, 0.04), (x + tilt * 0.4, y, h * 0.55), (x + tilt, y, h)], [r * 0.32, r * 0.24, r * 0.20], verts=8, mat=m_stem))
        parts.append(add_ico(r, 2, loc=(x + tilt, y, h + r * 0.15), scale=(1.1, 1.05, 0.58), mat=m_cap))
        for s in range(5):
            a = (s / 5) * math.tau + idx
            parts.append(add_ico(r * 0.16, 1, loc=(x + tilt + math.cos(a) * r * 0.62, y + math.sin(a) * r * 0.62, h + r * 0.34), scale=(1.1, 1.0, 0.45), mat=m_spot))
    root = join_objects(parts, "Prop_MushroomCluster")
    ground_object(root)
    export_glb("prop_mushroom_cluster.glb")


# 5. prop_flower_bush.glb
def build_flower_bush():
    clear_scene()
    m_leaf_dark = make_mat("Mat_FlowerBush_LeafDark", "#3B7A3E", roughness=0.82)
    m_leaf = make_mat("Mat_FlowerBush_Leaf", "#59A34E", roughness=0.78)
    m_f1 = make_mat("Mat_FlowerBush_Blossom1", "#FDE047", roughness=0.45)
    m_f2 = make_mat("Mat_FlowerBush_Blossom2", "#FB7185", roughness=0.45)
    m_f3 = make_mat("Mat_FlowerBush_Blossom3", "#E0F2FE", roughness=0.45)

    parts = [
        add_ico(0.48, 2, loc=(0, 0, 0.32), scale=(1.28, 1.15, 0.72), mat=m_leaf_dark, noise=0.14, seed=620, smooth=False),
        add_ico(0.38, 1, loc=(0.34, 0.20, 0.28), scale=(1.15, 1.0, 0.68), mat=m_leaf, noise=0.14, seed=621, smooth=False),
        add_ico(0.36, 1, loc=(-0.32, -0.18, 0.26), scale=(1.15, 1.0, 0.68), mat=m_leaf, noise=0.14, seed=622, smooth=False),
    ]
    rng = random.Random(625)
    for i in range(14):
        ang = (i / 14) * math.tau + rng.uniform(-0.2, 0.2)
        dist = rng.uniform(0.12, 0.56)
        z = 0.56 - dist * 0.32 + rng.uniform(-0.04, 0.08)
        parts.append(add_ico(0.085, 1, loc=(math.cos(ang) * dist, math.sin(ang) * dist, z), scale=(1.2, 1.2, 0.55), mat=(m_f1, m_f2, m_f3)[i % 3]))
    root = join_objects(parts, "Prop_FlowerBush")
    ground_object(root)
    export_glb("prop_flower_bush.glb")


# 6. prop_ruin_arch.glb
def build_ruin_arch():
    clear_scene()
    m_stone = make_mat("Mat_Ruin_Stone", "#9A988E", roughness=0.90)
    m_dark = make_mat("Mat_Ruin_Dark", "#72716A", roughness=0.94)
    m_moss = make_mat("Mat_Ruin_Moss", "#4B7F44", roughness=0.88)
    m_rune = make_mat("Mat_Ruin_Rune", "#67E8F9", roughness=0.22, emission_hex="#22D3EE", emission_strength=2.2)

    parts = []
    # Two stepped weathered columns
    for side in (-1, 1):
        cx = side * 1.48
        parts.append(add_box((0.92, 0.92, 0.34), loc=(cx, 0, 0.17), mat=m_dark, bevel=0.03))
        parts.append(add_box((0.76, 0.76, 0.26), loc=(cx, 0, 0.47), mat=m_stone, bevel=0.025))
        for blk in range(4):
            jitter = (0.03 if blk % 2 == 0 else -0.02) * side
            parts.append(add_box((0.64, 0.64, 0.56), loc=(cx + jitter, 0, 0.88 + blk * 0.56), mat=m_stone if blk % 2 == 0 else m_dark, bevel=0.025))
        parts.append(add_box((0.84, 0.84, 0.24), loc=(cx, 0, 2.98), mat=m_dark, bevel=0.025))
        # Glowing carved rune band
        parts.append(add_box((0.68, 0.68, 0.08), loc=(cx, 0, 1.72), mat=m_rune))

    # Segmented stone arch voussoirs + raised keystone
    for i in range(9):
        t = i / 8
        ang = math.pi * t
        ax = -1.48 * math.cos(ang)
        az = 3.04 + 1.18 * math.sin(ang)
        is_key = i == 4
        parts.append(add_box((0.52 if is_key else 0.44, 0.72 if is_key else 0.64, 0.62 if is_key else 0.48), loc=(ax, 0, az), rot=(0, (t - 0.5) * math.pi, 0), mat=m_dark if is_key else m_stone, bevel=0.025))
    parts.append(add_ico(0.16, 1, loc=(0, 0.36, 4.22), scale=(0.8, 0.3, 1.2), mat=m_rune))

    # Moss blankets & fallen rubble stones
    parts.append(add_ico(0.56, 2, loc=(-1.25, 0.22, 3.22), scale=(1.2, 0.8, 0.36), mat=m_moss, noise=0.16, seed=640))
    parts.append(add_ico(0.48, 2, loc=(1.38, -0.18, 0.38), scale=(1.3, 0.9, 0.42), mat=m_moss, noise=0.16, seed=641))
    parts.append(add_box((0.52, 0.42, 0.34), loc=(2.18, 0.45, 0.17), rot=(0.12, 0.22, 0.55), mat=m_stone, bevel=0.03))
    parts.append(add_box((0.38, 0.36, 0.26), loc=(-2.12, -0.42, 0.13), rot=(-0.10, 0.15, -0.4), mat=m_dark, bevel=0.025))

    root = join_objects(parts, "Prop_RuinArch")
    ground_object(root)
    export_glb("prop_ruin_arch.glb")


# 7. stealth_bush.glb
def build_stealth_bush():
    clear_scene()
    m_dark = make_mat("Mat_Stealth_LeafDark", "#255936", roughness=0.84)
    m_mid = make_mat("Mat_Stealth_LeafMid", "#387D44", roughness=0.80)
    m_light = make_mat("Mat_Stealth_LeafLight", "#56A358", roughness=0.76)

    parts = []
    # Dense tactical ring of layered foliage clusters
    for i in range(9):
        ang = (i / 9) * math.tau
        rad = 0.72 + (i % 2) * 0.22
        parts.append(add_ico(0.58 + (i % 3) * 0.08, 2, loc=(math.cos(ang) * rad, math.sin(ang) * rad, 0.48 + (i % 2) * 0.14), scale=(1.18, 1.05, 0.82), mat=(m_dark, m_mid, m_light)[i % 3], noise=0.16, seed=650 + i, smooth=False))
    parts.append(add_ico(0.76, 2, loc=(0, 0, 0.68), scale=(1.15, 1.15, 0.85), mat=m_mid, noise=0.16, seed=660, smooth=False))
    root = join_objects(parts, "Prop_StealthBush")
    ground_object(root)
    export_glb("stealth_bush.glb")


# 8. mud_puddle.glb
def build_mud_puddle():
    clear_scene()
    m_rim = make_mat("Mat_Mud_Rim", "#4F3B2B", roughness=0.92)
    m_wet = make_mat("Mat_Mud_Wet", "#38281C", roughness=0.18, metallic=0.05)
    m_pebble = make_mat("Mat_Mud_Pebble", "#6E6D68", roughness=0.88)

    parts = [
        add_ico(1.22, 2, loc=(0, 0, 0.03), scale=(1.18, 0.96, 0.05), mat=m_rim, noise=0.10, seed=670),
        add_ico(0.96, 2, loc=(0.04, -0.02, 0.05), scale=(1.14, 0.92, 0.04), mat=m_wet, noise=0.06, seed=671),
    ]
    for i in range(5):
        ang = (i / 5) * math.tau + 0.4
        parts.append(add_ico(0.14, 1, loc=(math.cos(ang) * 1.08, math.sin(ang) * 0.88, 0.06), scale=(1.2, 0.9, 0.55), mat=m_pebble, noise=0.18, seed=675 + i, smooth=False))
    root = join_objects(parts, "Prop_MudPuddle")
    ground_object(root)
    export_glb("mud_puddle.glb")


# 9. prop_shrine.glb (Spirit Healing Shrine)
def build_healing_shrine():
    clear_scene()
    m_stone = make_mat("Mat_Shrine_Stone", "#CBD5E1", roughness=0.82)
    m_gold = make_mat("Mat_Shrine_Gold", "#EAB308", roughness=0.32, metallic=0.82)
    m_gem = make_mat("Mat_Shrine_Gem", "#34D399", roughness=0.14, emission_hex="#10B981", emission_strength=3.6)

    parts = [
        add_cyl(1.38, 1.24, 0.26, verts=8, loc=(0, 0, 0.13), mat=m_stone, smooth=False),
        add_cyl(1.06, 0.92, 0.24, verts=8, loc=(0, 0, 0.38), mat=m_stone, smooth=False),
        add_cyl(0.54, 0.42, 1.12, verts=8, loc=(0, 0, 1.06), mat=m_stone, smooth=False),
        add_cyl(0.62, 0.62, 0.10, verts=8, loc=(0, 0, 1.62), mat=m_gold, smooth=False),
    ]
    # 4 curved protective petals + hovering emerald crystal
    for i in range(4):
        ang = (i / 4) * math.tau
        parts.append(add_box((0.14, 0.22, 1.15), loc=(math.cos(ang) * 0.68, math.sin(ang) * 0.68, 2.15), rot=(math.sin(ang) * 0.24, -math.cos(ang) * 0.24, ang), mat=m_stone, bevel=0.02))
    parts.append(add_ico(0.42, 0, loc=(0, 0, 2.48), scale=(0.68, 0.68, 1.48), mat=m_gem, smooth=False))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.62, minor_radius=0.045, location=(0, 0, 2.48), rotation=(0.35, 0.25, 0))
    ring = bpy.context.active_object
    set_mat(ring, m_gold)
    parts.append(ring)

    root = join_objects(parts, "Prop_HealingShrine")
    ground_object(root)
    export_glb("prop_shrine.glb")


# 10. wind_shrine.glb
def build_wind_shrine():
    clear_scene()
    m_stone = make_mat("Mat_Wind_Stone", "#94A3B8", roughness=0.86)
    m_trim = make_mat("Mat_Wind_Trim", "#475569", roughness=0.78)
    m_cyan = make_mat("Mat_Wind_Cyan", "#22D3EE", roughness=0.16, emission_hex="#06B6D4", emission_strength=3.6)

    parts = [
        add_cyl(0.96, 0.82, 0.24, verts=6, loc=(0, 0, 0.12), mat=m_trim, smooth=False),
        add_cyl(0.56, 0.26, 2.15, verts=6, loc=(0, 0, 1.32), mat=m_stone, smooth=False),
        add_cyl(0.28, 0.02, 0.56, verts=6, loc=(0, 0, 2.66), mat=m_cyan, smooth=False),
    ]
    for z, r, tilt in ((1.15, 0.68, 0.28), (1.82, 0.54, -0.32)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.042, location=(0, 0, z), rotation=(tilt, 0.18, 0))
        t = bpy.context.active_object
        set_mat(t, m_cyan)
        parts.append(t)
    root = join_objects(parts, "Prop_WindShrine")
    ground_object(root)
    export_glb("wind_shrine.glb")


# 11. forge_altar.glb
def build_forge_altar():
    clear_scene()
    m_stone = make_mat("Mat_Forge_Stone", "#5C6168", roughness=0.92)
    m_iron = make_mat("Mat_Forge_Iron", "#2B3038", roughness=0.38, metallic=0.88)
    m_wood = make_mat("Mat_Forge_Wood", "#6B4226", roughness=0.84)
    m_coal = make_mat("Mat_Forge_Coal", "#FF6B1A", roughness=0.30, emission_hex="#FF5500", emission_strength=4.2)

    parts = [
        # Stepped stone hearth base
        add_box((2.15, 1.55, 0.26), loc=(0, 0, 0.13), mat=m_stone, bevel=0.03),
        add_box((1.75, 1.25, 0.58), loc=(0, -0.05, 0.55), mat=m_stone, bevel=0.03),
        # Glowing ember hearth trough in back
        add_box((1.15, 0.52, 0.18), loc=(0, -0.35, 0.88), mat=m_coal, bevel=0.02),
        # Back chimney stone hood
        add_box((1.35, 0.34, 1.25), loc=(0, -0.62, 1.45), mat=m_stone, bevel=0.03),
        # Detailed Blacksmith Anvil in front
        add_box((0.52, 0.34, 0.26), loc=(0, 0.26, 0.96), mat=m_iron, bevel=0.02),
        add_box((0.36, 0.24, 0.24), loc=(0, 0.26, 1.18), mat=m_iron, bevel=0.015),
        add_box((0.76, 0.30, 0.18), loc=(0.04, 0.26, 1.36), mat=m_iron, bevel=0.018),
        add_cyl(0.14, 0.02, 0.36, verts=8, loc=(-0.48, 0.26, 1.36), rot=(0, -math.pi / 2, 0), mat=m_iron),
        # Resting forging hammer on anvil
        add_cyl(0.028, 0.024, 0.48, verts=8, loc=(0.14, 0.24, 1.48), rot=(0.08, 1.48, 0.42), mat=m_wood),
        add_box((0.18, 0.10, 0.10), loc=(-0.04, 0.16, 1.50), rot=(0, 0, 0.42), mat=m_iron, bevel=0.012),
    ]
    root = join_objects(parts, "Prop_ForgeAltar")
    ground_object(root)
    export_glb("forge_altar.glb")


# 12. torch.glb
def build_torch():
    clear_scene()
    m_stone = make_mat("Mat_Torch_Stone", "#6B7278", roughness=0.92)
    m_wood = make_mat("Mat_Torch_Wood", "#5E3B22", roughness=0.86)
    m_iron = make_mat("Mat_Torch_Iron", "#2C3036", roughness=0.40, metallic=0.86)
    m_flame = make_mat("Mat_Torch_Flame", "#FFCC4D", roughness=0.20, emission_hex="#FF7A00", emission_strength=4.8)

    parts = [
        add_cyl(0.24, 0.16, 0.22, verts=6, loc=(0, 0, 0.11), mat=m_stone, smooth=False),
        add_cyl(0.068, 0.056, 1.42, verts=8, loc=(0, 0, 0.90), mat=m_wood),
        # Iron brazier cage
        add_cyl(0.16, 0.10, 0.20, verts=8, loc=(0, 0, 1.66), mat=m_iron, smooth=False),
        add_cyl(0.20, 0.17, 0.06, verts=8, loc=(0, 0, 1.78), mat=m_iron, smooth=False),
        # Layered glowing flame
        add_ico(0.14, 2, loc=(0, 0, 1.88), scale=(0.88, 0.88, 1.55), mat=m_flame),
        add_cyl(0.10, 0.01, 0.30, verts=7, loc=(0.02, 0, 2.02), mat=m_flame),
    ]
    root = join_objects(parts, "Prop_Torch")
    ground_object(root)
    export_glb("torch.glb")


def main():
    print("=== Upgrading 12 Core & Landmark Map Assets ===")
    for fn in (
        build_pine_tree,
        build_oak_tree,
        build_rock,
        build_mushroom_cluster,
        build_flower_bush,
        build_ruin_arch,
        build_stealth_bush,
        build_mud_puddle,
        build_healing_shrine,
        build_wind_shrine,
        build_forge_altar,
        build_torch,
    ):
        fn()
    print("=== All 12 Core & Landmark Map Assets Upgraded Successfully ===")


if __name__ == "__main__":
    main()
