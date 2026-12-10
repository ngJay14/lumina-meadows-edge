/**
 * Canonical PropRig .gltf 2.0 Template Generator (Blender-ready, 1 unit = 1m, +Z forward, Y = 0 ground).
 * Generates clean self-contained JSON .gltf files with embedded base64 buffers, named sockets,
 * and working sample AnimationClips so creators can import directly into Blender and export .glb.
 */

import {
  ASSET_AMBIENT_VFX_PRESETS,
  PLAYER_EFFECT_BODY_ANIMS,
  PLAYER_EFFECT_PRESETS,
} from '../shared/mapAssetTypes.mjs';

function packFloat32(arr) {
  const buf = Buffer.alloc(arr.length * 4);
  for (let i = 0; i < arr.length; i++) {
    buf.writeFloatLE(arr[i], i * 4);
  }
  return buf;
}

function packUint16(arr) {
  const buf = Buffer.alloc(arr.length * 2);
  for (let i = 0; i < arr.length; i++) {
    buf.writeUInt16LE(arr[i], i * 2);
  }
  return buf;
}

function pad4(buf) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

/**
 * Builds an indexed axis-aligned box geometry centered horizontally at (0,0) with bottom at y0 and top at y1.
 */
function buildBoxGeometry(halfW, y0, y1, halfD) {
  const positions = [
    // Front (+Z)
    -halfW, y0, halfD,   halfW, y0, halfD,   halfW, y1, halfD,  -halfW, y1, halfD,
    // Back (-Z)
     halfW, y0, -halfD, -halfW, y0, -halfD, -halfW, y1, -halfD,  halfW, y1, -halfD,
    // Top (+Y)
    -halfW, y1, halfD,   halfW, y1, halfD,   halfW, y1, -halfD, -halfW, y1, -halfD,
    // Bottom (-Y)
    -halfW, y0, -halfD,  halfW, y0, -halfD,  halfW, y0, halfD,  -halfW, y0, halfD,
    // Right (+X)
     halfW, y0, halfD,   halfW, y0, -halfD,  halfW, y1, -halfD,  halfW, y1, halfD,
    // Left (-X)
    -halfW, y0, -halfD, -halfW, y0, halfD,  -halfW, y1, halfD,  -halfW, y1, -halfD,
  ];

  const normals = [
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
  ];

  const indices = [];
  for (let f = 0; f < 6; f++) {
    const b = f * 4;
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  return {
    positions,
    normals,
    indices,
    minPos: [-halfW, y0, -halfD],
    maxPos: [halfW, y1, halfD],
  };
}

class GltfBuilder {
  constructor() {
    this.chunks = [];
    this.byteOffset = 0;
    this.bufferViews = [];
    this.accessors = [];
  }

  addBufferView(rawBuf, target = undefined) {
    const aligned = pad4(rawBuf);
    const viewIndex = this.bufferViews.length;
    const view = {
      buffer: 0,
      byteOffset: this.byteOffset,
      byteLength: rawBuf.length,
    };
    if (target) view.target = target;
    this.bufferViews.push(view);
    this.chunks.push(aligned);
    this.byteOffset += aligned.length;
    return viewIndex;
  }

  addFloatAccessor(arr, type, min = undefined, max = undefined, target = undefined) {
    const bv = this.addBufferView(packFloat32(arr), target);
    const compPerElem = type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : 4;
    const acc = {
      bufferView: bv,
      componentType: 5126, // FLOAT
      count: arr.length / compPerElem,
      type,
    };
    if (min) acc.min = min;
    if (max) acc.max = max;
    const idx = this.accessors.length;
    this.accessors.push(acc);
    return idx;
  }

  addIndexAccessor(arr) {
    const bv = this.addBufferView(packUint16(arr), 34963); // ELEMENT_ARRAY_BUFFER
    const idx = this.accessors.length;
    this.accessors.push({
      bufferView: bv,
      componentType: 5123, // UNSIGNED_SHORT
      count: arr.length,
      type: 'SCALAR',
    });
    return idx;
  }

  addMesh(geo, materialIndex, name) {
    const posAcc = this.addFloatAccessor(geo.positions, 'VEC3', geo.minPos, geo.maxPos, 34962);
    const normAcc = this.addFloatAccessor(geo.normals, 'VEC3', undefined, undefined, 34962);
    const idxAcc = this.addIndexAccessor(geo.indices);
    return {
      name,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: normAcc },
          indices: idxAcc,
          material: materialIndex,
        },
      ],
    };
  }

  toBase64Uri() {
    const merged = Buffer.concat(this.chunks);
    return {
      uri: `data:application/octet-stream;base64,${merged.toString('base64')}`,
      byteLength: merged.length,
    };
  }
}

export const GLTF_TEMPLATE_PRESETS = {
  prop_static: {
    filename: 'lumina_prop_static_template.gltf',
    label: { vi: 'Mẫu Vật Thể Tĩnh / Cây Cối (Prop Static)', en: 'Static / Foliage Prop Template' },
    desc: {
      vi: 'Gồm Root, Base_Mesh, Top_Canopy, socket VFX_Origin và 1 clip mẫu "idle". Phù hợp cho cây, đá, bụi rậm, tượng.',
      en: 'Includes Root, Base_Mesh, Top_Canopy, VFX_Origin socket, and sample "idle" clip.',
    },
  },
  prop_interactive: {
    filename: 'lumina_prop_interactive_template.gltf',
    label: { vi: 'Mẫu Vật Thể Tương Tác + Animation (Interactive Prop)', en: 'Interactive Animated Prop Template' },
    desc: {
      vi: 'Gồm Root, Body, Moving_Part, sockets VFX_Origin & Interact_Socket cùng 3 animation mẫu: "idle", "trigger_activate", "harvest_shake".',
      en: 'Includes Root, Body, Moving_Part, VFX_Origin & Interact_Socket, plus 3 sample clips: "idle", "trigger_activate", "harvest_shake".',
    },
  },
  prop_shop_station: {
    filename: 'lumina_prop_shop_station_template.gltf',
    label: { vi: 'Mẫu Trạm Mua Bán / Bàn Rèn (Shop / Forge)', en: 'Shop / Forge Station Template' },
    desc: {
      vi: 'Gồm Root, Base_Stand, Emblem_Float, sockets Interact_Socket & VFX_Origin cùng 2 animation mẫu: "idle", "interact" và metadata VFX.',
      en: 'Includes Root, Base_Stand, Emblem_Float, Interact_Socket & VFX_Origin, 2 sample clips, and VFX metadata.',
    },
  },
  prop_player_vfx: {
    filename: 'lumina_prop_player_vfx_template.gltf',
    label: { vi: 'Mẫu Vật Thể + Hiệu Ứng Tự Thân & Lên Player (VFX Prop)', en: 'Ambient & Player VFX Prop Template' },
    desc: {
      vi: 'Gồm Root, Body, Aura_Emitter, sockets VFX_Origin & PlayerVFX_Socket, 3 clip mẫu và sẵn extras.luminaAssetVfx + extras.luminaPlayerEffect (upload .glb là tự apply ngay!).',
      en: 'Includes Root, Body, Aura_Emitter, VFX_Origin & PlayerVFX_Socket, 3 sample clips, and embedded extras.luminaAssetVfx + extras.luminaPlayerEffect for instant auto-apply on upload.',
    },
  },
  humanoid_player: {
    filename: 'lumina_humanoid_player_template.gltf',
    label: { vi: 'Mẫu Nhân Vật Chuẩn (HumanoidRig — Body → Leg_L/R)', en: 'Canonical Player HumanoidRig Template' },
    desc: {
      vi: 'Cây khớp chuẩn mới nhất: PlayerRoot → Body → (Head, Arm_L, Arm_R → Weapon, Leg_L, Leg_R). Chân gắn trực tiếp vào Body, sẵn vật liệu Mat_Cloak_Crimson & Mat_Sword_Silver + clip idle/run.',
      en: 'Canonical articulated hierarchy: PlayerRoot → Body → (Head, Arm_L, Arm_R → Weapon, Leg_L, Leg_R) with Mat_Cloak_Crimson, Mat_Sword_Silver, and sample idle/run clips.',
    },
  },
  creature_melee: {
    filename: 'lumina_creature_melee_template.gltf',
    label: { vi: 'Mẫu Quái Cận Chiến (CreatureRig — Melee)', en: 'Melee Creature Rig Template' },
    desc: {
      vi: 'Gồm CreatureRoot → Body → (Head, Jaw_Socket, VFX_Origin, Head_Top) kèm 3 animation mẫu: "idle", "walk", "attack". Chuẩn 1 unit = 1m, +Z forward, Y = 0.',
      en: 'Includes CreatureRoot → Body → (Head, Jaw_Socket, VFX_Origin, Head_Top) with 3 sample clips: "idle", "walk", "attack".',
    },
  },
  creature_ranged: {
    filename: 'lumina_creature_ranged_template.gltf',
    label: { vi: 'Mẫu Quái Tầm Xa / Bay Lơ Lửng (CreatureRig — Caster)', en: 'Ranged Floating Creature Template' },
    desc: {
      vi: 'Gồm CreatureRoot → Core_Float, Wisp_Rocks, sockets Attack_Origin & VFX_Origin kèm 3 animation mẫu: "idle", "cast", "death".',
      en: 'Includes CreatureRoot → Core_Float, Wisp_Rocks, Attack_Origin & VFX_Origin sockets, plus 3 sample clips: "idle", "cast", "death".',
    },
  },
  boss_titan: {
    filename: 'lumina_boss_titan_template.gltf',
    label: { vi: 'Mẫu Boss Khổng Lồ (BossRig — Arm_L/R + Core + Skill Nhúng)', en: 'Boss Titan Rig Template (with Embedded Skills)' },
    desc: {
      vi: 'Gồm BossRoot → Body → (Boss_Core, Boss_Arm_L, Boss_Arm_R, VFX_Origin, Head_Top) kèm 6 animation mẫu (idle, walk, Skill_Slam, Skill_Nova, Skill_Sweep, enrage) và sẵn extras.luminaBossSkills (upload .glb là Boss tự có bộ chiêu).',
      en: 'Includes BossRoot → Body → (Boss_Core, Boss_Arm_L, Boss_Arm_R, VFX_Origin, Head_Top) with 6 sample clips (idle, walk, Skill_Slam, Skill_Nova, Skill_Sweep, enrage) and embedded extras.luminaBossSkills.',
    },
  },
};

export function generateGltfTemplate(presetKey) {
  const key = presetKey in GLTF_TEMPLATE_PRESETS ? presetKey : 'prop_interactive';
  const b = new GltfBuilder();

  if (key === 'creature_melee' || key === 'creature_ranged' || key === 'boss_titan') {
    const isBoss = key === 'boss_titan';
    const isRanged = key === 'creature_ranged';
    const scaleF = isBoss ? 2.1 : 1.0;
    const materials = [
      {
        name: isBoss ? 'Mat_Boss_Bark' : isRanged ? 'Mat_Wisp_Stone' : 'Mat_Creature_Body',
        pbrMetallicRoughness: {
          baseColorFactor: isBoss ? [0.28, 0.22, 0.18, 1] : isRanged ? [0.24, 0.34, 0.48, 1] : [0.32, 0.18, 0.44, 1],
          metallicFactor: 0.12,
          roughnessFactor: 0.72,
        },
      },
      {
        name: isBoss ? 'Boss_Core' : isRanged ? 'Wisp_Core' : 'Mat_Creature_Accent',
        pbrMetallicRoughness: {
          baseColorFactor: isBoss ? [0.95, 0.25, 0.25, 1] : isRanged ? [0.22, 0.74, 0.97, 1] : [0.66, 0.33, 0.97, 1],
          metallicFactor: 0.2,
          roughnessFactor: 0.3,
        },
        emissiveFactor: isBoss ? [0.6, 0.12, 0.12] : isRanged ? [0.1, 0.45, 0.7] : [0.25, 0.08, 0.45],
      },
    ];

    const bodyMesh = b.addMesh(buildBoxGeometry(0.42 * scaleF, 0, 0.95 * scaleF, 0.46 * scaleF), 0, 'Body_Mesh');
    const coreMesh = b.addMesh(buildBoxGeometry(0.22 * scaleF, 0, 0.45 * scaleF, 0.22 * scaleF), 1, 'Core_Mesh');
    const armMesh = b.addMesh(buildBoxGeometry(0.18 * scaleF, -0.8 * scaleF, 0.1 * scaleF, 0.18 * scaleF), 0, 'Arm_Mesh');
    const meshes = [bodyMesh, coreMesh, armMesh];

    const bossExtras = isBoss
      ? {
          luminaBossSkillsDoc: {
            vi: "Mỗi phần tử là 1 kỹ năng Boss. Trường bỏ trống sẽ lấy mặc định theo deliveryType. 'clip' phải trùng tên Animation trong file. Xóa toàn bộ luminaBossSkills để engine tự suy ra chiêu từ tên clip có tiền tố Skill_.",
            en: "Each entry is one Boss skill. Omitted fields fall back to deliveryType defaults. 'clip' must match an Animation name in this file. Remove luminaBossSkills entirely to auto-infer skills from Skill_-prefixed clip names.",
            deliveryTypes: [
              'AOE_CIRCLE',
              'PROJECTILE_FAN',
              'PROJECTILE_RING',
              'PARABOLIC_HAZARD',
              'CONE_CLEAVE',
              'DASH_CHARGE',
              'SUMMON_MINIONS',
            ],
            clipNamingExamples: ['Skill_Slam', 'Skill_Nova', 'Skill_CONE_CLEAVE_FrostBreath', 'Skill_Dash'],
          },
          luminaBossSkills: [
            {
              slug: 'titan_slam',
              deliveryType: 'AOE_CIRCLE',
              element: 'NATURE',
              clip: 'Skill_Slam',
              name: { vi: 'Đập Đất Titan', en: 'Titan Slam' },
              description: {
                vi: 'Cảnh báo vòng tròn rồi giáng xuống đất gây sát thương diện rộng.',
                en: 'Telegraphs a ground circle then slams down for heavy AoE damage.',
              },
              targeting: { minRange: 0, maxRange: 8.5, aimMode: 'TARGET_POS' },
              timing: { telegraphSec: 0.9, cooldownSec: 5, recoverySec: 1.0 },
              telegraph: { shape: 'CIRCLE', radius: 4.0, colorHex: '#ef4444', cameraShake: 0.55 },
              payload: { damageMult: 1.2, knockback: 1.6 },
              presentation: { soundKey: 'BOSS_SLAM', vfxColorHex: '#ff595e' },
              phase2Override: { radius: 4.6, damageMult: 1.35, cooldownMult: 0.85 },
              slot: { enabledPhases: [1, 2, 3, 4], weight: 120, priority: 1 },
            },
            {
              slug: 'titan_core_nova',
              deliveryType: 'PROJECTILE_RING',
              element: 'ARCANE',
              clip: 'Skill_Nova',
              name: { vi: 'Vòng Lõi Bùng Nổ', en: 'Core Nova' },
              timing: { telegraphSec: 0.7, cooldownSec: 7 },
              payload: {
                damageMult: 0.85,
                projectileKind: 'BLIGHT_ORB',
                projectileCount: 10,
                projectileSpeed: 10,
              },
              phase2Override: { projectileCount: 14 },
              slot: { enabledPhases: [2, 3, 4], weight: 90, priority: 2 },
            },
            {
              slug: 'titan_arm_sweep',
              deliveryType: 'CONE_CLEAVE',
              clip: 'Skill_Sweep',
              name: { vi: 'Quét Tay Khổng Lồ', en: 'Titan Arm Sweep' },
              targeting: { maxRange: 6.5 },
              telegraph: { shape: 'CONE', radius: 6.0, angleDeg: 100, colorHex: '#38bdf8' },
              payload: { damageMult: 1.0, knockback: 2.2 },
              slot: { weight: 100 },
            },
          ],
        }
      : undefined;

    const nodes = isBoss
      ? [
          { name: 'BossRoot', children: [1, 5, 6], extras: bossExtras },
          { name: 'Body', translation: [0, 0, 0], mesh: 0, children: [2, 3, 4] },
          { name: 'Boss_Core', translation: [0, 1.15, 0.52], mesh: 1 },
          { name: 'Boss_Arm_L', translation: [1.18, 1.85, 0], mesh: 2 },
          { name: 'Boss_Arm_R', translation: [-1.18, 1.85, 0], mesh: 2 },
          { name: 'VFX_Origin', translation: [0, 1.4, 0] },
          { name: 'Head_Top', translation: [0, 4.3, 0] },
        ]
      : isRanged
        ? [
            { name: 'CreatureRoot', children: [1, 3, 4] },
            { name: 'Core_Float', translation: [0, 0.75, 0], mesh: 1, children: [2] },
            { name: 'Wisp_Rocks', translation: [0, 0, 0], mesh: 0 },
            { name: 'Attack_Origin', translation: [0, 1.1, 0.65] },
            { name: 'VFX_Origin', translation: [0, 1.0, 0] },
          ]
        : [
            { name: 'CreatureRoot', children: [1, 3, 4] },
            { name: 'Body', translation: [0, 0, 0], mesh: 0, children: [2] },
            { name: 'Head', translation: [0, 0.65, 0.42], mesh: 1 },
            { name: 'VFX_Origin', translation: [0, 0.6, 0] },
            { name: 'Head_Top', translation: [0, 1.45, 0] },
          ];

    const anims = [];
    // idle
    const tIdle = b.addFloatAccessor([0, 1.0, 2.0], 'SCALAR', [0], [2.0]);
    const pIdle = b.addFloatAccessor(
      isRanged ? [0, 0.75, 0, 0, 0.98, 0, 0, 0.75, 0] : [0, 0, 0, 0, 0.1 * scaleF, 0, 0, 0, 0],
      'VEC3'
    );
    anims.push({
      name: 'idle',
      samplers: [{ input: tIdle, output: pIdle, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }],
    });

    // walk / cast
    const tWalk = b.addFloatAccessor([0, 0.35, 0.7], 'SCALAR', [0], [0.7]);
    const sWalk = b.addFloatAccessor([1, 1, 1, 1.08, 0.92, 1.08, 1, 1, 1], 'VEC3');
    anims.push({
      name: isRanged ? 'cast' : 'walk',
      samplers: [{ input: tWalk, output: sWalk, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
    });

    // attack / Skill_Slam
    const tAtk = b.addFloatAccessor([0, 0.22, 0.45, 0.75], 'SCALAR', [0], [0.75]);
    const qAtk = b.addFloatAccessor(
      [0, 0, 0, 1, -0.32, 0, 0, 0.947, 0.38, 0, 0, 0.925, 0, 0, 0, 1],
      'VEC4'
    );
    anims.push({
      name: isBoss ? 'Skill_Slam' : 'attack',
      samplers: [{ input: tAtk, output: qAtk, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: isBoss ? 3 : 1, path: 'rotation' } }],
    });

    if (isBoss) {
      const tNova = b.addFloatAccessor([0, 0.35, 0.7, 1.05], 'SCALAR', [0], [1.05]);
      const qNova = b.addFloatAccessor(
        [0, 0, 0, 1, 0, 0.707, 0, 0.707, 0, 1, 0, 0, 0, 0, 0, 1],
        'VEC4'
      );
      anims.push({
        name: 'Skill_Nova',
        samplers: [{ input: tNova, output: qNova, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }],
      });

      const tSweep = b.addFloatAccessor([0, 0.3, 0.65, 1.0], 'SCALAR', [0], [1.0]);
      const qSweep = b.addFloatAccessor(
        [0, 0, 0, 1, 0, -0.48, 0, 0.877, 0, 0.56, 0, 0.828, 0, 0, 0, 1],
        'VEC4'
      );
      anims.push({
        name: 'Skill_Sweep',
        samplers: [{ input: tSweep, output: qSweep, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 4, path: 'rotation' } }],
      });

      const tEnr = b.addFloatAccessor([0, 0.4, 0.8], 'SCALAR', [0], [0.8]);
      const sEnr = b.addFloatAccessor([1, 1, 1, 1.15, 1.15, 1.15, 1, 1, 1], 'VEC3');
      anims.push({
        name: 'enrage',
        samplers: [{ input: tEnr, output: sEnr, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
      });
    } else if (isRanged) {
      const tDeath = b.addFloatAccessor([0, 0.6], 'SCALAR', [0], [0.6]);
      const sDeath = b.addFloatAccessor([1, 1, 1, 0.05, 0.05, 0.05], 'VEC3');
      anims.push({
        name: 'death',
        samplers: [{ input: tDeath, output: sDeath, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'scale' } }],
      });
    }

    const bufferInfo = b.toBase64Uri();
    const gltfDoc = {
      asset: {
        version: '2.0',
        generator: 'Lumina Creature & Boss Rig Template Generator v1.0',
        copyright: "Lumina: Meadow's Edge (1 unit = 1m, +Z forward, Y = 0 ground)",
      },
      scene: 0,
      scenes: [{ name: 'Lumina_Creature_Template', nodes: [0] }],
      nodes,
      meshes,
      materials,
      animations: anims,
      buffers: [bufferInfo],
      bufferViews: b.bufferViews,
      accessors: b.accessors,
    };
    return {
      filename: GLTF_TEMPLATE_PRESETS[key].filename,
      json: JSON.stringify(gltfDoc, null, 2),
    };
  }

  if (key === 'humanoid_player') {
    const materials = [
      {
        name: 'Mat_Cloak_Crimson',
        pbrMetallicRoughness: { baseColorFactor: [0.76, 0.16, 0.14, 1], metallicFactor: 0.05, roughnessFactor: 0.72 },
      },
      {
        name: 'Mat_Armor_Leather',
        pbrMetallicRoughness: { baseColorFactor: [0.24, 0.18, 0.15, 1], metallicFactor: 0.1, roughnessFactor: 0.8 },
      },
      {
        name: 'Mat_Sword_Silver',
        pbrMetallicRoughness: { baseColorFactor: [0.85, 0.88, 0.92, 1], metallicFactor: 0.75, roughnessFactor: 0.25 },
      },
    ];
    // Meshes positioned relative to their joint pivots (matching blender_build_player_articulated.py)
    const bodyMesh = b.addMesh(buildBoxGeometry(0.22, 0.0, 0.66, 0.15), 0, 'Body_Mesh');
    const headMesh = b.addMesh(buildBoxGeometry(0.16, 0.0, 0.34, 0.16), 0, 'Head_Mesh');
    const armMesh = b.addMesh(buildBoxGeometry(0.075, -0.48, 0.04, 0.075), 0, 'Arm_Mesh');
    const legMesh = b.addMesh(buildBoxGeometry(0.08, -0.56, 0.02, 0.095), 1, 'Leg_Mesh');
    const swordMesh = b.addMesh(buildBoxGeometry(0.03, -0.05, 0.82, 0.02), 2, 'Weapon_Mesh');
    const meshes = [bodyMesh, headMesh, armMesh, legMesh, swordMesh];

    // Node indices:
    // 0: PlayerRoot -> [1]
    // 1: Body (hip center Y = 0.56) -> [2:Head, 3:Arm_L, 4:Arm_R, 6:Leg_L, 7:Leg_R]
    // 4: Arm_R -> [5:Weapon]
    const nodes = [
      { name: 'PlayerRoot', children: [1] },
      { name: 'Body', translation: [0, 0.56, 0], mesh: 0, children: [2, 3, 4, 6, 7] },
      { name: 'Head', translation: [0, 0.68, 0], mesh: 1 },
      { name: 'Arm_L', translation: [0.275, 0.62, 0], mesh: 2 },
      { name: 'Arm_R', translation: [-0.275, 0.62, 0], mesh: 2, children: [5] },
      { name: 'Weapon', translation: [-0.04, -0.46, 0.02], mesh: 4 },
      { name: 'Leg_L', translation: [0.135, 0, 0], mesh: 3 },
      { name: 'Leg_R', translation: [-0.135, 0, 0], mesh: 3 },
    ];

    const tIdle = b.addFloatAccessor([0, 1.0, 2.0], 'SCALAR', [0], [2.0]);
    const pIdle = b.addFloatAccessor([0, 0.56, 0, 0, 0.59, 0, 0, 0.56, 0], 'VEC3');
    const tRun = b.addFloatAccessor([0, 0.25, 0.5, 0.75, 1.0], 'SCALAR', [0], [1.0]);
    const qLegFwd = b.addFloatAccessor(
      [0, 0, 0, 1, 0.34, 0, 0, 0.9404, 0, 0, 0, 1, -0.34, 0, 0, 0.9404, 0, 0, 0, 1],
      'VEC4'
    );
    const qLegBack = b.addFloatAccessor(
      [0, 0, 0, 1, -0.34, 0, 0, 0.9404, 0, 0, 0, 1, 0.34, 0, 0, 0.9404, 0, 0, 0, 1],
      'VEC4'
    );
    const animations = [
      {
        name: 'idle',
        samplers: [{ input: tIdle, output: pIdle, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }],
      },
      {
        name: 'run',
        samplers: [
          { input: tRun, output: qLegFwd, interpolation: 'LINEAR' },
          { input: tRun, output: qLegBack, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 6, path: 'rotation' } },
          { sampler: 1, target: { node: 7, path: 'rotation' } },
          { sampler: 1, target: { node: 3, path: 'rotation' } },
          { sampler: 0, target: { node: 4, path: 'rotation' } },
        ],
      },
    ];

    const bufferInfo = b.toBase64Uri();
    const gltfDoc = {
      asset: {
        version: '2.0',
        generator: 'Lumina Open-World HumanoidRig Template Generator v1.3.6',
        copyright: "Lumina: Meadow's Edge (1 unit = 1m, +Z forward, Y = 0 ground)",
      },
      scene: 0,
      scenes: [{ name: 'Lumina_Humanoid_Template', nodes: [0] }],
      nodes,
      meshes,
      materials,
      animations,
      buffers: [bufferInfo],
      bufferViews: b.bufferViews,
      accessors: b.accessors,
    };

    return {
      filename: GLTF_TEMPLATE_PRESETS.humanoid_player.filename,
      json: JSON.stringify(gltfDoc, null, 2),
    };
  }

  const materials = [
    {
      name: 'Base_Material',
      pbrMetallicRoughness: {
        baseColorFactor: key === 'prop_shop_station' ? [0.42, 0.34, 0.28, 1] : [0.32, 0.56, 0.36, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.78,
      },
    },
    {
      name: 'Accent_Material',
      pbrMetallicRoughness: {
        baseColorFactor: key === 'prop_shop_station' ? [0.96, 0.68, 0.22, 1] : [0.22, 0.82, 0.68, 1],
        metallicFactor: 0.25,
        roughnessFactor: 0.42,
      },
      emissiveFactor: key === 'prop_static' ? [0, 0, 0] : [0.18, 0.14, 0.05],
    },
  ];

  const baseGeo =
    key === 'prop_shop_station'
      ? buildBoxGeometry(0.95, 0.0, 0.95, 0.65)
      : buildBoxGeometry(0.45, 0.0, 1.0, 0.45);
  const topGeo =
    key === 'prop_shop_station'
      ? buildBoxGeometry(0.32, 1.2, 1.75, 0.32)
      : buildBoxGeometry(0.7, 1.0, 2.05, 0.7);

  const meshes = [
    b.addMesh(baseGeo, 0, 'Base_Mesh'),
    b.addMesh(topGeo, 1, key === 'prop_shop_station' ? 'Emblem_Mesh' : 'Top_Mesh'),
  ];

  // Default embedded VFX metadata (editable in Blender Custom Properties or raw .gltf JSON)
  const vfxExtrasByPreset = {
    prop_static: {
      luminaAssetVfx: { preset: 'NONE', color: '#34d399', intensity: 1.0, speed: 1.0, radius: 1.4 },
      luminaPlayerEffect: { preset: 'NONE', color: '#34d399', durationSec: 1.2, intensity: 1.0, bodyAnim: 'NONE' },
    },
    prop_interactive: {
      luminaAssetVfx: { preset: 'WIND_SWIRL', color: '#06b6d4', intensity: 1.1, speed: 1.3, radius: 1.3 },
      luminaPlayerEffect: { preset: 'SPEED_SURGE', color: '#06b6d4', durationSec: 4.0, intensity: 1.1, bodyAnim: 'NONE' },
    },
    prop_shop_station: {
      luminaAssetVfx: { preset: 'GOLDEN_SPARKLE', color: '#f59e0b', intensity: 1.0, speed: 0.9, radius: 1.45 },
      luminaPlayerEffect: { preset: 'SHIELD_BLESS', color: '#f59e0b', durationSec: 1.2, intensity: 0.95, bodyAnim: 'NONE' },
    },
    prop_player_vfx: {
      luminaAssetVfx: { preset: 'HEAL_MOTES', color: '#34d399', intensity: 1.15, speed: 1.0, radius: 1.6 },
      luminaPlayerEffect: { preset: 'HEAL_AURA', color: '#34d399', durationSec: 1.4, intensity: 1.05, bodyAnim: 'CHEER_LIFT' },
    },
  };
  const luminaExtras = {
    ...(vfxExtrasByPreset[key] || vfxExtrasByPreset.prop_interactive),
    luminaAssetVfxPresets: ASSET_AMBIENT_VFX_PRESETS,
    luminaPlayerEffectPresets: PLAYER_EFFECT_PRESETS,
    luminaPlayerEffectBodyAnims: PLAYER_EFFECT_BODY_ANIMS,
  };

  // Nodes: 0=Root, 1=Body/Base, 2=Moving_Part/Emblem/Aura_Emitter, 3=VFX_Origin, 4=Interact_Socket, 5=PlayerVFX_Socket
  const nodes = [
    { name: 'Root', children: [1, 2, 3, 4, 5], extras: luminaExtras },
    { name: key === 'prop_shop_station' ? 'Base_Stand' : 'Body', mesh: 0 },
    {
      name:
        key === 'prop_static'
          ? 'Top_Canopy'
          : key === 'prop_shop_station'
            ? 'Emblem_Float'
            : key === 'prop_player_vfx'
              ? 'Aura_Emitter'
              : 'Moving_Part',
      mesh: 1,
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    { name: 'VFX_Origin', translation: [0, 1.35, 0] },
    { name: 'Interact_Socket', translation: [0, 1.1, 0.9] },
    { name: 'PlayerVFX_Socket', translation: [0, 0.9, 0] },
  ];

  // Animation helpers targeting Node 2 (Moving_Part / Emblem_Float / Top_Canopy)
  const animations = [];

  // 1. idle (gentle hover / breath)
  {
    const tAcc = b.addFloatAccessor([0, 1.0, 2.0], 'SCALAR', [0], [2.0]);
    const pAcc = b.addFloatAccessor([0, 0, 0, 0, 0.14, 0, 0, 0, 0], 'VEC3');
    animations.push({
      name: 'idle',
      samplers: [{ input: tAcc, output: pAcc, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 2, path: 'translation' } }],
    });
  }

  if (key === 'prop_interactive' || key === 'prop_player_vfx') {
    // 2. trigger_activate (bounce / squash & stretch)
    const tAcc = b.addFloatAccessor([0, 0.18, 0.42, 0.65], 'SCALAR', [0], [0.65]);
    const sAcc = b.addFloatAccessor(
      [1, 1, 1, 1.24, 0.72, 1.24, 0.88, 1.26, 0.88, 1, 1, 1],
      'VEC3'
    );
    animations.push({
      name: 'trigger_activate',
      samplers: [{ input: tAcc, output: sAcc, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 2, path: 'scale' } }],
    });

    // 3. harvest_shake or player_vfx_pulse
    if (key === 'prop_player_vfx') {
      const tP = b.addFloatAccessor([0, 0.75, 1.5], 'SCALAR', [0], [1.5]);
      const sP = b.addFloatAccessor([1, 1, 1, 1.14, 1.14, 1.14, 1, 1, 1], 'VEC3');
      const qP = b.addFloatAccessor([0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, -1], 'VEC4');
      animations.push({
        name: 'player_vfx_pulse',
        samplers: [
          { input: tP, output: sP, interpolation: 'LINEAR' },
          { input: tP, output: qP, interpolation: 'LINEAR' },
        ],
        channels: [
          { sampler: 0, target: { node: 2, path: 'scale' } },
          { sampler: 1, target: { node: 2, path: 'rotation' } },
        ],
      });
    } else {
      const t2 = b.addFloatAccessor([0, 0.1, 0.22, 0.34, 0.45], 'SCALAR', [0], [0.45]);
      const q2 = b.addFloatAccessor(
        [
          0, 0, 0, 1,
          0, 0, 0.11, 0.9939,
          0, 0, -0.11, 0.9939,
          0, 0, 0.06, 0.9982,
          0, 0, 0, 1,
        ],
        'VEC4'
      );
      animations.push({
        name: 'harvest_shake',
        samplers: [{ input: t2, output: q2, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }],
      });
    }
  }

  if (key === 'prop_shop_station') {
    // 2. interact (emblem spin + lift)
    const tAcc = b.addFloatAccessor([0, 0.4, 0.8], 'SCALAR', [0], [0.8]);
    const qAcc = b.addFloatAccessor(
      [0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, -1],
      'VEC4'
    );
    const pAcc = b.addFloatAccessor([0, 0, 0, 0, 0.28, 0, 0, 0, 0], 'VEC3');
    animations.push({
      name: 'interact',
      samplers: [
        { input: tAcc, output: qAcc, interpolation: 'LINEAR' },
        { input: tAcc, output: pAcc, interpolation: 'LINEAR' },
      ],
      channels: [
        { sampler: 0, target: { node: 2, path: 'rotation' } },
        { sampler: 1, target: { node: 2, path: 'translation' } },
      ],
    });
  }

  const bufferInfo = b.toBase64Uri();
  const gltfDoc = {
    asset: {
      version: '2.0',
      generator: 'Lumina Open-World PropRig Template Generator v1.3',
      copyright: 'Lumina: Meadow\'s Edge (1 unit = 1m, +Z forward, Y = 0 ground)',
      extras: luminaExtras,
    },
    scene: 0,
    scenes: [{ name: 'Lumina_Template_Scene', nodes: [0] }],
    nodes,
    meshes,
    materials,
    animations,
    buffers: [bufferInfo],
    bufferViews: b.bufferViews,
    accessors: b.accessors,
  };

  return {
    filename: GLTF_TEMPLATE_PRESETS[key].filename,
    json: JSON.stringify(gltfDoc, null, 2),
  };
}
