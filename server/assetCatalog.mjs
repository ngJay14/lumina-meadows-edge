/**
 * Canonical 3D Asset Catalog for Lumina: Meadow's Edge.
 * Lists all hot-swappable .glb assets across characters, weapons, enemies, boss, props, and VFX.
 */

export const MAX_GLB_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB per GLB skin

export const ASSET_CATALOG = [
  // Characters & Weapons
  {
    key: 'player',
    label: 'Nhân vật Warden (Người chơi)',
    category: 'CHARACTER',
    defaultPath: '/models/player.glb',
    rigHint: 'Cây khớp chuẩn 14 khớp (Blender): PlayerRoot → Body → [Chest → (Head, Arm_L → Forearm_L, Arm_R → Forearm_R → Weapon, Cloak), Leg_L → Shin_L, Leg_R → Shin_R]. Tương thích ngược với cây 7 khớp cũ.',
  },
  {
    key: 'weapon_sword',
    label: 'Vũ khí Kiếm (Drop / Display)',
    category: 'CHARACTER',
    defaultPath: '/models/weapon_sword.glb',
  },
  {
    key: 'weapon_bow',
    label: 'Vũ khí Cung (Cầm tay & Rơi đất)',
    category: 'CHARACTER',
    defaultPath: '/models/weapon_bow.glb',
  },
  {
    key: 'torch',
    label: 'Ngọn Đuốc cầm tay',
    category: 'CHARACTER',
    defaultPath: '/models/torch.glb',
  },

  // Enemies & Boss
  {
    key: 'enemy_slime',
    label: 'Quái Shadow Slime',
    category: 'ENEMY',
    defaultPath: '/models/enemy_slime.glb',
  },
  {
    key: 'enemy_wisp',
    label: 'Quái Stone Wisp',
    category: 'ENEMY',
    defaultPath: '/models/enemy_wisp.glb',
  },
  {
    key: 'enemy_wolf',
    label: 'Quái Blight Wolf',
    category: 'ENEMY',
    defaultPath: '/models/enemy_wolf.glb',
  },
  {
    key: 'boss_guardian',
    label: 'Boss Ancient Forest Guardian',
    category: 'ENEMY',
    defaultPath: '/models/boss_guardian.glb',
  },

  // Interactive Landmarks & Gadgets
  {
    key: 'forge_altar',
    label: 'Bàn Rèn Cổ (Forge Altar)',
    category: 'INTERACTIVE',
    defaultPath: '/models/forge_altar.glb',
  },
  {
    key: 'wind_shrine',
    label: 'Đền Gió Tăng Tốc (Wind Shrine)',
    category: 'INTERACTIVE',
    defaultPath: '/models/wind_shrine.glb',
  },
  {
    key: 'prop_shrine',
    label: 'Đền Ánh Sáng (Spirit Shrine)',
    category: 'INTERACTIVE',
    defaultPath: '/models/prop_shrine.glb',
  },
  {
    key: 'prop_chest',
    label: 'Rương Kho Báu Khởi Đầu',
    category: 'INTERACTIVE',
    defaultPath: '/models/prop_chest.glb',
  },
  {
    key: 'airdrop_chest',
    label: 'Rương Tiếp Tế PvP (Airdrop)',
    category: 'INTERACTIVE',
    defaultPath: '/models/airdrop_chest.glb',
  },
  {
    key: 'explosive_pod',
    label: 'Bình Blight Nổ (Bom môi trường)',
    category: 'INTERACTIVE',
    defaultPath: '/models/explosive_pod.glb',
  },
  {
    key: 'bear_trap',
    label: 'Bẫy Gấu Chiến Thuật',
    category: 'INTERACTIVE',
    defaultPath: '/models/bear_trap.glb',
  },
  {
    key: 'teleport_portal',
    label: 'Cổng Dịch Chuyển Phòng Boss (Teleport Portal)',
    category: 'INTERACTIVE',
    defaultPath: '/models/teleport_portal.glb',
    rigHint: 'Hỗ trợ node hoạt ảnh xoay: Portal_Ring, Portal_Vortex',
  },

  // World Environment Props
  {
    key: 'prop_pine_tree',
    label: 'Cây Thông Rừng',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_pine_tree.glb',
  },
  {
    key: 'prop_oak_tree',
    label: 'Cây Sồi Cổ Thụ (Open World)',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_oak_tree.glb',
  },
  {
    key: 'prop_rock',
    label: 'Tảng Đá Môi Trường',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_rock.glb',
  },
  {
    key: 'prop_ruin_arch',
    label: 'Cổng Tàn Tích Cổ (Open World)',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_ruin_arch.glb',
  },
  {
    key: 'prop_mushroom_cluster',
    label: 'Cụm Nấm Phát Sáng (Open World)',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_mushroom_cluster.glb',
  },
  {
    key: 'prop_flower_bush',
    label: 'Bụi Hoa Rừng (Open World)',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_flower_bush.glb',
  },
  {
    key: 'prop_mountain_ridge',
    label: 'Dãy Núi Rìa Bản Đồ (Map Border)',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_mountain_ridge.glb',
  },
  {
    key: 'prop_fence',
    label: 'Hàng Rào Gỗ',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_fence.glb',
  },
  {
    key: 'prop_pillar',
    label: 'Trụ Đá Cổ',
    category: 'ENVIRONMENT',
    defaultPath: '/models/prop_pillar.glb',
  },
  {
    key: 'stealth_bush',
    label: 'Bụi Rậm Ẩn Thân',
    category: 'ENVIRONMENT',
    defaultPath: '/models/stealth_bush.glb',
  },
  {
    key: 'mud_puddle',
    label: 'Vũng Bùn Tự Nhiên',
    category: 'ENVIRONMENT',
    defaultPath: '/models/mud_puddle.glb',
  },
  {
    key: 'boss_mud_puddle',
    label: 'Vũng Bùn Độc Boss Phun',
    category: 'ENVIRONMENT',
    defaultPath: '/models/boss_mud_puddle.glb',
  },
  {
    key: 'toxic_fog_cloud',
    label: 'Mây Độc Vòng Bo PvP',
    category: 'ENVIRONMENT',
    defaultPath: '/models/toxic_fog_cloud.glb',
  },

  // 3D VFX
  {
    key: 'vfx_dash_slash',
    label: 'VFX Dash Slash',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_dash_slash.glb',
  },
  {
    key: 'vfx_solar_whirlwind',
    label: 'VFX Solar Whirlwind',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_solar_whirlwind.glb',
  },
  {
    key: 'vfx_radiant_wave',
    label: 'VFX Radiant Wave',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_radiant_wave.glb',
  },
  {
    key: 'vfx_starlight_arrow',
    label: 'VFX Starlight Arrow',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_starlight_arrow.glb',
  },
  {
    key: 'vfx_forge_upgrade',
    label: 'VFX Cường Hóa Bàn Rèn',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_forge_upgrade.glb',
  },
  {
    key: 'vfx_blight_explosion',
    label: 'VFX Bình Blight Nổ',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_blight_explosion.glb',
  },
  {
    key: 'vfx_smoke_cloud',
    label: 'VFX Màn Khói (Bom Khói)',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_smoke_cloud.glb',
  },
  {
    key: 'vfx_trap_root',
    label: 'VFX Trói Chân Bẫy Gấu',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_trap_root.glb',
  },
  {
    key: 'vfx_airdrop_beam',
    label: 'VFX Cột Sáng Airdrop',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_airdrop_beam.glb',
  },
  {
    key: 'vfx_wind_buff',
    label: 'VFX Buff Đền Gió',
    category: 'VFX',
    defaultPath: '/models/vfx/vfx_wind_buff.glb',
  },
];

export const ASSET_CATALOG_MAP = new Map(ASSET_CATALOG.map((item) => [item.key, item]));

export function isValidAssetKey(key) {
  return typeof key === 'string' && ASSET_CATALOG_MAP.has(key);
}

export function sanitizeSkinTransform(raw = {}) {
  const clamp = (v, fb, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.round(Math.max(min, Math.min(max, n)) * 1000) / 1000;
  };
  return {
    scale: clamp(raw.scale, 1.0, 0.1, 8.0),
    offsetY: clamp(raw.offsetY, 0.0, -5.0, 5.0),
    rotationY: clamp(raw.rotationY, 0.0, -360, 360),
  };
}

/**
 * Validates that an uploaded Buffer is a genuine binary glTF 2.0 (.glb) file
 * by inspecting the 12-byte GLB header: magic 'glTF' (0x46546C67), version === 2, length matches.
 */
export function validateGlbBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20) {
    return { ok: false, error: 'File rỗng hoặc không phải định dạng .glb hợp lệ.' };
  }
  if (buf.length > MAX_GLB_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `Dung lượng file vượt quá giới hạn ${(MAX_GLB_UPLOAD_BYTES / (1024 * 1024)).toFixed(0)} MB.`,
    };
  }
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) {
    return {
      ok: false,
      error: 'Header file không hợp lệ (chỉ chấp nhận file nhị phân .glb chuẩn glTF 2.0).',
    };
  }
  const version = buf.readUInt32LE(4);
  if (version !== 2) {
    return {
      ok: false,
      error: `Phiên bản GLB không được hỗ trợ (v${version}). Vui lòng xuất glTF 2.0 (.glb).`,
    };
  }
  return { ok: true };
}
