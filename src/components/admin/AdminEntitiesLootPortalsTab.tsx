import { useEffect, useState } from 'react';
import { AlertTriangle, Compass, Crown, Package, Plus, RefreshCw, Save, Skull, Trash2 } from 'lucide-react';

interface Props {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

type SubResourceKey =
  | 'mobs'
  | 'zone-mob-spawns'
  | 'bosses'
  | 'zone-boss-placements'
  | 'chests'
  | 'loot-tables'
  | 'portals';

interface ResourceSpec {
  key: SubResourceKey;
  label: string;
  responseKey: string;
  defaultPayload: () => Record<string, unknown>;
}

const RESOURCE_SPECS: ResourceSpec[] = [
  {
    key: 'mobs',
    label: 'Quái (mob_definitions)',
    responseKey: 'mobs',
    defaultPayload: () => ({
      id: `mob_${Date.now().toString(36)}`,
      name: { vi: 'Quái Mới', en: 'New Mob' },
      description: { vi: 'Mô tả quái', en: 'Mob description' },
      lore: { vi: '', en: '' },
      defaultSkinId: null,
      baseHp: 60,
      baseAtk: 12,
      baseDef: 2,
      moveSpeed: 3.2,
      aggroRadius: 9,
      leashRadius: 18,
      defaultBehavior: 'AGGRESSIVE',
      availableSkillIds: ['skill_sun_cleave'],
      expReward: 25,
    }),
  },
  {
    key: 'zone-mob-spawns',
    label: 'Sinh Quái theo Zone',
    responseKey: 'zoneMobSpawns',
    defaultPayload: () => ({
      id: `spawn_${Date.now().toString(36)}`,
      zoneId: 'zone_whispering_woods',
      mobId: 'mob_meadow_sprite',
      skinId: null,
      overrideName: { vi: 'Quái Biến Thể', en: 'Zone Variant Mob' },
      overrideDescription: { vi: '', en: '' },
      overrideLore: { vi: '', en: '' },
      levelMin: 1,
      levelMax: 5,
      hp: 80,
      baseDamage: 14,
      spawnCount: 4,
      respawnSec: 30,
      spawnAreaPolygon: [],
      skillsConfig: [{ skillId: 'skill_sun_cleave', weight: 1, damage: 14, cooldownOverrideMs: 1800 }],
      rewardMode: 'DIRECT_DROP',
      lootTableId: 'loot_meadow_mob_basic',
      chestId: null,
    }),
  },
  {
    key: 'bosses',
    label: 'Thủ Lĩnh (boss_definitions)',
    responseKey: 'bosses',
    defaultPayload: () => ({
      id: `boss_${Date.now().toString(36)}`,
      name: { vi: 'Thủ Lĩnh Mới', en: 'New Boss' },
      description: { vi: '', en: '' },
      lore: { vi: '', en: '' },
      defaultSkinId: null,
      baseHp: 600,
      baseAtk: 28,
      baseDef: 5,
      moveSpeed: 3.4,
      aggroRadius: 14,
      leashRadius: 18,
      defaultBehavior: 'ARENA_GUARDIAN',
      availableSkillIds: ['skill_seismic_ring', 'skill_blight_mire'],
      expReward: 250,
      phasesConfig: [
        { phase: 1, hpThresholdPct: 100, animationClip: 'idle', speedMultiplier: 1, damageMultiplier: 1, skills: [{ skillId: 'skill_seismic_ring', weight: 1, damage: 28 }] },
        { phase: 2, hpThresholdPct: 50, animationClip: 'phase_shift', speedMultiplier: 1.2, damageMultiplier: 1.25, skills: [{ skillId: 'skill_seismic_ring', weight: 0.6, damage: 35 }, { skillId: 'skill_blight_mire', weight: 0.4, damage: 28 }] },
      ],
    }),
  },
  {
    key: 'zone-boss-placements',
    label: 'Đấu Trường Boss',
    responseKey: 'zoneBossPlacements',
    defaultPayload: () => ({
      id: `boss_place_${Date.now().toString(36)}`,
      zoneId: 'zone_whispering_woods',
      bossId: 'boss_ancient_guardian',
      skinId: null,
      arenaX: -72,
      arenaZ: -56,
      arenaRadius: 15,
      overrideName: null,
      overrideDescription: null,
      overrideLore: null,
      hp: 650,
      baseDamage: 30,
      skillsConfig: [],
      phasesOverride: [],
      bossRespawnSec: 60,
      rewardMode: 'CHEST_SPAWN',
      lootTableId: 'loot_boss_meadow_guardian',
      chestId: 'chest_boss_legendary',
      spawnPortalId: 'portal_woods_waypoint',
    }),
  },
  {
    key: 'chests',
    label: 'Rương (chest_definitions)',
    responseKey: 'chests',
    defaultPayload: () => ({
      id: `chest_${Date.now().toString(36)}`,
      name: { vi: 'Rương Chiến Lợi Phẩm', en: 'Shared Loot Chest' },
      description: { vi: 'Rương FFA dùng chung', en: 'Shared FFA chest' },
      rarity: 'RARE',
      skinId: null,
      idleVfxId: 'vfx_lumina_drop',
      openVfxId: 'vfx_lumina_drop',
      openAnimationClip: 'chest_open',
      despawnAfterOpenSec: 30,
    }),
  },
  {
    key: 'loot-tables',
    label: 'Bảng Rớt Đồ (loot_tables)',
    responseKey: 'lootTables',
    defaultPayload: () => ({
      id: `loot_${Date.now().toString(36)}`,
      name: { vi: 'Bảng Rớt Ma Thạch', en: 'Mana Stone Loot Table' },
      entries: [
        { rewardType: 'ITEM', refId: 'mana_stone_fragment', minQty: 1, maxQty: 2, dropChance: 1.0, minMobLevel: 1, maxMobLevel: 99 },
      ],
    }),
  },
  {
    key: 'portals',
    label: 'Cổng Dịch Chuyển (portals)',
    responseKey: 'portals',
    defaultPayload: () => ({
      id: `portal_${Date.now().toString(36)}`,
      name: { vi: 'Cổng Dịch Chuyển Mới', en: 'New Portal' },
      description: { vi: '', en: '' },
      lore: { vi: '', en: '' },
      skinId: null,
      idleVfxId: 'vfx_lumina_drop',
      activateVfxId: 'vfx_lumina_drop',
      teleportMode: 'WAYPOINT_NETWORK',
      destMapId: 'map_meadows_edge',
      destX: 0,
      destZ: 12,
      unlockedByDefault: true,
      zoneId: 'zone_sanctuary_glade',
      posX: 0,
      posZ: 12,
    }),
  },
];

function getAdminHeaders(): Record<string, string> {
  const token = window.localStorage.getItem('lumina_admin_token_v1') || '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export function AdminEntitiesLootPortalsTab({ pushToast }: Props) {
  const [activeKey, setActiveKey] = useState<SubResourceKey>('mobs');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isExisting, setIsExisting] = useState(false);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const spec = RESOURCE_SPECS.find((s) => s.key === activeKey) || RESOURCE_SPECS[0];

  const loadRows = async (targetSpec: ResourceSpec = spec) => {
    setLoading(true);
    setConflictMsg(null);
    try {
      const res = await fetch(`/api/admin/${targetSpec.key}`, { headers: getAdminHeaders() });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        pushToast('err', data.error || `Không thể tải ${targetSpec.label}`);
        return;
      }
      const list = Array.isArray(data[targetSpec.responseKey]) ? data[targetSpec.responseKey] : [];
      setRows(list);
    } catch {
      pushToast('err', 'Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedId(null);
    setJsonText('');
    setIsExisting(false);
    setExpectedUpdatedAt(null);
    void loadRows(spec);
  }, [activeKey]);

  const handleSelect = (row: Record<string, unknown>) => {
    setConflictMsg(null);
    setSelectedId(String(row.id || ''));
    setIsExisting(true);
    setExpectedUpdatedAt(typeof row.updatedAt === 'string' ? row.updatedAt : null);
    setJsonText(JSON.stringify(row, null, 2));
  };

  const handleCreateNew = () => {
    setConflictMsg(null);
    const draft = spec.defaultPayload();
    setSelectedId(String(draft.id));
    setIsExisting(false);
    setExpectedUpdatedAt(null);
    setJsonText(JSON.stringify(draft, null, 2));
  };

  const handleSave = async () => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonText) as Record<string, unknown>;
    } catch {
      pushToast('err', 'JSON không hợp lệ. Vui lòng kiểm tra cú pháp.');
      return;
    }
    const id = String(parsed.id || selectedId || '').trim();
    if (!id) {
      pushToast('err', 'Trường "id" không được để trống.');
      return;
    }

    setSaving(true);
    setConflictMsg(null);
    try {
      const url = isExisting ? `/api/admin/${spec.key}/${encodeURIComponent(id)}` : `/api/admin/${spec.key}`;
      const method = isExisting ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getAdminHeaders(),
        body: JSON.stringify({
          ...parsed,
          id,
          expectedUpdatedAt: isExisting ? expectedUpdatedAt : undefined,
        }),
      });
      const data = await res.json();
      if (res.status === 409 || data.code === 'OPTIMISTIC_LOCK_CONFLICT') {
        setConflictMsg(data.error || '409 Conflict: Bản ghi đã bị sửa bởi tab khác. Hãy tải lại trước khi lưu.');
        pushToast('err', 'Xung đột dữ liệu (409 Conflict). Vui lòng tải lại!');
        return;
      }
      if (!res.ok || !data.ok) {
        pushToast('err', data.error || 'Lưu thất bại.');
        return;
      }
      pushToast('ok', `Đã lưu ${spec.label} (${id}).`);
      await loadRows(spec);
      const savedObj =
        data.mob || data.spawn || data.boss || data.placement || data.chest || data.lootTable || data.portal;
      if (savedObj) {
        handleSelect(savedObj);
      }
    } catch {
      pushToast('err', 'Lỗi kết nối khi lưu.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(`Xóa bản ghi "${id}" khỏi ${spec.label}?`)) return;
    try {
      const res = await fetch(`/api/admin/${spec.key}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAdminHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        pushToast('err', data.error || 'Xóa thất bại.');
        return;
      }
      pushToast('ok', `Đã xóa ${id}.`);
      if (selectedId === id) {
        setSelectedId(null);
        setJsonText('');
      }
      await loadRows(spec);
    } catch {
      pushToast('err', 'Lỗi kết nối khi xóa.');
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 bg-stone-900/90 border border-stone-800 rounded-2xl p-3">
        {RESOURCE_SPECS.map((item) => {
          const active = item.key === activeKey;
          const Icon =
            item.key.includes('boss') ? Crown : item.key.includes('mob') ? Skull : item.key === 'portals' ? Compass : Package;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveKey(item.key)}
              className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                active
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-stone-950/70 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {conflictMsg && (
        <div className="rounded-xl bg-rose-950/70 border border-rose-500/60 p-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{conflictMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadRows(spec)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/60 font-bold hover:bg-rose-500/30"
          >
            Tải lại ngay
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-stone-900/80 border border-stone-800 rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-amber-200">
              {spec.label} ({rows.length})
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadRows(spec)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-stone-950 border border-stone-700 text-stone-300 hover:text-white"
                title="Làm mới"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleCreateNew}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-xs font-extrabold hover:bg-emerald-500/30"
              >
                <Plus className="w-4 h-4" />
                Tạo mới
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-[60dvh] overflow-y-auto pr-1">
            {rows.map((row) => {
              const id = String(row.id || '');
              const nameObj = (row.overrideName || row.name) as { vi?: string; en?: string } | undefined;
              const title = nameObj?.vi || nameObj?.en || id;
              const isSelected = selectedId === id;
              return (
                <div
                  key={id}
                  className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 cursor-pointer transition ${
                    isSelected
                      ? 'bg-amber-500/15 border-amber-400/70'
                      : 'bg-stone-950/70 border-stone-800 hover:border-stone-600'
                  }`}
                  onClick={() => handleSelect(row)}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-stone-100 truncate">{title}</div>
                    <div className="text-[11px] font-mono text-stone-400 truncate">{id}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(id);
                    }}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-rose-950/50 border border-rose-800/70 text-rose-300 hover:bg-rose-900/60 shrink-0"
                    title="Xóa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
            {!loading && rows.length === 0 && (
              <div className="text-xs text-stone-500 text-center py-6">Chưa có bản ghi nào.</div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-stone-900/80 border border-stone-800 rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-stone-100">
                {selectedId ? `${isExisting ? 'Chỉnh sửa' : 'Tạo mới'}: ${selectedId}` : 'Chọn 1 mục hoặc nhấn Tạo mới'}
              </h3>
              {expectedUpdatedAt && (
                <div className="text-[10px] font-mono text-stone-400">
                  Optimistic Lock (updatedAt): {expectedUpdatedAt}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={!jsonText || saving}
              onClick={() => void handleSave()}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold disabled:opacity-40"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Đang lưu...' : 'Lưu Working Draft'}
            </button>
          </div>

          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            rows={20}
            spellCheck={false}
            placeholder="Chọn một bản ghi ở cột bên trái hoặc nhấn 'Tạo mới' để chỉnh sửa cấu hình JSON..."
            className="w-full rounded-xl bg-stone-950 border border-stone-700 p-3 font-mono text-xs text-stone-100 focus:outline-none focus:border-amber-400"
          />
        </div>
      </div>
    </section>
  );
}
