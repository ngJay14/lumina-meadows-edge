import { ChangeEvent, lazy, PointerEvent as ReactPointerEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudSnow,
  Compass,
  Crown,
  Download,
  Droplets,
  Eye,
  EyeOff,
  Grid,
  Layers,
  MapPin,
  Maximize2,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Skull,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  applyBiomeThemePresetsToWorld,
  cloneDefaultWorldRegionsConfig,
  computeWorldBridges,
  DEFAULT_PROP_WEIGHTS,
  RegionShape,
  sampleRiverPolyline,
  sanitizeWorldRegionsConfig,
  WaterDepth,
  WorldLakeConfig,
  WorldRegionConfig,
  WorldRegionsConfig,
  WorldRiverConfig,
} from '../../../shared/worldRegions.mjs';
import {
  NPC_MOVEMENT_MODE_META,
  NPC_MOVEMENT_MODES,
  NPC_ROLE_META,
  type RegionNpcSpawnRule,
} from '../../../shared/npcTypes.mjs';
import { fetchAndApplyLiveNpcs, useNpcStore } from '../../store/useNpcStore';
import {
  fetchAdminCreatureAssets,
  fetchAdminMapAssets,
  fetchAdminWeatherPresets,
  fetchAdminWorldRegions,
  resetAdminWorldRegions,
  saveAdminWorldRegions,
} from '../../net/adminClient';
import {
  buildDefaultRegionWeatherConfig,
  WeatherPresetDefinition,
} from '../../../shared/weatherTypes.mjs';
import {
  CREATURE_ARCHETYPE_META,
  CreatureAssetDefinition,
  RegionBossSpawnRule,
  RegionMobSpawnRule,
  SPAWN_TIME_OF_DAY_META,
  SPAWN_TIME_OF_DAY_OPTIONS,
  SpawnTimeOfDay,
} from '../../../shared/creatureAssetTypes.mjs';
import {
  ASSET_BEHAVIOR_META,
  AssetAmbientVfxConfig,
  buildDefaultAssetSpawnsFromWeights,
  MapAssetDefinition,
  PlayerInteractionEffectConfig,
  RegionAssetSpawnRule,
} from '../../../shared/mapAssetTypes.mjs';
import { applyLiveWorldRegions } from '../../data/worldRegionsStore';
import { bakeWorldBiomeAssets } from '../../utils/biomeTextureBaker';
import { AdminNumericInput } from './AdminNumericInput';
import { AdminJsonToolkit } from './AdminJsonToolkit';
import { FieldHelpLabel } from './FieldHelpLabel';
import { GlbInspectStats, GlbPreview3D } from './GlbPreview3D';
import { ModelAnimationListPanel, SelectedModelAnimation } from './ModelAnimationListPanel';
import { getProceduralAnimationsForMapAsset } from './skinPreviewAnimations';

type InspectorTab = 'REGION' | 'BOUNDS' | 'WATER';
type DragMode =
  | { kind: 'REGION_MOVE'; regionId: string; offsetX: number; offsetZ: number }
  | { kind: 'REGION_WIDTH'; regionId: string }
  | { kind: 'REGION_HEIGHT'; regionId: string }
  | { kind: 'WAYPOINT_MOVE'; regionId: string }
  | { kind: 'LAKE_MOVE'; lakeId: string; offsetX: number; offsetZ: number }
  | { kind: 'RIVER_POINT'; riverId: string; pointIndex: number }
  | null;

const CANVAS_SIZE = 560;

const AdminWorldMapPreview3D = lazy(() =>
  import('./AdminWorldMapPreview3D').then((m) => ({ default: m.AdminWorldMapPreview3D }))
);

export function AdminWorldMapTab({
  onToast,
}: {
  onToast: (type: 'ok' | 'err', text: string) => void;
}) {
  const [draft, setDraft] = useState<WorldRegionsConfig>(() => cloneDefaultWorldRegionsConfig());
  const [version, setVersion] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [selectedRegionId, setSelectedRegionId] = useState<string>('the_greenwood');
  const [selectedRiverId, setSelectedRiverId] = useState<string>('main_river');
  const [selectedLakeId, setSelectedLakeId] = useState<string>('quiet_bay');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('REGION');

  // Dynamic Map Asset Library integration
  const [mapAssets, setMapAssets] = useState<MapAssetDefinition[]>([]);
  const [assetPickerOpen, setAssetPickerOpen] = useState(false);
  const [assetPickerQuery, setAssetPickerQuery] = useState('');
  const [placingRuleId, setPlacingRuleId] = useState<string | null>(null);

  // Dynamic Creature (Monster & Boss) Library integration
  const [creatureAssets, setCreatureAssets] = useState<CreatureAssetDefinition[]>([]);
  const [weatherPresets, setWeatherPresets] = useState<WeatherPresetDefinition[]>([]);
  const [preview3DOpen, setPreview3DOpen] = useState(false);
  const [mobPickerOpen, setMobPickerOpen] = useState(false);
  const [bossPickerOpen, setBossPickerOpen] = useState(false);
  const [placingMobRuleId, setPlacingMobRuleId] = useState<string | null>(null);
  const [placingBossRuleId, setPlacingBossRuleId] = useState<string | null>(null);

  const [zoom, setZoom] = useState(1.0);
  const [showGrid, setShowGrid] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  const [undoStack, setUndoStack] = useState<WorldRegionsConfig[]>([]);
  const [redoStack, setRedoStack] = useState<WorldRegionsConfig[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragMode>(null);

  const halfSize = draft.worldBounds.soloHalfSize;

  // Load persisted config + Map Asset Library on mount
  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const [res, assetsRes, creaturesRes, weatherRes] = await Promise.all([
        fetchAdminWorldRegions(),
        fetchAdminMapAssets(),
        fetchAdminCreatureAssets(),
        fetchAdminWeatherPresets(),
      ]);
      if (!active) return;
      if (assetsRes?.ok && Array.isArray(assetsRes.assets)) {
        setMapAssets(assetsRes.assets);
      }
      if (creaturesRes?.ok && Array.isArray(creaturesRes.creatures)) {
        setCreatureAssets(creaturesRes.creatures);
      }
      if (weatherRes?.ok && Array.isArray(weatherRes.presets)) {
        setWeatherPresets(weatherRes.presets);
      }
      if (res?.ok && res.config) {
        const clean = sanitizeWorldRegionsConfig(res.config);
        setDraft(clean);
        setVersion(res.version || 1);
        if (clean.regions.length > 0) {
          setSelectedRegionId(clean.regions[0].id);
        }
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const mapAssetsById = useMemo(() => {
    const m: Record<string, MapAssetDefinition> = {};
    for (const a of mapAssets) m[a.id] = a;
    return m;
  }, [mapAssets]);

  // Live 3D VFX & Animation preview drawer state inside Region Assets
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const [previewStats, setPreviewStats] = useState<GlbInspectStats | null>(null);
  const [previewAnim, setPreviewAnim] = useState<SelectedModelAnimation>({ source: 'NONE', id: '' });
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewSpeed, setPreviewSpeed] = useState(1.0);
  const [previewShowPlayerVfx, setPreviewShowPlayerVfx] = useState(false);

  const previewedAsset = previewAssetId ? mapAssetsById[previewAssetId] ?? null : null;
  const previewProceduralAnims = useMemo(
    () =>
      previewedAsset
        ? getProceduralAnimationsForMapAsset(
            previewedAsset.behaviorType,
            previewStats?.nodeNames ?? previewedAsset.modelMeta?.nodeNames ?? []
          )
        : [],
    [previewedAsset, previewStats?.nodeNames]
  );

  useEffect(() => {
    if (!previewedAsset) {
      setPreviewAnim({ source: 'NONE', id: '' });
      return;
    }
    const glbClips = previewStats?.animations ?? [];
    if (glbClips.length > 0) {
      const pref = previewedAsset.animation.idleClip && glbClips.find((c) => c.name === previewedAsset.animation.idleClip);
      setPreviewAnim({ source: 'GLB', id: pref ? pref.name : glbClips[0].name });
    } else if (previewedAsset.animation.mode === 'SHADER_SWAY') {
      setPreviewAnim({ source: 'PROCEDURAL', id: 'FOLIAGE_SWAY' });
    } else if (previewProceduralAnims.length > 0) {
      setPreviewAnim({ source: 'PROCEDURAL', id: previewProceduralAnims[0].id });
    } else {
      setPreviewAnim({ source: 'NONE', id: '' });
    }
    setPreviewPlaying(true);
    setPreviewSpeed(previewedAsset.animation.animSpeed || 1.0);
    setPreviewShowPlayerVfx(false);
  }, [previewAssetId, previewedAsset?.modelUrl, previewStats?.animations?.length]);

  const commitDraft = useCallback(
    (updater: (prev: WorldRegionsConfig) => WorldRegionsConfig, recordHistory = true) => {
      setDraft((prev) => {
        if (recordHistory) {
          setUndoStack((u) => [...u.slice(-24), structuredClone(prev)]);
          setRedoStack([]);
        }
        const next = updater(structuredClone(prev));
        return next;
      });
      setDirty(true);
    },
    []
  );

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), structuredClone(draft)]);
      setDraft(last);
      setDirty(true);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), structuredClone(draft)]);
      setDraft(next);
      setDirty(true);
      return prev.slice(0, -1);
    });
  };

  // Pre-bake preview bitmap whenever draft changes
  const previewBaked = useMemo(() => {
    return bakeWorldBiomeAssets(draft, halfSize, 256);
  }, [draft, halfSize]);

  useEffect(() => {
    return () => {
      previewBaked.dispose();
    };
  }, [previewBaked]);

  const autoBridges = useMemo(() => computeWorldBridges(draft), [draft]);

  const selectedRegion = useMemo(
    () => draft.regions.find((r) => r.id === selectedRegionId) ?? draft.regions[0] ?? null,
    [draft.regions, selectedRegionId]
  );

  const npcCatalog = useNpcStore((s) => s.npcs);
  const [npcPickerOpen, setNpcPickerOpen] = useState(false);
  useEffect(() => {
    if (npcCatalog.length === 0) void fetchAndApplyLiveNpcs();
  }, [npcCatalog.length]);

  // Coordinate conversions between world meters and canvas pixels
  const viewHalf = halfSize / zoom;
  const worldToCanvas = useCallback(
    (wx: number, wz: number): [number, number] => [
      ((wx + viewHalf) / (viewHalf * 2)) * CANVAS_SIZE,
      ((wz + viewHalf) / (viewHalf * 2)) * CANVAS_SIZE,
    ],
    [viewHalf]
  );

  const canvasToWorld = useCallback(
    (cx: number, cz: number): [number, number] => [
      (cx / CANVAS_SIZE) * (viewHalf * 2) - viewHalf,
      (cz / CANVAS_SIZE) * (viewHalf * 2) - viewHalf,
    ],
    [viewHalf]
  );

  // Render interactive 2D map canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.fillStyle = '#091118';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // 1. Draw live pre-baked organic biome preview
    const spanFull = previewBaked.worldSpanHalf * 2;
    const srcX = ((-viewHalf + previewBaked.worldSpanHalf) / spanFull) * previewBaked.paintedMapCanvas.width;
    const srcY = ((-viewHalf + previewBaked.worldSpanHalf) / spanFull) * previewBaked.paintedMapCanvas.height;
    const srcW = ((viewHalf * 2) / spanFull) * previewBaked.paintedMapCanvas.width;
    const srcH = ((viewHalf * 2) / spanFull) * previewBaked.paintedMapCanvas.height;
    ctx.drawImage(
      previewBaked.paintedMapCanvas,
      srcX,
      srcY,
      srcW,
      srcH,
      0,
      0,
      CANVAS_SIZE,
      CANVAS_SIZE
    );

    // 2. World Bounds perimeter frame
    const [bMinX, bMinZ] = worldToCanvas(-halfSize, -halfSize);
    const [bMaxX, bMaxZ] = worldToCanvas(halfSize, halfSize);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bMinX, bMinZ, bMaxX - bMinX, bMaxZ - bMinZ);

    // 3. Coordinate grid
    if (showGrid) {
      const step = halfSize >= 300 ? 100 : 50;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let g = -halfSize; g <= halfSize; g += step) {
        const [gx] = worldToCanvas(g, 0);
        const [, gz] = worldToCanvas(0, g);
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, CANVAS_SIZE);
        ctx.moveTo(0, gz);
        ctx.lineTo(CANVAS_SIZE, gz);
      }
      ctx.stroke();
    }

    const mToPx = CANVAS_SIZE / (viewHalf * 2);

    // 4. Region outlines, waypoints & resize handles
    for (const r of draft.regions) {
      const isSel = r.id === selectedRegion?.id && inspectorTab === 'REGION';
      const [cx, cz] = worldToCanvas(r.centerX, r.centerZ);
      const rxPx = (r.width * 0.5) * mToPx;
      const rzPx = (r.height * 0.5) * mToPx;

      ctx.save();
      ctx.translate(cx, cz);
      ctx.rotate(((r.rotationDeg || 0) * Math.PI) / 180);
      ctx.setLineDash(isSel ? [6, 4] : [3, 5]);
      ctx.strokeStyle = isSel
        ? '#fde047'
        : r.enabled
        ? 'rgba(255, 255, 255, 0.36)'
        : 'rgba(248, 113, 113, 0.45)';
      ctx.lineWidth = isSel ? 2.4 : 1.1;

      ctx.beginPath();
      if (r.shape === 'CIRCLE') {
        ctx.arc(0, 0, rxPx, 0, Math.PI * 2);
      } else if (r.shape === 'ROUNDED_RECT') {
        ctx.rect(-rxPx, -rzPx, rxPx * 2, rzPx * 2);
      } else {
        ctx.ellipse(0, 0, rxPx, rzPx, 0, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();

      // Waypoint dot
      const [wx, wz] = worldToCanvas(r.waypoint.x, r.waypoint.z);
      ctx.save();
      ctx.beginPath();
      ctx.arc(wx, wz, isSel ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = r.waypoint.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wx, wz, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = r.waypoint.color;
      ctx.fill();
      ctx.restore();

      // Selected region interactive handles (Center, Width-East, Height-South)
      if (isSel) {
        // Center drag handle
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cz, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Width handle (East edge)
        const [ex, ez] = worldToCanvas(r.centerX + r.width * 0.5, r.centerZ);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(ex - 5, ez - 5, 10, 10);
        ctx.strokeRect(ex - 5, ez - 5, 10, 10);

        // Height handle (South edge)
        const [sx, sz] = worldToCanvas(r.centerX, r.centerZ + r.height * 0.5);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(sx - 5, sz - 5, 10, 10);
        ctx.strokeRect(sx - 5, sz - 5, 10, 10);
      }

      // Labels
      if (showLabels) {
        ctx.save();
        ctx.font = isSel ? '700 12px Georgia, serif' : '600 11px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(10, 14, 22, 0.9)';
        const label = `${r.name.vi} (${Math.round(r.width)}×${Math.round(r.height)}m)`;
        ctx.strokeText(label, wx, wz - 10);
        ctx.fillStyle = isSel ? '#fef08a' : '#f8fafc';
        ctx.fillText(label, wx, wz - 10);
        ctx.restore();
      }
    }

    // 5. River control points & lake centers when editing WATER tab
    if (inspectorTab === 'WATER') {
      for (const rv of draft.waterways.rivers) {
        const isSelRv = rv.id === selectedRiverId;
        const poly = sampleRiverPolyline(rv.points, 8);
        if (poly.length >= 2) {
          ctx.save();
          ctx.strokeStyle = isSelRv ? '#fde047' : 'rgba(125, 211, 252, 0.7)';
          ctx.lineWidth = isSelRv ? 2.5 : 1.5;
          ctx.beginPath();
          poly.forEach(([px, pz], idx) => {
            const [sx, sz] = worldToCanvas(px, pz);
            if (idx === 0) ctx.moveTo(sx, sz);
            else ctx.lineTo(sx, sz);
          });
          ctx.stroke();
          ctx.restore();
        }
        rv.points.forEach(([px, pz], idx) => {
          const [sx, sz] = worldToCanvas(px, pz);
          ctx.beginPath();
          ctx.arc(sx, sz, isSelRv ? 6 : 4, 0, Math.PI * 2);
          ctx.fillStyle = isSelRv ? '#fde047' : '#38bdf8';
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          if (isSelRv) {
            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 9px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(idx + 1), sx, sz);
          }
        });
      }

      for (const lk of draft.waterways.lakes) {
        const isSelLk = lk.id === selectedLakeId;
        const [lx, lz] = worldToCanvas(lk.x, lk.z);
        ctx.beginPath();
        ctx.arc(lx, lz, isSelLk ? 7 : 5, 0, Math.PI * 2);
        ctx.fillStyle = isSelLk ? '#fb923c' : '#60a5fa';
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Draw FIXED_PLACEMENTS asset pins for selected region
    if (selectedRegion && Array.isArray(selectedRegion.assetSpawns)) {
      for (const rule of selectedRegion.assetSpawns) {
        if (!rule.enabled || rule.placementMode !== 'FIXED_PLACEMENTS') continue;
        const asset = mapAssetsById[rule.assetId];
        const color = asset ? ASSET_BEHAVIOR_META[asset.behaviorType]?.badgeColor || '#f59e0b' : '#f59e0b';
        const isPlacingThis = placingRuleId === rule.id;
        for (const pt of rule.fixedPoints) {
          const [px, pz] = worldToCanvas(pt.x, pt.z);
          ctx.beginPath();
          ctx.arc(px, pz, isPlacingThis ? 6.5 : 5, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = isPlacingThis ? '#ffffff' : '#0f172a';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }

    // Draw FIXED_PLACEMENTS mob nest pins for selected region
    if (selectedRegion && Array.isArray(selectedRegion.mobSpawns)) {
      for (const rule of selectedRegion.mobSpawns) {
        if (!rule.enabled || rule.placementMode !== 'FIXED_PLACEMENTS') continue;
        const isPlacingThis = placingMobRuleId === rule.id;
        for (const pt of rule.fixedPoints) {
          const [px, pz] = worldToCanvas(pt.x, pt.z);
          ctx.save();
          ctx.translate(px, pz);
          ctx.rotate(Math.PI / 4);
          const sz = isPlacingThis ? 6 : 4.5;
          ctx.fillStyle = '#10b981';
          ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
          ctx.strokeStyle = isPlacingThis ? '#ffffff' : '#052e16';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
          ctx.restore();
        }
      }
    }

    // Draw Boss Arenas for selected region
    if (selectedRegion && Array.isArray(selectedRegion.bossSpawns)) {
      for (const bossRule of selectedRegion.bossSpawns) {
        if (!bossRule.enabled) continue;
        const [bx, bz] = worldToCanvas(bossRule.arenaX, bossRule.arenaZ);
        const pxRadius = Math.max(8, (bossRule.arenaRadius / (viewHalf * 2)) * CANVAS_SIZE);
        const isPlacingThis = placingBossRuleId === bossRule.id;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, bz, pxRadius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
        ctx.fill();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = isPlacingThis ? '#ffffff' : '#fb7185';
        ctx.lineWidth = isPlacingThis ? 2.5 : 1.8;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(bx, bz, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#f43f5e';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        const bDef = creatureAssets.find((c) => c.id === bossRule.creatureId);
        const bLabel = bossRule.customNameOverride?.vi || bDef?.name.vi || bossRule.creatureId;
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fecdd3';
        ctx.fillText(`☠ ${bLabel}`, bx, bz - pxRadius - 4);
        ctx.restore();
      }
    }
  }, [
    previewBaked,
    draft,
    halfSize,
    viewHalf,
    showGrid,
    showLabels,
    selectedRegion,
    selectedRiverId,
    selectedLakeId,
    inspectorTab,
    worldToCanvas,
    mapAssetsById,
    placingRuleId,
    placingMobRuleId,
    placingBossRuleId,
    creatureAssets,
  ]);

  const getPointerCoords = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * CANVAS_SIZE;
    const cz = ((e.clientY - rect.top) / rect.height) * CANVAS_SIZE;
    return [cx, cz];
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const [cx, cz] = getPointerCoords(e);
    const [wx, wz] = canvasToWorld(cx, cz);

    // Click-to-place FIXED_PLACEMENTS pin mode (Map Assets)
    if (placingRuleId && selectedRegion) {
      commitDraft((prev) => {
        const reg = prev.regions.find((r) => r.id === selectedRegion.id);
        const rule = reg?.assetSpawns?.find((s) => s.id === placingRuleId);
        if (rule) {
          rule.fixedPoints.push({
            x: Number(wx.toFixed(1)),
            z: Number(wz.toFixed(1)),
            rotationYDeg: 0,
            scale: 1.0,
          });
          rule.targetCount = rule.fixedPoints.length;
        }
        return prev;
      });
      onToast('ok', `Đã chấm vị trí (${wx.toFixed(1)}, ${wz.toFixed(1)}) trên bản đồ.`);
      return;
    }

    // Click-to-place FIXED_PLACEMENTS mob nest pin mode
    if (placingMobRuleId && selectedRegion) {
      commitDraft((prev) => {
        const reg = prev.regions.find((r) => r.id === selectedRegion.id);
        const rule = reg?.mobSpawns?.find((s) => s.id === placingMobRuleId);
        if (rule) {
          rule.fixedPoints.push({
            x: Number(wx.toFixed(1)),
            z: Number(wz.toFixed(1)),
            rotationYDeg: 0,
            scale: 1.0,
          });
          rule.targetCount = rule.fixedPoints.length;
        }
        return prev;
      });
      onToast('ok', `Đã chấm ổ quái tại (${wx.toFixed(1)}, ${wz.toFixed(1)}).`);
      return;
    }

    // Click-to-place Boss Arena center on 2D map
    if (placingBossRuleId && selectedRegion) {
      commitDraft((prev) => {
        const reg = prev.regions.find((r) => r.id === selectedRegion.id);
        const bossRule = reg?.bossSpawns?.find((b) => b.id === placingBossRuleId);
        if (bossRule) {
          bossRule.arenaX = Number(wx.toFixed(1));
          bossRule.arenaZ = Number(wz.toFixed(1));
        }
        return prev;
      });
      setPlacingBossRuleId(null);
      onToast('ok', `Đã đặt Đấu trường Boss tại (${wx.toFixed(1)}, ${wz.toFixed(1)}).`);
      return;
    }

    if (inspectorTab === 'WATER') {
      // Check river control points first
      for (const rv of draft.waterways.rivers) {
        for (let i = 0; i < rv.points.length; i++) {
          const [px, pz] = worldToCanvas(rv.points[i][0], rv.points[i][1]);
          if (Math.hypot(cx - px, cz - pz) <= 12) {
            setSelectedRiverId(rv.id);
            setUndoStack((u) => [...u.slice(-24), structuredClone(draft)]);
            dragRef.current = { kind: 'RIVER_POINT', riverId: rv.id, pointIndex: i };
            return;
          }
        }
      }
      // Check lakes
      for (const lk of draft.waterways.lakes) {
        const [lx, lz] = worldToCanvas(lk.x, lk.z);
        if (Math.hypot(cx - lx, cz - lz) <= 14) {
          setSelectedLakeId(lk.id);
          setUndoStack((u) => [...u.slice(-24), structuredClone(draft)]);
          dragRef.current = { kind: 'LAKE_MOVE', lakeId: lk.id, offsetX: lk.x - wx, offsetZ: lk.z - wz };
          return;
        }
      }
      return;
    }

    // Check selected region's resize handles first
    if (selectedRegion) {
      const [ex, ez] = worldToCanvas(
        selectedRegion.centerX + selectedRegion.width * 0.5,
        selectedRegion.centerZ
      );
      if (Math.hypot(cx - ex, cz - ez) <= 12) {
        setUndoStack((u) => [...u.slice(-24), structuredClone(draft)]);
        dragRef.current = { kind: 'REGION_WIDTH', regionId: selectedRegion.id };
        return;
      }

      const [sx, sz] = worldToCanvas(
        selectedRegion.centerX,
        selectedRegion.centerZ + selectedRegion.height * 0.5
      );
      if (Math.hypot(cx - sx, cz - sz) <= 12) {
        setUndoStack((u) => [...u.slice(-24), structuredClone(draft)]);
        dragRef.current = { kind: 'REGION_HEIGHT', regionId: selectedRegion.id };
        return;
      }
    }

    // Check waypoints
    for (const r of draft.regions) {
      const [wpx, wpz] = worldToCanvas(r.waypoint.x, r.waypoint.z);
      if (Math.hypot(cx - wpx, cz - wpz) <= 11) {
        setSelectedRegionId(r.id);
        setInspectorTab('REGION');
        setUndoStack((u) => [...u.slice(-24), structuredClone(draft)]);
        dragRef.current = { kind: 'WAYPOINT_MOVE', regionId: r.id };
        return;
      }
    }

    // Check region centers (or nearest region)
    let bestRegion: WorldRegionConfig | null = null;
    let bestDist = Infinity;
    for (const r of draft.regions) {
      const [rcx, rcz] = worldToCanvas(r.centerX, r.centerZ);
      const d = Math.hypot(cx - rcx, cz - rcz);
      if (d < bestDist) {
        bestDist = d;
        bestRegion = r;
      }
    }

    if (bestRegion && bestDist <= 90) {
      setSelectedRegionId(bestRegion.id);
      setInspectorTab('REGION');
      setUndoStack((u) => [...u.slice(-24), structuredClone(draft)]);
      dragRef.current = {
        kind: 'REGION_MOVE',
        regionId: bestRegion.id,
        offsetX: bestRegion.centerX - wx,
        offsetZ: bestRegion.centerZ - wz,
      };
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const mode = dragRef.current;
    if (!mode) return;
    const [cx, cz] = getPointerCoords(e);
    const [wx, wz] = canvasToWorld(cx, cz);

    setDraft((prev) => {
      const next = structuredClone(prev);
      if (mode.kind === 'REGION_MOVE') {
        const reg = next.regions.find((r) => r.id === mode.regionId);
        if (reg) {
          const newCx = Math.round(Math.max(-1000, Math.min(1000, wx + mode.offsetX)));
          const newCz = Math.round(Math.max(-1000, Math.min(1000, wz + mode.offsetZ)));
          const dx = newCx - reg.centerX;
          const dz = newCz - reg.centerZ;
          reg.centerX = newCx;
          reg.centerZ = newCz;
          reg.waypoint.x = Math.round(reg.waypoint.x + dx);
          reg.waypoint.z = Math.round(reg.waypoint.z + dz);
        }
      } else if (mode.kind === 'REGION_WIDTH') {
        const reg = next.regions.find((r) => r.id === mode.regionId);
        if (reg) {
          const w = Math.round(Math.max(30, Math.min(1800, Math.abs(wx - reg.centerX) * 2)));
          reg.width = w;
          if (reg.shape === 'CIRCLE') reg.height = w;
        }
      } else if (mode.kind === 'REGION_HEIGHT') {
        const reg = next.regions.find((r) => r.id === mode.regionId);
        if (reg) {
          const h = Math.round(Math.max(30, Math.min(1800, Math.abs(wz - reg.centerZ) * 2)));
          reg.height = h;
          if (reg.shape === 'CIRCLE') reg.width = h;
        }
      } else if (mode.kind === 'WAYPOINT_MOVE') {
        const reg = next.regions.find((r) => r.id === mode.regionId);
        if (reg) {
          reg.waypoint.x = Math.round(Math.max(-1000, Math.min(1000, wx)));
          reg.waypoint.z = Math.round(Math.max(-1000, Math.min(1000, wz)));
        }
      } else if (mode.kind === 'LAKE_MOVE') {
        const lk = next.waterways.lakes.find((l) => l.id === mode.lakeId);
        if (lk) {
          lk.x = Math.round(Math.max(-1000, Math.min(1000, wx + mode.offsetX)));
          lk.z = Math.round(Math.max(-1000, Math.min(1000, wz + mode.offsetZ)));
        }
      } else if (mode.kind === 'RIVER_POINT') {
        const rv = next.waterways.rivers.find((r) => r.id === mode.riverId);
        if (rv && rv.points[mode.pointIndex]) {
          rv.points[mode.pointIndex] = [
            Math.round(Math.max(-1000, Math.min(1000, wx))),
            Math.round(Math.max(-1000, Math.min(1000, wz))),
          ];
        }
      }
      return next;
    });
    setDirty(true);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await saveAdminWorldRegions(draft);
    setSaving(false);
    if (res.ok && res.config) {
      setDraft(res.config);
      setVersion(res.version || version + 1);
      applyLiveWorldRegions(res.config, res.version);
      setDirty(false);
      onToast(
        'ok',
        `Đã lưu & đồng bộ bản đồ đa vùng (v${res.version ?? version + 1}) tới toàn bộ người chơi!`
      );
    } else {
      onToast('err', res.error || 'Không thể lưu cấu hình bản đồ.');
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Khôi phục toàn bộ bản đồ về 10 vùng sinh thái mặc định?')) return;
    setSaving(true);
    const res = await resetAdminWorldRegions();
    setSaving(false);
    if (res.ok && res.config) {
      setDraft(res.config);
      setVersion(res.version || version + 1);
      applyLiveWorldRegions(res.config, res.version);
      setDirty(false);
      setSelectedRegionId(res.config.regions[0]?.id || '');
      onToast('ok', 'Đã khôi phục bản đồ 10 vùng mặc định.');
    } else {
      onToast('err', res.error || 'Khôi phục thất bại.');
    }
  };

  const handleAddRegion = () => {
    const idx = draft.regions.length + 1;
    const newId = `custom_region_${idx}`;
    commitDraft((prev) => {
      prev.regions.push({
        id: newId,
        name: { vi: `Vùng Mới ${idx}`, en: `New Region ${idx}` },
        subtitle: { vi: 'Vùng Đất Khám Phá', en: 'Uncharted Frontier' },
        enabled: true,
        sortOrder: idx,
        isSafeZone: false,
        shape: 'ELLIPSE',
        centerX: 0,
        centerZ: 0,
        width: 220,
        height: 200,
        rotationDeg: 0,
        polygonPoints: [],
        blendWidth: prev.worldBounds.defaultBlendWidth,
        blendNoiseScale: prev.worldBounds.defaultBlendNoiseScale,
        levelMin: 1,
        levelMax: 5,
        mobDensityMult: 1.0,
        mobHpMult: 1.0,
        mobAtkMult: 1.0,
        hasBossArena: false,
        bossName: `Region ${idx} Guardian`,
        waypoint: { x: 0, z: 0, color: '#f59e0b', unlockedByDefault: false },
        connectedRegionIds: prev.regions[0] ? [prev.regions[0].id] : [],
        groundMaterialId: 'ground_grass_lush',
        groundCoverId: 'cover_meadow',
        theme: {
          groundColor: '#5c8a52',
          groundAccentColor: '#487042',
          mapColor: '#66995a',
          foliageTint: '#7ec468',
          grassTint: '#68a656',
          fogColor: '#cde6d2',
          skyColor: '#d4ecda',
          sunColor: '#fff2cc',
          ambientTint: '#f5f7e6',
          fogDensityMult: 1.0,
        },
        propWeights: { ...DEFAULT_PROP_WEIGHTS },
        assetSpawns: buildDefaultAssetSpawnsFromWeights(DEFAULT_PROP_WEIGHTS, { width: 170, height: 150 }),
        weather: buildDefaultRegionWeatherConfig(),
      });
      return prev;
    });
    setSelectedRegionId(newId);
    setInspectorTab('REGION');
  };

  const handleDeleteRegion = (id: string) => {
    if (draft.regions.length <= 1) {
      onToast('err', 'Bản đồ cần ít nhất 1 vùng.');
      return;
    }
    commitDraft((prev) => {
      prev.regions = prev.regions.filter((r) => r.id !== id);
      prev.regions.forEach((r) => {
        r.connectedRegionIds = r.connectedRegionIds.filter((c) => c !== id);
      });
      return prev;
    });
    const remaining = draft.regions.filter((r) => r.id !== id);
    setSelectedRegionId(remaining[0]?.id || '');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumina-world-regions-v${version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const clean = sanitizeWorldRegionsConfig(parsed);
      commitDraft(() => clean);
      setSelectedRegionId(clean.regions[0]?.id || '');
      onToast('ok', `Đã nhập ${clean.regions.length} vùng từ JSON (bấm Lưu để đồng bộ).`);
    } catch {
      onToast('err', 'File JSON không hợp lệ.');
    }
  };

  const updateSelectedRegion = (mutator: (r: WorldRegionConfig) => void) => {
    if (!selectedRegion) return;
    commitDraft((prev) => {
      const target = prev.regions.find((r) => r.id === selectedRegion.id);
      if (target) mutator(target);
      return prev;
    }, false);
  };

  const updateRiver = (riverId: string, mutator: (rv: WorldRiverConfig) => void) => {
    commitDraft((prev) => {
      const target = prev.waterways.rivers.find((r) => r.id === riverId);
      if (target) mutator(target);
      return prev;
    }, false);
  };

  const updateLake = (lakeId: string, mutator: (lk: WorldLakeConfig) => void) => {
    commitDraft((prev) => {
      const target = prev.waterways.lakes.find((l) => l.id === lakeId);
      if (target) mutator(target);
      return prev;
    }, false);
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-300">
        Đang tải cấu hình bản đồ đa vùng...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-900/80 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">Bản Đồ Thế Giới Đa Vùng</h2>
          </div>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-mono text-emerald-300">
            v{version} • {halfSize * 2}×{halfSize * 2}m • {draft.regions.length} vùng
          </span>
          {dirty && (
            <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">
              Chưa lưu thay đổi
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            title="Hoàn tác"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            title="Làm lại"
          >
            <Redo2 className="h-3.5 w-3.5" /> Redo
          </button>
          <button
            type="button"
            onClick={handleAddRegion}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" /> Thêm Vùng
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5" /> Nhập
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
          <AdminJsonToolkit<typeof draft>
            sectionName="Bản Đồ & Vùng"
            filePrefix="world_regions_config"
            sampleData={draft}
            currentData={draft}
            compact
            guideText="Import JSON để nạp nhanh cấu hình toàn bộ vùng (regions), sông/hồ và vật liệu địa hình (WorldRegionsConfig)."
            validate={(parsed) => {
              if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                return { ok: false, error: 'JSON phải là object WorldRegionsConfig.' };
              }
              const merged = { ...draft, ...(parsed as Partial<typeof draft>) };
              return {
                ok: true,
                data: merged,
                summary: `Hợp lệ — ${merged.regions?.length ?? 0} vùng, ${merged.terrainMaterials?.length ?? 0} vật liệu`,
              };
            }}
            onApply={(merged) => {
              setDraft(merged);
              setDirty(true);
            }}
          />
          <button
            type="button"
            onClick={() => setPreview3DOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-3 py-1.5 text-xs font-extrabold text-emerald-200 hover:bg-emerald-500/30 shadow"
            title="Xem trước toàn bộ bản đồ 3D (Assets, Mobs, Boss, Thời tiết) ở chế độ toàn màn hình"
          >
            <Maximize2 className="h-3.5 w-3.5" /> Xem Trước 3D Toàn Map
          </button>
          <button
            type="button"
            onClick={() => {
              commitDraft((prev) => applyBiomeThemePresetsToWorld(prev));
              onToast('ok', 'Đã áp dụng phân bố Asset & Thời tiết mẫu theo 10 chủ đề Biome (nhấn Lưu để áp dụng Live).');
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
            title="Cập nhật danh sách assetSpawns & thời tiết chuẩn cho 10 vùng mà giữ nguyên sông/hồ/tọa độ vùng"
          >
            <Sparkles className="h-3.5 w-3.5" /> Phân Bố 10 Biome
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/50 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/60"
          >
            <RotateCcw className="h-3.5 w-3.5" /> 10 Vùng Mẫu
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow hover:bg-amber-400 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? 'Đang lưu...' : 'Lưu & Áp Dụng Live'}
          </button>
        </div>
      </div>

      {/* Main 2-Column Workspace (Pinned 2D Canvas + Independent Scrollable Inspector) */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[560px_1fr] xl:items-start">
        {/* Left: Interactive 2D World Map Canvas (Sticky on desktop) */}
        <div className="flex flex-col gap-2 rounded-xl border border-slate-700/80 bg-slate-900/80 p-3 xl:sticky xl:top-[56px]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <span>
              Kéo <b className="text-amber-300">tâm vàng</b> để di chuyển •{' '}
              <b className="text-sky-300">nút xanh dương</b> đổi rộng (X) •{' '}
              <b className="text-emerald-300">nút xanh lá</b> đổi cao (Z) •{' '}
              <b>vòng màu</b> đặt Waypoint
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(1))))}
                className="rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
                title="Thu nhỏ"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-10 text-center font-mono">{zoom.toFixed(1)}×</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(1))))}
                className="rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
                title="Phóng to"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                className={`rounded border px-2 py-1 ${
                  showGrid
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                className={`rounded border px-2 py-1 ${
                  showLabels
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
            <canvas
              ref={canvasRef}
              width={CANVAS_SIZE}
              height={CANVAS_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="block h-auto w-full cursor-crosshair touch-none"
            />
          </div>

          {/* Quick Region Pills */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {draft.regions.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelectedRegionId(r.id);
                  setInspectorTab('REGION');
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  r.id === selectedRegion?.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-500'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: r.waypoint.color }}
                />
                {r.name.vi}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Inspector Panel */}
        <div className="flex flex-col rounded-xl border border-slate-700/80 bg-slate-900/80">
          {/* Sub-tabs */}
          <div className="flex border-b border-slate-800 px-3 pt-2">
            {(
              [
                ['REGION', 'Chi Tiết Vùng', MapPin],
                ['BOUNDS', 'Kích Thước Bản Đồ', Layers],
                ['WATER', 'Sông, Hồ & Cầu', Droplets],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setInspectorTab(key)}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
                  inspectorTab === key
                    ? 'border-amber-400 text-amber-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="max-h-[calc(100dvh-230px)] min-h-[420px] space-y-4 overflow-y-auto p-3.5 text-xs">
            {/* TAB 1: REGION INSPECTOR */}
            {inspectorTab === 'REGION' && selectedRegion && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">{selectedRegion.name.vi}</h3>
                    <p className="font-mono text-[11px] text-slate-400">ID: {selectedRegion.id}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-200">
                      <input
                        type="checkbox"
                        checked={selectedRegion.enabled}
                        onChange={(e) =>
                          updateSelectedRegion((r) => {
                            r.enabled = e.target.checked;
                          })
                        }
                      />
                      Kích hoạt
                    </label>
                    <button
                      type="button"
                      onClick={() => handleDeleteRegion(selectedRegion.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/60 px-2 py-1 text-rose-200 hover:bg-rose-900"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Xóa
                    </button>
                  </div>
                </div>

                {/* Bilingual Names */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tên Tiếng Việt" helpKey="regionName" />
                    <input
                      type="text"
                      value={selectedRegion.name.vi}
                      onChange={(e) =>
                        updateSelectedRegion((r) => {
                          r.name.vi = e.target.value;
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tên Tiếng Anh (EN)" helpKey="regionName" />
                    <input
                      type="text"
                      value={selectedRegion.name.en}
                      onChange={(e) =>
                        updateSelectedRegion((r) => {
                          r.name.en = e.target.value;
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Mô tả ngắn (VI)" helpKey="regionSubtitle" />
                    <input
                      type="text"
                      value={selectedRegion.subtitle.vi}
                      onChange={(e) =>
                        updateSelectedRegion((r) => {
                          r.subtitle.vi = e.target.value;
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Mô tả ngắn (EN)" helpKey="regionSubtitle" />
                    <input
                      type="text"
                      value={selectedRegion.subtitle.en}
                      onChange={(e) =>
                        updateSelectedRegion((r) => {
                          r.subtitle.en = e.target.value;
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                    />
                  </div>
                </div>

                {/* Position & Dimensions */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
                  <div className="font-semibold text-amber-300">Vị Trí, Hình Dạng & Độ Rộng (mét)</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <div className="space-y-1">
                      <FieldHelpLabel label="Hình dạng" helpKey="regionShape" />
                      <select
                        value={selectedRegion.shape}
                        onChange={(e) =>
                          updateSelectedRegion((r) => {
                            r.shape = e.target.value as RegionShape;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      >
                        <option value="ELLIPSE">Ellipse</option>
                        <option value="CIRCLE">Circle</option>
                        <option value="ROUNDED_RECT">Rounded Rect</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Tâm X (m)" helpKey="regionCenter" />
                      <AdminNumericInput
                        min={-650}
                        max={650}
                        value={selectedRegion.centerX}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.centerX = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Tâm Z (m)" helpKey="regionCenter" />
                      <AdminNumericInput
                        min={-650}
                        max={650}
                        value={selectedRegion.centerZ}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.centerZ = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Độ rộng X (m)" helpKey="regionSize" />
                      <AdminNumericInput
                        min={30}
                        max={1200}
                        value={selectedRegion.width}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.width = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Độ rộng Z (m)" helpKey="regionSize" />
                      <AdminNumericInput
                        min={30}
                        max={1200}
                        value={selectedRegion.height}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.height = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Độ mềm viền (m)" helpKey="regionBlendWidth" />
                      <AdminNumericInput
                        min={4}
                        max={150}
                        value={selectedRegion.blendWidth}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.blendWidth = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Góc xoay (°)" helpKey="regionRotationDeg" />
                      <AdminNumericInput
                        min={-180}
                        max={180}
                        value={selectedRegion.rotationDeg}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.rotationDeg = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Waypoint X" helpKey="regionWaypoint" />
                      <AdminNumericInput
                        min={-650}
                        max={650}
                        value={selectedRegion.waypoint.x}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.waypoint.x = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Waypoint Z" helpKey="regionWaypoint" />
                      <AdminNumericInput
                        min={-650}
                        max={650}
                        value={selectedRegion.waypoint.z}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.waypoint.z = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Terrain Ground & Ground-Cover Material Selectors */}
                <div className="rounded-lg border border-emerald-500/30 bg-slate-950/60 p-3 space-y-2">
                  <div className="font-semibold text-emerald-300">
                    Vật Liệu Nền Đất &amp; Cỏ / Đá Cuội (.glb)
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <FieldHelpLabel label="Nền đất (Ground Material)" helpKey="regionGroundMaterial" />
                      <select
                        value={selectedRegion.groundMaterialId || 'ground_grass_lush'}
                        onChange={(e) =>
                          updateSelectedRegion((r) => {
                            r.groundMaterialId = e.target.value;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      >
                        {(draft.terrainMaterials || [])
                          .filter((m) => m.kind === 'GROUND')
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name.vi} ({m.blobSha256 ? '.glb' : m.style})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Lớp phủ Cỏ & Đá cuội (Tuỳ chọn)" helpKey="regionGroundCover" />
                      <select
                        value={selectedRegion.groundCoverId ?? ''}
                        onChange={(e) =>
                          updateSelectedRegion((r) => {
                            r.groundCoverId = e.target.value ? e.target.value : null;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                      >
                        <option value="">— Không dùng (Tắt cỏ &amp; đá cuội) —</option>
                        {(draft.terrainMaterials || [])
                          .filter((m) => m.kind === 'GROUND_COVER')
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name.vi} ({m.blobSha256 ? '.glb' : 'Preset'})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Theme Colors */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                  <FieldHelpLabel label="Bảng Màu 3D & Khí Quyển" helpKey="regionThemeColors" />
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        ['groundColor', 'Màu Đất'],
                        ['groundAccentColor', 'Đất Phụ'],
                        ['mapColor', 'Màu Bản Đồ'],
                        ['foliageTint', 'Tán Cây'],
                        ['fogColor', 'Sương Mù'],
                        ['skyColor', 'Bầu Trời'],
                        ['sunColor', 'Ánh Nắng'],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="flex items-center justify-between gap-1.5 rounded border border-slate-800 bg-slate-900 px-2 py-1">
                        <span className="text-slate-300">{label}</span>
                        <input
                          type="color"
                          value={selectedRegion.theme[field]}
                          onChange={(e) =>
                            updateSelectedRegion((r) => {
                              r.theme[field] = e.target.value;
                            })
                          }
                          className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent"
                        />
                      </label>
                    ))}
                    <label className="flex items-center justify-between gap-1.5 rounded border border-slate-800 bg-slate-900 px-2 py-1">
                      <span className="text-slate-300">Waypoint</span>
                      <input
                        type="color"
                        value={selectedRegion.waypoint.color}
                        onChange={(e) =>
                          updateSelectedRegion((r) => {
                            r.waypoint.color = e.target.value;
                          })
                        }
                        className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent"
                      />
                    </label>
                  </div>
                </div>

                {/* Gameplay, Mật Độ Quái & Boss Tổng Quan */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
                  <div className="font-semibold text-amber-300">Cấp Độ, Mật Độ Quái &amp; Hệ Số Vùng</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="space-y-1">
                      <FieldHelpLabel label="Lv Min" helpKey="regionLevelRange" />
                      <AdminNumericInput
                        min={1}
                        max={99}
                        value={selectedRegion.levelMin}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.levelMin = v;
                            if (r.levelMax < v) r.levelMax = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Lv Max" helpKey="regionLevelRange" />
                      <AdminNumericInput
                        min={selectedRegion.levelMin}
                        max={99}
                        value={selectedRegion.levelMax}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.levelMax = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="HP Quái (×)" helpKey="creatureMaxHp" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.1}
                        min={0.2}
                        max={10}
                        value={selectedRegion.mobHpMult}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.mobHpMult = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="ATK Quái (×)" helpKey="creatureAttack" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.1}
                        min={0.2}
                        max={10}
                        value={selectedRegion.mobAtkMult}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.mobAtkMult = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 pt-1">
                    <div className="space-y-1">
                      <FieldHelpLabel label="Mật độ Quái (×)" helpKey="regionMobDensityMult" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.05}
                        min={0}
                        max={4}
                        value={selectedRegion.mobDensityMult}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.mobDensityMult = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Trần Quái Vùng" helpKey="regionMaxActiveMobs" />
                      <AdminNumericInput
                        min={0}
                        max={120}
                        step={1}
                        value={selectedRegion.maxActiveMobs ?? 22}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.maxActiveMobs = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Hồi sinh (×)" helpKey="regionMobRespawnMult" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.1}
                        min={0.2}
                        max={5}
                        value={selectedRegion.mobRespawnMult ?? 1.0}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.mobRespawnMult = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Thưởng EXP/Vàng (×)" helpKey="regionMobExpMult" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.1}
                        min={0.2}
                        max={10}
                        value={selectedRegion.mobExpMult ?? 1.0}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.mobExpMult = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Mật độ Đêm (×)" helpKey="regionNightDensityMult" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.05}
                        min={0.5}
                        max={3}
                        value={selectedRegion.nightDensityMult ?? 1.25}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.nightDensityMult = v;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <div className="inline-flex items-center gap-1.5 text-slate-200">
                      <input
                        type="checkbox"
                        checked={selectedRegion.isSafeZone}
                        onChange={(e) =>
                          updateSelectedRegion((r) => {
                            r.isSafeZone = e.target.checked;
                          })
                        }
                      />
                      <FieldHelpLabel label="Vùng An Toàn (Safe Zone)" helpKey="regionIsSafeZone" />
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-slate-200">
                      <input
                        type="checkbox"
                        checked={selectedRegion.hasBossArena}
                        onChange={(e) =>
                          updateSelectedRegion((r) => {
                            r.hasBossArena = e.target.checked;
                          })
                        }
                      />
                      <FieldHelpLabel label="Có Đấu Trường Boss" helpKey="regionHasBossArena" />
                    </div>
                  </div>
                </div>

                {/* Dynamic Region Mob Spawns from Creature Library */}
                <div className="rounded-lg border border-emerald-500/35 bg-slate-950/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                        <Skull className="w-3.5 h-3.5" />
                        Quái trong Vùng ({selectedRegion.mobSpawns?.length || 0} loại)
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Chọn loại quái từ Kho Quái &amp; Boss, chỉnh số lượng, kích thước đàn, tỉ lệ Tinh Anh, khung giờ Ngày/Đêm hoặc chấm ổ cố định.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobPickerOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm Quái từ Kho
                    </button>
                  </div>

                  {placingMobRuleId && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-400/60 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] text-emerald-200">
                      <span>
                        Đang ở chế độ <strong>Chấm ổ quái trên bản đồ 2D</strong> — click vào bản đồ bên trái để thêm vị trí!
                      </span>
                      <button
                        type="button"
                        onClick={() => setPlacingMobRuleId(null)}
                        className="rounded bg-emerald-500/30 px-2 py-0.5 font-bold text-white hover:bg-emerald-500/50"
                      >
                        Xong
                      </button>
                    </div>
                  )}

                  {mobPickerOpen && (
                    <div className="rounded-lg border border-slate-700 bg-slate-900/95 p-2 space-y-1.5 max-h-48 overflow-y-auto">
                      {creatureAssets
                        .filter((c) => c.category === 'MOB')
                        .map((mob) => (
                          <button
                            key={mob.id}
                            type="button"
                            onClick={() => {
                              const newRule: RegionMobSpawnRule = {
                                id: `mob_${mob.id}_${Date.now().toString(36).slice(-4)}`,
                                creatureId: mob.id,
                                enabled: true,
                                placementMode: 'PROCEDURAL_REGION',
                                targetCount: 5,
                                packSizeMin: 1,
                                packSizeMax: 2,
                                minSpacing: 15,
                                levelMinOverride: 0,
                                levelMaxOverride: 0,
                                respawnSecOverride: 0,
                                timeOfDay: 'ALL',
                                eliteChance: 0.08,
                                scaleMin: mob.transform.scaleMin,
                                scaleMax: mob.transform.scaleMax,
                                fixedPoints: [],
                              };
                              updateSelectedRegion((r) => {
                                if (!Array.isArray(r.mobSpawns)) r.mobSpawns = [];
                                r.mobSpawns.unshift(newRule);
                              });
                              setMobPickerOpen(false);
                              onToast('ok', `Đã thêm quái "${mob.name.vi}" vào vùng.`);
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 hover:border-emerald-400/60 px-2.5 py-1.5 text-left"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-stone-100 truncate">{mob.name.vi}</div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {CREATURE_ARCHETYPE_META[mob.archetype]?.name.vi} • HP {mob.combat.maxHp} • ATK {mob.combat.attack}
                              </div>
                            </div>
                            <Plus className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                          </button>
                        ))}
                    </div>
                  )}

                  {(selectedRegion.mobSpawns || []).length === 0 ? (
                    <div className="text-[11px] text-slate-500 py-2 text-center">
                      Chưa cấu hình loại quái nào trong vùng này.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(selectedRegion.mobSpawns || []).map((rule) => {
                        const cDef = creatureAssets.find((c) => c.id === rule.creatureId);
                        return (
                          <div
                            key={rule.id}
                            className={`rounded-lg border p-2.5 space-y-2 ${
                              rule.enabled
                                ? 'border-slate-700 bg-slate-900/75'
                                : 'border-slate-800 bg-slate-950/50 opacity-60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={rule.enabled}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.enabled = e.target.checked;
                                    })
                                  }
                                />
                                <span className="font-bold text-xs text-emerald-200 truncate">
                                  {cDef?.name.vi || rule.creatureId}
                                </span>
                                <span className="text-[10px] font-mono text-slate-400 truncate">
                                  ({rule.creatureId})
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedRegion((r) => {
                                    r.mobSpawns = (r.mobSpawns || []).filter((s) => s.id !== rule.id);
                                  })
                                }
                                className="rounded p-1 text-rose-400 hover:bg-rose-500/20"
                                title="Xóa loại quái khỏi vùng"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <FieldHelpLabel label="Chế độ đặt" helpKey="regionMobPlacementMode" />
                                <select
                                  value={rule.placementMode}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) {
                                        item.placementMode = e.target.value as 'PROCEDURAL_REGION' | 'FIXED_PLACEMENTS';
                                      }
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-white"
                                >
                                  <option value="PROCEDURAL_REGION">Rải Tự Động</option>
                                  <option value="FIXED_PLACEMENTS">Tọa Độ Cố Định</option>
                                </select>
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Số ổ / Số lượng" helpKey="regionMobRuleTargetCount" />
                                <AdminNumericInput
                                  min={0}
                                  max={80}
                                  value={rule.targetCount}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.targetCount = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Khung giờ" helpKey="regionMobTimeOfDay" />
                                <select
                                  value={rule.timeOfDay}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.timeOfDay = e.target.value as SpawnTimeOfDay;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-white"
                                >
                                  {SPAWN_TIME_OF_DAY_OPTIONS.map((tod) => (
                                    <option key={tod} value={tod}>
                                      {SPAWN_TIME_OF_DAY_META[tod].name.vi}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Đàn Min" helpKey="regionMobPackSize" />
                                <AdminNumericInput
                                  min={1}
                                  max={6}
                                  value={rule.packSizeMin}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) {
                                        item.packSizeMin = v;
                                        if (item.packSizeMax < v) item.packSizeMax = v;
                                      }
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Đàn Max" helpKey="regionMobPackSize" />
                                <AdminNumericInput
                                  min={rule.packSizeMin}
                                  max={8}
                                  value={rule.packSizeMax}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.packSizeMax = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Cách nhau (m)" helpKey="regionMobMinSpacing" />
                                <AdminNumericInput
                                  allowDecimal
                                  min={3}
                                  max={120}
                                  step={1}
                                  value={rule.minSpacing}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.minSpacing = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Tỉ lệ Tinh Anh (0–1)" helpKey="regionMobEliteChance" />
                                <AdminNumericInput
                                  allowDecimal
                                  min={0}
                                  max={1}
                                  step={0.02}
                                  value={rule.eliteChance}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.eliteChance = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Cấp Min (0=vùng)" helpKey="regionMobLevelOverride" />
                                <AdminNumericInput
                                  min={0}
                                  max={100}
                                  value={rule.levelMinOverride}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.levelMinOverride = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>

                              <div className="space-y-1">
                                <FieldHelpLabel label="Hồi sinh (s, 0=gốc)" helpKey="creatureRespawnSec" />
                                <AdminNumericInput
                                  min={0}
                                  max={3600}
                                  value={rule.respawnSecOverride}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                      if (item) item.respawnSecOverride = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>
                            </div>

                            {rule.placementMode === 'FIXED_PLACEMENTS' && (
                              <div className="pt-1 border-t border-slate-800 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] text-slate-400">
                                    Đã chấm {rule.fixedPoints.length} ổ cố định
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPlacingRuleId(null);
                                      setPlacingBossRuleId(null);
                                      setPlacingMobRuleId((prev) => (prev === rule.id ? null : rule.id));
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-100"
                                  >
                                    <MapPin className="w-3 h-3" />
                                    {placingMobRuleId === rule.id ? 'Đang chấm...' : 'Chấm vị trí trên 2D'}
                                  </button>
                                </div>
                                {rule.fixedPoints.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {rule.fixedPoints.map((pt, idx) => (
                                      <span
                                        key={idx}
                                        className="inline-flex items-center gap-1 rounded bg-slate-950 border border-slate-700 px-1.5 py-0.5 text-[10px] font-mono text-emerald-200"
                                      >
                                        ({pt.x}, {pt.z})
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSelectedRegion((r) => {
                                              const item = r.mobSpawns?.find((s) => s.id === rule.id);
                                              if (item) {
                                                item.fixedPoints.splice(idx, 1);
                                                item.targetCount = item.fixedPoints.length;
                                              }
                                            })
                                          }
                                          className="text-rose-400 hover:text-rose-200"
                                        >
                                          <X className="w-2.5 h-2.5" />
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Dynamic Region NPC Spawns (mirrors Mob Spawns + supports 4 movement modes) */}
                <div className="rounded-lg border border-amber-500/35 bg-slate-950/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        NPC trong Vùng ({selectedRegion.npcSpawns?.length || 0} quy tắc)
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Phân bố NPC theo vùng (hỗ trợ vùng an toàn), chọn đặt cố định hoặc ngẫu nhiên và chế độ di chuyển (đứng yên / quanh điểm / trong vùng / toàn bản đồ).
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNpcPickerOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/60 bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm NPC từ Kho
                    </button>
                  </div>

                  {npcPickerOpen && (
                    <div className="rounded-lg border border-slate-700 bg-slate-900/95 p-2 space-y-1.5 max-h-44 overflow-y-auto">
                      {npcCatalog.map((npc) => (
                        <button
                          key={npc.id}
                          type="button"
                          onClick={() => {
                            const newRule: RegionNpcSpawnRule = {
                              id: `npc_rule_${npc.id}_${Date.now().toString(36).slice(-4)}`,
                              npcId: npc.id,
                              enabled: true,
                              placementMode: 'FIXED_PLACEMENTS',
                              fixedPoints: [{ x: selectedRegion.waypoint.x, z: selectedRegion.waypoint.z, rotationYDeg: 0, scale: 1.0 }],
                              count: 1,
                              minSpacing: 18,
                              movementMode: npc.interaction.defaultMovementMode || 'ROAM_RADIUS',
                              roamRadius: npc.interaction.defaultRoamRadius || 8,
                              moveSpeed: npc.interaction.defaultMoveSpeed || 2.0,
                              pauseMinSec: 2.5,
                              pauseMaxSec: 6.5,
                              activeTime: 'ALWAYS',
                              avoidWater: true,
                              preferNearWaypoint: true,
                            };
                            updateSelectedRegion((r) => {
                              if (!Array.isArray(r.npcSpawns)) r.npcSpawns = [];
                              r.npcSpawns.unshift(newRule);
                            });
                            setNpcPickerOpen(false);
                            onToast('ok', `Đã thêm NPC "${npc.name.vi}" vào vùng.`);
                          }}
                          className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 hover:border-amber-400/60 px-2.5 py-1.5 text-left"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-stone-100 truncate">
                              {NPC_ROLE_META[npc.role]?.badge} {npc.name.vi}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">{npc.title.vi}</div>
                          </div>
                          <Plus className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}

                  {(selectedRegion.npcSpawns || []).length === 0 ? (
                    <div className="text-[11px] text-slate-500 py-2 text-center">
                      Chưa có NPC nào được phân bố trong vùng này.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(selectedRegion.npcSpawns || []).map((rule) => {
                        const npcDef = npcCatalog.find((n) => n.id === rule.npcId);
                        return (
                          <div
                            key={rule.id}
                            className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 space-y-2 text-[11px]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-bold text-amber-200 truncate">
                                {npcDef ? `${NPC_ROLE_META[npcDef.role]?.badge || ''} ${npcDef.name.vi}` : rule.npcId}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedRegion((r) => {
                                    r.npcSpawns = (r.npcSpawns || []).filter((s) => s.id !== rule.id);
                                  })
                                }
                                className="text-rose-400 hover:text-rose-200 text-[10px] font-bold"
                              >
                                Xóa
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              <label className="space-y-0.5">
                                <span className="text-[10px] text-slate-400">Phân bố</span>
                                <select
                                  className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px]"
                                  value={rule.placementMode}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.npcSpawns?.find((s) => s.id === rule.id);
                                      if (item) {
                                        item.placementMode =
                                          e.target.value === 'PROCEDURAL' ? 'PROCEDURAL' : 'FIXED_PLACEMENTS';
                                      }
                                    })
                                  }
                                >
                                  <option value="FIXED_PLACEMENTS">Tọa độ cố định</option>
                                  <option value="PROCEDURAL">Ngẫu nhiên theo vùng</option>
                                </select>
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[10px] text-slate-400">Di chuyển</span>
                                <select
                                  className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px]"
                                  value={rule.movementMode}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.npcSpawns?.find((s) => s.id === rule.id);
                                      if (item) {
                                        item.movementMode = e.target.value as RegionNpcSpawnRule['movementMode'];
                                      }
                                    })
                                  }
                                >
                                  {NPC_MOVEMENT_MODES.map((m) => (
                                    <option key={m} value={m}>
                                      {NPC_MOVEMENT_MODE_META[m].label.vi}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[10px] text-slate-400">Khung giờ</span>
                                <select
                                  className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px]"
                                  value={rule.activeTime}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.npcSpawns?.find((s) => s.id === rule.id);
                                      if (item) {
                                        item.activeTime = e.target.value as RegionNpcSpawnRule['activeTime'];
                                      }
                                    })
                                  }
                                >
                                  <option value="ALWAYS">Cả ngày & đêm</option>
                                  <option value="DAY_ONLY">Chỉ ban ngày</option>
                                  <option value="NIGHT_ONLY">Chỉ ban đêm</option>
                                </select>
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Dynamic Region Boss Spawns from Creature Library */}
                <div className="rounded-lg border border-rose-500/35 bg-slate-950/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5" />
                        Boss trong Vùng ({selectedRegion.bossSpawns?.length || 0} Boss)
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Chọn 1 hoặc nhiều Boss từ Kho Quái &amp; Boss, đặt tọa độ Đấu Trường trên bản đồ 2D và chỉnh hệ số riêng.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBossPickerOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/30"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm Boss từ Kho
                    </button>
                  </div>

                  {placingBossRuleId && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-400/60 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200">
                      <span>
                        Đang chọn <strong>Vị trí Đấu Trường Boss</strong> — click vào bản đồ 2D bên trái để đặt!
                      </span>
                      <button
                        type="button"
                        onClick={() => setPlacingBossRuleId(null)}
                        className="rounded bg-rose-500/30 px-2 py-0.5 font-bold text-white"
                      >
                        Hủy
                      </button>
                    </div>
                  )}

                  {bossPickerOpen && (
                    <div className="rounded-lg border border-slate-700 bg-slate-900/95 p-2 space-y-1.5 max-h-48 overflow-y-auto">
                      {creatureAssets
                        .filter((c) => c.category === 'BOSS')
                        .map((boss) => (
                          <button
                            key={boss.id}
                            type="button"
                            onClick={() => {
                              const newBoss: RegionBossSpawnRule = {
                                id: `boss_${boss.id}_${Date.now().toString(36).slice(-4)}`,
                                creatureId: boss.id,
                                enabled: true,
                                arenaX: selectedRegion.centerX,
                                arenaZ: selectedRegion.centerZ,
                                arenaRadius: boss.skills.defaultArenaRadius || 16,
                                customNameOverride: { vi: '', en: '' },
                                levelOverride: 0,
                                hpMult: selectedRegion.mobHpMult || 1.0,
                                atkMult: selectedRegion.mobAtkMult || 1.0,
                                respawnSec: boss.rewards.respawnSec || 0,
                                timeOfDay: 'ALL',
                              };
                              updateSelectedRegion((r) => {
                                if (!Array.isArray(r.bossSpawns)) r.bossSpawns = [];
                                r.bossSpawns.push(newBoss);
                                r.hasBossArena = true;
                              });
                              setBossPickerOpen(false);
                              onToast('ok', `Đã thêm Boss "${boss.name.vi}" vào vùng.`);
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 hover:border-rose-400/60 px-2.5 py-1.5 text-left"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-rose-200 truncate">{boss.name.vi}</div>
                              <div className="text-[10px] text-slate-400 truncate">
                                HP {boss.combat.maxHp} • ATK {boss.combat.attack} • {boss.skills.enabledSkills.length} kỹ năng
                              </div>
                            </div>
                            <Plus className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                          </button>
                        ))}
                    </div>
                  )}

                  {(selectedRegion.bossSpawns || []).length === 0 ? (
                    <div className="text-[11px] text-slate-500 py-2 text-center">
                      Vùng này chưa có Boss. Bấm &quot;Thêm Boss từ Kho&quot; để đặt Đấu Trường Boss.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(selectedRegion.bossSpawns || []).map((bossRule) => {
                        const bDef = creatureAssets.find((c) => c.id === bossRule.creatureId);
                        return (
                          <div
                            key={bossRule.id}
                            className={`rounded-lg border p-2.5 space-y-2 ${
                              bossRule.enabled
                                ? 'border-rose-500/40 bg-rose-950/15'
                                : 'border-slate-800 bg-slate-950/50 opacity-60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={bossRule.enabled}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.enabled = e.target.checked;
                                    })
                                  }
                                />
                                <span className="font-bold text-xs text-rose-200 truncate">
                                  {bossRule.customNameOverride?.vi || bDef?.name.vi || bossRule.creatureId}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPlacingRuleId(null);
                                    setPlacingMobRuleId(null);
                                    setPlacingBossRuleId((prev) => (prev === bossRule.id ? null : bossRule.id));
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-rose-400/60 bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-100"
                                >
                                  <MapPin className="w-3 h-3" />
                                  {placingBossRuleId === bossRule.id ? 'Click bản đồ...' : 'Đặt vị trí 2D'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedRegion((r) => {
                                      r.bossSpawns = (r.bossSpawns || []).filter((b) => b.id !== bossRule.id);
                                      if ((r.bossSpawns || []).length === 0) r.hasBossArena = false;
                                    })
                                  }
                                  className="rounded p-1 text-rose-400 hover:bg-rose-500/20"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <FieldHelpLabel label="Tọa độ X" helpKey="regionBossArenaPos" />
                                <AdminNumericInput
                                  allowDecimal
                                  min={-680}
                                  max={680}
                                  step={1}
                                  value={bossRule.arenaX}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.arenaX = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <FieldHelpLabel label="Tọa độ Z" helpKey="regionBossArenaPos" />
                                <AdminNumericInput
                                  allowDecimal
                                  min={-680}
                                  max={680}
                                  step={1}
                                  value={bossRule.arenaZ}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.arenaZ = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <FieldHelpLabel label="Bán kính Đấu trường (m)" helpKey="regionBossArenaPos" />
                                <AdminNumericInput
                                  allowDecimal
                                  min={10}
                                  max={34}
                                  step={0.5}
                                  value={bossRule.arenaRadius}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.arenaRadius = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <FieldHelpLabel label="HP Boss (×)" helpKey="regionBossMultipliers" />
                                <AdminNumericInput
                                  allowDecimal
                                  min={0.2}
                                  max={10}
                                  step={0.1}
                                  value={bossRule.hpMult}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.hpMult = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <FieldHelpLabel label="ATK Boss (×)" helpKey="regionBossMultipliers" />
                                <AdminNumericInput
                                  allowDecimal
                                  min={0.2}
                                  max={10}
                                  step={0.1}
                                  value={bossRule.atkMult}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.atkMult = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <FieldHelpLabel label="Tái sinh Boss (s)" helpKey="regionBossRespawnSec" />
                                <AdminNumericInput
                                  min={0}
                                  max={7200}
                                  step={10}
                                  value={bossRule.respawnSec}
                                  onChange={(v) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.respawnSec = v;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
                                />
                              </div>
                              <div className="space-y-1 sm:col-span-2">
                                <FieldHelpLabel label="Tên riêng Boss (VI, trống=gốc)" helpKey="regionBossCustomName" />
                                <input
                                  type="text"
                                  value={bossRule.customNameOverride?.vi || ''}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) {
                                        item.customNameOverride = {
                                          vi: e.target.value,
                                          en: item.customNameOverride?.en || e.target.value,
                                        };
                                      }
                                    })
                                  }
                                  placeholder={bDef?.name.vi || 'Tên Boss mặc định'}
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                                />
                              </div>
                              <div className="space-y-1">
                                <FieldHelpLabel label="Khung giờ" helpKey="regionMobTimeOfDay" />
                                <select
                                  value={bossRule.timeOfDay}
                                  onChange={(e) =>
                                    updateSelectedRegion((r) => {
                                      const item = r.bossSpawns?.find((b) => b.id === bossRule.id);
                                      if (item) item.timeOfDay = e.target.value as SpawnTimeOfDay;
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-white"
                                >
                                  {SPAWN_TIME_OF_DAY_OPTIONS.map((tod) => (
                                    <option key={tod} value={tod}>
                                      {SPAWN_TIME_OF_DAY_META[tod].name.vi}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Dynamic Region Weather Settings */}
                <div className="rounded-lg border border-sky-500/30 bg-sky-950/20 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-sky-300 flex items-center gap-1.5">
                      <CloudSnow className="w-3.5 h-3.5" />
                      Thời Tiết Vùng (Dynamic Weather)
                    </div>
                    <select
                      value={selectedRegion.weather?.mode === 'FIXED' ? 'FIXED' : 'SCHEDULED_EVENTS'}
                      onChange={(e) => {
                        const mode = e.target.value === 'FIXED' ? 'FIXED' : 'SCHEDULED_EVENTS';
                        updateSelectedRegion((r) => {
                          r.weather = {
                            ...buildDefaultRegionWeatherConfig(r.weather),
                            mode,
                          };
                        });
                      }}
                      className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] font-bold text-sky-100"
                    >
                      <option value="SCHEDULED_EVENTS">Theo chu kỳ Nghỉ ↔ Rơi động</option>
                      <option value="FIXED">Cố định 1 loại thời tiết</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-400 font-semibold">
                        {selectedRegion.weather?.mode === 'FIXED' ? 'Thời tiết cố định' : 'Thời tiết nền lúc nghỉ'}
                      </label>
                      <select
                        value={
                          selectedRegion.weather?.mode === 'FIXED'
                            ? selectedRegion.weather?.defaultWeatherId || 'weather_clear'
                            : selectedRegion.weather?.baseWeatherId || 'weather_clear'
                        }
                        onChange={(e) => {
                          const wid = e.target.value;
                          updateSelectedRegion((r) => {
                            const cur = buildDefaultRegionWeatherConfig(r.weather);
                            r.weather =
                              cur.mode === 'FIXED'
                                ? { ...cur, defaultWeatherId: wid }
                                : { ...cur, baseWeatherId: wid };
                          });
                        }}
                        className="mt-1 w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white"
                      >
                        {weatherPresets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name.vi} ({w.playerEffects.statusLabel.vi})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 font-semibold">Hệ số cường độ hạt (0.2–2.0)</label>
                      <AdminNumericInput
                        value={selectedRegion.weather?.intensityMult ?? 1.0}
                        step={0.1}
                        min={0.2}
                        max={2.0}
                        onChange={(v) =>
                          updateSelectedRegion((r) => {
                            r.weather = { ...buildDefaultRegionWeatherConfig(r.weather), intensityMult: v };
                          })
                        }
                      />
                    </div>
                  </div>

                  {selectedRegion.weather?.mode !== 'FIXED' && (
                    <div className="space-y-2 pt-1 border-t border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-semibold">
                        Chọn các loại thời tiết được phép xảy ra trong vùng này:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {weatherPresets
                          .filter((w) => w.id !== (selectedRegion.weather?.baseWeatherId || 'weather_clear'))
                          .map((w) => {
                            const list = selectedRegion.weather?.allowedWeatherIds || [];
                            const checked = list.includes(w.id);
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() =>
                                  updateSelectedRegion((r) => {
                                    const cur = buildDefaultRegionWeatherConfig(r.weather);
                                    let next = checked
                                      ? cur.allowedWeatherIds.filter((id) => id !== w.id)
                                      : [...cur.allowedWeatherIds, w.id];
                                    if (next.length === 0) next = [cur.baseWeatherId];
                                    r.weather = { ...cur, allowedWeatherIds: next };
                                  })
                                }
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                                  checked
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {w.name.vi}
                              </button>
                            );
                          })}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-400">Nghỉ Min (phút)</label>
                          <AdminNumericInput
                            value={Math.round(((selectedRegion.weather?.intervalMinSec ?? 300) / 60) * 10) / 10}
                            step={0.5}
                            min={0.25}
                            max={60}
                            onChange={(v) =>
                              updateSelectedRegion((r) => {
                                const cur = buildDefaultRegionWeatherConfig(r.weather);
                                const sec = Math.max(15, Math.round(v * 60));
                                r.weather = { ...cur, intervalMinSec: sec, intervalMaxSec: Math.max(sec, cur.intervalMaxSec) };
                              })
                            }
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400">Nghỉ Max (phút)</label>
                          <AdminNumericInput
                            value={Math.round(((selectedRegion.weather?.intervalMaxSec ?? 600) / 60) * 10) / 10}
                            step={0.5}
                            min={0.25}
                            max={60}
                            onChange={(v) =>
                              updateSelectedRegion((r) => {
                                const cur = buildDefaultRegionWeatherConfig(r.weather);
                                const sec = Math.max(cur.intervalMinSec, Math.round(v * 60));
                                r.weather = { ...cur, intervalMaxSec: sec };
                              })
                            }
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-sky-300">Rơi Min (phút)</label>
                          <AdminNumericInput
                            value={Math.round(((selectedRegion.weather?.durationMinSec ?? 420) / 60) * 10) / 10}
                            step={0.5}
                            min={0.25}
                            max={60}
                            onChange={(v) =>
                              updateSelectedRegion((r) => {
                                const cur = buildDefaultRegionWeatherConfig(r.weather);
                                const sec = Math.max(15, Math.round(v * 60));
                                r.weather = { ...cur, durationMinSec: sec, durationMaxSec: Math.max(sec, cur.durationMaxSec) };
                              })
                            }
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-sky-300">Rơi Max (phút)</label>
                          <AdminNumericInput
                            value={Math.round(((selectedRegion.weather?.durationMaxSec ?? 600) / 60) * 10) / 10}
                            step={0.5}
                            min={0.25}
                            max={60}
                            onChange={(v) =>
                              updateSelectedRegion((r) => {
                                const cur = buildDefaultRegionWeatherConfig(r.weather);
                                const sec = Math.max(cur.durationMinSec, Math.round(v * 60));
                                r.weather = { ...cur, durationMaxSec: sec };
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Dynamic Region Asset Spawns from Map Asset Library */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-amber-300">
                        Asset trong Vùng ({selectedRegion.assetSpawns?.length || 0} loại)
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Thêm, bớt, xóa, sửa số lượng hoặc chấm tọa độ cố định từ Kho Asset.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAssetPickerOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm Asset từ Kho
                    </button>
                  </div>

                  {placingRuleId && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-cyan-400/60 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] text-cyan-200">
                      <span>
                        Đang ở chế độ <strong>Chấm vị trí trên bản đồ 2D</strong> — hãy click vào bản đồ bên trái để đặt asset!
                      </span>
                      <button
                        type="button"
                        onClick={() => setPlacingRuleId(null)}
                        className="rounded bg-cyan-500/30 px-2 py-0.5 font-bold text-white hover:bg-cyan-500/50"
                      >
                        Xong
                      </button>
                    </div>
                  )}

                  {assetPickerOpen && (
                    <div className="rounded-xl border border-amber-500/40 bg-slate-900/95 p-2.5 space-y-2">
                      <input
                        type="text"
                        value={assetPickerQuery}
                        onChange={(e) => setAssetPickerQuery(e.target.value)}
                        placeholder="Tìm asset trong kho theo tên hoặc loại..."
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-400"
                      />
                      <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                        {mapAssets
                          .filter((a) => {
                            const q = assetPickerQuery.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              a.name.vi.toLowerCase().includes(q) ||
                              a.name.en.toLowerCase().includes(q) ||
                              ASSET_BEHAVIOR_META[a.behaviorType].name.vi.toLowerCase().includes(q)
                            );
                          })
                          .map((asset) => {
                            const bMeta = ASSET_BEHAVIOR_META[asset.behaviorType];
                            return (
                              <div
                                key={asset.id}
                                className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 hover:border-amber-400/60"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-slate-100 truncate">
                                    {asset.name.vi}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {bMeta.name.vi}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewAssetId((cur) => (cur === asset.id ? null : asset.id))
                                    }
                                    title="Xem trước 3D, Animation & VFX"
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                                      previewAssetId === asset.id
                                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/60'
                                    }`}
                                  >
                                    <Eye className="w-3 h-3" />
                                    3D
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const isStation =
                                        asset.behaviorType === 'SHOP_FORGE' ||
                                        asset.behaviorType === 'PORTAL_WAYPOINT' ||
                                        asset.behaviorType === 'HEAL_REST';
                                      const newRule: RegionAssetSpawnRule = {
                                        id: `spawn_${asset.id}_${Date.now().toString(36).slice(-4)}`,
                                        assetId: asset.id,
                                        enabled: true,
                                        placementMode: isStation ? 'FIXED_PLACEMENTS' : 'PROCEDURAL_REGION',
                                        targetCount: isStation ? 1 : 12,
                                        minSpacing: asset.placement.defaultMinSpacing || 6,
                                        scaleMin: asset.transform.scaleMin || 0.85,
                                        scaleMax: asset.transform.scaleMax || 1.25,
                                        randomRotationY: asset.transform.randomRotationY !== false,
                                        fixedPoints: isStation
                                          ? [
                                              {
                                                x: Number(selectedRegion.centerX.toFixed(1)),
                                                z: Number(selectedRegion.centerZ.toFixed(1)),
                                                rotationYDeg: 0,
                                                scale: 1.0,
                                              },
                                            ]
                                          : [],
                                      };
                                      updateSelectedRegion((r) => {
                                        if (!Array.isArray(r.assetSpawns)) r.assetSpawns = [];
                                        r.assetSpawns.unshift(newRule);
                                      });
                                      setAssetPickerOpen(false);
                                      setAssetPickerQuery('');
                                      onToast('ok', `Đã thêm "${asset.name.vi}" vào vùng ${selectedRegion.name.vi}.`);
                                    }}
                                    className="rounded-full px-2 py-0.5 text-[10px] font-bold text-slate-950"
                                    style={{ backgroundColor: bMeta.badgeColor }}
                                  >
                                    + Thêm
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {previewedAsset && (() => {
                    const pBc = previewedAsset.behaviorConfig || {};
                    const pMeta = ASSET_BEHAVIOR_META[previewedAsset.behaviorType];
                    const pAssetVfx = (pBc.assetVfx as Partial<AssetAmbientVfxConfig> | undefined) ?? null;
                    const pPlayerVfx = (pBc.playerEffect as Partial<PlayerInteractionEffectConfig> | undefined) ?? null;
                    const pLight =
                      previewedAsset.behaviorType === 'LIGHT_BEACON' ||
                      previewedAsset.behaviorType === 'HEAL_REST' ||
                      previewedAsset.behaviorType === 'SHOP_FORGE'
                        ? {
                            color: String(pBc.lightColor || (previewedAsset.behaviorType === 'HEAL_REST' ? '#34d399' : '#ffaa44')),
                            intensity: Number(pBc.lightIntensity ?? 1.8),
                            distance: Number(pBc.lightDistance ?? 14),
                          }
                        : null;
                    const trR = Number(pBc.triggerRadius ?? 0);
                    const inR = Number(pBc.interactRadius ?? 0);
                    const pRadius =
                      trR > 0
                        ? { radius: trR * (previewedAsset.transform.defaultScale || 1), color: pMeta.badgeColor }
                        : inR > 0
                          ? { radius: inR, color: pMeta.badgeColor }
                          : null;

                    return (
                      <div className="rounded-xl border border-amber-400/50 bg-slate-900/95 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-extrabold text-amber-200 truncate">
                              Xem 3D &amp; VFX: {previewedAsset.name.vi}
                            </span>
                            {pPlayerVfx?.preset && pPlayerVfx.preset !== 'NONE' && (
                              <button
                                type="button"
                                onClick={() => setPreviewShowPlayerVfx((v) => !v)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                                  previewShowPlayerVfx
                                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-cyan-500/50'
                                }`}
                              >
                                <Sparkles className="w-3 h-3" />
                                {previewShowPlayerVfx ? 'Đang hiện Player VFX' : 'Xem Player VFX'}
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreviewAssetId(null)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                            title="Đóng khung xem 3D"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <GlbPreview3D
                          url={previewedAsset.modelUrl || previewedAsset.defaultModelPath}
                          scale={previewedAsset.transform.defaultScale}
                          offsetY={previewedAsset.transform.offsetY}
                          rotationYDeg={previewedAsset.transform.rotationYDeg}
                          label={`${previewedAsset.name.vi} • ${pMeta.name.vi}`}
                          preferredClipName={previewAnim.source === 'GLB' ? previewAnim.id : ''}
                          proceduralAnimId={previewAnim.source === 'PROCEDURAL' ? previewAnim.id : null}
                          isPlayingOverride={previewPlaying}
                          animSpeed={previewSpeed}
                          assetVfx={pAssetVfx}
                          playerVfx={previewShowPlayerVfx ? pPlayerVfx : null}
                          lightPreview={pLight}
                          radiusPreview={pRadius}
                          hideBottomAnimBar
                          onStats={setPreviewStats}
                        />

                        <ModelAnimationListPanel
                          glbClips={previewStats?.animations ?? []}
                          proceduralAnims={previewProceduralAnims}
                          selected={previewAnim}
                          onSelect={(next) => {
                            setPreviewAnim(next);
                            if (next.source !== 'NONE') setPreviewPlaying(true);
                          }}
                          isPlaying={previewPlaying}
                          onTogglePlaying={() => setPreviewPlaying((p) => !p)}
                          speed={previewSpeed}
                          onSpeedChange={setPreviewSpeed}
                        />
                      </div>
                    );
                  })()}

                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {(selectedRegion.assetSpawns || []).length === 0 && (
                      <div className="rounded-lg border border-dashed border-slate-800 py-5 text-center text-xs text-slate-400">
                        Chưa có asset nào trong vùng này. Bấm &ldquo;+ Thêm Asset từ Kho&rdquo; để bắt đầu.
                      </div>
                    )}

                    {(selectedRegion.assetSpawns || []).map((rule) => {
                      const asset = mapAssetsById[rule.assetId];
                      const bMeta = asset ? ASSET_BEHAVIOR_META[asset.behaviorType] : null;
                      const isPlacingThis = placingRuleId === rule.id;

                      return (
                        <div
                          key={rule.id}
                          className={`rounded-xl border p-2.5 space-y-2 ${
                            rule.enabled
                              ? 'border-slate-700/90 bg-slate-900/75'
                              : 'border-slate-800 bg-slate-950/40 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={rule.enabled}
                                onChange={(e) =>
                                  updateSelectedRegion((r) => {
                                    const item = r.assetSpawns.find((s) => s.id === rule.id);
                                    if (item) item.enabled = e.target.checked;
                                  })
                                }
                                className="accent-amber-400"
                              />
                              <span className="text-xs font-bold text-slate-100 truncate">
                                {asset ? asset.name.vi : rule.assetId}
                              </span>
                              {bMeta && (
                                <span
                                  className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-slate-950"
                                  style={{ backgroundColor: bMeta.badgeColor }}
                                >
                                  {bMeta.name.vi.split('/')[0].trim()}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {asset && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewAssetId((cur) => (cur === asset.id ? null : asset.id))
                                  }
                                  title="Xem trước Model 3D, Animation & Hiệu ứng VFX"
                                  className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-bold transition ${
                                    previewAssetId === asset.id
                                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                      : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-amber-400/60 hover:text-amber-200'
                                  }`}
                                >
                                  <Eye className="w-3 h-3" />
                                  3D
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (placingRuleId === rule.id) setPlacingRuleId(null);
                                  updateSelectedRegion((r) => {
                                    r.assetSpawns = r.assetSpawns.filter((s) => s.id !== rule.id);
                                  });
                                }}
                                title="Xóa asset này khỏi vùng"
                                className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/20"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div className="col-span-2 space-y-1">
                              <FieldHelpLabel
                                label="Chế độ đặt"
                                helpKey="placementMode"
                                showInlineHint={false}
                              />
                              <select
                                value={rule.placementMode}
                                onChange={(e) => {
                                  const nextMode = e.target.value as 'PROCEDURAL_REGION' | 'FIXED_PLACEMENTS';
                                  if (nextMode !== 'FIXED_PLACEMENTS' && placingRuleId === rule.id) {
                                    setPlacingRuleId(null);
                                  }
                                  updateSelectedRegion((r) => {
                                    const item = r.assetSpawns.find((s) => s.id === rule.id);
                                    if (item) item.placementMode = nextMode;
                                  });
                                }}
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
                              >
                                <option value="PROCEDURAL_REGION">Rải tự động trong vùng (theo số lượng)</option>
                                <option value="FIXED_PLACEMENTS">Đặt tọa độ cố định trên bản đồ 2D</option>
                              </select>
                            </div>

                            {rule.placementMode === 'PROCEDURAL_REGION' ? (
                              <>
                                <div className="space-y-1">
                                  <FieldHelpLabel label="Số lượng" helpKey="targetCount" showInlineHint={false} />
                                  <AdminNumericInput
                                    value={rule.targetCount}
                                    min={0}
                                    max={400}
                                    step={1}
                                    onChange={(v) =>
                                      updateSelectedRegion((r) => {
                                        const item = r.assetSpawns.find((s) => s.id === rule.id);
                                        if (item) item.targetCount = Math.round(v);
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-1">
                                  <FieldHelpLabel
                                    label="Khoảng cách (m)"
                                    helpKey="defaultMinSpacing"
                                    showInlineHint={false}
                                  />
                                  <AdminNumericInput
                                    value={rule.minSpacing}
                                    min={0.5}
                                    max={120}
                                    step={0.5}
                                    onChange={(v) =>
                                      updateSelectedRegion((r) => {
                                        const item = r.assetSpawns.find((s) => s.id === rule.id);
                                        if (item) item.minSpacing = v;
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-1">
                                  <FieldHelpLabel label="Scale Min" helpKey="scaleRange" showInlineHint={false} />
                                  <AdminNumericInput
                                    value={rule.scaleMin}
                                    min={0.1}
                                    max={8}
                                    step={0.05}
                                    onChange={(v) =>
                                      updateSelectedRegion((r) => {
                                        const item = r.assetSpawns.find((s) => s.id === rule.id);
                                        if (item) {
                                          item.scaleMin = v;
                                          item.scaleMax = Math.max(v, item.scaleMax);
                                        }
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-1">
                                  <FieldHelpLabel label="Scale Max" helpKey="scaleRange" showInlineHint={false} />
                                  <AdminNumericInput
                                    value={rule.scaleMax}
                                    min={rule.scaleMin}
                                    max={8}
                                    step={0.05}
                                    onChange={(v) =>
                                      updateSelectedRegion((r) => {
                                        const item = r.assetSpawns.find((s) => s.id === rule.id);
                                        if (item) item.scaleMax = v;
                                      })
                                    }
                                  />
                                </div>
                              </>
                            ) : (
                              <div className="col-span-2 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] text-slate-300">
                                    Điểm cố định: <strong className="text-amber-300">{rule.fixedPoints.length}</strong>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setPlacingRuleId(isPlacingThis ? null : rule.id)}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                                      isPlacingThis
                                        ? 'border-cyan-400 bg-cyan-500/30 text-white'
                                        : 'border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                                    }`}
                                  >
                                    <MapPin className="w-3 h-3" />
                                    {isPlacingThis ? 'Đang chấm... (Click Map)' : 'Chấm vị trí trên Map 2D'}
                                  </button>
                                </div>
                                {rule.fixedPoints.length > 0 && (
                                  <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                                    {rule.fixedPoints.map((pt, pIdx) => (
                                      <div
                                        key={pIdx}
                                        className="flex items-center justify-between gap-1.5 rounded bg-slate-950/80 px-2 py-1 text-[10px] font-mono text-slate-300"
                                      >
                                        <span>
                                          #{pIdx + 1}: ({pt.x}, {pt.z}) • {pt.scale}×
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSelectedRegion((r) => {
                                              const item = r.assetSpawns.find((s) => s.id === rule.id);
                                              if (item) {
                                                item.fixedPoints = item.fixedPoints.filter((_, idx) => idx !== pIdx);
                                                item.targetCount = item.fixedPoints.length;
                                              }
                                            })
                                          }
                                          className="text-rose-400 hover:text-rose-300"
                                        >
                                          Xóa
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Trail Connections */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                  <div className="font-semibold text-amber-300">
                    Đường Mòn Kết Nối Vùng (tự động xây cầu khi cắt sông lớn)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {draft.regions
                      .filter((r) => r.id !== selectedRegion.id)
                      .map((other) => {
                        const connected = selectedRegion.connectedRegionIds.includes(other.id);
                        return (
                          <button
                            key={other.id}
                            type="button"
                            onClick={() =>
                              updateSelectedRegion((r) => {
                                if (r.connectedRegionIds.includes(other.id)) {
                                  r.connectedRegionIds = r.connectedRegionIds.filter(
                                    (c) => c !== other.id
                                  );
                                } else {
                                  r.connectedRegionIds.push(other.id);
                                }
                              })
                            }
                            className={`rounded-full border px-2.5 py-1 text-xs ${
                              connected
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : 'border-slate-700 bg-slate-900 text-slate-400'
                            }`}
                          >
                            {connected ? '✓ ' : '+ '}
                            {other.name.vi}
                          </button>
                        );
                      })}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: WORLD BOUNDS */}
            {inspectorTab === 'BOUNDS' && (
              <div className="space-y-3">
                <p className="text-slate-400">
                  Điều chỉnh tổng độ rộng bản đồ thế giới và độ mượt biên giới chung giữa các vùng.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <FieldHelpLabel
                      label={`Bán kính Solo (100–1000m → ${draft.worldBounds.soloHalfSize * 2}×${draft.worldBounds.soloHalfSize * 2}m)`}
                      helpKey="worldBoundsSolo"
                    />
                    <AdminNumericInput
                      min={100}
                      max={1000}
                      value={draft.worldBounds.soloHalfSize}
                      onChange={(v) =>
                        commitDraft((prev) => {
                          prev.worldBounds.soloHalfSize = v;
                          return prev;
                        }, false)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính Co-op Cơ Bản (100–1000m)" helpKey="worldBoundsCoopBase" />
                    <AdminNumericInput
                      min={100}
                      max={1000}
                      value={draft.worldBounds.coopBaseHalfSize}
                      onChange={(v) =>
                        commitDraft((prev) => {
                          prev.worldBounds.coopBaseHalfSize = v;
                          return prev;
                        }, false)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Mở rộng mỗi người chơi Co-op (+m)" helpKey="worldBoundsCoopPerPlayer" />
                    <AdminNumericInput
                      min={0}
                      max={80}
                      value={draft.worldBounds.coopHalfSizePerPlayer}
                      onChange={(v) =>
                        commitDraft((prev) => {
                          prev.worldBounds.coopHalfSizePerPlayer = v;
                          return prev;
                        }, false)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Độ mềm viền mặc định (m)" helpKey="worldBoundsBlendWidth" />
                    <AdminNumericInput
                      min={4}
                      max={120}
                      value={draft.worldBounds.defaultBlendWidth}
                      onChange={(v) =>
                        commitDraft((prev) => {
                          prev.worldBounds.defaultBlendWidth = v;
                          return prev;
                        }, false)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <FieldHelpLabel
                      label={`Độ gợn hữu cơ của đường biên (${draft.worldBounds.defaultBlendNoiseScale})`}
                      helpKey="worldBoundsBlendNoise"
                    />
                    <input
                      type="range"
                      min={0.004}
                      max={0.05}
                      step={0.002}
                      value={draft.worldBounds.defaultBlendNoiseScale}
                      onChange={(e) =>
                        commitDraft((prev) => {
                          prev.worldBounds.defaultBlendNoiseScale = Number(e.target.value);
                          return prev;
                        }, false)
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: WATERWAYS & BRIDGES */}
            {inspectorTab === 'WATER' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-sky-500/30 bg-sky-950/30 p-2.5 text-sky-200">
                  Mẹo: Khi đang ở tab này, bạn có thể kéo trực tiếp các điểm uốn của <b>Sông</b> và tâm của <b>Hồ</b> ngay trên bản đồ bên trái.
                </div>

                {/* Water Animation Controls */}
                <div className="rounded-lg border border-cyan-500/35 bg-slate-950/80 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <FieldHelpLabel label="Hiệu Ứng Chuyển Động Nước (Water Animation)" helpKey="waterAnimEnabled" />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-200 shrink-0">
                      <input
                        type="checkbox"
                        checked={draft.waterways.waterAnimation.enabled}
                        onChange={(e) =>
                          commitDraft((prev) => {
                            prev.waterways.waterAnimation.enabled = e.target.checked;
                            return prev;
                          }, false)
                        }
                      />
                      Bật Animation
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div className="space-y-1">
                      <FieldHelpLabel label="Tốc độ dòng chảy (0–3)" helpKey="waterAnimFlowSpeed" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.05}
                        min={0}
                        max={3}
                        value={draft.waterways.waterAnimation.flowSpeed}
                        onChange={(v) =>
                          commitDraft((prev) => {
                            prev.waterways.waterAnimation.flowSpeed = v;
                            return prev;
                          }, false)
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Mật độ sóng (0.3–3)" helpKey="waterAnimWaveScale" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.05}
                        min={0.3}
                        max={3}
                        value={draft.waterways.waterAnimation.waveScale}
                        onChange={(v) =>
                          commitDraft((prev) => {
                            prev.waterways.waterAnimation.waveScale = v;
                            return prev;
                          }, false)
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Độ lấp lánh (0–1.5)" helpKey="waterAnimShimmer" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.05}
                        min={0}
                        max={1.5}
                        value={draft.waterways.waterAnimation.shimmerStrength}
                        onChange={(v) =>
                          commitDraft((prev) => {
                            prev.waterways.waterAnimation.shimmerStrength = v;
                            return prev;
                          }, false)
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Bọt sóng ven bờ (0–0.35)" helpKey="waterAnimFoamWidth" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.01}
                        min={0}
                        max={0.35}
                        value={draft.waterways.waterAnimation.foamWidth}
                        onChange={(v) =>
                          commitDraft((prev) => {
                            prev.waterways.waterAnimation.foamWidth = v;
                            return prev;
                          }, false)
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Độ đục nước sâu (0.4–1)" helpKey="waterAnimDeepOpacity" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.02}
                        min={0.4}
                        max={1}
                        value={draft.waterways.waterAnimation.deepOpacity}
                        onChange={(v) =>
                          commitDraft((prev) => {
                            prev.waterways.waterAnimation.deepOpacity = v;
                            return prev;
                          }, false)
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Độ đục nước nông (0.3–0.95)" helpKey="waterAnimShallowOpacity" />
                      <AdminNumericInput
                        allowDecimal
                        step={0.02}
                        min={0.3}
                        max={0.95}
                        value={draft.waterways.waterAnimation.shallowOpacity}
                        onChange={(v) =>
                          commitDraft((prev) => {
                            prev.waterways.waterAnimation.shallowOpacity = v;
                            return prev;
                          }, false)
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Rivers */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-300">
                      Sông & Suối ({draft.waterways.rivers.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nid = `river_${draft.waterways.rivers.length + 1}`;
                        commitDraft((prev) => {
                          prev.waterways.rivers.push({
                            id: nid,
                            name: { vi: `Suối Mới ${prev.waterways.rivers.length + 1}`, en: `New Stream` },
                            depth: 'SHALLOW',
                            width: 8,
                            slowFactor: 0.72,
                            color: '#3b8299',
                            waterMaterialId: 'water_default',
                            bankMaterialId: prev.terrainSurfaces?.bankMaterialId || 'bank_sand',
                            points: [
                              [-80, -80],
                              [0, 0],
                              [80, 80],
                            ],
                          });
                          return prev;
                        });
                        setSelectedRiverId(nid);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                    >
                      <Plus className="h-3 w-3" /> Thêm Sông
                    </button>
                  </div>

                  {draft.waterways.rivers.map((rv) => (
                    <div
                      key={rv.id}
                      onClick={() => setSelectedRiverId(rv.id)}
                      className={`space-y-2 rounded-lg border p-2.5 ${
                        rv.id === selectedRiverId
                          ? 'border-amber-400 bg-slate-950'
                          : 'border-slate-800 bg-slate-950/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={rv.name.vi}
                          onChange={(e) =>
                            updateRiver(rv.id, (r) => {
                              r.name.vi = e.target.value;
                            })
                          }
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-semibold text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            commitDraft((prev) => {
                              prev.waterways.rivers = prev.waterways.rivers.filter(
                                (r) => r.id !== rv.id
                              );
                              return prev;
                            })
                          }
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Độ sâu" helpKey="waterBodyDepth" />
                          <select
                            value={rv.depth}
                            onChange={(e) =>
                              updateRiver(rv.id, (r) => {
                                r.depth = e.target.value as WaterDepth;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          >
                            <option value="SHALLOW">Nông (Lội qua)</option>
                            <option value="DEEP">Sâu (Qua cầu)</option>
                          </select>
                        </div>
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Rộng (m)" helpKey="waterBodySize" />
                          <AdminNumericInput
                            min={3}
                            max={45}
                            value={rv.width}
                            onChange={(v) =>
                              updateRiver(rv.id, (r) => {
                                r.width = v;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Làm chậm (×)" helpKey="waterBodySlowFactor" />
                          <AdminNumericInput
                            allowDecimal
                            step={0.05}
                            min={0.35}
                            max={1}
                            value={rv.slowFactor}
                            onChange={(v) =>
                              updateRiver(rv.id, (r) => {
                                r.slowFactor = v;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Vật liệu mặt nước (.glb / Preset)" helpKey="waterBodyWaterMat" />
                          <select
                            value={rv.waterMaterialId || 'water_default'}
                            onChange={(e) =>
                              updateRiver(rv.id, (r) => {
                                r.waterMaterialId = e.target.value;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          >
                            {(draft.terrainMaterials || [])
                              .filter((m) => m.kind === 'WATER')
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name.vi} ({m.blobSha256 ? '.glb' : 'Preset'})
                                </option>
                              ))}
                          </select>
                        </div>
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Vật liệu bờ sông (.glb / Preset)" helpKey="waterBodyBankMat" />
                          <select
                            value={rv.bankMaterialId || draft.terrainSurfaces?.bankMaterialId || 'bank_sand'}
                            onChange={(e) =>
                              updateRiver(rv.id, (r) => {
                                r.bankMaterialId = e.target.value;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          >
                            {(draft.terrainMaterials || [])
                              .filter((m) => m.kind === 'BANK')
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name.vi} ({m.blobSha256 ? '.glb' : m.style})
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Lakes & Bays */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-300">
                      Hồ Nước & Vịnh Biển ({draft.waterways.lakes.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nid = `lake_${draft.waterways.lakes.length + 1}`;
                        commitDraft((prev) => {
                          prev.waterways.lakes.push({
                            id: nid,
                            name: { vi: `Hồ Mới ${prev.waterways.lakes.length + 1}`, en: `New Pond` },
                            x: 0,
                            z: 0,
                            radiusX: 22,
                            radiusZ: 16,
                            rotationDeg: 0,
                            depth: 'SHALLOW',
                            slowFactor: 0.74,
                            color: '#2f7a96',
                            waterMaterialId: 'water_default',
                            bankMaterialId: prev.terrainSurfaces?.bankMaterialId || 'bank_sand',
                          });
                          return prev;
                        });
                        setSelectedLakeId(nid);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                    >
                      <Plus className="h-3 w-3" /> Thêm Hồ
                    </button>
                  </div>

                  {draft.waterways.lakes.map((lk) => (
                    <div
                      key={lk.id}
                      onClick={() => setSelectedLakeId(lk.id)}
                      className={`space-y-2 rounded-lg border p-2.5 ${
                        lk.id === selectedLakeId
                          ? 'border-amber-400 bg-slate-950'
                          : 'border-slate-800 bg-slate-950/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={lk.name.vi}
                          onChange={(e) =>
                            updateLake(lk.id, (l) => {
                              l.name.vi = e.target.value;
                            })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-semibold text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            commitDraft((prev) => {
                              prev.waterways.lakes = prev.waterways.lakes.filter(
                                (l) => l.id !== lk.id
                              );
                              return prev;
                            })
                          }
                          className="text-rose-400 hover:text-rose-300"
                          title="Xóa hồ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Độ sâu" helpKey="waterBodyDepth" />
                          <select
                            value={lk.depth}
                            onChange={(e) =>
                              updateLake(lk.id, (l) => {
                                l.depth = e.target.value as WaterDepth;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          >
                            <option value="SHALLOW">Nông (Lội qua)</option>
                            <option value="DEEP">Sâu (Chặn)</option>
                          </select>
                        </div>
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Bán kính X (m)" helpKey="waterBodySize" />
                          <AdminNumericInput
                            min={4}
                            max={240}
                            value={lk.radiusX}
                            onChange={(v) =>
                              updateLake(lk.id, (l) => {
                                l.radiusX = v;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Bán kính Z (m)" helpKey="waterBodySize" />
                          <AdminNumericInput
                            min={4}
                            max={240}
                            value={lk.radiusZ}
                            onChange={(v) =>
                              updateLake(lk.id, (l) => {
                                l.radiusZ = v;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Làm chậm (×)" helpKey="waterBodySlowFactor" />
                          <AdminNumericInput
                            allowDecimal
                            step={0.05}
                            min={0.35}
                            max={1}
                            value={lk.slowFactor}
                            onChange={(v) =>
                              updateLake(lk.id, (l) => {
                                l.slowFactor = v;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Vật liệu mặt nước (.glb / Preset)" helpKey="waterBodyWaterMat" />
                          <select
                            value={lk.waterMaterialId || 'water_default'}
                            onChange={(e) =>
                              updateLake(lk.id, (l) => {
                                l.waterMaterialId = e.target.value;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          >
                            {(draft.terrainMaterials || [])
                              .filter((m) => m.kind === 'WATER')
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name.vi} ({m.blobSha256 ? '.glb' : 'Preset'})
                                </option>
                              ))}
                          </select>
                        </div>
                        <div className="space-y-0.5">
                          <FieldHelpLabel label="Vật liệu bờ hồ (.glb / Preset)" helpKey="waterBodyBankMat" />
                          <select
                            value={lk.bankMaterialId || draft.terrainSurfaces?.bankMaterialId || 'bank_sand'}
                            onChange={(e) =>
                              updateLake(lk.id, (l) => {
                                l.bankMaterialId = e.target.value;
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-white"
                          >
                            {(draft.terrainMaterials || [])
                              .filter((m) => m.kind === 'BANK')
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name.vi} ({m.blobSha256 ? '.glb' : m.style})
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Auto-generated Bridges summary */}
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-emerald-200 space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Cầu Tự Động Qua Sông Lớn: {autoBridges.length} cây cầu
                  </div>
                  <p className="text-[11px] text-emerald-200/80">
                    Hệ thống tự động đặt cầu tại mọi điểm đường mòn cắt qua sông sâu.
                  </p>
                  <div className="space-y-0.5">
                    <FieldHelpLabel label="Vật liệu / Kiểu cầu (.glb)" helpKey="terrainDefaultBridge" />
                    <select
                      value={draft.terrainSurfaces?.bridgeMaterialId || 'bridge_timber'}
                      onChange={(e) =>
                        commitDraft((prev) => {
                          prev.terrainSurfaces.bridgeMaterialId = e.target.value;
                          return prev;
                        })
                      }
                      className="w-full rounded border border-emerald-700/60 bg-slate-900 px-2 py-1 text-white"
                    >
                      {(draft.terrainMaterials || [])
                        .filter((m) => m.kind === 'BRIDGE')
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name.vi} ({m.blobSha256 ? '.glb' : m.style})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {preview3DOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[95] bg-stone-950/95 flex items-center justify-center text-sm font-bold text-emerald-300">
              Đang khởi tạo Chế Độ Preview 3D Toàn Bản Đồ...
            </div>
          }
        >
          <AdminWorldMapPreview3D
            draft={draft}
            mapAssets={mapAssets}
            creatureAssets={creatureAssets}
            weatherPresets={weatherPresets}
            initialRegionId={selectedRegionId}
            onClose={() => setPreview3DOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
