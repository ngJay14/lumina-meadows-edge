// Shared Data-Driven BGM Catalog & Audio Config Sanitizer (used by Server & Client)

export const BGM_CONTEXTS = [
  'MENU',
  'SAFE_ZONE',
  'EXPLORE_DAY',
  'EXPLORE_NIGHT',
  'COMBAT',
  'BOSS',
  'PVP',
  'VICTORY',
];

export const BGM_CONTEXT_META = {
  MENU: {
    id: 'MENU',
    label: { vi: 'Màn Hình Chính & Sảnh', en: 'Title & Lobby' },
    description: { vi: 'Nhạc chào mừng khi mở game và chọn phòng', en: 'Welcoming theme on title screen and lobby' },
    icon: '🏰',
    defaultVolume: 0.42,
  },
  SAFE_ZONE: {
    id: 'SAFE_ZONE',
    label: { vi: 'Khu An Toàn / Làng & Bàn Rèn', en: 'Safe Zone / Sanctuary & Forge' },
    description: { vi: 'Nhạc êm dịu khi ở khu khởi đầu hoặc mở Cửa hàng / Bàn rèn', en: 'Calm music in sanctuary or while browsing Forge/Shop' },
    icon: '🔥',
    defaultVolume: 0.38,
  },
  EXPLORE_DAY: {
    id: 'EXPLORE_DAY',
    label: { vi: 'Khám Phá Ban Ngày (Bình Thường)', en: 'Day Exploration (Normal)' },
    description: { vi: 'Nhạc phiêu lưu chính khi di chuyển ngoài đồng cỏ ban ngày', en: 'Main adventure music during daytime exploration' },
    icon: '☀️',
    defaultVolume: 0.40,
  },
  EXPLORE_NIGHT: {
    id: 'EXPLORE_NIGHT',
    label: { vi: 'Ban Đêm / Huyền Bí', en: 'Night / Eerie Exploration' },
    description: { vi: 'Nhạc căng thẳng, ma mị khi trời chuyển đêm', en: 'Atmospheric nocturnal suspense during nightfall' },
    icon: '🌙',
    defaultVolume: 0.42,
  },
  COMBAT: {
    id: 'COMBAT',
    label: { vi: 'Đánh Quái Thường (Giao Tranh)', en: 'Mob Combat / Skirmish' },
    description: { vi: 'Nhạc dồn dập khi đang giao tranh với quái thường', en: 'Action rhythm when engaged in combat with mobs' },
    icon: '⚔️',
    defaultVolume: 0.46,
  },
  BOSS: {
    id: 'BOSS',
    label: { vi: 'Đánh Boss', en: 'Boss Battle' },
    description: { vi: 'Nhạc cao trào kịch tính khi đối đầu Boss trong Thánh Địa', en: 'High-intensity orchestral/drum battle theme for Boss fights' },
    icon: '👑',
    defaultVolume: 0.50,
  },
  PVP: {
    id: 'PVP',
    label: { vi: 'Đấu Trường PvP / Vòng Bo', en: 'PvP Arena / Closing Fog' },
    description: { vi: 'Nhạc căng thẳng nhịp cao trong chế độ Đối kháng PvP', en: 'Competitive high-stakes pulse for PvP Battle Royale' },
    icon: '☠️',
    defaultVolume: 0.48,
  },
  VICTORY: {
    id: 'VICTORY',
    label: { vi: 'Chiến Thắng / Thắp Sáng Đền', en: 'Victory / Milestone' },
    description: { vi: 'Khúc khải hoàn khi chiến thắng hoặc thắp sáng Thánh Địa', en: 'Triumphant fanfare on victory or shrine illumination' },
    icon: '🏆',
    defaultVolume: 0.48,
  },
};

// Musical scales (semitone offsets from root)
const SCALES = {
  MAJOR_PENT: [0, 2, 4, 7, 9, 12, 14, 16],
  MINOR_PENT: [0, 3, 5, 7, 10, 12, 15, 17],
  DORIAN: [0, 2, 3, 5, 7, 9, 10, 12],
  PHRYGIAN: [0, 1, 3, 5, 7, 8, 10, 12],
  LYDIAN: [0, 2, 4, 6, 7, 9, 11, 12],
  HARMONIC_MIN: [0, 2, 3, 5, 7, 8, 11, 12],
  EERIE_DIM: [0, 1, 3, 6, 7, 8, 11, 12],
  HEROIC_MAJ: [0, 2, 4, 5, 7, 9, 11, 12],
};

function makePreset(id, context, titleVi, titleEn, moodTag, synth) {
  return {
    id,
    context,
    title: { vi: titleVi, en: titleEn },
    moodTag,
    sourceType: 'PRESET',
    presetKey: id,
    synth: {
      scale: SCALES[synth.scale] || SCALES.MAJOR_PENT,
      rootHz: synth.rootHz,
      bpm: synth.bpm,
      bars: synth.bars || 4,
      leadWave: synth.leadWave || 'triangle',
      padWave: synth.padWave || 'sine',
      bassWave: synth.bassWave || 'sine',
      percussion: synth.percussion || 'NONE', // NONE | LIGHT | DRUMS | WAR_DRUMS | HEARTBEAT | PULSE
      windAmt: synth.windAmt || 0,
      arpStyle: synth.arpStyle || 'GENTLE', // GENTLE | FLOWING | OSTINATO | STACCATO | CHIMES | DRONE
      seed: synth.seed || 1,
    },
  };
}

export const BUILTIN_BGM_PRESETS = [
  // 1. MENU (6)
  makePreset('menu_dawn_harp', 'MENU', 'Bình Minh Đồng Cỏ', 'Meadow Dawn Harp', 'Warm', { scale: 'MAJOR_PENT', rootHz: 293.66, bpm: 92, leadWave: 'triangle', arpStyle: 'GENTLE', windAmt: 0.04, seed: 101 }),
  makePreset('menu_ancient_lute', 'MENU', 'Đàn Lute Cổ Điển', 'Ancient Lute', 'Folk', { scale: 'DORIAN', rootHz: 261.63, bpm: 96, leadWave: 'triangle', arpStyle: 'FLOWING', percussion: 'LIGHT', seed: 102 }),
  makePreset('menu_starlight_gate', 'MENU', 'Cổng Ánh Sao', 'Starlight Gate', 'Ethereal', { scale: 'LYDIAN', rootHz: 329.63, bpm: 84, leadWave: 'sine', arpStyle: 'CHIMES', windAmt: 0.05, seed: 103 }),
  makePreset('menu_warm_tavern', 'MENU', 'Lò Sưởi Mộc', 'Warm Oak Hearth', 'Cozy', { scale: 'HEROIC_MAJ', rootHz: 246.94, bpm: 100, leadWave: 'triangle', arpStyle: 'FLOWING', percussion: 'LIGHT', seed: 104 }),
  makePreset('menu_warden_oath', 'MENU', 'Lời Thề Hộ Vệ', 'Warden Oath', 'Noble', { scale: 'HEROIC_MAJ', rootHz: 220.0, bpm: 88, leadWave: 'saw', padWave: 'triangle', arpStyle: 'GENTLE', seed: 105 }),
  makePreset('menu_misty_horizon', 'MENU', 'Chân Trời Sương Mờ', 'Misty Horizon', 'Ambient', { scale: 'DORIAN', rootHz: 293.66, bpm: 78, leadWave: 'sine', arpStyle: 'DRONE', windAmt: 0.06, seed: 106 }),

  // 2. SAFE_ZONE (6)
  makePreset('safe_sanctuary_chimes', 'SAFE_ZONE', 'Chuông Gió Thánh Địa', 'Sanctuary Wind Chimes', 'Serene', { scale: 'MAJOR_PENT', rootHz: 349.23, bpm: 82, leadWave: 'sine', arpStyle: 'CHIMES', windAmt: 0.03, seed: 201 }),
  makePreset('safe_forge_embers', 'SAFE_ZONE', 'Lửa Bàn Rèn Ấm Áp', 'Warm Forge Embers', 'Hearth', { scale: 'DORIAN', rootHz: 220.0, bpm: 86, leadWave: 'triangle', arpStyle: 'GENTLE', percussion: 'LIGHT', seed: 202 }),
  makePreset('safe_village_flute', 'SAFE_ZONE', 'Sáo Làng Thanh Bình', 'Peaceful Village Flute', 'Pastoral', { scale: 'MAJOR_PENT', rootHz: 329.63, bpm: 94, leadWave: 'sine', arpStyle: 'FLOWING', seed: 203 }),
  makePreset('safe_brook_lullaby', 'SAFE_ZONE', 'Suối Mơ Êm Dịu', 'Gentle Brook Lullaby', 'Calm', { scale: 'LYDIAN', rootHz: 261.63, bpm: 76, leadWave: 'sine', arpStyle: 'GENTLE', windAmt: 0.04, seed: 204 }),
  makePreset('safe_lantern_rest', 'SAFE_ZONE', 'Nghỉ Chân Đèn Lồng', 'Lantern Rest', 'Warm', { scale: 'MAJOR_PENT', rootHz: 246.94, bpm: 84, leadWave: 'triangle', arpStyle: 'CHIMES', seed: 205 }),
  makePreset('safe_golden_orchard', 'SAFE_ZONE', 'Vườn Vàng Tĩnh Lặng', 'Golden Orchard', 'Peaceful', { scale: 'HEROIC_MAJ', rootHz: 293.66, bpm: 90, leadWave: 'triangle', arpStyle: 'FLOWING', seed: 206 }),

  // 3. EXPLORE_DAY (7)
  makePreset('day_meadow_breeze', 'EXPLORE_DAY', 'Gió Đồng Cỏ Lumina', 'Lumina Meadow Breeze', 'Adventure', { scale: 'MAJOR_PENT', rootHz: 293.66, bpm: 112, leadWave: 'triangle', arpStyle: 'FLOWING', windAmt: 0.03, seed: 301 }),
  makePreset('day_sunlit_trail', 'EXPLORE_DAY', 'Đường Mòn Nắng Sớm', 'Sunlit Trail', 'Bright', { scale: 'HEROIC_MAJ', rootHz: 329.63, bpm: 118, leadWave: 'triangle', arpStyle: 'FLOWING', percussion: 'LIGHT', seed: 302 }),
  makePreset('day_emerald_woods', 'EXPLORE_DAY', 'Rừng Ngọc Lục Bảo', 'Emerald Woods', 'Forest', { scale: 'DORIAN', rootHz: 261.63, bpm: 104, leadWave: 'sine', arpStyle: 'GENTLE', windAmt: 0.04, seed: 303 }),
  makePreset('day_wandering_bard', 'EXPLORE_DAY', 'Người Hát Rong', 'Wandering Bard', 'Lively', { scale: 'MAJOR_PENT', rootHz: 246.94, bpm: 122, leadWave: 'triangle', arpStyle: 'STACCATO', percussion: 'LIGHT', seed: 304 }),
  makePreset('day_crystal_river', 'EXPLORE_DAY', 'Sông Pha Lê', 'Crystal River', 'Sparkling', { scale: 'LYDIAN', rootHz: 349.23, bpm: 108, leadWave: 'sine', arpStyle: 'CHIMES', seed: 305 }),
  makePreset('day_highland_march', 'EXPLORE_DAY', 'Bước Chân Cao Nguyên', 'Highland March', 'Heroic', { scale: 'HEROIC_MAJ', rootHz: 220.0, bpm: 116, leadWave: 'saw', arpStyle: 'FLOWING', percussion: 'DRUMS', seed: 306 }),
  makePreset('day_ancient_ruins', 'EXPLORE_DAY', 'Tàn Tích Nắng Chiều', 'Sunlit Ruins', 'Mystic', { scale: 'DORIAN', rootHz: 293.66, bpm: 98, leadWave: 'triangle', arpStyle: 'GENTLE', windAmt: 0.05, seed: 307 }),

  // 4. EXPLORE_NIGHT (6)
  makePreset('night_moonlit_dread', 'EXPLORE_NIGHT', 'Ánh Trăng Rùng Rợn', 'Moonlit Dread', 'Horror', { scale: 'EERIE_DIM', rootHz: 130.81, bpm: 78, leadWave: 'sine', arpStyle: 'DRONE', percussion: 'HEARTBEAT', windAmt: 0.08, seed: 401 }),
  makePreset('night_whispering_fog', 'EXPLORE_NIGHT', 'Sương Đêm Thì Thầm', 'Whispering Fog', 'Eerie', { scale: 'PHRYGIAN', rootHz: 146.83, bpm: 74, leadWave: 'sine', arpStyle: 'CHIMES', windAmt: 0.09, seed: 402 }),
  makePreset('night_obsidian_pulse', 'EXPLORE_NIGHT', 'Nhịp Tim Đêm Đen', 'Obsidian Heartbeat', 'Tense', { scale: 'HARMONIC_MIN', rootHz: 164.81, bpm: 84, leadWave: 'triangle', arpStyle: 'DRONE', percussion: 'HEARTBEAT', windAmt: 0.05, seed: 403 }),
  makePreset('night_hollow_musicbox', 'EXPLORE_NIGHT', 'Hộp Nhạc Hoang Vắng', 'Hollow Music Box', 'Haunting', { scale: 'HARMONIC_MIN', rootHz: 261.63, bpm: 82, leadWave: 'sine', arpStyle: 'CHIMES', windAmt: 0.06, seed: 404 }),
  makePreset('night_astral_vigil', 'EXPLORE_NIGHT', 'Đêm Canh Ánh Sao', 'Astral Vigil', 'Mystic', { scale: 'MINOR_PENT', rootHz: 196.0, bpm: 80, leadWave: 'triangle', arpStyle: 'GENTLE', windAmt: 0.05, seed: 405 }),
  makePreset('night_shadow_marsh', 'EXPLORE_NIGHT', 'Đầm Lầy Bóng Tối', 'Shadow Marsh', 'Dark', { scale: 'PHRYGIAN', rootHz: 123.47, bpm: 76, leadWave: 'saw', arpStyle: 'DRONE', percussion: 'HEARTBEAT', windAmt: 0.07, seed: 406 }),

  // 5. COMBAT (6)
  makePreset('combat_blade_clash', 'COMBAT', 'Giao Chiến Kiếm Khí', 'Blade Clash', 'Action', { scale: 'MINOR_PENT', rootHz: 220.0, bpm: 138, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'DRUMS', seed: 501 }),
  makePreset('combat_wild_ambush', 'COMBAT', 'Phục Kích Rừng Sâu', 'Wild Ambush', 'Fierce', { scale: 'DORIAN', rootHz: 196.0, bpm: 142, leadWave: 'triangle', arpStyle: 'STACCATO', percussion: 'DRUMS', seed: 502 }),
  makePreset('combat_swift_skirmish', 'COMBAT', 'Đột Kích Tốc Độ', 'Swift Skirmish', 'Fast', { scale: 'MINOR_PENT', rootHz: 246.94, bpm: 148, leadWave: 'saw', arpStyle: 'STACCATO', percussion: 'PULSE', seed: 503 }),
  makePreset('combat_iron_tempo', 'COMBAT', 'Nhịp Trống Sắt', 'Iron Tempo', 'Heavy', { scale: 'PHRYGIAN', rootHz: 164.81, bpm: 132, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'WAR_DRUMS', seed: 504 }),
  makePreset('combat_hunter_chase', 'COMBAT', 'Truy Đuổi Thợ Săn', 'Hunter Chase', 'Urgent', { scale: 'HARMONIC_MIN', rootHz: 220.0, bpm: 144, leadWave: 'triangle', arpStyle: 'OSTINATO', percussion: 'DRUMS', seed: 505 }),
  makePreset('combat_arcane_spark', 'COMBAT', 'Tia Lửa Ma Pháp', 'Arcane Spark', 'Arcane', { scale: 'HARMONIC_MIN', rootHz: 261.63, bpm: 140, leadWave: 'saw', arpStyle: 'STACCATO', percussion: 'PULSE', seed: 506 }),

  // 6. BOSS (7)
  makePreset('boss_guardian_wrath', 'BOSS', 'Cơn Thịnh Nộ Hộ Vệ', 'Guardian Wrath', 'Epic', { scale: 'PHRYGIAN', rootHz: 146.83, bpm: 152, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'WAR_DRUMS', seed: 601 }),
  makePreset('boss_crimson_omen', 'BOSS', 'Điềm Báo Huyết Nguyệt', 'Crimson Omen', 'Ominous', { scale: 'HARMONIC_MIN', rootHz: 130.81, bpm: 146, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'WAR_DRUMS', seed: 602 }),
  makePreset('boss_titan_drums', 'BOSS', 'Trống Trận Cự Nhân', 'Titan War Drums', 'Brutal', { scale: 'MINOR_PENT', rootHz: 123.47, bpm: 136, leadWave: 'saw', arpStyle: 'STACCATO', percussion: 'WAR_DRUMS', seed: 603 }),
  makePreset('boss_void_cataclysm', 'BOSS', 'Đại Họa Hư Không', 'Void Cataclysm', 'Chaos', { scale: 'EERIE_DIM', rootHz: 138.59, bpm: 156, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'PULSE', seed: 604 }),
  makePreset('boss_ember_sovereign', 'BOSS', 'Vua Lửa Tàn', 'Ember Sovereign', 'Furious', { scale: 'PHRYGIAN', rootHz: 164.81, bpm: 150, leadWave: 'saw', arpStyle: 'STACCATO', percussion: 'WAR_DRUMS', seed: 605 }),
  makePreset('boss_storm_colossus', 'BOSS', 'Bão Tố Khổng Lồ', 'Storm Colossus', 'Tempest', { scale: 'DORIAN', rootHz: 146.83, bpm: 158, leadWave: 'triangle', arpStyle: 'OSTINATO', percussion: 'DRUMS', windAmt: 0.04, seed: 606 }),
  makePreset('boss_final_requiem', 'BOSS', 'Khúc Cầu Hồn Tối Thượng', 'Final Requiem', 'Climactic', { scale: 'HARMONIC_MIN', rootHz: 146.83, bpm: 162, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'WAR_DRUMS', seed: 607 }),

  // 7. PVP (6)
  makePreset('pvp_closing_fog', 'PVP', 'Vòng Bo Khép Chặt', 'Closing Toxic Fog', 'Urgent', { scale: 'PHRYGIAN', rootHz: 174.61, bpm: 144, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'PULSE', seed: 701 }),
  makePreset('pvp_duel_of_fates', 'PVP', 'Quyết Đấu Sinh Tử', 'Duel of Fates', 'Competitive', { scale: 'HARMONIC_MIN', rootHz: 196.0, bpm: 150, leadWave: 'saw', arpStyle: 'STACCATO', percussion: 'DRUMS', seed: 702 }),
  makePreset('pvp_blood_arena', 'PVP', 'Đấu Trường Rực Lửa', 'Crimson Arena', 'Aggressive', { scale: 'MINOR_PENT', rootHz: 164.81, bpm: 154, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'WAR_DRUMS', seed: 703 }),
  makePreset('pvp_rival_hunt', 'PVP', 'Săn Đuổi Đối Thủ', 'Rival Hunt', 'Stealth', { scale: 'DORIAN', rootHz: 185.0, bpm: 138, leadWave: 'triangle', arpStyle: 'STACCATO', percussion: 'PULSE', seed: 704 }),
  makePreset('pvp_sudden_death', 'PVP', 'Sinh Tử Tức Khắc', 'Sudden Death', 'Intense', { scale: 'EERIE_DIM', rootHz: 155.56, bpm: 160, leadWave: 'saw', arpStyle: 'OSTINATO', percussion: 'PULSE', seed: 705 }),
  makePreset('pvp_apex_survivor', 'PVP', 'Kẻ Sống Sót Cuối Cùng', 'Apex Survivor', 'Adrenaline', { scale: 'MINOR_PENT', rootHz: 220.0, bpm: 156, leadWave: 'saw', arpStyle: 'STACCATO', percussion: 'DRUMS', seed: 706 }),

  // 8. VICTORY (6)
  makePreset('victory_shrine_lit', 'VICTORY', 'Thánh Địa Rực Sáng', 'Shrine Illuminated', 'Radiant', { scale: 'HEROIC_MAJ', rootHz: 293.66, bpm: 110, leadWave: 'triangle', arpStyle: 'CHIMES', seed: 801 }),
  makePreset('victory_hero_fanfare', 'VICTORY', 'Khúc Khải Hoàn Anh Hùng', 'Hero Fanfare', 'Triumphant', { scale: 'HEROIC_MAJ', rootHz: 329.63, bpm: 118, leadWave: 'saw', arpStyle: 'FLOWING', percussion: 'LIGHT', seed: 802 }),
  makePreset('victory_golden_dawn', 'VICTORY', 'Bình Minh Chiến Thắng', 'Golden Dawn', 'Uplifting', { scale: 'MAJOR_PENT', rootHz: 349.23, bpm: 104, leadWave: 'triangle', arpStyle: 'GENTLE', seed: 803 }),
  makePreset('victory_starlight_crown', 'VICTORY', 'Vương Miện Ánh Sao', 'Starlight Crown', 'Celestial', { scale: 'LYDIAN', rootHz: 392.0, bpm: 100, leadWave: 'sine', arpStyle: 'CHIMES', seed: 804 }),
  makePreset('victory_peace_restored', 'VICTORY', 'Hòa Bình Trở Lại', 'Peace Restored', 'Serene', { scale: 'MAJOR_PENT', rootHz: 261.63, bpm: 92, leadWave: 'sine', arpStyle: 'FLOWING', seed: 805 }),
  makePreset('victory_eternal_flame', 'VICTORY', 'Ngọn Lửa Vĩnh Cửu', 'Eternal Flame', 'Majestic', { scale: 'HEROIC_MAJ', rootHz: 293.66, bpm: 114, leadWave: 'triangle', arpStyle: 'FLOWING', percussion: 'LIGHT', seed: 806 }),
];

export const BUILTIN_BGM_PRESET_MAP = new Map(BUILTIN_BGM_PRESETS.map((p) => [p.id, p]));

export function getBuiltinPresetsForContext(context) {
  return BUILTIN_BGM_PRESETS.filter((p) => p.context === context);
}

export function buildDefaultAudioBgmConfig() {
  const contexts = {};
  for (const ctx of BGM_CONTEXTS) {
    const presets = getBuiltinPresetsForContext(ctx);
    const meta = BGM_CONTEXT_META[ctx];
    contexts[ctx] = {
      enabled: true,
      playMode: 'SINGLE', // 'SINGLE' | 'SHUFFLE'
      shuffleIntervalSec: 0, // 0 = never auto-switch (only change on game re-entry); >0 = auto-switch every N seconds
      volume: meta?.defaultVolume ?? 0.42,
      activeTrackId: presets[0]?.id || '',
      tracks: presets.map((p) => ({
        id: p.id,
        title: { vi: p.title.vi, en: p.title.en },
        moodTag: p.moodTag,
        sourceType: 'PRESET',
        presetKey: p.id,
        blobSha256: null,
        url: null,
        enabled: true,
      })),
    };
  }
  return {
    masterBgmVolume: 1.0,
    crossfadeMs: 800,
    combatHoldSec: 6,
    contexts,
  };
}

function clampNum(raw, fallback, min, max, decimals = 2) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const c = Math.max(min, Math.min(max, n));
  const f = Math.pow(10, decimals);
  return Math.round(c * f) / f;
}

export function sanitizeAudioBgmConfig(raw) {
  const defaults = buildDefaultAudioBgmConfig();
  const src = raw && typeof raw === 'object' ? raw : {};
  const srcContexts = src.contexts && typeof src.contexts === 'object' ? src.contexts : {};
  const outContexts = {};

  for (const ctx of BGM_CONTEXTS) {
    const defCtx = defaults.contexts[ctx];
    const inCtx = srcContexts[ctx] && typeof srcContexts[ctx] === 'object' ? srcContexts[ctx] : {};
    const rawTracks = Array.isArray(inCtx.tracks) && inCtx.tracks.length > 0 ? inCtx.tracks : defCtx.tracks;

    const cleanTracks = [];
    const seenIds = new Set();
    for (const t of rawTracks) {
      if (!t || typeof t !== 'object') continue;
      const id = String(t.id || '').trim().slice(0, 80);
      if (!id || seenIds.has(id)) continue;
      const sourceType =
        t.sourceType === 'BLOB' || t.sourceType === 'URL' || t.sourceType === 'PRESET'
          ? t.sourceType
          : 'PRESET';
      const presetKey =
        sourceType === 'PRESET'
          ? String(t.presetKey || id).trim()
          : null;
      if (sourceType === 'PRESET' && !BUILTIN_BGM_PRESET_MAP.has(presetKey)) continue;
      const blobSha256 =
        sourceType === 'BLOB' && typeof t.blobSha256 === 'string' && /^[a-f0-9]{64}$/i.test(t.blobSha256.trim())
          ? t.blobSha256.trim().toLowerCase()
          : null;
      if (sourceType === 'BLOB' && !blobSha256) continue;
      const url =
        sourceType === 'URL' && typeof t.url === 'string' && t.url.trim().length > 0
          ? t.url.trim().slice(0, 500)
          : null;
      if (sourceType === 'URL' && !url) continue;

      const fallbackPreset = presetKey ? BUILTIN_BGM_PRESET_MAP.get(presetKey) : null;
      const titleObj = t.title && typeof t.title === 'object' ? t.title : {};
      const titleVi = String(titleObj.vi || fallbackPreset?.title.vi || id).trim().slice(0, 80);
      const titleEn = String(titleObj.en || fallbackPreset?.title.en || titleVi).trim().slice(0, 80);

      seenIds.add(id);
      cleanTracks.push({
        id,
        title: { vi: titleVi, en: titleEn },
        moodTag: String(t.moodTag || fallbackPreset?.moodTag || 'Custom').trim().slice(0, 24),
        sourceType,
        presetKey,
        blobSha256,
        url,
        enabled: t.enabled !== false,
      });
    }

    const finalTracks = cleanTracks.length > 0 ? cleanTracks : defCtx.tracks;
    const requestedActive = String(inCtx.activeTrackId || '').trim();
    const activeTrackId = finalTracks.some((t) => t.id === requestedActive)
      ? requestedActive
      : finalTracks[0]?.id || '';

    outContexts[ctx] = {
      enabled: inCtx.enabled !== false,
      playMode: inCtx.playMode === 'SHUFFLE' ? 'SHUFFLE' : 'SINGLE',
      shuffleIntervalSec: Math.round(clampNum(inCtx.shuffleIntervalSec, defCtx.shuffleIntervalSec ?? 0, 0, 3600, 0)),
      volume: clampNum(inCtx.volume, defCtx.volume, 0, 1, 2),
      activeTrackId,
      tracks: finalTracks,
    };
  }

  return {
    masterBgmVolume: clampNum(src.masterBgmVolume, defaults.masterBgmVolume, 0, 1.5, 2),
    crossfadeMs: Math.round(clampNum(src.crossfadeMs, defaults.crossfadeMs, 100, 4000, 0)),
    combatHoldSec: Math.round(clampNum(src.combatHoldSec, defaults.combatHoldSec, 2, 20, 0)),
    contexts: outContexts,
  };
}
