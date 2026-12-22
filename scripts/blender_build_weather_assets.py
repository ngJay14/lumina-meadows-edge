"""
Lumina: Meadow's Edge — 9 Stylized 3D Weather Particle & Footprint Sample Assets (Blender Headless)
Generates sample .glb models into public/models/weather/ so every 3D weather effect has a
downloadable, inspectable, Blender-editable 3D asset following the exact project asset rules:
  Particles:
    1. weather_snowflake.glb      (6-pointed faceted ice crystal)
    2. weather_raindrop.glb       (elongated aerodynamic rain streak)
    3. weather_sand_gust.glb      (swirling desert sand grain / dust wisp cluster)
    4. weather_sakura_petal.glb   (curved stylized cherry blossom petal)
    5. weather_autumn_leaf.glb    (stylized 3-lobe autumn maple leaf)
    6. weather_spore_mote.glb     (luminescent faceted fungal spore)
  Ground Footprints (flat on Y=0.02, toe pointing +Z):
    7. weather_footprint_snow.glb (recessed snowy boot print)
    8. weather_footprint_sand.glb (rimmed desert sand boot print)
    9. weather_footprint_wet.glb  (damp rain/mud boot print)
"""

import math
import os
import bpy
from mathutils import Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "weather")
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


def make_mat(name, hex_color, roughness=0.4, emission_hex=None, emission_strength=0.0, alpha=1.0, double_sided=True):
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hex_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Alpha" in bsdf.inputs and alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = not double_sided
    if emission_hex and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def join_objects(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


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
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[WeatherGLB] {filename:28s} | {size_kb:5.1f} KB")


def build_snowflake():
    clear_scene()
    m = make_mat("Mat_Snowflake", "#F0F9FF", roughness=0.25, emission_hex="#BAE6FD", emission_strength=0.6)
    parts = []
    for i in range(3):
        ang = (i / 3.0) * math.pi
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0), rotation=(0, 0, ang))
        o = bpy.context.active_object
        o.scale = (0.34, 0.055, 0.04)
        bpy.ops.object.transform_apply(scale=True)
        set_mat(o, m)
        parts.append(o)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.08, location=(0, 0, 0))
    c = bpy.context.active_object
    set_mat(c, m)
    parts.append(c)
    join_objects(parts, "Weather_Snowflake")
    export_glb("weather_snowflake.glb")


def build_raindrop():
    clear_scene()
    m = make_mat("Mat_Raindrop", "#BAE6FD", roughness=0.12, emission_hex="#7DD3FC", emission_strength=0.35, alpha=0.72)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.022, radius2=0.004, depth=0.72, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = "Weather_Raindrop"
    set_mat(o, m)
    export_glb("weather_raindrop.glb")


def build_sand_gust():
    clear_scene()
    m = make_mat("Mat_SandGust", "#D99A6C", roughness=0.85, alpha=0.78)
    parts = []
    offsets = [(0, 0, 0, 0.14), (0.14, 0.04, 0.02, 0.10), (-0.13, -0.05, -0.02, 0.09)]
    for x, y, z, r in offsets:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=(x, y, z))
        o = bpy.context.active_object
        o.scale = (2.1, 0.7, 0.5)
        bpy.ops.object.transform_apply(scale=True)
        set_mat(o, m)
        parts.append(o)
    join_objects(parts, "Weather_SandGust")
    export_glb("weather_sand_gust.glb")


def build_sakura_petal():
    clear_scene()
    m = make_mat("Mat_SakuraPetal", "#F9A8D4", roughness=0.45, emission_hex="#FBCFE8", emission_strength=0.4)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.14, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = "Weather_SakuraPetal"
    o.scale = (1.35, 0.85, 0.14)
    bpy.ops.object.transform_apply(scale=True)
    # Gentle natural curl
    for v in o.data.vertices:
        v.co.z += (v.co.x * v.co.x) * 1.4
    o.data.update()
    set_mat(o, m)
    export_glb("weather_sakura_petal.glb")


def build_autumn_leaf():
    clear_scene()
    m = make_mat("Mat_AutumnLeaf", "#EA580C", roughness=0.62, emission_hex="#F97316", emission_strength=0.25)
    parts = []
    lobes = [(0, 0.06, 0, (0.16, 0.24, 0.02), 0), (-0.11, -0.02, 0, (0.14, 0.18, 0.02), 0.7), (0.11, -0.02, 0, (0.14, 0.18, 0.02), -0.7)]
    for x, y, z, sc, rz in lobes:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1.0, location=(x, y, z), rotation=(0, 0, rz))
        o = bpy.context.active_object
        o.scale = sc
        bpy.ops.object.transform_apply(scale=True)
        set_mat(o, m)
        parts.append(o)
    join_objects(parts, "Weather_AutumnLeaf")
    export_glb("weather_autumn_leaf.glb")


def build_spore_mote():
    clear_scene()
    m = make_mat("Mat_SporeMote", "#A78BFA", roughness=0.25, emission_hex="#8B5CF6", emission_strength=1.8)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.10, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = "Weather_SporeMote"
    set_mat(o, m)
    export_glb("weather_spore_mote.glb")


def build_footprint(filename, name, main_hex, rim_hex, roughness=0.88, alpha=0.82):
    clear_scene()
    m_sole = make_mat(f"Mat_{name}_Sole", main_hex, roughness=roughness, alpha=alpha)
    m_rim = make_mat(f"Mat_{name}_Rim", rim_hex, roughness=roughness, alpha=alpha * 0.75)

    parts = []
    # Front sole oval (pointing -Y in Blender -> +Z in glTF Y-up)
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.14, depth=0.025, location=(0, -0.08, 0.015))
    sole = bpy.context.active_object
    sole.scale = (0.88, 1.32, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    set_mat(sole, m_sole)
    parts.append(sole)

    # Heel oval
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.105, depth=0.025, location=(0, 0.14, 0.015))
    heel = bpy.context.active_object
    heel.scale = (0.85, 0.95, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    set_mat(heel, m_sole)
    parts.append(heel)

    # Subtle outer rim impression
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.175, depth=0.012, location=(0, -0.02, 0.008))
    rim = bpy.context.active_object
    rim.scale = (0.95, 1.65, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    set_mat(rim, m_rim)
    parts.append(rim)

    join_objects(parts, name)
    export_glb(filename)


if __name__ == "__main__":
    build_snowflake()
    build_raindrop()
    build_sand_gust()
    build_sakura_petal()
    build_autumn_leaf()
    build_spore_mote()
    build_footprint("weather_footprint_snow.glb", "Weather_Footprint_Snow", "#94B3C9", "#CBDCE8", roughness=0.78, alpha=0.82)
    build_footprint("weather_footprint_sand.glb", "Weather_Footprint_Sand", "#8A4223", "#B55F3C", roughness=0.92, alpha=0.80)
    build_footprint("weather_footprint_wet.glb", "Weather_Footprint_Wet", "#2D3E42", "#475E63", roughness=0.35, alpha=0.68)
    print("[WeatherGLB] All 9 weather 3D particle & footprint sample GLBs exported successfully!")
