"""
Lumina: Meadow's Edge — Batch Stylized Low-Poly (Flat Shading) Asset Builder for Blender 4.x / 5.x
Generates and exports 11 game-ready glTF Binary (.glb) assets into public/models/:
  1.  enemy_wisp.glb      (Stone Wisp: Wisp_Core + Wisp_Rocks)
  2.  enemy_wolf.glb      (Blight Wolf: 1.5m long, 0.9m tall, facing -Y)
  3.  boss_guardian.glb   (Ancient Forest Guardian: 4.2m tall under Boss_Guardian root)
  4.  weapon_sword.glb    (Lumina Sword: 1.2m along +Z, origin at grip)
  5.  weapon_bow.glb      (Hunter Bow: 1.1m along Z, curved +Y, origin at grip)
  6.  prop_pine_tree.glb  (Pine Tree: 4.5m tall, 3-tier gradient cones)
  7.  prop_rock.glb       (Mossy Rock: 1.8m wide, 1.1m tall, moss cap)
  8.  prop_fence.glb      (Wooden Fence: 2.0m along X, 1.0m tall)
  9.  prop_chest.glb      (Treasure Chest: Prop_Chest -> Chest_Base + Chest_Lid hinged at +Y)
  10. prop_shrine.glb     (Spirit Shrine: Prop_Shrine -> Shrine_Base + Shrine_Crystal)
  11. prop_pillar.glb     (Ruined Pillar: 0.8m dia, 3.5m tall, fractured slanted top)
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Matrix, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Shared Utilities
# ---------------------------------------------------------------------------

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


def add_ico(name, subdiv=1, radius=0.5, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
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


def create_octahedron(name, rx, ry, rz, loc=(0, 0, 0), rot=(0, 0, 0), mat=None):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    v_top = bm.verts.new((0, 0, rz))
    v_bot = bm.verts.new((0, 0, -rz))
    v_px = bm.verts.new((rx, 0, 0))
    v_nx = bm.verts.new((-rx, 0, 0))
    v_py = bm.verts.new((0, ry, 0))
    v_ny = bm.verts.new((0, -ry, 0))

    bm.faces.new((v_top, v_ny, v_px))
    bm.faces.new((v_top, v_px, v_py))
    bm.faces.new((v_top, v_py, v_nx))
    bm.faces.new((v_top, v_nx, v_ny))
    bm.faces.new((v_bot, v_px, v_ny))
    bm.faces.new((v_bot, v_py, v_px))
    bm.faces.new((v_bot, v_nx, v_py))
    bm.faces.new((v_bot, v_ny, v_nx))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        set_mat(obj, mat)
    flat_shade(obj)
    return obj


def join_and_apply(objs, target_name: str, apply_location=True):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=apply_location, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = target_name
    joined.data.name = f"{target_name}_Mesh"
    flat_shade(joined)
    return joined


def apply_all_transforms(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def set_origin_world(obj, world_pos):
    """Move object origin to `world_pos` without shifting vertex world coordinates."""
    offset = Vector(world_pos) - obj.location
    for v in obj.data.vertices:
        v.co -= offset
    obj.data.update()
    obj.location = Vector(world_pos)


def export_glb(filename: str):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    size_kb = os.path.getsize(path) / 1024.0
    print(f"[EXPORTED] {filename} ({size_kb:.1f} KB)")


# ---------------------------------------------------------------------------
# 1. Stone Wisp -> public/models/enemy_wisp.glb
# ---------------------------------------------------------------------------
def build_wisp():
    clear_scene()
    mat_core = make_mat(
        "Mat_Wisp_Core", "#00D2D3", roughness=0.25, emission_hex="#00D2D3", emission_strength=5.0
    )
    mat_rock = make_mat("Mat_Wisp_Rock", "#7F8C8D", roughness=0.9)

    # Core Octahedron radius 0.25m centered at Z = 1.1m
    core = create_octahedron("Wisp_Core", 0.25, 0.25, 0.30, loc=(0, 0, 1.10), mat=mat_core)

    # 3 orbiting faceted stone chunks at radius 0.5m, floating Z = 0.85..1.45
    rng = random.Random(101)
    rock_parts = []
    for i in range(3):
        ang = math.radians(i * 120.0 + 15.0)
        rx = math.cos(ang) * 0.50
        ry = math.sin(ang) * 0.50
        rz = 1.12 + (i - 1) * 0.08
        chunk = add_ico(
            f"Wisp_Shard_{i}",
            subdiv=1,
            radius=0.17,
            loc=(rx, ry, rz),
            rot=(math.radians(22 * (i + 1)), math.radians(-18 + i * 25), ang),
            scale=(0.82, 0.65, 1.38),
            mat=mat_rock,
        )
        # Deform slightly for angular broken-stone look
        for v in chunk.data.vertices:
            v.co.x *= 0.88 + rng.random() * 0.26
            v.co.y *= 0.88 + rng.random() * 0.26
            v.co.z *= 0.88 + rng.random() * 0.26
        chunk.data.update()
        rock_parts.append(chunk)

    rocks = join_and_apply(rock_parts, "Wisp_Rocks", apply_location=True)
    apply_all_transforms([core, rocks])

    # Verify floating Z range ~0.80 -> 1.50
    all_z = [v.co.z for o in (core, rocks) for v in o.data.vertices]
    print(f"  [Wisp] Z range: {min(all_z):.3f}m -> {max(all_z):.3f}m")
    export_glb("enemy_wisp.glb")


# ---------------------------------------------------------------------------
# 2. Blight Wolf -> public/models/enemy_wolf.glb
# ---------------------------------------------------------------------------
def build_wolf():
    clear_scene()
    mat_body = make_mat("Mat_Wolf_Body", "#2C3E50", roughness=0.82)
    mat_mane = make_mat("Mat_Wolf_Mane", "#6C3483", roughness=0.85)
    mat_eye = make_mat(
        "Mat_Wolf_Eye", "#E74C3C", roughness=0.25, emission_hex="#E74C3C", emission_strength=4.0
    )

    parts = []

    # Sleek elongated torso (facing -Y)
    parts.append(add_box("Wolf_Chest", loc=(0, -0.14, 0.52), rot=(math.radians(-6), 0, 0), scale=(0.36, 0.44, 0.34), mat=mat_body))
    parts.append(add_box("Wolf_Waist", loc=(0, 0.24, 0.48), rot=(math.radians(8), 0, 0), scale=(0.28, 0.42, 0.27), mat=mat_body))

    # Neck & angular wolf head with sharp snout pointing -Y
    parts.append(add_cone("Wolf_Neck", 6, 0.16, 0.12, 0.24, loc=(0, -0.36, 0.61), rot=(math.radians(-42), 0, 0), mat=mat_body))
    parts.append(add_box("Wolf_Skull", loc=(0, -0.50, 0.67), rot=(math.radians(6), 0, 0), scale=(0.24, 0.28, 0.22), mat=mat_body))
    parts.append(add_cone("Wolf_Snout", 4, 0.11, 0.035, 0.24, loc=(0, -0.71, 0.63), rot=(math.radians(96), 0, math.pi / 4), scale=(0.95, 0.78, 1.0), mat=mat_body))
    parts.append(add_box("Wolf_Jaw", loc=(0, -0.65, 0.56), rot=(math.radians(-10), 0, 0), scale=(0.11, 0.18, 0.055), mat=mat_body))

    # 2 upright pointed ears
    for sx in (-0.095, 0.095):
        parts.append(add_cone(f"Wolf_Ear_{sx}", 4, 0.055, 0.008, 0.17, loc=(sx, -0.45, 0.83), rot=(math.radians(-10), math.radians(10 if sx > 0 else -10), math.pi / 4), mat=mat_body))

    # 2 glowing red eyes (#E74C3C, Emission = 4.0)
    for sx in (-0.085, 0.085):
        parts.append(add_ico(f"Wolf_Eye_{sx}", 1, 0.032, loc=(sx, -0.61, 0.70), scale=(0.9, 0.5, 0.65), mat=mat_eye))

    # 4 lean agile legs in prowling lunge stance (paws flush at z = 0)
    leg_specs = [
        # front right, front left, hind right, hind left
        (-0.145, -0.26, 0.24, math.radians(12)),
        (0.145, -0.26, 0.24, math.radians(12)),
        (-0.135, 0.34, 0.24, math.radians(-16)),
        (0.135, 0.34, 0.24, math.radians(-16)),
    ]
    for idx, (lx, ly, lz, pitch) in enumerate(leg_specs):
        parts.append(add_cone(f"Wolf_LegUpper_{idx}", 5, 0.075, 0.052, 0.30, loc=(lx, ly, lz + 0.12), rot=(pitch, 0, 0), mat=mat_body))
        parts.append(add_cone(f"Wolf_LegLower_{idx}", 5, 0.048, 0.040, 0.26, loc=(lx, ly - (0.04 if idx < 2 else -0.05), 0.14), rot=(-pitch * 0.5, 0, 0), mat=mat_body))
        parts.append(add_box(f"Wolf_Paw_{idx}", loc=(lx, ly - (0.08 if idx < 2 else -0.02), 0.03), scale=(0.09, 0.13, 0.06), mat=mat_body))

    # Low-poly angular tail (+Y)
    parts.append(add_cone("Wolf_Tail", 5, 0.08, 0.015, 0.44, loc=(0, 0.58, 0.58), rot=(math.radians(-58), 0, 0), mat=mat_mane))

    # Spiky dark purple mane around neck & dorsal spine (#6C3483)
    mane_specs = [
        (0.0, -0.31, 0.73, 0.11, 0.22, math.radians(-35), 0),
        (-0.14, -0.28, 0.66, 0.09, 0.19, math.radians(-28), math.radians(-38)),
        (0.14, -0.28, 0.66, 0.09, 0.19, math.radians(-28), math.radians(38)),
        (0.0, -0.14, 0.71, 0.10, 0.21, math.radians(-45), 0),
        (0.0, 0.05, 0.66, 0.085, 0.19, math.radians(-52), 0),
        (0.0, 0.24, 0.61, 0.075, 0.17, math.radians(-56), 0),
    ]
    for i, (mx, my, mz, mr, mh, rx, ry) in enumerate(mane_specs):
        parts.append(add_cone(f"Wolf_Mane_{i}", 4, mr, 0.01, mh, loc=(mx, my, mz), rot=(rx, ry, math.pi / 4), mat=mat_mane))

    wolf = join_and_apply(parts, "Blight_Wolf", apply_location=True)

    # Normalize exact Length(Y) = 1.500m, Height(Z) = 0.900m, Origin (0,0,0) at bottom center
    xs = [v.co.x for v in wolf.data.vertices]
    ys = [v.co.y for v in wolf.data.vertices]
    zs = [v.co.z for v in wolf.data.vertices]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    sy = 1.50 / (max(ys) - min(ys))
    sz = 0.90 / (max(zs) - min(zs))
    sx = (sy + sz) * 0.5
    min_z = min(zs)

    for v in wolf.data.vertices:
        v.co.x = (v.co.x - cx) * sx
        v.co.y = (v.co.y - cy) * sy
        v.co.z = (v.co.z - min_z) * sz
    wolf.data.update()
    apply_all_transforms([wolf])

    fy = [v.co.y for v in wolf.data.vertices]
    fz = [v.co.z for v in wolf.data.vertices]
    print(f"  [Wolf] Length(Y): {max(fy) - min(fy):.3f}m, Height(Z): {max(fz) - min(fz):.3f}m")
    export_glb("enemy_wolf.glb")


# ---------------------------------------------------------------------------
# 3. Boss "Ancient Forest Guardian" -> public/models/boss_guardian.glb
# ---------------------------------------------------------------------------
def build_boss():
    clear_scene()
    mat_stone = make_mat("Mat_Boss_Stone", "#5D6D7E", roughness=0.90)
    mat_moss = make_mat("Mat_Boss_Moss", "#4A5D23", roughness=0.88)
    mat_wood = make_mat("Mat_Boss_Wood", "#5D4037", roughness=0.88)
    mat_core = make_mat(
        "Mat_Boss_Core", "#FF6B6B", roughness=0.22, emission_hex="#FF6B6B", emission_strength=5.0
    )

    root = bpy.data.objects.new("Boss_Guardian", None)
    root.empty_display_type = "ARROWS"
    root.empty_display_size = 0.6
    root.location = (0, 0, 0)
    bpy.context.collection.objects.link(root)

    # 1. Boss_Body (stone torso widening to shoulders + mossy shoulder patches + wooden antlers)
    body_parts = []
    # Ancient gnarled wooden root base / heavy legs sitting at z = 0
    body_parts.append(add_cone("Boss_Base", 7, 1.15, 0.85, 1.15, loc=(0, 0, 0.575), mat=mat_wood))
    # Massive faceted stone torso widening sharply toward shoulders
    body_parts.append(add_cone("Boss_Torso", 7, 0.88, 1.48, 1.95, loc=(0, 0, 2.05), scale=(1.12, 0.82, 1.0), mat=mat_stone))
    # Heavy stone shoulder pauldrons
    for sx in (-1.38, 1.38):
        body_parts.append(add_ico(f"Boss_Pauldron_{sx}", 1, 0.64, loc=(sx, 0.0, 2.86), scale=(1.05, 0.9, 0.82), mat=mat_stone))
        body_parts.append(add_ico(f"Boss_MossShoulder_{sx}", 1, 0.46, loc=(sx * 0.98, 0.05, 3.22), scale=(1.15, 0.92, 0.44), mat=mat_moss))
    # Extra moss patches clinging to chest & back
    body_parts.append(add_ico("Boss_MossBack", 1, 0.65, loc=(0, 0.72, 2.55), scale=(1.3, 0.45, 0.9), mat=mat_moss))
    body_parts.append(add_ico("Boss_MossHip", 1, 0.52, loc=(-0.55, -0.58, 1.25), scale=(0.95, 0.55, 0.55), mat=mat_moss))

    # Ancient carved stone-wood head facing -Y
    body_parts.append(add_box("Boss_Head", loc=(0, -0.18, 3.38), scale=(0.96, 0.86, 0.78), mat=mat_wood))
    body_parts.append(add_box("Boss_Brow", loc=(0, -0.62, 3.55), scale=(1.02, 0.24, 0.22), mat=mat_stone))
    # Glowing Boss Eyes on -Y
    for sx in (-0.24, 0.24):
        body_parts.append(add_box(f"Boss_Eye_{sx}", loc=(sx, -0.63, 3.38), scale=(0.20, 0.08, 0.11), mat=mat_core))

    # 2 branching ancient wooden antlers peaking at ~4.20m
    for sign in (-1.0, 1.0):
        body_parts.append(add_cone(f"Boss_AntlerMain_{sign}", 5, 0.16, 0.04, 0.85, loc=(sign * 0.52, -0.05, 3.92), rot=(math.radians(-12), sign * math.radians(-26), 0), mat=mat_wood))
        body_parts.append(add_cone(f"Boss_AntlerBranch_{sign}", 5, 0.09, 0.02, 0.52, loc=(sign * 0.82, -0.14, 4.02), rot=(math.radians(10), sign * math.radians(-52), 0), mat=mat_wood))

    boss_body = join_and_apply(body_parts, "Boss_Body", apply_location=True)

    # Normalize Boss_Body height strictly to 4.200m (z: 0.0 -> 4.200)
    zs = [v.co.z for v in boss_body.data.vertices]
    min_z, max_z = min(zs), max(zs)
    sf = 4.20 / (max_z - min_z)
    for v in boss_body.data.vertices:
        v.co.x *= sf
        v.co.y *= sf
        v.co.z = (v.co.z - min_z) * sf
    boss_body.data.update()

    # 2. Boss_Core: Protruding large Octahedron crystal on center chest (-Y face)
    boss_core = create_octahedron(
        "Boss_Core", 0.42 * sf, 0.34 * sf, 0.58 * sf, loc=(0, -1.06 * sf, (2.28 - min_z) * sf), mat=mat_core
    )
    apply_all_transforms([boss_core])

    # 3. Boss_Arm_L (+X) and Boss_Arm_R (-X): Detached floating giant stone arms (~0.4m gap from torso)
    #    Origin placed at each arm's shoulder joint for clean swing animation in Three.js!
    arms = []
    for label, sign in (("R", -1.0), ("L", 1.0)):
        shoulder_x = sign * 2.18 * sf
        shoulder_z = (2.82 - min_z) * sf
        a_parts = [
            # Upper floating shoulder/bicep stone
            add_ico(f"ArmUpper_{label}", 1, 0.52 * sf, loc=(shoulder_x, 0.0, shoulder_z - 0.15 * sf), scale=(0.95, 0.92, 1.15), mat=mat_stone),
            add_ico(f"ArmMoss_{label}", 1, 0.38 * sf, loc=(shoulder_x, 0.08 * sf, shoulder_z + 0.24 * sf), scale=(1.05, 0.85, 0.45), mat=mat_moss),
            # Massive stone forearm & blocky fist hanging down
            add_cone(f"ArmFore_{label}", 6, 0.56 * sf, 0.38 * sf, 1.05 * sf, loc=(shoulder_x + sign * 0.08 * sf, -0.10 * sf, shoulder_z - 0.98 * sf), mat=mat_stone),
            add_box(f"ArmFist_{label}", loc=(shoulder_x + sign * 0.10 * sf, -0.18 * sf, shoulder_z - 1.66 * sf), scale=(0.76 * sf, 0.78 * sf, 0.68 * sf), mat=mat_stone),
            add_ico(f"ArmFistMoss_{label}", 1, 0.32 * sf, loc=(shoulder_x + sign * 0.32 * sf, -0.12 * sf, shoulder_z - 1.38 * sf), scale=(0.7, 0.85, 0.6), mat=mat_moss),
        ]
        arm_obj = join_and_apply(a_parts, f"Boss_Arm_{label}", apply_location=True)
        # Move Origin cleanly to shoulder joint so rotating arm raises/slams naturally!
        set_origin_world(arm_obj, (shoulder_x, 0.0, shoulder_z))
        arms.append(arm_obj)

    apply_all_transforms([boss_body])
    for child in [boss_body, boss_core, *arms]:
        child.parent = root
        child.matrix_parent_inverse = Matrix.Identity(4)

    fz = [v.co.z for v in boss_body.data.vertices]
    print(f"  [Boss] Height(Z): {max(fz) - min(fz):.3f}m, Arms origins: {[tuple(round(c, 3) for c in a.location) for a in arms]}")
    export_glb("boss_guardian.glb")


# ---------------------------------------------------------------------------
# 4. Weapons: weapon_sword.glb & weapon_bow.glb
# ---------------------------------------------------------------------------
def build_sword():
    clear_scene()
    mat_blade = make_mat("Mat_Sword_Silver", "#ECF0F1", roughness=0.2, metallic=0.8)
    mat_guard = make_mat("Mat_Sword_Gold", "#F1C40F", roughness=0.35, metallic=0.75)
    mat_grip = make_mat("Mat_Sword_Grip", "#5D4037", roughness=0.88)

    parts = []
    # Origin at center of grip (0, 0, 0), total length 1.2m along +Z (pommel -0.16 -> tip +1.04)
    parts.append(add_cyl("Sword_Grip", 6, 0.026, 0.24, loc=(0, 0, 0.0), mat=mat_grip))
    parts.append(add_ico("Sword_Pommel", 1, 0.044, loc=(0, 0, -0.145), scale=(1.1, 0.85, 0.9), mat=mat_guard))
    parts.append(add_box("Sword_Guard", loc=(0, 0, 0.14), scale=(0.30, 0.065, 0.055), mat=mat_guard))

    # Broad faceted diamond-cross-section blade extending +Z
    mesh = bpy.data.meshes.new("Sword_Blade_Mesh")
    blade = bpy.data.objects.new("Sword_Blade", mesh)
    bpy.context.collection.objects.link(blade)
    bm = bmesh.new()
    # Base at z = 0.165, shoulder taper to z = 0.86, sharp tip at z = 1.04 (total span: -0.16 -> +1.04 = 1.20m)
    rings = [
        (0.165, 0.072, 0.024),
        (0.550, 0.068, 0.022),
        (0.855, 0.055, 0.018),
    ]
    rverts = []
    for z, hw, ht in rings:
        rverts.append([
            bm.verts.new((hw, 0, z)),
            bm.verts.new((0, ht, z)),
            bm.verts.new((-hw, 0, z)),
            bm.verts.new((0, -ht, z)),
        ])
    for i in range(len(rverts) - 1):
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((rverts[i][j], rverts[i][jn], rverts[i + 1][jn], rverts[i + 1][j]))
    tip = bm.verts.new((0, 0, 1.04))
    for j in range(4):
        jn = (j + 1) % 4
        bm.faces.new((rverts[-1][j], rverts[-1][jn], tip))
    bm.faces.new(tuple(reversed(rverts[0])))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_mat(blade, mat_blade)
    flat_shade(blade)
    parts.append(blade)

    sword = join_and_apply(parts, "Lumina_Sword", apply_location=True)
    # Normalize exact total length = 1.200m while keeping Origin right at grip (0, 0, 0)
    zs = [v.co.z for v in sword.data.vertices]
    scale_len = 1.20 / (max(zs) - min(zs))
    for v in sword.data.vertices:
        v.co *= scale_len
    sword.data.update()
    apply_all_transforms([sword])

    fz = [v.co.z for v in sword.data.vertices]
    print(f"  [Sword] Length(Z): {max(fz) - min(fz):.3f}m (z: {min(fz):.3f} -> {max(fz):.3f})")
    export_glb("weapon_sword.glb")


def build_bow():
    clear_scene()
    mat_wood = make_mat("Mat_Bow_Wood", "#8D6E63", roughness=0.85)
    mat_string = make_mat("Mat_Bow_String", "#F5F5F5", roughness=0.75)

    # Low-poly curved wooden bow height 1.1m along Z (-0.55 -> +0.55), curving toward +Y
    mesh = bpy.data.meshes.new("Bow_Limbs_Mesh")
    limbs = bpy.data.objects.new("Bow_Limbs", mesh)
    bpy.context.collection.objects.link(limbs)
    bm = bmesh.new()

    segs = 10
    ring_verts = []
    for i in range(segs + 1):
        t = -1.0 + 2.0 * (i / segs)  # -1 -> +1
        z = t * 0.55
        y = (t * t) * 0.28  # Smooth parabolic bow curve toward +Y (0 at grip, +0.28 at tips)
        rx = 0.022 * (1.0 - 0.45 * abs(t))
        ry = 0.028 * (1.0 - 0.45 * abs(t))
        # Tilt cross-section perpendicular to tangent
        dy_dz = (2.0 * 0.28 * t) / 0.55
        ang = math.atan(dy_dz)
        ca, sa = math.cos(ang), math.sin(ang)
        ring = []
        for s in range(5):
            a = (s / 5.0) * math.pi * 2.0
            lx = math.cos(a) * rx
            ly_local = math.sin(a) * ry
            ring.append(bm.verts.new((lx, y + ly_local * ca, z - ly_local * sa)))
        ring_verts.append(ring)

    for i in range(segs):
        for s in range(5):
            sn = (s + 1) % 5
            bm.faces.new((ring_verts[i][s], ring_verts[i][sn], ring_verts[i + 1][sn], ring_verts[i + 1][s]))
    bm.faces.new(tuple(reversed(ring_verts[0])))
    bm.faces.new(tuple(ring_verts[-1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_mat(limbs, mat_wood)
    flat_shade(limbs)

    # Thin off-white bowstring stretched between tips (y = +0.28, z = -0.545 .. +0.545)
    bowstring = add_cyl("Bow_String", 4, 0.0055, 1.09, loc=(0, 0.275, 0.0), mat=mat_string)

    bow = join_and_apply([limbs, bowstring], "Hunter_Bow", apply_location=True)
    fz = [v.co.z for v in bow.data.vertices]
    print(f"  [Bow] Height(Z): {max(fz) - min(fz):.3f}m (z: {min(fz):.3f} -> {max(fz):.3f})")
    export_glb("weapon_bow.glb")


# ---------------------------------------------------------------------------
# 5. Environment Props: prop_pine_tree.glb & prop_rock.glb
# ---------------------------------------------------------------------------
def build_pine_tree():
    clear_scene()
    mat_trunk = make_mat("Mat_Pine_Trunk", "#5D4037", roughness=0.92)
    mat_leaf_bot = make_mat("Mat_Pine_LeafDark", "#2E7D32", roughness=0.85)
    mat_leaf_mid = make_mat("Mat_Pine_LeafMid", "#3D9641", roughness=0.85)
    mat_leaf_top = make_mat("Mat_Pine_LeafLight", "#4CAF50", roughness=0.85)

    parts = [
        # 6-sided tapered trunk, height 1.5m (z: 0 -> 1.5)
        add_cone("Pine_Trunk", 6, 0.28, 0.16, 1.50, loc=(0, 0, 0.75), mat=mat_trunk),
        # 3 stacked 7-sided foliage cones (z: 1.2 -> 4.5), slightly rotated for organic silhouette
        add_cone("Pine_Tier1", 7, 1.38, 0.35, 1.60, loc=(0, 0, 2.00), rot=(0, 0, 0.0), mat=mat_leaf_bot),
        add_cone("Pine_Tier2", 7, 1.08, 0.24, 1.45, loc=(0, 0, 2.95), rot=(0, 0, 0.42), mat=mat_leaf_mid),
        add_cone("Pine_Tier3", 7, 0.72, 0.02, 1.30, loc=(0, 0, 3.85), rot=(0, 0, 0.88), mat=mat_leaf_top),
    ]
    tree = join_and_apply(parts, "Pine_Tree", apply_location=True)
    fz = [v.co.z for v in tree.data.vertices]
    print(f"  [Pine Tree] Height(Z): {max(fz) - min(fz):.3f}m (z: {min(fz):.3f} -> {max(fz):.3f})")
    export_glb("prop_pine_tree.glb")


def build_mossy_rock():
    clear_scene()
    mat_rock = make_mat("Mat_Prop_Rock", "#7F8C8D", roughness=0.90)
    mat_moss = make_mat("Mat_Prop_Moss", "#558B2F", roughness=0.88)

    rng = random.Random(2026)
    rock = add_ico("Rock_Base", subdiv=1, radius=0.90, loc=(0, 0, 0.55), scale=(1.05, 0.92, 0.72), mat=mat_rock)
    apply_all_transforms([rock])

    # Deform vertices organically and flatten bottom onto z = 0
    for v in rock.data.vertices:
        v.co.x *= 0.84 + rng.random() * 0.32
        v.co.y *= 0.84 + rng.random() * 0.32
        v.co.z *= 0.88 + rng.random() * 0.24
        if v.co.z < 0.18:
            v.co.z = 0.0
    rock.data.update()

    # Create thin moss cap hugging the top faces of the deformed rock
    moss_mesh = bpy.data.meshes.new("Rock_Moss_Mesh")
    moss = bpy.data.objects.new("Rock_Moss", moss_mesh)
    bpy.context.collection.objects.link(moss)

    bm_src = bmesh.new()
    bm_src.from_mesh(rock.data)
    bm_src.faces.ensure_lookup_table()

    # Keep only upward-facing top faces, extrude slightly into thin mossy blanket
    to_delete = [f for f in bm_src.faces if f.normal.z < 0.42]
    bmesh.ops.delete(bm_src, geom=to_delete, context="FACES")
    for v in bm_src.verts:
        v.co.z += 0.02
    ret = bmesh.ops.extrude_face_region(bm_src, geom=list(bm_src.faces))
    extruded_verts = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    for v in extruded_verts:
        v.co.z += 0.055
    bmesh.ops.recalc_face_normals(bm_src, faces=bm_src.faces)
    bm_src.to_mesh(moss_mesh)
    bm_src.free()
    set_mat(moss, mat_moss)
    flat_shade(moss)

    combined = join_and_apply([rock, moss], "Mossy_Rock", apply_location=True)

    # Normalize to ~1.8m wide, 1.1m tall, bottom strictly at z = 0
    xs = [v.co.x for v in combined.data.vertices]
    ys = [v.co.y for v in combined.data.vertices]
    zs = [v.co.z for v in combined.data.vertices]
    cx, cy, min_z = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)
    sx = 1.80 / (max(xs) - min(xs))
    sz = 1.10 / (max(zs) - min(zs))
    for v in combined.data.vertices:
        v.co.x = (v.co.x - cx) * sx
        v.co.y = (v.co.y - cy) * sx
        v.co.z = (v.co.z - min_z) * sz
    combined.data.update()
    apply_all_transforms([combined])

    fx = [v.co.x for v in combined.data.vertices]
    fz = [v.co.z for v in combined.data.vertices]
    print(f"  [Mossy Rock] Width(X): {max(fx) - min(fx):.3f}m, Height(Z): {max(fz) - min(fz):.3f}m")
    export_glb("prop_rock.glb")


# ---------------------------------------------------------------------------
# 6. Fence & Treasure Chest: prop_fence.glb & prop_chest.glb
# ---------------------------------------------------------------------------
def build_fence():
    clear_scene()
    mat_wood = make_mat("Mat_Fence_Wood", "#8D6E63", roughness=0.90)

    parts = []
    # 2 vertical wooden posts along X with slightly pointed tips & natural 2.5 deg lean
    for sx, tilt in ((-0.86, 2.5), (0.86, -2.2)):
        parts.append(add_box(f"Fence_Post_{sx}", loc=(sx, 0, 0.44), rot=(0, math.radians(tilt), 0), scale=(0.14, 0.14, 0.88), mat=mat_wood))
        parts.append(add_cone(f"Fence_Tip_{sx}", 4, 0.10, 0.01, 0.12, loc=(sx + math.sin(math.radians(tilt)) * 0.44, 0, 0.94), rot=(0, math.radians(tilt), math.pi / 4), mat=mat_wood))

    # 2 horizontal rails spanning 2.0m along X
    parts.append(add_box("Fence_Rail_Top", loc=(0, 0.0, 0.72), scale=(2.00, 0.075, 0.13), mat=mat_wood))
    parts.append(add_box("Fence_Rail_Bot", loc=(0, 0.0, 0.34), scale=(2.00, 0.075, 0.13), mat=mat_wood))

    fence = join_and_apply(parts, "Wooden_Fence", apply_location=True)
    # Clamp bottom cleanly at z = 0
    zs = [v.co.z for v in fence.data.vertices]
    min_z = min(zs)
    sz = 1.00 / (max(zs) - min_z)
    for v in fence.data.vertices:
        v.co.z = (v.co.z - min_z) * sz
    fence.data.update()
    apply_all_transforms([fence])

    fx = [v.co.x for v in fence.data.vertices]
    fz = [v.co.z for v in fence.data.vertices]
    print(f"  [Fence] Length(X): {max(fx) - min(fx):.3f}m, Height(Z): {max(fz) - min(fz):.3f}m")
    export_glb("prop_fence.glb")


def build_chest():
    clear_scene()
    mat_wood = make_mat("Mat_Chest_Wood", "#4E342E", roughness=0.85)
    mat_gold = make_mat("Mat_Chest_Gold", "#D4AF37", roughness=0.35, metallic=0.70)
    mat_lock = make_mat("Mat_Chest_Keyhole", "#1A1A24", roughness=0.80)

    root = bpy.data.objects.new("Prop_Chest", None)
    root.empty_display_type = "ARROWS"
    root.empty_display_size = 0.25
    root.location = (0, 0, 0)
    bpy.context.collection.objects.link(root)

    # Chest_Base: 1.0m wide (X), 0.7m deep (Y), bottom height 0.44m (z: 0.0 -> 0.44)
    base_parts = [
        add_box("Chest_Box", loc=(0, 0, 0.22), scale=(0.96, 0.66, 0.44), mat=mat_wood),
        # Golden trim straps (bottom, top rim, side corner bands)
        add_box("Chest_TrimBot", loc=(0, 0, 0.035), scale=(1.00, 0.70, 0.07), mat=mat_gold),
        add_box("Chest_TrimTop", loc=(0, 0, 0.415), scale=(1.00, 0.70, 0.055), mat=mat_gold),
        add_box("Chest_BandL", loc=(-0.38, 0, 0.22), scale=(0.075, 0.695, 0.44), mat=mat_gold),
        add_box("Chest_BandR", loc=(0.38, 0, 0.22), scale=(0.075, 0.695, 0.44), mat=mat_gold),
        # Front lock plate facing -Y
        add_box("Chest_LockPlate", loc=(0, -0.352, 0.36), scale=(0.14, 0.035, 0.16), mat=mat_gold),
        add_box("Chest_Keyhole", loc=(0, -0.372, 0.35), scale=(0.03, 0.015, 0.06), mat=mat_lock),
    ]
    chest_base = join_and_apply(base_parts, "Chest_Base", apply_location=True)

    # Chest_Lid: Low-poly vaulted arch lid (z: 0.44 -> 0.70, total chest height = 0.70m)
    # Build vaulted arch prism along X
    lid_mesh = bpy.data.meshes.new("Chest_LidWood_Mesh")
    lid_wood = bpy.data.objects.new("Chest_LidWood", lid_mesh)
    bpy.context.collection.objects.link(lid_wood)
    bm = bmesh.new()
    arch_pts = [
        (-0.33, 0.44),
        (-0.33, 0.54),
        (-0.20, 0.67),
        (0.20, 0.67),
        (0.33, 0.54),
        (0.33, 0.44),
    ]
    left_v = [bm.verts.new((-0.48, y, z)) for y, z in arch_pts]
    right_v = [bm.verts.new((0.48, y, z)) for y, z in arch_pts]
    n = len(arch_pts)
    for i in range(n):
        inext = (i + 1) % n
        bm.faces.new((left_v[i], left_v[inext], right_v[inext], right_v[i]))
    bm.faces.new(tuple(reversed(left_v)))
    bm.faces.new(tuple(right_v))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(lid_mesh)
    bm.free()
    set_mat(lid_wood, mat_wood)
    flat_shade(lid_wood)

    lid_parts = [lid_wood]
    # Matching golden straps wrapping over the vaulted lid
    for sx in (-0.38, 0.38):
        s_mesh = bpy.data.meshes.new(f"LidStrap_{sx}_Mesh")
        strap = bpy.data.objects.new(f"LidStrap_{sx}", s_mesh)
        bpy.context.collection.objects.link(strap)
        bm2 = bmesh.new()
        s_pts = [
            (-0.35, 0.44),
            (-0.35, 0.55),
            (-0.21, 0.70),
            (0.21, 0.70),
            (0.35, 0.55),
            (0.35, 0.44),
        ]
        lv = [bm2.verts.new((sx - 0.04, y, z)) for y, z in s_pts]
        rv = [bm2.verts.new((sx + 0.04, y, z)) for y, z in s_pts]
        for i in range(len(s_pts)):
            inext = (i + 1) % len(s_pts)
            bm2.faces.new((lv[i], lv[inext], rv[inext], rv[i]))
        bm2.faces.new(tuple(reversed(lv)))
        bm2.faces.new(tuple(rv))
        bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
        bm2.to_mesh(s_mesh)
        bm2.free()
        set_mat(strap, mat_gold)
        flat_shade(strap)
        lid_parts.append(strap)

    # Small golden latch tab on front (-Y) of lid
    lid_parts.append(add_box("Lid_Latch", loc=(0, -0.355, 0.46), scale=(0.11, 0.04, 0.07), mat=mat_gold))

    chest_lid = join_and_apply(lid_parts, "Chest_Lid", apply_location=True)
    # Place Chest_Lid Origin strictly at the rear hinge edge (+Y) for clean lid rotation in Three.js!
    set_origin_world(chest_lid, (0.0, 0.34, 0.44))

    for child in (chest_base, chest_lid):
        child.parent = root
        child.matrix_parent_inverse = Matrix.Identity(4)

    print(f"  [Chest] Lid hinge origin: {tuple(round(c, 3) for c in chest_lid.location)}")
    export_glb("prop_chest.glb")


# ---------------------------------------------------------------------------
# 7. Spirit Shrine & Ruined Pillar: prop_shrine.glb & prop_pillar.glb
# ---------------------------------------------------------------------------
def build_shrine():
    clear_scene()
    mat_stone = make_mat("Mat_Shrine_Stone", "#7F8C8D", roughness=0.90)
    mat_moss = make_mat("Mat_Shrine_Moss", "#4A5D23", roughness=0.88)
    mat_crystal = make_mat(
        "Mat_Shrine_Crystal", "#F1C40F", roughness=0.20, emission_hex="#F1C40F", emission_strength=4.0
    )

    root = bpy.data.objects.new("Prop_Shrine", None)
    root.empty_display_type = "ARROWS"
    root.empty_display_size = 0.4
    root.location = (0, 0, 0)
    bpy.context.collection.objects.link(root)

    # Shrine_Base: 2 stacked octagonal tiers (width 3.2m -> radius 1.6m) + carved pedestal (1.2m tall) + moss
    base_parts = [
        add_cyl("Shrine_Tier1", 8, 1.60, 0.24, loc=(0, 0, 0.12), rot=(0, 0, math.pi / 8), mat=mat_stone),
        add_cyl("Shrine_Tier2", 8, 1.18, 0.22, loc=(0, 0, 0.35), rot=(0, 0, math.pi / 8), mat=mat_stone),
        # Central pedestal with recessed carved groove bands (z: 0.46 -> 1.42)
        add_cyl("Shrine_PedFoot", 8, 0.52, 0.22, loc=(0, 0, 0.57), rot=(0, 0, math.pi / 8), mat=mat_stone),
        add_cyl("Shrine_PedGroove1", 8, 0.39, 0.12, loc=(0, 0, 0.74), rot=(0, 0, math.pi / 8), mat=mat_stone),
        add_cyl("Shrine_PedMid", 8, 0.45, 0.36, loc=(0, 0, 0.98), rot=(0, 0, math.pi / 8), mat=mat_stone),
        add_cyl("Shrine_PedGroove2", 8, 0.37, 0.10, loc=(0, 0, 1.21), rot=(0, 0, math.pi / 8), mat=mat_stone),
        add_cyl("Shrine_PedCap", 8, 0.54, 0.14, loc=(0, 0, 1.33), rot=(0, 0, math.pi / 8), mat=mat_stone),
        # Moss patches around tiers & pedestal
        add_ico("Shrine_Moss1", 1, 0.34, loc=(-0.95, 0.45, 0.24), scale=(1.1, 0.9, 0.35), mat=mat_moss),
        add_ico("Shrine_Moss2", 1, 0.28, loc=(0.75, -0.58, 0.45), scale=(1.2, 0.85, 0.35), mat=mat_moss),
        add_ico("Shrine_Moss3", 1, 0.24, loc=(0.32, 0.28, 1.38), scale=(0.95, 0.85, 0.32), mat=mat_moss),
    ]
    shrine_base = join_and_apply(base_parts, "Shrine_Base", apply_location=True)

    # Shrine_Crystal: Elongated diamond crystal (0.8m tall: z 1.50 -> 2.30, centered at Z = 1.90m)
    shrine_crystal = create_octahedron(
        "Shrine_Crystal", 0.24, 0.24, 0.40, loc=(0, 0, 1.90), mat=mat_crystal
    )
    # Keep crystal origin at its own center (0, 0, 1.90) so it spins & bobs cleanly in Three.js!
    bpy.ops.object.select_all(action="DESELECT")
    shrine_crystal.select_set(True)
    bpy.context.view_layer.objects.active = shrine_crystal
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    for child in (shrine_base, shrine_crystal):
        child.parent = root
        child.matrix_parent_inverse = Matrix.Identity(4)

    print(f"  [Shrine] Base width ~3.2m, Crystal center: {tuple(round(c, 3) for c in shrine_crystal.location)}")
    export_glb("prop_shrine.glb")


def build_ruined_pillar():
    clear_scene()
    mat_stone = make_mat("Mat_Pillar_Stone", "#7F8C8D", roughness=0.90)
    mat_moss = make_mat("Mat_Pillar_Moss", "#4A5D23", roughness=0.88)

    # Square stone base plinth (width 0.80m, z: 0 -> 0.38)
    plinth = add_box("Pillar_Plinth", loc=(0, 0, 0.19), scale=(0.80, 0.80, 0.38), mat=mat_stone)

    # 8-sided column with jagged slanted broken fracture at top (diameter 0.66m, max Z = 3.50m)
    col = add_cyl("Pillar_Shaft", 8, 0.33, 3.12, loc=(0, 0, 1.94), rot=(0, 0, math.pi / 8), mat=mat_stone)
    apply_all_transforms([col])

    # Jagged diagonal break across top vertices of column
    rng = random.Random(889)
    for v in col.data.vertices:
        if v.co.z > 2.5:
            # Slanted fracture plane: higher on +X/+Y, sheared lower on -X/-Y + jagged teeth
            slant = v.co.x * 0.95 + v.co.y * 0.45
            jag = (rng.random() - 0.5) * 0.22
            v.co.z = 3.18 + slant + jag
    col.data.update()

    # Moss clusters hugging the pillar base
    moss_parts = [
        add_ico("Pillar_Moss1", 1, 0.24, loc=(-0.28, -0.26, 0.38), scale=(1.1, 0.9, 0.55), mat=mat_moss),
        add_ico("Pillar_Moss2", 1, 0.20, loc=(0.30, 0.18, 0.16), scale=(1.0, 1.2, 0.65), mat=mat_moss),
        add_ico("Pillar_Moss3", 1, 0.18, loc=(0.14, -0.32, 0.42), scale=(0.85, 0.75, 0.55), mat=mat_moss),
    ]

    pillar = join_and_apply([plinth, col, *moss_parts], "Ruined_Pillar", apply_location=True)

    # Normalize exact height to 3.500m with bottom strictly at z = 0
    zs = [v.co.z for v in pillar.data.vertices]
    min_z = min(zs)
    sz = 3.50 / (max(zs) - min_z)
    for v in pillar.data.vertices:
        v.co.z = (v.co.z - min_z) * sz
    pillar.data.update()
    apply_all_transforms([pillar])

    fx = [v.co.x for v in pillar.data.vertices]
    fz = [v.co.z for v in pillar.data.vertices]
    print(f"  [Pillar] Diameter(X): {max(fx) - min(fx):.3f}m, Height(Z): {max(fz) - min(fz):.3f}m")
    export_glb("prop_pillar.glb")


# ---------------------------------------------------------------------------
# Main Runner
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    print("=== Building 11 Stylized Low-Poly GLB Assets for Lumina: Meadow's Edge ===")
    build_wisp()
    build_wolf()
    build_boss()
    build_sword()
    build_bow()
    build_pine_tree()
    build_mossy_rock()
    build_fence()
    build_chest()
    build_shrine()
    build_ruined_pillar()
    print("=== All 11 assets exported successfully! ===")
