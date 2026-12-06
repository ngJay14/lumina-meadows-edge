/**
 * Parameterized 3-Rig `.gltf` 2.0 Template Generator for Lumina — Meadow's Edge.
 * Serves canonical glTF 2.0 JSON templates for all 13 categories via:
 *   GET /api/admin/templates/:category.gltf
 *
 * Conventions:
 * - 1 unit = 1 meter
 * - Forward = +Z, Ground = Y = 0
 * - Clean self-contained glTF 2.0 JSON with embedded base64 buffer (opens directly in Blender & Three.js)
 * - 3 Core Rigs: HumanoidRig, CreatureRig, PropRig
 */

import { SKIN_CATEGORIES } from './glbParser.mjs';

const HUMANOID_CHARACTER_CLIPS = [
  // Locomotion & States
  { name: 'idle', duration: 1.6 },
  { name: 'walk', duration: 0.8 },
  { name: 'run', duration: 0.5 },
  { name: 'dash_roll', duration: 0.35 },
  { name: 'jump', duration: 0.6 },
  { name: 'fall', duration: 0.5 },
  { name: 'interact', duration: 0.8 },
  { name: 'drink_potion', duration: 1.1 },
  { name: 'sit_rest', duration: 1.4 },
  { name: 'downed', duration: 1.2 },
  { name: 'revive_ally', duration: 1.5 },
  { name: 'hit_react', duration: 0.3 },
  { name: 'death', duration: 1.2 },
  // Multi-Weapon
  { name: 'sword_atk_1', duration: 0.42 },
  { name: 'sword_atk_2', duration: 0.42 },
  { name: 'sword_atk_3', duration: 0.55 },
  { name: 'sword_skill', duration: 0.75 },
  { name: 'greatsword_atk_1', duration: 0.7 },
  { name: 'bow_draw', duration: 0.5 },
  { name: 'bow_release', duration: 0.32 },
  { name: 'staff_cast', duration: 0.65 },
  { name: 'staff_channel', duration: 1.0 },
  { name: 'spear_thrust', duration: 0.45 },
  { name: 'spear_sweep', duration: 0.58 },
  { name: 'dagger_combo', duration: 0.4 },
  { name: 'shield_block', duration: 0.5 },
  // Emotes
  { name: 'emote_wave', duration: 1.2 },
  { name: 'emote_cheer', duration: 1.3 },
  { name: 'emote_bow', duration: 1.2 },
  { name: 'emote_dance', duration: 2.0 },
  { name: 'emote_point', duration: 0.9 },
  { name: 'emote_sit', duration: 1.2 },
  { name: 'emote_thumbs_up', duration: 1.0 },
  { name: 'emote_taunt', duration: 1.1 },
];

const HUMANOID_NPC_CLIPS = [
  { name: 'idle', duration: 1.8 },
  { name: 'walk', duration: 0.9 },
  { name: 'talk', duration: 1.4 },
  { name: 'greet', duration: 1.1 },
  { name: 'trade', duration: 1.2 },
  { name: 'farewell', duration: 1.0 },
];

const CREATURE_MOB_CLIPS = [
  { name: 'idle', duration: 1.4 },
  { name: 'move', duration: 0.65 },
  { name: 'hit_react', duration: 0.3 },
  { name: 'death', duration: 1.0 },
  { name: 'attack_1', duration: 0.55 },
  { name: 'attack_2', duration: 0.65 },
  { name: 'skill_cast', duration: 0.9 },
];

const CREATURE_BOSS_CLIPS = [
  ...CREATURE_MOB_CLIPS,
  { name: 'phase_shift', duration: 1.6 },
];

const PROP_CLIPS_BY_CATEGORY = {
  weapon: [
    { name: 'idle_drop', duration: 1.6 },
    { name: 'equip_swing', duration: 0.45 },
    { name: 'skill_active', duration: 0.8 },
  ],
  item: [
    { name: 'idle_drop', duration: 1.6 },
    { name: 'use_activate', duration: 0.6 },
  ],
  asset: [
    { name: 'idle', duration: 2.0 },
    { name: 'trigger_activate', duration: 0.7 },
    { name: 'harvest_shake', duration: 0.5 },
  ],
  special_asset: [
    { name: 'idle', duration: 2.0 },
    { name: 'trigger_activate', duration: 0.7 },
    { name: 'harvest_shake', duration: 0.5 },
  ],
  chest: [
    { name: 'idle_closed', duration: 1.2 },
    { name: 'open', duration: 0.8 },
    { name: 'idle_open', duration: 1.2 },
  ],
  portal: [
    { name: 'idle_locked', duration: 2.0 },
    { name: 'activate', duration: 1.2 },
    { name: 'idle_active', duration: 2.0 },
  ],
  store: [
    { name: 'idle', duration: 2.0 },
    { name: 'interact', duration: 0.9 },
  ],
  currency: [
    { name: 'drop_bounce', duration: 0.6 },
    { name: 'idle_spin', duration: 1.5 },
  ],
  vfx: [
    { name: 'play_once', duration: 0.7 },
    { name: 'loop', duration: 1.4 },
  ],
};

/**
 * Category metadata mapping each of the 13 categories to one of the 3 Core Rigs.
 */
export const TEMPLATE_CATEGORY_SPECS = Object.freeze({
  character: { rig: 'HumanoidRig', height: 1.75, width: 0.6, depth: 0.45, color: [0.24, 0.54, 0.88, 1], clips: HUMANOID_CHARACTER_CLIPS },
  npc: { rig: 'HumanoidRig', height: 1.72, width: 0.58, depth: 0.42, color: [0.3, 0.75, 0.55, 1], clips: HUMANOID_NPC_CLIPS },
  mob: { rig: 'CreatureRig', height: 1.15, width: 0.85, depth: 1.0, color: [0.85, 0.35, 0.28, 1], clips: CREATURE_MOB_CLIPS },
  boss: { rig: 'CreatureRig', height: 2.8, width: 1.8, depth: 2.0, color: [0.68, 0.2, 0.78, 1], clips: CREATURE_BOSS_CLIPS },
  weapon: { rig: 'PropRig', height: 1.1, width: 0.16, depth: 0.22, color: [0.92, 0.74, 0.28, 1], clips: PROP_CLIPS_BY_CATEGORY.weapon, hasGripSocket: true },
  item: { rig: 'PropRig', height: 0.45, width: 0.35, depth: 0.35, color: [0.28, 0.82, 0.72, 1], clips: PROP_CLIPS_BY_CATEGORY.item },
  asset: { rig: 'PropRig', height: 2.2, width: 1.1, depth: 1.1, color: [0.32, 0.62, 0.32, 1], clips: PROP_CLIPS_BY_CATEGORY.asset },
  special_asset: { rig: 'PropRig', height: 1.6, width: 1.0, depth: 1.0, color: [0.95, 0.55, 0.18, 1], clips: PROP_CLIPS_BY_CATEGORY.special_asset },
  chest: { rig: 'PropRig', height: 0.85, width: 1.05, depth: 0.75, color: [0.84, 0.62, 0.22, 1], clips: PROP_CLIPS_BY_CATEGORY.chest },
  portal: { rig: 'PropRig', height: 2.8, width: 1.8, depth: 0.6, color: [0.45, 0.35, 0.95, 1], clips: PROP_CLIPS_BY_CATEGORY.portal },
  store: { rig: 'PropRig', height: 2.4, width: 2.2, depth: 1.6, color: [0.76, 0.48, 0.28, 1], clips: PROP_CLIPS_BY_CATEGORY.store },
  currency: { rig: 'PropRig', height: 0.35, width: 0.35, depth: 0.12, color: [0.98, 0.82, 0.2, 1], clips: PROP_CLIPS_BY_CATEGORY.currency },
  vfx: { rig: 'PropRig', height: 1.0, width: 1.0, depth: 1.0, color: [0.95, 0.42, 0.85, 1], clips: PROP_CLIPS_BY_CATEGORY.vfx },
});

/**
 * Helper for packing aligned binary chunks into a single glTF buffer.
 */
class GltfBufferBuilder {
  constructor() {
    this.chunks = [];
    this.byteLength = 0;
    this.bufferViews = [];
    this.accessors = [];
  }

  _pad4() {
    const rem = this.byteLength % 4;
    if (rem !== 0) {
      const pad = 4 - rem;
      this.chunks.push(Buffer.alloc(pad));
      this.byteLength += pad;
    }
  }

  addBufferView(typedArray, target = undefined) {
    this._pad4();
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const byteOffset = this.byteLength;
    this.chunks.push(raw);
    this.byteLength += raw.length;
    const bv = {
      buffer: 0,
      byteOffset,
      byteLength: raw.length,
    };
    if (target !== undefined) bv.target = target;
    const index = this.bufferViews.length;
    this.bufferViews.push(bv);
    return index;
  }

  addAccessor(typedArray, { componentType, type, target = undefined, computeMinMax = false }) {
    const bufferView = this.addBufferView(typedArray, target);
    const componentsPerElem =
      type === 'SCALAR' ? 1 : type === 'VEC2' ? 2 : type === 'VEC3' ? 3 : type === 'VEC4' ? 4 : 16;
    const count = Math.floor(typedArray.length / componentsPerElem);
    const accessor = {
      bufferView,
      componentType,
      count,
      type,
    };
    if (computeMinMax && count > 0) {
      const min = new Array(componentsPerElem).fill(Infinity);
      const max = new Array(componentsPerElem).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < componentsPerElem; c++) {
          const v = typedArray[i * componentsPerElem + c];
          if (v < min[c]) min[c] = v;
          if (v > max[c]) max[c] = v;
        }
      }
      accessor.min = min;
      accessor.max = max;
    }
    const index = this.accessors.length;
    this.accessors.push(accessor);
    return index;
  }

  toBase64Uri() {
    this._pad4();
    const full = Buffer.concat(this.chunks, this.byteLength);
    return {
      byteLength: full.length,
      uri: `data:application/octet-stream;base64,${full.toString('base64')}`,
    };
  }
}

/**
 * Generates a grounded box mesh (`Y = 0` at bottom, centered on X/Z, facing `+Z`).
 */
function buildBoxGeometry(width, height, depth) {
  const hw = width / 2;
  const hd = depth / 2;
  const y0 = 0;
  const y1 = height;

  // 24 vertices (4 per face) with crisp normals
  const positions = new Float32Array([
    // +Z (Front)
    -hw, y0, hd,  hw, y0, hd,  hw, y1, hd,  -hw, y1, hd,
    // -Z (Back)
     hw, y0, -hd, -hw, y0, -hd, -hw, y1, -hd,  hw, y1, -hd,
    // +Y (Top)
    -hw, y1, hd,  hw, y1, hd,  hw, y1, -hd, -hw, y1, -hd,
    // -Y (Bottom)
    -hw, y0, -hd,  hw, y0, -hd,  hw, y0, hd, -hw, y0, hd,
    // +X (Right)
     hw, y0, hd,  hw, y0, -hd,  hw, y1, -hd,  hw, y1, hd,
    // -X (Left)
    -hw, y0, -hd, -hw, y0, hd,  -hw, y1, hd, -hw, y1, -hd,
  ]);

  const normals = new Float32Array([
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
  ]);

  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
    20, 21, 22, 20, 22, 23,
  ]);

  // Skinning attributes (all bound to joint 0 = Root/Hips/Body for clean Blender import)
  const joints = new Uint16Array(24 * 4);
  const weights = new Float32Array(24 * 4);
  for (let i = 0; i < 24; i++) {
    joints[i * 4] = 0;
    weights[i * 4] = 1.0;
  }

  return { positions, normals, indices, joints, weights };
}

/**
 * Identity 4x4 column-major matrix repeated `count` times for inverseBindMatrices.
 */
function buildIdentityInverseBindMatrices(count) {
  const mat = new Float32Array(count * 16);
  for (let i = 0; i < count; i++) {
    const base = i * 16;
    mat[base + 0] = 1;
    mat[base + 5] = 1;
    mat[base + 10] = 1;
    mat[base + 15] = 1;
  }
  return mat;
}

/**
 * Builds the node hierarchy for each of the 3 Core Rigs.
 */
function buildRigNodes(spec, meshIndex) {
  if (spec.rig === 'HumanoidRig') {
    const nodes = [
      { name: 'Root', children: [1, 13] }, // 0
      { name: 'Hips', translation: [0, 0.92, 0], children: [2, 6, 7] }, // 1
      { name: 'Torso', translation: [0, 0.35, 0], children: [3, 4, 5, 10] }, // 2
      { name: 'Head', translation: [0, 0.38, 0], children: [11] }, // 3
      { name: 'LeftArm', translation: [0.32, 0.16, 0], children: [9] }, // 4
      { name: 'RightArm', translation: [-0.32, 0.16, 0], children: [8] }, // 5
      { name: 'LeftLeg', translation: [0.14, -0.45, 0] }, // 6
      { name: 'RightLeg', translation: [-0.14, -0.45, 0] }, // 7
      { name: 'RightHand_Socket', translation: [0, -0.42, 0.12] }, // 8
      { name: 'LeftHand_Socket', translation: [0, -0.42, 0.12] }, // 9
      { name: 'Back_Socket', translation: [0, 0.08, -0.22] }, // 10
      { name: 'Head_VFX_Socket', translation: [0, 0.32, 0] }, // 11
      { name: 'VFX_Origin', translation: [0, 0.9, 0.35] }, // 12
      { name: 'PlaceholderMesh', mesh: meshIndex, skin: 0 }, // 13
    ];
    // Attach VFX_Origin to Root
    nodes[0].children.push(12);
    return {
      nodes,
      jointIndices: [1, 2, 3, 4, 5, 6, 7],
      primaryAnimNode: 1, // Hips
      secondaryAnimNode: 5, // RightArm
      hasSkin: true,
    };
  }

  if (spec.rig === 'CreatureRig') {
    const h = spec.height;
    const d = spec.depth;
    const nodes = [
      { name: 'Root', children: [1, 5, 6] }, // 0
      { name: 'Body', translation: [0, h * 0.45, 0], children: [2, 3, 4] }, // 1
      { name: 'Head', translation: [0, h * 0.28, d * 0.35] }, // 2
      { name: 'Attack_Origin_1', translation: [0, h * 0.1, d * 0.65] }, // 3
      { name: 'Attack_Origin_2', translation: [0, h * 0.25, d * 0.55] }, // 4
      { name: 'VFX_Origin', translation: [0, h * 0.5, 0] }, // 5
      { name: 'PlaceholderMesh', mesh: meshIndex, skin: 0 }, // 6
    ];
    return {
      nodes,
      jointIndices: [1, 2],
      primaryAnimNode: 1, // Body
      secondaryAnimNode: 2, // Head
      hasSkin: true,
    };
  }

  // PropRig
  const nodes = [
    { name: 'Root', children: [1, 2] }, // 0
    { name: 'VFX_Origin', translation: [0, spec.height * 0.5, 0] }, // 1
    { name: 'PlaceholderMesh', mesh: meshIndex }, // 2
  ];
  if (spec.hasGripSocket) {
    nodes.push({ name: 'Grip_Socket', translation: [0, 0.15, 0] }); // 3
    nodes[0].children.push(3);
  }
  return {
    nodes,
    jointIndices: [],
    primaryAnimNode: 0, // Root
    secondaryAnimNode: 2, // PlaceholderMesh
    hasSkin: false,
  };
}

/**
 * Generates a valid glTF 2.0 JSON object for any of the 13 canonical categories.
 *
 * @param {string} category
 * @returns {{ ok: boolean, error?: string, category?: string, rig?: string, gltf?: object }}
 */
export function generateGltfTemplate(rawCategory) {
  const category = String(rawCategory || '').trim().toLowerCase().replace(/\.gltf$/i, '');
  const spec = TEMPLATE_CATEGORY_SPECS[category];
  if (!spec) {
    return {
      ok: false,
      error: `Category không hợp lệ "${category}". Hỗ trợ: ${SKIN_CATEGORIES.join(', ')}`,
    };
  }

  const builder = new GltfBufferBuilder();
  const box = buildBoxGeometry(spec.width, spec.height, spec.depth);

  const posAcc = builder.addAccessor(box.positions, {
    componentType: 5126,
    type: 'VEC3',
    target: 34962,
    computeMinMax: true,
  });
  const normAcc = builder.addAccessor(box.normals, {
    componentType: 5126,
    type: 'VEC3',
    target: 34962,
  });
  const idxAcc = builder.addAccessor(box.indices, {
    componentType: 5123,
    type: 'SCALAR',
    target: 34963,
    computeMinMax: true,
  });

  const rigInfo = buildRigNodes(spec, 0);
  const primitiveAttributes = {
    POSITION: posAcc,
    NORMAL: normAcc,
  };

  let skins = undefined;
  if (rigInfo.hasSkin) {
    const jointsAcc = builder.addAccessor(box.joints, {
      componentType: 5123,
      type: 'VEC4',
      target: 34962,
    });
    const weightsAcc = builder.addAccessor(box.weights, {
      componentType: 5126,
      type: 'VEC4',
      target: 34962,
    });
    primitiveAttributes.JOINTS_0 = jointsAcc;
    primitiveAttributes.WEIGHTS_0 = weightsAcc;

    const ibmAcc = builder.addAccessor(buildIdentityInverseBindMatrices(rigInfo.jointIndices.length), {
      componentType: 5126,
      type: 'MAT4',
    });
    skins = [
      {
        name: spec.rig,
        inverseBindMatrices: ibmAcc,
        joints: rigInfo.jointIndices,
        skeleton: rigInfo.jointIndices[0],
      },
    ];
  }

  // Build valid sample animation clips (each with 3 keyframes of subtle translation/rotation)
  const animations = spec.clips.map((clip, clipIdx) => {
    const dur = Math.max(0.1, Number(clip.duration) || 1.0);
    const times = new Float32Array([0, dur * 0.5, dur]);
    const timeAcc = builder.addAccessor(times, {
      componentType: 5126,
      type: 'SCALAR',
      computeMinMax: true,
    });

    const baseNode = rigInfo.nodes[rigInfo.primaryAnimNode];
    const baseT = Array.isArray(baseNode.translation) ? baseNode.translation : [0, 0, 0];
    const amp = 0.04 + (clipIdx % 4) * 0.015;
    const translations = new Float32Array([
      baseT[0], baseT[1], baseT[2],
      baseT[0], baseT[1] + amp, baseT[2],
      baseT[0], baseT[1], baseT[2],
    ]);
    const transAcc = builder.addAccessor(translations, {
      componentType: 5126,
      type: 'VEC3',
    });

    const angle = ((clipIdx % 5) + 1) * 0.06;
    const half = angle * 0.5;
    const rotations = new Float32Array([
      0, 0, 0, 1,
      Math.sin(half), 0, 0, Math.cos(half),
      0, 0, 0, 1,
    ]);
    const rotAcc = builder.addAccessor(rotations, {
      componentType: 5126,
      type: 'VEC4',
    });

    return {
      name: clip.name,
      samplers: [
        { input: timeAcc, interpolation: 'LINEAR', output: transAcc },
        { input: timeAcc, interpolation: 'LINEAR', output: rotAcc },
      ],
      channels: [
        { sampler: 0, target: { node: rigInfo.primaryAnimNode, path: 'translation' } },
        { sampler: 1, target: { node: rigInfo.secondaryAnimNode, path: 'rotation' } },
      ],
    };
  });

  const embeddedBuffer = builder.toBase64Uri();

  const gltf = {
    asset: {
      version: '2.0',
      generator: `Lumina 3-Rig Template Generator (${spec.rig})`,
      copyright: 'Lumina — Meadow\'s Edge (1 unit = 1m, +Z forward, Y = 0 ground)',
      extras: {
        category,
        rig: spec.rig,
        units: 'meters',
        forwardAxis: '+Z',
        groundPlane: 'Y=0',
      },
    },
    scene: 0,
    scenes: [
      {
        name: `Lumina_${category}_Template`,
        nodes: [0],
      },
    ],
    nodes: rigInfo.nodes,
    materials: [
      {
        name: `Mat_${category}_Placeholder`,
        pbrMetallicRoughness: {
          baseColorFactor: spec.color,
          metallicFactor: 0.1,
          roughnessFactor: 0.75,
        },
      },
    ],
    meshes: [
      {
        name: `Mesh_${category}_Guide`,
        primitives: [
          {
            attributes: primitiveAttributes,
            indices: idxAcc,
            material: 0,
            mode: 4,
          },
        ],
      },
    ],
    ...(skins ? { skins } : {}),
    animations,
    buffers: [embeddedBuffer],
    bufferViews: builder.bufferViews,
    accessors: builder.accessors,
  };

  return {
    ok: true,
    category,
    rig: spec.rig,
    gltf,
  };
}
