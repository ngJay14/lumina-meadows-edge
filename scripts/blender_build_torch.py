"""
Lumina: Meadow's Edge — Stylized Low-Poly Torch Builder (Blender 4.x / 5.x)
Exports public/models/torch.glb:
  - Origin at hand grip (0, 0, 0), Apply All Transforms, Flat-Shaded
  - Torch_Handle: 6-sided tapered dark oak shaft (#4A3525) + 2 dark grey wrap bands + iron fire cup
  - Flame (separate named node for useFrame flicker): nested bright yellow core (#FEF08A) + blazing orange outer cone (#F97316), Emission 3.5
"""

import math
import os
import bpy
import bmesh

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(PROJECT_ROOT, "public", "models", "torch.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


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


def make_mat(name: str, hex_color: str, roughness=0.85, metallic=0.0, emission_hex=None, emission_strength=0.0, alpha=1.0):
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
    if alpha < 0.99 and hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    if emission_hex and emission_strength > 0:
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


def build_torch():
    clear_scene()

    wood_mat = make_mat("Torch_Wood", "#4A3525", roughness=0.90)
    band_mat = make_mat("Torch_Band", "#3F454F", roughness=0.65, metallic=0.55)
    coal_mat = make_mat("Torch_Charred", "#29201B", roughness=0.92, emission_hex="#EA580C", emission_strength=0.8)
    flame_core_mat = make_mat("Torch_FlameCore", "#FEF08A", roughness=0.2, emission_hex="#FEF08A", emission_strength=3.6)
    flame_outer_mat = make_mat("Torch_FlameOuter", "#F97316", roughness=0.25, emission_hex="#F97316", emission_strength=3.5, alpha=0.86)

    # 1. Tapered 6-sided dark oak shaft (Origin at hand grip z=0, extends -0.14m below grip to +0.58m above)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.032, radius2=0.062, depth=0.72, location=(0, 0, 0.22))
    handle = bpy.context.active_object
    handle.name = "Torch_Handle"
    handle.data.materials.append(wood_mat)
    flat_shade(handle)

    # 2. Two dark grey cloth/iron wrap bands near top of handle + small cup
    band_objs = []
    for idx, (z_pos, rad, h) in enumerate([(0.44, 0.060, 0.055), (0.53, 0.068, 0.055)]):
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=rad, depth=h, location=(0, 0, z_pos))
        b = bpy.context.active_object
        b.name = f"Torch_Band_{idx+1}"
        b.data.materials.append(band_mat)
        flat_shade(b)
        band_objs.append(b)

    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.062, radius2=0.095, depth=0.11, location=(0, 0, 0.61))
    cup = bpy.context.active_object
    cup.name = "Torch_Cup"
    cup.data.materials.append(coal_mat)
    flat_shade(cup)

    # 3. Separate 'Flame' mesh object (pivot placed at flame base z = 0.64m so scale pulses cleanly upward!)
    bm = bmesh.new()
    # Inner bright yellow core (material 0)
    sub_in = bmesh.new()
    bmesh.ops.create_cone(sub_in, cap_ends=True, cap_tris=False, segments=5, radius1=0.068, radius2=0.008, depth=0.22)
    for v in sub_in.verts:
        v.co.z += 0.10
    vmap_in = {v.index: bm.verts.new(v.co) for v in sub_in.verts}
    for f in sub_in.faces:
        nf = bm.faces.new([vmap_in[v.index] for v in f.verts])
        nf.material_index = 0
    sub_in.free()

    # Outer blazing orange flame crown (material 1)
    sub_out = bmesh.new()
    bmesh.ops.create_cone(sub_out, cap_ends=True, cap_tris=False, segments=6, radius1=0.115, radius2=0.012, depth=0.34)
    for v in sub_out.verts:
        v.co.z += 0.14
    vmap_out = {v.index: bm.verts.new(v.co) for v in sub_out.verts}
    for f in sub_out.faces:
        nf = bm.faces.new([vmap_out[v.index] for v in f.verts])
        nf.material_index = 1
    sub_out.free()

    # Low-poly ember tongue icosphere at flame base
    sub_base = bmesh.new()
    bmesh.ops.create_icosphere(sub_base, subdivisions=1, radius=0.095)
    for v in sub_base.verts:
        v.co.z = v.co.z * 0.72 + 0.04
    vmap_b = {v.index: bm.verts.new(v.co) for v in sub_base.verts}
    for f in sub_base.faces:
        nf = bm.faces.new([vmap_b[v.index] for v in f.verts])
        nf.material_index = 1
    sub_base.free()

    flame_mesh = bpy.data.meshes.new("Flame")
    flame_obj = bpy.data.objects.new("Flame", flame_mesh)
    bpy.context.collection.objects.link(flame_obj)
    flame_obj.data.materials.append(flame_core_mat)
    flame_obj.data.materials.append(flame_outer_mat)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(flame_mesh)
    bm.free()
    flat_shade(flame_obj)
    flame_obj.location = (0.0, 0.0, 0.64)

    # Apply transforms cleanly (keep Flame origin at its base z=0.64 so Three.js flicker scales upward naturally!)
    static_objs = [handle, cup] + band_objs
    bpy.ops.object.select_all(action="DESELECT")
    for o in static_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = handle
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bpy.ops.object.select_all(action="DESELECT")
    flame_obj.select_set(True)
    bpy.context.view_layer.objects.active = flame_obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    all_objs = static_objs + [flame_obj]
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = handle

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
    )
    print(f"[OK] Exported {OUT_PATH}")


if __name__ == "__main__":
    build_torch()
