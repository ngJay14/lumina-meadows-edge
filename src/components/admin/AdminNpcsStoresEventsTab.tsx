import { FormEvent, useCallback, useEffect, useState } from 'react';
import type {
  EventDefinition,
  StoreDefinition,
  ZoneNpcPlacementDefinition,
} from '../../data/worldManifest';
import {
  AdminNpcRecord,
  deleteAdminEvent,
  deleteAdminNpc,
  deleteAdminStore,
  deleteAdminZoneNpcPlacement,
  fetchAdminEvents,
  fetchAdminNpcs,
  fetchAdminStores,
  fetchAdminZoneNpcPlacements,
  saveAdminEvent,
  saveAdminNpc,
  saveAdminStore,
  saveAdminZoneNpcPlacement,
} from '../../net/adminClient';
import {
  isOptimisticLockConflict,
  OptimisticLockAlert,
  OptimisticLockConflictState,
} from './OptimisticLockAlert';

type SubTab = 'NPCS' | 'PLACEMENTS' | 'STORES' | 'EVENTS';

const NPC_ROLES = ['LORE_GUIDE', 'MERCHANT', 'BLACKSMITH_REPAIR', 'EVENT_GIVER'] as const;

export function AdminNpcsStoresEventsTab({
  pushToast,
}: {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}) {
  const [subTab, setSubTab] = useState<SubTab>('NPCS');
  const [loading, setLoading] = useState(false);
  const [lockConflict, setLockConflict] = useState<OptimisticLockConflictState | null>(null);

  const [npcs, setNpcs] = useState<AdminNpcRecord[]>([]);
  const [placements, setPlacements] = useState<ZoneNpcPlacementDefinition[]>([]);
  const [stores, setStores] = useState<StoreDefinition[]>([]);
  const [events, setEvents] = useState<EventDefinition[]>([]);

  // NPC Form
  const [npcId, setNpcId] = useState('');
  const [npcNameVi, setNpcNameVi] = useState('');
  const [npcNameEn, setNpcNameEn] = useState('');
  const [npcDescVi, setNpcDescVi] = useState('');
  const [npcDescEn, setNpcDescEn] = useState('');
  const [npcRoles, setNpcRoles] = useState<string[]>(['MERCHANT']);
  const [npcStoreId, setNpcStoreId] = useState('');
  const [npcAura, setNpcAura] = useState(6);
  const [npcDialogueJson, setNpcDialogueJson] = useState('{"startNodeId":"greeting","nodes":{}}');
  const [npcUpdatedAt, setNpcUpdatedAt] = useState<string | null>(null);

  // Placement Form
  const [plId, setPlId] = useState('');
  const [plZoneId, setPlZoneId] = useState('zone_sanctuary_glade');
  const [plNpcId, setPlNpcId] = useState('');
  const [plMode, setPlMode] = useState<'STATIC' | 'ROAM_POLYGON'>('STATIC');
  const [plPosX, setPlPosX] = useState(0);
  const [plPosZ, setPlPosZ] = useState(0);
  const [plFacingY, setPlFacingY] = useState(0);
  const [plRoamSpeed, setPlRoamSpeed] = useState(1.8);
  const [plPolygonJson, setPlPolygonJson] = useState('[]');
  const [plUpdatedAt, setPlUpdatedAt] = useState<string | null>(null);

  // Store Form
  const [stId, setStId] = useState('');
  const [stNameVi, setStNameVi] = useState('');
  const [stNameEn, setStNameEn] = useState('');
  const [stDescVi, setStDescVi] = useState('');
  const [stDescEn, setStDescEn] = useState('');
  const [stPlacementType, setStPlacementType] = useState<'NPC_BOUND' | 'WORLD_STRUCTURE'>('NPC_BOUND');
  const [stZoneId, setStZoneId] = useState('zone_sanctuary_glade');
  const [stPosX, setStPosX] = useState(0);
  const [stPosZ, setStPosZ] = useState(0);
  const [stOffersJson, setStOffersJson] = useState('[]');
  const [stUpdatedAt, setStUpdatedAt] = useState<string | null>(null);

  // Event Form
  const [evId, setEvId] = useState('');
  const [evNameVi, setEvNameVi] = useState('');
  const [evNameEn, setEvNameEn] = useState('');
  const [evDescVi, setEvDescVi] = useState('');
  const [evDescEn, setEvDescEn] = useState('');
  const [evActive, setEvActive] = useState(true);
  const [evObjectivesJson, setEvObjectivesJson] = useState('[]');
  const [evRewardsJson, setEvRewardsJson] = useState('[]');
  const [evUpdatedAt, setEvUpdatedAt] = useState<string | null>(null);

  const reloadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [n, p, s, e] = await Promise.all([
        fetchAdminNpcs(),
        fetchAdminZoneNpcPlacements(),
        fetchAdminStores(),
        fetchAdminEvents(),
      ]);
      setNpcs(n);
      setPlacements(p);
      setStores(s);
      setEvents(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  const handleSaveNpc = async (e: FormEvent) => {
    e.preventDefault();
    let dialogueTree: Record<string, unknown> = {};
    try {
      dialogueTree = JSON.parse(npcDialogueJson || '{}');
    } catch {
      pushToast('err', 'JSON dialogue_tree_i18n không hợp lệ.');
      return;
    }
    const res = await saveAdminNpc({
      id: npcId.trim(),
      name: { vi: npcNameVi.trim(), en: npcNameEn.trim() },
      description: { vi: npcDescVi.trim(), en: npcDescEn.trim() },
      npcRoles: npcRoles as AdminNpcRecord['npcRoles'],
      storeId: npcStoreId.trim() || null,
      safeAuraRadiusM: Number(npcAura) || 0,
      dialogueTree,
      expectedUpdatedAt: npcUpdatedAt,
    });
    if (!res.ok) {
      if (isOptimisticLockConflict(res)) {
        setLockConflict({
          entityLabel: `NPC "${npcId}"`,
          message: res.error || 'NPC đã bị chỉnh sửa ở tab khác.',
          currentUpdatedAt: res.currentUpdatedAt || null,
        });
      }
      pushToast('err', res.status === 409 ? `409 Conflict: ${res.error}` : res.error || 'Lưu NPC thất bại.');
      return;
    }
    setLockConflict(null);
    pushToast('ok', `Đã lưu NPC "${res.data?.id || npcId}".`);
    setNpcUpdatedAt(res.data?.updatedAt ?? null);
    void reloadAll();
  };

  const handleSavePlacement = async (e: FormEvent) => {
    e.preventDefault();
    let roamPolygon = [];
    try {
      roamPolygon = JSON.parse(plPolygonJson || '[]');
    } catch {
      pushToast('err', 'JSON roam_polygon không hợp lệ.');
      return;
    }
    const res = await saveAdminZoneNpcPlacement({
      id: plId.trim(),
      zoneId: plZoneId.trim(),
      npcId: plNpcId.trim(),
      movementMode: plMode,
      posX: Number(plPosX) || 0,
      posZ: Number(plPosZ) || 0,
      facingY: Number(plFacingY) || 0,
      roamSpeed: Number(plRoamSpeed) || 0,
      roamPolygon,
      expectedUpdatedAt: plUpdatedAt,
    });
    if (!res.ok) {
      if (isOptimisticLockConflict(res)) {
        setLockConflict({
          entityLabel: `NPC Placement "${plId}"`,
          message: res.error || 'Vị trí NPC đã bị chỉnh sửa ở tab khác.',
          currentUpdatedAt: res.currentUpdatedAt || null,
        });
      }
      pushToast('err', res.status === 409 ? `409 Conflict: ${res.error}` : res.error || 'Lưu vị trí NPC thất bại.');
      return;
    }
    setLockConflict(null);
    pushToast('ok', `Đã lưu vị trí NPC "${res.data?.id || plId}".`);
    setPlUpdatedAt(res.data?.updatedAt ?? null);
    void reloadAll();
  };

  const handleSaveStore = async (e: FormEvent) => {
    e.preventDefault();
    let offers = [];
    try {
      offers = JSON.parse(stOffersJson || '[]');
    } catch {
      pushToast('err', 'JSON offers không hợp lệ.');
      return;
    }
    const res = await saveAdminStore({
      id: stId.trim(),
      name: { vi: stNameVi.trim(), en: stNameEn.trim() },
      description: { vi: stDescVi.trim(), en: stDescEn.trim() },
      placementType: stPlacementType,
      zoneId: stZoneId.trim() || null,
      posX: Number(stPosX) || 0,
      posZ: Number(stPosZ) || 0,
      offers,
      expectedUpdatedAt: stUpdatedAt,
    });
    if (!res.ok) {
      if (isOptimisticLockConflict(res)) {
        setLockConflict({
          entityLabel: `Store "${stId}"`,
          message: res.error || 'Cửa hàng đã bị chỉnh sửa ở tab khác.',
          currentUpdatedAt: res.currentUpdatedAt || null,
        });
      }
      pushToast('err', res.status === 409 ? `409 Conflict: ${res.error}` : res.error || 'Lưu Cửa Hàng thất bại.');
      return;
    }
    setLockConflict(null);
    pushToast('ok', `Đã lưu Cửa Hàng "${res.data?.id || stId}".`);
    setStUpdatedAt(res.data?.updatedAt ?? null);
    void reloadAll();
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    let objectives = [];
    let rewards = [];
    try {
      objectives = JSON.parse(evObjectivesJson || '[]');
      rewards = JSON.parse(evRewardsJson || '[]');
    } catch {
      pushToast('err', 'JSON objectives hoặc rewards không hợp lệ.');
      return;
    }
    const res = await saveAdminEvent({
      id: evId.trim(),
      name: { vi: evNameVi.trim(), en: evNameEn.trim() },
      description: { vi: evDescVi.trim(), en: evDescEn.trim() },
      isActive: evActive,
      objectives,
      rewards,
      expectedUpdatedAt: evUpdatedAt,
    });
    if (!res.ok) {
      if (isOptimisticLockConflict(res)) {
        setLockConflict({
          entityLabel: `Event "${evId}"`,
          message: res.error || 'Sự kiện đã bị chỉnh sửa ở tab khác.',
          currentUpdatedAt: res.currentUpdatedAt || null,
        });
      }
      pushToast('err', res.status === 409 ? `409 Conflict: ${res.error}` : res.error || 'Lưu Sự Kiện thất bại.');
      return;
    }
    setLockConflict(null);
    pushToast('ok', `Đã lưu Sự Kiện "${res.data?.id || evId}".`);
    setEvUpdatedAt(res.data?.updatedAt ?? null);
    void reloadAll();
  };

  return (
    <section className="space-y-4">
      <OptimisticLockAlert
        conflict={lockConflict}
        onReload={() => {
          setLockConflict(null);
          void reloadAll();
        }}
        onDismiss={() => setLockConflict(null)}
        reloading={loading}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['NPCS', `NPC (${npcs.length})`],
              ['PLACEMENTS', `Vị trí NPC (${placements.length})`],
              ['STORES', `Cửa Hàng (${stores.length})`],
              ['EVENTS', `Sự Kiện (${events.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                subTab === key
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void reloadAll()}
          disabled={loading}
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200"
        >
          {loading ? 'Đang tải...' : '↻ Tải lại'}
        </button>
      </div>

      {/* NPCS CRUD */}
      {subTab === 'NPCS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveNpc} className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-3">
            <h3 className="text-sm font-bold text-amber-300">Tạo / Sửa NPC (Invulnerable)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={npcId} onChange={(e) => setNpcId(e.target.value)} placeholder="ID (vd: npc_master_orin)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={npcStoreId} onChange={(e) => setNpcStoreId(e.target.value)} placeholder="store_id (tùy chọn)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input value={npcNameVi} onChange={(e) => setNpcNameVi(e.target.value)} placeholder="Tên (VI)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={npcNameEn} onChange={(e) => setNpcNameEn(e.target.value)} placeholder="Name (EN)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={npcDescVi} onChange={(e) => setNpcDescVi(e.target.value)} placeholder="Mô tả (VI)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input value={npcDescEn} onChange={(e) => setNpcDescEn(e.target.value)} placeholder="Description (EN)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
            </div>
            <div className="flex flex-wrap gap-2 items-center text-xs">
              {NPC_ROLES.map((r) => (
                <label key={r} className="inline-flex items-center gap-1 bg-stone-950 px-2 py-1 rounded border border-stone-700">
                  <input
                    type="checkbox"
                    checked={npcRoles.includes(r)}
                    onChange={(e) =>
                      setNpcRoles((prev) => (e.target.checked ? [...prev, r] : prev.filter((x) => x !== r)))
                    }
                  />
                  <span>{r}</span>
                </label>
              ))}
              <label className="inline-flex items-center gap-1 ml-auto">
                <span>Safe Aura (m):</span>
                <input type="number" step="0.5" min="0" value={npcAura} onChange={(e) => setNpcAura(Number(e.target.value))} className="w-20 px-2 py-1 rounded bg-stone-950 border border-stone-700" />
              </label>
            </div>
            <textarea
              rows={5}
              value={npcDialogueJson}
              onChange={(e) => setNpcDialogueJson(e.target.value)}
              placeholder="dialogue_tree_i18n JSON"
              className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 font-mono text-[11px]"
            />
            <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs">
              Lưu NPC
            </button>
          </form>

          <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-2 max-h-[540px] overflow-y-auto">
            {npcs.map((n) => (
              <div key={n.id} className="rounded-xl bg-stone-950 border border-stone-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200 truncate">{n.id} — {n.name.vi}</div>
                  <div className="text-[11px] text-stone-400 truncate">Roles: {n.npcRoles.join(', ')} • Store: {n.storeId || '—'}</div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNpcId(n.id);
                      setNpcNameVi(n.name.vi);
                      setNpcNameEn(n.name.en);
                      setNpcDescVi(n.description?.vi || '');
                      setNpcDescEn(n.description?.en || '');
                      setNpcRoles(n.npcRoles);
                      setNpcStoreId(n.storeId || '');
                      setNpcAura(n.safeAuraRadiusM);
                      setNpcDialogueJson(JSON.stringify(n.dialogueTree || {}, null, 2));
                      setNpcUpdatedAt(n.updatedAt ?? null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await deleteAdminNpc(n.id);
                      pushToast(r.ok ? 'ok' : 'err', r.ok ? `Đã xóa ${n.id}` : r.error || 'Lỗi xóa');
                      void reloadAll();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-900/70 hover:bg-red-800 text-xs font-bold text-red-100"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ZONE NPC PLACEMENTS CRUD */}
      {subTab === 'PLACEMENTS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSavePlacement} className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-3">
            <h3 className="text-sm font-bold text-amber-300">Tạo / Sửa Vị Trí NPC (STATIC / ROAM_POLYGON)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={plId} onChange={(e) => setPlId(e.target.value)} placeholder="Placement ID" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={plZoneId} onChange={(e) => setPlZoneId(e.target.value)} placeholder="zone_id" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={plNpcId} onChange={(e) => setPlNpcId(e.target.value)} placeholder="npc_id" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <select value={plMode} onChange={(e) => setPlMode(e.target.value as 'STATIC' | 'ROAM_POLYGON')} className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs">
                <option value="STATIC">STATIC</option>
                <option value="ROAM_POLYGON">ROAM_POLYGON</option>
              </select>
              <input type="number" step="0.5" value={plPosX} onChange={(e) => setPlPosX(Number(e.target.value))} placeholder="pos_x" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input type="number" step="0.5" value={plPosZ} onChange={(e) => setPlPosZ(Number(e.target.value))} placeholder="pos_z" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input type="number" step="0.1" value={plFacingY} onChange={(e) => setPlFacingY(Number(e.target.value))} placeholder="facing_y" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input type="number" step="0.1" min="0" value={plRoamSpeed} onChange={(e) => setPlRoamSpeed(Number(e.target.value))} placeholder="roam_speed" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
            </div>
            <textarea rows={4} value={plPolygonJson} onChange={(e) => setPlPolygonJson(e.target.value)} placeholder='roam_polygon JSON: [{"x":4,"z":6},...]' className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 font-mono text-[11px]" />
            <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs">
              Lưu Vị Trí NPC
            </button>
          </form>

          <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-2 max-h-[540px] overflow-y-auto">
            {placements.map((p) => (
              <div key={p.id} className="rounded-xl bg-stone-950 border border-stone-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200 truncate">{p.id} ({p.movementMode})</div>
                  <div className="text-[11px] text-stone-400 truncate">NPC: {p.npcId} • Zone: {p.zoneId} • ({p.posX}, {p.posZ})</div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPlId(p.id);
                      setPlZoneId(p.zoneId);
                      setPlNpcId(p.npcId);
                      setPlMode(p.movementMode);
                      setPlPosX(p.posX);
                      setPlPosZ(p.posZ);
                      setPlFacingY(p.facingY);
                      setPlRoamSpeed(p.roamSpeed);
                      setPlPolygonJson(JSON.stringify(p.roamPolygon || [], null, 2));
                      setPlUpdatedAt(p.updatedAt ?? null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await deleteAdminZoneNpcPlacement(p.id);
                      pushToast(r.ok ? 'ok' : 'err', r.ok ? `Đã xóa ${p.id}` : r.error || 'Lỗi xóa');
                      void reloadAll();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-900/70 hover:bg-red-800 text-xs font-bold text-red-100"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STORES CRUD */}
      {subTab === 'STORES' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveStore} className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-3">
            <h3 className="text-sm font-bold text-amber-300">Tạo / Sửa Cửa Hàng (offers đa nguyên liệu)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={stId} onChange={(e) => setStId(e.target.value)} placeholder="Store ID" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <select value={stPlacementType} onChange={(e) => setStPlacementType(e.target.value as 'NPC_BOUND' | 'WORLD_STRUCTURE')} className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs">
                <option value="NPC_BOUND">NPC_BOUND</option>
                <option value="WORLD_STRUCTURE">WORLD_STRUCTURE</option>
              </select>
              <input value={stNameVi} onChange={(e) => setStNameVi(e.target.value)} placeholder="Tên (VI)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={stNameEn} onChange={(e) => setStNameEn(e.target.value)} placeholder="Name (EN)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={stDescVi} onChange={(e) => setStDescVi(e.target.value)} placeholder="Mô tả (VI)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input value={stDescEn} onChange={(e) => setStDescEn(e.target.value)} placeholder="Description (EN)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input value={stZoneId} onChange={(e) => setStZoneId(e.target.value)} placeholder="zone_id" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <div className="flex gap-2">
                <input type="number" step="0.5" value={stPosX} onChange={(e) => setStPosX(Number(e.target.value))} placeholder="pos_x" className="w-1/2 px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
                <input type="number" step="0.5" value={stPosZ} onChange={(e) => setStPosZ(Number(e.target.value))} placeholder="pos_z" className="w-1/2 px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              </div>
            </div>
            <textarea rows={6} value={stOffersJson} onChange={(e) => setStOffersJson(e.target.value)} placeholder="offers JSON array" className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 font-mono text-[11px]" />
            <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs">
              Lưu Cửa Hàng
            </button>
          </form>

          <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-2 max-h-[540px] overflow-y-auto">
            {stores.map((s) => (
              <div key={s.id} className="rounded-xl bg-stone-950 border border-stone-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200 truncate">{s.id} — {s.name.vi}</div>
                  <div className="text-[11px] text-stone-400 truncate">{s.placementType} • {s.offers.length} gói trao đổi</div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStId(s.id);
                      setStNameVi(s.name.vi);
                      setStNameEn(s.name.en);
                      setStDescVi(s.description?.vi || '');
                      setStDescEn(s.description?.en || '');
                      setStPlacementType(s.placementType);
                      setStZoneId(s.zoneId || '');
                      setStPosX(s.posX);
                      setStPosZ(s.posZ);
                      setStOffersJson(JSON.stringify(s.offers || [], null, 2));
                      setStUpdatedAt(s.updatedAt ?? null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await deleteAdminStore(s.id);
                      pushToast(r.ok ? 'ok' : 'err', r.ok ? `Đã xóa ${s.id}` : r.error || 'Lỗi xóa');
                      void reloadAll();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-900/70 hover:bg-red-800 text-xs font-bold text-red-100"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EVENTS CRUD */}
      {subTab === 'EVENTS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveEvent} className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-3">
            <h3 className="text-sm font-bold text-amber-300">Tạo / Sửa Sự Kiện & Thành Tựu</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={evId} onChange={(e) => setEvId(e.target.value)} placeholder="Event ID" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs">
                <input type="checkbox" checked={evActive} onChange={(e) => setEvActive(e.target.checked)} />
                <span>Đang hoạt động (is_active)</span>
              </label>
              <input value={evNameVi} onChange={(e) => setEvNameVi(e.target.value)} placeholder="Tên (VI)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={evNameEn} onChange={(e) => setEvNameEn(e.target.value)} placeholder="Name (EN)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" required />
              <input value={evDescVi} onChange={(e) => setEvDescVi(e.target.value)} placeholder="Mô tả (VI)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
              <input value={evDescEn} onChange={(e) => setEvDescEn(e.target.value)} placeholder="Description (EN)" className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-xs" />
            </div>
            <textarea rows={4} value={evObjectivesJson} onChange={(e) => setEvObjectivesJson(e.target.value)} placeholder="objectives JSON array" className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 font-mono text-[11px]" />
            <textarea rows={4} value={evRewardsJson} onChange={(e) => setEvRewardsJson(e.target.value)} placeholder="rewards JSON array" className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 font-mono text-[11px]" />
            <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs">
              Lưu Sự Kiện
            </button>
          </form>

          <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-4 space-y-2 max-h-[540px] overflow-y-auto">
            {events.map((ev) => (
              <div key={ev.id} className="rounded-xl bg-stone-950 border border-stone-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200 truncate">{ev.id} — {ev.name.vi}</div>
                  <div className="text-[11px] text-stone-400 truncate">
                    {ev.isActive ? 'ACTIVE' : 'INACTIVE'} • {ev.objectives.length} mục tiêu • {ev.rewards.length} phần thưởng
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEvId(ev.id);
                      setEvNameVi(ev.name.vi);
                      setEvNameEn(ev.name.en);
                      setEvDescVi(ev.description?.vi || '');
                      setEvDescEn(ev.description?.en || '');
                      setEvActive(ev.isActive);
                      setEvObjectivesJson(JSON.stringify(ev.objectives || [], null, 2));
                      setEvRewardsJson(JSON.stringify(ev.rewards || [], null, 2));
                      setEvUpdatedAt(ev.updatedAt ?? null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await deleteAdminEvent(ev.id);
                      pushToast(r.ok ? 'ok' : 'err', r.ok ? `Đã xóa ${ev.id}` : r.error || 'Lỗi xóa');
                      void reloadAll();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-900/70 hover:bg-red-800 text-xs font-bold text-red-100"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
