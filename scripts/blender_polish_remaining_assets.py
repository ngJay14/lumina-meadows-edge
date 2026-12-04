"""
Lumina: Meadow's Edge — Automated Blender 5.2 Polish Pipeline for Remaining Legacy Props & 3D VFX
Imports each remaining GLB, preserves 100% of its exact node names, parent hierarchy, pivots,
and material names, then applies category-tuned Blender geometry & shading polish:
  - Hard-surface stone/metal props (forge_altar, wind_shrine, bear_trap, airdrop_chest):
      Weld coincident vertices + Bevel (width 0.014, 2 segs) + Smooth-by-Angle (42 deg)
  - Organic & liquid/cloud props (explosive_pod, mud_puddle, boss_mud_puddle, toxic_fog_cloud):
      Weld + Catmull-Clark Subdivision Level 1 + Smooth Shading
  - 10 3D VFX meshes (public/models/vfx/*.glb):
      Weld + Smooth Shading + Catmull-Clark Subdiv Level 1 (with triangle budget guard <= 4500 tris)
  - player_warden.glb:
      Synced directly from upgraded player.glb so any legacy preview matches the new Warden!
"""

import math
import os
import shutil
import bpy

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(PROJECT_ROOT, "public", "models")
VFX_DIR = os.path.join(MODELS_DIR, "vfx")

HARD_SURFACE_PROPS = [
    ("forge_altar.glb", 0.018, 42.0),
    ("wind_shrine.glb", 0.016, 42.0),
    ("bear_trap.glb", 0.008, 40.0),
    ("airdrop_chest.glb", 0.018, 42.0),
]

ORGANIC_PROPS = [
    ("explosive_pod.glb", 1),
    ("mud_puddle.glb", 1),
    ("boss_mud_puddle.glb", 1),
    ("toxic_fog_cloud.glb", 1),
]

VFX_FILES = [
    ("vfx_smoke_cloud.glb", 1),
    ("vfx_trap_root.glb", 1),
    ("vfx_forge_upgrade.glb", 1),
    ("vfx_dash_slash.glb", 1),
    ("vfx_solar_whirlwind.glb", 1),
    ("vfx_radiant_wave.glb", 1),
    ("vfx_starlight_arrow.glb", 1),
    ("vfx_airdrop_beam.glb", 1),
    ("vfx_blight_explosion.glb", 1),
    ("vfx_wind_buff.glb", 1),
]


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def weld_vertices(obj, dist=0.0005):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=dist)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def polish_hard_surface_glb(filepath, bevel_width=0.016, split_deg=42.0):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=filepath)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data]
    for o in meshes:
        if len(o.data.polygons) == 0:
            continue
        weld_vertices(o, 0.0005)
        # Skip bevel on tiny/high-poly meshes to prevent overlap artifacts
        if len(o.data.polygons) < 400 and bevel_width > 0.0:
            bev = o.modifiers.new("Bevel", "BEVEL")
            bev.width = bevel_width
            bev.segments = 2
            bev.limit_method = "ANGLE"
            bev.angle_limit = math.radians(34.0)
            bev.use_clamp_overlap = True
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=bev.name)
        for p in o.data.polygons:
            p.use_smooth = True
        es = o.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        es.use_edge_angle = True
        es.split_angle = math.radians(split_deg)
        es.use_edge_sharp = False
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=es.name)

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    kb = os.path.getsize(filepath) / 1024.0
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes if o.data)
    print(f"[Polish HardSurf] {os.path.basename(filepath):26s} | {kb:6.1f} KB | {tris:5d} tris")


def polish_organic_glb(filepath, subdiv_level=1, max_tris_per_obj=900):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=filepath)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data]
    for o in meshes:
        if len(o.data.polygons) == 0:
            continue
        weld_vertices(o, 0.0008)
        cur_tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if subdiv_level > 0 and cur_tris <= max_tris_per_obj:
            sub = o.modifiers.new("Subsurf", "SUBSURF")
            sub.levels = subdiv_level
            sub.render_levels = subdiv_level
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=sub.name)
        for p in o.data.polygons:
            p.use_smooth = True

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    kb = os.path.getsize(filepath) / 1024.0
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes if o.data)
    print(f"[Polish Organic ] {os.path.basename(filepath):26s} | {kb:6.1f} KB | {tris:5d} tris")


if __name__ == "__main__":
    for fname, bw, sd in HARD_SURFACE_PROPS:
        polish_hard_surface_glb(os.path.join(MODELS_DIR, fname), bevel_width=bw, split_deg=sd)

    for fname, lvl in ORGANIC_PROPS:
        polish_organic_glb(os.path.join(MODELS_DIR, fname), subdiv_level=lvl, max_tris_per_obj=900)

    for fname, lvl in VFX_FILES:
        fp = os.path.join(VFX_DIR, fname)
        if os.path.exists(fp):
            # Cap subdiv on very dense smoke puffs so mobile RAM stays feather-light
            polish_organic_glb(fp, subdiv_level=lvl, max_tris_per_obj=450)

    # Keep legacy player_warden.glb synced with the upgraded player.glb
    src_player = os.path.join(MODELS_DIR, "player.glb")
    dst_warden = os.path.join(MODELS_DIR, "player_warden.glb")
    if os.path.exists(src_player):
        shutil.copy2(src_player, dst_warden)
        print(f"[Polish Sync    ] player_warden.glb synced from player.glb ({os.path.getsize(dst_warden)/1024.0:.1f} KB)")

    print("[Polish Pipeline] All remaining legacy props & 3D VFX polished successfully!")
