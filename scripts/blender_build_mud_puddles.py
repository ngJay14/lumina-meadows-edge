"""
Lumina: Meadow's Edge — Stylized Low-Poly Mud Puddle Builder for Blender 4.x / 5.x
Generates and exports 2 game-ready glTF Binary (.glb) assets into public/models/:
  1. mud_puddle.glb      (Natural meadow mud puddle: #4A3525 outer rim, #2E2218 wet inner mud, separate Bubbles mesh)
  2. boss_mud_puddle.glb (Boss Mire Spit puddle: #3E2B3D dark rim, #3A243B glossy toxic-purple mud, separate Bubbles mesh)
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
    specular: float = 0.5,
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
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    elif "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = specular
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


def build_puddle_body(
    name: str,
    seed: int,
    base_radius: float,
    sides: int,
    outer_mat,
    inner_mat,
):
    """
    Constructs a single organic low-poly multi-material puddle mesh with:
      - Outer skirt sloping cleanly down to z = 0.0 (avoiding harsh block edge & Z-fighting)
      - Slightly undulating outer wet-earth rim ridge (z ~ 0.045 - 0.060)
      - Slightly recessed glossy inner mud pond (z ~ 0.030 - 0.036)
    Returns (obj, outer_contour_points) where outer_contour_points are (x, y, z) rim positions.
    """
    rng = random.Random(seed)
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(outer_mat)  # material index 0
    obj.data.materials.append(inner_mat)  # material index 1

    bm = bmesh.new()

    # Generate organic asymmetric radial profile (12-14 vertices)
    # Combine low-frequency lobes + per-vertex jitter for natural mire blob silhouette
    phase1 = rng.uniform(0, math.tau)
    phase2 = rng.uniform(0, math.tau)
    stretch_x = rng.uniform(1.06, 1.16)
    stretch_y = rng.uniform(0.86, 0.96)

    radii = []
    ridge_heights = []
    for i in range(sides):
        ang = (i / sides) * math.tau
        lobe = (
            1.0
            + 0.14 * math.sin(ang * 2.0 + phase1)
            + 0.09 * math.cos(ang * 3.0 + phase2)
            + rng.uniform(-0.07, 0.07)
        )
        r = base_radius * lobe
        radii.append((ang, r))
        ridge_heights.append(rng.uniform(0.044, 0.059))

    ring_skirt = []  # Outer ground-touching bevel edge (z = 0.0)
    ring_ridge = []  # Raised wet-earth rim crest (z = 0.044 - 0.059)
    ring_inner = []  # Transition down into mud pool (z = 0.031)
    ring_mid = []    # Inner mud mid-ring for subtle low-poly facet shimmer (z = 0.033)
    rim_coords = []

    for i, (ang, r) in enumerate(radii):
        ca = math.cos(ang) * stretch_x
        sa = math.sin(ang) * stretch_y
        hz = ridge_heights[i]

        v_skirt = bm.verts.new((ca * r * 1.04, sa * r * 1.04, 0.0))
        v_ridge = bm.verts.new((ca * r * 0.90, sa * r * 0.90, hz))
        v_inner = bm.verts.new((ca * r * 0.76, sa * r * 0.76, 0.031))
        v_mid = bm.verts.new((ca * r * 0.42, sa * r * 0.42, 0.033 + rng.uniform(-0.002, 0.003)))

        ring_skirt.append(v_skirt)
        ring_ridge.append(v_ridge)
        ring_inner.append(v_inner)
        ring_mid.append(v_mid)
        rim_coords.append((ca * r * 0.92, sa * r * 0.92, hz))

    v_center = bm.verts.new((0.0, 0.0, 0.032))

    # Build quads for outer bevel skirt + rim slope + inner mud pool
    for i in range(sides):
        j = (i + 1) % sides

        # Outer skirt bevel (ground z=0 -> ridge crest): outer earth material (0)
        f1 = bm.faces.new((ring_skirt[i], ring_skirt[j], ring_ridge[j], ring_ridge[i]))
        f1.material_index = 0

        # Rim top / inner slope (ridge crest -> inner pond bank): outer earth material (0)
        f2 = bm.faces.new((ring_ridge[i], ring_ridge[j], ring_inner[j], ring_inner[i]))
        f2.material_index = 0

        # Outer band of glossy mud liquid: inner mud material (1)
        f3 = bm.faces.new((ring_inner[i], ring_inner[j], ring_mid[j], ring_mid[i]))
        f3.material_index = 1

        # Center fan of glossy mud liquid: inner mud material (1)
        f4 = bm.faces.new((ring_mid[i], ring_mid[j], v_center))
        f4.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    flat_shade(obj)
    return obj, rim_coords


def build_bubbles_mesh(name: str, seed: int, bubble_mat, max_radius: float):
    """
    Creates a single separate mesh named 'Bubbles' containing 5 irregular low-poly
    hemisphere mud bubbles (icosphere subdiv 1, sliced cleanly above z=0.024)
    so Three.js can animate them pulsing in useFrame.
    """
    rng = random.Random(seed + 101)
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(bubble_mat)

    bm = bmesh.new()

    bubble_specs = [
        (0.08, 0.14, 0.14),
        (-0.38, -0.20, 0.11),
        (0.42, -0.26, 0.095),
        (-0.18, 0.44, 0.08),
        (0.28, 0.34, 0.068),
    ]

    for bx_raw, by_raw, br in bubble_specs:
        bx = bx_raw * (max_radius / 1.35) + rng.uniform(-0.05, 0.05)
        by = by_raw * (max_radius / 1.35) + rng.uniform(-0.05, 0.05)
        # Slightly squashed hemisphere emerging from mud surface at z = 0.032
        sub_bm = bmesh.new()
        bmesh.ops.create_icosphere(sub_bm, subdivisions=1, radius=br)
        # Flatten bottom vertices below z = -br * 0.15 so bubble sits cleanly as a dome on mud
        for v in sub_bm.verts:
            if v.co.z < -br * 0.12:
                v.co.z = -br * 0.12
            v.co.x *= rng.uniform(0.92, 1.12)
            v.co.y *= rng.uniform(0.92, 1.12)
            v.co.z *= 0.72
            v.co.x += bx
            v.co.y += by
            v.co.z += 0.032

        # Copy geometry into combined Bubbles bmesh
        vert_map = {}
        for v in sub_bm.verts:
            vert_map[v.index] = bm.verts.new(v.co)
        for f in sub_bm.faces:
            try:
                nf = bm.faces.new([vert_map[v.index] for v in f.verts])
                nf.material_index = 0
            except ValueError:
                pass
        sub_bm.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    flat_shade(obj)
    return obj


def build_edge_details(name: str, seed: int, rim_coords, pebble_mat, grass_mat):
    """
    Creates 3 low-poly pebbles and 2 small wilted grass tufts strictly along the outer rim edge
    so the center mud area stays clean and readable when characters walk across it.
    """
    rng = random.Random(seed + 202)
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(pebble_mat)  # 0
    obj.data.materials.append(grass_mat)   # 1

    bm = bmesh.new()
    n = len(rim_coords)

    # 3 low-poly edge pebbles placed at well-separated rim indices
    pebble_indices = [1, max(2, n // 3 + 1), max(4, (2 * n) // 3 + 1)]
    for idx in pebble_indices:
        rx, ry, rz = rim_coords[idx % n]
        pr = rng.uniform(0.085, 0.145)
        sub_bm = bmesh.new()
        bmesh.ops.create_icosphere(sub_bm, subdivisions=1, radius=pr)
        rot_mat = Euler(
            (rng.uniform(0, 1.2), rng.uniform(0, 1.2), rng.uniform(0, math.tau))
        ).to_matrix().to_4x4()
        for v in sub_bm.verts:
            p = rot_mat @ Vector((
                v.co.x * rng.uniform(1.05, 1.35),
                v.co.y * rng.uniform(0.85, 1.15),
                v.co.z * rng.uniform(0.50, 0.72),
            ))
            v.co = Vector((rx * 1.01 + p.x, ry * 1.01 + p.y, max(0.005, rz * 0.55 + p.z)))

        vert_map = {v.index: bm.verts.new(v.co) for v in sub_bm.verts}
        for f in sub_bm.faces:
            try:
                nf = bm.faces.new([vert_map[v.index] for v in f.verts])
                nf.material_index = 0
            except ValueError:
                pass
        sub_bm.free()

    # 2 small wilted grass tufts tucked along the outer rim edge
    tuft_indices = [n // 4, (3 * n) // 4]
    for idx in tuft_indices:
        rx, ry, rz = rim_coords[idx % n]
        blade_count = 4
        for b_i in range(blade_count):
            ang = (b_i / blade_count) * math.tau + rng.uniform(-0.35, 0.35)
            h = rng.uniform(0.18, 0.30)
            w = rng.uniform(0.032, 0.048)
            lean = rng.uniform(0.06, 0.12)
            bx = rx * 1.02 + math.cos(ang) * 0.04
            by = ry * 1.02 + math.sin(ang) * 0.04
            bz = max(0.01, rz * 0.5)

            px = -math.sin(ang) * w
            py = math.cos(ang) * w
            lx = math.cos(ang) * lean
            ly = math.sin(ang) * lean

            # Thin 3D triangular prism blade (double-sided low-poly tuft)
            v0 = bm.verts.new((bx - px, by - py, bz))
            v1 = bm.verts.new((bx + px, by + py, bz))
            v2 = bm.verts.new((bx + lx * 0.35, by + ly * 0.35, bz + 0.015))
            v_tip = bm.verts.new((bx + lx, by + ly, bz + h))

            for tri in ((v0, v1, v_tip), (v1, v2, v_tip), (v2, v0, v_tip)):
                try:
                    nf = bm.faces.new(tri)
                    nf.material_index = 1
                except ValueError:
                    pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    flat_shade(obj)
    return obj


def apply_all_transforms(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def export_puddle_variant(
    filename: str,
    seed: int,
    base_radius: float,
    sides: int,
    outer_hex: str,
    inner_hex: str,
    bubble_hex: str,
    pebble_hex: str,
    grass_hex: str,
    inner_roughness: float,
    inner_specular: float,
    inner_emission_hex: str | None = None,
    inner_emission_strength: float = 0.0,
    bubble_emission_hex: str | None = None,
    bubble_emission_strength: float = 0.0,
):
    clear_scene()

    outer_mat = make_mat(f"{filename}_OuterRim", outer_hex, roughness=0.90, specular=0.25)
    inner_mat = make_mat(
        f"{filename}_InnerMud",
        inner_hex,
        roughness=inner_roughness,
        specular=inner_specular,
        emission_hex=inner_emission_hex,
        emission_strength=inner_emission_strength,
    )
    bubble_mat = make_mat(
        f"{filename}_BubblesMat",
        bubble_hex,
        roughness=max(0.18, inner_roughness - 0.04),
        specular=min(0.75, inner_specular + 0.08),
        emission_hex=bubble_emission_hex,
        emission_strength=bubble_emission_strength,
    )
    pebble_mat = make_mat(f"{filename}_Pebble", pebble_hex, roughness=0.88, specular=0.30)
    grass_mat = make_mat(f"{filename}_WiltedGrass", grass_hex, roughness=0.86, specular=0.25)

    body_obj, rim_coords = build_puddle_body(
        "Mud_Body", seed, base_radius, sides, outer_mat, inner_mat
    )
    bubbles_obj = build_bubbles_mesh("Bubbles", seed, bubble_mat, base_radius)
    details_obj = build_edge_details("Mud_EdgeDetails", seed, rim_coords, pebble_mat, grass_mat)

    objs = [body_obj, bubbles_obj, details_obj]
    apply_all_transforms(objs)

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = body_obj

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
    )
    print(f"[OK] Exported {out_path}")


def main():
    # 1. Natural Meadow Mud Puddle (~2.7m diameter)
    export_puddle_variant(
        filename="mud_puddle.glb",
        seed=4207,
        base_radius=1.35,
        sides=12,
        outer_hex="#4A3525",
        inner_hex="#2E2218",
        bubble_hex="#3B2D20",
        pebble_hex="#4E5358",
        grass_hex="#6B6834",
        inner_roughness=0.25,
        inner_specular=0.60,
    )

    # 2. Boss Mire Spit Puddle (~2.6m diameter, toxic purple-mossy wet mud)
    export_puddle_variant(
        filename="boss_mud_puddle.glb",
        seed=9137,
        base_radius=1.30,
        sides=13,
        outer_hex="#3C293B",
        inner_hex="#3A243B",
        bubble_hex="#5C366B",
        pebble_hex="#3F3B47",
        grass_hex="#4A542F",
        inner_roughness=0.22,
        inner_specular=0.65,
        inner_emission_hex="#4B1D5C",
        inner_emission_strength=0.22,
        bubble_emission_hex="#7C3AED",
        bubble_emission_strength=0.45,
    )


if __name__ == "__main__":
    main()
