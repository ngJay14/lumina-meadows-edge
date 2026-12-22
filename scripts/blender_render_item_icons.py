"""
Lumina: Meadow's Edge — Studio 2D Icon Renderer from 3D GLBs (Blender 4.x / 5.x)
Renders crisp 256x256 RGBA transparent PNG icons into public/icons/items/<id>.png
for all 26 builtin currencies, mana stones, weapons, and items.

Run with:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender_render_item_icons.py
"""

import math
import os
import bpy
from mathutils import Euler, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(PROJECT_ROOT, "public", "models")
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "icons", "items")
os.makedirs(OUT_DIR, exist_ok=True)

# (icon_filename_stem, glb_filename, pose_preset, accent_hex)
ICON_SPECS = [
    # Primary Currency
    ("currency_lumina_shard", "currency_lumina_shard.glb", "HERO_ITEM", "#FACC15"),

    # 10 Mana Stones
    ("mana_stone_fragment", "mana_stone_fragment.glb", "HERO_ITEM", "#94A3B8"),
    ("mana_stone_moss", "mana_stone_moss.glb", "HERO_ITEM", "#4ADE80"),
    ("mana_stone_dew", "mana_stone_dew.glb", "HERO_ITEM", "#38BDF8"),
    ("mana_stone_forest", "mana_stone_forest.glb", "HERO_ITEM", "#22C55E"),
    ("mana_stone_frost", "mana_stone_frost.glb", "HERO_ITEM", "#60A5FA"),
    ("mana_stone_amber", "mana_stone_amber.glb", "HERO_ITEM", "#F59E0B"),
    ("mana_stone_ember", "mana_stone_ember.glb", "HERO_ITEM", "#FB923C"),
    ("mana_stone_void", "mana_stone_void.glb", "HERO_ITEM", "#A855F7"),
    ("mana_stone_bloodmoon", "mana_stone_bloodmoon.glb", "HERO_ITEM", "#EF4444"),
    ("mana_stone_ancient", "mana_stone_ancient.glb", "HERO_ITEM", "#FACC15"),

    # 6 Legacy Weapons
    ("rusty-short-sword", "weapon_sword.glb", "SWORD_DIAG", "#CBD5E1"),
    ("meadow-blade", "weapon_meadow_blade.glb", "SWORD_DIAG", "#2ECC71"),
    ("sunfire-claymore", "weapon_sunfire_claymore.glb", "SWORD_DIAG", "#F97316"),
    ("luminas-lightbringer", "weapon_lightbringer.glb", "SWORD_DIAG", "#FACC15"),
    ("hunters-shortbow", "weapon_bow.glb", "BOW_DIAG", "#D97706"),
    ("starlight-longbow", "weapon_starlight_longbow.glb", "BOW_DIAG", "#A855F7"),

    # 16 New Class-Specific Weapons
    ("oak-buckler", "weapon_oak_buckler.glb", "HERO_ITEM", "#D97706"),
    ("aegis-kite-shield", "weapon_aegis_kite_shield.glb", "HERO_ITEM", "#38BDF8"),
    ("frostbrand-blade", "weapon_frostbrand_blade.glb", "SWORD_DIAG", "#38BDF8"),
    ("windrunner-bow", "weapon_windrunner_bow.glb", "BOW_DIAG", "#4ADE80"),
    ("scout-hand-crossbow", "weapon_scout_crossbow.glb", "HERO_ITEM", "#94A3B8"),
    ("astral-repeater", "weapon_astral_repeater.glb", "HERO_ITEM", "#C084FC"),
    ("iron-fang-dagger", "weapon_iron_fang_dagger.glb", "SWORD_DIAG", "#CBD5E1"),
    ("venom-stiletto", "weapon_venom_stiletto.glb", "SWORD_DIAG", "#22C55E"),
    ("bloodmoon-twinblade", "weapon_bloodmoon_twinblade.glb", "SWORD_DIAG", "#FB7185"),
    ("shadow-kunai", "weapon_shadow_kunai.glb", "SWORD_DIAG", "#A855F7"),
    ("eclipse-shuriken", "weapon_eclipse_shuriken.glb", "HERO_ITEM", "#F43F5E"),
    ("apprentice-oak-staff", "weapon_oak_staff.glb", "SWORD_DIAG", "#38BDF8"),
    ("frost-scepter", "weapon_frost_scepter.glb", "SWORD_DIAG", "#22D3EE"),
    ("astral-archstaff", "weapon_astral_archstaff.glb", "SWORD_DIAG", "#C084FC"),
    ("lumina-focus-orb", "weapon_lumina_orb.glb", "HERO_ITEM", "#38BDF8"),
    ("ashfall-grimoire", "weapon_ashfall_grimoire.glb", "HERO_ITEM", "#F97316"),

    # 9 Consumables, Torch, Tactical, Ammo, Repair
    ("item_health_potion", "item_health_potion.glb", "HERO_ITEM", "#FB7185"),
    ("item_stamina_tonic", "item_stamina_tonic.glb", "HERO_ITEM", "#38BDF8"),
    ("item_stamina_elixir", "item_stamina_elixir.glb", "HERO_ITEM", "#06B6D4"),
    ("item_night_torch", "torch.glb", "TORCH_DIAG", "#FB923C"),
    ("item_smoke_bomb", "item_smoke_bomb.glb", "HERO_ITEM", "#A78BFA"),
    ("item_bear_trap", "bear_trap.glb", "TOP_TILT", "#F87171"),
    ("item_arrow_bundle", "item_arrow_bundle.glb", "HERO_ITEM", "#FACC15"),
    ("item_whetstone", "item_whetstone.glb", "TOP_TILT", "#34D399"),
    ("item_repair_dust", "item_repair_dust.glb", "HERO_ITEM", "#2DD4BF"),

    # 4 Multi-Rarity Enhancement Stones
    ("item_enhance_stone_common", "item_enhance_stone_common.glb", "HERO_ITEM", "#F59E0B"),
    ("item_enhance_stone_rare", "item_enhance_stone_rare.glb", "HERO_ITEM", "#38BDF8"),
    ("item_enhance_stone_epic", "item_enhance_stone_epic.glb", "HERO_ITEM", "#A855F7"),
    ("item_enhance_stone_legendary", "item_enhance_stone_legendary.glb", "HERO_ITEM", "#FACC15"),
]


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(hex_str: str):
    h = hex_str.lstrip("#")
    return (
        srgb_to_linear(int(h[0:2], 16) / 255.0),
        srgb_to_linear(int(h[2:4], 16) / 255.0),
        srgb_to_linear(int(h[4:6], 16) / 255.0),
    )


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights, bpy.data.images):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def configure_render_engine():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 6

    scene.render.resolution_x = 256
    scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 90

    # Rich AgX tone mapping prevents bright glowing cores from clipping to white
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
        scene.view_settings.exposure = 0.05
        scene.view_settings.gamma = 1.0
    except Exception:
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.exposure = 0.0

    # Subtle bright studio environment for crisp metallic reflections
    world = bpy.data.worlds.get("IconStudioWorld") or bpy.data.worlds.new("IconStudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.28, 0.31, 0.38, 1.0)
        bg.inputs[1].default_value = 0.55


def setup_studio_lights(center: Vector, radius: float, accent_hex: str):
    d = max(radius * 2.8, 1.2)
    accent = hex_rgb(accent_hex)

    def add_area(name, offset, energy, size, color):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy * (d * d * 0.45)
        ld.size = size * d
        ld.color = color
        lo = bpy.data.objects.new(name=name, object_data=ld)
        bpy.context.collection.objects.link(lo)
        lo.location = center + Vector(offset) * d
        direction = (center - lo.location).normalized()
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lo

    # Warm front-right key light
    add_area("KeyLight", (0.95, -1.25, 1.15), 22.0, 0.9, (1.0, 0.97, 0.92))
    # Cool front-left fill light
    add_area("FillLight", (-1.25, -0.90, 0.45), 11.0, 1.1, (0.82, 0.90, 1.0))
    # Colored rim light behind to separate silhouette cleanly on dark UI
    add_area("RimLight", (-0.45, 1.35, 0.95), 24.0, 0.75, (
        0.55 + accent[0] * 0.45,
        0.55 + accent[1] * 0.45,
        0.55 + accent[2] * 0.45,
    ))
    # Soft under-bounce so bottom facets never go pitch black
    add_area("UnderBounce", (0.2, -0.7, -1.1), 5.0, 1.2, (0.9, 0.92, 1.0))


def compute_world_bbox(mesh_objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in mesh_objs:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    center = (mins + maxs) * 0.5
    extents = maxs - mins
    return mins, maxs, center, extents


def frame_camera_orthographic(mesh_objs, cam_dir_unit: Vector, margin: float = 1.18):
    cam_data = bpy.data.cameras.new("IconCam")
    cam_data.type = "ORTHO"
    cam_obj = bpy.data.objects.new("IconCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    mins, maxs, center, extents = compute_world_bbox(mesh_objs)
    radius = max(extents.length * 0.5, 0.1)

    cam_pos = center + cam_dir_unit * (radius * 4.0)
    cam_obj.location = cam_pos
    look_quat = (center - cam_pos).normalized().to_track_quat("-Z", "Y")
    cam_obj.rotation_euler = look_quat.to_euler()
    bpy.context.view_layer.update()

    # Project all 8 corners of every mesh bbox into camera local space for tight exact framing
    inv_cam = cam_obj.matrix_world.inverted()
    min_x = 1e9
    max_x = -1e9
    min_y = 1e9
    max_y = -1e9
    for obj in mesh_objs:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            cc = inv_cam @ wc
            min_x = min(min_x, cc.x)
            max_x = max(max_x, cc.x)
            min_y = min(min_y, cc.y)
            max_y = max(max_y, cc.y)

    # Shift camera laterally so the projected silhouette is dead-center in the 256x256 frame
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    cam_right = cam_obj.matrix_world.to_3x3() @ Vector((1, 0, 0))
    cam_up = cam_obj.matrix_world.to_3x3() @ Vector((0, 1, 0))
    cam_obj.location += cam_right * cx + cam_up * cy

    span = max(max_x - min_x, max_y - min_y, 0.1)
    cam_data.ortho_scale = span * margin
    cam_data.clip_start = 0.01
    cam_data.clip_end = radius * 20.0
    return center, radius


def render_icon(stem: str, glb_file: str, pose: str, accent_hex: str):
    glb_path = os.path.join(MODELS_DIR, glb_file)
    if not os.path.exists(glb_path):
        print(f"  [SKIP] Missing {glb_path}")
        return

    clear_scene()
    configure_render_engine()

    bpy.ops.import_scene.gltf(filepath=glb_path)
    bpy.context.view_layer.update()

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not mesh_objs:
        print(f"  [SKIP] No meshes in {glb_file}")
        return

    # Parent root imported objects under a pose pivot so we can tilt weapons diagonally
    roots = [o for o in bpy.context.scene.objects if o.parent is None]
    pivot = bpy.data.objects.new("PosePivot", None)
    bpy.context.collection.objects.link(pivot)
    for r in roots:
        r.parent = pivot

    if pose == "SWORD_DIAG":
        # Classic RPG diagonal sword: grip bottom-left, tip top-right
        pivot.rotation_euler = Euler((math.radians(8), math.radians(-42), math.radians(18)), "XYZ")
        cam_dir = Vector((0.0, -1.0, 0.12)).normalized()
        margin = 1.16
    elif pose == "BOW_DIAG":
        # Classic diagonal bow: stave arching cleanly across the icon
        pivot.rotation_euler = Euler((math.radians(10), math.radians(-38), math.radians(-78)), "XYZ")
        cam_dir = Vector((0.0, -1.0, 0.12)).normalized()
        margin = 1.16
    elif pose == "TORCH_DIAG":
        pivot.rotation_euler = Euler((math.radians(6), math.radians(-32), math.radians(20)), "XYZ")
        cam_dir = Vector((0.0, -1.0, 0.16)).normalized()
        margin = 1.18
    elif pose == "TOP_TILT":
        pivot.rotation_euler = Euler((0.0, 0.0, math.radians(-26)), "XYZ")
        cam_dir = Vector((0.35, -0.95, 0.78)).normalized()
        margin = 1.20
    else:
        # HERO_ITEM: 3/4 isometric view
        pivot.rotation_euler = Euler((0.0, 0.0, math.radians(-24)), "XYZ")
        cam_dir = Vector((0.28, -1.0, 0.36)).normalized()
        margin = 1.18

    bpy.context.view_layer.update()

    center, radius = frame_camera_orthographic(mesh_objs, cam_dir, margin=margin)
    setup_studio_lights(center, radius, accent_hex)

    out_path = os.path.join(OUT_DIR, f"{stem}.png")
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)

    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"  [OK] {stem}.png ({size_kb:.1f} KB)")


def main():
    only_prefix = os.environ.get("ONLY_PREFIX", "").strip()
    only_missing = os.environ.get("ONLY_MISSING", "").strip() in ("1", "true", "yes")
    specs = [
        s for s in ICON_SPECS
        if (not only_prefix or s[0].startswith(only_prefix))
        and (not only_missing or not os.path.exists(os.path.join(OUT_DIR, f"{s[0]}.png")))
    ]
    print(f"=== Rendering {len(specs)} 2D Transparent PNG Icons via Blender Cycles ===")
    for stem, glb_file, pose, accent_hex in specs:
        render_icon(stem, glb_file, pose, accent_hex)
    print(f"=== Done! All icons saved to public/icons/items/ ===")


if __name__ == "__main__":
    main()
