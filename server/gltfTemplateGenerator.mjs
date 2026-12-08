/**
 * Canonical PropRig .gltf 2.0 Template Generator (Blender-ready, 1 unit = 1m, +Z forward, Y = 0 ground).
 * Generates clean self-contained JSON .gltf files with embedded base64 buffers, named sockets,
 * and working sample AnimationClips so creators can import directly into Blender and export .glb.
 */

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
      vi: 'Gồm Root, Base_Stand, Emblem_Float, sockets Interact_Socket & VFX_Origin cùng 2 animation mẫu: "idle", "interact".',
      en: 'Includes Root, Base_Stand, Emblem_Float, Interact_Socket & VFX_Origin, plus 2 sample clips: "idle", "interact".',
    },
  },
};

export function generateGltfTemplate(presetKey) {
  const key = presetKey in GLTF_TEMPLATE_PRESETS ? presetKey : 'prop_interactive';
  const b = new GltfBuilder();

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

  // Nodes: 0=Root, 1=Body/Base, 2=Moving_Part/Emblem, 3=VFX_Origin, 4=Interact_Socket
  const nodes = [
    { name: 'Root', children: [1, 2, 3, 4] },
    { name: key === 'prop_shop_station' ? 'Base_Stand' : 'Body', mesh: 0 },
    {
      name:
        key === 'prop_static'
          ? 'Top_Canopy'
          : key === 'prop_shop_station'
            ? 'Emblem_Float'
            : 'Moving_Part',
      mesh: 1,
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    { name: 'VFX_Origin', translation: [0, 1.35, 0] },
    { name: 'Interact_Socket', translation: [0, 1.1, 0.9] },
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

  if (key === 'prop_interactive') {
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

    // 3. harvest_shake (quick shake left/right)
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
      generator: 'Lumina Open-World PropRig Template Generator v1.2',
      copyright: 'Lumina: Meadow\'s Edge (1 unit = 1m, +Z forward, Y = 0 ground)',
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
