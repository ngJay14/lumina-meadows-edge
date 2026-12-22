/**
 * Shared 100% Data-Driven NPC Schema, Shop/Barter Offers, Branching Lore Dialogue,
 * Bounty Quests, Movement AI Modes & Region Spawn Rules.
 * Used identically by Client (Runtime + Admin Console) and Server (PostgreSQL + REST + Content Snapshot).
 */

export const NPC_ROLES = [
  'MERCHANT',
  'BLACKSMITH',
  'CHRONICLER',
  'ALCHEMIST',
  'SCOUT',
  'QUEST_GIVER',
  'CUSTOM',
];

export const NPC_ROLE_META = {
  MERCHANT: { label: { vi: 'Thương Nhân', en: 'Merchant' }, colorHex: '#f59e0b', badge: '🪙' },
  BLACKSMITH: { label: { vi: 'Thợ Rèn', en: 'Blacksmith' }, colorHex: '#f97316', badge: '🔨' },
  CHRONICLER: { label: { vi: 'Học Giả', en: 'Chronicler' }, colorHex: '#38bdf8', badge: '📖' },
  ALCHEMIST: { label: { vi: 'Dược Sư', en: 'Alchemist' }, colorHex: '#34d399', badge: '🧪' },
  SCOUT: { label: { vi: 'Trinh Sát', en: 'Scout' }, colorHex: '#a3e635', badge: '🧭' },
  QUEST_GIVER: { label: { vi: 'Ủy Thác', en: 'Quest Giver' }, colorHex: '#c084fc', badge: '📜' },
  CUSTOM: { label: { vi: 'NPC Tự Do', en: 'Custom NPC' }, colorHex: '#94a3b8', badge: '💬' },
};

export const NPC_SERVICE_KINDS = [
  'DIALOGUE_LORE',
  'SHOP_BUY',
  'TRADE_EXCHANGE',
  'SHOP_SELL',
  'HEAL_BLESSING',
  'FORGE_REPAIR',
  'BOUNTY_QUEST',
  'WAYPOINT_GUIDE',
];

export const NPC_SERVICE_META = {
  DIALOGUE_LORE: { label: { vi: 'Trò Chuyện & Cốt Truyện', en: 'Dialogue & Lore' }, shortLabel: { vi: 'Cốt truyện', en: 'Lore' }, colorHex: '#38bdf8' },
  SHOP_BUY: { label: { vi: 'Cửa Hàng Mua Đồ', en: 'Item Shop' }, shortLabel: { vi: 'Mua đồ', en: 'Shop' }, colorHex: '#f59e0b' },
  TRADE_EXCHANGE: { label: { vi: 'Trao Đổi Vật Phẩm (Barter)', en: 'Barter Trade' }, shortLabel: { vi: 'Trao đổi', en: 'Trade' }, colorHex: '#c084fc' },
  SHOP_SELL: { label: { vi: 'Thu Mua & Đổi Ma Thạch', en: 'Sell & Exchange' }, shortLabel: { vi: 'Bán đồ', en: 'Sell' }, colorHex: '#eab308' },
  HEAL_BLESSING: { label: { vi: 'Hồi Phục & Ban Phước', en: 'Heal & Blessing' }, shortLabel: { vi: 'Hồi phục', en: 'Heal' }, colorHex: '#34d399' },
  FORGE_REPAIR: { label: { vi: 'Sửa & Rèn Vũ Khí', en: 'Repair & Forge' }, shortLabel: { vi: 'Sửa / Rèn', en: 'Forge' }, colorHex: '#f97316' },
  BOUNTY_QUEST: { label: { vi: 'Nhiệm Vụ Săn Thưởng', en: 'Bounty Quests' }, shortLabel: { vi: 'Nhiệm vụ', en: 'Quests' }, colorHex: '#fb7185' },
  WAYPOINT_GUIDE: { label: { vi: 'Dẫn Đường & Dịch Chuyển', en: 'Guide & Travel' }, shortLabel: { vi: 'Dẫn đường', en: 'Guide' }, colorHex: '#a3e635' },
};

export const NPC_MOVEMENT_MODES = [
  'STATIONARY',
  'ROAM_RADIUS',
  'ROAM_REGION',
  'ROAM_WORLD',
];

export const NPC_MOVEMENT_MODE_META = {
  STATIONARY: { label: { vi: 'Đứng yên tại chỗ', en: 'Stationary' } },
  ROAM_RADIUS: { label: { vi: 'Đi tuần quanh điểm spawn', en: 'Roam Around Spawn' } },
  ROAM_REGION: { label: { vi: 'Di chuyển tự do trong vùng', en: 'Free Roam in Region' } },
  ROAM_WORLD: { label: { vi: 'Lữ hành tự do toàn bản đồ', en: 'Free Roam Entire World' } },
};

export const NPC_ACTIVE_TIMES = ['ALWAYS', 'DAY_ONLY', 'NIGHT_ONLY'];

export const NPC_BLESSING_STATS = ['NONE', 'SPEED', 'ATK', 'STAMINA_REGEN'];

export const NPC_QUEST_KINDS = ['KILL_MOB', 'KILL_BOSS', 'COLLECT_ITEM', 'VISIT_REGION'];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function num(v, fallback, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, lo, hi);
}

function cleanHex(v, fallback) {
  const s = String(v || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function sanitizeSlug(raw, fallback = 'npc') {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return s || `${fallback}_${Date.now().toString(36)}`;
}

function sanitizeLocalized(raw, fbVi = '', fbEn = '') {
  if (typeof raw === 'string') {
    const t = raw.trim().slice(0, 600);
    return { vi: t || fbVi, en: t || fbEn };
  }
  const o = raw && typeof raw === 'object' ? raw : {};
  const vi = typeof o.vi === 'string' && o.vi.trim() ? o.vi.trim().slice(0, 600) : fbVi;
  const en = typeof o.en === 'string' && o.en.trim() ? o.en.trim().slice(0, 600) : fbEn;
  return { vi, en };
}

export function sanitizeNpcShopOffer(raw, idx = 0) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const mode = o.mode === 'BARTER' ? 'BARTER' : 'BUY';
  const itemId = String(o.itemId || '').trim().slice(0, 80);
  const barterCosts = Array.isArray(o.barterCosts)
    ? o.barterCosts
        .filter((c) => c && typeof c === 'object' && String(c.itemId || '').trim())
        .slice(0, 6)
        .map((c) => ({
          itemId: String(c.itemId).trim().slice(0, 80),
          qty: Math.round(num(c.qty, 1, 1, 999)),
        }))
    : [];
  const priceOverrideRaw = o.priceOverride;
  const priceOverride =
    priceOverrideRaw === null || priceOverrideRaw === undefined || priceOverrideRaw === ''
      ? null
      : Math.round(num(priceOverrideRaw, 0, 0, 999999));

  return {
    id: String(o.id || `offer_${idx + 1}`).trim().slice(0, 64),
    mode,
    itemId,
    qty: Math.round(num(o.qty, 1, 1, 99)),
    priceOverride,
    discountPct: Math.round(num(o.discountPct, 0, 0, 80)),
    barterCosts,
    minLevel: Math.round(num(o.minLevel, 1, 1, 99)),
    maxStockPerSession: Math.round(num(o.maxStockPerSession, 0, 0, 999)), // 0 = unlimited
    enabled: o.enabled !== false,
  };
}

export function sanitizeNpcDialogueNode(raw, idx = 0) {
  const n = raw && typeof raw === 'object' ? raw : {};
  const options = Array.isArray(n.options)
    ? n.options.slice(0, 6).map((opt, oi) => {
        const oo = opt && typeof opt === 'object' ? opt : {};
        const trig = NPC_SERVICE_KINDS.includes(oo.triggerService) ? oo.triggerService : null;
        return {
          id: String(oo.id || `opt_${oi + 1}`).trim().slice(0, 48),
          label: sanitizeLocalized(oo.label, 'Tiếp tục', 'Continue'),
          nextNodeId: oo.nextNodeId ? String(oo.nextNodeId).trim().slice(0, 48) : null,
          triggerService: trig,
        };
      })
    : [];
  return {
    id: String(n.id || (idx === 0 ? 'root' : `node_${idx + 1}`)).trim().slice(0, 48),
    speakerMood: ['NEUTRAL', 'FRIENDLY', 'MYSTERIOUS', 'URGENT'].includes(n.speakerMood)
      ? n.speakerMood
      : 'FRIENDLY',
    loreTag: n.loreTag ? String(n.loreTag).trim().slice(0, 48) : '',
    text: sanitizeLocalized(
      n.text,
      'Chào lữ khách! Ta có thể giúp gì cho ngươi?',
      'Greetings, traveler! How may I assist you?'
    ),
    options,
  };
}

export function sanitizeNpcDialogue(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const rawNodes = Array.isArray(d.nodes) && d.nodes.length > 0 ? d.nodes : [{ id: 'root' }];
  const nodes = rawNodes.slice(0, 24).map((node, idx) => sanitizeNpcDialogueNode(node, idx));
  const rootNodeId =
    d.rootNodeId && nodes.some((x) => x.id === d.rootNodeId) ? String(d.rootNodeId) : nodes[0].id;
  return { rootNodeId, nodes };
}

export function sanitizeNpcQuest(raw, idx = 0) {
  const q = raw && typeof raw === 'object' ? raw : {};
  const kind = NPC_QUEST_KINDS.includes(q.kind) ? q.kind : 'KILL_MOB';
  const rewardItems = Array.isArray(q.rewardItems)
    ? q.rewardItems
        .filter((it) => it && typeof it === 'object' && String(it.itemId || '').trim())
        .slice(0, 4)
        .map((it) => ({
          itemId: String(it.itemId).trim().slice(0, 80),
          qty: Math.round(num(it.qty, 1, 1, 99)),
        }))
    : [];
  return {
    id: String(q.id || `quest_${idx + 1}`).trim().slice(0, 64),
    title: sanitizeLocalized(q.title, `Nhiệm Vụ ${idx + 1}`, `Bounty Quest ${idx + 1}`),
    description: sanitizeLocalized(
      q.description,
      'Hoàn thành yêu cầu để nhận phần thưởng.',
      'Complete the objective to claim your reward.'
    ),
    kind,
    targetId: String(q.targetId || 'ANY').trim().slice(0, 80),
    targetLabel: sanitizeLocalized(q.targetLabel, 'Mục tiêu', 'Target'),
    targetCount: Math.round(num(q.targetCount, 3, 1, 999)),
    rewardCurrency: Math.round(num(q.rewardCurrency, 60, 0, 999999)),
    rewardExp: Math.round(num(q.rewardExp, 80, 0, 999999)),
    rewardItems,
    repeatable: Boolean(q.repeatable),
    enabled: q.enabled !== false,
  };
}

export function sanitizeNpcServices(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const enabledServices = Array.isArray(s.enabledServices)
    ? [...new Set(s.enabledServices.filter((k) => NPC_SERVICE_KINDS.includes(k)))]
    : ['DIALOGUE_LORE'];
  if (enabledServices.length === 0) enabledServices.push('DIALOGUE_LORE');

  const acceptedSellTypes = Array.isArray(s.acceptedSellTypes)
    ? [...new Set(s.acceptedSellTypes.map((x) => String(x || '').toUpperCase().trim()).filter(Boolean))].slice(0, 12)
    : ['WEAPON', 'MANA_STONE'];

  const bb = s.blessingBuff && typeof s.blessingBuff === 'object' ? s.blessingBuff : {};
  const blessingStat = NPC_BLESSING_STATS.includes(bb.stat) ? bb.stat : 'NONE';

  return {
    enabledServices,
    shopPriceMult: num(s.shopPriceMult, 1.0, 0.25, 3.0),
    sellBuybackMult: num(s.sellBuybackMult, 1.0, 0.2, 2.5),
    manaStoneExchangeBonusPct: Math.round(num(s.manaStoneExchangeBonusPct, 0, 0, 100)),
    acceptedSellTypes,
    healFee: Math.round(num(s.healFee, 0, 0, 99999)),
    healHpPct: num(s.healHpPct, 1.0, 0, 1.0),
    healStaminaPct: num(s.healStaminaPct, 1.0, 0, 1.0),
    healCooldownSec: Math.round(num(s.healCooldownSec, 120, 0, 3600)),
    blessingBuff: {
      stat: blessingStat,
      mult: num(bb.mult, 1.2, 1.0, 2.5),
      durationSec: Math.round(num(bb.durationSec, 90, 10, 600)),
    },
    repairDiscountPct: Math.round(num(s.repairDiscountPct, 0, 0, 80)),
    waypointFee: Math.round(num(s.waypointFee, 0, 0, 99999)),
  };
}

export function sanitizeNpcInteraction(raw, role = 'CUSTOM') {
  const i = raw && typeof raw === 'object' ? raw : {};
  const roleMeta = NPC_ROLE_META[role] || NPC_ROLE_META.CUSTOM;
  const ambientBarks = Array.isArray(i.ambientBarks)
    ? i.ambientBarks
        .slice(0, 6)
        .map((b) => sanitizeLocalized(b, '', ''))
        .filter((b) => b.vi || b.en)
    : [];
  const defaultMovementMode = NPC_MOVEMENT_MODES.includes(i.defaultMovementMode)
    ? i.defaultMovementMode
    : 'STATIONARY';
  return {
    interactRadius: num(i.interactRadius, 3.4, 1.5, 8.0),
    facePlayer: i.facePlayer !== false,
    markerColorHex: cleanHex(i.markerColorHex, roleMeta.colorHex),
    defaultMovementMode,
    defaultRoamRadius: num(i.defaultRoamRadius, 8.0, 0, 60),
    defaultMoveSpeed: num(i.defaultMoveSpeed, 2.1, 0.5, 6.0),
    ambientBarks,
  };
}

export function sanitizeNpcTransform(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  return {
    scale: num(t.scale, 1.0, 0.4, 2.5),
    offsetY: num(t.offsetY, 0.0, -1.5, 2.0),
    rotationYDeg: num(t.rotationYDeg, 0.0, -180, 180),
  };
}

export function sanitizeNpcAnimations(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const s = (k, fb) => String(a[k] ?? fb).trim().slice(0, 64);
  return {
    idle: s('idle', 'idle'),
    walk: s('walk', 'walk'),
    talk: s('talk', 'talk'),
    greet: s('greet', 'greet'),
    trade: s('trade', 'trade'),
    work: s('work', 'work'),
  };
}

export function sanitizeNpcDefinition(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const slug = sanitizeSlug(r.slug || r.id || r.name?.en || 'npc', 'npc');
  const id = String(r.id || `npc_${slug}`).trim().slice(0, 80);
  const role = NPC_ROLES.includes(r.role) ? r.role : 'CUSTOM';
  const tags = Array.isArray(r.tags)
    ? [...new Set(r.tags.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))].slice(0, 12)
    : [];

  return {
    id,
    slug,
    role,
    isEnabled: r.isEnabled !== false,
    sortOrder: Math.round(num(r.sortOrder, 0, -999, 9999)),
    name: sanitizeLocalized(r.name, 'NPC Mới', 'New NPC'),
    title: sanitizeLocalized(r.title, 'Cư Dân Lumina', 'Lumina Citizen'),
    description: sanitizeLocalized(r.description, '', ''),
    lore: sanitizeLocalized(r.lore, '', ''),
    tags,
    defaultModelPath: String(r.defaultModelPath || '/models/npcs/npc_merchant.glb').trim().slice(0, 200),
    blobSha256: r.blobSha256 ? String(r.blobSha256).trim() : null,
    iconBlobSha256: r.iconBlobSha256 ? String(r.iconBlobSha256).trim() : null,
    modelUrl: String(r.modelUrl || r.defaultModelPath || '/models/npcs/npc_merchant.glb').trim(),
    iconUrl: String(r.iconUrl || '').trim(),
    modelMeta: r.modelMeta && typeof r.modelMeta === 'object' ? r.modelMeta : {},
    transform: sanitizeNpcTransform(r.transform),
    animations: sanitizeNpcAnimations(r.animations),
    interaction: sanitizeNpcInteraction(r.interaction, role),
    services: sanitizeNpcServices(r.services),
    shopOffers: Array.isArray(r.shopOffers)
      ? r.shopOffers.slice(0, 48).map((o, idx) => sanitizeNpcShopOffer(o, idx)).filter((o) => o.itemId)
      : [],
    dialogue: sanitizeNpcDialogue(r.dialogue),
    quests: Array.isArray(r.quests)
      ? r.quests.slice(0, 12).map((q, idx) => sanitizeNpcQuest(q, idx))
      : [],
    isBuiltin: Boolean(r.isBuiltin),
  };
}

export function sanitizeRegionNpcSpawns(rawSpawns, fallbackList = []) {
  const src = Array.isArray(rawSpawns) ? rawSpawns : Array.isArray(fallbackList) ? fallbackList : [];
  const out = [];
  for (let i = 0; i < src.length && out.length < 24; i++) {
    const r = src[i];
    if (!r || typeof r !== 'object') continue;
    const npcId = String(r.npcId || '').trim().slice(0, 80);
    if (!npcId) continue;
    const placementMode = r.placementMode === 'PROCEDURAL' ? 'PROCEDURAL' : 'FIXED_PLACEMENTS';
    const movementMode = NPC_MOVEMENT_MODES.includes(r.movementMode) ? r.movementMode : 'STATIONARY';
    const activeTime = NPC_ACTIVE_TIMES.includes(r.activeTime) ? r.activeTime : 'ALWAYS';
    const fixedPoints = Array.isArray(r.fixedPoints)
      ? r.fixedPoints
          .filter((pt) => pt && typeof pt === 'object' && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.z)))
          .slice(0, 16)
          .map((pt) => ({
            x: Number(num(pt.x, 0, -1050, 1050).toFixed(2)),
            z: Number(num(pt.z, 0, -1050, 1050).toFixed(2)),
            rotationYDeg: Math.round(num(pt.rotationYDeg, 0, -180, 180)),
            scale: Number(num(pt.scale, 1.0, 0.5, 2.0).toFixed(2)),
          }))
      : [];

    out.push({
      id: String(r.id || `npc_rule_${i + 1}`).trim().slice(0, 64),
      npcId,
      enabled: r.enabled !== false,
      placementMode,
      fixedPoints,
      count: Math.round(num(r.count, 1, 1, 12)),
      minSpacing: num(r.minSpacing, 18, 4, 200),
      movementMode,
      roamRadius: num(r.roamRadius, 8, 0, 80),
      moveSpeed: num(r.moveSpeed, 2.1, 0.5, 6.0),
      pauseMinSec: num(r.pauseMinSec, 2.5, 0.5, 30),
      pauseMaxSec: num(r.pauseMaxSec, 6.5, 1.0, 45),
      activeTime,
      avoidWater: r.avoidWater !== false,
      preferNearWaypoint: Boolean(r.preferNearWaypoint),
    });
  }
  return out;
}
