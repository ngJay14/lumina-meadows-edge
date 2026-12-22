"""
Lumina: Meadow's Edge — Class-Specific Low-Poly Weapon Arsenal Builder (Blender 5.x)
Generates 16 stylized flat-shaded low-poly weapons into public/models/ (grip at origin 0,0,0,
blade/barrel/head extending along +Z in glTF / +Z in Blender, Y-up export):

Swordsman (Shields + Frost Sword):
  1. weapon_oak_buckler.glb         (SHIELD, Common)
  2. weapon_aegis_kite_shield.glb   (SHIELD, Epic)
  3. weapon_frostbrand_blade.glb    (SWORD, Rare)

Ranger (Bows + Crossbows):
  4. weapon_windrunner_bow.glb      (BOW, Rare)
  5. weapon_scout_crossbow.glb      (CROSSBOW, Common)
  6. weapon_astral_repeater.glb     (CROSSBOW, Legendary)

Rogue (Daggers + Throwing):
  7. weapon_iron_fang_dagger.glb    (DAGGER, Common)
  8. weapon_venom_stiletto.glb      (DAGGER, Rare)
  9. weapon_bloodmoon_twinblade.glb (DAGGER, Legendary)
 10. weapon_shadow_kunai.glb        (THROWING, Common)
 11. weapon_eclipse_shuriken.glb    (THROWING, Epic)

Mage (Staffs + Orbs + Grimoire):
 12. weapon_oak_staff.glb           (STAFF, Common)
 13. weapon_frost_scepter.glb       (STAFF, Rare)
 14. weapon_astral_archstaff.glb    (STAFF, Legendary)
 15. weapon_lumina_orb.glb          (ORB, Common)
 16. weapon_ashfall_grimoire.glb    (GRIMOIRE, Epic)

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender_build_weapons_arsenal.py
"""

import math
import os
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
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.actions, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            try:
                coll.remove(block)
            except Exception:
                pass


def make_mat(
    name: str,
    hex_color: str,
    roughness: float = 0.62,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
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
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_flat(obj):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = False


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.0):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_cyl(name, r1, r2, depth, segs=6, loc=(0, 0, 0), rot=(0, 0, 0), mat=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_icosphere(name, radius, subdiv=1, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), mat=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=radius)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def add_blade(name, z0, z1, base_w, mid_w, thick, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, curve_x=0.0):
    """Crisp diamond-section low-poly blade from z0 to z1."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    zm = z0 + (z1 - z0) * 0.76
    r0 = [
        bm.verts.new((0, -thick * 0.5, z0)),
        bm.verts.new((base_w * 0.5, 0, z0)),
        bm.verts.new((0, thick * 0.5, z0)),
        bm.verts.new((-base_w * 0.5, 0, z0)),
    ]
    rm = [
        bm.verts.new((curve_x * 0.45, -thick * 0.42, zm)),
        bm.verts.new((mid_w * 0.5 + curve_x * 0.45, 0, zm)),
        bm.verts.new((curve_x * 0.45, thick * 0.42, zm)),
        bm.verts.new((-mid_w * 0.5 + curve_x * 0.45, 0, zm)),
    ]
    tip = bm.verts.new((curve_x, 0, z1))
    bm.faces.new([r0[3], r0[2], r0[1], r0[0]])
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new([r0[i], r0[ni], rm[ni], rm[i]])
        bm.faces.new([rm[i], rm[ni], tip])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    set_flat(obj)
    return obj


def export_glb(filename: str):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_texcoords=False,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"  [OK] {filename:34s} {size_kb:6.1f} KB")


# =============================================================================
# SWORDSMAN WEAPONS (SHIELDS + FROST SWORD)
# =============================================================================

def build_oak_buckler():
    clear_scene()
    wood = make_mat("OakWood", "#8b5a2b", roughness=0.82)
    wood_dark = make_mat("OakDark", "#5c3a1e", roughness=0.85)
    iron = make_mat("IronRim", "#64748b", roughness=0.45, metallic=0.78)
    brass = make_mat("BrassBoss", "#d97706", roughness=0.35, metallic=0.85)

    # Round 8-sided buckler facing +Z, grip behind at origin
    add_cyl("ShieldBody", 0.34, 0.32, 0.055, segs=8, loc=(0, 0, 0.06), mat=wood)
    add_cyl("ShieldRim", 0.37, 0.37, 0.035, segs=8, loc=(0, 0, 0.065), mat=iron)
    add_box("PlankBandH", (0.64, 0.075, 0.062), loc=(0, 0, 0.065), mat=wood_dark)
    add_box("PlankBandV", (0.075, 0.64, 0.062), loc=(0, 0, 0.065), mat=wood_dark)
    add_icosphere("CenterBoss", 0.11, subdiv=1, scale=(1, 1, 0.55), loc=(0, 0, 0.095), mat=brass)
    add_box("GripBar", (0.04, 0.18, 0.03), loc=(0, 0, 0.01), mat=wood_dark)
    export_glb("weapon_oak_buckler.glb")


def build_aegis_kite_shield():
    clear_scene()
    steel = make_mat("AegisSteel", "#e2e8f0", roughness=0.32, metallic=0.85)
    royal = make_mat("AegisBlue", "#1d4ed8", roughness=0.52, metallic=0.25)
    gold = make_mat("AegisGold", "#f59e0b", roughness=0.28, metallic=0.92)
    glow = make_mat("AegisCore", "#38bdf8", roughness=0.2, emission_hex="#38bdf8", emission_strength=2.8)

    # Sculpted kite shield prism
    mesh = bpy.data.meshes.new("KitePlate")
    bm = bmesh.new()
    pts = [
        (0.0, 0.44),
        (0.32, 0.36),
        (0.34, 0.06),
        (0.18, -0.28),
        (0.0, -0.48),
        (-0.18, -0.28),
        (-0.34, 0.06),
        (-0.32, 0.36),
    ]
    front = [bm.verts.new((x, y, 0.10)) for x, y in pts]
    back = [bm.verts.new((x * 0.92, y * 0.92, 0.04)) for x, y in pts]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(len(pts)):
        ni = (i + 1) % len(pts)
        bm.faces.new([front[i], back[i], back[ni], front[ni]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("KitePlate", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(royal)
    set_flat(obj)

    # Outer gold trim & cross crest
    add_box("CrestV", (0.075, 0.72, 0.03), loc=(0, 0.0, 0.11), mat=gold)
    add_box("CrestH", (0.50, 0.075, 0.03), loc=(0, 0.14, 0.11), mat=gold)
    add_box("TopCrown", (0.62, 0.07, 0.06), loc=(0, 0.38, 0.08), mat=steel)
    add_icosphere("LuminaGem", 0.095, subdiv=1, scale=(0.9, 1.25, 0.55), loc=(0, 0.14, 0.13), mat=glow)
    add_box("GripBar", (0.04, 0.22, 0.035), loc=(0, 0.0, 0.01), mat=steel)
    export_glb("weapon_aegis_kite_shield.glb")


def build_frostbrand_blade():
    clear_scene()
    grip = make_mat("FrostGrip", "#1e3a5f", roughness=0.78)
    silver = make_mat("FrostSilver", "#cbd5e1", roughness=0.28, metallic=0.88)
    ice = make_mat("FrostCrystal", "#38bdf8", roughness=0.2, metallic=0.25, emission_hex="#38bdf8", emission_strength=1.8)
    ice_tip = make_mat("FrostCore", "#e0f2fe", roughness=0.18, emission_hex="#7dd3fc", emission_strength=2.6)

    add_cyl("Grip", 0.026, 0.028, 0.24, segs=6, loc=(0, 0, -0.02), mat=grip)
    add_icosphere("Pommel", 0.048, subdiv=1, loc=(0, 0, -0.15), mat=ice)
    add_box("Crossguard", (0.30, 0.045, 0.055), loc=(0, 0, 0.12), mat=silver, bevel=0.01)
    add_blade("GuardWingL", 0.11, 0.24, 0.05, 0.03, 0.025, loc=(-0.14, 0, 0), rot=(0, -0.35, 0), mat=ice)
    add_blade("GuardWingR", 0.11, 0.24, 0.05, 0.03, 0.025, loc=(0.14, 0, 0), rot=(0, 0.35, 0), mat=ice)
    add_blade("MainBlade", 0.14, 1.08, 0.115, 0.095, 0.036, mat=silver)
    add_blade("IceEdgeCore", 0.18, 0.96, 0.055, 0.035, 0.044, mat=ice_tip)
    export_glb("weapon_frostbrand_blade.glb")


# =============================================================================
# RANGER WEAPONS (BOWS + CROSSBOWS)
# =============================================================================

def build_windrunner_bow():
    clear_scene()
    wood = make_mat("WindWood", "#15803d", roughness=0.65)
    trim = make_mat("WindGold", "#facc15", roughness=0.35, metallic=0.82)
    glow = make_mat("WindGem", "#4ade80", roughness=0.2, emission_hex="#4ade80", emission_strength=2.2)
    string = make_mat("BowString", "#e2e8f0", roughness=0.5)

    # Bow oriented upright along Y, aiming along +Z
    add_cyl("Grip", 0.028, 0.028, 0.22, segs=6, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), mat=trim)
    for sign in (-1, 1):
        add_box(f"LimbInner_{sign}", (0.04, 0.34, 0.055), loc=(0, sign * 0.24, 0.05), rot=(sign * -0.28, 0, 0), mat=wood)
        add_box(f"LimbOuter_{sign}", (0.032, 0.34, 0.042), loc=(0, sign * 0.50, -0.02), rot=(sign * 0.38, 0, 0), mat=wood)
        add_cyl(f"TipCap_{sign}", 0.028, 0.012, 0.10, segs=5, loc=(0, sign * 0.65, -0.10), rot=(math.pi / 2 - sign * 0.5, 0, 0), mat=trim)
    add_icosphere("WindGem", 0.048, subdiv=1, loc=(0, 0, 0.07), mat=glow)
    add_cyl("String", 0.007, 0.007, 1.24, segs=4, loc=(0, 0, -0.10), rot=(math.pi / 2, 0, 0), mat=string)
    export_glb("weapon_windrunner_bow.glb")


def build_scout_crossbow():
    clear_scene()
    wood = make_mat("XbowWood", "#7c4a22", roughness=0.78)
    steel = make_mat("XbowSteel", "#94a3b8", roughness=0.38, metallic=0.82)
    leather = make_mat("XbowLeather", "#451a03", roughness=0.85)
    bolt_tip = make_mat("BoltTip", "#e2e8f0", roughness=0.3, metallic=0.9)

    add_box("Stock", (0.065, 0.08, 0.58), loc=(0, 0.02, 0.18), mat=wood, bevel=0.008)
    add_box("Grip", (0.05, 0.16, 0.065), loc=(0, -0.07, -0.02), rot=(0.25, 0, 0), mat=leather)
    add_box("Rail", (0.04, 0.025, 0.44), loc=(0, 0.07, 0.24), mat=steel)
    add_box("ProdL", (0.34, 0.032, 0.045), loc=(-0.18, 0.04, 0.38), rot=(0, 0, -0.35), mat=steel)
    add_box("ProdR", (0.34, 0.032, 0.045), loc=(0.18, 0.04, 0.38), rot=(0, 0, 0.35), mat=steel)
    add_cyl("StringL", 0.006, 0.006, 0.36, segs=4, loc=(-0.16, 0.065, 0.25), rot=(0, math.pi / 2, 0.42), mat=bolt_tip)
    add_cyl("StringR", 0.006, 0.006, 0.36, segs=4, loc=(0.16, 0.065, 0.25), rot=(0, math.pi / 2, -0.42), mat=bolt_tip)
    add_cyl("LoadedBolt", 0.012, 0.006, 0.42, segs=5, loc=(0, 0.085, 0.34), mat=bolt_tip)
    export_glb("weapon_scout_crossbow.glb")


def build_astral_repeater():
    clear_scene()
    body = make_mat("AstralBody", "#312e81", roughness=0.42, metallic=0.45)
    gold = make_mat("AstralGold", "#f59e0b", roughness=0.25, metallic=0.92)
    crystal = make_mat("AstralCrystal", "#c084fc", roughness=0.18, emission_hex="#c084fc", emission_strength=2.8)
    cyan = make_mat("AstralBolt", "#38bdf8", roughness=0.2, emission_hex="#38bdf8", emission_strength=2.5)

    add_box("MainFrame", (0.08, 0.10, 0.66), loc=(0, 0.02, 0.20), mat=body, bevel=0.01)
    add_box("Grip", (0.055, 0.17, 0.07), loc=(0, -0.08, -0.02), rot=(0.24, 0, 0), mat=gold)
    add_box("Magazine", (0.07, 0.11, 0.22), loc=(0, 0.11, 0.14), mat=gold, bevel=0.01)
    # Twin celestial bow limbs
    for sign in (-1, 1):
        add_box(f"WingMain_{sign}", (0.38, 0.036, 0.055), loc=(sign * 0.21, 0.04, 0.42), rot=(0, 0, sign * 0.38), mat=gold)
        add_blade(f"WingCrystal_{sign}", 0.0, 0.24, 0.045, 0.025, 0.02, loc=(sign * 0.36, 0.04, 0.36), rot=(0, sign * 0.6, 0), mat=crystal)
    add_icosphere("CoreOrb", 0.065, subdiv=1, loc=(0, 0.11, 0.28), mat=crystal)
    add_cyl("EnergyBolt", 0.016, 0.005, 0.48, segs=5, loc=(0, 0.08, 0.44), mat=cyan)
    export_glb("weapon_astral_repeater.glb")


# =============================================================================
# ROGUE WEAPONS (DAGGERS + THROWING)
# =============================================================================

def build_iron_fang_dagger():
    clear_scene()
    wrap = make_mat("DaggerWrap", "#334155", roughness=0.85)
    iron = make_mat("DaggerIron", "#cbd5e1", roughness=0.35, metallic=0.85)
    guard = make_mat("DaggerGuard", "#475569", roughness=0.42, metallic=0.78)

    add_cyl("Grip", 0.022, 0.024, 0.18, segs=6, loc=(0, 0, -0.02), mat=wrap)
    add_icosphere("Pommel", 0.032, subdiv=1, loc=(0, 0, -0.12), mat=guard)
    add_box("Guard", (0.16, 0.034, 0.04), loc=(0, 0, 0.08), mat=guard)
    add_blade("Blade", 0.10, 0.56, 0.082, 0.058, 0.026, mat=iron, curve_x=0.035)
    export_glb("weapon_iron_fang_dagger.glb")


def build_venom_stiletto():
    clear_scene()
    grip = make_mat("VenomGrip", "#1e293b", roughness=0.8)
    dark_steel = make_mat("VenomSteel", "#334155", roughness=0.32, metallic=0.85)
    venom = make_mat("VenomGlow", "#22c55e", roughness=0.22, emission_hex="#22c55e", emission_strength=2.5)

    add_cyl("Grip", 0.021, 0.023, 0.19, segs=6, loc=(0, 0, -0.02), mat=grip)
    add_icosphere("PommelGem", 0.036, subdiv=1, loc=(0, 0, -0.13), mat=venom)
    add_box("Guard", (0.18, 0.032, 0.045), loc=(0, 0, 0.08), mat=dark_steel)
    add_blade("Blade", 0.10, 0.64, 0.072, 0.048, 0.024, mat=dark_steel, curve_x=-0.04)
    add_blade("VenomVein", 0.13, 0.58, 0.032, 0.018, 0.030, mat=venom, curve_x=-0.035)
    export_glb("weapon_venom_stiletto.glb")


def build_bloodmoon_twinblade():
    clear_scene()
    obsidian = make_mat("BloodObsidian", "#18181b", roughness=0.35, metallic=0.78)
    gold = make_mat("BloodGold", "#f59e0b", roughness=0.28, metallic=0.9)
    crimson = make_mat("BloodCrimson", "#fb7185", roughness=0.2, emission_hex="#e11d48", emission_strength=3.0)

    add_cyl("Grip", 0.023, 0.023, 0.22, segs=6, loc=(0, 0, 0), mat=obsidian)
    add_box("Guard", (0.22, 0.04, 0.05), loc=(0, 0, 0.10), mat=gold)
    add_icosphere("BloodCore", 0.045, subdiv=1, loc=(0, 0, 0.10), mat=crimson)
    add_blade("MainFang", 0.12, 0.72, 0.095, 0.072, 0.028, mat=obsidian, curve_x=0.08)
    add_blade("CrimsonEdge", 0.16, 0.68, 0.048, 0.030, 0.034, mat=crimson, curve_x=0.085)
    add_blade("BackSpike", -0.10, -0.34, 0.05, 0.025, 0.022, mat=crimson, curve_x=-0.03)
    export_glb("weapon_bloodmoon_twinblade.glb")


def build_shadow_kunai():
    clear_scene()
    steel = make_mat("KunaiSteel", "#94a3b8", roughness=0.35, metallic=0.85)
    wrap = make_mat("KunaiWrap", "#7c3aed", roughness=0.75)
    glow = make_mat("KunaiEdge", "#a855f7", roughness=0.25, emission_hex="#a855f7", emission_strength=1.9)

    add_cyl("Handle", 0.018, 0.018, 0.16, segs=6, loc=(0, 0, -0.02), mat=wrap)
    # Ring pommel built from 4 box segments
    for ang in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        add_box(f"Ring_{ang:.1f}", (0.016, 0.016, 0.055), loc=(math.cos(ang) * 0.035, 0, -0.13 + math.sin(ang) * 0.035), rot=(0, ang, 0), mat=steel)
    add_blade("KunaiHead", 0.06, 0.42, 0.11, 0.08, 0.032, mat=steel)
    add_blade("KunaiGlow", 0.09, 0.36, 0.045, 0.025, 0.038, mat=glow)
    export_glb("weapon_shadow_kunai.glb")


def build_eclipse_shuriken():
    clear_scene()
    dark = make_mat("EclipseDark", "#1e1b4b", roughness=0.3, metallic=0.85)
    gold = make_mat("EclipseGold", "#fbbf24", roughness=0.25, metallic=0.92)
    core = make_mat("EclipseCore", "#f43f5e", roughness=0.2, emission_hex="#f43f5e", emission_strength=2.8)

    add_cyl("Hub", 0.085, 0.085, 0.03, segs=8, loc=(0, 0, 0.12), rot=(math.pi / 2, 0, 0), mat=gold)
    add_icosphere("CenterGem", 0.055, subdiv=1, loc=(0, 0, 0.12), mat=core)
    for i in range(4):
        ang = i * (math.pi / 2)
        dx = math.sin(ang) * 0.07
        dz = math.cos(ang) * 0.07
        add_blade(f"StarBlade_{i}", 0.0, 0.24, 0.085, 0.055, 0.022, loc=(dx, 0, 0.12 + dz), rot=(0, ang, 0), mat=dark, curve_x=0.045)
    export_glb("weapon_eclipse_shuriken.glb")


# =============================================================================
# MAGE WEAPONS (STAFFS + ORB + GRIMOIRE)
# =============================================================================

def build_oak_staff():
    clear_scene()
    wood = make_mat("StaffOak", "#78350f", roughness=0.82)
    gold = make_mat("StaffBand", "#d97706", roughness=0.38, metallic=0.82)
    crystal = make_mat("StaffGem", "#38bdf8", roughness=0.2, emission_hex="#38bdf8", emission_strength=2.4)

    add_cyl("Shaft", 0.028, 0.034, 1.38, segs=6, loc=(0, 0, 0.25), mat=wood)
    add_cyl("CollarTop", 0.046, 0.046, 0.07, segs=6, loc=(0, 0, 0.90), mat=gold)
    add_cyl("CollarBot", 0.036, 0.036, 0.06, segs=6, loc=(0, 0, -0.40), mat=gold)
    # 3-prong wooden cradle holding glowing crystal
    for i in range(3):
        ang = i * (2 * math.pi / 3)
        add_box(f"Prong_{i}", (0.03, 0.03, 0.22), loc=(math.cos(ang) * 0.07, math.sin(ang) * 0.07, 1.02), rot=(math.sin(ang) * 0.25, -math.cos(ang) * 0.25, 0), mat=wood)
    add_icosphere("Crystal", 0.11, subdiv=1, scale=(0.85, 0.85, 1.3), loc=(0, 0, 1.08), mat=crystal)
    export_glb("weapon_oak_staff.glb")


def build_frost_scepter():
    clear_scene()
    silver = make_mat("FrostRod", "#e2e8f0", roughness=0.28, metallic=0.88)
    navy = make_mat("FrostWrap", "#1e3a8a", roughness=0.68)
    ice = make_mat("FrostGem", "#22d3ee", roughness=0.18, emission_hex="#22d3ee", emission_strength=2.8)

    add_cyl("Shaft", 0.026, 0.032, 1.42, segs=6, loc=(0, 0, 0.26), mat=navy)
    add_cyl("TopMount", 0.055, 0.04, 0.12, segs=6, loc=(0, 0, 0.96), mat=silver)
    # Diamond frost halo around crystal
    for i in range(4):
        ang = i * (math.pi / 2)
        add_blade(f"IceShard_{i}", 0.0, 0.22, 0.055, 0.03, 0.025, loc=(math.cos(ang) * 0.12, 0, 1.12 + math.sin(ang) * 0.12), rot=(0, -ang + math.pi / 2, 0), mat=silver)
    add_icosphere("FrostCore", 0.12, subdiv=1, scale=(0.8, 0.8, 1.35), loc=(0, 0, 1.12), mat=ice)
    export_glb("weapon_frost_scepter.glb")


def build_astral_archstaff():
    clear_scene()
    midnight = make_mat("ArchMidnight", "#1e1b4b", roughness=0.35, metallic=0.65)
    gold = make_mat("ArchGold", "#f59e0b", roughness=0.22, metallic=0.94)
    astral = make_mat("ArchAstral", "#c084fc", roughness=0.15, emission_hex="#c084fc", emission_strength=3.2)
    star = make_mat("ArchStar", "#fef08a", roughness=0.15, emission_hex="#facc15", emission_strength=3.0)

    add_cyl("Shaft", 0.03, 0.038, 1.54, segs=6, loc=(0, 0, 0.30), mat=midnight)
    add_cyl("Ring1", 0.052, 0.052, 0.07, segs=6, loc=(0, 0, 0.96), mat=gold)
    add_cyl("Ring2", 0.044, 0.044, 0.06, segs=6, loc=(0, 0, -0.44), mat=gold)
    # Sun-crescent crown at top
    for i in range(6):
        ang = i * (math.pi / 3)
        add_box(f"HaloSeg_{i}", (0.04, 0.04, 0.16), loc=(math.cos(ang) * 0.19, 0, 1.22 + math.sin(ang) * 0.19), rot=(0, -ang, 0), mat=gold)
    add_icosphere("AstralOrb", 0.115, subdiv=1, loc=(0, 0, 1.22), mat=astral)
    add_blade("CrownTip", 1.38, 1.62, 0.065, 0.03, 0.03, mat=star)
    export_glb("weapon_astral_archstaff.glb")


def build_lumina_orb():
    clear_scene()
    gold = make_mat("OrbGold", "#f59e0b", roughness=0.28, metallic=0.9)
    core = make_mat("OrbCore", "#38bdf8", roughness=0.18, emission_hex="#38bdf8", emission_strength=2.8)
    inner = make_mat("OrbInner", "#e0f2fe", roughness=0.15, emission_hex="#7dd3fc", emission_strength=3.2)

    add_icosphere("CoreSphere", 0.16, subdiv=1, loc=(0, 0, 0.14), mat=core)
    add_icosphere("InnerCrystal", 0.09, subdiv=1, scale=(0.7, 0.7, 1.4), loc=(0, 0, 0.14), mat=inner)
    # Two tilted golden gyroscope rings
    for i in range(8):
        ang = i * (math.pi / 4)
        add_box(f"RingA_{i}", (0.024, 0.024, 0.12), loc=(math.cos(ang) * 0.22, math.sin(ang) * 0.22, 0.14), rot=(0, 0, ang), mat=gold)
        add_box(f"RingB_{i}", (0.022, 0.022, 0.11), loc=(math.cos(ang) * 0.20, 0, 0.14 + math.sin(ang) * 0.20), rot=(0, -ang, 0), mat=gold)
    export_glb("weapon_lumina_orb.glb")


def build_ashfall_grimoire():
    clear_scene()
    cover = make_mat("BookCover", "#450a0a", roughness=0.68)
    gold = make_mat("BookGold", "#f59e0b", roughness=0.26, metallic=0.92)
    pages = make_mat("BookPages", "#fef3c7", roughness=0.88)
    rune = make_mat("BookRune", "#f97316", roughness=0.2, emission_hex="#f97316", emission_strength=3.0)

    # Open floating spellbook facing outward
    add_box("Spine", (0.06, 0.34, 0.05), loc=(0, 0, 0.10), mat=gold)
    add_box("CoverL", (0.24, 0.34, 0.028), loc=(-0.13, 0, 0.12), rot=(0, -0.35, 0), mat=cover)
    add_box("CoverR", (0.24, 0.34, 0.028), loc=(0.13, 0, 0.12), rot=(0, 0.35, 0), mat=cover)
    add_box("PagesL", (0.21, 0.30, 0.032), loc=(-0.12, 0, 0.145), rot=(0, -0.35, 0), mat=pages)
    add_box("PagesR", (0.21, 0.30, 0.032), loc=(0.12, 0, 0.145), rot=(0, 0.35, 0), mat=pages)
    add_icosphere("FloatingSigil", 0.075, subdiv=1, scale=(1.0, 1.0, 0.4), loc=(0, 0, 0.26), mat=rune)
    export_glb("weapon_ashfall_grimoire.glb")


def main():
    print("Building 16 class-specific low-poly weapons...")
    build_oak_buckler()
    build_aegis_kite_shield()
    build_frostbrand_blade()
    build_windrunner_bow()
    build_scout_crossbow()
    build_astral_repeater()
    build_iron_fang_dagger()
    build_venom_stiletto()
    build_bloodmoon_twinblade()
    build_shadow_kunai()
    build_eclipse_shuriken()
    build_oak_staff()
    build_frost_scepter()
    build_astral_archstaff()
    build_lumina_orb()
    build_ashfall_grimoire()
    print("All 16 weapons exported to", OUT_DIR)


if __name__ == "__main__":
    main()
