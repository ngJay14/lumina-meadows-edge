/**
 * Terrain Material Library (Client + Server shared, deterministic, zero DOM).
 *
 * Every material can be authored in Blender and shipped as a `.glb` (same blob pipeline as map assets).
 * Built-in materials have `blobSha256 = null` and render from procedural defaults, so a fresh install
 * (or a v1 config without `terrainMaterials`) looks good immediately and upgrades automatically.
 *
 * Kinds:
 *  - GROUND       tileable top-down biome ground (PBR material in glb -> baked into a detail texture array)
 *  - TRAIL        tileable trail / road surface
 *  - WATER        water look (colour + animation params, optional glb `extras.luminaWater`)
 *  - BANK         tileable river / lake shoreline bank (PBR material in glb `Lumina_Bank`)
 *  - BRIDGE       real bridge geometry (Deck / Rail / Post / Ramp nodes), stretched to the computed bridge
 *  - GROUND_COVER Grass_* + Pebble_* meshes instanced per chunk (no colliders) + vertex-shader wind/bend animation
 */

export const TERRAIN_MATERIAL_KINDS = ['GROUND', 'TRAIL', 'WATER', 'BANK', 'BRIDGE', 'GROUND_COVER'];

export const GRASS_SWAY_PRESETS = ['BREEZE', 'WINDY', 'WAVE_FIELD', 'PULSE', 'NONE'];

export const TERRAIN_STYLES = [
  'GRASS',
  'SNOW',
  'SAND',
  'MUD',
  'LEAF',
  'MOSS',
  'DIRT',
  'COBBLE',
  'TIMBER',
  'STONE',
  'ROPE',
  'WATER',
];

export const TERRAIN_GLB_MAX_BYTES = 5 * 1024 * 1024;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function num(v, fallback, min, max, decimals = 3) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  const p = Math.pow(10, decimals);
  return Math.round(clamp(n, min, max) * p) / p;
}

function hex(raw, fallback) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) return raw.trim().toLowerCase();
  return fallback;
}

function loc(raw, vi, en) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    vi: typeof r.vi === 'string' && r.vi.trim() ? r.vi.trim().slice(0, 80) : vi,
    en: typeof r.en === 'string' && r.en.trim() ? r.en.trim().slice(0, 80) : en,
  };
}

const L = (vi, en) => ({ vi, en });

function mat(id, kind, name, style, color, accentColor, params = {}, extra = {}) {
  return {
    id,
    kind,
    name,
    style,
    color,
    accentColor,
    tileSizeM: 4,
    blobSha256: null,
    params,
    isBuiltin: true,
    ...extra,
  };
}

const COVER = (id, name, color, accent, p) =>
  mat(id, 'GROUND_COVER', name, 'GRASS', color, accent, {
    grassDensity: 1,
    grassScaleMin: 0.72,
    grassScaleMax: 1.3,
    grassHeightMult: 1.0,
    grassTipColor: '#94d957',
    swayPreset: 'BREEZE',
    windSpeed: 2.0,
    windStrength: 0.18,
    gustStrength: 0.06,
    windDirectionDeg: 35,
    playerBendRadius: 1.5,
    playerBendStrength: 0.72,
    pebbleDensity: 0.25,
    pebbleScaleMin: 0.07,
    pebbleScaleMax: 0.19,
    ...p,
  });

/** Default library: one GROUND + one GROUND_COVER per default region, plus trails, water, bridges. */
export const DEFAULT_TERRAIN_MATERIALS = [
  // ----- GROUND (one per default region) -----
  mat('ground_grass_lush', 'GROUND', L('Đất Cỏ Xanh Tươi', 'Lush Grass Soil'), 'GRASS', '#4c7a44', '#3a6235'),
  mat('ground_snow', 'GROUND', L('Nền Tuyết Nén', 'Packed Snow'), 'SNOW', '#dae6ee', '#b7cedc'),
  mat('ground_grass_petal', 'GROUND', L('Cỏ Phủ Cánh Hoa', 'Petal-Strewn Grass'), 'GRASS', '#8ba870', '#d69eb0'),
  mat('ground_moss_dark', 'GROUND', L('Rêu Tối Thung Lũng', 'Dark Hollow Moss'), 'MOSS', '#253959', '#3b4d82'),
  mat('ground_leaf_litter', 'GROUND', L('Thảm Lá Rụng', 'Leaf Litter'), 'LEAF', '#9c6838', '#ba5c2f'),
  mat('ground_grass_bamboo', 'GROUND', L('Đất Rừng Trúc', 'Bamboo Floor'), 'GRASS', '#5c8f43', '#7eb854'),
  mat('ground_mud_wet', 'GROUND', L('Bùn Lầy Ẩm Ướt', 'Wet Fen Mud'), 'MUD', '#2f5452', '#244347'),
  mat('ground_sand_red', 'GROUND', L('Cát Đỏ Sa Mạc', 'Red Dune Sand'), 'SAND', '#b55f3c', '#99482a'),
  mat('ground_grass_flower', 'GROUND', L('Đồng Cỏ Hoa', 'Flower Meadow Turf'), 'GRASS', '#769c46', '#9fb856'),
  mat('ground_sand_pale', 'GROUND', L('Cát Biển Nhạt', 'Pale Shore Sand'), 'SAND', '#d9c698', '#c7b07f'),
  // ----- TRAIL -----
  mat('trail_dirt', 'TRAIL', L('Đường Mòn Đất', 'Dirt Trail'), 'DIRT', '#c29e6e', '#a98456'),
  mat('trail_sand', 'TRAIL', L('Đường Mòn Cát', 'Sandy Trail'), 'SAND', '#d8c08c', '#bfa874'),
  mat('trail_snow', 'TRAIL', L('Đường Mòn Tuyết Dẫm', 'Trampled Snow Trail'), 'SNOW', '#c9d6df', '#aebfcb'),
  mat('trail_cobble', 'TRAIL', L('Đường Lát Đá Cuội', 'Cobblestone Road'), 'COBBLE', '#9a9488', '#7d786d'),
  // ----- WATER (params are optional overrides of the global water animation) -----
  mat('water_default', 'WATER', L('Nước Mặc Định', 'Default Water'), 'WATER', '#2b6cb0', '#8fd3e8', {}),
  mat('water_swamp', 'WATER', L('Nước Đầm Lầy', 'Swamp Water'), 'WATER', '#2a6f7d', '#7fb8a4', {
    flowSpeed: 0.35,
    foamWidth: 0.05,
    opacity: 0.8,
  }),
  mat('water_glacial', 'WATER', L('Nước Băng Giá', 'Glacial Water'), 'WATER', '#4f9fc4', '#d5f0fa', {
    flowSpeed: 0.55,
    shimmerStrength: 0.9,
    opacity: 0.78,
  }),
  // ----- BANK (river & lake shorelines) -----
  mat('bank_sand', 'BANK', L('Bờ Cát Vàng Mềm', 'Soft Sandy Bank'), 'SAND', '#bfa982', '#d4c29a', {
    bankWidthExtra: 3.6,
  }),
  mat('bank_pebble', 'BANK', L('Bờ Sỏi Cuội Ven Suối', 'River Pebble Bank'), 'COBBLE', '#9c9689', '#7d786d', {
    bankWidthExtra: 3.8,
  }),
  mat('bank_mud', 'BANK', L('Bờ Bùn Lầy Đầm', 'Muddy Fen Bank'), 'MUD', '#4b574d', '#343e38', {
    bankWidthExtra: 4.2,
  }),
  mat('bank_snow_ice', 'BANK', L('Bờ Tuyết & Băng', 'Frosty Snow Bank'), 'SNOW', '#cde0ec', '#a9c7da', {
    bankWidthExtra: 3.6,
  }),
  mat('bank_moss_stone', 'BANK', L('Bờ Đá Phủ Rêu', 'Mossy Stone Bank'), 'MOSS', '#697c5c', '#4f6148', {
    bankWidthExtra: 3.4,
  }),
  // ----- BRIDGE -----
  mat('bridge_timber', 'BRIDGE', L('Cầu Gỗ Ván', 'Timber Plank Bridge'), 'TIMBER', '#8c5a32', '#5c381c'),
  mat('bridge_stone', 'BRIDGE', L('Cầu Đá Lát Cổ', 'Cobble Stone Bridge'), 'STONE', '#8f969e', '#626970'),
  mat('bridge_rope', 'BRIDGE', L('Cầu Dây Tre', 'Rope & Bamboo Bridge'), 'ROPE', '#b38b4d', '#75532a'),
  // ----- GROUND_COVER (swaying grass + pebbles) -----
  COVER('cover_meadow', L('Cỏ Đung Đưa & Sỏi Đồng Xanh', 'Meadow Swaying Grass & Pebbles'), '#5e964d', '#8a8f86', {
    grassTipColor: '#98db5c',
    swayPreset: 'BREEZE',
  }),
  COVER('cover_snow', L('Cỏ Khô & Đá Tuyết', 'Frost Tufts & Stones'), '#a9c4b4', '#c8d0d6', {
    grassDensity: 0.35,
    grassHeightMult: 0.85,
    grassTipColor: '#d9ece5',
    swayPreset: 'BREEZE',
    windSpeed: 1.6,
    windStrength: 0.14,
    pebbleDensity: 0.55,
    pebbleScaleMax: 0.24,
  }),
  COVER('cover_petal', L('Cỏ Anh Đào Đung Đưa', 'Blossom Swaying Grass'), '#86b067', '#a49a94', {
    grassTipColor: '#e8b6c7',
    swayPreset: 'BREEZE',
    windSpeed: 1.85,
    pebbleDensity: 0.18,
  }),
  COVER('cover_moss', L('Rêu Cỏ Thung Lũng', 'Hollow Moss Tufts'), '#3f7a68', '#5f6b78', {
    grassDensity: 0.8,
    grassHeightMult: 0.9,
    grassTipColor: '#66d9b8',
    swayPreset: 'PULSE',
    windSpeed: 1.4,
    windStrength: 0.14,
    pebbleDensity: 0.3,
  }),
  COVER('cover_leaf', L('Cỏ Úa Mùa Thu', 'Autumn Straw'), '#b88a3c', '#8a6f55', {
    grassDensity: 0.7,
    grassTipColor: '#e6b85c',
    swayPreset: 'WINDY',
    windSpeed: 2.35,
    windStrength: 0.22,
    pebbleDensity: 0.3,
  }),
  COVER('cover_bamboo', L('Cỏ Rừng Trúc', 'Bamboo Undergrowth'), '#74a84a', '#8c9482', {
    grassHeightMult: 1.15,
    grassTipColor: '#a6dc64',
    swayPreset: 'WAVE_FIELD',
    windSpeed: 2.1,
    pebbleDensity: 0.2,
  }),
  COVER('cover_fen', L('Cỏ Sậy Đầm Lầy', 'Fen Reeds'), '#4d7f6e', '#59666a', {
    grassDensity: 0.9,
    grassHeightMult: 1.25,
    grassTipColor: '#82b596',
    swayPreset: 'BREEZE',
    windSpeed: 1.5,
    pebbleDensity: 0.4,
  }),
  COVER('cover_dune', L('Cỏ Khô Cát Đỏ', 'Dune Scrub'), '#a98a4a', '#a8683f', {
    grassDensity: 0.25,
    grassHeightMult: 0.8,
    grassTipColor: '#d9b56c',
    swayPreset: 'WINDY',
    windSpeed: 2.8,
    windStrength: 0.26,
    gustStrength: 0.11,
    pebbleDensity: 0.6,
    pebbleScaleMax: 0.22,
  }),
  COVER('cover_flower', L('Đồng Cỏ Hoa Sóng Gió', 'Dense Flower Turf'), '#7fae4c', '#a29a88', {
    grassDensity: 1.2,
    grassHeightMult: 1.1,
    grassTipColor: '#c8ec68',
    swayPreset: 'WAVE_FIELD',
    windSpeed: 2.25,
    windStrength: 0.22,
    pebbleDensity: 0.12,
  }),
  COVER('cover_shore', L('Cỏ Biển & Sỏi Cuội', 'Shore Grass & Cobbles'), '#9bb56a', '#b8b1a2', {
    grassDensity: 0.4,
    grassHeightMult: 1.15,
    grassTipColor: '#d2de92',
    swayPreset: 'WINDY',
    windSpeed: 2.6,
    windStrength: 0.25,
    gustStrength: 0.1,
    pebbleDensity: 0.95,
    pebbleScaleMax: 0.26,
  }),
];

/** Default region -> material wiring (used when a region has no explicit ids). */
export const DEFAULT_REGION_TERRAIN = {
  the_greenwood: { ground: 'ground_grass_lush', cover: 'cover_meadow' },
  snowfell_hills: { ground: 'ground_snow', cover: 'cover_snow' },
  cherry_grove: { ground: 'ground_grass_petal', cover: 'cover_petal' },
  mushroom_hollow: { ground: 'ground_moss_dark', cover: 'cover_moss' },
  autumn_wood: { ground: 'ground_leaf_litter', cover: 'cover_leaf' },
  bamboo_hush: { ground: 'ground_grass_bamboo', cover: 'cover_bamboo' },
  misty_fen: { ground: 'ground_mud_wet', cover: 'cover_fen' },
  red_dunes: { ground: 'ground_sand_red', cover: 'cover_dune' },
  flower_meadow: { ground: 'ground_grass_flower', cover: 'cover_flower' },
  the_quiet_shore: { ground: 'ground_sand_pale', cover: 'cover_shore' },
};

export const FALLBACK_GROUND_ID = 'ground_grass_lush';
export const FALLBACK_COVER_ID = 'cover_meadow';
export const FALLBACK_TRAIL_ID = 'trail_dirt';
export const FALLBACK_BRIDGE_ID = 'bridge_timber';
export const FALLBACK_WATER_ID = 'water_default';
export const FALLBACK_BANK_ID = 'bank_sand';

export const DEFAULT_TERRAIN_SURFACES = {
  trailMaterialId: FALLBACK_TRAIL_ID,
  bridgeMaterialId: FALLBACK_BRIDGE_ID,
  bankMaterialId: FALLBACK_BANK_ID,
};

const PARAM_LIMITS = {
  grassDensity: [0, 2.0],
  grassScaleMin: [0.3, 3.0],
  grassScaleMax: [0.35, 3.5],
  grassHeightMult: [0.4, 2.5],
  windSpeed: [0, 6.0],
  windStrength: [0, 0.6],
  gustStrength: [0, 0.3],
  windDirectionDeg: [0, 360],
  playerBendRadius: [0, 3.5],
  playerBendStrength: [0, 1.5],
  pebbleDensity: [0, 2],
  pebbleScaleMin: [0.03, 0.6],
  pebbleScaleMax: [0.04, 0.9],
  flowSpeed: [0, 3],
  foamWidth: [0, 0.35],
  opacity: [0.3, 1],
  waveScale: [0.3, 3],
  shimmerStrength: [0, 1.5],
  bankWidthExtra: [1.0, 8.0],
};

function sanitizeParams(raw, fallback) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const key of Object.keys(PARAM_LIMITS)) {
    const [lo, hi] = PARAM_LIMITS[key];
    if (key in src) out[key] = num(src[key], fallback?.[key] ?? lo, lo, hi, 3);
    else if (fallback && key in fallback) out[key] = fallback[key];
  }
  if ('swayPreset' in src || (fallback && 'swayPreset' in fallback)) {
    out.swayPreset = GRASS_SWAY_PRESETS.includes(src.swayPreset)
      ? src.swayPreset
      : fallback?.swayPreset || 'BREEZE';
  }
  if ('grassTipColor' in src || (fallback && 'grassTipColor' in fallback)) {
    out.grassTipColor = hex(src.grassTipColor, fallback?.grassTipColor || '#94d957');
  }
  if (typeof out.grassScaleMin === 'number' && typeof out.grassScaleMax === 'number') {
    out.grassScaleMax = Math.max(out.grassScaleMax, out.grassScaleMin);
  }
  if (typeof out.pebbleScaleMin === 'number' && typeof out.pebbleScaleMax === 'number') {
    out.pebbleScaleMax = Math.max(out.pebbleScaleMax, out.pebbleScaleMin);
  }
  return out;
}

export function sanitizeTerrainMaterial(raw, builtin = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const kind = TERRAIN_MATERIAL_KINDS.includes(src.kind) ? src.kind : builtin?.kind || 'GROUND';
  const id =
    builtin?.id ||
    (typeof src.id === 'string' && /^[a-z0-9_-]{2,48}$/.test(src.id.trim().toLowerCase())
      ? src.id.trim().toLowerCase()
      : '');
  if (!id) return null;
  const style = TERRAIN_STYLES.includes(src.style) ? src.style : builtin?.style || 'GRASS';
  const sha =
    typeof src.blobSha256 === 'string' && /^[a-f0-9]{64}$/.test(src.blobSha256.trim())
      ? src.blobSha256.trim()
      : src.blobSha256 === null
        ? null
        : builtin?.blobSha256 || null;
  const mm = src.modelMeta && typeof src.modelMeta === 'object' ? src.modelMeta : null;
  const out = {
    id,
    kind: builtin?.kind || kind,
    name: loc(src.name, builtin?.name?.vi || 'Vật liệu mới', builtin?.name?.en || 'New Material'),
    style,
    color: hex(src.color, builtin?.color || '#4c7a44'),
    accentColor: hex(src.accentColor, builtin?.accentColor || '#3a6235'),
    tileSizeM: num(src.tileSizeM, builtin?.tileSizeM ?? 4, 0.5, 32, 2),
    blobSha256: sha,
    params: sanitizeParams(src.params, builtin?.params),
    isBuiltin: Boolean(builtin),
  };
  if (mm) {
    out.modelMeta = {
      filename: typeof mm.filename === 'string' ? mm.filename.slice(0, 120) : '',
      sizeBytes: Math.max(0, Math.round(Number(mm.sizeBytes) || 0)),
      materialNames: Array.isArray(mm.materialNames) ? mm.materialNames.slice(0, 16).map((s) => String(s).slice(0, 64)) : [],
      nodeNames: Array.isArray(mm.nodeNames) ? mm.nodeNames.slice(0, 48).map((s) => String(s).slice(0, 64)) : [],
    };
  }
  return out;
}

/** Always returns built-ins (with Admin overrides merged by id) + custom materials (max 64). */
export function sanitizeTerrainMaterials(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const byId = new Map();
  for (const item of list) {
    if (item && typeof item === 'object' && typeof item.id === 'string') {
      byId.set(item.id.trim().toLowerCase(), item);
    }
  }
  const out = [];
  const seen = new Set();
  for (const b of DEFAULT_TERRAIN_MATERIALS) {
    const merged = sanitizeTerrainMaterial(byId.get(b.id) || {}, b);
    if (merged) {
      out.push(merged);
      seen.add(merged.id);
    }
  }
  for (const item of list) {
    if (out.length >= 80) break;
    const m = sanitizeTerrainMaterial(item, null);
    if (m && !seen.has(m.id)) {
      out.push(m);
      seen.add(m.id);
    }
  }
  return out;
}

export function findTerrainMaterial(materials, id, kind) {
  if (!Array.isArray(materials)) return null;
  for (let i = 0; i < materials.length; i++) {
    const m = materials[i];
    if (m.id === id && (!kind || m.kind === kind)) return m;
  }
  return null;
}

/** Resolve an id of a given kind, falling back to `fallbackId` (always a built-in) when missing. */
export function resolveTerrainMaterial(materials, id, kind, fallbackId) {
  return (
    findTerrainMaterial(materials, id, kind) ||
    findTerrainMaterial(materials, fallbackId, kind) ||
    findTerrainMaterial(DEFAULT_TERRAIN_MATERIALS, fallbackId, kind)
  );
}

export function sanitizeRegionTerrainRefs(rawRegion, regionId, materials) {
  const def = DEFAULT_REGION_TERRAIN[regionId] || {
    ground: FALLBACK_GROUND_ID,
    cover: FALLBACK_COVER_ID,
  };
  const g = typeof rawRegion?.groundMaterialId === 'string' ? rawRegion.groundMaterialId : def.ground;
  const rawCover = rawRegion?.groundCoverId;
  // Explicit null / empty string disables grass & pebbles for this region; undefined upgrades legacy configs to default.
  const groundCoverId =
    rawCover === null || rawCover === ''
      ? null
      : typeof rawCover === 'string' && findTerrainMaterial(materials, rawCover, 'GROUND_COVER')
        ? rawCover
        : def.cover;
  return {
    groundMaterialId: findTerrainMaterial(materials, g, 'GROUND') ? g : def.ground,
    groundCoverId,
  };
}

export function sanitizeTerrainSurfaces(raw, materials) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const t = typeof src.trailMaterialId === 'string' ? src.trailMaterialId : FALLBACK_TRAIL_ID;
  const b = typeof src.bridgeMaterialId === 'string' ? src.bridgeMaterialId : FALLBACK_BRIDGE_ID;
  const k = typeof src.bankMaterialId === 'string' ? src.bankMaterialId : FALLBACK_BANK_ID;
  return {
    trailMaterialId: findTerrainMaterial(materials, t, 'TRAIL') ? t : FALLBACK_TRAIL_ID,
    bridgeMaterialId: findTerrainMaterial(materials, b, 'BRIDGE') ? b : FALLBACK_BRIDGE_ID,
    bankMaterialId: findTerrainMaterial(materials, k, 'BANK') ? k : FALLBACK_BANK_ID,
  };
}

export function sanitizeWaterMaterialRef(raw, materials) {
  if (typeof raw !== 'string' || !raw) return FALLBACK_WATER_ID;
  return findTerrainMaterial(materials, raw, 'WATER') ? raw : FALLBACK_WATER_ID;
}

export function sanitizeBankMaterialRef(raw, materials, fallbackId = FALLBACK_BANK_ID) {
  if (typeof raw === 'string' && raw && findTerrainMaterial(materials, raw, 'BANK')) return raw;
  return findTerrainMaterial(materials, fallbackId, 'BANK') ? fallbackId : FALLBACK_BANK_ID;
}
