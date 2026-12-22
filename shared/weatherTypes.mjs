/**
 * Shared Data-Driven Weather System Types, Sanitizers & Region Weather Resolver.
 * Single Source of Truth used by Server, Admin Console, and 3D Game Runtime.
 * Supports Timed Weather Events (Calm Interval <-> Active Precipitation/Storm + Smooth Fade)
 * with 100% deterministic synchronization across Solo and Multiplayer clients.
 */

export const MAX_WEATHER_GLB_BYTES = 5 * 1024 * 1024;

export const WEATHER_CATEGORIES = ['CLEAR', 'PRECIPITATION', 'WIND_STORM', 'AMBIENT_PARTICLE'];

export const WEATHER_ICON_KEYS = [
  'clear',
  'snow',
  'blizzard',
  'rain',
  'storm',
  'sand',
  'heat',
  'sakura',
  'leaf',
  'spore',
];

export const WEATHER_CATEGORY_META = {
  CLEAR: {
    id: 'CLEAR',
    name: { vi: 'Quang đãng / Nắng nhẹ', en: 'Clear / Sunny' },
    badgeColor: '#38bdf8',
  },
  PRECIPITATION: {
    id: 'PRECIPITATION',
    name: { vi: 'Mưa / Tuyết rơi', en: 'Precipitation (Rain / Snow)' },
    badgeColor: '#60a5fa',
  },
  WIND_STORM: {
    id: 'WIND_STORM',
    name: { vi: 'Bão gió / Bão cát / Bão tuyết', en: 'Wind & Storm' },
    badgeColor: '#f59e0b',
  },
  AMBIENT_PARTICLE: {
    id: 'AMBIENT_PARTICLE',
    name: { vi: 'Hạt sinh thái (Hoa / Lá / Bào tử)', en: 'Ambient Ecology Particles' },
    badgeColor: '#ec4899',
  },
};

function clampNum(v, fallback, min, max, decimals = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(min, Math.min(max, n));
  const p = Math.pow(10, decimals);
  return Math.round(clamped * p) / p;
}

function clampInt(v, fallback, min, max) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeHex(raw, fallback) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallback;
}

function sanitizeLocalized(raw, fallbackVi, fallbackEn) {
  if (typeof raw === 'string' && raw.trim()) {
    const s = raw.trim().slice(0, 200);
    return { vi: s, en: s };
  }
  const vi = raw && typeof raw.vi === 'string' && raw.vi.trim() ? raw.vi.trim().slice(0, 200) : fallbackVi;
  const en = raw && typeof raw.en === 'string' && raw.en.trim() ? raw.en.trim().slice(0, 200) : fallbackEn;
  return { vi, en };
}

function normalizeWeatherMode(rawMode) {
  if (rawMode === 'FIXED') return 'FIXED';
  if (rawMode === 'SCHEDULED_EVENTS' || rawMode === 'DYNAMIC_CYCLE') return 'SCHEDULED_EVENTS';
  return 'SCHEDULED_EVENTS';
}

export function buildDefaultRegionWeatherConfig(overrides = {}) {
  const baseWeatherId =
    typeof overrides.baseWeatherId === 'string' && overrides.baseWeatherId.trim()
      ? overrides.baseWeatherId.trim().toLowerCase()
      : 'weather_clear';
  const defaultWeatherId =
    typeof overrides.defaultWeatherId === 'string' && overrides.defaultWeatherId.trim()
      ? overrides.defaultWeatherId.trim().toLowerCase()
      : baseWeatherId;
  const allowedWeatherIds =
    Array.isArray(overrides.allowedWeatherIds) && overrides.allowedWeatherIds.length > 0
      ? overrides.allowedWeatherIds.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
      : [defaultWeatherId];

  const intervalMinSec = clampInt(overrides.intervalMinSec, 300, 15, 3600);
  const intervalMaxSec = Math.max(intervalMinSec, clampInt(overrides.intervalMaxSec, 600, intervalMinSec, 3600));
  const durationMinSec = clampInt(overrides.durationMinSec, 420, 15, 3600);
  const durationMaxSec = Math.max(durationMinSec, clampInt(overrides.durationMaxSec, 600, durationMinSec, 3600));
  const transitionFadeSec = clampInt(overrides.transitionFadeSec, 12, 2, 60);

  return {
    mode: normalizeWeatherMode(overrides.mode ?? 'SCHEDULED_EVENTS'),
    baseWeatherId,
    defaultWeatherId,
    allowedWeatherIds,
    intervalMinSec,
    intervalMaxSec,
    durationMinSec,
    durationMaxSec,
    transitionFadeSec,
    // Legacy aliases retained for backward compatibility with older snapshots/clients
    cycleMinSec: clampInt(overrides.cycleMinSec, durationMinSec, 15, 3600),
    cycleMaxSec: clampInt(overrides.cycleMaxSec, durationMaxSec, 15, 3600),
    intensityMult: clampNum(overrides.intensityMult, 1.0, 0.2, 2.0, 2),
  };
}

export function sanitizeRegionWeatherConfig(raw, fallback = null) {
  const base = fallback ? buildDefaultRegionWeatherConfig(fallback) : buildDefaultRegionWeatherConfig();
  if (!raw || typeof raw !== 'object') return base;

  const baseWeatherId =
    typeof raw.baseWeatherId === 'string' && /^[a-z0-9_-]{2,64}$/.test(raw.baseWeatherId.trim().toLowerCase())
      ? raw.baseWeatherId.trim().toLowerCase()
      : base.baseWeatherId;

  const defaultWeatherId =
    typeof raw.defaultWeatherId === 'string' && /^[a-z0-9_-]{2,64}$/.test(raw.defaultWeatherId.trim().toLowerCase())
      ? raw.defaultWeatherId.trim().toLowerCase()
      : base.defaultWeatherId;

  const allowedRaw = Array.isArray(raw.allowedWeatherIds) ? raw.allowedWeatherIds : base.allowedWeatherIds;
  const allowedClean = Array.from(
    new Set(
      allowedRaw
        .map((x) => (typeof x === 'string' ? x.trim().toLowerCase() : ''))
        .filter((x) => /^[a-z0-9_-]{2,64}$/.test(x))
    )
  ).slice(0, 16);

  const mode = normalizeWeatherMode(raw.mode ?? base.mode);
  if (mode === 'FIXED' && !allowedClean.includes(defaultWeatherId)) {
    allowedClean.unshift(defaultWeatherId);
  }
  if (allowedClean.length === 0) {
    allowedClean.push(defaultWeatherId || baseWeatherId);
  }

  const intervalMinSec = clampInt(raw.intervalMinSec, base.intervalMinSec, 15, 3600);
  const intervalMaxSec = Math.max(
    intervalMinSec,
    clampInt(raw.intervalMaxSec, base.intervalMaxSec, intervalMinSec, 3600)
  );
  const durationMinSec = clampInt(raw.durationMinSec, base.durationMinSec, 15, 3600);
  const durationMaxSec = Math.max(
    durationMinSec,
    clampInt(raw.durationMaxSec, base.durationMaxSec, durationMinSec, 3600)
  );
  const transitionFadeSec = clampInt(raw.transitionFadeSec, base.transitionFadeSec, 2, 60);

  return {
    mode,
    baseWeatherId,
    defaultWeatherId,
    allowedWeatherIds: allowedClean,
    intervalMinSec,
    intervalMaxSec,
    durationMinSec,
    durationMaxSec,
    transitionFadeSec,
    cycleMinSec: clampInt(raw.cycleMinSec, durationMinSec, 15, 3600),
    cycleMaxSec: Math.max(
      durationMinSec,
      clampInt(raw.cycleMaxSec, durationMaxSec, durationMinSec, 3600)
    ),
    intensityMult: clampNum(raw.intensityMult, base.intensityMult, 0.2, 2.0, 2),
  };
}

export function sanitizeWeatherPreset(raw, existing = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const idRaw = typeof src.id === 'string' ? src.id.trim().toLowerCase() : existing?.id || '';
  const id = /^[a-z0-9_-]{2,64}$/.test(idRaw) ? idRaw : `weather_${Date.now().toString(36)}`;
  const slugRaw = typeof src.slug === 'string' ? src.slug.trim().toLowerCase() : id;
  const slug = /^[a-z0-9_-]{2,64}$/.test(slugRaw) ? slugRaw : id;

  const category = WEATHER_CATEGORIES.includes(src.category)
    ? src.category
    : existing?.category || 'PRECIPITATION';
  const iconKey = WEATHER_ICON_KEYS.includes(src.iconKey) ? src.iconKey : existing?.iconKey || 'clear';

  const pSrc = src.particles && typeof src.particles === 'object' ? src.particles : existing?.particles || {};
  const fSrc = src.footprints && typeof src.footprints === 'object' ? src.footprints : existing?.footprints || {};
  const aSrc = src.atmosphere && typeof src.atmosphere === 'object' ? src.atmosphere : existing?.atmosphere || {};
  const eSrc =
    src.playerEffects && typeof src.playerEffects === 'object'
      ? src.playerEffects
      : existing?.playerEffects || {};

  const pScaleMin = clampNum(pSrc.scaleMin, 0.65, 0.08, 6.0, 2);
  const pScaleMax = Math.max(pScaleMin, clampNum(pSrc.scaleMax, 1.35, pScaleMin, 8.0, 2));

  return {
    id,
    slug,
    name: sanitizeLocalized(src.name, existing?.name?.vi || 'Thời tiết mới', existing?.name?.en || 'Custom Weather'),
    description: sanitizeLocalized(
      src.description,
      existing?.description?.vi || 'Hiệu ứng thời tiết tùy chỉnh.',
      existing?.description?.en || 'Custom weather effect.'
    ),
    category,
    iconKey,
    defaultParticleModelPath:
      typeof src.defaultParticleModelPath === 'string' && src.defaultParticleModelPath.trim()
        ? src.defaultParticleModelPath.trim().slice(0, 255)
        : existing?.defaultParticleModelPath ?? null,
    particleBlobSha256:
      typeof src.particleBlobSha256 === 'string' && /^[a-f0-9]{64}$/i.test(src.particleBlobSha256.trim())
        ? src.particleBlobSha256.trim().toLowerCase()
        : src.particleBlobSha256 === null
          ? null
          : existing?.particleBlobSha256 ?? null,
    particleModelMeta:
      src.particleModelMeta && typeof src.particleModelMeta === 'object'
        ? src.particleModelMeta
        : existing?.particleModelMeta || { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    particles: {
      enabled: pSrc.enabled !== false,
      countHigh: clampInt(pSrc.countHigh, 360, 0, 1200),
      countBalanced: clampInt(pSrc.countBalanced, 210, 0, 800),
      countEco: clampInt(pSrc.countEco, 95, 0, 400),
      color: sanitizeHex(pSrc.color, '#e0f2fe'),
      emissiveColor: sanitizeHex(pSrc.emissiveColor, '#000000'),
      scaleMin: pScaleMin,
      scaleMax: pScaleMax,
      fallSpeed: clampNum(pSrc.fallSpeed, 4.2, 0.0, 40.0, 2),
      windX: clampNum(pSrc.windX, 1.2, -30.0, 30.0, 2),
      windZ: clampNum(pSrc.windZ, 0.4, -30.0, 30.0, 2),
      turbulence: clampNum(pSrc.turbulence, 0.65, 0.0, 8.0, 2),
      spinSpeed: clampNum(pSrc.spinSpeed, 1.6, 0.0, 15.0, 2),
      areaRadius: clampNum(pSrc.areaRadius, 28, 10, 60, 1),
      spawnHeight: clampNum(pSrc.spawnHeight, 18, 6, 40, 1),
    },
    footprints: {
      enabled: Boolean(fSrc.enabled),
      defaultModelPath:
        typeof fSrc.defaultModelPath === 'string' && fSrc.defaultModelPath.trim()
          ? fSrc.defaultModelPath.trim().slice(0, 255)
          : existing?.footprints?.defaultModelPath ?? null,
      blobSha256:
        typeof fSrc.blobSha256 === 'string' && /^[a-f0-9]{64}$/i.test(fSrc.blobSha256.trim())
          ? fSrc.blobSha256.trim().toLowerCase()
          : fSrc.blobSha256 === null
            ? null
            : existing?.footprints?.blobSha256 ?? null,
      modelMeta:
        fSrc.modelMeta && typeof fSrc.modelMeta === 'object'
          ? fSrc.modelMeta
          : existing?.footprints?.modelMeta || { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
      fadeDurationSec: clampNum(fSrc.fadeDurationSec, 8.0, 1.5, 45.0, 1),
      strideDistanceM: clampNum(fSrc.strideDistanceM, 0.85, 0.35, 2.5, 2),
      scale: clampNum(fSrc.scale, 1.0, 0.3, 3.0, 2),
      color: sanitizeHex(fSrc.color, '#94b3c9'),
      opacity: clampNum(fSrc.opacity, 0.78, 0.1, 1.0, 2),
    },
    atmosphere: {
      fogDensityMult: clampNum(aSrc.fogDensityMult, 1.0, 0.6, 2.5, 2),
      fogTint: sanitizeHex(aSrc.fogTint, '#ffffff'),
      fogTintStrength: clampNum(aSrc.fogTintStrength, 0.0, 0.0, 0.85, 2),
      sunIntensityMult: clampNum(aSrc.sunIntensityMult, 1.0, 0.25, 1.4, 2),
      lightningEnabled: Boolean(aSrc.lightningEnabled),
      lightningIntervalSec: clampNum(aSrc.lightningIntervalSec, 11.0, 3.0, 60.0, 1),
    },
    playerEffects: {
      moveSpeedMult: clampNum(eSrc.moveSpeedMult, 1.0, 0.45, 1.45, 2),
      staminaDrainMult: clampNum(eSrc.staminaDrainMult, 1.0, 0.5, 2.5, 2),
      staminaRegenMult: clampNum(eSrc.staminaRegenMult, 1.0, 0.35, 2.0, 2),
      windPushForce: clampNum(eSrc.windPushForce, 0.0, 0.0, 4.0, 2),
      dotDamagePerSec: clampNum(eSrc.dotDamagePerSec, 0.0, 0.0, 25.0, 1),
      lightningHazardEnabled: Boolean(eSrc.lightningHazardEnabled),
      lightningHazardDamage: clampInt(eSrc.lightningHazardDamage, 28, 0, 150),
      statusLabel: sanitizeLocalized(
        eSrc.statusLabel,
        existing?.playerEffects?.statusLabel?.vi || 'Bình thường',
        existing?.playerEffects?.statusLabel?.en || 'Normal'
      ),
    },
    isBuiltin: Boolean(existing?.isBuiltin ?? src.isBuiltin ?? false),
  };
}

function hashSeed(worldSeed, regionId, salt) {
  let h = ((Number(worldSeed) || 1337) ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  const rid = String(regionId || '');
  for (let i = 0; i < rid.length; i++) {
    h = Math.imul(h ^ rid.charCodeAt(i), 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function hashUnit(worldSeed, regionId, salt) {
  return hashSeed(worldSeed, regionId, salt) / 4294967296;
}

function getCycleWindow(worldSeed, regionId, cycleIndex, cfg, eventCandidates) {
  const uCalm = hashUnit(worldSeed, regionId, cycleIndex * 7 + 1);
  const uActive = hashUnit(worldSeed, regionId, cycleIndex * 7 + 3);
  const pickHash = hashSeed(worldSeed, regionId, cycleIndex * 7 + 5);

  const calmSec = Math.max(
    15,
    Math.round(cfg.intervalMinSec + uCalm * Math.max(0, cfg.intervalMaxSec - cfg.intervalMinSec))
  );
  const activeSec = Math.max(
    15,
    Math.round(cfg.durationMinSec + uActive * Math.max(0, cfg.durationMaxSec - cfg.durationMinSec))
  );
  const weatherId = eventCandidates[pickHash % eventCandidates.length] || cfg.baseWeatherId;
  return { calmSec, activeSec, weatherId };
}

/**
 * Deterministically evaluates the active weather state for a region at a given world elapsed time.
 * Alternates Calm Interval (intervalMinSec..intervalMaxSec) <-> Active Event (durationMinSec..durationMaxSec)
 * with smooth ramp-in / ramp-out transitionFactor (0..1).
 * Identical on Client (Solo) and Server/Co-op so all players in the same biome stay synced.
 */
export function resolveRegionWeatherState(region, worldSeed, elapsedSec) {
  const rawW = region?.weather;
  if (!rawW) {
    return {
      weatherId: 'weather_clear',
      phase: 'FIXED',
      transitionFactor: 1.0,
      phaseRemainingSec: 0,
      nextWeatherId: 'weather_clear',
      activeEventWeatherId: 'weather_clear',
    };
  }

  const w = sanitizeRegionWeatherConfig(rawW);
  const baseId = w.baseWeatherId || 'weather_clear';

  if (w.mode === 'FIXED') {
    const fixedId = w.defaultWeatherId || baseId;
    return {
      weatherId: fixedId,
      phase: 'FIXED',
      transitionFactor: 1.0,
      phaseRemainingSec: 0,
      nextWeatherId: fixedId,
      activeEventWeatherId: fixedId,
    };
  }

  const eventCandidates = (w.allowedWeatherIds || []).filter((id) => id && id !== baseId);
  if (eventCandidates.length === 0) {
    return {
      weatherId: baseId,
      phase: 'FIXED',
      transitionFactor: 1.0,
      phaseRemainingSec: 0,
      nextWeatherId: baseId,
      activeEventWeatherId: baseId,
    };
  }

  const rid = String(region?.id || 'region');
  const firstCycle = getCycleWindow(worldSeed, rid, 0, w, eventCandidates);
  // Deterministic per-region phase offset so biomes aren't all synchronized to start raining at the exact same second
  const offsetSec = Math.floor(hashUnit(worldSeed, rid, 99991) * (firstCycle.calmSec + firstCycle.activeSec));
  const t = Math.max(0, Number(elapsedSec) || 0) + offsetSec;

  let cursor = 0;
  let cycleIdx = 0;
  // Cap iterations safely (1000 cycles ~= 10+ real-world days)
  while (cycleIdx < 1000) {
    const win = cycleIdx === 0 ? firstCycle : getCycleWindow(worldSeed, rid, cycleIdx, w, eventCandidates);
    const cycleTotal = win.calmSec + win.activeSec;
    if (t < cursor + cycleTotal) {
      const localT = t - cursor;
      if (localT < win.calmSec) {
        return {
          weatherId: baseId,
          phase: 'CALM',
          transitionFactor: 1.0,
          phaseRemainingSec: Math.max(0, Math.ceil(win.calmSec - localT)),
          nextWeatherId: win.weatherId,
          activeEventWeatherId: win.weatherId,
        };
      }
      const activeLocalT = localT - win.calmSec;
      const fade = Math.min(w.transitionFadeSec || 12, win.activeSec * 0.45);
      let transitionFactor = 1.0;
      if (fade > 0.01) {
        if (activeLocalT < fade) {
          transitionFactor = Math.max(0.02, activeLocalT / fade);
        } else if (win.activeSec - activeLocalT < fade) {
          transitionFactor = Math.max(0.02, (win.activeSec - activeLocalT) / fade);
        }
      }
      return {
        weatherId: win.weatherId,
        phase: 'ACTIVE',
        transitionFactor: Math.round(transitionFactor * 1000) / 1000,
        phaseRemainingSec: Math.max(0, Math.ceil(win.activeSec - activeLocalT)),
        nextWeatherId: baseId,
        activeEventWeatherId: win.weatherId,
      };
    }
    cursor += cycleTotal;
    cycleIdx++;
  }

  return {
    weatherId: baseId,
    phase: 'CALM',
    transitionFactor: 1.0,
    phaseRemainingSec: w.intervalMinSec,
    nextWeatherId: eventCandidates[0],
    activeEventWeatherId: eventCandidates[0],
  };
}

/**
 * Generates a preview timeline of Calm / Active weather windows over `horizonSec` (default 3600s = 60 min)
 * for the Admin Weather Schedule UI.
 */
export function simulateRegionWeatherTimeline(region, worldSeed = 1337, horizonSec = 3600) {
  const w = sanitizeRegionWeatherConfig(region?.weather);
  const baseId = w.baseWeatherId || 'weather_clear';
  if (w.mode === 'FIXED') {
    return [{ phase: 'FIXED', weatherId: w.defaultWeatherId || baseId, startSec: 0, endSec: horizonSec }];
  }
  const eventCandidates = (w.allowedWeatherIds || []).filter((id) => id && id !== baseId);
  if (eventCandidates.length === 0) {
    return [{ phase: 'FIXED', weatherId: baseId, startSec: 0, endSec: horizonSec }];
  }
  const rid = String(region?.id || 'region');
  const segments = [];
  let cursor = 0;
  let cycleIdx = 0;
  while (cursor < horizonSec && cycleIdx < 200) {
    const win = getCycleWindow(worldSeed, rid, cycleIdx, w, eventCandidates);
    const calmEnd = Math.min(horizonSec, cursor + win.calmSec);
    if (calmEnd > cursor) {
      segments.push({ phase: 'CALM', weatherId: baseId, startSec: cursor, endSec: calmEnd });
    }
    cursor = calmEnd;
    if (cursor < horizonSec) {
      const actEnd = Math.min(horizonSec, cursor + win.activeSec);
      if (actEnd > cursor) {
        segments.push({ phase: 'ACTIVE', weatherId: win.weatherId, startSec: cursor, endSec: actEnd });
      }
      cursor = actEnd;
    }
    cycleIdx++;
  }
  return segments;
}

export function resolveRegionWeatherId(region, worldSeed, elapsedSec) {
  return resolveRegionWeatherState(region, worldSeed, elapsedSec).weatherId;
}
