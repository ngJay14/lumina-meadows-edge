"""
Lumina: Meadow's Edge — Articulated Low-Poly Warden Generator (Joint-Separated, No Rig/Armature)
Produces public/models/player.glb with exact hierarchy & joint origins for Procedural Animation in Three.js:

  PlayerRoot (Empty at (0, 0, 0) under feet soles, facing -Y in Blender => +Z in Three.js)
   ├── Body        (Origin at hip center: (0, 0, 0.56))
   │    ├── Head   (Origin at neck joint: (0, 0, 1.24))
   │    ├── Arm_L  (Origin at left shoulder: (+0.275, 0, 1.18))
   │    └── Arm_R  (Origin at right shoulder: (-0.275, 0, 1.18))
   │         └── Weapon (Origin at grip inside right hand palm: (-0.305, -0.02, 0.72))
   ├── Leg_L       (Origin at left hip: (+0.135, 0, 0.56))
   └── Leg_R       (Origin at right hip: (-0.135, 0, 0.56))

Notes:
- Arms hang downward naturally from shoulder joints so rotation.x swings forward/backward smoothly
  for Run, Attack (-1.5 -> +1.2 rad), and Idle sway (rotation.z ±0.05 rad).
- Scale = (1, 1, 1) applied cleanly on every mesh; Location/Origin preserved at each joint pivot!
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
    roughness: float = 0.85,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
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

    if emission_hex and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex)
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = hex_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def flat_shade(obj):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = False


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def add_cone(name, verts, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    flat_shade(o)
    return o


def add_cyl(name, verts, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    flat_shade(o)
    return o


def add_box(name, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    flat_shade(o)
    return o


def add_ico(name, subdiv=1, radius=0.1, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=subdiv, radius=radius, location=loc, rotation=rot
    )
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if mat:
        set_mat(o, mat)
    flat_shade(o)
    return o


def merge_with_pivot(objs, target_name: str, pivot_world: tuple[float, float, float]):
    """
    Bake each piece into world space, join into one clean mesh, then shift Origin strictly
    to `pivot_world` while keeping Scale=(1,1,1) and Rotation=(0,0,0)!
    """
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
    flat_shade(joined)
    return joined


def parent_keep_world(child, parent, child_world_pivot, parent_world_pivot):
    """Parent `child` under `parent` using exact world-space pivots -> clean local offset."""
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.location = Vector(child_world_pivot) - Vector(parent_world_pivot)
    child.rotation_euler = (0.0, 0.0, 0.0)
    child.scale = (1.0, 1.0, 1.0)


def create_sculpted_hood(name: str, mat):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    rings = [
        (-0.178, 1.445, 0.175, 0.215, 0.165),
        (-0.045, 1.465, 0.205, 0.235, 0.195),  # Top peaks right at 1.700m!
        (0.115, 1.445, 0.185, 0.210, 0.180),
        (0.245, 1.405, 0.085, 0.105, 0.095),
    ]
    sides = 8
    ring_verts = []

    for r_idx, (cy, cz, rx, rz_top, rz_bot) in enumerate(rings):
        verts = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0 + math.pi / 8.0
            ca, sa = math.cos(ang), math.sin(ang)
            x = ca * rx
            z = cz + (sa * rz_top if sa >= 0 else sa * rz_bot)
            y = cy - (0.042 if (r_idx == 0 and sa > 0.5) else 0.0)
            verts.append(bm.verts.new((x, y, z)))
        ring_verts.append(verts)

    for r_idx in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[r_idx], ring_verts[r_idx + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    tip = bm.verts.new((0.0, 0.315, 1.365))
    for s in range(sides):
        sn = (s + 1) % sides
        bm.faces.new((ring_verts[-1][s], ring_verts[-1][sn], tip))

    inner_front = []
    for s in range(sides):
        v = ring_verts[0][s].co
        inner_front.append(bm.verts.new((v.x * 0.84, v.y + 0.055, 1.445 + (v.z - 1.445) * 0.84)))
    for s in range(sides):
        sn = (s + 1) % sides
        bm.faces.new((ring_verts[0][sn], ring_verts[0][s], inner_front[s], inner_front[sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    set_mat(obj, mat)
    flat_shade(obj)
    return obj


def build_articulated_player():
    clear_scene()

    # Shared Principled BSDF Materials
    mat_crimson = make_mat("Mat_Cloak_Crimson", "#B83227", roughness=0.85)
    mat_gold = make_mat("Mat_Trim_GoldBronze", "#D4AF37", roughness=0.85, metallic=0.25)
    mat_belt = make_mat("Mat_Belt_Brown", "#795548", roughness=0.85)
    mat_face_dark = make_mat("Mat_Face_Shadow", "#1A1A24", roughness=0.85)
    mat_eye_glow = make_mat(
        "Mat_Eye_WarmGlow", "#FFF5D6", roughness=0.85, emission_hex="#FFF5D6", emission_strength=3.0
    )
    mat_leather = make_mat("Mat_Leather_Dark", "#2C1E1A", roughness=0.85)
    mat_blade = make_mat("Mat_Sword_Silver", "#ECF0F1", roughness=0.20, metallic=0.80)
    mat_sword_gold = make_mat("Mat_Sword_Gold", "#F1C40F", roughness=0.35, metallic=0.75)
    mat_sword_grip = make_mat("Mat_Sword_Grip", "#5D4037", roughness=0.88)

    # Joint Pivot World Coordinates (Blender Z-up, facing -Y)
    HIP_Z = 0.56
    NECK_Z = 1.24
    SHOULDER_X = 0.275
    SHOULDER_Z = 1.18
    HAND_R_POS = (-0.315, -0.02, 0.72)

    # -----------------------------------------------------------------------
    # 1. Root Empty "PlayerRoot" at (0, 0, 0)
    # -----------------------------------------------------------------------
    root = bpy.data.objects.new("PlayerRoot", None)
    root.empty_display_type = "ARROWS"
    root.empty_display_size = 0.35
    root.location = (0.0, 0.0, 0.0)
    bpy.context.collection.objects.link(root)

    # -----------------------------------------------------------------------
    # 2. "Body" (Torso + Cloak + Belt + Mantle), Origin at hip center (0, 0, 0.56)
    # -----------------------------------------------------------------------
    body_parts = [
        # Lower tunic skirt (slightly shortened to z=0.40 so swinging legs read clearly!)
        add_cone("Cloak_Skirt", 8, 0.34, 0.225, 0.44, loc=(0, 0.01, 0.66), rot=(0, 0, math.pi / 8), scale=(1.02, 0.90, 1.0), mat=mat_crimson),
        # Golden-bronze bottom hem trim
        add_cone("Cloak_Hem_Gold", 8, 0.358, 0.338, 0.068, loc=(0, 0.01, 0.425), rot=(0, 0, math.pi / 8), scale=(1.02, 0.90, 1.0), mat=mat_gold),
        # Upper chest tunic
        add_cone("Torso_Upper", 8, 0.215, 0.255, 0.38, loc=(0, 0, 1.06), rot=(0, 0, math.pi / 8), scale=(1.06, 0.84, 1.0), mat=mat_crimson),
        # Shoulder mantle
        add_cone("Shoulder_Mantle", 8, 0.31, 0.195, 0.19, loc=(0, 0.015, 1.185), rot=(0, 0, math.pi / 8), scale=(1.06, 0.88, 1.0), mat=mat_crimson),
        # Back flowing cape panel (+Y)
        add_cone("Back_Cape", 4, 0.30, 0.18, 0.80, loc=(0, 0.21, 0.80), rot=(math.radians(11), 0, math.pi / 4), scale=(1.10, 0.22, 1.0), mat=mat_crimson),
        # Brown waist belt & golden buckle/clasp
        add_cone("Waist_Belt", 8, 0.238, 0.232, 0.095, loc=(0, 0.005, 0.885), rot=(0, 0, math.pi / 8), scale=(1.04, 0.88, 1.0), mat=mat_belt),
        add_box("Belt_Buckle", loc=(0, -0.205, 0.885), scale=(0.095, 0.045, 0.11), mat=mat_gold),
        add_ico("Chest_Clasp", 1, 0.042, loc=(0, -0.225, 1.185), scale=(1.1, 0.55, 1.1), mat=mat_gold),
    ]
    body_obj = merge_with_pivot(body_parts, "Body", (0.0, 0.0, HIP_Z))

    # -----------------------------------------------------------------------
    # 3. "Head" (Deep Hood + Dark Face + Glowing Eyes + Scarf), Origin at neck (0, 0, 1.24)
    # -----------------------------------------------------------------------
    head_parts = [
        create_sculpted_hood("Warden_Hood", mat_crimson),
        add_cone("Neck_Scarf", 8, 0.215, 0.185, 0.13, loc=(0, 0, 1.285), rot=(0, 0, math.pi / 8), scale=(1.02, 0.96, 1.0), mat=mat_crimson),
        add_ico("Inner_Face_Dark", 1, 0.145, loc=(0, -0.025, 1.445), scale=(0.94, 0.92, 1.06), mat=mat_face_dark),
        add_ico("Eye_R", 1, 0.026, loc=(-0.052, -0.148, 1.452), rot=(0, math.radians(-10), 0), scale=(1.15, 0.42, 0.68), mat=mat_eye_glow),
        add_ico("Eye_L", 1, 0.026, loc=(0.052, -0.148, 1.452), rot=(0, math.radians(10), 0), scale=(1.15, 0.42, 0.68), mat=mat_eye_glow),
    ]
    head_obj = merge_with_pivot(head_parts, "Head", (0.0, 0.0, NECK_Z))

    # -----------------------------------------------------------------------
    # 4. "Arm_L" (+X) & "Arm_R" (-X) — Hanging downward from Shoulder Joint Pivots!
    # -----------------------------------------------------------------------
    arm_objs = {}
    for label, sign in (("L", 1.0), ("R", -1.0)):
        sx = sign * SHOULDER_X
        # Slight natural outward flare of arm hanging down (-Z)
        arm_parts = [
            # Shoulder cap + crimson upper sleeve
            add_ico(f"Shoulder_{label}", 1, 0.088, loc=(sx, 0.0, SHOULDER_Z - 0.01), mat=mat_crimson),
            add_cone(f"Sleeve_{label}", 7, 0.068, 0.088, 0.22, loc=(sx + sign * 0.018, 0.0, SHOULDER_Z - 0.12), rot=(0, sign * math.radians(6), 0), mat=mat_crimson),
            # Folded leather gauntlet cuff (cổ bẻ nhẹ)
            add_cone(f"Glove_Cuff_{label}", 7, 0.070, 0.090, 0.082, loc=(sx + sign * 0.028, 0.0, SHOULDER_Z - 0.24), rot=(0, sign * math.radians(6), 0), mat=mat_leather),
            # Lower forearm gauntlet
            add_cone(f"Forearm_{label}", 7, 0.054, 0.066, 0.17, loc=(sx + sign * 0.036, -0.008, SHOULDER_Z - 0.34), rot=(math.radians(-6), sign * math.radians(5), 0), mat=mat_leather),
            # Gloved hand/fist at wrist
            add_box(f"Hand_{label}", loc=(sx + sign * 0.040, -0.018, SHOULDER_Z - 0.455), scale=(0.082, 0.095, 0.11), mat=mat_leather),
        ]
        arm_objs[label] = merge_with_pivot(arm_parts, f"Arm_{label}", (sx, 0.0, SHOULDER_Z))

    arm_l_obj = arm_objs["L"]
    arm_r_obj = arm_objs["R"]

    # -----------------------------------------------------------------------
    # 5. "Weapon" (Child of Arm_R), Origin at grip inside right hand palm!
    #    Blade extends forward toward -Y (which becomes +Z forward in Three.js!)
    # -----------------------------------------------------------------------
    hx, hy, hz = HAND_R_POS
    weapon_parts = [
        # Leather grip along Y inside palm
        add_cyl("Weapon_Grip", 6, 0.024, 0.24, loc=(hx, hy, hz), rot=(math.pi / 2.0, 0, 0), mat=mat_sword_grip),
        # Golden pommel at rear (+Y)
        add_ico("Weapon_Pommel", 1, 0.042, loc=(hx, hy + 0.145, hz), scale=(1.0, 0.9, 1.0), mat=mat_sword_gold),
        # Golden crossguard at front (-Y)
        add_box("Weapon_Guard", loc=(hx, hy - 0.14, hz), scale=(0.30, 0.055, 0.068), mat=mat_sword_gold),
    ]
    # Broad tapered silver blade extending forward along -Y (total length ~1.18m)
    blade_mesh = bpy.data.meshes.new("Weapon_Blade_Mesh")
    blade_obj = bpy.data.objects.new("Weapon_Blade", blade_mesh)
    bpy.context.collection.objects.link(blade_obj)
    bm = bmesh.new()
    rings = [
        (hy - 0.165, 0.068, 0.022),
        (hy - 0.560, 0.064, 0.020),
        (hy - 0.870, 0.050, 0.016),
    ]
    rverts = []
    for y_pos, hw, ht in rings:
        rverts.append([
            bm.verts.new((hx + hw, y_pos, hz)),
            bm.verts.new((hx, y_pos, hz + ht)),
            bm.verts.new((hx - hw, y_pos, hz)),
            bm.verts.new((hx, y_pos, hz - ht)),
        ])
    for i in range(len(rverts) - 1):
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((rverts[i][j], rverts[i][jn], rverts[i + 1][jn], rverts[i + 1][j]))
    tip = bm.verts.new((hx, hy - 1.06, hz))
    for j in range(4):
        jn = (j + 1) % 4
        bm.faces.new((rverts[-1][j], rverts[-1][jn], tip))
    bm.faces.new(tuple(reversed(rverts[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(blade_mesh)
    bm.free()
    set_mat(blade_obj, mat_blade)
    flat_shade(blade_obj)
    weapon_parts.append(blade_obj)

    weapon_obj = merge_with_pivot(weapon_parts, "Weapon", HAND_R_POS)

    # -----------------------------------------------------------------------
    # 6. "Leg_L" (+X) & "Leg_R" (-X) — Origin strictly at Hip Joints (z = 0.56)!
    # -----------------------------------------------------------------------
    leg_objs = {}
    for label, sx in (("L", 0.135), ("R", -0.135)):
        leg_parts = [
            add_cone(f"Leg_Upper_{label}", 7, 0.080, 0.095, 0.27, loc=(sx, 0.005, 0.435), mat=mat_leather),
            add_cone(f"Boot_Cuff_{label}", 7, 0.084, 0.105, 0.085, loc=(sx, 0.005, 0.300), mat=mat_leather),
            add_cone(f"Boot_Shaft_{label}", 7, 0.080, 0.075, 0.18, loc=(sx, 0.005, 0.175), mat=mat_leather),
            # Foot & toe pointing forward (-Y), sole resting strictly at z = 0.000
            add_box(f"Boot_Foot_{label}", loc=(sx, -0.042, 0.052), scale=(0.132, 0.245, 0.104), mat=mat_leather),
            add_cone(f"Boot_Toe_{label}", 4, 0.070, 0.035, 0.075, loc=(sx, -0.172, 0.038), rot=(math.pi / 2.0, 0, math.pi / 4.0), scale=(1.15, 0.72, 1.0), mat=mat_leather),
        ]
        leg_objs[label] = merge_with_pivot(leg_parts, f"Leg_{label}", (sx, 0.0, HIP_Z))

    leg_l_obj = leg_objs["L"]
    leg_r_obj = leg_objs["R"]

    # -----------------------------------------------------------------------
    # 7. Assemble Clean Articulated Hierarchy (Apply Scale only, preserve joint Origins!)
    # -----------------------------------------------------------------------
    root_p = (0.0, 0.0, 0.0)
    body_p = (0.0, 0.0, HIP_Z)
    head_p = (0.0, 0.0, NECK_Z)
    arm_l_p = (SHOULDER_X, 0.0, SHOULDER_Z)
    arm_r_p = (-SHOULDER_X, 0.0, SHOULDER_Z)
    leg_l_p = (0.135, 0.0, HIP_Z)
    leg_r_p = (-0.135, 0.0, HIP_Z)

    parent_keep_world(body_obj, root, body_p, root_p)
    parent_keep_world(leg_l_obj, root, leg_l_p, root_p)
    parent_keep_world(leg_r_obj, root, leg_r_p, root_p)
    parent_keep_world(head_obj, body_obj, head_p, body_p)
    parent_keep_world(arm_l_obj, body_obj, arm_l_p, body_p)
    parent_keep_world(arm_r_obj, body_obj, arm_r_p, body_p)
    parent_keep_world(weapon_obj, arm_r_obj, HAND_R_POS, arm_r_p)

    bpy.context.view_layer.update()

    # Apply Scale only across all meshes (preserve exact joint Locations/Origins!)
    all_meshes = [body_obj, head_obj, arm_l_obj, arm_r_obj, weapon_obj, leg_l_obj, leg_r_obj]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Verify height & hierarchy
    min_z = float("inf")
    max_z = float("-inf")
    for o in [body_obj, head_obj, arm_l_obj, arm_r_obj, leg_l_obj, leg_r_obj]:
        for v in o.data.vertices:
            wz = (o.matrix_world @ v.co).z
            min_z = min(min_z, wz)
            max_z = max(max_z, wz)
    print(f"[Articulated Player] Height: {max_z - min_z:.4f}m (z: {min_z:.4f} -> {max_z:.4f})")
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
    )
    print(f"[Articulated Player] Exported cleanly to: {OUT_PATH}")


if __name__ == "__main__":
    build_articulated_player()
