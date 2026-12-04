"""
Lumina: Meadow's Edge — High-Craft Blender 5.2 Upgrade for Legacy World Props
Upgrades 7 core legacy environment props with smooth beveled silhouettes,
rich PBR materials, and 100% preserved pivots, dimensions & node/material names:

  1. public/models/prop_pine_tree.glb  (Pine_Tree — 4.5m tall, scalloped 4-tier stylized pine)
  2. public/models/prop_rock.glb       (Mossy_Rock — 1.8m wide, layered boulder + smooth moss cap)
  3. public/models/prop_chest.glb      (Prop_Chest -> Chest_Base + Chest_Lid hinged at (0,0.34,0.44))
  4. public/models/prop_shrine.glb     (Prop_Shrine -> Shrine_Base + Shrine_Crystal at (0,0,1.90))
  5. public/models/prop_pillar.glb     (Ruined_Pillar — 3.5m tall fluted fractured stone column)
  6. public/models/prop_fence.glb      (Wooden_Fence — 2.0m wide beveled timber posts & rails)
  7. public/models/stealth_bush.glb    (StealthBush_Root -> Bush_Dark/Mid/Bright/Berries)
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Matrix, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")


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


def make_mat(name, hex_color, roughness=0.82, metallic=0.0, emission_hex=None, emission_strength=0.0):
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


def bevel_autosmooth(obj, width=0.02, segments=2, split_deg=42.0):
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


def smooth_displace(obj, amp=0.06, freq=3.0, seed=1):
    rng = random.Random(seed)
    p = [rng.uniform(0, 6.28) for _ in range(6)]
    mesh = obj.data
    for v in mesh.vertices:
        c = v.co
        n = (
            math.sin(c.x * freq + p[0]) * math.cos(c.y * freq + p[1])
            + math.sin(c.z * freq * 1.15 + p[2]) * 0.65
            + 0.35 * math.cos(c.x * freq * 2.1 + p[3]) * math.sin(c.z * freq * 2.0 + p[4])
        )
        r = c.normalized() if c.length > 1e-5 else Vector((0, 0, 1))
        v.co = c + r * (n * amp)
    mesh.update()
    set_smooth(obj, True)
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
            rr = r * (1.0 + ridge_amp * math.sin(ang * ridges + t * 1.8))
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


def add_box(name, loc, scale, rot=(0, 0, 0), mat=None, bevel=0.02, split_deg=42.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    return bevel_autosmooth(o, bevel, 2, split_deg)


def add_sphere(name, radius, loc, scale=(1, 1, 1), rot=(0, 0, 0), subdiv=2, mat=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    set_smooth(o, True)
    return o


def add_cone(name, verts, r1, r2, depth, loc, rot=(0, 0, 0), scale=(1, 1, 1), mat=None, split_deg=44.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    return bevel_autosmooth(o, 0.0, 1, split_deg)


def join_with_pivot(objs, name, pivot=(0.0, 0.0, 0.0)):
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
    p = Vector(pivot)
    if p.length > 0:
        for v in j.data.vertices:
            v.co -= p
        j.data.update()
    j.location = p
    j.rotation_euler = (0.0, 0.0, 0.0)
    j.scale = (1.0, 1.0, 1.0)
    return j


def parent_keep(child, parent, child_p, parent_p):
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.location = Vector(child_p) - Vector(parent_p)
    child.rotation_euler = (0.0, 0.0, 0.0)
    child.scale = (1.0, 1.0, 1.0)


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    kb = os.path.getsize(out_path) / 1024.0
    tris = sum(
        sum(len(p.vertices) - 2 for p in o.data.polygons)
        for o in bpy.context.scene.objects
        if o.type == "MESH" and o.data
    )
    print(f"[Legacy Prop Upgrade] {filename:24s} | {kb:6.1f} KB | {tris:5d} tris")


# ============================================================================
# 1. prop_pine_tree.glb — Sculpted Scalloped 4-Tier Stylized Pine (4.6m tall)
# ============================================================================
def add_scalloped_pine_tier(name, z_bot, height, r_bot, r_top, lobes, twist, mat):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    segs = lobes * 2
    rings_def = [
        (z_bot, r_bot * 0.72, 0.0),         # Inner recessed underside
        (z_bot + height * 0.05, r_bot, 0.14),  # Drooping scalloped outer tips
        (z_bot + height * 0.42, r_bot * 0.68, 0.09),
        (z_bot + height * 0.78, r_bot * 0.34, 0.05),
    ]
    rings = []
    for rz, rr, sc_amp in rings_def:
        rv = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0 + twist
            scallop = 1.0 + sc_amp * (1.0 if s % 2 == 0 else -1.0)
            droop = -0.10 * (1.0 if s % 2 == 0 else 0.0) if sc_amp > 0.10 else 0.0
            rv.append(bm.verts.new((math.cos(ang) * rr * scallop, math.sin(ang) * rr * scallop, rz + droop)))
        rings.append(rv)
    apex = bm.verts.new((0.0, 0.0, z_bot + height))
    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((rings[-1][s], rings[-1][sn], apex))
    bm.faces.new(tuple(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_mat(obj, mat)
    bevel_autosmooth(obj, 0.0, 1, 52.0)
    return obj


def build_pine_tree():
    clear_scene()
    mat_trunk = make_mat("Mat_Pine_Trunk", "#5C3C24", roughness=0.90)
    mat_dark = make_mat("Mat_Pine_LeafDark", "#1F523B", roughness=0.84)
    mat_mid = make_mat("Mat_Pine_LeafMid", "#2F724B", roughness=0.80)
    mat_light = make_mat("Mat_Pine_LeafLight", "#529A56", roughness=0.76)

    parts = [
        add_tube(
            "Pine_Trunk",
            [(0, 0, -0.05, 0.34), (0, 0, 0.45, 0.25), (0.02, -0.01, 1.35, 0.19), (0, 0, 2.35, 0.12)],
            sides=10, mat=mat_trunk, ridge_amp=0.08, ridges=5
        ),
        add_scalloped_pine_tier("Pine_Tier1", 1.15, 1.45, 1.42, 0.0, 8, 0.0, mat_dark),
        add_scalloped_pine_tier("Pine_Tier2", 2.00, 1.32, 1.14, 0.0, 7, 0.35, mat_mid),
        add_scalloped_pine_tier("Pine_Tier3", 2.82, 1.16, 0.86, 0.0, 7, 0.72, mat_mid),
        add_scalloped_pine_tier("Pine_Tier4", 3.52, 1.06, 0.56, 0.0, 6, 1.10, mat_light),
    ]
    join_with_pivot(parts, "Pine_Tree")
    export_glb("prop_pine_tree.glb")


# ============================================================================
# 2. prop_rock.glb — Sculpted Layered Boulder + Smooth Moss Cushion
# ============================================================================
def build_rock():
    clear_scene()
    mat_rock = make_mat("Mat_Prop_Rock", "#6F7882", roughness=0.88)
    mat_rock_dark = make_mat("Mat_Prop_RockDark", "#545C66", roughness=0.92)
    mat_moss = make_mat("Mat_Prop_Moss", "#4B8636", roughness=0.88)

    r1 = add_sphere("Rock_Main", 0.88, (0.0, 0.0, 0.48), (1.12, 0.96, 0.70), subdiv=2, mat=mat_rock)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_displace(r1, amp=0.14, freq=2.2, seed=17)
    bevel_autosmooth(r1, 0.0, 1, 34.0)

    r2 = add_sphere("Rock_Side", 0.54, (0.64, -0.34, 0.28), (1.08, 0.92, 0.65), subdiv=2, mat=mat_rock_dark)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_displace(r2, amp=0.09, freq=2.8, seed=29)
    bevel_autosmooth(r2, 0.0, 1, 34.0)

    m1 = add_sphere("Rock_Moss", 0.58, (-0.08, 0.06, 0.94), (1.18, 1.04, 0.34), subdiv=2, mat=mat_moss)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_displace(m1, amp=0.05, freq=3.6, seed=41)

    join_with_pivot([r1, r2, m1], "Mossy_Rock")
    export_glb("prop_rock.glb")


# ============================================================================
# 3. prop_chest.glb — Beveled Oak & Riveted Gold Treasure Chest (Hinged Lid!)
# ============================================================================
def build_chest():
    clear_scene()
    mat_wood = make_mat("Mat_Chest_Wood", "#7A4824", roughness=0.76)
    mat_wood_dark = make_mat("Mat_Chest_WoodDark", "#593216", roughness=0.82)
    mat_gold = make_mat("Mat_Chest_Gold", "#E0B43E", roughness=0.30, metallic=0.82)
    mat_keyhole = make_mat("Mat_Chest_Keyhole", "#1E1B18", roughness=0.60, metallic=0.40)
    mat_glow = make_mat("Mat_Chest_Treasure", "#FDE047", roughness=0.22, metallic=0.75, emission_hex="#FACC15", emission_strength=1.4)

    root = bpy.data.objects.new("Prop_Chest", None)
    bpy.context.collection.objects.link(root)

    # Chest_Base (origin 0,0,0, resting at z = 0)
    base_parts = [
        add_box("Base_Body", (0, 0, 0.22), (0.96, 0.66, 0.44), mat=mat_wood, bevel=0.025),
        # Recessed golden treasure pile visible when opened!
        add_sphere("Gold_Pile1", 0.22, (-0.16, 0.0, 0.34), (1.3, 1.0, 0.45), subdiv=1, mat=mat_glow),
        add_sphere("Gold_Pile2", 0.20, (0.18, 0.02, 0.33), (1.2, 1.0, 0.42), subdiv=1, mat=mat_glow),
        # Golden-bronze trim bands & corner brackets
        add_box("Band_Bot", (0, 0, 0.045), (1.02, 0.72, 0.09), mat=mat_gold, bevel=0.015),
        add_box("Band_Top", (0, 0, 0.405), (1.02, 0.72, 0.065), mat=mat_gold, bevel=0.012),
        add_box("Band_L", (-0.34, 0, 0.22), (0.085, 0.71, 0.45), mat=mat_gold, bevel=0.012),
        add_box("Band_R", (0.34, 0, 0.22), (0.085, 0.71, 0.45), mat=mat_gold, bevel=0.012),
        # Front ornate lock plate & keyhole
        add_box("Lock_Plate", (0, -0.345, 0.34), (0.18, 0.055, 0.20), mat=mat_gold, bevel=0.015),
        add_box("Lock_Hole", (0, -0.372, 0.33), (0.042, 0.025, 0.075), mat=mat_keyhole, bevel=0.005),
    ]
    base_obj = join_with_pivot(base_parts, "Chest_Base", (0.0, 0.0, 0.0))

    # Chest_Lid (pivoted strictly at rear hinge (0, 0.34, 0.44) in Blender => [0, 0.44, -0.34] in Three.js!)
    lid_pivot = (0.0, 0.34, 0.44)
    lid_parts = []

    def add_chest_arch_strip(name, x0, x1, radius_y, radius_z, mat):
        m = bpy.data.meshes.new(f"{name}_Mesh")
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        bm = bmesh.new()
        steps = 12
        # Build arched cross-section from front (-radius_y) over top (+radius_z) to back (+radius_y)
        r0 = []
        r1 = []
        for s in range(steps + 1):
            ang = math.pi * (1.0 - s / steps)  # pi (-Y) -> 0 (+Y)
            py = math.cos(ang) * radius_y
            pz = 0.44 + math.sin(ang) * radius_z
            r0.append(bm.verts.new((x0, py, pz)))
            r1.append(bm.verts.new((x1, py, pz)))
        for s in range(steps):
            bm.faces.new((r0[s], r0[s + 1], r1[s + 1], r1[s]))
        # Flat underside & left/right end caps
        bm.faces.new((r0[-1], r0[0], r1[0], r1[-1]))
        bm.faces.new(tuple(r0))
        bm.faces.new(tuple(reversed(r1)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(m)
        bm.free()
        set_mat(o, mat)
        return bevel_autosmooth(o, 0.0, 1, 45.0)

    lid_parts.append(add_chest_arch_strip("Lid_Vault", -0.48, 0.48, 0.335, 0.25, mat_wood_dark))
    for lx0, lx1 in ((-0.495, -0.415), (-0.375, -0.305), (0.305, 0.375), (0.415, 0.495)):
        lid_parts.append(add_chest_arch_strip(f"Lid_Strap_{lx0}", lx0, lx1, 0.352, 0.266, mat_gold))
    lid_parts.append(add_box("Lid_Latch", (0, -0.352, 0.47), (0.14, 0.055, 0.11), mat=mat_gold, bevel=0.012))
    lid_obj = join_with_pivot(lid_parts, "Chest_Lid", lid_pivot)

    parent_keep(base_obj, root, (0, 0, 0), (0, 0, 0))
    parent_keep(lid_obj, root, lid_pivot, (0, 0, 0))
    export_glb("prop_chest.glb")


# ============================================================================
# 4. prop_shrine.glb — Ancient Spirit Shrine + Floating Radiant Crystal
# ============================================================================
def build_shrine():
    clear_scene()
    mat_stone = make_mat("Mat_Shrine_Stone", "#6B7482", roughness=0.84)
    mat_stone_dark = make_mat("Mat_Shrine_StoneDark", "#47505E", roughness=0.88)
    mat_gold = make_mat("Mat_Shrine_Gold", "#D4A742", roughness=0.32, metallic=0.78)
    mat_moss = make_mat("Mat_Shrine_Moss", "#4B8838", roughness=0.88)
    # Mat_Shrine_Crystal is dynamically brightened when shrineLit=true in WorldEnvironment.tsx!
    mat_crystal = make_mat(
        "Mat_Shrine_Crystal", "#FDE047", roughness=0.14, metallic=0.12, emission_hex="#FACC15", emission_strength=2.4
    )

    root = bpy.data.objects.new("Prop_Shrine", None)
    bpy.context.collection.objects.link(root)

    base_parts = []
    # Stepped beveled octagonal dais (r = 1.48 -> 1.15 -> 0.72)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=1.48, depth=0.28, location=(0, 0, 0.14), rotation=(0, 0, math.pi / 8))
    s1 = bpy.context.active_object
    set_mat(s1, mat_stone_dark)
    base_parts.append(bevel_autosmooth(s1, 0.04, 2, 42))

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=1.12, depth=0.24, location=(0, 0, 0.39), rotation=(0, 0, math.pi / 8))
    s2 = bpy.context.active_object
    set_mat(s2, mat_stone)
    base_parts.append(bevel_autosmooth(s2, 0.035, 2, 42))

    # Central carved pedestal spire
    base_parts.append(add_cone("Shrine_Pedestal", 8, 0.62, 0.44, 0.86, (0, 0, 0.92), rot=(0, 0, math.pi / 8), mat=mat_stone, split_deg=40))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.50, minor_radius=0.055, major_segments=20, minor_segments=8, location=(0, 0, 1.32))
    col = bpy.context.active_object
    set_mat(col, mat_gold)
    set_smooth(col, True)
    base_parts.append(col)

    # 4 corner rune obelisks framing the crystal
    for i in range(4):
        ang = i * (math.pi / 2.0) + math.pi / 4.0
        ox, oy = math.cos(ang) * 0.94, math.sin(ang) * 0.94
        base_parts.append(add_cone(f"Obelisk_{i}", 6, 0.16, 0.09, 0.95, (ox, oy, 0.96), rot=(0, 0, ang), mat=mat_stone_dark, split_deg=38))
        base_parts.append(add_sphere(f"ObeliskCap_{i}", 0.095, (ox, oy, 1.46), (1.0, 1.0, 1.25), subdiv=1, mat=mat_gold))

    # Soft moss tufts around base
    for mx, my, mz, seed in ((0.95, 0.38, 0.30, 11), (-0.88, -0.45, 0.28, 23), (0.28, -1.02, 0.28, 37)):
        ms = add_sphere(f"Shrine_Moss_{seed}", 0.26, (mx, my, mz), (1.3, 1.1, 0.5), subdiv=2, mat=mat_moss)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        smooth_displace(ms, amp=0.035, freq=4.0, seed=seed)
        base_parts.append(ms)

    base_obj = join_with_pivot(base_parts, "Shrine_Base", (0, 0, 0))

    # Shrine_Crystal pivoted strictly at (0, 0, 1.90) in Blender => [0, 1.90, 0] in Three.js
    c_pivot = (0.0, 0.0, 1.90)
    c_parts = [
        add_cone("Cry_Top", 6, 0.28, 0.0, 0.52, (0, 0, 2.16), mat=mat_crystal, split_deg=25),
        add_cone("Cry_Bot", 6, 0.28, 0.0, 0.42, (0, 0, 1.69), rot=(math.pi, 0, 0), mat=mat_crystal, split_deg=25),
    ]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.40, minor_radius=0.028, major_segments=24, minor_segments=8, location=c_pivot, rotation=(math.radians(24), math.radians(-16), 0))
    halo = bpy.context.active_object
    set_mat(halo, mat_gold)
    set_smooth(halo, True)
    c_parts.append(halo)
    crys_obj = join_with_pivot(c_parts, "Shrine_Crystal", c_pivot)

    parent_keep(base_obj, root, (0, 0, 0), (0, 0, 0))
    parent_keep(crys_obj, root, c_pivot, (0, 0, 0))
    export_glb("prop_shrine.glb")


# ============================================================================
# 5. prop_pillar.glb — Fluted Fractured Ancient Temple Pillar (3.5m tall)
# ============================================================================
def build_pillar():
    clear_scene()
    mat_stone = make_mat("Mat_Pillar_Stone", "#8A847A", roughness=0.88)
    mat_dark = make_mat("Mat_Pillar_Dark", "#635E56", roughness=0.92)
    mat_moss = make_mat("Mat_Pillar_Moss", "#4B8636", roughness=0.88)

    parts = [
        add_box("Pillar_Plinth1", (0, 0, 0.18), (0.98, 0.98, 0.36), mat=mat_dark, bevel=0.04),
        add_box("Pillar_Plinth2", (0, 0, 0.46), (0.80, 0.80, 0.22), mat=mat_stone, bevel=0.03),
    ]
    # 4 fluted stacked drums with slanted natural fracture on top drum
    drums = [(0.57, 0.72, 0.36), (1.30, 0.72, 0.35), (2.03, 0.70, 0.34), (2.74, 0.68, 0.33)]
    for i, (z0, h, r) in enumerate(drums):
        d = add_tube(f"Pillar_Drum_{i}", [(0, 0, z0, r), (0, 0, z0 + h - 0.015, r - 0.01)], sides=16, mat=mat_stone if i % 2 == 0 else mat_dark, ridge_amp=0.05, ridges=8)
        if i == 3:
            # Slanted broken top fracture
            for v in d.data.vertices:
                if v.co.z > z0 + h * 0.5:
                    v.co.z += v.co.x * 0.65 - 0.08
            d.data.update()
        bevel_autosmooth(d, 0.0, 1, 44.0)
        parts.append(d)

    # Moss & climbing vine
    m1 = add_sphere("Pillar_MossTop", 0.26, (-0.14, 0.08, 3.16), (1.25, 1.08, 0.48), subdiv=2, mat=mat_moss)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_displace(m1, amp=0.04, freq=4.2, seed=19)
    parts.append(m1)
    m2 = add_sphere("Pillar_MossBase", 0.30, (0.38, -0.30, 0.36), (1.25, 1.10, 0.52), subdiv=2, mat=mat_moss)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smooth_displace(m2, amp=0.04, freq=4.2, seed=29)
    parts.append(m2)

    vine = [(math.cos(k * 0.55) * 0.37, math.sin(k * 0.55) * 0.37, 0.40 + k * 0.27, 0.032) for k in range(10)]
    parts.append(add_tube("Pillar_Vine", vine, sides=6, mat=mat_moss))

    join_with_pivot(parts, "Ruined_Pillar")
    export_glb("prop_pillar.glb")


# ============================================================================
# 6. prop_fence.glb — Hand-Hewn Beveled Timber Fence (2.0m along X, 1.0m tall)
# ============================================================================
def build_fence():
    clear_scene()
    mat_wood = make_mat("Mat_Fence_Wood", "#7A5230", roughness=0.86)
    mat_wood_dark = make_mat("Mat_Fence_Dark", "#58391E", roughness=0.90)
    mat_iron = make_mat("Mat_Fence_Iron", "#363D45", roughness=0.45, metallic=0.75)

    parts = []
    for px in (-0.82, 0.0, 0.82):
        parts.append(add_box(f"Post_{px}", (px, 0, 0.48), (0.16, 0.16, 0.96), mat=mat_wood_dark, bevel=0.022))
        parts.append(add_cone(f"PostCap_{px}", 4, 0.115, 0.02, 0.12, (px, 0, 1.00), rot=(0, 0, math.pi / 4), mat=mat_wood_dark, split_deg=42))
    # Two horizontal chamfered rails + iron nail studs
    for rz in (0.34, 0.72):
        parts.append(add_box(f"Rail_{rz}", (0, -0.095, rz), (2.02, 0.065, 0.13), mat=mat_wood, bevel=0.015))
        for px in (-0.82, 0.0, 0.82):
            parts.append(add_sphere(f"Nail_{px}_{rz}", 0.022, (px, -0.13, rz), (1.0, 0.55, 1.0), subdiv=1, mat=mat_iron))

    join_with_pivot(parts, "Wooden_Fence")
    export_glb("prop_fence.glb")


# ============================================================================
# 7. stealth_bush.glb — Smooth Sculpted Multi-Layer Stealth Bush + Ruby Berries
# ============================================================================
def build_stealth_bush():
    clear_scene()
    mat_dark = make_mat("Mat_Bush_Dark", "#1D4D2F", roughness=0.84)
    mat_mid = make_mat("Mat_Bush_Mid", "#2F723B", roughness=0.80)
    mat_bright = make_mat("Mat_Bush_Bright", "#59A045", roughness=0.76)
    mat_berry = make_mat("Mat_Bush_Berry", "#F43F5E", roughness=0.25, emission_hex="#E11D48", emission_strength=0.45)

    root = bpy.data.objects.new("StealthBush_Root", None)
    bpy.context.collection.objects.link(root)

    def make_puff_group(name, specs, mat):
        objs = []
        for i, (x, y, z, r, sc, seed) in enumerate(specs):
            o = add_sphere(f"{name}_{i}", r, (x, y, z), sc, subdiv=2, mat=mat)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            smooth_displace(o, amp=0.075, freq=3.2, seed=seed)
            objs.append(o)
        return join_with_pivot(objs, name)

    dark_obj = make_puff_group("Bush_Dark", [
        (0.0, 0.0, 0.55, 0.78, (1.30, 1.24, 0.84), 11),
        (-0.72, 0.24, 0.45, 0.58, (1.16, 1.10, 0.80), 17),
        (0.74, -0.22, 0.46, 0.58, (1.16, 1.12, 0.80), 23),
        (0.10, 0.68, 0.44, 0.56, (1.15, 1.08, 0.78), 29),
        (-0.14, -0.66, 0.44, 0.54, (1.14, 1.08, 0.78), 37),
    ], mat_dark)

    mid_obj = make_puff_group("Bush_Mid", [
        (-0.42, -0.32, 0.82, 0.56, (1.18, 1.12, 0.78), 43),
        (0.46, 0.34, 0.84, 0.58, (1.18, 1.12, 0.78), 53),
        (-0.36, 0.46, 0.78, 0.50, (1.12, 1.08, 0.76), 61),
        (0.38, -0.44, 0.76, 0.48, (1.12, 1.08, 0.76), 67),
    ], mat_mid)

    bright_obj = make_puff_group("Bush_Bright", [
        (0.02, 0.02, 1.12, 0.54, (1.22, 1.16, 0.72), 73),
        (-0.32, 0.08, 1.02, 0.38, (1.14, 1.08, 0.74), 79),
        (0.30, -0.10, 1.04, 0.38, (1.14, 1.08, 0.74), 89),
    ], mat_bright)

    berry_pts = [
        (0.45, -0.58, 0.92), (-0.52, 0.42, 0.96), (0.18, 0.64, 0.98),
        (-0.22, -0.62, 0.94), (0.64, 0.14, 0.88), (-0.66, -0.18, 0.86),
        (0.10, -0.22, 1.38), (-0.28, 0.20, 1.30), (0.32, 0.24, 1.28),
    ]
    berry_objs = [add_sphere(f"Berry_{i}", 0.072, pt, subdiv=1, mat=mat_berry) for i, pt in enumerate(berry_pts)]
    berries_obj = join_with_pivot(berry_objs, "Bush_Berries")

    for ch in (dark_obj, mid_obj, bright_obj, berries_obj):
        parent_keep(ch, root, (0, 0, 0), (0, 0, 0))
    export_glb("stealth_bush.glb")


if __name__ == "__main__":
    build_pine_tree()
    build_rock()
    build_chest()
    build_shrine()
    build_pillar()
    build_fence()
    build_stealth_bush()
    print("[Legacy Prop Upgrade] All 7 legacy environment prop GLBs upgraded!")
