"""
Lumina: Meadow's Edge — Weapons, Items, Currency & 10 Mana Stones 3D Asset Builder (Blender 4.x / 5.x)
Exports 22 stylized low-poly glTF Binary (.glb) assets into public/models/:

1. Primary Currency (1):
   - currency_lumina_shard.glb

2. 10 Distinct Mana Stones (10):
   - mana_stone_fragment.glb
   - mana_stone_moss.glb
   - mana_stone_dew.glb
   - mana_stone_forest.glb
   - mana_stone_frost.glb
   - mana_stone_amber.glb
   - mana_stone_ember.glb
   - mana_stone_void.glb
   - mana_stone_bloodmoon.glb
   - mana_stone_ancient.glb

3. Bespoke Higher-Tier Weapons (4, grip at origin 0,0,0, blade/stave along +Z):
   - weapon_meadow_blade.glb
   - weapon_sunfire_claymore.glb
   - weapon_lightbringer.glb
   - weapon_starlight_longbow.glb

4. Consumables, Tactical, Ammo & Repair Items (7, resting on Z=0 ground):
   - item_health_potion.glb
   - item_stamina_tonic.glb
   - item_stamina_elixir.glb
   - item_smoke_bomb.glb
   - item_arrow_bundle.glb
   - item_whetstone.glb
   - item_repair_dust.glb

Run with:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender_build_items_economy.py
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
    roughness: float = 0.65,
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


def set_smooth(obj, smooth=False):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = smooth


def bevel_autosmooth(obj, width=0.012, segments=1, split_deg=42.0):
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


def add_box(name, loc, scale, rot=(0, 0, 0), mat=None, bevel=0.012, flat=False):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    if flat:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        set_smooth(o, False)
        return o
    return bevel_autosmooth(o, bevel, 1, 42.0)


def add_sphere(name, radius, loc, scale=(1, 1, 1), rot=(0, 0, 0), subdiv=2, mat=None, flat=False):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    set_smooth(o, not flat)
    return o


def add_cone(name, verts, r1, r2, depth, loc, rot=(0, 0, 0), scale=(1, 1, 1), mat=None, flat=True):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    if flat:
        set_smooth(o, False)
        return o
    return bevel_autosmooth(o, 0.0, 1, 44.0)


def add_torus(name, major_r, minor_r, major_seg=20, minor_seg=8, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, flat=False):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r,
        minor_radius=minor_r,
        major_segments=major_seg,
        minor_segments=minor_seg,
        location=loc,
        rotation=rot,
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    set_smooth(o, not flat)
    return o


def add_crystal_prism(name, sides, radius, height, tip_h=0.22, bot_h=0.14, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, taper=0.82):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    half_h = height * 0.5
    bot_ring = []
    top_ring = []
    for i in range(sides):
        ang = (i / sides) * math.pi * 2.0
        bot_ring.append(bm.verts.new((math.cos(ang) * radius, math.sin(ang) * radius, -half_h)))
        top_ring.append(bm.verts.new((math.cos(ang) * radius * taper, math.sin(ang) * radius * taper, half_h)))
    tip_top = bm.verts.new((0.0, 0.0, half_h + tip_h))
    tip_bot = bm.verts.new((0.0, 0.0, -half_h - bot_h))
    for i in range(sides):
        ni = (i + 1) % sides
        bm.faces.new((bot_ring[i], bot_ring[ni], top_ring[ni], top_ring[i]))
        bm.faces.new((top_ring[i], top_ring[ni], tip_top))
        bm.faces.new((bot_ring[ni], bot_ring[i], tip_bot))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    if mat:
        set_mat(obj, mat)
    set_smooth(obj, False)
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


def displace_rock(obj, amp=0.05, seed=7):
    rng = random.Random(seed)
    p = [rng.uniform(0, 6.28) for _ in range(6)]
    mesh = obj.data
    for v in mesh.vertices:
        c = v.co
        n = (
            math.sin(c.x * 7.0 + p[0]) * math.cos(c.y * 6.5 + p[1])
            + 0.6 * math.sin(c.z * 8.0 + p[2])
        )
        r = c.normalized() if c.length > 1e-5 else Vector((0, 0, 1))
        v.co = c + r * (n * amp)
    mesh.update()
    set_smooth(obj, False)
    return obj


def join_and_ground(objs, name, ground_z=True, pivot=(0.0, 0.0, 0.0)):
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

    if ground_z:
        min_z = min(v.co.z for v in j.data.vertices)
        for v in j.data.vertices:
            v.co.z -= min_z
        j.data.update()
    else:
        p = Vector(pivot)
        if p.length > 0:
            for v in j.data.vertices:
                v.co -= p
            j.data.update()
        j.location = p

    j.rotation_euler = (0.0, 0.0, 0.0)
    j.scale = (1.0, 1.0, 1.0)
    return j


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"  [OK] {filename} ({size_kb:.1f} KB)")


# ============================================================================
# 1. PRIMARY CURRENCY: currency_lumina_shard.glb (Quang Thạch)
# ============================================================================
def build_currency_lumina_shard():
    clear_scene()
    mat_gold = make_mat("Lumina_Gold", "#FACC15", roughness=0.20, metallic=0.65, emission_hex="#F59E0B", emission_strength=0.9)
    mat_core = make_mat("Lumina_Core", "#FEF08A", roughness=0.12, metallic=0.1, emission_hex="#FEF08A", emission_strength=2.8)
    mat_trim = make_mat("Lumina_Trim", "#D97706", roughness=0.28, metallic=0.88)

    parts = [
        # Main faceted radiant diamond-prism crystal
        add_crystal_prism("MainShard", 6, 0.22, 0.34, tip_h=0.24, bot_h=0.22, loc=(0, 0, 0.42), mat=mat_gold, taper=0.92),
        # Bright inner sun core
        add_crystal_prism("InnerCore", 6, 0.13, 0.22, tip_h=0.15, bot_h=0.14, loc=(0, 0, 0.42), mat=mat_core, taper=0.95),
        # Two flanking micro crystal splinters
        add_crystal_prism("SideL", 5, 0.08, 0.16, tip_h=0.11, bot_h=0.09, loc=(0.24, 0.04, 0.32), rot=(0.12, 0.36, 0.2), mat=mat_gold),
        add_crystal_prism("SideR", 5, 0.075, 0.14, tip_h=0.10, bot_h=0.08, loc=(-0.22, -0.05, 0.36), rot=(-0.15, -0.32, -0.3), mat=mat_gold),
        # Ornate golden equatorial diamond-ring cradle
        add_torus("RingA", 0.28, 0.022, major_seg=18, minor_seg=6, loc=(0, 0, 0.42), rot=(math.radians(72), math.radians(18), 0), mat=mat_trim, flat=True),
        add_torus("RingB", 0.23, 0.016, major_seg=16, minor_seg=6, loc=(0, 0, 0.42), rot=(math.radians(-68), math.radians(-24), 0.5), mat=mat_core, flat=True),
    ]
    join_and_ground(parts, "Lumina_Shard_Currency", ground_z=True)
    export_glb("currency_lumina_shard.glb")


# ============================================================================
# 2. 10 DISTINCT MANA STONES (MA THẠCH)
# ============================================================================
def build_mana_stone_fragment():
    clear_scene()
    mat_rock = make_mat("MS_Frag_Rock", "#475569", roughness=0.92)
    mat_vein = make_mat("MS_Frag_Vein", "#CBD5E1", roughness=0.25, metallic=0.2, emission_hex="#94A3B8", emission_strength=1.1)
    rock = add_sphere("Rock", 0.26, (0, 0, 0.24), scale=(1.15, 0.95, 0.85), subdiv=1, mat=mat_rock, flat=True)
    displace_rock(rock, amp=0.055, seed=11)
    parts = [
        rock,
        add_crystal_prism("Shard1", 5, 0.075, 0.18, tip_h=0.10, bot_h=0.05, loc=(0.08, 0.04, 0.38), rot=(0.25, 0.35, 0.4), mat=mat_vein),
        add_crystal_prism("Shard2", 5, 0.055, 0.14, tip_h=0.08, bot_h=0.04, loc=(-0.12, -0.05, 0.32), rot=(-0.3, -0.45, 0.8), mat=mat_vein),
        add_crystal_prism("Shard3", 4, 0.048, 0.10, tip_h=0.06, bot_h=0.04, loc=(0.02, -0.14, 0.26), rot=(-0.6, 0.1, 0.0), mat=mat_vein),
    ]
    join_and_ground(parts, "ManaStone_Fragment", ground_z=True)
    export_glb("mana_stone_fragment.glb")


def build_mana_stone_moss():
    clear_scene()
    mat_pebble = make_mat("MS_Moss_Pebble", "#334155", roughness=0.84)
    mat_moss = make_mat("MS_Moss_Cover", "#22C55E", roughness=0.88)
    mat_bud = make_mat("MS_Moss_Crystal", "#4ADE80", roughness=0.22, emission_hex="#4ADE80", emission_strength=1.5)
    peb = add_sphere("Pebble", 0.27, (0, 0, 0.22), scale=(1.2, 1.02, 0.72), subdiv=2, mat=mat_pebble, flat=True)
    displace_rock(peb, amp=0.028, seed=22)
    moss = add_sphere("MossCap", 0.24, (0.02, 0.0, 0.28), scale=(1.12, 0.94, 0.48), subdiv=1, mat=mat_moss, flat=True)
    displace_rock(moss, amp=0.03, seed=23)
    parts = [
        peb,
        moss,
        add_crystal_prism("Bud1", 6, 0.085, 0.22, tip_h=0.12, bot_h=0.06, loc=(0.04, 0.02, 0.44), rot=(0.15, 0.18, 0.2), mat=mat_bud),
        add_crystal_prism("Bud2", 5, 0.058, 0.16, tip_h=0.09, bot_h=0.05, loc=(-0.10, -0.05, 0.37), rot=(-0.22, -0.35, 0.5), mat=mat_bud),
    ]
    join_and_ground(parts, "ManaStone_Moss", ground_z=True)
    export_glb("mana_stone_moss.glb")


def build_mana_stone_dew():
    clear_scene()
    mat_outer = make_mat("MS_Dew_Outer", "#38BDF8", roughness=0.12, metallic=0.08, emission_hex="#0284C7", emission_strength=0.7, alpha=0.86)
    mat_core = make_mat("MS_Dew_Core", "#E0F2FE", roughness=0.10, emission_hex="#7DD3FC", emission_strength=2.6)
    mat_base = make_mat("MS_Dew_Base", "#1E3A5F", roughness=0.55, metallic=0.4)
    parts = [
        # Teardrop faceted crystal body
        add_crystal_prism("DropBody", 8, 0.22, 0.22, tip_h=0.34, bot_h=0.14, loc=(0, 0, 0.34), mat=mat_outer, taper=0.68),
        # Luminous inner dew drop
        add_sphere("DewCore", 0.11, (0, 0, 0.32), scale=(0.95, 0.95, 1.35), subdiv=1, mat=mat_core, flat=True),
        # Orbiting tiny dew droplets
        add_sphere("Drop1", 0.045, (0.24, 0.08, 0.44), scale=(0.9, 0.9, 1.3), subdiv=1, mat=mat_core, flat=True),
        add_sphere("Drop2", 0.038, (-0.21, -0.10, 0.52), scale=(0.9, 0.9, 1.3), subdiv=1, mat=mat_core, flat=True),
        # Sleek silver-blue pedestal ring
        add_torus("BaseRing", 0.17, 0.028, major_seg=14, minor_seg=6, loc=(0, 0, 0.14), mat=mat_base, flat=True),
    ]
    join_and_ground(parts, "ManaStone_Dew", ground_z=True)
    export_glb("mana_stone_dew.glb")


def build_mana_stone_forest():
    clear_scene()
    mat_bark = make_mat("MS_For_Base", "#3F2E21", roughness=0.88)
    mat_em = make_mat("MS_For_Emerald", "#22C55E", roughness=0.18, metallic=0.15, emission_hex="#16A34A", emission_strength=1.4)
    mat_hi = make_mat("MS_For_Core", "#86EFAC", roughness=0.14, emission_hex="#4ADE80", emission_strength=2.2)
    base = add_cone("Base", 7, 0.26, 0.20, 0.16, (0, 0, 0.08), mat=mat_bark, flat=True)
    parts = [
        base,
        add_crystal_prism("SpireMain", 6, 0.12, 0.42, tip_h=0.18, bot_h=0.05, loc=(0, 0, 0.36), rot=(0.05, -0.04, 0), mat=mat_em),
        add_crystal_prism("SpireL", 6, 0.085, 0.30, tip_h=0.13, bot_h=0.04, loc=(0.15, 0.06, 0.28), rot=(0.18, 0.38, 0.4), mat=mat_hi),
        add_crystal_prism("SpireR", 6, 0.075, 0.26, tip_h=0.11, bot_h=0.04, loc=(-0.14, 0.08, 0.25), rot=(0.24, -0.42, -0.3), mat=mat_em),
        add_crystal_prism("SpireB", 5, 0.070, 0.22, tip_h=0.10, bot_h=0.04, loc=(0.02, -0.15, 0.23), rot=(-0.44, 0.08, 0.1), mat=mat_hi),
    ]
    join_and_ground(parts, "ManaStone_Forest", ground_z=True)
    export_glb("mana_stone_forest.glb")


def build_mana_stone_frost():
    clear_scene()
    mat_ice = make_mat("MS_Frost_Ice", "#60A5FA", roughness=0.12, metallic=0.18, emission_hex="#3B82F6", emission_strength=1.2)
    mat_bright = make_mat("MS_Frost_Bright", "#DBEAFE", roughness=0.10, emission_hex="#93C5FD", emission_strength=2.3)
    mat_dark = make_mat("MS_Frost_Dark", "#1D4ED8", roughness=0.25, metallic=0.35)
    parts = [
        # Central tall glacial needle
        add_crystal_prism("IceMain", 6, 0.125, 0.48, tip_h=0.24, bot_h=0.16, loc=(0, 0, 0.44), mat=mat_ice, taper=0.72),
        # Sharp angled ice shards forming a snowflake crown
        add_crystal_prism("Ice1", 5, 0.072, 0.32, tip_h=0.16, bot_h=0.08, loc=(0.16, 0.0, 0.34), rot=(0, 0.52, 0), mat=mat_bright, taper=0.65),
        add_crystal_prism("Ice2", 5, 0.072, 0.32, tip_h=0.16, bot_h=0.08, loc=(-0.16, 0.0, 0.34), rot=(0, -0.52, 0), mat=mat_bright, taper=0.65),
        add_crystal_prism("Ice3", 5, 0.068, 0.28, tip_h=0.14, bot_h=0.08, loc=(0.0, 0.15, 0.32), rot=(-0.50, 0, 0), mat=mat_ice, taper=0.65),
        add_crystal_prism("Ice4", 5, 0.068, 0.28, tip_h=0.14, bot_h=0.08, loc=(0.0, -0.15, 0.32), rot=(0.50, 0, 0), mat=mat_ice, taper=0.65),
        add_torus("FrostCollar", 0.15, 0.025, major_seg=6, minor_seg=5, loc=(0, 0, 0.20), mat=mat_dark, flat=True),
    ]
    join_and_ground(parts, "ManaStone_Frost", ground_z=True)
    export_glb("mana_stone_frost.glb")


def build_mana_stone_amber():
    clear_scene()
    mat_amber = make_mat("MS_Amber_Gem", "#F59E0B", roughness=0.16, metallic=0.12, emission_hex="#D97706", emission_strength=1.1, alpha=0.90)
    mat_sun = make_mat("MS_Amber_Sun", "#FEF08A", roughness=0.10, emission_hex="#FDE047", emission_strength=3.0)
    mat_bronze = make_mat("MS_Amber_Bronze", "#92400E", roughness=0.32, metallic=0.82)
    parts = [
        add_sphere("AmberBody", 0.26, (0, 0, 0.34), scale=(1.0, 1.0, 1.18), subdiv=1, mat=mat_amber, flat=True),
        add_sphere("SunCore", 0.12, (0, 0, 0.34), subdiv=1, mat=mat_sun, flat=True),
        add_torus("BronzeBand1", 0.29, 0.026, major_seg=14, minor_seg=6, loc=(0, 0, 0.34), rot=(math.radians(28), math.radians(15), 0), mat=mat_bronze, flat=True),
        add_torus("BronzeBand2", 0.28, 0.022, major_seg=14, minor_seg=6, loc=(0, 0, 0.34), rot=(math.radians(-32), math.radians(82), 0), mat=mat_bronze, flat=True),
        add_cone("CapTop", 6, 0.10, 0.02, 0.10, (0, 0, 0.65), mat=mat_bronze, flat=True),
        add_cone("CapBot", 6, 0.02, 0.10, 0.10, (0, 0, 0.04), mat=mat_bronze, flat=True),
    ]
    join_and_ground(parts, "ManaStone_Amber", ground_z=True)
    export_glb("mana_stone_amber.glb")


def build_mana_stone_ember():
    clear_scene()
    mat_obs = make_mat("MS_Ember_Obsidian", "#1C1917", roughness=0.72, metallic=0.25)
    mat_magma = make_mat("MS_Ember_Magma", "#FB923C", roughness=0.20, emission_hex="#F97316", emission_strength=3.0)
    mat_hot = make_mat("MS_Ember_Hot", "#FEF08A", roughness=0.15, emission_hex="#FACC15", emission_strength=3.6)
    parts = [
        # Glowing molten heart
        add_sphere("MagmaHeart", 0.21, (0, 0, 0.36), subdiv=1, mat=mat_magma, flat=True),
        add_crystal_prism("FlameSpire", 5, 0.08, 0.18, tip_h=0.18, bot_h=0.06, loc=(0, 0, 0.56), mat=mat_hot),
        # Split volcanic shell plates cradling the magma heart
        add_box("Shell1", (0.17, 0.06, 0.30), (0.16, 0.24, 0.28), rot=(0.15, 0.35, 0.2), mat=mat_obs, flat=True),
        add_box("Shell2", (-0.16, 0.08, 0.34), (0.16, 0.22, 0.30), rot=(-0.2, -0.38, -0.3), mat=mat_obs, flat=True),
        add_box("Shell3", (0.0, -0.18, 0.28), (0.26, 0.15, 0.26), rot=(-0.42, 0.08, 0.1), mat=mat_obs, flat=True),
        add_cone("ShellBot", 6, 0.08, 0.24, 0.16, (0, 0, 0.12), mat=mat_obs, flat=True),
    ]
    join_and_ground(parts, "ManaStone_Ember", ground_z=True)
    export_glb("mana_stone_ember.glb")


def build_mana_stone_void():
    clear_scene()
    mat_void = make_mat("MS_Void_Core", "#A855F7", roughness=0.14, metallic=0.25, emission_hex="#9333EA", emission_strength=2.2)
    mat_dark = make_mat("MS_Void_Obsidian", "#1E1B4B", roughness=0.35, metallic=0.78)
    mat_glow = make_mat("MS_Void_Glow", "#E9D5FF", roughness=0.10, emission_hex="#C084FC", emission_strength=3.2)
    parts = [
        # Twisted double-pyramid crystal
        add_crystal_prism("VoidTop", 4, 0.19, 0.24, tip_h=0.28, bot_h=0.24, loc=(0, 0, 0.44), rot=(0, 0, math.radians(22)), mat=mat_void, taper=0.85),
        add_crystal_prism("VoidInner", 4, 0.11, 0.14, tip_h=0.16, bot_h=0.14, loc=(0, 0, 0.44), rot=(0, 0, math.radians(67)), mat=mat_glow, taper=0.9),
        # Twin angled rift rings
        add_torus("RiftRing1", 0.32, 0.022, major_seg=20, minor_seg=6, loc=(0, 0, 0.44), rot=(math.radians(62), math.radians(25), 0), mat=mat_dark, flat=True),
        add_torus("RiftRing2", 0.26, 0.016, major_seg=18, minor_seg=6, loc=(0, 0, 0.44), rot=(math.radians(-58), math.radians(-30), 0.7), mat=mat_glow, flat=True),
    ]
    join_and_ground(parts, "ManaStone_Void", ground_z=True)
    export_glb("mana_stone_void.glb")


def build_mana_stone_bloodmoon():
    clear_scene()
    mat_crimson = make_mat("MS_Blood_Gem", "#EF4444", roughness=0.14, metallic=0.15, emission_hex="#DC2626", emission_strength=2.6)
    mat_hot = make_mat("MS_Blood_Core", "#FCA5A5", roughness=0.10, emission_hex="#F87171", emission_strength=3.5)
    mat_iron = make_mat("MS_Blood_Iron", "#27272A", roughness=0.34, metallic=0.88)
    parts = [
        # Faceted bloodmoon orb
        add_sphere("BloodOrb", 0.21, (0, 0, 0.44), subdiv=1, mat=mat_crimson, flat=True),
        add_sphere("BloodCore", 0.11, (0, 0, 0.44), subdiv=1, mat=mat_hot, flat=True),
        # Dark iron spiked crescent cradle
        add_torus("IronCrescent", 0.29, 0.032, major_seg=16, minor_seg=6, loc=(0, 0, 0.42), rot=(math.radians(90), 0, 0), scale=(1.0, 1.0, 1.05), mat=mat_iron, flat=True),
        # 4 sharp gothic spikes around the cradle
        add_cone("SpikeTop", 4, 0.055, 0.006, 0.24, (0, 0, 0.78), mat=mat_iron, flat=True),
        add_cone("SpikeBot", 4, 0.006, 0.055, 0.22, (0, 0, 0.08), mat=mat_iron, flat=True),
        add_cone("SpikeL", 4, 0.048, 0.006, 0.20, (0.36, 0, 0.42), rot=(0, math.radians(90), 0), mat=mat_iron, flat=True),
        add_cone("SpikeR", 4, 0.048, 0.006, 0.20, (-0.36, 0, 0.42), rot=(0, math.radians(-90), 0), mat=mat_iron, flat=True),
    ]
    join_and_ground(parts, "ManaStone_Bloodmoon", ground_z=True)
    export_glb("mana_stone_bloodmoon.glb")


def build_mana_stone_ancient():
    clear_scene()
    mat_gold = make_mat("MS_Anc_Gold", "#FACC15", roughness=0.18, metallic=0.88, emission_hex="#EAB308", emission_strength=0.9)
    mat_star = make_mat("MS_Anc_Star", "#FEF9C3", roughness=0.10, emission_hex="#FEF08A", emission_strength=3.6)
    mat_teal = make_mat("MS_Anc_Teal", "#2DD4BF", roughness=0.18, emission_hex="#14B8A6", emission_strength=2.2)
    parts = [
        # Sovereign star octahedron core
        add_crystal_prism("StarCore", 4, 0.20, 0.16, tip_h=0.26, bot_h=0.24, loc=(0, 0, 0.48), mat=mat_star, taper=1.0),
        add_crystal_prism("StarCross", 4, 0.18, 0.14, tip_h=0.22, bot_h=0.20, loc=(0, 0, 0.48), rot=(0, math.radians(90), math.radians(45)), mat=mat_teal, taper=1.0),
        # Twin ornate golden relic halo rings
        add_torus("HaloOuter", 0.36, 0.026, major_seg=22, minor_seg=6, loc=(0, 0, 0.48), rot=(math.radians(74), math.radians(15), 0), mat=mat_gold, flat=True),
        add_torus("HaloInner", 0.30, 0.020, major_seg=20, minor_seg=6, loc=(0, 0, 0.48), rot=(math.radians(-70), math.radians(-22), 0.6), mat=mat_gold, flat=True),
        # 4 golden crown finials
        add_cone("CrownTop", 4, 0.06, 0.008, 0.18, (0, 0, 0.86), mat=mat_gold, flat=True),
        add_cone("CrownBot", 4, 0.008, 0.06, 0.16, (0, 0, 0.10), mat=mat_gold, flat=True),
        add_cone("CrownL", 4, 0.045, 0.008, 0.14, (0.40, 0, 0.48), rot=(0, math.radians(90), 0), mat=mat_gold, flat=True),
        add_cone("CrownR", 4, 0.045, 0.008, 0.14, (-0.40, 0, 0.48), rot=(0, math.radians(-90), 0), mat=mat_gold, flat=True),
    ]
    join_and_ground(parts, "ManaStone_Ancient", ground_z=True)
    export_glb("mana_stone_ancient.glb")


# ============================================================================
# 3. BESPOKE HIGHER-TIER WEAPONS (Origin at grip 0,0,0, vertical along +Z)
# ============================================================================
def build_blade_mesh(name, rings, tip_z, mat):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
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
    tip = bm.verts.new((0, 0, tip_z))
    for j in range(8):
        jn = (j + 1) % 8
        bm.faces.new((rv[-1][j], rv[-1][jn], tip))
    bm.faces.new(tuple(reversed(rv[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_mat(obj, mat)
    bevel_autosmooth(obj, 0.0, 1, 32.0)
    return obj


def build_weapon_meadow_blade():
    clear_scene()
    mat_blade = make_mat("Meadow_Blade", "#DCFCE7", roughness=0.18, metallic=0.84)
    mat_edge = make_mat("Meadow_Emerald", "#22C55E", roughness=0.22, metallic=0.35, emission_hex="#22C55E", emission_strength=1.4)
    mat_bronze = make_mat("Meadow_Bronze", "#B45309", roughness=0.34, metallic=0.80)
    mat_grip = make_mat("Meadow_Grip", "#3F2E21", roughness=0.85)

    parts = [
        add_cone("Grip", 10, 0.023, 0.021, 0.24, (0, 0, -0.02), mat=mat_grip, flat=False),
        add_crystal_prism("PommelGem", 6, 0.036, 0.03, tip_h=0.03, bot_h=0.04, loc=(0, 0, -0.155), mat=mat_edge),
        add_box("GuardCore", (0, 0, 0.12), (0.12, 0.064, 0.060), mat=mat_bronze, bevel=0.010),
        # Leaf-like upward curved bronze guard wings
        add_box("LeafGuardL", (0.125, 0, 0.155), (0.15, 0.042, 0.038), rot=(0, math.radians(-26), 0), mat=mat_bronze, bevel=0.008),
        add_box("LeafGuardR", (-0.125, 0, 0.155), (0.15, 0.042, 0.038), rot=(0, math.radians(26), 0), mat=mat_bronze, bevel=0.008),
        add_crystal_prism("GuardGem", 6, 0.030, 0.02, tip_h=0.025, bot_h=0.025, loc=(0, 0, 0.12), rot=(math.radians(90), 0, 0), mat=mat_edge),
        # Leaf-profile graceful blade (widens slightly mid-blade, then tapers cleanly)
        build_blade_mesh("LeafBlade", [
            (0.145, 0.058, 0.020, 0.022),
            (0.420, 0.078, 0.022, 0.025),
            (0.760, 0.062, 0.018, 0.020),
            (0.940, 0.034, 0.012, 0.013),
        ], 1.10, mat_blade),
        # Emerald rune fuller spine
        add_box("RuneSpine", (0, 0, 0.48), (0.016, 0.044, 0.44), mat=mat_edge, flat=True),
    ]
    join_and_ground(parts, "Meadow_Blade", ground_z=False, pivot=(0.0, 0.0, 0.0))
    export_glb("weapon_meadow_blade.glb")


def build_weapon_sunfire_claymore():
    clear_scene()
    mat_steel = make_mat("Sunfire_Steel", "#44403C", roughness=0.28, metallic=0.86)
    mat_gold = make_mat("Sunfire_Gold", "#F59E0B", roughness=0.24, metallic=0.88)
    mat_fire = make_mat("Sunfire_Magma", "#F97316", roughness=0.16, emission_hex="#FB923C", emission_strength=2.8)
    mat_grip = make_mat("Sunfire_Grip", "#291810", roughness=0.85)

    parts = [
        # Extended two-handed grip
        add_cone("Grip", 12, 0.026, 0.024, 0.34, (0, 0, -0.05), mat=mat_grip, flat=False),
        add_sphere("Pommel", 0.052, (0, 0, -0.24), (1.05, 1.05, 0.95), subdiv=1, mat=mat_gold, flat=True),
        # Massive flared sun-crossguard
        add_box("GuardHub", (0, 0, 0.14), (0.18, 0.090, 0.085), mat=mat_gold, bevel=0.014),
        add_box("GuardL", (0.17, 0, 0.175), (0.20, 0.065, 0.058), rot=(0, math.radians(-20), 0), mat=mat_gold, bevel=0.010),
        add_box("GuardR", (-0.17, 0, 0.175), (0.20, 0.065, 0.058), rot=(0, math.radians(20), 0), mat=mat_gold, bevel=0.010),
        add_sphere("SunCore", 0.044, (0, 0, 0.14), (1.0, 1.15, 1.0), subdiv=1, mat=mat_fire, flat=True),
        # Heavy broad claymore blade
        build_blade_mesh("ClaymoreBlade", [
            (0.18, 0.105, 0.030, 0.036),
            (0.55, 0.112, 0.030, 0.038),
            (0.96, 0.092, 0.024, 0.030),
            (1.18, 0.056, 0.018, 0.020),
        ], 1.36, mat_steel),
        # Blazing solar magma core fuller & serrated flame notches
        add_box("MagmaCore", (0, 0, 0.68), (0.032, 0.062, 0.82), mat=mat_fire, flat=True),
        add_cone("FlameToothL1", 4, 0.045, 0.008, 0.12, (0.125, 0, 0.44), rot=(0, math.radians(65), 0), mat=mat_gold, flat=True),
        add_cone("FlameToothR1", 4, 0.045, 0.008, 0.12, (-0.125, 0, 0.44), rot=(0, math.radians(-65), 0), mat=mat_gold, flat=True),
        add_cone("FlameToothL2", 4, 0.038, 0.008, 0.10, (0.118, 0, 0.72), rot=(0, math.radians(65), 0), mat=mat_gold, flat=True),
        add_cone("FlameToothR2", 4, 0.038, 0.008, 0.10, (-0.118, 0, 0.72), rot=(0, math.radians(-65), 0), mat=mat_gold, flat=True),
    ]
    join_and_ground(parts, "Sunfire_Claymore", ground_z=False, pivot=(0.0, 0.0, 0.0))
    export_glb("weapon_sunfire_claymore.glb")


def build_weapon_lightbringer():
    clear_scene()
    mat_gold = make_mat("Light_Gold", "#FACC15", roughness=0.18, metallic=0.90)
    mat_ivory = make_mat("Light_Ivory", "#FEFCE8", roughness=0.28, metallic=0.25)
    mat_radiant = make_mat("Light_Radiant", "#FEF08A", roughness=0.12, metallic=0.35, emission_hex="#FDE047", emission_strength=2.4)
    mat_blade = make_mat("Light_Blade", "#FFFBEB", roughness=0.14, metallic=0.82, emission_hex="#FACC15", emission_strength=0.65)

    parts = [
        add_cone("Grip", 12, 0.023, 0.021, 0.26, (0, 0, -0.02), mat=mat_ivory, flat=False),
        add_crystal_prism("PommelStar", 6, 0.045, 0.03, tip_h=0.04, bot_h=0.05, loc=(0, 0, -0.17), mat=mat_gold),
        # Angelic winged golden crossguard
        add_box("GuardHub", (0, 0, 0.13), (0.14, 0.075, 0.070), mat=mat_gold, bevel=0.012),
        add_box("WingL1", (0.14, 0, 0.17), (0.18, 0.048, 0.042), rot=(0, math.radians(-26), 0), mat=mat_gold, bevel=0.008),
        add_box("WingR1", (-0.14, 0, 0.17), (0.18, 0.048, 0.042), rot=(0, math.radians(26), 0), mat=mat_gold, bevel=0.008),
        add_box("WingL2", (0.20, 0, 0.23), (0.12, 0.036, 0.030), rot=(0, math.radians(-42), 0), mat=mat_radiant, flat=True),
        add_box("WingR2", (-0.20, 0, 0.23), (0.12, 0.036, 0.030), rot=(0, math.radians(42), 0), mat=mat_radiant, flat=True),
        # Floating radiant halo behind crossguard
        add_torus("Halo", 0.16, 0.014, major_seg=20, minor_seg=6, loc=(0, 0, 0.24), rot=(math.radians(90), 0, 0), mat=mat_radiant, flat=True),
        # Noble long radiant blade
        build_blade_mesh("LightBlade", [
            (0.16, 0.078, 0.024, 0.028),
            (0.54, 0.076, 0.022, 0.026),
            (0.95, 0.058, 0.018, 0.020),
        ], 1.22, mat_blade),
        add_box("RadiantCore", (0, 0, 0.62), (0.022, 0.050, 0.78), mat=mat_radiant, flat=True),
    ]
    join_and_ground(parts, "Luminas_Lightbringer", ground_z=False, pivot=(0.0, 0.0, 0.0))
    export_glb("weapon_lightbringer.glb")


def build_weapon_starlight_longbow():
    clear_scene()
    mat_indigo = make_mat("StarBow_Indigo", "#3B0764", roughness=0.32, metallic=0.55)
    mat_silver = make_mat("StarBow_Silver", "#E2E8F0", roughness=0.20, metallic=0.88)
    mat_star = make_mat("StarBow_Glow", "#C084FC", roughness=0.12, emission_hex="#A855F7", emission_strength=3.0)
    mat_string = make_mat("StarBow_String", "#E9D5FF", roughness=0.20, emission_hex="#C084FC", emission_strength=2.2)

    pts = []
    n_pts = 19
    for i in range(n_pts):
        u = (i / (n_pts - 1)) * 2.0 - 1.0  # -1..+1
        z = u * 0.68
        y = 0.34 * (u * u) - 0.055 * math.cos(u * math.pi * 1.5)
        y = max(0.0, y)
        r = 0.024 - 0.012 * abs(u) ** 1.25
        pts.append((0.0, y, z, r))

    parts = [
        add_tube("StarStave", pts, sides=10, mat=mat_indigo),
        # Silver filigree grip
        add_tube("StarGrip", [(0, 0.002, -0.11, 0.028), (0, 0.0, 0.0, 0.030), (0, 0.002, 0.11, 0.028)], sides=10, mat=mat_silver),
        # Glowing violet star crystals at both limb tips & center crest
        add_crystal_prism("TipTop", 5, 0.032, 0.06, tip_h=0.06, bot_h=0.04, loc=(0, 0.34, 0.70), rot=(math.radians(38), 0, 0), mat=mat_star),
        add_crystal_prism("TipBot", 5, 0.032, 0.06, tip_h=0.06, bot_h=0.04, loc=(0, 0.34, -0.70), rot=(math.radians(142), 0, 0), mat=mat_star),
        add_crystal_prism("CrestGem", 4, 0.034, 0.03, tip_h=0.04, bot_h=0.04, loc=(0, -0.038, 0.0), rot=(math.radians(90), 0, 0), mat=mat_star),
        # Silver collars
        add_torus("CollarTop", 0.028, 0.008, major_seg=12, minor_seg=6, loc=(0, 0.004, 0.115), mat=mat_silver, flat=True),
        add_torus("CollarBot", 0.028, 0.008, major_seg=12, minor_seg=6, loc=(0, 0.004, -0.115), mat=mat_silver, flat=True),
        # Luminous arcane bowstring
        add_tube("StarString", [(0, 0.34, -0.68, 0.005), (0, 0.34, 0.68, 0.005)], sides=6, mat=mat_string),
    ]
    join_and_ground(parts, "Starlight_Longbow", ground_z=False, pivot=(0.0, 0.0, 0.0))
    export_glb("weapon_starlight_longbow.glb")


# ============================================================================
# 4. CONSUMABLES, TACTICAL, AMMO & REPAIR ITEMS (resting on Z=0 ground)
# ============================================================================
def build_item_health_potion():
    clear_scene()
    mat_glass = make_mat("Pot_Glass", "#E2E8F0", roughness=0.10, metallic=0.05, alpha=0.45)
    mat_liquid = make_mat("Pot_RedLiquid", "#F43F5E", roughness=0.15, emission_hex="#E11D48", emission_strength=1.8)
    mat_cork = make_mat("Pot_Cork", "#B47A4C", roughness=0.90)
    mat_leather = make_mat("Pot_Leather", "#5C3A21", roughness=0.82)
    mat_gold = make_mat("Pot_Gold", "#F59E0B", roughness=0.28, metallic=0.82)

    parts = [
        # Glowing ruby potion liquid inside
        add_sphere("Liquid", 0.185, (0, 0, 0.21), scale=(1.0, 1.0, 0.92), subdiv=2, mat=mat_liquid, flat=False),
        # Outer faceted glass flask
        add_sphere("FlaskBody", 0.215, (0, 0, 0.22), scale=(1.0, 1.0, 0.94), subdiv=2, mat=mat_glass, flat=True),
        # Glass neck & flared lip
        add_cone("Neck", 12, 0.072, 0.062, 0.16, (0, 0, 0.45), mat=mat_glass, flat=False),
        add_torus("Lip", 0.070, 0.016, major_seg=14, minor_seg=6, loc=(0, 0, 0.53), mat=mat_glass, flat=False),
        # Tapered cork stopper
        add_cone("Cork", 10, 0.048, 0.062, 0.10, (0, 0, 0.57), mat=mat_cork, flat=True),
        # Leather neck wrap + tiny golden heart-medallion
        add_torus("LeatherWrap", 0.074, 0.016, major_seg=12, minor_seg=6, loc=(0, 0, 0.42), mat=mat_leather, flat=True),
        add_box("GoldCharm", (0, -0.095, 0.36), (0.055, 0.018, 0.055), rot=(0, math.radians(45), 0), mat=mat_gold, flat=True),
    ]
    join_and_ground(parts, "Item_Health_Potion", ground_z=True)
    export_glb("item_health_potion.glb")


def build_item_stamina_tonic():
    clear_scene()
    mat_glass = make_mat("Tonic_Glass", "#E0F2FE", roughness=0.10, alpha=0.45)
    mat_water = make_mat("Tonic_Water", "#38BDF8", roughness=0.14, emission_hex="#0EA5E9", emission_strength=2.0)
    mat_silver = make_mat("Tonic_Silver", "#CBD5E1", roughness=0.24, metallic=0.86)
    mat_strap = make_mat("Tonic_Strap", "#1E3A8A", roughness=0.75)

    parts = [
        # Slim crystal teardrop canteen
        add_cone("WaterCore", 10, 0.145, 0.055, 0.32, (0, 0, 0.21), mat=mat_water, flat=False),
        add_sphere("WaterBase", 0.145, (0, 0, 0.14), scale=(1.0, 1.0, 0.65), subdiv=2, mat=mat_water, flat=False),
        add_cone("GlassBody", 10, 0.168, 0.068, 0.36, (0, 0, 0.22), mat=mat_glass, flat=True),
        add_sphere("GlassBase", 0.168, (0, 0, 0.14), scale=(1.0, 1.0, 0.68), subdiv=2, mat=mat_glass, flat=True),
        # Silver neck & rounded stopper cap
        add_cone("SilverNeck", 12, 0.072, 0.066, 0.08, (0, 0, 0.44), mat=mat_silver, flat=False),
        add_sphere("SilverCap", 0.068, (0, 0, 0.51), scale=(1.0, 1.0, 0.78), subdiv=1, mat=mat_silver, flat=True),
        # Decorative blue-silver belt band
        add_torus("WaistBand", 0.155, 0.018, major_seg=14, minor_seg=6, loc=(0, 0, 0.18), mat=mat_strap, flat=True),
    ]
    join_and_ground(parts, "Item_Stamina_Tonic", ground_z=True)
    export_glb("item_stamina_tonic.glb")


def build_item_stamina_elixir():
    clear_scene()
    mat_gourd = make_mat("Elixir_Bottle", "#06B6D4", roughness=0.18, metallic=0.12, emission_hex="#0891B2", emission_strength=1.5)
    mat_gold = make_mat("Elixir_Gold", "#FACC15", roughness=0.25, metallic=0.85)
    mat_leaf = make_mat("Elixir_Leaf", "#22C55E", roughness=0.55, emission_hex="#4ADE80", emission_strength=0.6)
    mat_cork = make_mat("Elixir_Cork", "#92400E", roughness=0.85)

    parts = [
        # Double-bulb herbal gourd flask
        add_sphere("GourdBot", 0.19, (0, 0, 0.18), scale=(1.0, 1.0, 0.88), subdiv=2, mat=mat_gourd, flat=True),
        add_sphere("GourdTop", 0.13, (0, 0, 0.39), scale=(1.0, 1.0, 0.92), subdiv=2, mat=mat_gourd, flat=True),
        # Golden waist filigree ring
        add_torus("GoldWaist", 0.135, 0.022, major_seg=14, minor_seg=6, loc=(0, 0, 0.30), mat=mat_gold, flat=True),
        # Neck + cork
        add_cone("Neck", 10, 0.060, 0.056, 0.10, (0, 0, 0.53), mat=mat_gold, flat=True),
        add_cone("Cork", 8, 0.044, 0.056, 0.08, (0, 0, 0.60), mat=mat_cork, flat=True),
        # Stylized forest herbal leaves tied at the waist
        add_crystal_prism("Leaf1", 4, 0.055, 0.04, tip_h=0.10, bot_h=0.05, loc=(0.17, -0.05, 0.34), rot=(0.2, 0.75, -0.3), scale=(1.0, 0.32, 1.0), mat=mat_leaf),
        add_crystal_prism("Leaf2", 4, 0.048, 0.03, tip_h=0.09, bot_h=0.04, loc=(0.14, 0.08, 0.38), rot=(-0.3, 0.55, 0.4), scale=(1.0, 0.32, 1.0), mat=mat_leaf),
    ]
    join_and_ground(parts, "Item_Stamina_Elixir", ground_z=True)
    export_glb("item_stamina_elixir.glb")


def build_item_smoke_bomb():
    clear_scene()
    mat_iron = make_mat("Smoke_Iron", "#27272A", roughness=0.45, metallic=0.78)
    mat_rune = make_mat("Smoke_Rune", "#A78BFA", roughness=0.20, emission_hex="#8B5CF6", emission_strength=2.6)
    mat_brass = make_mat("Smoke_Brass", "#D97706", roughness=0.32, metallic=0.84)
    mat_fuse = make_mat("Smoke_Fuse", "#D6C5A3", roughness=0.90)
    mat_spark = make_mat("Smoke_Spark", "#FEF08A", roughness=0.15, emission_hex="#F97316", emission_strength=3.8)

    parts = [
        # Faceted dark iron ninja sphere
        add_sphere("BombBody", 0.21, (0, 0, 0.22), subdiv=2, mat=mat_iron, flat=True),
        # Glowing violet arcane smoke band around equator
        add_torus("RuneBand", 0.212, 0.022, major_seg=16, minor_seg=6, loc=(0, 0, 0.22), mat=mat_rune, flat=True),
        # Brass nozzle cap
        add_cone("Collar", 10, 0.082, 0.068, 0.08, (0, 0, 0.43), mat=mat_brass, flat=True),
        # Curved lit fuse
        add_tube("Fuse", [
            (0.0, 0.0, 0.46, 0.014),
            (0.02, 0.0, 0.54, 0.013),
            (0.08, 0.02, 0.60, 0.012),
            (0.14, 0.03, 0.58, 0.011),
        ], sides=8, mat=mat_fuse),
        # Glowing spark tip
        add_sphere("Spark", 0.038, (0.15, 0.03, 0.58), subdiv=1, mat=mat_spark, flat=True),
    ]
    join_and_ground(parts, "Item_Smoke_Bomb", ground_z=True)
    export_glb("item_smoke_bomb.glb")


def build_item_arrow_bundle():
    clear_scene()
    mat_leather = make_mat("Quiv_Leather", "#6D4226", roughness=0.82)
    mat_strap = make_mat("Quiv_Strap", "#3A2112", roughness=0.86)
    mat_brass = make_mat("Quiv_Brass", "#EAB308", roughness=0.30, metallic=0.84)
    mat_shaft = make_mat("Quiv_Shaft", "#C49A6C", roughness=0.78)
    mat_fletch = make_mat("Quiv_Fletch", "#FEF3C7", roughness=0.65, emission_hex="#FACC15", emission_strength=0.45)
    mat_steel = make_mat("Quiv_Steel", "#CBD5E1", roughness=0.22, metallic=0.88)

    parts = [
        # Tapered leather quiver cylinder
        add_cone("QuiverBody", 10, 0.115, 0.145, 0.46, (0, 0, 0.24), mat=mat_leather, flat=True),
        # Leather rim + mid reinforcement band + brass buckle
        add_torus("QuivRim", 0.148, 0.020, major_seg=12, minor_seg=6, loc=(0, 0, 0.46), mat=mat_strap, flat=True),
        add_torus("QuivMid", 0.132, 0.018, major_seg=12, minor_seg=6, loc=(0, 0, 0.24), mat=mat_strap, flat=True),
        add_box("Buckle", (0, -0.148, 0.24), (0.062, 0.022, 0.056), mat=mat_brass, flat=True),
    ]

    # 5 feathered arrows poking out of the quiver at slight natural angles
    arrow_specs = [
        (0.0, 0.0, 0.0, 0.0),
        (0.055, 0.03, 0.08, -0.10),
        (-0.055, 0.035, 0.10, 0.10),
        (0.035, -0.055, -0.10, -0.07),
        (-0.04, -0.05, -0.09, 0.09),
    ]
    for idx, (ax, ay, rx, ry) in enumerate(arrow_specs):
        # Shaft
        parts.append(add_cone(f"Shaft_{idx}", 6, 0.011, 0.011, 0.44, (ax, ay, 0.48), rot=(rx, ry, 0), mat=mat_shaft, flat=True))
        # Fletching vanes (2 crossed thin boxes near top of shaft)
        fz = 0.65
        parts.append(add_box(f"FletchA_{idx}", (ax + ry * 0.16, ay - rx * 0.16, fz), (0.058, 0.008, 0.095), rot=(rx, ry, 0.3 * idx), mat=mat_fletch, flat=True))
        parts.append(add_box(f"FletchB_{idx}", (ax + ry * 0.16, ay - rx * 0.16, fz), (0.008, 0.058, 0.095), rot=(rx, ry, 0.3 * idx), mat=mat_fletch, flat=True))
    # One display arrow leaning diagonally outside to show the steel arrowhead clearly
    parts.append(add_cone("SideShaft", 6, 0.012, 0.012, 0.56, (0.18, -0.08, 0.30), rot=(0.12, -0.32, 0), mat=mat_shaft, flat=True))
    parts.append(add_cone("SideTip", 4, 0.032, 0.003, 0.095, (0.275, -0.11, 0.58), rot=(0.12, -0.32, 0), mat=mat_steel, flat=True))

    join_and_ground(parts, "Item_Arrow_Bundle", ground_z=True)
    export_glb("item_arrow_bundle.glb")


def build_item_whetstone():
    clear_scene()
    mat_slate = make_mat("Whet_Slate", "#334155", roughness=0.78, metallic=0.12)
    mat_stone_hi = make_mat("Whet_Edge", "#475569", roughness=0.65, metallic=0.18)
    mat_rune = make_mat("Whet_Rune", "#34D399", roughness=0.18, emission_hex="#10B981", emission_strength=2.6)
    mat_leather = make_mat("Whet_Leather", "#5C3A21", roughness=0.84)

    parts = [
        # Main beveled whetstone sharpening brick resting at a slight heroic angle
        add_box("MainBlock", (0, 0, 0.14), (0.48, 0.22, 0.14), rot=(0, math.radians(-8), 0), mat=mat_slate, bevel=0.022),
        # Upper finer honing surface layer
        add_box("TopLayer", (0, 0, 0.21), (0.44, 0.19, 0.035), rot=(0, math.radians(-8), 0), mat=mat_stone_hi, bevel=0.008),
        # Glowing emerald ancient rune inlay along the center
        add_box("RuneBar", (0, 0, 0.23), (0.28, 0.042, 0.018), rot=(0, math.radians(-8), 0), mat=mat_rune, flat=True),
        add_crystal_prism("RuneGem", 4, 0.045, 0.015, tip_h=0.02, bot_h=0.01, loc=(0, 0, 0.245), rot=(0, math.radians(-8), math.radians(45)), mat=mat_rune),
        # Leather grip strap wrapped around one end
        add_box("Strap", (-0.15, 0, 0.16), (0.085, 0.245, 0.175), rot=(0, math.radians(-8), 0), mat=mat_leather, bevel=0.010),
    ]
    join_and_ground(parts, "Item_Whetstone", ground_z=True)
    export_glb("item_whetstone.glb")


def build_item_repair_dust():
    clear_scene()
    mat_pouch = make_mat("Dust_Pouch", "#115E59", roughness=0.82)
    mat_cord = make_mat("Dust_Cord", "#F59E0B", roughness=0.42, metallic=0.65)
    mat_dust = make_mat("Dust_Glow", "#2DD4BF", roughness=0.18, emission_hex="#14B8A6", emission_strength=2.8)
    mat_spark = make_mat("Dust_Spark", "#CCFBF1", roughness=0.10, emission_hex="#5EEAD4", emission_strength=3.6)

    parts = [
        # Soft bulging apothecary pouch base
        add_sphere("PouchBase", 0.22, (0, 0, 0.19), scale=(1.05, 0.98, 0.88), subdiv=2, mat=mat_pouch, flat=True),
        # Cinched golden cord
        add_torus("Cord", 0.115, 0.022, major_seg=14, minor_seg=6, loc=(0, 0, 0.34), mat=mat_cord, flat=True),
        # Flared open pouch collar
        add_cone("Collar", 10, 0.11, 0.165, 0.11, (0, 0, 0.40), mat=mat_pouch, flat=True),
        # Overflowing glowing Lumina crystal dust mound
        add_sphere("DustMound", 0.135, (0, 0, 0.44), scale=(1.0, 1.0, 0.72), subdiv=1, mat=mat_dust, flat=True),
        # Floating sparkling dust crystal motes above pouch
        add_crystal_prism("Mote1", 4, 0.042, 0.04, tip_h=0.05, bot_h=0.04, loc=(0.04, 0.02, 0.58), rot=(0.2, 0.3, 0), mat=mat_spark),
        add_crystal_prism("Mote2", 4, 0.032, 0.03, tip_h=0.04, bot_h=0.03, loc=(-0.09, -0.04, 0.55), rot=(-0.3, -0.2, 0.4), mat=mat_dust),
        add_crystal_prism("Mote3", 4, 0.028, 0.025, tip_h=0.03, bot_h=0.03, loc=(0.08, -0.07, 0.52), rot=(0.1, -0.4, 0.8), mat=mat_spark),
        # Hanging golden crystal charm on pouch front
        add_crystal_prism("Charm", 4, 0.035, 0.03, tip_h=0.04, bot_h=0.04, loc=(0, -0.22, 0.24), mat=mat_spark),
    ]
    join_and_ground(parts, "Item_Repair_Dust", ground_z=True)
    export_glb("item_repair_dust.glb")


def build_item_enhance_stone_common():
    """COMMON: Crude Enhancement Stone — iron-bound amber forge chunk with warm ember core."""
    clear_scene()
    mat_iron = make_mat("EnhC_Iron", "#475569", roughness=0.62, metallic=0.68)
    mat_stone = make_mat("EnhC_Stone", "#78350F", roughness=0.72, metallic=0.10)
    mat_core = make_mat("EnhC_Core", "#F59E0B", roughness=0.22, emission_hex="#D97706", emission_strength=2.6)
    mat_rivet = make_mat("EnhC_Rivet", "#94A3B8", roughness=0.38, metallic=0.82)

    parts = [
        # Heavy faceted amber-slate forge stone
        add_crystal_prism("MainChunk", 6, 0.21, 0.22, tip_h=0.17, bot_h=0.10, loc=(0, 0, 0.22), mat=mat_stone),
        # Glowing molten-amber fissure core peeking through
        add_crystal_prism("EmberCore", 6, 0.14, 0.26, tip_h=0.20, bot_h=0.08, loc=(0, 0, 0.25), rot=(0, 0, math.radians(30)), mat=mat_core),
        # Forged iron waist collar band + 4 rivets
        add_torus("IronBand", 0.205, 0.030, major_seg=12, minor_seg=6, loc=(0, 0, 0.21), mat=mat_iron, flat=True),
        add_box("Rivet1", (0.225, 0, 0.21), (0.04, 0.04, 0.04), mat=mat_rivet, flat=True),
        add_box("Rivet2", (-0.225, 0, 0.21), (0.04, 0.04, 0.04), mat=mat_rivet, flat=True),
        add_box("Rivet3", (0, 0.225, 0.21), (0.04, 0.04, 0.04), mat=mat_rivet, flat=True),
        add_box("Rivet4", (0, -0.225, 0.21), (0.04, 0.04, 0.04), mat=mat_rivet, flat=True),
        # Small glowing anvil-spark chip on top
        add_crystal_prism("TopSpark", 4, 0.045, 0.05, tip_h=0.06, bot_h=0.04, loc=(0.08, -0.06, 0.44), rot=(0.2, 0.3, 0.1), mat=mat_core),
    ]
    join_and_ground(parts, "Item_Enhance_Stone_Common", ground_z=True)
    export_glb("item_enhance_stone_common.glb")


def build_item_enhance_stone_rare():
    """RARE: Refined Enhancement Stone — twin azure forge prisms clamped in bright steel."""
    clear_scene()
    mat_steel = make_mat("EnhR_Steel", "#CBD5E1", roughness=0.28, metallic=0.88)
    mat_frame = make_mat("EnhR_Frame", "#1E3A5F", roughness=0.45, metallic=0.65)
    mat_crystal = make_mat("EnhR_Crystal", "#38BDF8", roughness=0.14, emission_hex="#0284C7", emission_strength=3.0)
    mat_spark = make_mat("EnhR_Spark", "#BAE6FD", roughness=0.10, emission_hex="#7DD3FC", emission_strength=4.0)

    parts = [
        # Hexagonal forged steel pedestal
        add_cone("Base", 6, 0.22, 0.18, 0.10, (0, 0, 0.05), mat=mat_frame, flat=True),
        # Tall refined sapphire-azure primary crystal
        add_crystal_prism("MainPrism", 6, 0.145, 0.34, tip_h=0.24, bot_h=0.10, loc=(0, 0, 0.30), mat=mat_crystal),
        # Twin angled companion shards
        add_crystal_prism("SidePrismA", 5, 0.075, 0.20, tip_h=0.14, bot_h=0.06, loc=(0.14, -0.05, 0.23), rot=(0.15, 0.32, 0.2), mat=mat_spark),
        add_crystal_prism("SidePrismB", 5, 0.068, 0.18, tip_h=0.12, bot_h=0.06, loc=(-0.13, 0.06, 0.21), rot=(-0.18, -0.28, -0.3), mat=mat_crystal),
        # Tilted bright steel clamp ring + 2 vertical prongs
        add_torus("SteelRing", 0.19, 0.024, major_seg=16, minor_seg=6, loc=(0, 0, 0.26), rot=(0.24, -0.18, 0), mat=mat_steel, flat=True),
        add_box("ProngL", (-0.165, 0, 0.22), (0.036, 0.052, 0.24), rot=(0, -0.12, 0), mat=mat_steel, bevel=0.006),
        add_box("ProngR", (0.165, 0, 0.22), (0.036, 0.052, 0.24), rot=(0, 0.12, 0), mat=mat_steel, bevel=0.006),
    ]
    join_and_ground(parts, "Item_Enhance_Stone_Rare", ground_z=True)
    export_glb("item_enhance_stone_rare.glb")


def build_item_enhance_stone_epic():
    """EPIC: Runic Enhancement Stone — royal violet rune crystal with gilded prongs & dual orbiting rune rings."""
    clear_scene()
    mat_obsidian = make_mat("EnhE_Obsidian", "#1E1B2E", roughness=0.40, metallic=0.55)
    mat_gold = make_mat("EnhE_Gold", "#F59E0B", roughness=0.26, metallic=0.90)
    mat_crystal = make_mat("EnhE_Crystal", "#A855F7", roughness=0.12, emission_hex="#9333EA", emission_strength=3.4)
    mat_rune = make_mat("EnhE_Rune", "#F0ABFC", roughness=0.10, emission_hex="#E879F9", emission_strength=4.2)

    parts = [
        # Obsidian chalice base
        add_cone("Base", 8, 0.22, 0.14, 0.12, (0, 0, 0.06), mat=mat_obsidian, flat=True),
        add_torus("BaseTrim", 0.17, 0.022, major_seg=16, minor_seg=6, loc=(0, 0, 0.11), mat=mat_gold, flat=True),
        # Central faceted violet rune core
        add_crystal_prism("MainCrystal", 8, 0.155, 0.36, tip_h=0.26, bot_h=0.14, loc=(0, 0, 0.36), mat=mat_crystal),
        # 4 gilded forge prongs cradling the crystal
        *[
            add_box(
                f"Claw_{i}",
                (math.cos(a) * 0.18, math.sin(a) * 0.18, 0.27),
                (0.040, 0.040, 0.26),
                rot=(math.sin(a) * 0.22, -math.cos(a) * 0.22, a),
                mat=mat_gold,
                bevel=0.006,
            )
            for i, a in enumerate([0, math.pi * 0.5, math.pi, math.pi * 1.5])
        ],
        # Dual crossed glowing rune halo rings
        add_torus("RuneRingA", 0.255, 0.016, major_seg=20, minor_seg=6, loc=(0, 0, 0.38), rot=(0.55, 0.25, 0), mat=mat_rune, flat=True),
        add_torus("RuneRingB", 0.235, 0.014, major_seg=20, minor_seg=6, loc=(0, 0, 0.38), rot=(-0.48, -0.35, 0.4), mat=mat_gold, flat=True),
        # Floating rune sparks
        add_crystal_prism("OrbA", 4, 0.036, 0.04, tip_h=0.05, bot_h=0.04, loc=(0.24, 0.08, 0.52), mat=mat_rune),
        add_crystal_prism("OrbB", 4, 0.030, 0.03, tip_h=0.04, bot_h=0.03, loc=(-0.22, -0.10, 0.48), mat=mat_rune),
    ]
    join_and_ground(parts, "Item_Enhance_Stone_Epic", ground_z=True)
    export_glb("item_enhance_stone_epic.glb")


def build_item_enhance_stone_legendary():
    """LEGENDARY: Mythic Forge Crystal — radiant solar-gold core crowned by forged phoenix-gold armor & orbital sparks."""
    clear_scene()
    mat_gold = make_mat("EnhL_Gold", "#F59E0B", roughness=0.22, metallic=0.94)
    mat_bronze = make_mat("EnhL_Bronze", "#7C2D12", roughness=0.38, metallic=0.78)
    mat_sun = make_mat("EnhL_Sun", "#FACC15", roughness=0.10, emission_hex="#F59E0B", emission_strength=4.2)
    mat_white = make_mat("EnhL_White", "#FEF9C3", roughness=0.08, emission_hex="#FEF08A", emission_strength=5.2)

    parts = [
        # Ornate bronze-and-gold anvil plinth
        add_cone("Plinth", 8, 0.24, 0.16, 0.12, (0, 0, 0.06), mat=mat_bronze, flat=True),
        add_torus("PlinthGold", 0.20, 0.026, major_seg=16, minor_seg=6, loc=(0, 0, 0.12), mat=mat_gold, flat=True),
        # Radiant solar-gold diamond core + incandescent inner spire
        add_crystal_prism("SolarCore", 8, 0.17, 0.38, tip_h=0.30, bot_h=0.18, loc=(0, 0, 0.42), mat=mat_sun),
        add_crystal_prism("InnerSpire", 4, 0.09, 0.44, tip_h=0.34, bot_h=0.14, loc=(0, 0, 0.44), rot=(0, 0, math.radians(45)), mat=mat_white),
        # 4 sculpted phoenix-gold armor wings framing the crystal
        *[
            add_crystal_prism(
                f"Wing_{i}",
                4,
                0.055,
                0.24,
                tip_h=0.18,
                bot_h=0.08,
                loc=(math.cos(a) * 0.21, math.sin(a) * 0.21, 0.36),
                rot=(math.sin(a) * 0.38, -math.cos(a) * 0.38, a),
                mat=mat_gold,
            )
            for i, a in enumerate([0, math.pi * 0.5, math.pi, math.pi * 1.5])
        ],
        # Crown halo ring + tilted orbital arc
        add_torus("CrownRing", 0.26, 0.020, major_seg=24, minor_seg=6, loc=(0, 0, 0.44), rot=(0.35, -0.22, 0), mat=mat_gold, flat=True),
        add_torus("SolarHalo", 0.29, 0.013, major_seg=24, minor_seg=6, loc=(0, 0, 0.44), rot=(-0.55, 0.32, 0.2), mat=mat_white, flat=True),
        # 3 levitating solar sparks
        add_crystal_prism("Spark1", 4, 0.038, 0.04, tip_h=0.06, bot_h=0.04, loc=(0.26, -0.06, 0.62), mat=mat_white),
        add_crystal_prism("Spark2", 4, 0.034, 0.035, tip_h=0.05, bot_h=0.04, loc=(-0.25, 0.10, 0.58), mat=mat_sun),
        add_crystal_prism("Spark3", 4, 0.030, 0.03, tip_h=0.05, bot_h=0.03, loc=(0.02, 0.24, 0.66), mat=mat_white),
    ]
    join_and_ground(parts, "Item_Enhance_Stone_Legendary", ground_z=True)
    export_glb("item_enhance_stone_legendary.glb")


def main():
    only_enhance = os.environ.get("ONLY_ENHANCE") == "1"
    if only_enhance:
        print("=== Building 4 Multi-Rarity Enhancement Stone GLBs ===")
        build_item_enhance_stone_common()
        build_item_enhance_stone_rare()
        build_item_enhance_stone_epic()
        build_item_enhance_stone_legendary()
        print("=== Done! 4 Enhancement Stone GLBs exported to public/models/ ===")
        return

    print("=== Building Lumina Currency, Mana Stones, Weapons & Items (26 GLBs) ===")
    build_currency_lumina_shard()

    build_mana_stone_fragment()
    build_mana_stone_moss()
    build_mana_stone_dew()
    build_mana_stone_forest()
    build_mana_stone_frost()
    build_mana_stone_amber()
    build_mana_stone_ember()
    build_mana_stone_void()
    build_mana_stone_bloodmoon()
    build_mana_stone_ancient()

    build_weapon_meadow_blade()
    build_weapon_sunfire_claymore()
    build_weapon_lightbringer()
    build_weapon_starlight_longbow()

    build_item_health_potion()
    build_item_stamina_tonic()
    build_item_stamina_elixir()
    build_item_smoke_bomb()
    build_item_arrow_bundle()
    build_item_whetstone()
    build_item_repair_dust()

    build_item_enhance_stone_common()
    build_item_enhance_stone_rare()
    build_item_enhance_stone_epic()
    build_item_enhance_stone_legendary()
    print("=== Done! All 26 GLB assets exported to public/models/ ===")


if __name__ == "__main__":
    main()
