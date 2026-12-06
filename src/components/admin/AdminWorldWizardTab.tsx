import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Crosshair,
  Crown,
  Eye,
  Hand,
  Layers,
  Map as MapIcon,
  MousePointer2,
  Pentagon,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  ShieldCheck,
  Skull,
  Sparkles,
  Store as StoreIcon,
  Trash2,
  Trees,
  Undo2,
  UserCheck,
} from 'lucide-react';
import type {
  AssetDefinition,
  BossDefinition,
  ChestDefinition,
  LootTableDefinition,
  MobDefinition,
  NpcDefinition,
  PolygonPoint2D,
  PortalDefinition,
  SkillDefinition,
  StoreDefinition,
  WorldMapDefinition,
  WorldZoneDefinition,
  ZoneAssetSpawnDefinition,
  ZoneBossPlacementDefinition,
  ZoneMobSpawnDefinition,
  ZoneNpcPlacementDefinition,
} from '../../data/worldManifest';
import {
  deleteAdminMap,
  deleteAdminPortal,
  deleteAdminStore,
  deleteAdminZone,
  deleteAdminZoneBossPlacement,
  deleteAdminZoneMobSpawn,
  deleteAdminZoneNpcPlacement,
  deleteAdminZoneSpawn,
  fetchAdminAssetDefinitions,
  fetchAdminBosses,
  fetchAdminChests,
  fetchAdminLootTables,
  fetchAdminMaps,
  fetchAdminMobs,
  fetchAdminModelSkins,
  fetchAdminNpcs,
  fetchAdminPortals,
  fetchAdminSkills,
  fetchAdminStores,
  fetchAdminZoneBossPlacements,
  fetchAdminZoneMobSpawns,
  fetchAdminZoneNpcPlacements,
  fetchAdminZones,
  fetchAdminZoneSpawns,
  ModelSkinRecord,
  saveAdminMap,
  saveAdminPortal,
  saveAdminStore,
  saveAdminZone,
  saveAdminZoneBossPlacement,
  saveAdminZoneMobSpawn,
  saveAdminZoneNpcPlacement,
  saveAdminZoneSpawn,
  validateAdminWorldDraft,
  WorldValidationIssue,
} from '../../net/adminClient';
import {
  cloneWizardSnapshot,
  createRegularPolygon,
  getMapBounds,
  getZoneBounds,
  hasPolygonSelfIntersection2D,
  isPolygonInsideZone2D,
  polygonCentroid,
  WorldWizardSnapshot,
} from './worldWizard/wizardGeometry';
import { useUndoRedo, useUndoRedoHotkeys } from './worldWizard/useUndoRedo';
import {
  CanvasLayers,
  CanvasViewport,
  SelectedEntity,
  WizardToolMode,
  WorldCanvas2D,
} from './worldWizard/WorldCanvas2D';
import { MobOverrideModal } from './worldWizard/MobOverrideModal';
import { ensureCanonicalScaleTiers, ScaleDistributionEditor } from './worldWizard/ScaleDistributionEditor';
import {
  isOptimisticLockConflict,
  OptimisticLockAlert,
  OptimisticLockConflictState,
} from './OptimisticLockAlert';

interface Props {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
  onDraftMutated?: () => void;
  externalFocusIssue?: WorldValidationIssue | null;
}

const EMPTY_SNAPSHOT: WorldWizardSnapshot = {
  maps: [],
  zones: [],
  zoneMobSpawns: [],
  zoneBossPlacements: [],
  portals: [],
  zoneAssetSpawns: [],
  zoneNpcPlacements: [],
  stores: [],
};

export function AdminWorldWizardTab({ pushToast, onDraftMutated, externalFocusIssue }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [lockConflict, setLockConflict] = useState<OptimisticLockConflictState | null>(null);

  // Reference registries
  const [mobs, setMobs] = useState<MobDefinition[]>([]);
  const [bosses, setBosses] = useState<BossDefinition[]>([]);
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [skins, setSkins] = useState<ModelSkinRecord[]>([]);
  const [lootTables, setLootTables] = useState<LootTableDefinition[]>([]);
  const [chests, setChests] = useState<ChestDefinition[]>([]);
  const [assetDefinitions, setAssetDefinitions] = useState<AssetDefinition[]>([]);
  const [npcs, setNpcs] = useState<NpcDefinition[]>([]);

  // Baseline IDs from DB for create vs update & delete detection
  const [persistedIds, setPersistedIds] = useState<{
    maps: Set<string>;
    zones: Set<string>;
    zoneMobSpawns: Set<string>;
    zoneBossPlacements: Set<string>;
    portals: Set<string>;
    zoneAssetSpawns: Set<string>;
    zoneNpcPlacements: Set<string>;
    stores: Set<string>;
  }>({
    maps: new Set(),
    zones: new Set(),
    zoneMobSpawns: new Set(),
    zoneBossPlacements: new Set(),
    portals: new Set(),
    zoneAssetSpawns: new Set(),
    zoneNpcPlacements: new Set(),
    stores: new Set(),
  });

  // Undo/Redo spatial workspace state
  const history = useUndoRedo<WorldWizardSnapshot>(EMPTY_SNAPSHOT, cloneWizardSnapshot);
  const {
    maps,
    zones,
    zoneMobSpawns,
    zoneBossPlacements,
    portals,
    zoneAssetSpawns,
    zoneNpcPlacements,
    stores,
  } = history.state;

  // Canvas & Tool UI state
  const [viewport, setViewport] = useState<CanvasViewport>({ cx: 0, cz: 0, zoom: 1.4 });
  const [toolMode, setToolMode] = useState<WizardToolMode>('SELECT');
  const [snapStep, setSnapStep] = useState<number>(4);
  const [layers, setLayers] = useState<CanvasLayers>({
    grid64: true,
    blendHalo: true,
    zones: true,
    bosses: true,
    portals: true,
    mobAreas: true,
    assetRegions: true,
    assetDots: true,
    npcs: true,
    stores: true,
  });
  const [selected, setSelected] = useState<SelectedEntity>(null);
  const [drawingPoints, setDrawingPoints] = useState<PolygonPoint2D[]>([]);
  const [redrawTarget, setRedrawTarget] = useState<
    { kind: 'assetSpawn'; id: string } | { kind: 'npcPlacement'; id: string } | null
  >(null);

  // Mob Override Modal state
  const [mobModalState, setMobModalState] = useState<{
    zone: WorldZoneDefinition;
    spawn: ZoneMobSpawnDefinition;
    isNew: boolean;
  } | null>(null);
  const [pendingMobPolyDraft, setPendingMobPolyDraft] = useState<{
    zone: WorldZoneDefinition;
    spawn: ZoneMobSpawnDefinition;
    isNew: boolean;
  } | null>(null);

  // Spatial Validation state
  const [validationErrors, setValidationErrors] = useState<WorldValidationIssue[]>([]);
  const [validationChecked, setValidationChecked] = useState(false);
  const [focusedErrorKey, setFocusedErrorKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLockConflict(null);
    const [
      mapsRes,
      zonesRes,
      mobSpawnsRes,
      bossPlacementsRes,
      portalsRes,
      mobsRes,
      bossesRes,
      skillsRes,
      skinsRes,
      lootRes,
      chestsRes,
      assetDefsRes,
      assetSpawnsRes,
      npcsRes,
      npcPlacementsRes,
      storesRes,
    ] = await Promise.all([
      fetchAdminMaps(),
      fetchAdminZones(),
      fetchAdminZoneMobSpawns(),
      fetchAdminZoneBossPlacements(),
      fetchAdminPortals(),
      fetchAdminMobs(),
      fetchAdminBosses(),
      fetchAdminSkills(),
      fetchAdminModelSkins(),
      fetchAdminLootTables(),
      fetchAdminChests(),
      fetchAdminAssetDefinitions(),
      fetchAdminZoneSpawns(),
      fetchAdminNpcs(),
      fetchAdminZoneNpcPlacements(),
      fetchAdminStores(),
    ]);

    const snap: WorldWizardSnapshot = {
      maps: mapsRes,
      zones: zonesRes,
      zoneMobSpawns: mobSpawnsRes,
      zoneBossPlacements: bossPlacementsRes,
      portals: portalsRes,
      zoneAssetSpawns: assetSpawnsRes,
      zoneNpcPlacements: npcPlacementsRes,
      stores: storesRes,
    };
    history.reset(snap);
    setPersistedIds({
      maps: new Set(mapsRes.map((m) => m.id)),
      zones: new Set(zonesRes.map((z) => z.id)),
      zoneMobSpawns: new Set(mobSpawnsRes.map((s) => s.id)),
      zoneBossPlacements: new Set(bossPlacementsRes.map((b) => b.id)),
      portals: new Set(portalsRes.map((p) => p.id)),
      zoneAssetSpawns: new Set(assetSpawnsRes.map((a) => a.id)),
      zoneNpcPlacements: new Set(npcPlacementsRes.map((n) => n.id)),
      stores: new Set(storesRes.map((st) => st.id)),
    });
    setMobs(mobsRes);
    setBosses(bossesRes);
    setSkills(skillsRes);
    setSkins(skinsRes?.skins || []);
    setLootTables(lootRes);
    setChests(chestsRes);
    setAssetDefinitions(assetDefsRes);
    setNpcs(npcsRes);
    setValidationErrors([]);
    setValidationChecked(false);
    setFocusedErrorKey(null);
    if (mapsRes.length > 0) {
      setSelected((prev) => prev || { type: 'map', id: mapsRes[0].id });
      const b = getMapBounds(mapsRes[0]);
      setViewport({ cx: b.cx, cz: b.cz, zoom: Math.min(2.2, Math.max(0.6, 520 / Math.max(b.width, b.height, 128))) });
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Undo / Redo handlers
  const handleUndo = useCallback(() => {
    const restored = history.undo();
    if (restored) pushToast('ok', 'Đã hoàn tác (Undo).');
  }, [history, pushToast]);

  const handleRedo = useCallback(() => {
    const restored = history.redo();
    if (restored) pushToast('ok', 'Đã làm lại (Redo).');
  }, [history, pushToast]);

  useUndoRedoHotkeys(handleUndo, handleRedo, !mobModalState);

  // Fit all maps in viewport
  const handleFitAll = useCallback(() => {
    if (maps.length === 0) {
      setViewport({ cx: 0, cz: 0, zoom: 1.4 });
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const m of maps) {
      const b = getMapBounds(m);
      minX = Math.min(minX, b.minX - (m.blendWidth || 0));
      maxX = Math.max(maxX, b.maxX + (m.blendWidth || 0));
      minZ = Math.min(minZ, b.minZ - (m.blendWidth || 0));
      maxZ = Math.max(maxZ, b.maxZ + (m.blendWidth || 0));
    }
    const span = Math.max(128, maxX - minX, maxZ - minZ);
    setViewport({
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      zoom: Math.max(0.35, Math.min(2.5, 560 / span)),
    });
  }, [maps]);

  // Selected entity objects
  const selectedMap = useMemo(() => {
    if (selected?.type === 'map') return maps.find((m) => m.id === selected.id) || null;
    if (selected?.type === 'zone') {
      const z = zones.find((x) => x.id === selected.id);
      return z ? maps.find((m) => m.id === z.mapId) || null : null;
    }
    return maps[0] || null;
  }, [selected, maps, zones]);

  const activeMapEntity = selected?.type === 'map' ? maps.find((m) => m.id === selected.id) || null : null;
  const activeZoneEntity = selected?.type === 'zone' ? zones.find((z) => z.id === selected.id) || null : null;
  const activeBossEntity =
    selected?.type === 'boss' ? zoneBossPlacements.find((b) => b.id === selected.id) || null : null;
  const activePortalEntity =
    selected?.type === 'portal' ? portals.find((p) => p.id === selected.id) || null : null;
  const activeAssetSpawnEntity =
    selected?.type === 'assetSpawn' ? zoneAssetSpawns.find((a) => a.id === selected.id) || null : null;
  const activeNpcPlacementEntity =
    selected?.type === 'npcPlacement' ? zoneNpcPlacements.find((n) => n.id === selected.id) || null : null;
  const activeStoreEntity =
    selected?.type === 'store' ? stores.find((st) => st.id === selected.id) || null : null;

  // Compute set of error entity keys for Canvas red highlight
  const errorEntityIds = useMemo(() => {
    const set = new Set<string>();
    for (const err of validationErrors) {
      if (err.entityType && err.entityId) {
        set.add(`${err.entityType}:${err.entityId}`);
        if (err.entityType === 'zoneAssetSpawn' && err.zoneId) {
          set.add(`zone:${err.zoneId}`);
        }
      }
    }
    return set;
  }, [validationErrors]);

  // Transient updaters (used during continuous canvas drags)
  const updateMapTransient = useCallback(
    (mapId: string, updater: (m: WorldMapDefinition) => WorldMapDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        maps: prev.maps.map((m) => (m.id === mapId ? updater(m) : m)),
      }));
    },
    [history]
  );

  const updateZoneTransient = useCallback(
    (zoneId: string, updater: (z: WorldZoneDefinition) => WorldZoneDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === zoneId ? updater(z) : z)),
      }));
    },
    [history]
  );

  const updateBossTransient = useCallback(
    (bossId: string, updater: (b: ZoneBossPlacementDefinition) => ZoneBossPlacementDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        zoneBossPlacements: prev.zoneBossPlacements.map((b) => (b.id === bossId ? updater(b) : b)),
      }));
    },
    [history]
  );

  const updatePortalTransient = useCallback(
    (portalId: string, updater: (p: PortalDefinition) => PortalDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        portals: prev.portals.map((p) => (p.id === portalId ? updater(p) : p)),
      }));
    },
    [history]
  );

  const updateMobSpawnTransient = useCallback(
    (spawnId: string, updater: (s: ZoneMobSpawnDefinition) => ZoneMobSpawnDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        zoneMobSpawns: prev.zoneMobSpawns.map((s) => (s.id === spawnId ? updater(s) : s)),
      }));
    },
    [history]
  );

  const updateAssetSpawnTransient = useCallback(
    (spawnId: string, updater: (s: ZoneAssetSpawnDefinition) => ZoneAssetSpawnDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        zoneAssetSpawns: prev.zoneAssetSpawns.map((s) => (s.id === spawnId ? updater(s) : s)),
      }));
    },
    [history]
  );

  const updateNpcPlacementTransient = useCallback(
    (placementId: string, updater: (p: ZoneNpcPlacementDefinition) => ZoneNpcPlacementDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        zoneNpcPlacements: prev.zoneNpcPlacements.map((p) => (p.id === placementId ? updater(p) : p)),
      }));
    },
    [history]
  );

  const updateStoreTransient = useCallback(
    (storeId: string, updater: (st: StoreDefinition) => StoreDefinition) => {
      history.setTransient((prev) => ({
        ...prev,
        stores: prev.stores.map((st) => (st.id === storeId ? updater(st) : st)),
      }));
    },
    [history]
  );

  // Committed inspector updaters (each change pushes to Undo stack)
  const commitMapPatch = (mapId: string, patch: Partial<WorldMapDefinition>) => {
    history.commit((prev) => ({
      ...prev,
      maps: prev.maps.map((m) => (m.id === mapId ? { ...m, ...patch } : m)),
    }));
  };

  const commitZonePatch = (zoneId: string, patch: Partial<WorldZoneDefinition>) => {
    history.commit((prev) => ({
      ...prev,
      zones: prev.zones.map((z) => (z.id === zoneId ? { ...z, ...patch } : z)),
    }));
  };

  const commitBossPatch = (bossId: string, patch: Partial<ZoneBossPlacementDefinition>) => {
    history.commit((prev) => ({
      ...prev,
      zoneBossPlacements: prev.zoneBossPlacements.map((b) => (b.id === bossId ? { ...b, ...patch } : b)),
    }));
  };

  const commitPortalPatch = (portalId: string, patch: Partial<PortalDefinition>) => {
    history.commit((prev) => ({
      ...prev,
      portals: prev.portals.map((p) => (p.id === portalId ? { ...p, ...patch } : p)),
    }));
  };

  const commitAssetSpawnPatch = (spawnId: string, patch: Partial<ZoneAssetSpawnDefinition>) => {
    history.commit((prev) => ({
      ...prev,
      zoneAssetSpawns: prev.zoneAssetSpawns.map((a) => (a.id === spawnId ? { ...a, ...patch } : a)),
    }));
  };

  const commitNpcPlacementPatch = (placementId: string, patch: Partial<ZoneNpcPlacementDefinition>) => {
    history.commit((prev) => ({
      ...prev,
      zoneNpcPlacements: prev.zoneNpcPlacements.map((n) => (n.id === placementId ? { ...n, ...patch } : n)),
    }));
  };

  const commitStorePatch = (storeId: string, patch: Partial<StoreDefinition>) => {
    history.commit((prev) => ({
      ...prev,
      stores: prev.stores.map((st) => (st.id === storeId ? { ...st, ...patch } : st)),
    }));
  };

  // Create quick Map / Zone
  const handleCreateQuickMap = (shape: 'ROUNDED_RECT' | 'CIRCLE' | 'POLYGON') => {
    if (shape === 'POLYGON') {
      setDrawingPoints([]);
      setToolMode('DRAW_MAP_POLY');
      return;
    }
    const id = `map_${Date.now().toString(36)}`;
    const newMap: WorldMapDefinition = {
      id,
      slug: id.replace(/_/g, '-'),
      mapType: 'open_world',
      name: { vi: 'Bản đồ Mới', en: 'New Map' },
      description: { vi: 'Mô tả bản đồ', en: 'Map description' },
      lore: { vi: '', en: '' },
      shape,
      originX: Math.round(viewport.cx),
      originZ: Math.round(viewport.cz),
      width: 192,
      height: 192,
      polygon: [],
      blendWidth: 24,
      blendNoiseScale: 0.04,
      themeConfig: { groundColor: '#1e4d36', accentColor: '#34d399', fogColor: '#1c1917', bgmTrack: '' },
      sortOrder: maps.length,
    };
    history.commit((prev) => ({ ...prev, maps: [...prev.maps, newMap] }));
    setSelected({ type: 'map', id });
    setToolMode('SELECT');
    pushToast('ok', `Đã tạo Map "${id}" trên Canvas.`);
  };

  const handleCreateQuickZone = (shape: 'CIRCLE' | 'RECT' | 'POLYGON') => {
    const parentMap = selectedMap || maps[0];
    if (!parentMap) {
      pushToast('err', 'Hãy tạo ít nhất 1 Map trước khi tạo Zone.');
      return;
    }
    if (shape === 'POLYGON') {
      setDrawingPoints([]);
      setToolMode('DRAW_ZONE_POLY');
      return;
    }
    const id = `zone_${Date.now().toString(36)}`;
    const b = getMapBounds(parentMap);
    const newZone: WorldZoneDefinition = {
      id,
      mapId: parentMap.id,
      name: { vi: 'Khu vực Mới', en: 'New Zone' },
      description: { vi: 'Mô tả khu vực', en: 'Zone description' },
      lore: { vi: '', en: '' },
      shape,
      centerX: Math.round(b.cx),
      centerZ: Math.round(b.cz),
      radius: 40,
      polygon: [],
      recommendedLevelMin: 1,
      recommendedLevelMax: 5,
      fogRevealRadius: 32,
      isSafeZone: false,
      sortOrder: zones.length,
    };
    history.commit((prev) => ({ ...prev, zones: [...prev.zones, newZone] }));
    setSelected({ type: 'zone', id });
    setToolMode('SELECT');
    pushToast('ok', `Đã tạo Zone "${id}" trong Map "${parentMap.id}".`);
  };

  // Finish Polygon Drawing
  const handleFinishDrawingPolygon = (pts: PolygonPoint2D[]) => {
    if (pts.length < 3) {
      pushToast('err', 'Đa giác cần tối thiểu 3 đỉnh.');
      return;
    }
    const c = polygonCentroid(pts);
    if (toolMode === 'DRAW_MAP_POLY') {
      const id = `map_${Date.now().toString(36)}`;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of pts) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
      }
      const newMap: WorldMapDefinition = {
        id,
        slug: id.replace(/_/g, '-'),
        mapType: 'open_world',
        name: { vi: 'Bản đồ Đa Giác', en: 'Polygon Map' },
        description: { vi: 'Bản đồ vẽ đa giác 2D', en: '2D Polygon map' },
        lore: { vi: '', en: '' },
        shape: 'POLYGON',
        originX: Math.round(c.x * 10) / 10,
        originZ: Math.round(c.z * 10) / 10,
        width: Math.max(32, Math.round(maxX - minX)),
        height: Math.max(32, Math.round(maxZ - minZ)),
        polygon: pts,
        blendWidth: 24,
        blendNoiseScale: 0.04,
        themeConfig: { groundColor: '#1e4d36', accentColor: '#34d399', fogColor: '#1c1917', bgmTrack: '' },
        sortOrder: maps.length,
      };
      history.commit((prev) => ({ ...prev, maps: [...prev.maps, newMap] }));
      setSelected({ type: 'map', id });
      pushToast('ok', `Đã tạo Polygon Map "${id}" (${pts.length} đỉnh).`);
    } else if (toolMode === 'DRAW_ZONE_POLY') {
      const parentMap = selectedMap || maps[0];
      if (!parentMap) {
        pushToast('err', 'Chưa có Map cha để gắn Zone.');
      } else {
        const id = `zone_${Date.now().toString(36)}`;
        const newZone: WorldZoneDefinition = {
          id,
          mapId: parentMap.id,
          name: { vi: 'Khu vực Đa Giác', en: 'Polygon Zone' },
          description: { vi: 'Khu vực vẽ đa giác', en: 'Polygon zone' },
          lore: { vi: '', en: '' },
          shape: 'POLYGON',
          centerX: Math.round(c.x * 10) / 10,
          centerZ: Math.round(c.z * 10) / 10,
          radius: 40,
          polygon: pts,
          recommendedLevelMin: 1,
          recommendedLevelMax: 5,
          fogRevealRadius: 32,
          isSafeZone: false,
          sortOrder: zones.length,
        };
        history.commit((prev) => ({ ...prev, zones: [...prev.zones, newZone] }));
        setSelected({ type: 'zone', id });
        pushToast('ok', `Đã tạo Polygon Zone "${id}" (${pts.length} đỉnh).`);
      }
    } else if (toolMode === 'DRAW_MOB_SPAWN_POLY' && pendingMobPolyDraft) {
      const updatedSpawn: ZoneMobSpawnDefinition = {
        ...pendingMobPolyDraft.spawn,
        spawnAreaPolygon: pts,
      };
      setMobModalState({
        zone: pendingMobPolyDraft.zone,
        spawn: updatedSpawn,
        isNew: pendingMobPolyDraft.isNew,
      });
      setPendingMobPolyDraft(null);
      pushToast('ok', `Đã vẽ vùng sinh quái (${pts.length} đỉnh). Hãy bấm Áp dụng trong Modal.`);
    } else if (toolMode === 'DRAW_ASSET_POLY') {
      if (hasPolygonSelfIntersection2D(pts)) {
        pushToast('err', 'Đa giác vùng Asset bị tự cắt! Hãy vẽ lại đa giác hợp lệ.');
      } else if (redrawTarget?.kind === 'assetSpawn') {
        commitAssetSpawnPatch(redrawTarget.id, {
          placementMode: 'POLYGON_REGION',
          regionPolygon: pts,
        });
        setSelected({ type: 'assetSpawn', id: redrawTarget.id });
        setRedrawTarget(null);
        pushToast('ok', `Đã cập nhật vùng POLYGON_REGION (${pts.length} đỉnh) cho Asset Spawn.`);
      } else {
        const targetZone =
          activeZoneEntity ||
          zones.find((z) => isPolygonInsideZone2D(pts, z)) ||
          zones[0];
        if (!targetZone) {
          pushToast('err', 'Cần có ít nhất 1 Zone để tạo vùng rải Asset.');
        } else {
          if (!isPolygonInsideZone2D(pts, targetZone)) {
            pushToast('err', `Cảnh báo: Có đỉnh nằm ngoài Zone "${targetZone.name.vi}". Bạn có thể kéo đỉnh vào trong Zone.`);
          }
          const baseAsset = assetDefinitions[0];
          const id = `spawn_asset_${Date.now().toString(36)}`;
          const newSpawn: ZoneAssetSpawnDefinition = {
            id,
            zoneId: targetZone.id,
            assetId: baseAsset?.id || 'asset_oak_tree',
            skinId: null,
            placementMode: 'POLYGON_REGION',
            regionPolygon: pts,
            targetCount: 16,
            frequencyWeight: 1,
            minSpacingM: 4,
            scaleDistribution: ensureCanonicalScaleTiers(null),
            randomRotationY: true,
          };
          history.commit((prev) => ({
            ...prev,
            zoneAssetSpawns: [...prev.zoneAssetSpawns, newSpawn],
          }));
          setSelected({ type: 'assetSpawn', id });
          pushToast('ok', `Đã tạo Asset POLYGON_REGION "${id}" (${pts.length} đỉnh).`);
        }
      }
    } else if (toolMode === 'DRAW_NPC_ROAM_POLY') {
      if (hasPolygonSelfIntersection2D(pts)) {
        pushToast('err', 'Đa giác ROAM_POLYGON của NPC bị tự cắt! Hãy vẽ lại đa giác hợp lệ.');
      } else if (redrawTarget?.kind === 'npcPlacement') {
        commitNpcPlacementPatch(redrawTarget.id, {
          movementMode: 'ROAM_POLYGON',
          posX: Math.round(c.x * 10) / 10,
          posZ: Math.round(c.z * 10) / 10,
          roamPolygon: pts,
        });
        setSelected({ type: 'npcPlacement', id: redrawTarget.id });
        setRedrawTarget(null);
        pushToast('ok', `Đã cập nhật vùng ROAM_POLYGON (${pts.length} đỉnh) cho NPC.`);
      } else {
        const targetZone =
          activeZoneEntity ||
          zones.find((z) => isPolygonInsideZone2D(pts, z)) ||
          zones[0];
        if (!targetZone) {
          pushToast('err', 'Cần có ít nhất 1 Zone để đặt NPC đi dạo.');
        } else {
          if (!isPolygonInsideZone2D(pts, targetZone)) {
            pushToast('err', `Cảnh báo: Có đỉnh ROAM_POLYGON nằm ngoài Zone "${targetZone.name.vi}".`);
          }
          const baseNpc = npcs[0];
          const id = `npc_roam_${Date.now().toString(36)}`;
          const newNpcPlacement: ZoneNpcPlacementDefinition = {
            id,
            zoneId: targetZone.id,
            npcId: baseNpc?.id || 'npc_elder_guide',
            movementMode: 'ROAM_POLYGON',
            posX: Math.round(c.x * 10) / 10,
            posZ: Math.round(c.z * 10) / 10,
            facingY: 0,
            roamPolygon: pts,
            roamSpeed: 1.8,
          };
          history.commit((prev) => ({
            ...prev,
            zoneNpcPlacements: [...prev.zoneNpcPlacements, newNpcPlacement],
          }));
          setSelected({ type: 'npcPlacement', id });
          pushToast('ok', `Đã đặt NPC ROAM_POLYGON "${id}" (${pts.length} đỉnh).`);
        }
      }
    }
    setDrawingPoints([]);
    setToolMode('SELECT');
  };

  // Click-to-Place STATIC NPC
  const handlePlaceNpcAt = (x: number, z: number, hitZoneId: string | null) => {
    const zoneId = hitZoneId || (selected?.type === 'zone' ? selected.id : zones[0]?.id || '');
    if (!zoneId) {
      pushToast('err', 'Cần có ít nhất 1 Zone để đặt NPC.');
      return;
    }
    const baseNpc = npcs[0];
    const id = `npc_static_${Date.now().toString(36)}`;
    const newPlacement: ZoneNpcPlacementDefinition = {
      id,
      zoneId,
      npcId: baseNpc?.id || 'npc_elder_guide',
      movementMode: 'STATIC',
      posX: x,
      posZ: z,
      facingY: 0,
      roamPolygon: [],
      roamSpeed: 0,
    };
    history.commit((prev) => ({
      ...prev,
      zoneNpcPlacements: [...prev.zoneNpcPlacements, newPlacement],
    }));
    setSelected({ type: 'npcPlacement', id });
    setToolMode('SELECT');
    pushToast('ok', `Đã đặt STATIC NPC "${id}" tại (${x}, ${z}). Kéo chấm vàng để xoay hướng facing_y.`);
  };

  // Click-to-Place WORLD_STRUCTURE Store
  const handlePlaceStoreAt = (x: number, z: number, hitZoneId: string | null) => {
    const zoneId = hitZoneId || (selected?.type === 'zone' ? selected.id : zones[0]?.id || null);
    const id = `store_world_${Date.now().toString(36)}`;
    const newStore: StoreDefinition = {
      id,
      name: { vi: 'Gian Hàng Mới', en: 'New World Store' },
      description: { vi: 'Cửa hàng đặt trên bản đồ', en: 'World structure store' },
      lore: { vi: '', en: '' },
      skinId: null,
      idleVfxId: null,
      placementType: 'WORLD_STRUCTURE',
      zoneId,
      posX: x,
      posZ: z,
      offers: [],
    };
    history.commit((prev) => ({
      ...prev,
      stores: [...prev.stores, newStore],
    }));
    setSelected({ type: 'store', id });
    setToolMode('SELECT');
    pushToast('ok', `Đã đặt Cửa Hàng WORLD_STRUCTURE "${id}" tại (${x}, ${z}).`);
  };

  // Click-to-Place Boss Arena
  const handlePlaceBossAt = (x: number, z: number, hitZoneId: string | null) => {
    const zoneId =
      hitZoneId ||
      (selected?.type === 'zone' ? selected.id : zones[0]?.id || '');
    if (!zoneId) {
      pushToast('err', 'Cần có ít nhất 1 Zone để đặt Đấu Trường Boss.');
      return;
    }
    const baseBoss = bosses[0];
    const id = `boss_arena_${Date.now().toString(36)}`;
    const newBoss: ZoneBossPlacementDefinition = {
      id,
      zoneId,
      bossId: baseBoss?.id || 'boss_ancient_guardian',
      skinId: null,
      arenaX: x,
      arenaZ: z,
      arenaRadius: 16,
      overrideName: null,
      overrideDescription: null,
      overrideLore: null,
      hp: baseBoss?.baseHp ?? 650,
      baseDamage: baseBoss?.baseAtk ?? 30,
      skillsConfig: [],
      phasesOverride: [],
      bossRespawnSec: 60,
      rewardMode: 'CHEST_SPAWN',
      lootTableId: lootTables[0]?.id || null,
      chestId: chests[0]?.id || null,
      spawnPortalId: null,
    };
    history.commit((prev) => ({
      ...prev,
      zoneBossPlacements: [...prev.zoneBossPlacements, newBoss],
    }));
    setSelected({ type: 'boss', id });
    setToolMode('SELECT');
    pushToast('ok', `Đã đặt Đấu Trường Boss tại (${x}, ${z}) trong Zone "${zoneId}".`);
  };

  // Click-to-Place Portal
  const handlePlacePortalAt = (x: number, z: number, hitZoneId: string | null) => {
    const zoneId =
      hitZoneId ||
      (selected?.type === 'zone' ? selected.id : zones[0]?.id || null);
    const id = `portal_${Date.now().toString(36)}`;
    const defaultMapId = selectedMap?.id || maps[0]?.id || null;
    const newPortal: PortalDefinition = {
      id,
      name: { vi: 'Cổng Mới', en: 'New Portal' },
      description: { vi: 'Cổng dịch chuyển', en: 'Teleport portal' },
      lore: { vi: '', en: '' },
      skinId: null,
      idleVfxId: null,
      activateVfxId: null,
      teleportMode: 'FIXED_DESTINATION',
      destMapId: defaultMapId,
      destX: x + 24,
      destZ: z,
      unlockedByDefault: true,
      zoneId,
      posX: x,
      posZ: z,
    };
    history.commit((prev) => ({
      ...prev,
      portals: [...prev.portals, newPortal],
    }));
    setSelected({ type: 'portal', id });
    setToolMode('SELECT');
    pushToast('ok', `Đã đặt Cổng "${id}" tại (${x}, ${z}).`);
  };

  // Click-on-Map Portal Destination Picker
  const handlePickPortalDest = (x: number, z: number, hitMapId: string | null) => {
    if (!activePortalEntity) {
      setToolMode('SELECT');
      return;
    }
    const destMapId = hitMapId || activePortalEntity.destMapId || maps[0]?.id || null;
    commitPortalPatch(activePortalEntity.id, {
      teleportMode: 'FIXED_DESTINATION',
      destMapId,
      destX: x,
      destZ: z,
    });
    setToolMode('SELECT');
    pushToast('ok', `Đã chấm điểm đích Cổng tại (${x}, ${z})${destMapId ? ` trên Map "${destMapId}"` : ''}.`);
  };

  // Open Mob Override Modal for a Zone
  const openNewMobModal = (zone: WorldZoneDefinition) => {
    const baseMob = mobs[0];
    const draftSpawn: ZoneMobSpawnDefinition = {
      id: `spawn_${Date.now().toString(36)}`,
      zoneId: zone.id,
      mobId: baseMob?.id || 'mob_meadow_sprite',
      skinId: null,
      overrideName: null,
      overrideDescription: null,
      overrideLore: null,
      levelMin: zone.recommendedLevelMin || 1,
      levelMax: zone.recommendedLevelMax || 5,
      hp: baseMob?.baseHp ?? 80,
      baseDamage: baseMob?.baseAtk ?? 12,
      spawnCount: 4,
      respawnSec: 30,
      spawnAreaPolygon: [],
      skillsConfig: [],
      rewardMode: 'DIRECT_DROP',
      lootTableId: lootTables[0]?.id || null,
      chestId: null,
    };
    setMobModalState({ zone, spawn: draftSpawn, isNew: true });
  };

  const handleSaveMobOverride = (updated: ZoneMobSpawnDefinition) => {
    const exists = zoneMobSpawns.some((s) => s.id === updated.id);
    history.commit((prev) => ({
      ...prev,
      zoneMobSpawns: exists
        ? prev.zoneMobSpawns.map((s) => (s.id === updated.id ? updated : s))
        : [...prev.zoneMobSpawns, updated],
    }));
    setMobModalState(null);
    pushToast('ok', `Đã cập nhật Mob Override "${updated.id}" (nhớ bấm Lưu để ghi vào DB).`);
  };

  const handleDeleteMobOverride = (spawnId: string) => {
    history.commit((prev) => ({
      ...prev,
      zoneMobSpawns: prev.zoneMobSpawns.filter((s) => s.id !== spawnId),
    }));
    setMobModalState(null);
    pushToast('ok', `Đã xóa Mob Spawn "${spawnId}" khỏi bản nháp.`);
  };

  // Spatial Validation against real server/worldValidator.mjs
  const handleValidateDraft = async () => {
    setValidating(true);
    const res = await validateAdminWorldDraft({
      maps,
      zones,
      zoneMobSpawns,
      zoneBossPlacements,
      portals,
      zoneAssetSpawns,
      zoneNpcPlacements,
      stores,
    });
    setValidating(false);
    setValidationChecked(true);
    if (!res.ok || !res.validation) {
      pushToast('err', res.error || 'Lỗi khi chạy Spatial Validator.');
      return;
    }
    setValidationErrors(res.validation.errors);
    if (res.validation.valid) {
      setFocusedErrorKey(null);
      pushToast('ok', 'Spatial Validator: Hợp lệ 100%, không có lỗi không gian!');
    } else {
      pushToast('err', `Phát hiện ${res.validation.errors.length} lỗi không gian / tham chiếu!`);
    }
  };

  // Focus & pan/zoom Canvas to an offending validation error
  const handleFocusError = (err: WorldValidationIssue) => {
    if (!err.entityType || !err.entityId) return;
    const key = `${err.entityType}:${err.entityId}`;
    setFocusedErrorKey(key);

    if (err.entityType === 'map') {
      const m = maps.find((x) => x.id === err.entityId);
      if (m) {
        const b = getMapBounds(m);
        setSelected({ type: 'map', id: m.id });
        setViewport({ cx: b.cx, cz: b.cz, zoom: Math.max(0.8, Math.min(2.5, 420 / Math.max(b.width, b.height, 96))) });
      }
      return;
    }
    if (err.entityType === 'zone') {
      const z = zones.find((x) => x.id === err.entityId);
      if (z) {
        const b = getZoneBounds(z);
        setSelected({ type: 'zone', id: z.id });
        setViewport({ cx: b.cx, cz: b.cz, zoom: Math.max(1.2, Math.min(3.2, 360 / Math.max(b.width, b.height, 64))) });
      }
      return;
    }
    if (err.entityType === 'zoneBossPlacement') {
      const bp = zoneBossPlacements.find((x) => x.id === err.entityId);
      if (bp) {
        setSelected({ type: 'boss', id: bp.id });
        setViewport({ cx: bp.arenaX, cz: bp.arenaZ, zoom: 2.6 });
      }
      return;
    }
    if (err.entityType === 'portal') {
      const pt = portals.find((x) => x.id === err.entityId);
      if (pt) {
        setSelected({ type: 'portal', id: pt.id });
        setViewport({ cx: pt.posX, cz: pt.posZ, zoom: 2.6 });
      }
      return;
    }
    if (err.entityType === 'zoneMobSpawn') {
      const sp = zoneMobSpawns.find((x) => x.id === err.entityId);
      if (sp) {
        setSelected({ type: 'mobSpawn', id: sp.id });
        if (sp.spawnAreaPolygon.length >= 3) {
          const c = polygonCentroid(sp.spawnAreaPolygon);
          setViewport({ cx: c.x, cz: c.z, zoom: 2.4 });
        } else {
          const z = zones.find((x) => x.id === sp.zoneId);
          if (z) setViewport({ cx: z.centerX, cz: z.centerZ, zoom: 2.0 });
        }
      }
      return;
    }
    if (err.entityType === 'zoneAssetSpawn') {
      const asp = zoneAssetSpawns.find((x) => x.id === err.entityId);
      if (asp) {
        setSelected({ type: 'assetSpawn', id: asp.id });
        if (asp.regionPolygon.length >= 3) {
          const c = polygonCentroid(asp.regionPolygon);
          setViewport({ cx: c.x, cz: c.z, zoom: 2.4 });
          return;
        }
      }
      const targetZoneId = err.zoneId || asp?.zoneId;
      if (targetZoneId) {
        const z = zones.find((x) => x.id === targetZoneId);
        if (z) {
          setFocusedErrorKey(`zone:${z.id}`);
          setSelected({ type: 'zone', id: z.id });
          setViewport({ cx: z.centerX, cz: z.centerZ, zoom: 2.2 });
        }
      }
      return;
    }
    if (err.entityType === 'zoneNpcPlacement') {
      const np = zoneNpcPlacements.find((x) => x.id === err.entityId);
      if (np) {
        setSelected({ type: 'npcPlacement', id: np.id });
        setViewport({ cx: np.posX, cz: np.posZ, zoom: 2.6 });
      }
      return;
    }
    if (err.entityType === 'store') {
      const st = stores.find((x) => x.id === err.entityId);
      if (st) {
        setSelected({ type: 'store', id: st.id });
        setViewport({ cx: st.posX, cz: st.posZ, zoom: 2.6 });
      }
    }
  };

  useEffect(() => {
    if (externalFocusIssue && !loading) {
      handleFocusError(externalFocusIssue);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalFocusIssue, loading]);

  // Persist entire draft workspace to existing CRUD endpoints (with 409 Optimistic Locking check)
  const handleSaveAllToDb = async () => {
    setSaving(true);
    setLockConflict(null);
    const checkConflict = (
      label: string,
      r: { ok: boolean; status?: number; code?: string; error?: string; currentUpdatedAt?: string | null }
    ): boolean => {
      if (isOptimisticLockConflict(r)) {
        setLockConflict({
          entityLabel: label,
          message: r.error || `${label} vừa được chỉnh sửa ở tab khác.`,
          currentUpdatedAt: r.currentUpdatedAt || null,
        });
        pushToast('err', `Xung đột 409 Optimistic Locking tại ${label}. Vui lòng tải lại bản mới nhất!`);
        return true;
      }
      return false;
    };

    try {
      // 1. Validate first via worldValidator.mjs
      const val = await validateAdminWorldDraft({
        maps,
        zones,
        zoneMobSpawns,
        zoneBossPlacements,
        portals,
        zoneAssetSpawns,
        zoneNpcPlacements,
        stores,
      });
      setValidationChecked(true);
      if (val.ok && val.validation && !val.validation.valid) {
        setValidationErrors(val.validation.errors);
        setSaving(false);
        pushToast('err', `Không thể lưu: có ${val.validation.errors.length} lỗi Spatial Validator.`);
        return;
      }
      setValidationErrors([]);

      // 2. Save maps, zones, asset spawns, mob spawns, portals, boss placements, stores, npc placements
      for (const m of maps) {
        const isUpd = persistedIds.maps.has(m.id);
        const r = await saveAdminMap({ ...m, expectedUpdatedAt: isUpd ? m.updatedAt || null : null }, isUpd);
        if (checkConflict(`Map "${m.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu Map ${m.id}`);
      }
      for (const z of zones) {
        const isUpd = persistedIds.zones.has(z.id);
        const r = await saveAdminZone({ ...z, expectedUpdatedAt: isUpd ? z.updatedAt || null : null }, isUpd);
        if (checkConflict(`Zone "${z.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu Zone ${z.id}`);
      }
      for (const asp of zoneAssetSpawns) {
        const isUpd = persistedIds.zoneAssetSpawns.has(asp.id);
        const r = await saveAdminZoneSpawn(
          { ...asp, expectedUpdatedAt: isUpd ? asp.updatedAt || null : null },
          isUpd
        );
        if (checkConflict(`Asset Spawn "${asp.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu Asset Spawn ${asp.id}`);
      }
      for (const sp of zoneMobSpawns) {
        const isUpd = persistedIds.zoneMobSpawns.has(sp.id);
        const r = await saveAdminZoneMobSpawn(
          { ...sp, expectedUpdatedAt: isUpd ? sp.updatedAt || null : null },
          isUpd
        );
        if (checkConflict(`Mob Spawn "${sp.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu Mob Spawn ${sp.id}`);
      }
      for (const pt of portals) {
        const isUpd = persistedIds.portals.has(pt.id);
        const r = await saveAdminPortal({ ...pt, expectedUpdatedAt: isUpd ? pt.updatedAt || null : null }, isUpd);
        if (checkConflict(`Portal "${pt.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu Portal ${pt.id}`);
      }
      for (const bp of zoneBossPlacements) {
        const isUpd = persistedIds.zoneBossPlacements.has(bp.id);
        const r = await saveAdminZoneBossPlacement(
          { ...bp, expectedUpdatedAt: isUpd ? bp.updatedAt || null : null },
          isUpd
        );
        if (checkConflict(`Boss Arena "${bp.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu Boss Arena ${bp.id}`);
      }
      for (const st of stores) {
        const isUpd = persistedIds.stores.has(st.id);
        const r = await saveAdminStore({ ...st, expectedUpdatedAt: isUpd ? st.updatedAt || null : null });
        if (checkConflict(`Store "${st.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu Store ${st.id}`);
      }
      for (const np of zoneNpcPlacements) {
        const isUpd = persistedIds.zoneNpcPlacements.has(np.id);
        const r = await saveAdminZoneNpcPlacement({
          ...np,
          expectedUpdatedAt: isUpd ? np.updatedAt || null : null,
        });
        if (checkConflict(`NPC Placement "${np.id}"`, r)) return;
        if (!r.ok) throw new Error(r.error || `Lỗi lưu NPC Placement ${np.id}`);
      }

      // 3. Delete removed entities (reverse dependency order)
      const curNpcIds = new Set(zoneNpcPlacements.map((n) => n.id));
      for (const id of persistedIds.zoneNpcPlacements) {
        if (!curNpcIds.has(id)) await deleteAdminZoneNpcPlacement(id);
      }
      const curStoreIds = new Set(stores.map((st) => st.id));
      for (const id of persistedIds.stores) {
        if (!curStoreIds.has(id)) await deleteAdminStore(id);
      }
      const curAssetSpawnIds = new Set(zoneAssetSpawns.map((a) => a.id));
      for (const id of persistedIds.zoneAssetSpawns) {
        if (!curAssetSpawnIds.has(id)) await deleteAdminZoneSpawn(id);
      }
      const curBossIds = new Set(zoneBossPlacements.map((b) => b.id));
      for (const id of persistedIds.zoneBossPlacements) {
        if (!curBossIds.has(id)) await deleteAdminZoneBossPlacement(id);
      }
      const curPortalIds = new Set(portals.map((p) => p.id));
      for (const id of persistedIds.portals) {
        if (!curPortalIds.has(id)) await deleteAdminPortal(id);
      }
      const curMobSpawnIds = new Set(zoneMobSpawns.map((s) => s.id));
      for (const id of persistedIds.zoneMobSpawns) {
        if (!curMobSpawnIds.has(id)) await deleteAdminZoneMobSpawn(id);
      }
      const curZoneIds = new Set(zones.map((z) => z.id));
      for (const id of persistedIds.zones) {
        if (!curZoneIds.has(id)) await deleteAdminZone(id);
      }
      const curMapIds = new Set(maps.map((m) => m.id));
      for (const id of persistedIds.maps) {
        if (!curMapIds.has(id)) await deleteAdminMap(id);
      }

      pushToast('ok', 'Đã lưu toàn bộ Bản đồ, Zone, Asset, Quái, Boss, NPC, Cửa hàng & Cổng vào PostgreSQL!');
      onDraftMutated?.();
      await loadAll();
    } catch (err) {
      pushToast('err', err instanceof Error ? err.message : 'Lỗi khi lưu bản nháp.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-12 text-center text-sm text-amber-200">
        Đang tải World & Map 2D Canvas Wizard...
      </div>
    );
  }

  return (
    <section className="space-y-3" data-testid="world-wizard-tab">
      {/* Top Action Toolbar */}
      <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-3 flex flex-wrap items-center justify-between gap-2">
        {/* Tool Modes */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="tool-select"
            onClick={() => {
              setDrawingPoints([]);
              setToolMode('SELECT');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'SELECT'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-stone-950 border-stone-800 text-stone-300 hover:text-white'
            }`}
          >
            <MousePointer2 className="w-3.5 h-3.5" /> Chọn / Kéo
          </button>

          <button
            type="button"
            data-testid="tool-pan"
            onClick={() => {
              setDrawingPoints([]);
              setToolMode('PAN');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'PAN'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-stone-950 border-stone-800 text-stone-300 hover:text-white'
            }`}
          >
            <Hand className="w-3.5 h-3.5" /> Pan
          </button>

          <div className="h-6 w-px bg-stone-800 mx-0.5 hidden sm:block" />

          <button
            type="button"
            data-testid="tool-draw-map-poly"
            onClick={() => handleCreateQuickMap('POLYGON')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'DRAW_MAP_POLY'
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                : 'bg-stone-950 border-stone-800 text-emerald-300 hover:border-emerald-500/50'
            }`}
          >
            <Pentagon className="w-3.5 h-3.5" /> Vẽ Map Đa Giác
          </button>

          <button
            type="button"
            data-testid="tool-draw-zone-poly"
            onClick={() => handleCreateQuickZone('POLYGON')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'DRAW_ZONE_POLY'
                ? 'bg-teal-500/25 border-teal-400 text-teal-200'
                : 'bg-stone-950 border-stone-800 text-teal-300 hover:border-teal-500/50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Vẽ Zone Đa Giác
          </button>

          <button
            type="button"
            data-testid="tool-place-boss"
            onClick={() => {
              setDrawingPoints([]);
              setToolMode('PLACE_BOSS');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'PLACE_BOSS'
                ? 'bg-orange-500/25 border-orange-400 text-orange-200'
                : 'bg-stone-950 border-stone-800 text-orange-300 hover:border-orange-500/50'
            }`}
          >
            <Crown className="w-3.5 h-3.5" /> Đặt Boss Arena
          </button>

          <button
            type="button"
            data-testid="tool-place-portal"
            onClick={() => {
              setDrawingPoints([]);
              setToolMode('PLACE_PORTAL');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'PLACE_PORTAL'
                ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                : 'bg-stone-950 border-stone-800 text-purple-300 hover:border-purple-500/50'
            }`}
          >
            <Compass className="w-3.5 h-3.5" /> Đặt Portal
          </button>

          <button
            type="button"
            data-testid="tool-draw-asset-poly"
            onClick={() => {
              setRedrawTarget(null);
              setDrawingPoints([]);
              setToolMode('DRAW_ASSET_POLY');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'DRAW_ASSET_POLY'
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                : 'bg-stone-950 border-stone-800 text-emerald-300 hover:border-emerald-500/50'
            }`}
          >
            <Trees className="w-3.5 h-3.5" /> Vẽ Asset Poly
          </button>

          <button
            type="button"
            data-testid="tool-place-static-npc"
            onClick={() => {
              setDrawingPoints([]);
              setToolMode('PLACE_STATIC_NPC');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'PLACE_STATIC_NPC'
                ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                : 'bg-stone-950 border-stone-800 text-sky-300 hover:border-sky-500/50'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" /> Đặt NPC Tĩnh
          </button>

          <button
            type="button"
            data-testid="tool-draw-npc-roam"
            onClick={() => {
              setRedrawTarget(null);
              setDrawingPoints([]);
              setToolMode('DRAW_NPC_ROAM_POLY');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'DRAW_NPC_ROAM_POLY'
                ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                : 'bg-stone-950 border-stone-800 text-cyan-300 hover:border-cyan-500/50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Vẽ NPC Roam
          </button>

          <button
            type="button"
            data-testid="tool-place-world-store"
            onClick={() => {
              setDrawingPoints([]);
              setToolMode('PLACE_WORLD_STORE');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
              toolMode === 'PLACE_WORLD_STORE'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-stone-950 border-stone-800 text-amber-300 hover:border-amber-500/50'
            }`}
          >
            <StoreIcon className="w-3.5 h-3.5" /> Đặt Store
          </button>
        </div>

        {/* Undo/Redo + Snap + Validate + Save */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="wizard-undo-btn"
            disabled={!history.canUndo}
            onClick={handleUndo}
            title="Hoàn tác (Ctrl+Z)"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs font-bold text-stone-200 hover:border-amber-400 disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
            {history.undoCount > 0 && (
              <span className="text-[10px] text-amber-300">({history.undoCount})</span>
            )}
          </button>

          <button
            type="button"
            data-testid="wizard-redo-btn"
            disabled={!history.canRedo}
            onClick={handleRedo}
            title="Làm lại (Ctrl+Y)"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs font-bold text-stone-200 hover:border-amber-400 disabled:opacity-40"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Redo</span>
            {history.redoCount > 0 && (
              <span className="text-[10px] text-amber-300">({history.redoCount})</span>
            )}
          </button>

          <select
            aria-label="Snap-to-Grid"
            value={snapStep}
            onChange={(e) => setSnapStep(Number(e.target.value))}
            className="rounded-xl bg-stone-950 border border-stone-800 px-2.5 py-2 text-xs text-stone-200 font-semibold"
          >
            <option value={0}>Snap: Tắt</option>
            <option value={4}>Snap: 4m</option>
            <option value={8}>Snap: 8m</option>
            <option value={16}>Snap: 16m</option>
            <option value={64}>Snap: 64m (Chunk)</option>
          </select>

          <button
            type="button"
            data-testid="wizard-validate-btn"
            disabled={validating}
            onClick={() => void handleValidateDraft()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/20 border border-sky-400/60 text-sky-200 hover:bg-sky-500/30 text-xs font-bold"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {validating ? 'Đang kiểm tra...' : 'Kiểm tra Không gian'}
          </button>

          <button
            type="button"
            data-testid="wizard-save-all-btn"
            disabled={saving}
            onClick={() => void handleSaveAllToDb()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold shadow"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu vào DB'}
          </button>

          <button
            type="button"
            title="Tải lại từ DB"
            onClick={() => void loadAll()}
            className="p-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-300 hover:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optimistic Locking Conflict Alert (409) */}
      <OptimisticLockAlert
        conflict={lockConflict}
        onReload={() => void loadAll()}
        onDismiss={() => setLockConflict(null)}
        reloading={loading}
      />

      {/* Validation Banner (when errors exist or passed) */}
      {validationChecked && (
        <div
          data-testid="wizard-validation-panel"
          className={`rounded-2xl border p-3 text-xs ${
            validationErrors.length === 0
              ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/60 text-rose-100'
          }`}
        >
          {validationErrors.length === 0 ? (
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Tất cả Maps, Zones, Boss Arenas, Portals & Scale Distribution đều hợp lệ theo `worldValidator.mjs`.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-bold text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                Phát hiện {validationErrors.length} lỗi Spatial Validation (bấm vào từng lỗi để zoom & highlight đỏ trên 2D Canvas):
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                {validationErrors.map((err, i) => (
                  <button
                    key={`${err.code}-${err.path}-${i}`}
                    type="button"
                    data-testid={`validation-error-item-${err.code}`}
                    onClick={() => handleFocusError(err)}
                    className="text-left px-2.5 py-2 rounded-xl bg-rose-950/80 hover:bg-rose-900/90 border border-rose-500/40 transition flex items-start gap-2"
                  >
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-rose-500/30 text-[10px] font-mono font-bold text-rose-200">
                      {err.code}
                    </span>
                    <span className="text-[11px] leading-snug text-rose-100">{err.message}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main 3-Column Responsive Workspace (Tree | 2D Canvas | Inspector) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* Left Sidebar: Layers & Entity Explorer */}
        <aside className="xl:col-span-3 rounded-2xl bg-stone-900/85 border border-stone-800 p-3 space-y-3 text-xs max-h-[680px] overflow-y-auto">
          {/* Layer toggles */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" /> Lớp hiển thị (Layers)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['grid64', 'Lưới 64m'],
                  ['blendHalo', 'Viền Blend'],
                  ['zones', 'Zones'],
                  ['bosses', 'Bosses'],
                  ['portals', 'Portals'],
                  ['mobAreas', 'Vùng Quái'],
                  ['assetRegions', 'Asset Poly'],
                  ['assetDots', 'Dots PRNG'],
                  ['npcs', 'NPCs'],
                  ['stores', 'Stores'],
                ] as Array<[keyof CanvasLayers, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLayers((prev) => ({ ...prev, [k]: !prev[k] }))}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    layers[k]
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-stone-950 border-stone-800 text-stone-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Maps list */}
          <div className="space-y-1.5 border-t border-stone-800 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                <MapIcon className="w-3.5 h-3.5" /> Maps ({maps.length})
              </span>
              <button
                type="button"
                onClick={() => handleCreateQuickMap('ROUNDED_RECT')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 text-[11px] font-bold"
              >
                <Plus className="w-3 h-3" /> Map
              </button>
            </div>
            <div className="space-y-1">
              {maps.map((m) => {
                const isSel = selected?.type === 'map' && selected.id === m.id;
                const hasErr = errorEntityIds.has(`map:${m.id}`);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelected({ type: 'map', id: m.id });
                      const b = getMapBounds(m);
                      setViewport((v) => ({ ...v, cx: b.cx, cz: b.cz }));
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border transition flex items-center justify-between ${
                      hasErr
                        ? 'bg-rose-950/70 border-rose-500 text-rose-100'
                        : isSel
                          ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                          : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    <span className="truncate font-semibold">
                      [{m.sortOrder}] {m.name.vi || m.id}
                    </span>
                    <span className="text-[10px] text-stone-400 shrink-0 ml-1">{m.shape}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Zones list */}
          <div className="space-y-1.5 border-t border-stone-800 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" /> Zones ({zones.length})
              </span>
              <button
                type="button"
                onClick={() => handleCreateQuickZone('CIRCLE')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-500/20 text-teal-200 hover:bg-teal-500/30 text-[11px] font-bold"
              >
                <Plus className="w-3 h-3" /> Zone
              </button>
            </div>
            <div className="space-y-1">
              {zones.map((z) => {
                const isSel = selected?.type === 'zone' && selected.id === z.id;
                const hasErr = errorEntityIds.has(`zone:${z.id}`);
                const mobCount = zoneMobSpawns.filter((s) => s.zoneId === z.id).length;
                return (
                  <div key={z.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected({ type: 'zone', id: z.id });
                        const b = getZoneBounds(z);
                        setViewport((v) => ({ ...v, cx: b.cx, cz: b.cz }));
                      }}
                      className={`flex-1 min-w-0 text-left px-2.5 py-1.5 rounded-xl border transition flex items-center justify-between ${
                        hasErr
                          ? 'bg-rose-950/70 border-rose-500 text-rose-100'
                          : isSel
                            ? 'bg-teal-500/20 border-teal-400 text-teal-100'
                            : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                      }`}
                    >
                      <span className="truncate font-semibold">{z.name.vi || z.id}</span>
                      <span className="text-[10px] text-stone-400 shrink-0 ml-1">
                        {mobCount} mob
                      </span>
                    </button>
                    <button
                      type="button"
                      title="Thêm Mob Override cho Zone này"
                      onClick={() => openNewMobModal(z)}
                      className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/30"
                    >
                      <Skull className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bosses & Portals summary */}
          <div className="space-y-1.5 border-t border-stone-800 pt-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-orange-300 flex items-center gap-1">
              <Crown className="w-3.5 h-3.5" /> Boss Arenas ({zoneBossPlacements.length})
            </div>
            <div className="space-y-1">
              {zoneBossPlacements.map((bp) => {
                const isSel = selected?.type === 'boss' && selected.id === bp.id;
                const hasErr = errorEntityIds.has(`zoneBossPlacement:${bp.id}`);
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      setSelected({ type: 'boss', id: bp.id });
                      setViewport((v) => ({ ...v, cx: bp.arenaX, cz: bp.arenaZ }));
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border transition flex items-center justify-between ${
                      hasErr
                        ? 'bg-rose-950/70 border-rose-500 text-rose-100'
                        : isSel
                          ? 'bg-orange-500/20 border-orange-400 text-orange-100'
                          : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    <span className="truncate font-semibold">{bp.overrideName?.vi || bp.bossId}</span>
                    <span className="text-[10px] text-stone-400">r={bp.arenaRadius}m</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-stone-800 pt-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5" /> Portals ({portals.length})
            </div>
            <div className="space-y-1">
              {portals.map((pt) => {
                const isSel = selected?.type === 'portal' && selected.id === pt.id;
                const hasErr = errorEntityIds.has(`portal:${pt.id}`);
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => {
                      setSelected({ type: 'portal', id: pt.id });
                      setViewport((v) => ({ ...v, cx: pt.posX, cz: pt.posZ }));
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border transition flex items-center justify-between ${
                      hasErr
                        ? 'bg-rose-950/70 border-rose-500 text-rose-100'
                        : isSel
                          ? 'bg-purple-500/20 border-purple-400 text-purple-100'
                          : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    <span className="truncate font-semibold">{pt.name.vi || pt.id}</span>
                    <span className="text-[10px] text-stone-400">
                      {pt.teleportMode === 'FIXED_DESTINATION' ? 'Fixed' : 'Waypoint'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Asset Spawns list */}
          <div className="space-y-1.5 border-t border-stone-800 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                <Trees className="w-3.5 h-3.5" /> Assets ({zoneAssetSpawns.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  const targetZone = activeZoneEntity || zones[0];
                  if (!targetZone) {
                    pushToast('err', 'Cần tạo Zone trước khi thêm Asset Spawn.');
                    return;
                  }
                  const baseAsset = assetDefinitions[0];
                  const id = `spawn_asset_${Date.now().toString(36)}`;
                  const next: ZoneAssetSpawnDefinition = {
                    id,
                    zoneId: targetZone.id,
                    assetId: baseAsset?.id || 'asset_oak_tree',
                    skinId: null,
                    placementMode: 'WHOLE_ZONE',
                    regionPolygon: [],
                    targetCount: 16,
                    frequencyWeight: 1,
                    minSpacingM: 4,
                    scaleDistribution: ensureCanonicalScaleTiers(null),
                    randomRotationY: true,
                  };
                  history.commit((prev) => ({ ...prev, zoneAssetSpawns: [...prev.zoneAssetSpawns, next] }));
                  setSelected({ type: 'assetSpawn', id });
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 text-[11px] font-bold"
              >
                <Plus className="w-3 h-3" /> Asset
              </button>
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
              {zoneAssetSpawns.map((sp) => {
                const isSel = selected?.type === 'assetSpawn' && selected.id === sp.id;
                const aDef = assetDefinitions.find((a) => a.id === sp.assetId);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      setSelected({ type: 'assetSpawn', id: sp.id });
                      if (sp.regionPolygon.length >= 3) {
                        const c = polygonCentroid(sp.regionPolygon);
                        setViewport((v) => ({ ...v, cx: c.x, cz: c.z }));
                      }
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border transition flex items-center justify-between ${
                      isSel
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                        : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    <span className="truncate font-semibold">
                      {aDef?.isSpecial ? '✨ ' : ''}{aDef?.name?.vi || sp.assetId}
                    </span>
                    <span className="text-[10px] text-stone-400 shrink-0 ml-1">
                      {sp.placementMode === 'POLYGON_REGION' ? 'Poly' : 'Zone'} ({sp.targetCount})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* NPC Placements list */}
          <div className="space-y-1.5 border-t border-stone-800 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5" /> NPCs ({zoneNpcPlacements.length})
              </span>
            </div>
            <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
              {zoneNpcPlacements.map((np) => {
                const isSel = selected?.type === 'npcPlacement' && selected.id === np.id;
                const nDef = npcs.find((n) => n.id === np.npcId);
                return (
                  <button
                    key={np.id}
                    type="button"
                    onClick={() => {
                      setSelected({ type: 'npcPlacement', id: np.id });
                      setViewport((v) => ({ ...v, cx: np.posX, cz: np.posZ }));
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border transition flex items-center justify-between ${
                      isSel
                        ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                        : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    <span className="truncate font-semibold">{nDef?.name?.vi || np.npcId}</span>
                    <span className="text-[10px] text-stone-400 shrink-0 ml-1">
                      {np.movementMode === 'ROAM_POLYGON' ? 'Roam' : 'Static'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* World Stores list */}
          <div className="space-y-1.5 border-t border-stone-800 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <StoreIcon className="w-3.5 h-3.5" /> World Stores (
                {stores.filter((s) => s.placementType === 'WORLD_STRUCTURE').length})
              </span>
            </div>
            <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
              {stores
                .filter((st) => st.placementType === 'WORLD_STRUCTURE')
                .map((st) => {
                  const isSel = selected?.type === 'store' && selected.id === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        setSelected({ type: 'store', id: st.id });
                        setViewport((v) => ({ ...v, cx: st.posX, cz: st.posZ }));
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl border transition flex items-center justify-between ${
                        isSel
                          ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                          : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                      }`}
                    >
                      <span className="truncate font-semibold">{st.name?.vi || st.id}</span>
                      <span className="text-[10px] text-stone-400 shrink-0 ml-1">
                        ({Math.round(st.posX)},{Math.round(st.posZ)})
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </aside>

        {/* Center: Interactive 2D Global Map Canvas */}
        <div className="xl:col-span-6">
          <WorldCanvas2D
            maps={maps}
            zones={zones}
            zoneMobSpawns={zoneMobSpawns}
            zoneBossPlacements={zoneBossPlacements}
            portals={portals}
            zoneAssetSpawns={zoneAssetSpawns}
            assetDefinitions={assetDefinitions}
            zoneNpcPlacements={zoneNpcPlacements}
            npcs={npcs}
            stores={stores}
            viewport={viewport}
            onViewportChange={setViewport}
            toolMode={toolMode}
            snapStep={snapStep}
            layers={layers}
            selected={selected}
            onSelect={setSelected}
            errorEntityIds={errorEntityIds}
            focusedErrorKey={focusedErrorKey}
            drawingPoints={drawingPoints}
            onDrawingPointsChange={setDrawingPoints}
            onFinishDrawingPolygon={handleFinishDrawingPolygon}
            onCancelDrawing={() => {
              setDrawingPoints([]);
              setPendingMobPolyDraft(null);
              setRedrawTarget(null);
              setToolMode('SELECT');
            }}
            onBeginDragTx={history.beginTransaction}
            onEndDragTx={history.endTransaction}
            onUpdateMapTransient={updateMapTransient}
            onUpdateZoneTransient={updateZoneTransient}
            onUpdateBossTransient={updateBossTransient}
            onUpdatePortalTransient={updatePortalTransient}
            onUpdateMobSpawnTransient={updateMobSpawnTransient}
            onUpdateAssetSpawnTransient={updateAssetSpawnTransient}
            onUpdateNpcPlacementTransient={updateNpcPlacementTransient}
            onUpdateStoreTransient={updateStoreTransient}
            onCommitVertexChange={history.endTransaction}
            onPlaceBossAt={handlePlaceBossAt}
            onPlacePortalAt={handlePlacePortalAt}
            onPickPortalDest={handlePickPortalDest}
            onPlaceNpcAt={handlePlaceNpcAt}
            onPlaceStoreAt={handlePlaceStoreAt}
            onFitAll={handleFitAll}
          />
        </div>

        {/* Right Sidebar: Contextual Inspector */}
        <aside className="xl:col-span-3 rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5 space-y-3 text-xs max-h-[680px] overflow-y-auto">
          {!activeMapEntity &&
            !activeZoneEntity &&
            !activeBossEntity &&
            !activePortalEntity &&
            !activeAssetSpawnEntity &&
            !activeNpcPlacementEntity &&
            !activeStoreEntity && (
              <div className="py-12 text-center text-stone-400">
                Chọn một Map, Zone, Asset Spawn, Boss Arena, NPC, Store hoặc Portal trên Canvas để chỉnh sửa chi tiết.
              </div>
            )}

          {/* MAP INSPECTOR */}
          {activeMapEntity && (
            <div className="space-y-3" data-testid="inspector-map">
              <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                <div className="font-bold text-amber-200 flex items-center gap-1.5">
                  <MapIcon className="w-4 h-4" /> Map: {activeMapEntity.id}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    history.commit((prev) => ({
                      ...prev,
                      maps: prev.maps.filter((m) => m.id !== activeMapEntity.id),
                    }));
                    setSelected(null);
                  }}
                  className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30"
                  title="Xóa Map"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Tên (VI)</span>
                  <input
                    type="text"
                    value={activeMapEntity.name.vi}
                    onChange={(e) =>
                      commitMapPatch(activeMapEntity.id, {
                        name: { ...activeMapEntity.name, vi: e.target.value },
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Name (EN)</span>
                  <input
                    type="text"
                    value={activeMapEntity.name.en}
                    onChange={(e) =>
                      commitMapPatch(activeMapEntity.id, {
                        name: { ...activeMapEntity.name, en: e.target.value },
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Loại (`map_type`)</span>
                  <select
                    value={activeMapEntity.mapType}
                    onChange={(e) =>
                      commitMapPatch(activeMapEntity.id, {
                        mapType: e.target.value as 'open_world' | 'pvp_arena',
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="open_world">open_world</option>
                    <option value="pvp_arena">pvp_arena</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400">Hình dạng (`shape`)</span>
                  <select
                    value={activeMapEntity.shape}
                    onChange={(e) => {
                      const nextShape = e.target.value as WorldMapDefinition['shape'];
                      const nextPoly =
                        nextShape === 'POLYGON' && activeMapEntity.polygon.length < 3
                          ? createRegularPolygon(
                              activeMapEntity.originX,
                              activeMapEntity.originZ,
                              Math.max(48, Math.min(activeMapEntity.width, activeMapEntity.height) / 2),
                              6
                            )
                          : activeMapEntity.polygon;
                      commitMapPatch(activeMapEntity.id, { shape: nextShape, polygon: nextPoly });
                    }}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="ROUNDED_RECT">ROUNDED_RECT</option>
                    <option value="CIRCLE">CIRCLE</option>
                    <option value="POLYGON">POLYGON</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Origin X</span>
                  <input
                    type="number"
                    value={activeMapEntity.originX}
                    onChange={(e) => commitMapPatch(activeMapEntity.id, { originX: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Origin Z</span>
                  <input
                    type="number"
                    value={activeMapEntity.originZ}
                    onChange={(e) => commitMapPatch(activeMapEntity.id, { originZ: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Width (m)</span>
                  <input
                    type="number"
                    min={16}
                    value={activeMapEntity.width}
                    onChange={(e) => commitMapPatch(activeMapEntity.id, { width: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Height (m)</span>
                  <input
                    type="number"
                    min={16}
                    value={activeMapEntity.height}
                    onChange={(e) => commitMapPatch(activeMapEntity.id, { height: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Blend Width (m)</span>
                  <input
                    type="number"
                    min={0}
                    value={activeMapEntity.blendWidth}
                    onChange={(e) => commitMapPatch(activeMapEntity.id, { blendWidth: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Sort Order</span>
                  <input
                    type="number"
                    value={activeMapEntity.sortOrder}
                    onChange={(e) => commitMapPatch(activeMapEntity.id, { sortOrder: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              {/* Theme Colors & BGM */}
              <div className="rounded-xl bg-stone-950/70 border border-stone-800 p-2.5 space-y-2">
                <div className="text-[11px] font-bold text-stone-300">Theme Màu / Fog / BGM</div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-stone-400">Ground</span>
                    <input
                      type="color"
                      value={String((activeMapEntity.themeConfig?.groundColor as string) || '#1e4d36')}
                      onChange={(e) =>
                        commitMapPatch(activeMapEntity.id, {
                          themeConfig: { ...activeMapEntity.themeConfig, groundColor: e.target.value },
                        })
                      }
                      className="w-full h-7 rounded bg-stone-900 border border-stone-700 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-stone-400">Accent</span>
                    <input
                      type="color"
                      value={String((activeMapEntity.themeConfig?.accentColor as string) || '#34d399')}
                      onChange={(e) =>
                        commitMapPatch(activeMapEntity.id, {
                          themeConfig: { ...activeMapEntity.themeConfig, accentColor: e.target.value },
                        })
                      }
                      className="w-full h-7 rounded bg-stone-900 border border-stone-700 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-stone-400">Fog</span>
                    <input
                      type="color"
                      value={String((activeMapEntity.themeConfig?.fogColor as string) || '#1c1917')}
                      onChange={(e) =>
                        commitMapPatch(activeMapEntity.id, {
                          themeConfig: { ...activeMapEntity.themeConfig, fogColor: e.target.value },
                        })
                      }
                      className="w-full h-7 rounded bg-stone-900 border border-stone-700 cursor-pointer"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] text-stone-400">BGM Track</span>
                  <input
                    type="text"
                    placeholder="meadow_calm"
                    value={String((activeMapEntity.themeConfig?.bgmTrack as string) || '')}
                    onChange={(e) =>
                      commitMapPatch(activeMapEntity.id, {
                        themeConfig: { ...activeMapEntity.themeConfig, bgmTrack: e.target.value },
                      })
                    }
                    className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2 py-1 text-stone-100"
                  />
                </label>
              </div>

              {activeMapEntity.shape === 'POLYGON' && (
                <div className="rounded-xl bg-stone-950/70 border border-stone-800 p-2.5 text-[11px] text-stone-400">
                  Đa giác có <strong className="text-amber-300">{activeMapEntity.polygon.length}</strong> đỉnh. Kéo trực tiếp chấm vàng trên Canvas để di chuyển đỉnh, bấm chấm giữa cạnh để chèn đỉnh, double-click đỉnh để xóa.
                </div>
              )}
            </div>
          )}

          {/* ZONE INSPECTOR */}
          {activeZoneEntity && (
            <div className="space-y-3" data-testid="inspector-zone">
              <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                <div className="font-bold text-teal-200 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> Zone: {activeZoneEntity.id}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    history.commit((prev) => ({
                      ...prev,
                      zones: prev.zones.filter((z) => z.id !== activeZoneEntity.id),
                    }));
                    setSelected(null);
                  }}
                  className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30"
                  title="Xóa Zone"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Tên (VI)</span>
                  <input
                    type="text"
                    value={activeZoneEntity.name.vi}
                    onChange={(e) =>
                      commitZonePatch(activeZoneEntity.id, {
                        name: { ...activeZoneEntity.name, vi: e.target.value },
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Name (EN)</span>
                  <input
                    type="text"
                    value={activeZoneEntity.name.en}
                    onChange={(e) =>
                      commitZonePatch(activeZoneEntity.id, {
                        name: { ...activeZoneEntity.name, en: e.target.value },
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Map cha</span>
                  <select
                    value={activeZoneEntity.mapId}
                    onChange={(e) => commitZonePatch(activeZoneEntity.id, { mapId: e.target.value })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    {maps.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name.vi || m.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Hình dạng</span>
                  <select
                    value={activeZoneEntity.shape}
                    onChange={(e) => {
                      const nextShape = e.target.value as WorldZoneDefinition['shape'];
                      const nextPoly =
                        nextShape === 'POLYGON' && activeZoneEntity.polygon.length < 3
                          ? createRegularPolygon(
                              activeZoneEntity.centerX,
                              activeZoneEntity.centerZ,
                              Math.max(24, activeZoneEntity.radius),
                              5
                            )
                          : activeZoneEntity.polygon;
                      commitZonePatch(activeZoneEntity.id, { shape: nextShape, polygon: nextPoly });
                    }}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="CIRCLE">CIRCLE</option>
                    <option value="RECT">RECT</option>
                    <option value="POLYGON">POLYGON</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Center X</span>
                  <input
                    type="number"
                    value={activeZoneEntity.centerX}
                    onChange={(e) => commitZonePatch(activeZoneEntity.id, { centerX: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Center Z</span>
                  <input
                    type="number"
                    value={activeZoneEntity.centerZ}
                    onChange={(e) => commitZonePatch(activeZoneEntity.id, { centerZ: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Radius (m)</span>
                  <input
                    type="number"
                    min={8}
                    value={activeZoneEntity.radius}
                    onChange={(e) => commitZonePatch(activeZoneEntity.id, { radius: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Lv Min</span>
                  <input
                    type="number"
                    min={1}
                    value={activeZoneEntity.recommendedLevelMin}
                    onChange={(e) =>
                      commitZonePatch(activeZoneEntity.id, { recommendedLevelMin: Number(e.target.value) })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Lv Max</span>
                  <input
                    type="number"
                    min={1}
                    value={activeZoneEntity.recommendedLevelMax}
                    onChange={(e) =>
                      commitZonePatch(activeZoneEntity.id, { recommendedLevelMax: Number(e.target.value) })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Fog Reveal</span>
                  <input
                    type="number"
                    min={8}
                    value={activeZoneEntity.fogRevealRadius}
                    onChange={(e) =>
                      commitZonePatch(activeZoneEntity.id, { fogRevealRadius: Number(e.target.value) })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeZoneEntity.isSafeZone}
                  onChange={(e) => commitZonePatch(activeZoneEntity.id, { isSafeZone: e.target.checked })}
                  className="rounded border-stone-600"
                />
                <span className="text-stone-200 font-semibold">Khu vực An toàn (`is_safe_zone`)</span>
              </label>

              {/* Zone Mobs List + Mob Override Modal Trigger */}
              <div className="rounded-xl bg-stone-950/80 border border-stone-800 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-rose-300 flex items-center gap-1">
                    <Skull className="w-3.5 h-3.5" /> Quái trong Zone
                  </span>
                  <button
                    type="button"
                    data-testid="open-mob-override-btn"
                    onClick={() => openNewMobModal(activeZoneEntity)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200 hover:bg-rose-500/30 font-bold text-[11px]"
                  >
                    <Plus className="w-3 h-3" /> Thêm Quái
                  </button>
                </div>
                {zoneMobSpawns.filter((s) => s.zoneId === activeZoneEntity.id).length === 0 ? (
                  <p className="text-stone-500 italic text-[11px]">Chưa có nhóm quái nào trong Zone này.</p>
                ) : (
                  <div className="space-y-1">
                    {zoneMobSpawns
                      .filter((s) => s.zoneId === activeZoneEntity.id)
                      .map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() =>
                            setMobModalState({ zone: activeZoneEntity, spawn: sp, isNew: false })
                          }
                          className="w-full text-left px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 flex items-center justify-between"
                        >
                          <span className="truncate font-semibold text-stone-100">
                            {sp.overrideName?.vi || sp.mobId}
                          </span>
                          <span className="text-[10px] text-rose-300 shrink-0">
                            ×{sp.spawnCount} • {sp.rewardMode === 'CHEST_SPAWN' ? 'Chest' : 'Drop'}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* BOSS ARENA INSPECTOR */}
          {activeBossEntity && (
            <div className="space-y-3" data-testid="inspector-boss">
              <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                <div className="font-bold text-orange-200 flex items-center gap-1.5">
                  <Crown className="w-4 h-4" /> Boss Arena: {activeBossEntity.id}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    history.commit((prev) => ({
                      ...prev,
                      zoneBossPlacements: prev.zoneBossPlacements.filter((b) => b.id !== activeBossEntity.id),
                    }));
                    setSelected(null);
                  }}
                  className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30"
                  title="Xóa Boss Arena"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Zone cha</span>
                  <select
                    value={activeBossEntity.zoneId}
                    onChange={(e) => commitBossPatch(activeBossEntity.id, { zoneId: e.target.value })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name.vi || z.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Thủ lĩnh (Boss)</span>
                  <select
                    value={activeBossEntity.bossId}
                    onChange={(e) => commitBossPatch(activeBossEntity.id, { bossId: e.target.value })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    {bosses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name.vi || b.id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-stone-400">Skin 3D ghi đè</span>
                <select
                  value={activeBossEntity.skinId || ''}
                  onChange={(e) => commitBossPatch(activeBossEntity.id, { skinId: e.target.value || null })}
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                >
                  <option value="">— Mặc định —</option>
                  {skins.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameI18n?.vi || s.id} [{s.category}]
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Arena X</span>
                  <input
                    type="number"
                    data-testid="boss-arena-x"
                    value={activeBossEntity.arenaX}
                    onChange={(e) => commitBossPatch(activeBossEntity.id, { arenaX: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Arena Z</span>
                  <input
                    type="number"
                    data-testid="boss-arena-z"
                    value={activeBossEntity.arenaZ}
                    onChange={(e) => commitBossPatch(activeBossEntity.id, { arenaZ: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Radius (m)</span>
                  <input
                    type="number"
                    min={4}
                    value={activeBossEntity.arenaRadius}
                    onChange={(e) => commitBossPatch(activeBossEntity.id, { arenaRadius: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">HP</span>
                  <input
                    type="number"
                    min={1}
                    value={activeBossEntity.hp ?? ''}
                    onChange={(e) =>
                      commitBossPatch(activeBossEntity.id, {
                        hp: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Damage</span>
                  <input
                    type="number"
                    min={0}
                    value={activeBossEntity.baseDamage ?? ''}
                    onChange={(e) =>
                      commitBossPatch(activeBossEntity.id, {
                        baseDamage: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Respawn (s)</span>
                  <input
                    type="number"
                    min={0}
                    value={activeBossEntity.bossRespawnSec ?? 60}
                    onChange={(e) =>
                      commitBossPatch(activeBossEntity.id, { bossRespawnSec: Number(e.target.value) })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Phần thưởng</span>
                  <select
                    value={activeBossEntity.rewardMode}
                    onChange={(e) =>
                      commitBossPatch(activeBossEntity.id, {
                        rewardMode: e.target.value as 'DIRECT_DROP' | 'CHEST_SPAWN',
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="CHEST_SPAWN">CHEST_SPAWN</option>
                    <option value="DIRECT_DROP">DIRECT_DROP</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Loot Table</span>
                  <select
                    value={activeBossEntity.lootTableId || ''}
                    onChange={(e) =>
                      commitBossPatch(activeBossEntity.id, { lootTableId: e.target.value || null })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="">— Không —</option>
                    {lootTables.map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        {lt.name.vi || lt.id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Rương (Chest)</span>
                  <select
                    value={activeBossEntity.chestId || ''}
                    disabled={activeBossEntity.rewardMode !== 'CHEST_SPAWN'}
                    onChange={(e) =>
                      commitBossPatch(activeBossEntity.id, { chestId: e.target.value || null })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100 disabled:opacity-50"
                  >
                    <option value="">— Chọn Rương —</option>
                    {chests.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name.vi || c.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Cổng sau hạ Boss</span>
                  <select
                    value={activeBossEntity.spawnPortalId || ''}
                    onChange={(e) =>
                      commitBossPatch(activeBossEntity.id, { spawnPortalId: e.target.value || null })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="">— Không sinh cổng —</option>
                    {portals.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name.vi || p.id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* PORTAL INSPECTOR */}
          {activePortalEntity && (
            <div className="space-y-3" data-testid="inspector-portal">
              <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                <div className="font-bold text-purple-200 flex items-center gap-1.5">
                  <Compass className="w-4 h-4" /> Portal: {activePortalEntity.id}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    history.commit((prev) => ({
                      ...prev,
                      portals: prev.portals.filter((p) => p.id !== activePortalEntity.id),
                    }));
                    setSelected(null);
                  }}
                  className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30"
                  title="Xóa Portal"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Tên (VI)</span>
                  <input
                    type="text"
                    value={activePortalEntity.name.vi}
                    onChange={(e) =>
                      commitPortalPatch(activePortalEntity.id, {
                        name: { ...activePortalEntity.name, vi: e.target.value },
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Name (EN)</span>
                  <input
                    type="text"
                    value={activePortalEntity.name.en}
                    onChange={(e) =>
                      commitPortalPatch(activePortalEntity.id, {
                        name: { ...activePortalEntity.name, en: e.target.value },
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Zone đặt cổng</span>
                  <select
                    value={activePortalEntity.zoneId || ''}
                    onChange={(e) =>
                      commitPortalPatch(activePortalEntity.id, { zoneId: e.target.value || null })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="">— Tự do —</option>
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name.vi || z.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Chế độ dịch chuyển</span>
                  <select
                    value={activePortalEntity.teleportMode}
                    onChange={(e) =>
                      commitPortalPatch(activePortalEntity.id, {
                        teleportMode: e.target.value as PortalDefinition['teleportMode'],
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    <option value="FIXED_DESTINATION">FIXED_DESTINATION</option>
                    <option value="WAYPOINT_NETWORK">WAYPOINT_NETWORK</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Pos X</span>
                  <input
                    type="number"
                    value={activePortalEntity.posX}
                    onChange={(e) => commitPortalPatch(activePortalEntity.id, { posX: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Pos Z</span>
                  <input
                    type="number"
                    value={activePortalEntity.posZ}
                    onChange={(e) => commitPortalPatch(activePortalEntity.id, { posZ: Number(e.target.value) })}
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  />
                </label>
              </div>

              {activePortalEntity.teleportMode === 'FIXED_DESTINATION' && (
                <div className="rounded-xl bg-purple-950/35 border border-purple-500/40 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-purple-200">Đích FIXED_DESTINATION</span>
                    <button
                      type="button"
                      data-testid="portal-pick-dest-btn"
                      onClick={() => setToolMode('PICK_PORTAL_DEST')}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border ${
                        toolMode === 'PICK_PORTAL_DEST'
                          ? 'bg-purple-500 text-stone-950 border-purple-300'
                          : 'bg-purple-500/20 text-purple-200 border-purple-400/50 hover:bg-purple-500/35'
                      }`}
                    >
                      <Crosshair className="w-3 h-3" /> Chấm trên Bản đồ
                    </button>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-stone-400">Dest Map ID</span>
                    <select
                      data-testid="portal-dest-map-select"
                      value={activePortalEntity.destMapId || ''}
                      onChange={(e) =>
                        commitPortalPatch(activePortalEntity.id, { destMapId: e.target.value || null })
                      }
                      className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                    >
                      <option value="">— Chưa chọn Map đích —</option>
                      {maps.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name.vi || m.id} ({m.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-stone-400">Dest X</span>
                      <input
                        type="number"
                        data-testid="portal-dest-x"
                        value={activePortalEntity.destX}
                        onChange={(e) =>
                          commitPortalPatch(activePortalEntity.id, { destX: Number(e.target.value) })
                        }
                        className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-stone-400">Dest Z</span>
                      <input
                        type="number"
                        data-testid="portal-dest-z"
                        value={activePortalEntity.destZ}
                        onChange={(e) =>
                          commitPortalPatch(activePortalEntity.id, { destZ: Number(e.target.value) })
                        }
                        className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                      />
                    </label>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activePortalEntity.unlockedByDefault}
                  onChange={(e) =>
                    commitPortalPatch(activePortalEntity.id, { unlockedByDefault: e.target.checked })
                  }
                  className="rounded border-stone-600"
                />
                <span className="text-stone-200 font-semibold">Mở khóa sẵn (`unlocked_by_default`)</span>
              </label>
            </div>
          )}

          {/* ASSET SPAWN INSPECTOR (POLYGON_REGION + scale_distribution + mulberry32 preview) */}
          {activeAssetSpawnEntity && (
            <div className="space-y-3" data-testid="inspector-asset-spawn">
              <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                <span className="font-extrabold text-emerald-300 text-sm">🌿 Asset Spawn</span>
                <button
                  type="button"
                  onClick={() => {
                    history.commit((prev) => ({
                      ...prev,
                      zoneAssetSpawns: prev.zoneAssetSpawns.filter((a) => a.id !== activeAssetSpawnEntity.id),
                    }));
                    setSelected(null);
                  }}
                  className="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-200"
                  title="Xóa Asset Spawn"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <label className="block space-y-1">
                <span className="text-stone-400">Zone cha</span>
                <select
                  value={activeAssetSpawnEntity.zoneId}
                  onChange={(e) => commitAssetSpawnPatch(activeAssetSpawnEntity.id, { zoneId: e.target.value })}
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name.vi || z.id}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-stone-400">Normal / Special Asset</span>
                <select
                  value={activeAssetSpawnEntity.assetId}
                  onChange={(e) => commitAssetSpawnPatch(activeAssetSpawnEntity.id, { assetId: e.target.value })}
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                >
                  {assetDefinitions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.isSpecial ? '✨ [Special] ' : '🌿 '}
                      {a.name.vi || a.id}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-stone-400">Skin ghi đè (tùy chọn)</span>
                <select
                  value={activeAssetSpawnEntity.skinId || ''}
                  onChange={(e) =>
                    commitAssetSpawnPatch(activeAssetSpawnEntity.id, { skinId: e.target.value || null })
                  }
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                >
                  <option value="">Dùng Skin mặc định của Asset</option>
                  {skins.map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.nameI18n?.vi || sk.id} ({sk.category})
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    commitAssetSpawnPatch(activeAssetSpawnEntity.id, { placementMode: 'WHOLE_ZONE' })
                  }
                  className={`py-1.5 rounded-lg border font-bold text-[11px] ${
                    activeAssetSpawnEntity.placementMode === 'WHOLE_ZONE'
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-stone-950 border-stone-700 text-stone-400'
                  }`}
                >
                  WHOLE_ZONE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeAssetSpawnEntity.regionPolygon.length < 3) {
                      const z = zones.find((x) => x.id === activeAssetSpawnEntity.zoneId);
                      const cx = z?.centerX ?? 0;
                      const cz = z?.centerZ ?? 0;
                      const r = Math.max(8, (z?.radius ?? 32) * 0.45);
                      commitAssetSpawnPatch(activeAssetSpawnEntity.id, {
                        placementMode: 'POLYGON_REGION',
                        regionPolygon: createRegularPolygon(cx, cz, r, 5),
                      });
                    } else {
                      commitAssetSpawnPatch(activeAssetSpawnEntity.id, { placementMode: 'POLYGON_REGION' });
                    }
                  }}
                  className={`py-1.5 rounded-lg border font-bold text-[11px] ${
                    activeAssetSpawnEntity.placementMode === 'POLYGON_REGION'
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-stone-950 border-stone-700 text-stone-400'
                  }`}
                >
                  POLYGON_REGION
                </button>
              </div>

              {activeAssetSpawnEntity.placementMode === 'POLYGON_REGION' && (
                <button
                  type="button"
                  onClick={() => {
                    setRedrawTarget({ kind: 'assetSpawn', id: activeAssetSpawnEntity.id });
                    setDrawingPoints([]);
                    setToolMode('DRAW_ASSET_POLY');
                    pushToast('ok', 'Click chấm các đỉnh mới cho vùng Asset POLYGON_REGION trên 2D Canvas.');
                  }}
                  className="w-full py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 text-emerald-200 font-bold text-[11px]"
                >
                  ✏️ Vẽ lại đa giác trên Canvas ({activeAssetSpawnEntity.regionPolygon.length} đỉnh)
                </button>
              )}

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Số lượng</span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={activeAssetSpawnEntity.targetCount}
                    onChange={(e) =>
                      commitAssetSpawnPatch(activeAssetSpawnEntity.id, {
                        targetCount: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Spacing (m)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={activeAssetSpawnEntity.minSpacingM}
                    onChange={(e) =>
                      commitAssetSpawnPatch(activeAssetSpawnEntity.id, {
                        minSpacingM: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Trọng số</span>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={activeAssetSpawnEntity.frequencyWeight}
                    onChange={(e) =>
                      commitAssetSpawnPatch(activeAssetSpawnEntity.id, {
                        frequencyWeight: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeAssetSpawnEntity.randomRotationY}
                  onChange={(e) =>
                    commitAssetSpawnPatch(activeAssetSpawnEntity.id, { randomRotationY: e.target.checked })
                  }
                  className="rounded border-stone-600"
                />
                <span className="text-stone-200 font-semibold">Xoay ngẫu nhiên trục Y (PRNG)</span>
              </label>

              <ScaleDistributionEditor
                value={activeAssetSpawnEntity.scaleDistribution}
                onChange={(next) =>
                  commitAssetSpawnPatch(activeAssetSpawnEntity.id, { scaleDistribution: next })
                }
              />
            </div>
          )}

          {/* NPC PLACEMENT INSPECTOR (STATIC + facing_y / ROAM_POLYGON + roam_speed + safe_aura_radius_m) */}
          {activeNpcPlacementEntity && (() => {
            const npcDef = npcs.find((n) => n.id === activeNpcPlacementEntity.npcId);
            const parentZone = zones.find((z) => z.id === activeNpcPlacementEntity.zoneId);
            const roamSelfInt =
              activeNpcPlacementEntity.movementMode === 'ROAM_POLYGON' &&
              hasPolygonSelfIntersection2D(activeNpcPlacementEntity.roamPolygon);
            const roamOutside =
              activeNpcPlacementEntity.movementMode === 'ROAM_POLYGON' &&
              parentZone &&
              !isPolygonInsideZone2D(activeNpcPlacementEntity.roamPolygon, parentZone);

            return (
              <div className="space-y-3" data-testid="inspector-npc-placement">
                <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                  <span className="font-extrabold text-sky-300 text-sm">🧑 NPC Placement</span>
                  <button
                    type="button"
                    onClick={() => {
                      history.commit((prev) => ({
                        ...prev,
                        zoneNpcPlacements: prev.zoneNpcPlacements.filter(
                          (n) => n.id !== activeNpcPlacementEntity.id
                        ),
                      }));
                      setSelected(null);
                    }}
                    className="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-200"
                    title="Xóa NPC Placement"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <label className="block space-y-1">
                  <span className="text-stone-400">Zone cha</span>
                  <select
                    value={activeNpcPlacementEntity.zoneId}
                    onChange={(e) =>
                      commitNpcPlacementPatch(activeNpcPlacementEntity.id, { zoneId: e.target.value })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name.vi || z.id}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-stone-400">NPC Definition</span>
                  <select
                    value={activeNpcPlacementEntity.npcId}
                    onChange={(e) =>
                      commitNpcPlacementPatch(activeNpcPlacementEntity.id, { npcId: e.target.value })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                  >
                    {npcs.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name.vi || n.id} (Aura {n.safeAuraRadiusM}m)
                      </option>
                    ))}
                  </select>
                </label>

                {npcDef && (
                  <div className="rounded-lg bg-sky-950/50 border border-sky-500/40 px-2.5 py-1.5 text-[11px] text-sky-200">
                    Vòng bảo vệ <code className="font-mono">safe_aura_radius_m</code>:{' '}
                    <strong>{npcDef.safeAuraRadiusM}m</strong> (hiển thị nét đứt xanh trên Canvas)
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      commitNpcPlacementPatch(activeNpcPlacementEntity.id, { movementMode: 'STATIC' })
                    }
                    className={`py-1.5 rounded-lg border font-bold text-[11px] ${
                      activeNpcPlacementEntity.movementMode === 'STATIC'
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                        : 'bg-stone-950 border-stone-700 text-stone-400'
                    }`}
                  >
                    STATIC
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeNpcPlacementEntity.roamPolygon.length < 3) {
                        commitNpcPlacementPatch(activeNpcPlacementEntity.id, {
                          movementMode: 'ROAM_POLYGON',
                          roamPolygon: createRegularPolygon(
                            activeNpcPlacementEntity.posX,
                            activeNpcPlacementEntity.posZ,
                            12,
                            4
                          ),
                          roamSpeed: activeNpcPlacementEntity.roamSpeed || 1.8,
                        });
                      } else {
                        commitNpcPlacementPatch(activeNpcPlacementEntity.id, {
                          movementMode: 'ROAM_POLYGON',
                        });
                      }
                    }}
                    className={`py-1.5 rounded-lg border font-bold text-[11px] ${
                      activeNpcPlacementEntity.movementMode === 'ROAM_POLYGON'
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                        : 'bg-stone-950 border-stone-700 text-stone-400'
                    }`}
                  >
                    ROAM_POLYGON
                  </button>
                </div>

                {activeNpcPlacementEntity.movementMode === 'STATIC' ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-stone-400">Pos X</span>
                        <input
                          type="number"
                          value={activeNpcPlacementEntity.posX}
                          onChange={(e) =>
                            commitNpcPlacementPatch(activeNpcPlacementEntity.id, {
                              posX: Number(e.target.value),
                            })
                          }
                          className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-stone-400">Pos Z</span>
                        <input
                          type="number"
                          value={activeNpcPlacementEntity.posZ}
                          onChange={(e) =>
                            commitNpcPlacementPatch(activeNpcPlacementEntity.id, {
                              posZ: Number(e.target.value),
                            })
                          }
                          className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                        />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-stone-400">
                        Hướng quay mặt <code className="font-mono">facing_y</code> ({activeNpcPlacementEntity.facingY} rad)
                      </span>
                      <input
                        type="range"
                        min={-3.14}
                        max={3.14}
                        step={0.05}
                        value={activeNpcPlacementEntity.facingY}
                        onChange={(e) =>
                          commitNpcPlacementPatch(activeNpcPlacementEntity.id, {
                            facingY: Number(e.target.value),
                          })
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    {(roamSelfInt || roamOutside) && (
                      <div className="rounded-lg bg-rose-950/75 border border-rose-500/60 px-2.5 py-1.5 text-[11px] text-rose-200 font-semibold">
                        {roamSelfInt
                          ? '⚠ Đa giác ROAM_POLYGON bị tự cắt!'
                          : '⚠ Có đỉnh ROAM_POLYGON nằm ngoài Zone cha!'}
                      </div>
                    )}
                    <label className="block space-y-1">
                      <span className="text-stone-400">Tốc độ đi dạo (`roam_speed` m/s)</span>
                      <input
                        type="number"
                        min={0.1}
                        max={12}
                        step={0.1}
                        value={activeNpcPlacementEntity.roamSpeed}
                        onChange={(e) =>
                          commitNpcPlacementPatch(activeNpcPlacementEntity.id, {
                            roamSpeed: Math.max(0.1, Number(e.target.value)),
                          })
                        }
                        className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100 font-mono"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRedrawTarget({ kind: 'npcPlacement', id: activeNpcPlacementEntity.id });
                        setDrawingPoints([]);
                        setToolMode('DRAW_NPC_ROAM_POLY');
                        pushToast('ok', 'Click chấm các đỉnh mới cho ROAM_POLYGON trên 2D Canvas.');
                      }}
                      className="w-full py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-sky-200 font-bold text-[11px]"
                    >
                      ✏️ Vẽ lại ROAM_POLYGON ({activeNpcPlacementEntity.roamPolygon.length} đỉnh)
                    </button>
                  </>
                )}
              </div>
            );
          })()}

          {/* WORLD_STRUCTURE STORE INSPECTOR */}
          {activeStoreEntity && (
            <div className="space-y-3" data-testid="inspector-world-store">
              <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                <span className="font-extrabold text-amber-300 text-sm">🏪 World Store</span>
                <button
                  type="button"
                  onClick={() => {
                    history.commit((prev) => ({
                      ...prev,
                      stores: prev.stores.filter((st) => st.id !== activeStoreEntity.id),
                    }));
                    setSelected(null);
                  }}
                  className="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-200"
                  title="Xóa World Store"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <label className="block space-y-1">
                <span className="text-stone-400">Tên Tiếng Việt</span>
                <input
                  type="text"
                  value={activeStoreEntity.name.vi}
                  onChange={(e) =>
                    commitStorePatch(activeStoreEntity.id, {
                      name: { ...activeStoreEntity.name, vi: e.target.value },
                    })
                  }
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-stone-400">Tên Tiếng Anh</span>
                <input
                  type="text"
                  value={activeStoreEntity.name.en}
                  onChange={(e) =>
                    commitStorePatch(activeStoreEntity.id, {
                      name: { ...activeStoreEntity.name, en: e.target.value },
                    })
                  }
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-stone-400">Zone đặt cửa hàng</span>
                <select
                  value={activeStoreEntity.zoneId || ''}
                  onChange={(e) =>
                    commitStorePatch(activeStoreEntity.id, { zoneId: e.target.value || null })
                  }
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                >
                  <option value="">-- Không gắn Zone --</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name.vi || z.id}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-stone-400">Pos X</span>
                  <input
                    type="number"
                    value={activeStoreEntity.posX}
                    onChange={(e) =>
                      commitStorePatch(activeStoreEntity.id, { posX: Number(e.target.value) })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Pos Z</span>
                  <input
                    type="number"
                    value={activeStoreEntity.posZ}
                    onChange={(e) =>
                      commitStorePatch(activeStoreEntity.id, { posZ: Number(e.target.value) })
                    }
                    className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                  />
                </label>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Mob Override Modal */}
      {mobModalState && (
        <MobOverrideModal
          zone={mobModalState.zone}
          spawn={mobModalState.spawn}
          isNew={mobModalState.isNew}
          mobs={mobs}
          skins={skins}
          skills={skills}
          lootTables={lootTables}
          chests={chests}
          onClose={() => setMobModalState(null)}
          onSave={handleSaveMobOverride}
          onDelete={mobModalState.isNew ? undefined : handleDeleteMobOverride}
          onStartDrawSpawnPolygon={(draftSpawn) => {
            setPendingMobPolyDraft({
              zone: mobModalState.zone,
              spawn: draftSpawn,
              isNew: mobModalState.isNew,
            });
            setMobModalState(null);
            setDrawingPoints([]);
            setToolMode('DRAW_MOB_SPAWN_POLY');
            pushToast('ok', 'Click chấm các đỉnh vùng sinh quái ngay trên 2D Canvas.');
          }}
        />
      )}
    </section>
  );
}
