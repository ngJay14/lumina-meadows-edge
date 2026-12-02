"""
Lumina: Meadow's Edge — Procedural Low-Poly Shadow Slime Generator for Blender (4.x / 5.x)
Builds Stylized Low-Poly (Flat Shading) mob "Shadow Slime":
  - Dimensions: Width 1.0m, Height 0.8m, Origin at (0, 0, 0) at bottom center, facing -Y
  - Body: IcoSphere (subdivision = 2) with flat ground-touching base & subtle pointed crest,
          dark purple (#5B2C6F), Principled BSDF Roughness = 0.4 (glossy jelly feel)
  - Details: 4 low-poly dark purple-black spikes (#2E1437) on back +
             2 flat diamond glowing yellow eyes (#F1C40F, Emission Strength = 4.0) on front (-Y)
  - Applies All Transforms and exports glTF Binary (.glb) to:
      public/models/enemy_slime.glb
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector


def srgb_to_linear_channel(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(hex_str: str):
    h = hex_str.lstrip("#")
    r = srgb_to_linear_channel(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear_channel(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear_channel(int(h[4:6], 16) / 255.0)
    return (r, g, b, 1.0)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def create_material(
    name: str,
    hex_color: str,
    roughness: float = 0.4,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")

    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness

    if emission_hex and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba(emission_hex)
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = hex_to_linear_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def set_flat_shading(obj):
    if obj.type != "MESH" or not obj.data:
        return
    for poly in obj.data.polygons:
        poly.use_smooth = False


def assign_material(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def create_slime_body(mat):
    """
    IcoSphere (subdivisions = 2) sculpted into a stylized low-poly jelly blob:
    - Flat bottom resting flush on z = 0 with gentle wide jelly rim
    - Slightly pointed teardrop crown on top
    """
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.5, location=(0.0, 0.0, 0.0))
    obj = bpy.context.active_object
    obj.name = "Slime_Body"

    bm = bmesh.new()
    bm.from_mesh(obj.data)

    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Normalize height from sphere [-0.5 .. 0.5] to [0.0 .. 1.0]
        h = (z + 0.5)  # 0 at bottom, 1 at top

        if h < 0.28:
            # Flatten bottom tightly onto the ground plane with soft jelly base flare
            new_z = (h / 0.28) ** 2.2 * 0.08
            flare = 1.08 - (h / 0.28) * 0.04
            v.co.x = x * flare
            v.co.y = y * flare
            v.co.z = new_z
        else:
            # Map upper dome smoothly with slight taper into a soft pointed crest
            t = (h - 0.28) / 0.72  # 0 -> 1
            # Slight peak lift near the apex (t close to 1)
            peak_boost = (t ** 3.2) * 0.14
            new_z = 0.08 + t * 0.60 + peak_boost
            # Taper inward gently toward the top for droplet silhouette
            taper = 1.04 - (t ** 1.4) * 0.26
            v.co.x = x * taper
            # Slight forward-back softness (+Y leans back subtly)
            v.co.y = y * taper + (t ** 2.0) * 0.04
            v.co.z = new_z

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()

    assign_material(obj, mat)
    set_flat_shading(obj)
    return obj


def create_back_spikes(mat):
    """4 low-poly dark purple-black dorsal spikes (#2E1437) sprouting along the slime's back."""
    spike_specs = [
        # (name, radius, height, location, rotation_deg)
        ("Spike_Top", 0.095, 0.22, (0.0, 0.11, 0.67), (math.radians(-26), 0.0, math.pi / 4.0)),
        ("Spike_BackMid", 0.085, 0.20, (0.0, 0.30, 0.49), (math.radians(-52), 0.0, math.pi / 4.0)),
        ("Spike_Left", 0.078, 0.18, (0.20, 0.18, 0.54), (math.radians(-38), math.radians(28), math.pi / 4.0)),
        ("Spike_Right", 0.078, 0.18, (-0.20, 0.18, 0.54), (math.radians(-38), math.radians(-28), math.pi / 4.0)),
    ]

    spikes = []
    for name, rad, depth, loc, rot in spike_specs:
        bpy.ops.mesh.primitive_cone_add(
            vertices=4,
            radius1=rad,
            radius2=0.008,
            depth=depth,
            location=loc,
            rotation=rot,
        )
        o = bpy.context.active_object
        o.name = name
        assign_material(o, mat)
        set_flat_shading(o)
        spikes.append(o)
    return spikes


def create_diamond_eyes(mat):
    """2 flat diamond glowing yellow eyes (#F1C40F, Emission = 4.0) on front (-Y)."""
    eyes = []
    for label, sx, roll_deg in (("R", -0.155, -14.0), ("L", 0.155, 14.0)):
        # Octahedron (4-sided diamond) flattened along Y for crisp diamond eye facets
        mesh = bpy.data.meshes.new(f"Eye_{label}_Mesh")
        obj = bpy.data.objects.new(f"Slime_Eye_{label}", mesh)
        bpy.context.collection.objects.link(obj)

        bm = bmesh.new()
        w = 0.078  # half-width
        h = 0.056  # half-height
        d = 0.024  # half-thickness

        v_left = bm.verts.new((-w, 0.0, 0.0))
        v_right = bm.verts.new((w, 0.0, 0.0))
        v_top = bm.verts.new((0.0, 0.0, h))
        v_bot = bm.verts.new((0.0, 0.0, -h))
        v_front = bm.verts.new((0.0, -d, 0.0))
        v_back = bm.verts.new((0.0, d, 0.0))

        # 8 triangular facets forming a crisp flat diamond
        bm.faces.new((v_front, v_top, v_left))
        bm.faces.new((v_front, v_right, v_top))
        bm.faces.new((v_front, v_bot, v_right))
        bm.faces.new((v_front, v_left, v_bot))
        bm.faces.new((v_back, v_left, v_top))
        bm.faces.new((v_back, v_top, v_right))
        bm.faces.new((v_back, v_right, v_bot))
        bm.faces.new((v_back, v_bot, v_left))

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()

        # Position cleanly on front (-Y) curving slightly with body contour
        obj.location = (sx, -0.425, 0.315)
        obj.rotation_euler = (
            math.radians(16.0),
            math.radians(roll_deg),
            math.radians(-16.0 if sx < 0 else 16.0),
        )
        assign_material(obj, mat)
        set_flat_shading(obj)
        eyes.append(obj)

    return eyes


def build_shadow_slime():
    clear_scene()

    # Principled BSDF materials
    mat_jelly = create_material("Mat_Slime_Body", "#5B2C6F", roughness=0.4)
    mat_spike = create_material("Mat_Slime_Spikes", "#2E1437", roughness=0.55)
    mat_eye = create_material(
        "Mat_Slime_EyeGlow",
        "#F1C40F",
        roughness=0.25,
        emission_hex="#F1C40F",
        emission_strength=4.0,
    )

    body = create_slime_body(mat_jelly)
    spikes = create_back_spikes(mat_spike)
    eyes = create_diamond_eyes(mat_eye)

    all_parts = [body, *spikes, *eyes]

    # Apply transforms on parts and join cleanly into one multi-material low-poly mesh
    bpy.ops.object.select_all(action="DESELECT")
    for o in all_parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()

    slime = bpy.context.active_object
    slime.name = "Shadow_Slime"
    slime.data.name = "Shadow_Slime_Mesh"
    set_flat_shading(slime)

    # Normalize exact dimensions: Width (X) = 1.000m, Height (Z) = 0.800m, Origin at (0, 0, 0) at bottom
    xs = [v.co.x for v in slime.data.vertices]
    ys = [v.co.y for v in slime.data.vertices]
    zs = [v.co.z for v in slime.data.vertices]

    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)

    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    width_x = max_x - min_x
    height_z = max_z - min_z

    scale_xy = 1.0 / width_x if width_x > 0 else 1.0
    scale_z = 0.8 / height_z if height_z > 0 else 1.0

    for v in slime.data.vertices:
        v.co.x = (v.co.x - cx) * scale_xy
        v.co.y = (v.co.y - cy) * scale_xy
        v.co.z = (v.co.z - min_z) * scale_z
    slime.data.update()

    # Apply All Transforms (Location, Rotation, Scale)
    bpy.ops.object.select_all(action="DESELECT")
    slime.select_set(True)
    bpy.context.view_layer.objects.active = slime
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Verify final bounds
    f_xs = [v.co.x for v in slime.data.vertices]
    f_ys = [v.co.y for v in slime.data.vertices]
    f_zs = [v.co.z for v in slime.data.vertices]
    print(
        f"[Shadow Slime] Width(X): {max(f_xs) - min(f_xs):.4f}m, "
        f"Depth(Y): {max(f_ys) - min(f_ys):.4f}m, "
        f"Height(Z): {max(f_zs) - min(f_zs):.4f}m (z: {min(f_zs):.4f} -> {max(f_zs):.4f}), "
        f"Faces: {len(slime.data.polygons)}"
    )

    project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = os.path.join(project_root, "public", "models")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "enemy_slime.glb")

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"[Shadow Slime] Exported successfully to: {out_path}")


if __name__ == "__main__":
    build_shadow_slime()
