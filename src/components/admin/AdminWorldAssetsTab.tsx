import { useEffect, useState } from 'react';
import { AlertTriangle, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import type {
  AssetDefinition,
  LootTableDefinition,
  WorldMapDefinition,
  WorldZoneDefinition,
  ZoneAssetSpawnDefinition,
} from '../../data/worldManifest';
import {
  deleteAdminAssetDefinition,
  deleteAdminMap,
  deleteAdminZone,
  deleteAdminZoneSpawn,
  fetchAdminAssetDefinitions,
  fetchAdminLootTables,
  fetchAdminMaps,
  fetchAdminVfxList,
  fetchAdminZones,
  fetchAdminZoneSpawns,
  saveAdminAssetDefinition,
  saveAdminMap,
  saveAdminZone,
  saveAdminZoneSpawn,
  type VfxDefinitionRecord,
} from '../../net/adminClient';

interface Props {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

type SubTab = 'MAPS' | 'ZONES' | 'ASSETS' | 'SPAWNS';

const DEFAULT_SCALE_JSON = JSON.stringify(
  [
    { label: 'small', scale: 0.8, probability: 0.25 },
    { label: 'medium', scale: 1.0, probability: 0.5 },
    { label: 'large', scale: 1.25, probability: 0.2 },
    { label: 'giant', scale: 1.6, probability: 0.05 },
  ],
  null,
  2
);

export function AdminWorldAssetsTab({ pushToast }: Props) {
  const [subTab, setSubTab] = useState<SubTab>('MAPS');
  const [loading, setLoading] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const [maps, setMaps] = useState<WorldMapDefinition[]>([]);
  const [zones, setZones] = useState<WorldZoneDefinition[]>([]);
  const [assets, setAssets] = useState<AssetDefinition[]>([]);
  const [spawns, setSpawns] = useState<ZoneAssetSpawnDefinition[]>([]);
  const [vfxList, setVfxList] = useState<VfxDefinitionRecord[]>([]);
  const [lootTables, setLootTables] = useState<LootTableDefinition[]>([]);

  // Active editor states (track `isExisting` + `expectedUpdatedAt` for Optimistic Locking)
  const [editMap, setEditMap] = useState<WorldMapDefinition | null>(null);
  const [mapIsExisting, setMapIsExisting] = useState(false);
  const [mapPolyText, setMapPolyText] = useState('[]');

  const [editZone, setEditZone] = useState<WorldZoneDefinition | null>(null);
  const [zoneIsExisting, setZoneIsExisting] = useState(false);
  const [zonePolyText, setZonePolyText] = useState('[]');

  const [editAsset, setEditAsset] = useState<AssetDefinition | null>(null);
  const [assetIsExisting, setAssetIsExisting] = useState(false);
  const [assetColliderText, setAssetColliderText] = useState('{}');
  const [assetSpecialEffectsText, setAssetSpecialEffectsText] = useState('[]');

  const [editSpawn, setEditSpawn] = useState<ZoneAssetSpawnDefinition | null>(null);
  const [spawnIsExisting, setSpawnIsExisting] = useState(false);
  const [spawnPolyText, setSpawnPolyText] = useState('[]');
  const [spawnScaleText, setSpawnScaleText] = useState(DEFAULT_SCALE_JSON);

  const reloadAll = async () => {
    setLoading(true);
    setConflictMsg(null);
    const [m, z, a, s, vfxRes, lt] = await Promise.all([
      fetchAdminMaps(),
      fetchAdminZones(),
      fetchAdminAssetDefinitions(),
      fetchAdminZoneSpawns(),
      fetchAdminVfxList(),
      fetchAdminLootTables(),
    ]);
    setMaps(m);
    setZones(z);
    setAssets(a);
    setSpawns(s);
    setVfxList(vfxRes?.vfx ?? []);
    setLootTables(lt);
    setLoading(false);
  };

  useEffect(() => {
    void reloadAll();
  }, []);

  const parseJsonSafe = <T,>(text: string, fallback: T): { ok: boolean; value: T; error?: string } => {
    try {
      const parsed = JSON.parse(text);
      return { ok: true, value: parsed as T };
    } catch (err) {
      return { ok: false, value: fallback, error: err instanceof Error ? err.message : 'JSON không hợp lệ' };
    }
  };

  const handleSaveMap = async () => {
    if (!editMap) return;
    const poly = parseJsonSafe(mapPolyText, []);
    if (!poly.ok || !Array.isArray(poly.value)) {
      pushToast('err', `Polygon JSON lỗi: ${poly.error || 'Phải là mảng [{x,z}]'}`);
      return;
    }
    setConflictMsg(null);
    const res = await saveAdminMap(
      {
        ...editMap,
        polygon: poly.value,
        expectedUpdatedAt: mapIsExisting ? editMap.updatedAt ?? null : null,
      },
      mapIsExisting
    );
    if (res.status === 409 || res.code === 'OPTIMISTIC_LOCK_CONFLICT') {
      const msg = res.error || '409 Conflict: Bản ghi Map đã bị sửa bởi phiên khác. Hãy tải lại.';
      setConflictMsg(msg);
      pushToast('err', msg);
      return;
    }
    if (!res.ok) {
      pushToast('err', res.error || 'Lưu Map thất bại.');
      return;
    }
    pushToast('ok', `Đã lưu Map "${res.data?.id ?? editMap.id}".`);
    if (res.data) {
      setEditMap(res.data);
      setMapIsExisting(true);
      setMapPolyText(JSON.stringify(res.data.polygon ?? [], null, 2));
    }
    void reloadAll();
  };

  const handleSaveZone = async () => {
    if (!editZone) return;
    const poly = parseJsonSafe(zonePolyText, []);
    if (!poly.ok || !Array.isArray(poly.value)) {
      pushToast('err', `Polygon JSON lỗi: ${poly.error || 'Phải là mảng [{x,z}]'}`);
      return;
    }
    setConflictMsg(null);
    const res = await saveAdminZone(
      {
        ...editZone,
        polygon: poly.value,
        expectedUpdatedAt: zoneIsExisting ? editZone.updatedAt ?? null : null,
      },
      zoneIsExisting
    );
    if (res.status === 409 || res.code === 'OPTIMISTIC_LOCK_CONFLICT') {
      const msg = res.error || '409 Conflict: Bản ghi Zone đã bị sửa bởi phiên khác. Hãy tải lại.';
      setConflictMsg(msg);
      pushToast('err', msg);
      return;
    }
    if (!res.ok) {
      pushToast('err', res.error || 'Lưu Zone thất bại.');
      return;
    }
    pushToast('ok', `Đã lưu Zone "${res.data?.id ?? editZone.id}".`);
    if (res.data) {
      setEditZone(res.data);
      setZoneIsExisting(true);
      setZonePolyText(JSON.stringify(res.data.polygon ?? [], null, 2));
    }
    void reloadAll();
  };

  const handleSaveAsset = async () => {
    if (!editAsset) return;
    const colCfg = parseJsonSafe<Record<string, unknown>>(assetColliderText, {});
    if (!colCfg.ok || typeof colCfg.value !== 'object' || Array.isArray(colCfg.value)) {
      pushToast('err', `Collider Config JSON lỗi: ${colCfg.error || 'Phải là JSON object'}`);
      return;
    }
    const specEffects = parseJsonSafe<Array<Record<string, unknown>>>(assetSpecialEffectsText, []);
    if (!specEffects.ok || !Array.isArray(specEffects.value)) {
      pushToast('err', `special_effects JSON lỗi: ${specEffects.error || 'Phải là mảng JSON'}`);
      return;
    }
    setConflictMsg(null);
    const res = await saveAdminAssetDefinition(
      {
        ...editAsset,
        colliderConfig: colCfg.value,
        specialEffects: specEffects.value,
        expectedUpdatedAt: assetIsExisting ? editAsset.updatedAt ?? null : null,
      },
      assetIsExisting
    );
    if (res.status === 409 || res.code === 'OPTIMISTIC_LOCK_CONFLICT') {
      const msg = res.error || '409 Conflict: Bản ghi Asset đã bị sửa bởi phiên khác. Hãy tải lại.';
      setConflictMsg(msg);
      pushToast('err', msg);
      return;
    }
    if (!res.ok) {
      pushToast('err', res.error || 'Lưu Asset thất bại.');
      return;
    }
    pushToast('ok', `Đã lưu Asset "${res.data?.id ?? editAsset.id}".`);
    if (res.data) {
      setEditAsset(res.data);
      setAssetIsExisting(true);
      setAssetColliderText(JSON.stringify(res.data.colliderConfig ?? {}, null, 2));
      setAssetSpecialEffectsText(JSON.stringify(res.data.specialEffects ?? [], null, 2));
    }
    void reloadAll();
  };

  const handleSaveSpawn = async () => {
    if (!editSpawn) return;
    const poly = parseJsonSafe(spawnPolyText, []);
    const scaleDist = parseJsonSafe(spawnScaleText, []);
    if (!poly.ok || !Array.isArray(poly.value)) {
      pushToast('err', `Region Polygon JSON lỗi: ${poly.error || 'Phải là mảng [{x,z}]'}`);
      return;
    }
    if (!scaleDist.ok || !Array.isArray(scaleDist.value)) {
      pushToast('err', `scale_distribution JSON lỗi: ${scaleDist.error || 'Phải là mảng'}`);
      return;
    }
    const probSum = scaleDist.value.reduce(
      (acc: number, e: { probability?: number }) => acc + Number(e?.probability ?? 0),
      0
    );
    if (Math.abs(probSum - 1.0) > 0.001) {
      pushToast('err', `Tổng xác suất scale_distribution phải = 1.0 ± 0.001 (hiện tại: ${probSum.toFixed(4)}).`);
      return;
    }
    setConflictMsg(null);
    const res = await saveAdminZoneSpawn(
      {
        ...editSpawn,
        regionPolygon: poly.value,
        scaleDistribution: scaleDist.value,
        expectedUpdatedAt: spawnIsExisting ? editSpawn.updatedAt ?? null : null,
      },
      spawnIsExisting
    );
    if (res.status === 409 || res.code === 'OPTIMISTIC_LOCK_CONFLICT') {
      const msg = res.error || '409 Conflict: Bản ghi Spawn đã bị sửa bởi phiên khác. Hãy tải lại.';
      setConflictMsg(msg);
      pushToast('err', msg);
      return;
    }
    if (!res.ok) {
      pushToast('err', res.error || 'Lưu Zone Asset Spawn thất bại.');
      return;
    }
    pushToast('ok', `Đã lưu Spawn "${res.data?.id ?? editSpawn.id}".`);
    if (res.data) {
      setEditSpawn(res.data);
      setSpawnIsExisting(true);
      setSpawnPolyText(JSON.stringify(res.data.regionPolygon ?? [], null, 2));
      setSpawnScaleText(JSON.stringify(res.data.scaleDistribution ?? [], null, 2));
    }
    void reloadAll();
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-stone-900/90 border border-stone-800 p-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['MAPS', `Bản đồ (${maps.length})`],
              ['ZONES', `Khu vực / Zones (${zones.length})`],
              ['ASSETS', `Asset 3D (${assets.length})`],
              ['SPAWNS', `Rải Asset (${spawns.length})`],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => {
                setSubTab(tabKey);
                setConflictMsg(null);
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
                subTab === tabKey
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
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
          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Tải lại
        </button>
      </div>

      {conflictMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-950/70 border border-rose-500/60 p-3 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="font-semibold">{conflictMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void reloadAll()}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
          >
            Tải bản mới nhất
          </button>
        </div>
      )}

      {/* ================= SUB-TAB 1: MAPS ================= */}
      {subTab === 'MAPS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl bg-stone-900/90 border border-stone-800 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-200">Danh sách Maps</h3>
              <button
                type="button"
                onClick={() => {
                  setMapIsExisting(false);
                  setEditMap({
                    id: `map_${Date.now().toString(36)}`,
                    slug: `map-${Date.now().toString(36)}`,
                    mapType: 'open_world',
                    name: { vi: 'Bản đồ mới', en: 'New Map' },
                    description: { vi: '', en: '' },
                    lore: { vi: '', en: '' },
                    shape: 'ROUNDED_RECT',
                    originX: 0,
                    originZ: 0,
                    width: 256,
                    height: 256,
                    polygon: [],
                    blendWidth: 32,
                    blendNoiseScale: 0.04,
                    themeConfig: {},
                    sortOrder: maps.length + 1,
                  });
                  setMapPolyText('[]');
                }}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Thêm Map
              </button>
            </div>
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto">
              {maps.map((m) => (
                <div
                  key={m.id}
                  onClick={() => {
                    setEditMap({ ...m });
                    setMapIsExisting(true);
                    setMapPolyText(JSON.stringify(m.polygon ?? [], null, 2));
                    setConflictMsg(null);
                  }}
                  className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
                    editMap?.id === m.id
                      ? 'bg-emerald-950/40 border-emerald-500/60'
                      : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-stone-100 truncate">
                      {m.name.vi} <span className="text-stone-400">({m.id})</span>
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {m.mapType} • {m.shape} • {m.width}×{m.height}m
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const res = await deleteAdminMap(m.id);
                      if (res.ok) {
                        pushToast('ok', `Đã xóa Map "${m.id}".`);
                        if (editMap?.id === m.id) setEditMap(null);
                        void reloadAll();
                      } else {
                        pushToast('err', res.error || 'Xóa thất bại.');
                      }
                    }}
                    className="p-2 text-rose-400 hover:bg-rose-950/50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3">
            {!editMap ? (
              <div className="text-xs text-stone-400 py-8 text-center">
                Chọn một Map bên trái hoặc bấm &ldquo;Thêm Map&rdquo; để chỉnh sửa.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-emerald-300">
                    {mapIsExisting ? `Chỉnh sửa Map: ${editMap.id}` : 'Tạo Map mới'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => void handleSaveMap()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold"
                  >
                    <Save className="w-4 h-4" /> Lưu Map
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-stone-400">ID</span>
                    <input
                      value={editMap.id}
                      disabled={mapIsExisting}
                      onChange={(e) => setEditMap({ ...editMap, id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 disabled:opacity-50"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Slug</span>
                    <input
                      value={editMap.slug}
                      onChange={(e) => setEditMap({ ...editMap, slug: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Tên (VI)</span>
                    <input
                      value={editMap.name.vi}
                      onChange={(e) =>
                        setEditMap({ ...editMap, name: { ...editMap.name, vi: e.target.value } })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Name (EN)</span>
                    <input
                      value={editMap.name.en}
                      onChange={(e) =>
                        setEditMap({ ...editMap, name: { ...editMap.name, en: e.target.value } })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">map_type</span>
                    <select
                      value={editMap.mapType}
                      onChange={(e) =>
                        setEditMap({ ...editMap, mapType: e.target.value as WorldMapDefinition['mapType'] })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="open_world">open_world</option>
                      <option value="pvp_arena">pvp_arena</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">shape</span>
                    <select
                      value={editMap.shape}
                      onChange={(e) =>
                        setEditMap({ ...editMap, shape: e.target.value as WorldMapDefinition['shape'] })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="CIRCLE">CIRCLE</option>
                      <option value="ROUNDED_RECT">ROUNDED_RECT</option>
                      <option value="POLYGON">POLYGON</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">origin_x / origin_z</span>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={editMap.originX}
                        onChange={(e) => setEditMap({ ...editMap, originX: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                      <input
                        type="number"
                        value={editMap.originZ}
                        onChange={(e) => setEditMap({ ...editMap, originZ: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                    </div>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">width / height (m)</span>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={editMap.width}
                        onChange={(e) => setEditMap({ ...editMap, width: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                      <input
                        type="number"
                        value={editMap.height}
                        onChange={(e) => setEditMap({ ...editMap, height: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                    </div>
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="text-stone-400">polygon_points JSON (mảng {`[{"x":0,"z":0}, ...]`})</span>
                  <textarea
                    rows={4}
                    value={mapPolyText}
                    onChange={(e) => setMapPolyText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-emerald-200"
                  />
                </label>
                {editMap.updatedAt && (
                  <div className="text-[11px] text-stone-500">
                    Optimistic Lock `updated_at`: <span className="font-mono">{editMap.updatedAt}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 2: ZONES ================= */}
      {subTab === 'ZONES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl bg-stone-900/90 border border-stone-800 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-200">Danh sách Zones</h3>
              <button
                type="button"
                onClick={() => {
                  setZoneIsExisting(false);
                  setEditZone({
                    id: `zone_${Date.now().toString(36)}`,
                    mapId: maps[0]?.id || 'map_meadows_edge',
                    name: { vi: 'Khu vực mới', en: 'New Zone' },
                    description: { vi: '', en: '' },
                    lore: { vi: '', en: '' },
                    shape: 'CIRCLE',
                    centerX: 0,
                    centerZ: 0,
                    radius: 48,
                    polygon: [],
                    recommendedLevelMin: 1,
                    recommendedLevelMax: 5,
                    fogRevealRadius: 32,
                    isSafeZone: false,
                    sortOrder: zones.length + 1,
                  });
                  setZonePolyText('[]');
                }}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Thêm Zone
              </button>
            </div>
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto">
              {zones.map((z) => (
                <div
                  key={z.id}
                  onClick={() => {
                    setEditZone({ ...z });
                    setZoneIsExisting(true);
                    setZonePolyText(JSON.stringify(z.polygon ?? [], null, 2));
                    setConflictMsg(null);
                  }}
                  className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
                    editZone?.id === z.id
                      ? 'bg-emerald-950/40 border-emerald-500/60'
                      : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-stone-100 truncate">
                      {z.name.vi} <span className="text-stone-400">({z.id})</span>
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {z.mapId} • {z.shape} • ({z.centerX}, {z.centerZ}) r={z.radius}m
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const res = await deleteAdminZone(z.id);
                      if (res.ok) {
                        pushToast('ok', `Đã xóa Zone "${z.id}".`);
                        if (editZone?.id === z.id) setEditZone(null);
                        void reloadAll();
                      } else {
                        pushToast('err', res.error || 'Xóa thất bại.');
                      }
                    }}
                    className="p-2 text-rose-400 hover:bg-rose-950/50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3">
            {!editZone ? (
              <div className="text-xs text-stone-400 py-8 text-center">
                Chọn một Zone bên trái hoặc bấm &ldquo;Thêm Zone&rdquo;.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-emerald-300">
                    {zoneIsExisting ? `Chỉnh sửa Zone: ${editZone.id}` : 'Tạo Zone mới'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => void handleSaveZone()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold"
                  >
                    <Save className="w-4 h-4" /> Lưu Zone
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-stone-400">ID</span>
                    <input
                      value={editZone.id}
                      disabled={zoneIsExisting}
                      onChange={(e) => setEditZone({ ...editZone, id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 disabled:opacity-50"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">map_id</span>
                    <select
                      value={editZone.mapId}
                      onChange={(e) => setEditZone({ ...editZone, mapId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      {maps.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id} ({m.name.vi})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Tên (VI)</span>
                    <input
                      value={editZone.name.vi}
                      onChange={(e) =>
                        setEditZone({ ...editZone, name: { ...editZone.name, vi: e.target.value } })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Name (EN)</span>
                    <input
                      value={editZone.name.en}
                      onChange={(e) =>
                        setEditZone({ ...editZone, name: { ...editZone.name, en: e.target.value } })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">shape</span>
                    <select
                      value={editZone.shape}
                      onChange={(e) =>
                        setEditZone({ ...editZone, shape: e.target.value as WorldZoneDefinition['shape'] })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="CIRCLE">CIRCLE</option>
                      <option value="RECT">RECT</option>
                      <option value="POLYGON">POLYGON</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">center_x / center_z / radius</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="number"
                        value={editZone.centerX}
                        onChange={(e) => setEditZone({ ...editZone, centerX: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                      <input
                        type="number"
                        value={editZone.centerZ}
                        onChange={(e) => setEditZone({ ...editZone, centerZ: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                      <input
                        type="number"
                        value={editZone.radius}
                        onChange={(e) => setEditZone({ ...editZone, radius: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                    </div>
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="text-stone-400">polygon_points JSON</span>
                  <textarea
                    rows={4}
                    value={zonePolyText}
                    onChange={(e) => setZonePolyText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-emerald-200"
                  />
                </label>
                {editZone.updatedAt && (
                  <div className="text-[11px] text-stone-500">
                    Optimistic Lock `updated_at`: <span className="font-mono">{editZone.updatedAt}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 3: ASSET DEFINITIONS ================= */}
      {subTab === 'ASSETS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl bg-stone-900/90 border border-stone-800 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-200">Asset Definitions</h3>
              <button
                type="button"
                onClick={() => {
                  setAssetIsExisting(false);
                  setEditAsset({
                    id: `asset_${Date.now().toString(36)}`,
                    isSpecial: false,
                    name: { vi: 'Vật thể mới', en: 'New Asset' },
                    description: { vi: '', en: '' },
                    lore: { vi: '', en: '' },
                    defaultSkinId: null,
                    animationMode: 'SHADER_SWAY',
                    colliderType: 'SOLID_PRIMITIVE',
                    colliderConfig: { primitive: 'cylinder', radius: 0.5, halfHeight: 1.5, offsetY: 1.5 },
                    specialEffects: [],
                    idleVfxId: null,
                    triggerVfxId: null,
                    harvestLootTableId: null,
                  });
                  setAssetColliderText(
                    JSON.stringify({ primitive: 'cylinder', radius: 0.5, halfHeight: 1.5, offsetY: 1.5 }, null, 2)
                  );
                  setAssetSpecialEffectsText('[]');
                }}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Thêm Asset
              </button>
            </div>
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto">
              {assets.map((a) => (
                <div
                  key={a.id}
                  onClick={() => {
                    setEditAsset({ ...a });
                    setAssetIsExisting(true);
                    setAssetColliderText(JSON.stringify(a.colliderConfig ?? {}, null, 2));
                    setAssetSpecialEffectsText(JSON.stringify(a.specialEffects ?? [], null, 2));
                    setConflictMsg(null);
                  }}
                  className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
                    editAsset?.id === a.id
                      ? 'bg-emerald-950/40 border-emerald-500/60'
                      : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-stone-100 truncate">
                      {a.name.vi} <span className="text-stone-400">({a.id})</span>
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {a.animationMode} • {a.colliderType}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const res = await deleteAdminAssetDefinition(a.id);
                      if (res.ok) {
                        pushToast('ok', `Đã xóa Asset "${a.id}".`);
                        if (editAsset?.id === a.id) setEditAsset(null);
                        void reloadAll();
                      } else {
                        pushToast('err', res.error || 'Xóa thất bại.');
                      }
                    }}
                    className="p-2 text-rose-400 hover:bg-rose-950/50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3">
            {!editAsset ? (
              <div className="text-xs text-stone-400 py-8 text-center">
                Chọn một Asset bên trái hoặc bấm &ldquo;Thêm Asset&rdquo;.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-emerald-300">
                    {assetIsExisting ? `Chỉnh sửa Asset: ${editAsset.id}` : 'Tạo Asset mới'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => void handleSaveAsset()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold"
                  >
                    <Save className="w-4 h-4" /> Lưu Asset
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-stone-400">ID</span>
                    <input
                      value={editAsset.id}
                      disabled={assetIsExisting}
                      onChange={(e) => setEditAsset({ ...editAsset, id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 disabled:opacity-50"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-5">
                    <input
                      type="checkbox"
                      checked={editAsset.isSpecial}
                      onChange={(e) => setEditAsset({ ...editAsset, isSpecial: e.target.checked })}
                    />
                    <span className="text-stone-200 font-semibold">is_special (Asset tương tác)</span>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Tên (VI)</span>
                    <input
                      value={editAsset.name.vi}
                      onChange={(e) =>
                        setEditAsset({ ...editAsset, name: { ...editAsset.name, vi: e.target.value } })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Name (EN)</span>
                    <input
                      value={editAsset.name.en}
                      onChange={(e) =>
                        setEditAsset({ ...editAsset, name: { ...editAsset.name, en: e.target.value } })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">animation_mode</span>
                    <select
                      value={editAsset.animationMode}
                      onChange={(e) =>
                        setEditAsset({
                          ...editAsset,
                          animationMode: e.target.value as AssetDefinition['animationMode'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="NONE">NONE</option>
                      <option value="SHADER_SWAY">SHADER_SWAY</option>
                      <option value="POOLED_TRIGGER">POOLED_TRIGGER</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">collider_type</span>
                    <select
                      value={editAsset.colliderType}
                      onChange={(e) =>
                        setEditAsset({
                          ...editAsset,
                          colliderType: e.target.value as AssetDefinition['colliderType'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="NONE">NONE</option>
                      <option value="SOLID_PRIMITIVE">SOLID_PRIMITIVE</option>
                      <option value="SENSOR_TRIGGER">SENSOR_TRIGGER</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-stone-400">idle_vfx_id</span>
                    <select
                      value={editAsset.idleVfxId ?? ''}
                      onChange={(e) =>
                        setEditAsset({ ...editAsset, idleVfxId: e.target.value || null })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="">— Không —</option>
                      {vfxList.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.nameI18n?.vi || v.id} ({v.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">trigger_vfx_id</span>
                    <select
                      value={editAsset.triggerVfxId ?? ''}
                      onChange={(e) =>
                        setEditAsset({ ...editAsset, triggerVfxId: e.target.value || null })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="">— Không —</option>
                      {vfxList.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.nameI18n?.vi || v.id} ({v.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">harvest_loot_table_id</span>
                    <select
                      value={editAsset.harvestLootTableId ?? ''}
                      onChange={(e) =>
                        setEditAsset({ ...editAsset, harvestLootTableId: e.target.value || null })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="">— Không —</option>
                      {lootTables.map((lt) => (
                        <option key={lt.id} value={lt.id}>
                          {lt.name?.vi || lt.id} ({lt.id})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-stone-400">special_effects JSON (9 loại tương tác)</span>
                    <div className="flex flex-wrap gap-1">
                      {[
                        ['STEALTH', { effectType: 'STEALTH', radius: 1.4, revealOnAttackSec: 2.5 }],
                        ['SLOW', { effectType: 'SLOW', radius: 1.8, slowMultiplier: 0.55, durationMs: 1500 }],
                        ['DAMAGE_HAZARD', { effectType: 'DAMAGE_HAZARD', radius: 1.4, damagePerTick: 8, tickIntervalMs: 800 }],
                        ['SPEED_BOOST', { effectType: 'SPEED_BOOST', radius: 1.5, speedMultiplier: 1.45, durationMs: 4000 }],
                        ['HEAL_REST', { effectType: 'HEAL_REST', radius: 2.0, healPerTick: 10, staminaPerTick: 15, tickIntervalMs: 1000 }],
                        ['BOUNCE_PAD', { effectType: 'BOUNCE_PAD', radius: 1.2, impulseY: 11.5, impulseForward: 6.0, cooldownMs: 900 }],
                        ['RESOURCE_NODE', { effectType: 'RESOURCE_NODE', radius: 1.8, charges: 3, respawnSec: 45 }],
                        ['PUZZLE_TRIGGER', { effectType: 'PUZZLE_TRIGGER', radius: 1.4, puzzleGroup: 'meadow_ruins' }],
                        ['PERIODIC_HAZARD', { effectType: 'PERIODIC_HAZARD', radius: 1.6, damage: 18, cycleMs: 4000, activeMs: 1500, warningMs: 700 }],
                      ].map(([label, preset]) => (
                        <button
                          key={label as string}
                          type="button"
                          onClick={() => {
                            const cur = parseJsonSafe<Array<Record<string, unknown>>>(assetSpecialEffectsText, []);
                            const next = [...(Array.isArray(cur.value) ? cur.value : []), preset as Record<string, unknown>];
                            setAssetSpecialEffectsText(JSON.stringify(next, null, 2));
                            setEditAsset({ ...editAsset, isSpecial: true });
                          }}
                          className="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[10px] font-mono text-amber-200"
                        >
                          +{label as string}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={assetSpecialEffectsText}
                    onChange={(e) => setAssetSpecialEffectsText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-amber-200"
                  />
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-stone-400">collider_config JSON</span>
                  <textarea
                    rows={4}
                    value={assetColliderText}
                    onChange={(e) => setAssetColliderText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-emerald-200"
                  />
                </label>
                {editAsset.updatedAt && (
                  <div className="text-[11px] text-stone-500">
                    Optimistic Lock `updated_at`: <span className="font-mono">{editAsset.updatedAt}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 4: ZONE ASSET SPAWNS ================= */}
      {subTab === 'SPAWNS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl bg-stone-900/90 border border-stone-800 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-200">Zone Asset Spawns</h3>
              <button
                type="button"
                onClick={() => {
                  setSpawnIsExisting(false);
                  setEditSpawn({
                    id: `spawn_${Date.now().toString(36)}`,
                    zoneId: zones[0]?.id || 'zone_whispering_woods',
                    assetId: assets[0]?.id || 'asset_meadow_pine',
                    skinId: null,
                    placementMode: 'WHOLE_ZONE',
                    regionPolygon: [],
                    targetCount: 16,
                    frequencyWeight: 1,
                    minSpacingM: 5,
                    scaleDistribution: [
                      { label: 'small', scale: 0.8, probability: 0.25 },
                      { label: 'medium', scale: 1.0, probability: 0.5 },
                      { label: 'large', scale: 1.25, probability: 0.2 },
                      { label: 'giant', scale: 1.6, probability: 0.05 },
                    ],
                    randomRotationY: true,
                  });
                  setSpawnPolyText('[]');
                  setSpawnScaleText(DEFAULT_SCALE_JSON);
                }}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Thêm Spawn
              </button>
            </div>
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto">
              {spawns.map((sp) => (
                <div
                  key={sp.id}
                  onClick={() => {
                    setEditSpawn({ ...sp });
                    setSpawnIsExisting(true);
                    setSpawnPolyText(JSON.stringify(sp.regionPolygon ?? [], null, 2));
                    setSpawnScaleText(JSON.stringify(sp.scaleDistribution ?? [], null, 2));
                    setConflictMsg(null);
                  }}
                  className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
                    editSpawn?.id === sp.id
                      ? 'bg-emerald-950/40 border-emerald-500/60'
                      : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-stone-100 truncate">{sp.id}</div>
                    <div className="text-[11px] text-stone-400">
                      {sp.zoneId} → {sp.assetId} • {sp.placementMode} (×{sp.targetCount})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const res = await deleteAdminZoneSpawn(sp.id);
                      if (res.ok) {
                        pushToast('ok', `Đã xóa Spawn "${sp.id}".`);
                        if (editSpawn?.id === sp.id) setEditSpawn(null);
                        void reloadAll();
                      } else {
                        pushToast('err', res.error || 'Xóa thất bại.');
                      }
                    }}
                    className="p-2 text-rose-400 hover:bg-rose-950/50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3">
            {!editSpawn ? (
              <div className="text-xs text-stone-400 py-8 text-center">
                Chọn một Spawn bên trái hoặc bấm &ldquo;Thêm Spawn&rdquo;.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-emerald-300">
                    {spawnIsExisting ? `Chỉnh sửa Spawn: ${editSpawn.id}` : 'Tạo Zone Asset Spawn'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => void handleSaveSpawn()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold"
                  >
                    <Save className="w-4 h-4" /> Lưu Spawn
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-stone-400">ID</span>
                    <input
                      value={editSpawn.id}
                      disabled={spawnIsExisting}
                      onChange={(e) => setEditSpawn({ ...editSpawn, id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 disabled:opacity-50"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">placement_mode</span>
                    <select
                      value={editSpawn.placementMode}
                      onChange={(e) =>
                        setEditSpawn({
                          ...editSpawn,
                          placementMode: e.target.value as ZoneAssetSpawnDefinition['placementMode'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      <option value="WHOLE_ZONE">WHOLE_ZONE</option>
                      <option value="POLYGON_REGION">POLYGON_REGION</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">zone_id</span>
                    <select
                      value={editSpawn.zoneId}
                      onChange={(e) => setEditSpawn({ ...editSpawn, zoneId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.id} ({z.name.vi})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">asset_id</span>
                    <select
                      value={editSpawn.assetId}
                      onChange={(e) => setEditSpawn({ ...editSpawn, assetId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    >
                      {assets.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.id} ({a.name.vi})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">target_count / min_spacing_m</span>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={editSpawn.targetCount}
                        onChange={(e) =>
                          setEditSpawn({ ...editSpawn, targetCount: Number(e.target.value) })
                        }
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={editSpawn.minSpacingM}
                        onChange={(e) =>
                          setEditSpawn({ ...editSpawn, minSpacingM: Number(e.target.value) })
                        }
                        className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                      />
                    </div>
                  </label>
                  <label className="flex items-center gap-2 pt-5">
                    <input
                      type="checkbox"
                      checked={editSpawn.randomRotationY}
                      onChange={(e) =>
                        setEditSpawn({ ...editSpawn, randomRotationY: e.target.checked })
                      }
                    />
                    <span className="text-stone-200 font-semibold">random_rotation_y</span>
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="text-stone-400">region_polygon JSON (cho POLYGON_REGION)</span>
                  <textarea
                    rows={3}
                    value={spawnPolyText}
                    onChange={(e) => setSpawnPolyText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-emerald-200"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-stone-400">scale_distribution JSON (tổng probability = 1.0 ± 0.001)</span>
                  <textarea
                    rows={5}
                    value={spawnScaleText}
                    onChange={(e) => setSpawnScaleText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-amber-200"
                  />
                </label>
                {editSpawn.updatedAt && (
                  <div className="text-[11px] text-stone-500">
                    Optimistic Lock `updated_at`: <span className="font-mono">{editSpawn.updatedAt}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
