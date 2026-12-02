"""
Lumina: Meadow's Edge — Procedural Low-Poly Warden Generator for Blender (4.x / 5.x)
Builds a Stylized Low-Poly (Flat Shading) Isometric ARPG hero character:
  - Total height: 1.70m, T-Pose, facing -Y, Origin at (0, 0, 0) under soles of feet
  - Clean hierarchy under Empty root "Player_Warden" + "WeaponSocket_R" at right hand
  - Principled BSDF materials (Roughness = 0.85, warm glowing eyes Emission = 3.0)
  - Applies All Transforms to all meshes and exports glTF Binary (.glb) to:
      public/models/player_warden.glb
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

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
    """Remove all default objects, meshes, materials, cameras, and lights."""
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    for block in list(bpy.data.meshes):
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for block in list(bpy.data.materials):
        if block.users == 0:
            bpy.data.materials.remove(block)
    for block in list(bpy.data.cameras):
        if block.users == 0:
            bpy.data.cameras.remove(block)
    for block in list(bpy.data.lights):
        if block.users == 0:
            bpy.data.lights.remove(block)


def create_material(
    name: str,
    hex_color: str,
    roughness: float = 0.85,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metallic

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


def add_cone(
    name: str,
    vertices: int,
    radius1: float,
    radius2: float,
    depth: float,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    scale=(1.0, 1.0, 1.0),
    mat=None,
):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    if mat:
        assign_material(obj, mat)
    set_flat_shading(obj)
    return obj


def add_box(
    name: str,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    scale=(1.0, 1.0, 1.0),
    mat=None,
):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    if mat:
        assign_material(obj, mat)
    set_flat_shading(obj)
    return obj


def add_icosphere(
    name: str,
    subdivisions: int = 1,
    radius: float = 0.1,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    scale=(1.0, 1.0, 1.0),
    mat=None,
):
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=subdivisions,
        radius=radius,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    if mat:
        assign_material(obj, mat)
    set_flat_shading(obj)
    return obj


def join_objects(objs, target_name: str):
    """Apply transforms on parts, join into a single clean mesh, preserve flat shading & materials."""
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
    set_flat_shading(joined)
    return joined


def create_sculpted_hood(name: str, mat):
    """
    Create a crisp stylized low-poly deep Warden hood facing -Y.
    Wraps over the dark face (z: 1.24 -> 1.70m) with a sharp brow peak and trailing back tail.
    """
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()

    # Build a lofted 4-ring octagonal cowl from front opening (-Y) to pointed back tip (+Y)
    # Ring 0: Front hood rim (wide opening framing face at y ~ -0.175)
    # Ring 1: Mid-front crown (peaks at exact z = 1.700m!)
    # Ring 2: Back of head
    # Ring 3: Trailing low-poly hood tail (+Y)
    rings = [
        # (center_y, center_z, rx, rz_top, rz_bot)
        (-0.178, 1.445, 0.175, 0.215, 0.165),  # Front rim framing face
        (-0.045, 1.465, 0.205, 0.235, 0.195),  # Crown peak (1.465 + 0.235 = 1.700m!)
        (0.115, 1.445, 0.185, 0.210, 0.180),   # Back skull
        (0.245, 1.405, 0.085, 0.105, 0.095),   # Hood taper
    ]
    sides = 8
    ring_verts = []

    for r_idx, (cy, cz, rx, rz_top, rz_bot) in enumerate(rings):
        verts = []
        for s in range(sides):
            ang = (s / sides) * math.pi * 2.0 + math.pi / 8.0
            ca = math.cos(ang)
            sa = math.sin(ang)
            x = ca * rx
            z = cz + (sa * rz_top if sa >= 0 else sa * rz_bot)
            # Pull top-front brow slightly forward over the eyes for dramatic RPG silhouette
            y = cy - (0.042 if (r_idx == 0 and sa > 0.5) else 0.0)
            verts.append(bm.verts.new((x, y, z)))
        ring_verts.append(verts)

    # Connect rings into quad facets
    for r_idx in range(len(ring_verts) - 1):
        r0 = ring_verts[r_idx]
        r1 = ring_verts[r_idx + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    # Close pointed hood tail at +Y
    tip = bm.verts.new((0.0, 0.315, 1.365))
    last_ring = ring_verts[-1]
    for s in range(sides):
        sn = (s + 1) % sides
        bm.faces.new((last_ring[s], last_ring[sn], tip))

    # Add inner thickness rim at front opening so hood never looks paper-thin from front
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

    assign_material(obj, mat)
    set_flat_shading(obj)
    return obj


# ---------------------------------------------------------------------------
# Build Warden Character
# ---------------------------------------------------------------------------

def build_warden():
    clear_scene()

    # Create Principled BSDF materials (all Roughness = 0.85)
    mat_crimson = create_material("Mat_Cloak_Crimson", "#B83227", roughness=0.85)
    mat_gold = create_material("Mat_Trim_GoldBronze", "#D4AF37", roughness=0.85, metallic=0.25)
    mat_belt = create_material("Mat_Belt_Brown", "#795548", roughness=0.85)
    mat_face_dark = create_material("Mat_Face_Shadow", "#1A1A24", roughness=0.85)
    mat_eye_glow = create_material(
        "Mat_Eye_WarmGlow",
        "#FFF5D6",
        roughness=0.85,
        emission_hex="#FFF5D6",
        emission_strength=3.0,
    )
    mat_leather = create_material("Mat_Leather_Dark", "#2C1E1A", roughness=0.85)

    # 1. Root Empty "Player_Warden" at (0, 0, 0) under soles of feet
    root = bpy.data.objects.new("Player_Warden", None)
    root.empty_display_type = "ARROWS"
    root.empty_display_size = 0.35
    root.location = (0.0, 0.0, 0.0)
    bpy.context.collection.objects.link(root)

    # -----------------------------------------------------------------------
    # 2. Body & Cloak (z: 0.30 -> 1.26)
    # -----------------------------------------------------------------------
    cloak_parts = []

    # Lower flared skirt frustum (crimson #B83227)
    cloak_parts.append(
        add_cone(
            "Cloak_Skirt",
            vertices=8,
            radius1=0.395,
            radius2=0.225,
            depth=0.52,
            location=(0.0, 0.01, 0.62),
            rotation=(0.0, 0.0, math.pi / 8.0),
            scale=(1.02, 0.92, 1.0),
            mat=mat_crimson,
        )
    )

    # Golden-bronze bottom hem trim (#D4AF37)
    cloak_parts.append(
        add_cone(
            "Cloak_Hem_Gold",
            vertices=8,
            radius1=0.415,
            radius2=0.392,
            depth=0.075,
            location=(0.0, 0.01, 0.338),
            rotation=(0.0, 0.0, math.pi / 8.0),
            scale=(1.02, 0.92, 1.0),
            mat=mat_gold,
        )
    )

    # Upper chest tunic frustum (crimson #B83227)
    cloak_parts.append(
        add_cone(
            "Torso_Upper",
            vertices=8,
            radius1=0.215,
            radius2=0.255,
            depth=0.38,
            location=(0.0, 0.0, 1.06),
            rotation=(0.0, 0.0, math.pi / 8.0),
            scale=(1.06, 0.84, 1.0),
            mat=mat_crimson,
        )
    )

    # Layered shoulder capelet / mantle (crimson #B83227)
    cloak_parts.append(
        add_cone(
            "Shoulder_Mantle",
            vertices=8,
            radius1=0.315,
            radius2=0.195,
            depth=0.19,
            location=(0.0, 0.015, 1.185),
            rotation=(0.0, 0.0, math.pi / 8.0),
            scale=(1.08, 0.88, 1.0),
            mat=mat_crimson,
        )
    )

    # Back trailing low-poly cape panel (+Y side)
    cloak_parts.append(
        add_cone(
            "Back_Cape_Panel",
            vertices=4,
            radius1=0.31,
            radius2=0.18,
            depth=0.86,
            location=(0.0, 0.21, 0.77),
            rotation=(math.radians(11.0), 0.0, math.pi / 4.0),
            scale=(1.12, 0.22, 1.0),
            mat=mat_crimson,
        )
    )

    # Brown leather waist belt (#795548)
    cloak_parts.append(
        add_cone(
            "Waist_Belt",
            vertices=8,
            radius1=0.238,
            radius2=0.232,
            depth=0.095,
            location=(0.0, 0.005, 0.885),
            rotation=(0.0, 0.0, math.pi / 8.0),
            scale=(1.04, 0.88, 1.0),
            mat=mat_belt,
        )
    )

    # Golden-bronze front belt buckle + chest clasp (#D4AF37) facing -Y
    cloak_parts.append(
        add_box(
            "Belt_Buckle_Gold",
            location=(0.0, -0.205, 0.885),
            scale=(0.095, 0.045, 0.11),
            mat=mat_gold,
        )
    )
    cloak_parts.append(
        add_icosphere(
            "Chest_Clasp_Gold",
            subdivisions=1,
            radius=0.042,
            location=(0.0, -0.225, 1.185),
            scale=(1.1, 0.55, 1.1),
            mat=mat_gold,
        )
    )

    body_cloak_obj = join_objects(cloak_parts, "Body_Cloak")

    # -----------------------------------------------------------------------
    # 3. Head, Deep Hood & Glowing Warm-White Eyes (z: 1.24 -> 1.700m)
    # -----------------------------------------------------------------------
    head_parts = []

    # Deep low-poly crimson hood (#B83227) peaking at z = 1.700m
    head_parts.append(create_sculpted_hood("Warden_Hood", mat_crimson))

    # Scarf collar wrapping neck/lower face (#B83227)
    head_parts.append(
        add_cone(
            "Neck_Scarf",
            vertices=8,
            radius1=0.215,
            radius2=0.185,
            depth=0.13,
            location=(0.0, 0.0, 1.285),
            rotation=(0.0, 0.0, math.pi / 8.0),
            scale=(1.02, 0.96, 1.0),
            mat=mat_crimson,
        )
    )

    # Shadowed dark inner face (#1A1A24)
    head_parts.append(
        add_icosphere(
            "Inner_Face_Dark",
            subdivisions=1,
            radius=0.145,
            location=(0.0, -0.025, 1.445),
            scale=(0.94, 0.92, 1.06),
            mat=mat_face_dark,
        )
    )

    # Two warm-white glowing flat-spherical eyes (#FFF5D6, Emission = 3.0) facing -Y
    for side_label, sx in (("R", -0.052), ("L", 0.052)):
        head_parts.append(
            add_icosphere(
                f"Eye_{side_label}",
                subdivisions=1,
                radius=0.026,
                location=(sx, -0.148, 1.452),
                rotation=(0.0, math.radians(-10.0 if sx < 0 else 10.0), 0.0),
                scale=(1.15, 0.42, 0.68),
                mat=mat_eye_glow,
            )
        )

    head_hood_obj = join_objects(head_parts, "Head_Hood")

    # -----------------------------------------------------------------------
    # 4. Arms in Horizontal T-Pose & Gloves with Folded Cuffs (#2C1E1A)
    #    Facing -Y => Right Arm is -X, Left Arm is +X
    # -----------------------------------------------------------------------
    arm_parts = []
    arm_z = 1.145

    for side_label, sign in (("R", -1.0), ("L", 1.0)):
        # Crimson upper sleeve (shoulder -> elbow)
        arm_parts.append(
            add_cone(
                f"Sleeve_{side_label}",
                vertices=7,
                radius1=0.095,
                radius2=0.072,
                depth=0.25,
                location=(sign * 0.34, 0.0, arm_z),
                rotation=(0.0, sign * math.pi / 2.0, 0.0),
                mat=mat_crimson,
            )
        )

        # Flared folded leather gauntlet cuff (cổ bẻ nhẹ) (#2C1E1A)
        arm_parts.append(
            add_cone(
                f"Glove_Cuff_{side_label}",
                vertices=7,
                radius1=0.094,
                radius2=0.074,
                depth=0.085,
                location=(sign * 0.495, 0.0, arm_z),
                rotation=(0.0, sign * math.pi / 2.0, 0.0),
                mat=mat_leather,
            )
        )

        # Lower forearm gauntlet (#2C1E1A)
        arm_parts.append(
            add_cone(
                f"Forearm_Glove_{side_label}",
                vertices=7,
                radius1=0.068,
                radius2=0.056,
                depth=0.16,
                location=(sign * 0.60, 0.0, arm_z),
                rotation=(0.0, sign * math.pi / 2.0, 0.0),
                mat=mat_leather,
            )
        )

        # Stylized low-poly gloved hand (#2C1E1A)
        arm_parts.append(
            add_box(
                f"Hand_{side_label}",
                location=(sign * 0.725, -0.008, arm_z),
                scale=(0.12, 0.085, 0.062),
                mat=mat_leather,
            )
        )

        # Subtle thumb facing -Y
        arm_parts.append(
            add_box(
                f"Thumb_{side_label}",
                location=(sign * 0.695, -0.058, arm_z - 0.01),
                rotation=(0.0, 0.0, sign * math.radians(-22.0)),
                scale=(0.055, 0.036, 0.036),
                mat=mat_leather,
            )
        )

    arms_gloves_obj = join_objects(arm_parts, "Arms_Gloves")

    # -----------------------------------------------------------------------
    # 5. Legs & Leather Boots with Folded Cuffs (#2C1E1A), soles flush at z = 0.0
    # -----------------------------------------------------------------------
    leg_parts = []

    for side_label, sx in (("R", -0.135), ("L", 0.135)):
        # Upper trouser leg tucked under cloak
        leg_parts.append(
            add_cone(
                f"Leg_Upper_{side_label}",
                vertices=7,
                radius1=0.082,
                radius2=0.095,
                depth=0.26,
                location=(sx, 0.01, 0.45),
                mat=mat_leather,
            )
        )

        # Flared folded boot cuff (cổ bẻ nhẹ) (#2C1E1A)
        leg_parts.append(
            add_cone(
                f"Boot_Cuff_{side_label}",
                vertices=7,
                radius1=0.086,
                radius2=0.106,
                depth=0.085,
                location=(sx, 0.005, 0.305),
                mat=mat_leather,
            )
        )

        # Boot shin shaft
        leg_parts.append(
            add_cone(
                f"Boot_Shaft_{side_label}",
                vertices=7,
                radius1=0.082,
                radius2=0.076,
                depth=0.18,
                location=(sx, 0.005, 0.175),
                mat=mat_leather,
            )
        )

        # Boot foot + toe pointing toward -Y (bottom sits strictly at z = 0.000)
        leg_parts.append(
            add_box(
                f"Boot_Foot_{side_label}",
                location=(sx, -0.042, 0.052),
                scale=(0.135, 0.245, 0.104),
                mat=mat_leather,
            )
        )
        # Beveled front toe cap pointing -Y
        leg_parts.append(
            add_cone(
                f"Boot_Toe_{side_label}",
                vertices=4,
                radius1=0.072,
                radius2=0.036,
                depth=0.075,
                location=(sx, -0.172, 0.038),
                rotation=(math.pi / 2.0, 0.0, math.pi / 4.0),
                scale=(1.15, 0.72, 1.0),
                mat=mat_leather,
            )
        )

    legs_boots_obj = join_objects(leg_parts, "Legs_Boots")

    # -----------------------------------------------------------------------
    # 6. Normalize Exact Height to 1.700m & Soles strictly at z = 0.000
    # -----------------------------------------------------------------------
    mesh_objs = [body_cloak_obj, head_hood_obj, arms_gloves_obj, legs_boots_obj]

    # Measure combined world bounding box
    min_z = float("inf")
    max_z = float("-inf")
    for obj in mesh_objs:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_z = min(min_z, wc.z)
            max_z = max(max_z, wc.z)

    current_height = max_z - min_z
    scale_factor = 1.70 / current_height if current_height > 0 else 1.0

    # Shift to z = 0 and scale precisely to 1.700m, then Apply All Transforms!
    for obj in mesh_objs:
        for v in obj.data.vertices:
            v.co.z = (v.co.z - min_z) * scale_factor
            v.co.x *= scale_factor
            v.co.y *= scale_factor
        obj.data.update()

    # Apply All Transforms (Location, Rotation, Scale) cleanly on all meshes
    bpy.ops.object.select_all(action="DESELECT")
    for obj in mesh_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # -----------------------------------------------------------------------
    # 7. Attach "WeaponSocket_R" Empty at Right Hand Tip (-X side)
    # -----------------------------------------------------------------------
    socket_r = bpy.data.objects.new("WeaponSocket_R", None)
    socket_r.empty_display_type = "PLAIN_AXES"
    socket_r.empty_display_size = 0.14
    socket_r.location = (
        -0.75 * scale_factor,
        -0.015 * scale_factor,
        (arm_z - min_z) * scale_factor,
    )
    bpy.context.collection.objects.link(socket_r)

    # Parent everything cleanly under "Player_Warden"
    for child in [*mesh_objs, socket_r]:
        child.parent = root
        child.matrix_parent_inverse = Matrix.Identity(4)

    # Final verification printout
    final_min_z = float("inf")
    final_max_z = float("-inf")
    total_polys = 0
    for obj in mesh_objs:
        total_polys += len(obj.data.polygons)
        for v in obj.data.vertices:
            wc = obj.matrix_world @ v.co
            final_min_z = min(final_min_z, wc.z)
            final_max_z = max(final_max_z, wc.z)

    print(
        f"[Warden Builder] Height: {final_max_z - final_min_z:.4f}m "
        f"(z: {final_min_z:.4f} -> {final_max_z:.4f}), "
        f"Total Faces: {total_polys}, "
        f"WeaponSocket_R: {tuple(round(c, 4) for c in socket_r.location)}"
    )

    # -----------------------------------------------------------------------
    # 8. Export glTF Binary (.glb) to public/models/player_warden.glb
    # -----------------------------------------------------------------------
    project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = os.path.join(project_root, "public", "models")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "player_warden.glb")

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"[Warden Builder] Exported successfully to: {out_path}")


if __name__ == "__main__":
    build_warden()
