"""
Lumina: Meadow's Edge — Major Content Update Asset & VFX Builder (Blender 4.x / 5.x)
Exports 15 Stylized Low-Poly (Flat-Shaded) glTF Binary (.glb) assets:

1A. Interactive World Props (public/models/):
  1. forge_altar.glb
  2. airdrop_chest.glb
  3. explosive_pod.glb
  4. wind_shrine.glb
  5. bear_trap.glb (with separate hinged Jaw_L & Jaw_R)

1B. 3D VFX Meshes (public/models/vfx/):
  6.  vfx_smoke_cloud.glb
  7.  vfx_trap_root.glb
  8.  vfx_forge_upgrade.glb
  9.  vfx_dash_slash.glb
  10. vfx_solar_whirlwind.glb
  11. vfx_radiant_wave.glb
  12. vfx_starlight_arrow.glb
  13. vfx_airdrop_beam.glb
  14. vfx_blight_explosion.glb
  15. vfx_wind_buff.glb
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(PROJECT_ROOT, "public", "models")
VFX_DIR = os.path.join(MODELS_DIR, "vfx")
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(VFX_DIR, exist_ok=True)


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
    roughness: float = 0.85,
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
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 0.99:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"

    if emission_hex and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex, 1.0)
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = hex_rgba(emission_hex, 1.0)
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


def create_mesh_obj(name: str, bm: bmesh.types.BMesh, mats):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if isinstance(mats, list):
        for m in mats:
            obj.data.materials.append(m)
    else:
        obj.data.materials.append(mats)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    flat_shade(obj)
    return obj


def apply_all_transforms(objs, apply_location=True):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=apply_location, rotation=True, scale=True)


def export_glb(objs, out_path: str, apply_location=True):
    apply_all_transforms(objs, apply_location=apply_location)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
    )
    print(f"[OK] Exported {out_path}")


def add_cylinder(name, verts, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), end_fill="NGON", mat=None):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts, radius=radius, depth=depth, end_fill_type=end_fill, location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    flat_shade(obj)
    if mat:
        set_mat(obj, mat)
    return obj


def add_cone(name, verts, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), end_fill="NGON", mat=None):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, end_fill_type=end_fill, location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    flat_shade(obj)
    if mat:
        set_mat(obj, mat)
    return obj


def add_cube(name, size=1.0, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    bpy.ops.mesh.primitive_cube_add(size=size, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    flat_shade(obj)
    if mat:
        set_mat(obj, mat)
    return obj


def add_icosphere(name, subdiv=1, radius=1.0, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    flat_shade(obj)
    if mat:
        set_mat(obj, mat)
    return obj


def add_torus_bmesh(name, major_r, minor_r, major_seg, minor_seg, z_height=0.0, scale_z=1.0, mat=None):
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        a = (i / major_seg) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(minor_seg):
            b = (j / minor_seg) * math.tau
            r = major_r + minor_r * math.cos(b)
            z = z_height + minor_r * math.sin(b) * scale_z
            ring.append(bm.verts.new((ca * r, sa * r, z)))
        rings.append(ring)
    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
    return create_mesh_obj(name, bm, mat)


# ===========================================================================
# 1A. INTERACTIVE WORLD PROPS
# ===========================================================================

def build_forge_altar():
    """Octagonal mossy stone pedestal, glowing orange coal hearth (#FF6B00), iron anvil & forge hammer."""
    clear_scene()
    stone_mat = make_mat("Forge_Stone", "#6B7280", roughness=0.92)
    stone_dark = make_mat("Forge_StoneDark", "#4B5563", roughness=0.92)
    moss_mat = make_mat("Forge_Moss", "#4D7C3F", roughness=0.9)
    iron_mat = make_mat("Forge_Iron", "#333840", roughness=0.45, metallic=0.75)
    wood_mat = make_mat("Forge_Wood", "#6B4423", roughness=0.85)
    coal_mat = make_mat("Forge_Coals", "#FF6B00", roughness=0.5, emission_hex="#FF6B00", emission_strength=3.2)

    objs = []
    # Octagonal stepped mossy stone base
    objs.append(add_cylinder("Forge_BaseLower", 8, 1.48, 0.28, loc=(0, 0, 0.14), mat=stone_dark))
    objs.append(add_cylinder("Forge_BaseUpper", 8, 1.22, 0.52, loc=(0, 0, 0.54), mat=stone_mat))
    # Moss patches tucked on edges
    for ang in (0.4, 2.2, 4.1):
        objs.append(add_icosphere("Forge_MossPatch", 1, 0.26, loc=(math.cos(ang)*1.12, math.sin(ang)*1.12, 0.34), scale=(1.2, 0.9, 0.45), mat=moss_mat))

    # Glowing orange coal hearth basin on rear-left
    objs.append(add_cylinder("Forge_HearthRim", 8, 0.54, 0.22, loc=(-0.36, 0.24, 0.88), mat=stone_dark))
    objs.append(add_icosphere("Forge_CoalsGlow", 1, 0.40, loc=(-0.36, 0.24, 0.96), scale=(1.0, 1.0, 0.45), mat=coal_mat))
    for i in range(5):
        a = i * 1.25
        objs.append(add_icosphere(f"Forge_Ember_{i}", 1, 0.12, loc=(-0.36 + math.cos(a)*0.22, 0.24 + math.sin(a)*0.22, 1.07), scale=(1.0, 0.8, 0.7), mat=coal_mat))

    # Iron Anvil centered/front-right
    objs.append(add_cube("Anvil_Base", 1.0, loc=(0.30, -0.14, 0.92), scale=(0.56, 0.36, 0.24), mat=iron_mat))
    objs.append(add_cube("Anvil_Waist", 1.0, loc=(0.30, -0.14, 1.12), scale=(0.36, 0.24, 0.22), mat=iron_mat))
    objs.append(add_cube("Anvil_Top", 1.0, loc=(0.32, -0.14, 1.32), scale=(0.74, 0.34, 0.22), mat=iron_mat))
    objs.append(add_cone("Anvil_Horn", 5, 0.14, 0.02, 0.42, loc=(0.82, -0.14, 1.34), rot=(0, math.pi / 2, 0), mat=iron_mat))

    # Small forge hammer resting beside the anvil
    objs.append(add_cylinder("Hammer_Handle", 6, 0.035, 0.52, loc=(0.24, -0.58, 0.86), rot=(0, math.pi / 2, 0.38), mat=wood_mat))
    objs.append(add_cube("Hammer_Head", 1.0, loc=(0.46, -0.49, 0.90), rot=(0, 0, 0.38), scale=(0.14, 0.24, 0.14), mat=iron_mat))

    export_glb(objs, os.path.join(MODELS_DIR, "forge_altar.glb"))


def build_airdrop_chest():
    """1.3x oversized stone/bronze meteor chest studded with glowing purple-gold crystals."""
    clear_scene()
    stone_mat = make_mat("Airdrop_Stone", "#3F3834", roughness=0.88)
    bronze_mat = make_mat("Airdrop_Bronze", "#D97706", roughness=0.35, metallic=0.75)
    crystal_purple = make_mat("Airdrop_CrystalPurple", "#A855F7", roughness=0.2, emission_hex="#A855F7", emission_strength=2.8)
    crystal_gold = make_mat("Airdrop_CrystalGold", "#FEF08A", roughness=0.2, emission_hex="#FACC15", emission_strength=3.2)

    s = 1.3  # 1.3x normal chest scale
    objs = []
    # Heavy chamfered chest body
    objs.append(add_cube("Airdrop_Body", 1.0, loc=(0, 0, 0.42 * s), scale=(1.22 * s, 0.84 * s, 0.72 * s), mat=stone_mat))
    # Vaulted lid
    objs.append(add_cylinder("Airdrop_Lid", 6, 0.44 * s, 1.24 * s, loc=(0, 0, 0.78 * s), rot=(0, math.pi / 2, 0), scale=(0.75, 1.0, 1.0), mat=stone_mat))
    # Gold/bronze trim bands & front lock emblem
    for xoff in (-0.42 * s, 0.42 * s):
        objs.append(add_cube("Airdrop_Band", 1.0, loc=(xoff, 0, 0.56 * s), scale=(0.11 * s, 0.89 * s, 0.98 * s), mat=bronze_mat))
    objs.append(add_cube("Airdrop_Lock", 1.0, loc=(0, -0.45 * s, 0.68 * s), scale=(0.24 * s, 0.10 * s, 0.28 * s), mat=bronze_mat))

    # Glowing meteor crystals embedded on lid & corners
    crystal_specs = [
        ((0.0, 0.0, 1.12 * s), (0.1, 0.0, 0.3), (0.18, 0.18, 0.52), crystal_gold),
        ((-0.34 * s, 0.16 * s, 1.02 * s), (0.25, -0.35, 0.1), (0.14, 0.14, 0.42), crystal_purple),
        ((0.36 * s, -0.14 * s, 1.00 * s), (-0.2, 0.38, 0.5), (0.15, 0.15, 0.44), crystal_purple),
        ((-0.58 * s, -0.28 * s, 0.45 * s), (0.3, -0.65, 0.2), (0.12, 0.12, 0.36), crystal_purple),
        ((0.58 * s, 0.24 * s, 0.48 * s), (-0.3, 0.6, -0.2), (0.12, 0.12, 0.36), crystal_gold),
    ]
    for idx, (loc, rot, sc, mat) in enumerate(crystal_specs):
        objs.append(add_cone(f"Airdrop_Crystal_{idx}", 5, sc[0], 0.01, sc[2], loc=loc, rot=rot, mat=mat))

    export_glb(objs, os.path.join(MODELS_DIR, "airdrop_chest.glb"))


def build_explosive_pod():
    """Swollen toxic-purple blight bulb with glowing red-orange cracked veins (#FF3B30)."""
    clear_scene()
    pod_mat = make_mat("Pod_Body", "#4C1D95", roughness=0.55)
    root_mat = make_mat("Pod_Roots", "#2E1065", roughness=0.9)
    vein_mat = make_mat("Pod_Veins", "#FF3B30", roughness=0.3, emission_hex="#FF3B30", emission_strength=3.6)

    objs = []
    # Root base anchors
    for i in range(5):
        a = (i / 5) * math.tau
        objs.append(add_cone(f"Pod_Root_{i}", 5, 0.16, 0.04, 0.48, loc=(math.cos(a)*0.34, math.sin(a)*0.34, 0.12), rot=(math.sin(a)*1.1, -math.cos(a)*1.1, a), mat=root_mat))

    # Swollen deformed purple bulb
    bulb = add_icosphere("Pod_Bulb", 2, 0.46, loc=(0, 0, 0.52), scale=(1.05, 1.05, 1.12), mat=pod_mat)
    objs.append(bulb)

    # Glowing red-orange bulging veins/cracks protruding slightly from bulb surface
    for i in range(6):
        a = (i / 6) * math.tau + 0.2
        objs.append(add_cube(
            f"Pod_Vein_{i}", 1.0,
            loc=(math.cos(a)*0.40, math.sin(a)*0.40, 0.52 + (i % 2)*0.08),
            rot=(math.sin(a)*0.35, -math.cos(a)*0.35, a + 0.4),
            scale=(0.08, 0.14, 0.56),
            mat=vein_mat,
        ))
    # Glowing crown node at top
    objs.append(add_icosphere("Pod_CrownGlow", 1, 0.18, loc=(0, 0, 0.98), scale=(1.0, 1.0, 0.65), mat=vein_mat))

    export_glb(objs, os.path.join(MODELS_DIR, "explosive_pod.glb"))


def build_wind_shrine():
    """Slender stone pillar with cyan runes (#38BDF8) + 2 floating stone rings (Wind_Ring_1, Wind_Ring_2)."""
    clear_scene()
    stone_mat = make_mat("Wind_Stone", "#8B95A1", roughness=0.88)
    stone_dark = make_mat("Wind_StoneDark", "#5B6470", roughness=0.92)
    rune_mat = make_mat("Wind_Rune", "#38BDF8", roughness=0.25, emission_hex="#38BDF8", emission_strength=3.2)

    objs = []
    # Stepped pedestal & slender tapered obelisk
    objs.append(add_cylinder("Wind_Pedestal", 6, 0.72, 0.26, loc=(0, 0, 0.13), mat=stone_dark))
    objs.append(add_cone("Wind_Pillar", 6, 0.42, 0.24, 2.15, loc=(0, 0, 1.32), mat=stone_mat))
    # Glowing cyan vertical rune strips on 4 sides + core crystal at top
    for i in range(4):
        a = (i / 4) * math.tau
        objs.append(add_cube(
            f"Wind_Rune_{i}", 1.0,
            loc=(math.cos(a)*0.31, math.sin(a)*0.31, 1.30),
            rot=(0, 0, a),
            scale=(0.06, 0.08, 1.35),
            mat=rune_mat,
        ))
    objs.append(add_icosphere("Wind_TopCrystal", 1, 0.20, loc=(0, 0, 2.75), scale=(0.8, 0.8, 1.45), mat=rune_mat))

    # 2 Floating stone rings above the pillar (kept as named objects with local pivot for Three.js animation!)
    r1 = add_torus_bmesh("Wind_Ring_1", 0.56, 0.065, 10, 5, z_height=0.0, scale_z=0.85, mat=stone_mat)
    r1.location = (0, 0, 2.72)
    r1.rotation_euler = (0.28, 0.15, 0)
    r2 = add_torus_bmesh("Wind_Ring_2", 0.38, 0.05, 8, 5, z_height=0.0, scale_z=0.85, mat=rune_mat)
    r2.location = (0, 0, 3.05)
    r2.rotation_euler = (-0.32, 0.22, 0)

    # Apply transforms on static parts only; keep ring pivots at their hover centers!
    apply_all_transforms(objs, apply_location=True)
    apply_all_transforms([r1, r2], apply_location=False)

    all_objs = objs + [r1, r2]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = all_objs[0]
    out_path = os.path.join(MODELS_DIR, "bear_tmp_unused")  # not used
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(MODELS_DIR, "wind_shrine.glb"),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
    )
    print(f"[OK] Exported {os.path.join(MODELS_DIR, 'wind_shrine.glb')}")


def build_bear_trap():
    """
    Flat metallic toothed bear trap with SEPARATE Jaw_L & Jaw_R meshes
    whose Origins sit right on the central hinge axis (0, 0, 0.045) so Three.js can
    snap Jaw_L.rotation.x = -pi/2 & Jaw_R.rotation.x = +pi/2 in 0.08s!
    """
    clear_scene()
    iron_dark = make_mat("Trap_IronDark", "#374151", roughness=0.45, metallic=0.8)
    iron_teeth = make_mat("Trap_Teeth", "#9CA3AF", roughness=0.3, metallic=0.85)
    trigger_mat = make_mat("Trap_Plate", "#7F1D1D", roughness=0.6, metallic=0.5)

    # Base frame + central pressure plate
    base_plate = add_cylinder("Trap_Base", 8, 0.26, 0.035, loc=(0, 0, 0.018), mat=trigger_mat)
    hinge_bar = add_cube("Trap_HingeBar", 1.0, loc=(0, 0, 0.03), scale=(1.12, 0.11, 0.045), mat=iron_dark)
    apply_all_transforms([base_plate, hinge_bar], apply_location=True)

    def make_jaw(name: str, sign_y: float):
        """Builds a semicircular toothed jaw extending along sign_y * Y, origin at hinge (0,0,0)."""
        bm = bmesh.new()
        segs = 8
        r_in = 0.44
        r_out = 0.54
        h = 0.045

        ring_bot_in = []
        ring_bot_out = []
        ring_top_in = []
        ring_top_out = []

        for i in range(segs + 1):
            # Semi-circle from x = -r to x = +r in the sign_y half-plane
            ang = math.pi * (i / segs)
            cx = -math.cos(ang)
            cy = math.sin(ang) * sign_y
            ring_bot_in.append(bm.verts.new((cx * r_in, cy * r_in, -h * 0.5)))
            ring_bot_out.append(bm.verts.new((cx * r_out, cy * r_out, -h * 0.5)))
            ring_top_in.append(bm.verts.new((cx * r_in, cy * r_in, h * 0.5)))
            ring_top_out.append(bm.verts.new((cx * r_out, cy * r_out, h * 0.5)))

        for i in range(segs):
            # Top, bottom, outer, inner quads (material 0 = dark iron)
            for verts in (
                (ring_top_in[i], ring_top_out[i], ring_top_out[i + 1], ring_top_in[i + 1]),
                (ring_bot_out[i], ring_bot_in[i], ring_bot_in[i + 1], ring_bot_out[i + 1]),
                (ring_bot_out[i], ring_bot_out[i + 1], ring_top_out[i + 1], ring_top_out[i]),
                (ring_bot_in[i + 1], ring_bot_in[i], ring_top_in[i], ring_top_in[i + 1]),
            ):
                f = bm.faces.new(verts)
                f.material_index = 0

        # End caps
        for idx in (0, segs):
            f = bm.faces.new((ring_bot_in[idx], ring_bot_out[idx], ring_top_out[idx], ring_top_in[idx]))
            f.material_index = 0

        # 5 sharp triangular metallic teeth pointing upward (+Z) along the jaw rim (material 1)
        for t_i in range(1, segs):
            if t_i % 2 == 0 and t_i != 4:
                continue
            ang = math.pi * (t_i / segs)
            cx = -math.cos(ang) * ((r_in + r_out) * 0.5)
            cy = math.sin(ang) * sign_y * ((r_in + r_out) * 0.5)
            tx = math.sin(ang) * 0.042
            ty = math.cos(ang) * sign_y * 0.042
            nx = -math.cos(ang) * 0.032
            ny = math.sin(ang) * sign_y * 0.032

            v0 = bm.verts.new((cx - tx, cy - ty, h * 0.45))
            v1 = bm.verts.new((cx + tx, cy + ty, h * 0.45))
            v2 = bm.verts.new((cx + nx, cy + ny, h * 0.45))
            v_tip = bm.verts.new((cx - nx * 0.4, cy - ny * 0.4, h * 0.45 + 0.14))
            for tri in ((v0, v1, v_tip), (v1, v2, v_tip), (v2, v0, v_tip)):
                f = bm.faces.new(tri)
                f.material_index = 1

        obj = create_mesh_obj(name, bm, [iron_dark, iron_teeth])
        obj.location = (0.0, 0.0, 0.045)  # Hinge axis height above ground!
        return obj

    jaw_l = make_jaw("Jaw_L", -1.0)
    jaw_r = make_jaw("Jaw_R", 1.0)
    apply_all_transforms([jaw_l, jaw_r], apply_location=False)

    all_objs = [base_plate, hinge_bar, jaw_l, jaw_r]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = base_plate
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(MODELS_DIR, "bear_trap.glb"),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
    )
    print(f"[OK] Exported {os.path.join(MODELS_DIR, 'bear_trap.glb')}")


# ===========================================================================
# 1B. 3D VFX MESHES (public/models/vfx/)
# ===========================================================================

def build_vfx_smoke_cloud():
    """Center deformed Icosphere (sub 2) + 7 orbiting puffs (sub 1) + flat ground Torus (r=3.2m)."""
    clear_scene()
    core_mat = make_mat("Vfx_SmokeCore", "#64748B", roughness=1.0, alpha=0.75)
    puff_mat = make_mat("Vfx_SmokePuff", "#94A3B8", roughness=1.0, alpha=0.72)
    ring_mat = make_mat("Vfx_SmokeRing", "#CBD5E1", roughness=1.0, emission_hex="#94A3B8", emission_strength=0.6, alpha=0.55)

    objs = []
    # Main central billowing smoke mass
    core = add_icosphere("Smoke_Core", 2, 1.55, loc=(0, 0, 1.15), scale=(1.15, 1.08, 0.85), mat=core_mat)
    objs.append(core)

    # 7 separate peripheral smoke spheres for counter-rotating animation in Three.js
    rng = random.Random(505)
    for i in range(7):
        a = (i / 7) * math.tau
        dist = 1.85 + rng.uniform(-0.2, 0.35)
        rad = 0.88 + rng.uniform(-0.15, 0.25)
        puff = add_icosphere(
            f"Smoke_Puff_{i+1}", 1, rad,
            loc=(math.cos(a) * dist, math.sin(a) * dist, 0.78 + (i % 3) * 0.28),
            scale=(1.1, 1.0, 0.85),
            mat=puff_mat,
        )
        objs.append(puff)

    # Flat ground boundary torus at radius 3.2m
    ring = add_torus_bmesh("Smoke_Ring", 3.15, 0.10, 24, 5, z_height=0.06, scale_z=0.35, mat=ring_mat)
    objs.append(ring)

    # Apply transforms on core & ring; keep each puff's center OR keep origin at 0 so rotating puff orbits center!
    # Keeping origin at (0,0,0) via apply_location=True lets Three.js rotate Smoke_Puff_i around Y to orbit smoothly!
    export_glb(objs, os.path.join(VFX_DIR, "vfx_smoke_cloud.glb"), apply_location=True)


def build_vfx_trap_root():
    """Low open-ended 8-sided fiery red-orange shackle cylinder + inward energy teeth around ankles."""
    clear_scene()
    root_mat = make_mat("Vfx_TrapRoot", "#EF4444", roughness=0.35, emission_hex="#EF4444", emission_strength=2.2, alpha=0.88)
    objs = []
    objs.append(add_cylinder("Root_Band", 8, 0.56, 0.42, loc=(0, 0, 0.24), end_fill="NOTHING", mat=root_mat))
    objs.append(add_torus_bmesh("Root_RingLow", 0.60, 0.045, 8, 4, z_height=0.10, mat=root_mat))
    objs.append(add_torus_bmesh("Root_RingHigh", 0.52, 0.04, 8, 4, z_height=0.44, mat=root_mat))
    for i in range(8):
        a = (i / 8) * math.tau
        objs.append(add_cone(
            f"Root_Spike_{i}", 4, 0.07, 0.008, 0.38,
            loc=(math.cos(a) * 0.56, math.sin(a) * 0.56, 0.34),
            rot=(math.sin(a) * 0.32, -math.cos(a) * 0.32, a),
            mat=root_mat,
        ))
    export_glb(objs, os.path.join(VFX_DIR, "vfx_trap_root.glb"))


def build_vfx_forge_upgrade():
    """Inverted truncated cone pillar + 10 elongated octahedral spark shards spiraling upward."""
    clear_scene()
    pillar_mat = make_mat("Vfx_ForgePillar", "#F59E0B", roughness=0.25, emission_hex="#F59E0B", emission_strength=2.8, alpha=0.55)
    spark_mat = make_mat("Vfx_ForgeSpark", "#FEF08A", roughness=0.2, emission_hex="#FEF08A", emission_strength=3.4)

    objs = []
    # Inverted truncated cone (narrow at base, flares upward)
    objs.append(add_cone("Forge_Pillar", 10, 0.38, 1.15, 2.5, loc=(0, 0, 1.25), end_fill="NOTHING", mat=pillar_mat))
    objs.append(add_torus_bmesh("Forge_BaseRing", 0.85, 0.06, 12, 4, z_height=0.08, scale_z=0.4, mat=spark_mat))

    # 10 elongated octahedron spark shards arranged in an ascending helix
    for i in range(10):
        t = i / 10.0
        a = t * math.tau * 2.0
        r = 0.45 + t * 0.72
        z = 0.28 + t * 2.25
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=0, radius=0.11)  # Low-poly diamond shard
        # Wait: subdiv 0 icosphere has 12 verts; let's build an exact 6-vert elongated octahedron!
        bm.free()
        bm = bmesh.new()
        vt = bm.verts.new((0, 0, 0.24))
        vb = bm.verts.new((0, 0, -0.24))
        v1 = bm.verts.new((0.065, 0, 0))
        v2 = bm.verts.new((0, 0.065, 0))
        v3 = bm.verts.new((-0.065, 0, 0))
        v4 = bm.verts.new((0, -0.065, 0))
        for tri in ((v1, v2, vt), (v2, v3, vt), (v3, v4, vt), (v4, v1, vt),
                    (v2, v1, vb), (v3, v2, vb), (v4, v3, vb), (v1, v4, vb)):
            bm.faces.new(tri)
        shard = create_mesh_obj(f"Forge_Spark_{i}", bm, spark_mat)
        shard.location = (math.cos(a) * r, math.sin(a) * r, z)
        shard.rotation_euler = (0.25 * math.sin(a), -0.25 * math.cos(a), a)
        objs.append(shard)

    export_glb(objs, os.path.join(VFX_DIR, "vfx_forge_upgrade.glb"))


def build_vfx_dash_slash():
    """3 sharp V-shaped wind streaks along forward axis (-Y -> +Z in glTF) + curved emerald/white slash arc."""
    clear_scene()
    wind_mat = make_mat("Vfx_DashEmerald", "#4ADE80", roughness=0.2, emission_hex="#4ADE80", emission_strength=2.6, alpha=0.82)
    core_mat = make_mat("Vfx_DashWhite", "#FFFFFF", roughness=0.15, emission_hex="#FFFFFF", emission_strength=3.4)

    objs = []
    # 3 V-shaped chevron wind streaks pointing forward (-Y in Blender = +Z in glTF)
    for idx, (y_off, z_off, w, length) in enumerate([
        (-0.2, 0.85, 0.95, 1.75),
        (-1.0, 1.05, 1.25, 2.20),
        (-1.85, 0.72, 0.75, 1.45),
    ]):
        bm = bmesh.new()
        v_tip = bm.verts.new((0, y_off - length * 0.5, z_off))
        v_l = bm.verts.new((-w, y_off + length * 0.5, z_off + 0.04))
        v_r = bm.verts.new((w, y_off + length * 0.5, z_off + 0.04))
        v_in = bm.verts.new((0, y_off - length * 0.15, z_off + 0.03))
        v_in_l = bm.verts.new((-w * 0.76, y_off + length * 0.5, z_off + 0.04))
        v_in_r = bm.verts.new((w * 0.76, y_off + length * 0.5, z_off + 0.04))
        bm.faces.new((v_tip, v_l, v_in_l, v_in))
        bm.faces.new((v_tip, v_in, v_in_r, v_r))
        objs.append(create_mesh_obj(f"Dash_Chevron_{idx}", bm, wind_mat))

    # Forward curved slash crescent (emerald outer + crisp white core)
    def make_arc(name, r_in, r_out, z_h, mat):
        bm = bmesh.new()
        segs = 10
        inner_v = []
        outer_v = []
        for i in range(segs + 1):
            a = -math.pi * 0.42 + (i / segs) * (math.pi * 0.84)
            cx = math.sin(a)
            cy = -math.cos(a)  # forward along -Y -> +Z in glTF
            taper = math.sin((i / segs) * math.pi)
            ri = r_out - (r_out - r_in) * max(0.15, taper)
            inner_v.append(bm.verts.new((cx * ri, cy * ri - 0.6, z_h)))
            outer_v.append(bm.verts.new((cx * r_out, cy * r_out - 0.6, z_h)))
        for i in range(segs):
            bm.faces.new((inner_v[i], outer_v[i], outer_v[i + 1], inner_v[i + 1]))
        return create_mesh_obj(name, bm, mat)

    objs.append(make_arc("Dash_ArcOuter", 1.15, 2.05, 0.92, wind_mat))
    objs.append(make_arc("Dash_ArcCore", 1.48, 1.88, 0.96, core_mat))

    export_glb(objs, os.path.join(VFX_DIR, "vfx_dash_slash.glb"))


def build_vfx_solar_whirlwind():
    """Serrated solar flame ring (radius 3.2m) + 6 flattened flame cones around rim."""
    clear_scene()
    yellow_mat = make_mat("Vfx_SolarCore", "#FACC15", roughness=0.2, emission_hex="#FACC15", emission_strength=3.2, alpha=0.88)
    orange_mat = make_mat("Vfx_SolarRim", "#EA580C", roughness=0.25, emission_hex="#EA580C", emission_strength=3.0, alpha=0.82)

    objs = []
    # Serrated outer flame disc (radius 3.2m, sawtooth flame tips)
    bm = bmesh.new()
    teeth = 24
    v_in = []
    v_mid = []
    v_out = []
    for i in range(teeth):
        a = (i / teeth) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        r_outer = 3.22 if i % 2 == 0 else 2.68
        v_in.append(bm.verts.new((ca * 1.65, sa * 1.65, 0.72)))
        v_mid.append(bm.verts.new((ca * 2.38, sa * 2.38, 0.78)))
        v_out.append(bm.verts.new((ca * r_outer, sa * r_outer, 0.74)))

    for i in range(teeth):
        ni = (i + 1) % teeth
        f1 = bm.faces.new((v_in[i], v_mid[i], v_mid[ni], v_in[ni]))
        f1.material_index = 0  # yellow core
        f2 = bm.faces.new((v_mid[i], v_out[i], v_out[ni], v_mid[ni]))
        f2.material_index = 1  # orange-red serrated edge
    objs.append(create_mesh_obj("Solar_Ring", bm, [yellow_mat, orange_mat]))

    # 6 flattened flame cones trailing tangentially around the rim
    for i in range(6):
        a = (i / 6) * math.tau
        objs.append(add_cone(
            f"Solar_Flame_{i}", 4, 0.34, 0.02, 1.05,
            loc=(math.cos(a) * 2.75, math.sin(a) * 2.75, 0.85),
            rot=(math.pi / 2, 0, a),
            scale=(1.0, 0.45, 1.0),
            mat=orange_mat if i % 2 else yellow_mat,
        ))

    export_glb(objs, os.path.join(VFX_DIR, "vfx_solar_whirlwind.glb"))


def build_vfx_radiant_wave():
    """Sharp 3D crescent wave 2.4m wide along X, facing -Y (-> +Z in glTF), white core + translucent gold outer aura."""
    clear_scene()
    core_mat = make_mat("Vfx_RadiantCore", "#FFFFFF", roughness=0.1, emission_hex="#FFFFFF", emission_strength=4.2)
    gold_mat = make_mat("Vfx_RadiantGold", "#FDE047", roughness=0.2, emission_hex="#FDE047", emission_strength=2.6, alpha=0.60)

    def make_crescent(name, half_width, depth, thickness, height, mat):
        bm = bmesh.new()
        segs = 12
        top_out = []
        bot_out = []
        top_in = []
        bot_in = []
        for i in range(segs + 1):
            t = i / segs  # 0..1
            x = (t * 2.0 - 1.0) * half_width
            arch = math.sin(t * math.pi)
            y_front = -arch * depth
            y_back = y_front + thickness * max(0.08, arch)
            hz = height * 0.5 * max(0.12, arch)
            top_out.append(bm.verts.new((x, y_front, hz)))
            bot_out.append(bm.verts.new((x, y_front, -hz)))
            top_in.append(bm.verts.new((x, y_back, hz * 0.5)))
            bot_in.append(bm.verts.new((x, y_back, -hz * 0.5)))

        for i in range(segs):
            bm.faces.new((top_out[i], top_out[i + 1], top_in[i + 1], top_in[i]))
            bm.faces.new((bot_in[i], bot_in[i + 1], bot_out[i + 1], bot_out[i]))
            bm.faces.new((bot_out[i], bot_out[i + 1], top_out[i + 1], top_out[i]))
            bm.faces.new((top_in[i], top_in[i + 1], bot_in[i + 1], bot_in[i]))
        return create_mesh_obj(name, bm, mat)

    objs = [
        make_crescent("Radiant_Core", 1.12, 0.92, 0.34, 0.22, core_mat),
        make_crescent("Radiant_Aura", 1.24, 1.04, 0.52, 0.34, gold_mat),
    ]
    export_glb(objs, os.path.join(VFX_DIR, "vfx_radiant_wave.glb"))


def build_vfx_starlight_arrow():
    """Faceted crystalline arrow facing -Y (-> +Z in glTF) with slender conical light trail."""
    clear_scene()
    head_mat = make_mat("Vfx_StarHead", "#C084FC", roughness=0.15, emission_hex="#C084FC", emission_strength=3.4)
    trail_mat = make_mat("Vfx_StarTrail", "#818CF8", roughness=0.25, emission_hex="#818CF8", emission_strength=2.8, alpha=0.68)

    objs = [
        # Sharp 4-sided crystal arrowhead pointing along -Y (+Z in glTF)
        add_cone("Star_Head", 4, 0.14, 0.008, 0.42, loc=(0, -0.45, 0), rot=(math.pi / 2, 0, math.pi / 4), mat=head_mat),
        # Crystal shaft
        add_cylinder("Star_Shaft", 5, 0.045, 0.72, loc=(0, 0.08, 0), rot=(math.pi / 2, 0, 0), mat=head_mat),
        # Tapered glowing conical energy trail behind arrow
        add_cone("Star_Trail", 6, 0.15, 0.01, 1.15, loc=(0, 0.62, 0), rot=(-math.pi / 2, 0, 0), end_fill="NOTHING", mat=trail_mat),
    ]
    export_glb(objs, os.path.join(VFX_DIR, "vfx_starlight_arrow.glb"))


def build_vfx_airdrop_beam():
    """2 nested open-ended 25m cylinders (Beam_Inner r=0.35 #FEF08A; Beam_Outer r=0.75 #A855F7 0.35) + fractured ground ring."""
    clear_scene()
    inner_mat = make_mat("Vfx_BeamInner", "#FEF08A", roughness=0.2, emission_hex="#FEF08A", emission_strength=3.4, alpha=0.78)
    outer_mat = make_mat("Vfx_BeamOuter", "#A855F7", roughness=0.3, emission_hex="#A855F7", emission_strength=2.2, alpha=0.35)
    rock_mat = make_mat("Vfx_BeamRock", "#57534E", roughness=0.92)

    beam_in = add_cylinder("Beam_Inner", 10, 0.35, 25.0, loc=(0, 0, 12.5), end_fill="NOTHING", mat=inner_mat)
    beam_out = add_cylinder("Beam_Outer", 12, 0.75, 25.0, loc=(0, 0, 12.5), end_fill="NOTHING", mat=outer_mat)

    # Low-poly fractured impact stone ring on the ground
    bm = bmesh.new()
    rng = random.Random(808)
    shards = 12
    for i in range(shards):
        a = (i / shards) * math.tau
        r = 1.55 + rng.uniform(-0.15, 0.18)
        sub = bmesh.new()
        bmesh.ops.create_cone(sub, cap_ends=True, cap_tris=False, segments=5, radius1=0.24, radius2=0.04, depth=0.58)
        rot_m = Euler((math.sin(a) * 0.48, -math.cos(a) * 0.48, a)).to_matrix().to_4x4()
        for v in sub.verts:
            p = rot_m @ Vector((v.co.x, v.co.y, v.co.z))
            v.co = Vector((math.cos(a) * r + p.x, math.sin(a) * r + p.y, max(0.0, 0.22 + p.z)))
        vmap = {v.index: bm.verts.new(v.co) for v in sub.verts}
        for f in sub.faces:
            bm.faces.new([vmap[v.index] for v in f.verts])
        sub.free()
    ground_ring = create_mesh_obj("Beam_GroundRing", bm, rock_mat)

    export_glb([beam_in, beam_out, ground_ring], os.path.join(VFX_DIR, "vfx_airdrop_beam.glb"))


def build_vfx_blight_explosion():
    """Spiky dark-purple core (#7E22CE) + translucent orange shell (#F97316) + 12 shards + magenta shockwave torus (#D946EF)."""
    clear_scene()
    core_mat = make_mat("Vfx_ExplCore", "#7E22CE", roughness=0.35, emission_hex="#7E22CE", emission_strength=2.8)
    shell_mat = make_mat("Vfx_ExplShell", "#F97316", roughness=0.3, emission_hex="#F97316", emission_strength=2.4, alpha=0.65)
    ring_mat = make_mat("Vfx_ExplRing", "#D946EF", roughness=0.25, emission_hex="#D946EF", emission_strength=3.2, alpha=0.85)

    # Spiky purple core
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.92)
    for idx, v in enumerate(bm.verts):
        if idx % 2 == 0:
            v.co *= 1.38
    core = create_mesh_obj("Explosion_Core", bm, core_mat)
    core.location = (0, 0, 0.95)

    # Translucent orange outer blast dome
    shell = add_icosphere("Explosion_Shell", 1, 1.52, loc=(0, 0, 0.95), mat=shell_mat)

    # 12 flying fragments radiating outward from center
    bm_sh = bmesh.new()
    rng = random.Random(909)
    for i in range(12):
        a = (i / 12) * math.tau + rng.uniform(-0.15, 0.15)
        elev = rng.uniform(0.18, 0.85)
        dist = 1.75 + rng.uniform(0.1, 0.55)
        sub = bmesh.new()
        bmesh.ops.create_cone(sub, cap_ends=True, cap_tris=False, segments=4, radius1=0.14, radius2=0.01, depth=0.45)
        rot_m = Euler((rng.uniform(0, 3), rng.uniform(0, 3), a)).to_matrix().to_4x4()
        for v in sub.verts:
            p = rot_m @ v.co
            v.co = Vector((math.cos(a) * dist + p.x, math.sin(a) * dist + p.y, 0.75 + elev * 1.35 + p.z))
        vmap = {v.index: bm_sh.verts.new(v.co) for v in sub.verts}
        for f in sub.faces:
            bm_sh.faces.new([vmap[v.index] for v in f.verts])
        sub.free()
    shards = create_mesh_obj("Explosion_Shards", bm_sh, core_mat)

    # Bright magenta ground shockwave torus
    ring = add_torus_bmesh("Explosion_Ring", 2.15, 0.14, 18, 5, z_height=0.14, scale_z=0.45, mat=ring_mat)

    export_glb([core, shell, shards, ring], os.path.join(VFX_DIR, "vfx_blight_explosion.glb"))


def build_vfx_wind_buff():
    """2 slender helical cyan ribbons (Wind_Ribbons) + 2 thin flat foot swirl rings at z=0.2m (Wind_FootRings)."""
    clear_scene()
    ribbon_mat = make_mat("Vfx_WindCyan", "#38BDF8", roughness=0.2, emission_hex="#38BDF8", emission_strength=2.2, alpha=0.82)

    # 2 Helical ribbons spiraling upward around a shrine/character
    bm_rib = bmesh.new()
    segs = 28
    for arm in range(2):
        phase = arm * math.pi
        v_bot = []
        v_top = []
        for i in range(segs + 1):
            t = i / segs
            a = phase + t * math.tau * 1.65
            r = 0.68 - t * 0.18
            z = 0.25 + t * 2.55
            w = 0.11 * math.sin(t * math.pi) + 0.02
            v_bot.append(bm_rib.verts.new((math.cos(a) * r, math.sin(a) * r, z - w)))
            v_top.append(bm_rib.verts.new((math.cos(a) * r, math.sin(a) * r, z + w)))
        for i in range(segs):
            bm_rib.faces.new((v_bot[i], v_bot[i + 1], v_top[i + 1], v_top[i]))
    ribbons = create_mesh_obj("Wind_Ribbons", bm_rib, ribbon_mat)

    # 2 Thin flat swirling foot rings at z = 0.2m (y = 0.2m in glTF)
    bm_ft = bmesh.new()
    for ring_idx, (r_in, r_out, arc_len, phase) in enumerate([
        (0.52, 0.68, math.pi * 1.35, 0.0),
        (0.76, 0.90, math.pi * 1.25, math.pi * 0.85),
    ]):
        arc_segs = 14
        vi = []
        vo = []
        for i in range(arc_segs + 1):
            t = i / arc_segs
            a = phase + t * arc_len
            taper = math.sin(t * math.pi)
            ro = r_in + (r_out - r_in) * max(0.15, taper)
            z = 0.20 + ring_idx * 0.04
            vi.append(bm_ft.verts.new((math.cos(a) * r_in, math.sin(a) * r_in, z)))
            vo.append(bm_ft.verts.new((math.cos(a) * ro, math.sin(a) * ro, z)))
        for i in range(arc_segs):
            bm_ft.faces.new((vi[i], vo[i], vo[i + 1], vi[i + 1]))
    foot_rings = create_mesh_obj("Wind_FootRings", bm_ft, ribbon_mat)

    export_glb([ribbons, foot_rings], os.path.join(VFX_DIR, "vfx_wind_buff.glb"))


def main():
    # 1A. Props
    build_forge_altar()
    build_airdrop_chest()
    build_explosive_pod()
    build_wind_shrine()
    build_bear_trap()
    # 1B. VFX Meshes
    build_vfx_smoke_cloud()
    build_vfx_trap_root()
    build_vfx_forge_upgrade()
    build_vfx_dash_slash()
    build_vfx_solar_whirlwind()
    build_vfx_radiant_wave()
    build_vfx_starlight_arrow()
    build_vfx_airdrop_beam()
    build_vfx_blight_explosion()
    build_vfx_wind_buff()
    print("[ALL 15 ASSETS EXPORTED SUCCESSFULLY]")


if __name__ == "__main__":
    main()
