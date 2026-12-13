import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Copy,
  Download,
  Film,
  HardDrive,
  Info,
  Layers,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ANIMATION_MODES,
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  ASSET_BEHAVIOR_LIST,
  ASSET_BEHAVIOR_META,
  AssetAmbientVfxConfig,
  AssetAmbientVfxPreset,
  AssetAnimationMode,
  AssetBehaviorType,
  AssetColliderType,
  buildDefaultAssetVfx,
  buildDefaultPlayerEffect,
  COLLIDER_TYPES,
  MapAssetDefinition,
  MAX_MAP_ASSET_GLB_BYTES,
  PLAYER_EFFECT_BODY_ANIM_META,
  PLAYER_EFFECT_BODY_ANIMS,
  PLAYER_EFFECT_PRESET_META,
  PLAYER_EFFECT_PRESETS,
  PlayerEffectBodyAnim,
  PlayerEffectPreset,
  PlayerInteractionEffectConfig,
} from '../../../shared/mapAssetTypes.mjs';
import {
  AdminGltfTemplatePresetMeta,
  AdminMapAssetStorageStats,
  deleteAdminMapAsset,
  downloadAdminGltfTemplate,
  fetchAdminMapAssets,
  saveAdminMapAsset,
  uploadAdminMapAssetGlb,
} from '../../net/adminClient';
import { applyLiveMapAssets } from '../../store/useMapAssetStore';
import { AdminNumericInput } from './AdminNumericInput';
import { FieldHelpLabel } from './FieldHelpLabel';
import { GlbInspectStats, GlbPreview3D } from './GlbPreview3D';
import { ModelAnimationListPanel, SelectedModelAnimation } from './ModelAnimationListPanel';
import { getProceduralAnimationsForMapAsset } from './skinPreviewAnimations';

const BUILTIN_MODEL_PATHS = [
  '/models/prop_pine_tree.glb',
  '/models/prop_oak_tree.glb',
  '/models/prop_rock.glb',
  '/models/prop_mushroom_cluster.glb',
  '/models/prop_flower_bush.glb',
  '/models/prop_ruin_arch.glb',
  '/models/prop_fence.glb',
  '/models/prop_pillar.glb',
  '/models/stealth_bush.glb',
  '/models/mud_puddle.glb',
  '/models/forge_altar.glb',
  '/models/wind_shrine.glb',
  '/models/prop_shrine.glb',
  '/models/prop_chest.glb',
  '/models/explosive_pod.glb',
  '/models/bear_trap.glb',
  '/models/teleport_portal.glb',
  '/models/torch.glb',
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createBlankAsset(): MapAssetDefinition {
  const id = `custom_asset_${Date.now().toString(36)}`;
  const meta = ASSET_BEHAVIOR_META.DECORATIVE_SOLID;
  return {
    id,
    slug: id,
    name: { vi: 'Asset Mới', en: 'New Asset' },
    description: { vi: meta.shortDesc.vi, en: meta.shortDesc.en },
    lore: { vi: '', en: '' },
    behaviorType: 'DECORATIVE_SOLID',
    tags: [],
    defaultModelPath: '/models/prop_rock.glb',
    blobSha256: null,
    modelUrl: '/models/prop_rock.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: {
      defaultScale: 1.0,
      scaleMin: 0.85,
      scaleMax: 1.25,
      offsetY: 0,
      rotationYDeg: 0,
      randomRotationY: true,
      foliageTintable: false,
      castShadow: true,
      receiveShadow: true,
    },
    animation: {
      mode: 'NONE',
      idleClip: '',
      triggerClip: '',
      interactClip: '',
      animSpeed: 1.0,
      loopIdle: true,
    },
    collider: {
      type: 'SOLID_CYLINDER',
      radius: 0.9,
      height: 2.2,
      halfWidth: 1.0,
      halfDepth: 1.0,
    },
    placement: {
      footprintRadius: 1.5,
      defaultMinSpacing: 6.0,
      allowOnRoad: false,
      allowNearWater: false,
      showOnMinimap: false,
      minimapColor: meta.badgeColor,
    },
    behaviorConfig: { ...meta.defaultBehaviorConfig },
    isBuiltin: false,
  };
}

interface AdminMapAssetsTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

export function AdminMapAssetsTab({ pushToast }: AdminMapAssetsTabProps) {
  const [assets, setAssets] = useState<MapAssetDefinition[]>([]);
  const [storage, setStorage] = useState<AdminMapAssetStorageStats>({
    totalBlobs: 0,
    totalBytes: 0,
    orphanBlobs: 0,
    dbConnected: true,
  });
  const [templates, setTemplates] = useState<Record<string, AdminGltfTemplatePresetMeta>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [behaviorFilter, setBehaviorFilter] = useState<AssetBehaviorType | 'ALL'>('ALL');
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<MapAssetDefinition>(() => createBlankAsset());
  const [isNewUnsaved, setIsNewUnsaved] = useState(false);
  const [previewStats, setPreviewStats] = useState<GlbInspectStats | null>(null);
  const [selectedPreviewAnim, setSelectedPreviewAnim] = useState<SelectedModelAnimation>({ source: 'NONE', id: '' });
  const [previewAnimPlaying, setPreviewAnimPlaying] = useState(true);
  const [previewAnimSpeed, setPreviewAnimSpeed] = useState(1.0);
  const [showPlayerVfxOnPreview, setShowPlayerVfxOnPreview] = useState(false);
  const [showTemplatesPanel, setShowTemplatesPanel] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'TRANSFORM' | 'ANIM_VFX' | 'BEHAVIOR' | 'GENERAL' | 'PHYSICS'>('TRANSFORM');
  const [showBehaviorGuide, setShowBehaviorGuide] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadLibrary = useCallback(async (keepId?: string) => {
    setLoading(true);
    const res = await fetchAdminMapAssets();
    setLoading(false);
    if (res?.ok) {
      setAssets(res.assets);
      setStorage(res.storage);
      setTemplates(res.templates || {});
      applyLiveMapAssets(res.assets, res.version);
      const targetId = keepId || selectedId || res.assets[0]?.id || '';
      const found = res.assets.find((a) => a.id === targetId) ?? res.assets[0];
      if (found) {
        setSelectedId(found.id);
        setDraft(structuredClone(found));
        setIsNewUnsaved(false);
      }
    }
  }, [selectedId]);

  useEffect(() => {
    void loadLibrary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (behaviorFilter !== 'ALL' && a.behaviorType !== behaviorFilter) return false;
      if (!q) return true;
      return (
        a.name.vi.toLowerCase().includes(q) ||
        a.name.en.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [assets, behaviorFilter, search]);

  const selectAsset = (asset: MapAssetDefinition) => {
    setSelectedId(asset.id);
    setDraft(structuredClone(asset));
    setIsNewUnsaved(false);
  };

  const handleCreateNew = () => {
    const fresh = createBlankAsset();
    setSelectedId(fresh.id);
    setDraft(fresh);
    setIsNewUnsaved(true);
  };

  const handleDuplicate = () => {
    const copy = structuredClone(draft);
    const suffix = Date.now().toString(36).slice(-4);
    copy.id = `${draft.slug.slice(0, 36)}_${suffix}`;
    copy.slug = copy.id;
    copy.isBuiltin = false;
    copy.name = {
      vi: `${draft.name.vi} (Bản sao)`,
      en: `${draft.name.en} (Copy)`,
    };
    setSelectedId(copy.id);
    setDraft(copy);
    setIsNewUnsaved(true);
  };

  const handleBehaviorTypeChange = (nextType: AssetBehaviorType) => {
    const meta = ASSET_BEHAVIOR_META[nextType];
    setDraft((prev) => ({
      ...prev,
      behaviorType: nextType,
      behaviorConfig: {
        ...meta.defaultBehaviorConfig,
        ...prev.behaviorConfig,
      },
      placement: {
        ...prev.placement,
        minimapColor: meta.badgeColor,
      },
    }));
  };

  const applyRecommendedForBehavior = () => {
    const meta = ASSET_BEHAVIOR_META[draft.behaviorType];
    setDraft((prev) => ({
      ...prev,
      collider: {
        ...prev.collider,
        type: meta.recommendedCollider,
      },
      animation: {
        ...prev.animation,
        mode: meta.recommendedAnimationMode,
      },
      behaviorConfig: {
        ...meta.defaultBehaviorConfig,
      },
    }));
    pushToast('ok', `Đã áp dụng collider & animation gợi ý cho "${meta.name.vi}".`);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.glb')) {
      pushToast('err', 'Chỉ hỗ trợ tải lên file .glb (glTF 2.0 Binary). Hãy export .glb từ Blender.');
      return;
    }
    if (file.size > MAX_MAP_ASSET_GLB_BYTES) {
      pushToast('err', `File vượt quá giới hạn 5 MB (${formatBytes(file.size)}).`);
      return;
    }
    setUploading(true);
    const res = await uploadAdminMapAssetGlb(file);
    setUploading(false);
    if (!res.ok || !res.sha256 || !res.url) {
      pushToast('err', res.error || 'Tải file .glb thất bại.');
      return;
    }

    const detectedAnims = res.modelMeta?.animations ?? [];
    const detectedAssetVfx = res.modelMeta?.detectedAssetVfx ?? null;
    const detectedPlayerEffect = res.modelMeta?.detectedPlayerEffect ?? null;

    setDraft((prev) => {
      const nextAnim = { ...prev.animation };
      if (detectedAnims.length > 0) {
        if (!nextAnim.idleClip) {
          const idleHit = detectedAnims.find((a) => a.name.toLowerCase().includes('idle'));
          nextAnim.idleClip = idleHit ? idleHit.name : detectedAnims[0].name;
        }
        if (!nextAnim.triggerClip) {
          const trigHit = detectedAnims.find(
            (a) =>
              a.name.toLowerCase().includes('trigger') ||
              a.name.toLowerCase().includes('activate') ||
              a.name.toLowerCase().includes('bounce')
          );
          if (trigHit) nextAnim.triggerClip = trigHit.name;
        }
        if (!nextAnim.interactClip) {
          const intHit = detectedAnims.find(
            (a) =>
              a.name.toLowerCase().includes('interact') ||
              a.name.toLowerCase().includes('harvest') ||
              a.name.toLowerCase().includes('open')
          );
          if (intHit) nextAnim.interactClip = intHit.name;
        }
        if (nextAnim.mode === 'NONE') {
          nextAnim.mode = 'GLB_CLIP_LOOP';
        }
      }
      const nextBc = { ...prev.behaviorConfig };
      if (detectedAssetVfx) {
        nextBc.assetVfx = { ...detectedAssetVfx };
      }
      if (detectedPlayerEffect) {
        nextBc.playerEffect = { ...detectedPlayerEffect };
      }
      return {
        ...prev,
        blobSha256: res.sha256!,
        modelUrl: res.url!,
        modelMeta: res.modelMeta ?? prev.modelMeta,
        animation: nextAnim,
        behaviorConfig: nextBc,
      };
    });
    const vfxNotes: string[] = [];
    if (detectedAssetVfx && detectedAssetVfx.preset !== 'NONE') {
      vfxNotes.push(`Asset VFX: ${detectedAssetVfx.preset}`);
    }
    if (detectedPlayerEffect && detectedPlayerEffect.preset !== 'NONE') {
      vfxNotes.push(`Player VFX: ${detectedPlayerEffect.preset}`);
    }
    pushToast(
      'ok',
      `Đã tải "${file.name}" (${formatBytes(file.size)}) — ${detectedAnims.length} clip${
        vfxNotes.length > 0 ? ` • Tự áp dụng ${vfxNotes.join(', ')}` : ''
      }!`
    );
  };

  const handleSave = async () => {
    setSaving(true);
    const payload = {
      ...draft,
      id: isNewUnsaved ? draft.slug : draft.id,
    };
    const res = await saveAdminMapAsset(payload);
    setSaving(false);
    if (!res.ok || !res.asset) {
      pushToast('err', res.error || 'Không thể lưu asset.');
      return;
    }
    if (res.assets) {
      setAssets(res.assets);
      applyLiveMapAssets(res.assets, res.version);
    }
    setSelectedId(res.asset.id);
    setDraft(structuredClone(res.asset));
    setIsNewUnsaved(false);
    const refreshed = await fetchAdminMapAssets();
    if (refreshed?.ok) setStorage(refreshed.storage);
    pushToast('ok', `Đã lưu "${res.asset.name.vi}" và đồng bộ live vào game!`);
  };

  const handleDelete = async () => {
    if (isNewUnsaved) {
      const first = assets[0];
      if (first) selectAsset(first);
      return;
    }
    if (draft.isBuiltin) {
      pushToast('err', 'Không thể xóa Asset gốc mặc định (có thể sửa thông số hoặc gỡ khỏi vùng).');
      return;
    }
    if (!window.confirm(`Xóa vĩnh viễn Asset "${draft.name.vi}" khỏi Kho Asset?`)) return;
    const res = await deleteAdminMapAsset(draft.id);
    if (!res.ok) {
      pushToast('err', res.error || 'Xóa asset thất bại.');
      return;
    }
    const nextList = res.assets ?? assets.filter((a) => a.id !== draft.id);
    setAssets(nextList);
    applyLiveMapAssets(nextList, res.version);
    if (nextList[0]) selectAsset(nextList[0]);
    pushToast('ok', `Đã xóa Asset "${draft.name.vi}".`);
  };

  const handleDownloadTemplate = async (presetKey: string, filename: string) => {
    const ok = await downloadAdminGltfTemplate(presetKey, filename);
    if (ok) pushToast('ok', `Đã tải file mẫu ${filename} (mở trực tiếp trong Blender).`);
    else pushToast('err', 'Không thể tải file .gltf mẫu.');
  };

  const detectedAnimations = useMemo(() => {
    const fromMeta = draft.modelMeta?.animations ?? [];
    const fromPreview = previewStats?.animations ?? [];
    const map = new Map<string, number>();
    for (const a of fromMeta) if (a.name) map.set(a.name, a.durationSec);
    for (const a of fromPreview) if (a.name && !map.has(a.name)) map.set(a.name, a.durationSec);
    return Array.from(map.entries()).map(([name, durationSec]) => ({ name, durationSec }));
  }, [draft.modelMeta?.animations, previewStats?.animations]);

  const proceduralPreviewAnims = useMemo(
    () =>
      getProceduralAnimationsForMapAsset(
        draft.behaviorType,
        previewStats?.nodeNames ?? draft.modelMeta?.nodeNames ?? []
      ),
    [draft.behaviorType, previewStats?.nodeNames, draft.modelMeta?.nodeNames]
  );

  // Sync default preview animation & speed when switching asset or model URL
  useEffect(() => {
    const glbClips = previewStats?.animations ?? [];
    if (draft.animation.mode === 'NONE' && glbClips.length === 0) {
      setSelectedPreviewAnim({ source: 'NONE', id: '' });
    } else if (glbClips.length > 0) {
      const pref = draft.animation.idleClip && glbClips.find((c) => c.name === draft.animation.idleClip);
      setSelectedPreviewAnim({ source: 'GLB', id: pref ? pref.name : glbClips[0].name });
    } else if (draft.animation.mode === 'SHADER_SWAY') {
      setSelectedPreviewAnim({ source: 'PROCEDURAL', id: 'FOLIAGE_SWAY' });
    } else if (proceduralPreviewAnims.length > 0) {
      setSelectedPreviewAnim({ source: 'PROCEDURAL', id: proceduralPreviewAnims[0].id });
    } else {
      setSelectedPreviewAnim({ source: 'NONE', id: '' });
    }
    setPreviewAnimPlaying(true);
    setPreviewAnimSpeed(draft.animation.animSpeed || 1.0);
    setShowPlayerVfxOnPreview(false);
  }, [draft.id, draft.modelUrl, draft.defaultModelPath, draft.behaviorType, previewStats?.animations?.length]);

  const activeBehaviorMeta = ASSET_BEHAVIOR_META[draft.behaviorType];
  const bc = draft.behaviorConfig || {};
  const setBc = (key: string, val: unknown) =>
    setDraft((p) => ({ ...p, behaviorConfig: { ...(p.behaviorConfig || {}), [key]: val } }));

  const liveAssetVfx = (bc.assetVfx as Partial<AssetAmbientVfxConfig> | undefined) ?? null;
  const livePlayerVfx = (bc.playerEffect as Partial<PlayerInteractionEffectConfig> | undefined) ?? null;
  const liveLightPreview =
    draft.behaviorType === 'LIGHT_BEACON' || draft.behaviorType === 'HEAL_REST' || draft.behaviorType === 'SHOP_FORGE'
      ? {
          color: String(bc.lightColor || (draft.behaviorType === 'HEAL_REST' ? '#34d399' : '#ffaa44')),
          intensity: Number(bc.lightIntensity ?? 1.8),
          distance: Number(bc.lightDistance ?? 14),
        }
      : null;
  const rawTriggerR = Number(bc.triggerRadius ?? 0);
  const rawInteractR = Number(bc.interactRadius ?? 0);
  const liveRadiusPreview =
    rawTriggerR > 0
      ? { radius: rawTriggerR * (draft.transform.defaultScale || 1), color: activeBehaviorMeta.badgeColor }
      : rawInteractR > 0
        ? { radius: rawInteractR, color: activeBehaviorMeta.badgeColor }
        : null;

  return (
    <div className="space-y-3">
      {/* Expandable .gltf Templates Download Drawer (only when toggled) */}
      {showTemplatesPanel && (
        <div className="rounded-2xl border border-cyan-500/40 bg-cyan-950/25 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-cyan-200">
                Bộ File .gltf Chuẩn (PropRig — 1 unit = 1m, +Z hướng trước, Y = 0 mặt đất)
              </h3>
              <p className="text-[11px] text-stone-300">
                Mở trong Blender (<code className="text-cyan-200">Import → glTF 2.0</code>), dựng model & giữ tên animation track, rồi xuất <code className="text-amber-200">.glb</code> để tải lên.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTemplatesPanel(false)}
              className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-bold text-stone-300 hover:text-white shrink-0"
            >
              Đóng
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {Object.entries(templates).map(([key, tpl]) => (
              <div
                key={key}
                className="rounded-xl border border-stone-700/80 bg-stone-950/75 p-2.5 flex flex-col justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-amber-200">{tpl.label.vi}</div>
                  <p className="text-[11px] text-stone-400 leading-snug">{tpl.desc.vi}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate(key, tpl.filename)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 px-2.5 py-1.5 text-[11px] font-bold text-cyan-100 hover:bg-cyan-500/30"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải {tpl.filename}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main 3-Pane Studio Cockpit (Pinned 3D Viewport + Independent Scrollable List & Tabbed Inspector) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:h-[calc(100dvh-118px)] lg:min-h-[540px]">
        {/* PANE 1 (LEFT): Compact Asset List + Storage Stats */}
        <aside className="lg:col-span-3 flex flex-col min-h-0 rounded-2xl border border-stone-800 bg-stone-900/80 p-2.5 gap-2">
          <div className="flex items-center justify-between gap-1.5">
            <h2 className="text-xs font-black text-amber-300 flex items-center gap-1.5 truncate">
              <Layers className="w-3.5 h-3.5 shrink-0" />
              Kho Asset ({assets.length})
            </h2>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowTemplatesPanel((v) => !v)}
                title="Tải file .gltf mẫu cho Blender"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                  showTemplatesPanel
                    ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                    : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
                }`}
              >
                <Download className="w-3 h-3" />
                Mẫu
              </button>
              <button
                type="button"
                onClick={handleCreateNew}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-500/20 px-2 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/30"
              >
                <Plus className="w-3 h-3" />
                Mới
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, slug hoặc tag..."
              className="w-full rounded-lg border border-stone-700 bg-stone-950 pl-8 pr-2.5 py-1.5 text-xs text-stone-100 outline-none focus:border-amber-400"
            />
          </div>

          <select
            value={behaviorFilter}
            onChange={(e) => setBehaviorFilter(e.target.value as AssetBehaviorType | 'ALL')}
            className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-[11px] text-stone-200 outline-none focus:border-amber-400"
          >
            <option value="ALL">Tất cả 12 loại hành vi ({assets.length})</option>
            {ASSET_BEHAVIOR_LIST.map((bt) => {
              const count = assets.filter((a) => a.behaviorType === bt).length;
              return (
                <option key={bt} value={bt}>
                  {ASSET_BEHAVIOR_META[bt].name.vi} ({count})
                </option>
              );
            })}
          </select>

          <div className="flex-1 min-h-0 max-h-[240px] lg:max-h-none overflow-y-auto space-y-1 pr-0.5">
            {loading && (
              <div className="py-8 text-center text-xs text-stone-400">Đang tải Kho Asset...</div>
            )}
            {!loading && filteredAssets.length === 0 && (
              <div className="py-8 text-center text-xs text-stone-400">
                Không tìm thấy asset phù hợp.
              </div>
            )}
            {filteredAssets.map((a) => {
              const bMeta = ASSET_BEHAVIOR_META[a.behaviorType];
              const active = a.id === selectedId && !isNewUnsaved;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => selectAsset(a)}
                  className={`w-full text-left rounded-xl border px-2.5 py-2 transition ${
                    active
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-stone-800/90 bg-stone-950/60 hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-stone-100 truncate">{a.name.vi}</span>
                    <span
                      className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-stone-950"
                      style={{ backgroundColor: bMeta.badgeColor }}
                    >
                      {bMeta.name.vi.split('/')[0].trim()}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] text-stone-400">
                    <span className="font-mono truncate">{a.slug}</span>
                    <span className="shrink-0 ml-1">
                      {a.blobSha256 ? 'GLB' : 'Gốc'}
                      {(a.modelMeta?.animations?.length || 0) > 0 &&
                        ` • ${a.modelMeta.animations.length}a`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Compact Storage Footer (cleanup moved to dedicated Kho Lưu Trữ tab) */}
          <div className="pt-2 border-t border-stone-800 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 text-stone-300 min-w-0">
              <HardDrive className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="font-mono text-amber-200 truncate">{formatBytes(storage.totalBytes)}</span>
              <span className="text-stone-500">({storage.totalBlobs} file)</span>
            </div>
          </div>
        </aside>

        {/* PANE 2 (CENTER): Pinned 3D Viewport — ALWAYS IN VIEW */}
        <section className="lg:col-span-5 flex flex-col min-h-0 rounded-2xl border border-stone-800 bg-stone-900/80 p-3 gap-2.5 sticky top-[48px] z-20 lg:static">
          {/* Asset Header + Always-Reachable Save Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Box className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-sm font-black text-stone-100 truncate">
                {isNewUnsaved ? 'Tạo Asset Mới (chưa lưu)' : draft.name.vi}
              </span>
              {draft.isBuiltin && (
                <span className="shrink-0 rounded-full bg-stone-800 px-2 py-0.5 text-[10px] font-semibold text-stone-300">
                  Gốc
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleDuplicate}
                title="Nhân bản Asset"
                className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-[11px] font-semibold text-stone-200 hover:border-amber-400/60"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nhân bản</span>
              </button>
              {!draft.isBuiltin && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Đang lưu...' : 'Lưu Asset'}
              </button>
            </div>
          </div>

          {/* Live 3D Stage stretching cleanly */}
          <GlbPreview3D
            url={draft.modelUrl || draft.defaultModelPath}
            scale={draft.transform.defaultScale}
            offsetY={draft.transform.offsetY}
            rotationYDeg={draft.transform.rotationYDeg}
            label={`${draft.name.vi} (${draft.blobSha256 ? 'Custom .glb' : draft.defaultModelPath})`}
            preferredClipName={selectedPreviewAnim.source === 'GLB' ? selectedPreviewAnim.id : ''}
            proceduralAnimId={selectedPreviewAnim.source === 'PROCEDURAL' ? selectedPreviewAnim.id : null}
            isPlayingOverride={previewAnimPlaying}
            animSpeed={previewAnimSpeed}
            assetVfx={liveAssetVfx}
            playerVfx={showPlayerVfxOnPreview ? livePlayerVfx : null}
            lightPreview={liveLightPreview}
            radiusPreview={liveRadiusPreview}
            hideBottomAnimBar
            className="h-[220px] sm:h-[260px] lg:h-auto lg:flex-1 lg:min-h-[260px]"
            onStats={setPreviewStats}
          />

          {/* Compact Animation Controls Dock */}
          <ModelAnimationListPanel
            compact
            glbClips={previewStats?.animations ?? []}
            proceduralAnims={proceduralPreviewAnims}
            selected={selectedPreviewAnim}
            onSelect={(next) => {
              setSelectedPreviewAnim(next);
              if (next.source !== 'NONE') setPreviewAnimPlaying(true);
            }}
            isPlaying={previewAnimPlaying}
            onTogglePlaying={() => setPreviewAnimPlaying((p) => !p)}
            speed={previewAnimSpeed}
            onSpeedChange={(spd) => {
              setPreviewAnimSpeed(spd);
              setDraft((p) => ({ ...p, animation: { ...p.animation, animSpeed: spd } }));
            }}
          />

          {/* Compact Mesh Stats + Quick Upload Shortcut */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-stone-950/75 border border-stone-800 rounded-xl px-2.5 py-1.5">
            <div className="flex items-center gap-2.5 text-stone-300 font-mono">
              <span>
                Meshes: <strong className="text-amber-200">{previewStats?.meshCount ?? draft.modelMeta.meshCount}</strong>
              </span>
              <span>
                Tris:{' '}
                <strong className="text-amber-200">
                  {(previewStats?.triangleCount ?? draft.modelMeta.triangleCount).toLocaleString()}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Film className="w-3 h-3 text-cyan-300" />
                <strong className="text-cyan-200">{detectedAnimations.length}</strong>
              </span>
            </div>
            <label className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-200 cursor-pointer hover:bg-amber-500/20">
              <Upload className="w-3 h-3" />
              {uploading ? 'Đang tải...' : 'Đổi .glb'}
              <input
                type="file"
                accept=".glb"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>
        </section>

        {/* PANE 3 (RIGHT): Tabbed Compact Parameter Inspector (Independent Scroll) */}
        <section className="lg:col-span-4 flex flex-col min-h-0 rounded-2xl border border-stone-800 bg-stone-900/80 overflow-hidden">
          {/* 5 Segmented Sub-Tabs */}
          <div className="flex items-center gap-1 p-1.5 border-b border-stone-800 bg-stone-950/80 overflow-x-auto whitespace-nowrap shrink-0">
            {(
              [
                ['TRANSFORM', '3D & Scale'],
                ['ANIM_VFX', 'Anim & VFX'],
                ['BEHAVIOR', 'Hành vi'],
                ['GENERAL', 'Chung'],
                ['PHYSICS', 'Vật lý'],
              ] as const
            ).map(([tabKey, tabLabel]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setInspectorTab(tabKey)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition shrink-0 ${
                  inspectorTab === tabKey
                    ? 'bg-amber-500 text-stone-950 shadow'
                    : 'text-stone-400 hover:text-stone-100 hover:bg-stone-800/70'
                }`}
              >
                {tabLabel}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* TAB GENERAL: Identity, Bilingual Info & Model Source */}
          {inspectorTab === 'GENERAL' && (
          <div className="space-y-3">
            {/* Upload .glb & Model Source */}
            <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-2.5 space-y-2">
              <label className="text-[11px] font-semibold text-stone-200 block">
                Nguồn Model 3D (.glb tối đa 5MB)
              </label>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-amber-400/60 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 cursor-pointer hover:bg-amber-500/20">
                <Upload className="w-4 h-4" />
                {uploading ? 'Đang phân tích & tải lên...' : 'Chọn file .glb từ máy tính'}
                <input
                  type="file"
                  accept=".glb"
                  onChange={handleFileUpload}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
              <select
                value={draft.blobSha256 ? '__CUSTOM__' : draft.defaultModelPath}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__CUSTOM__') return;
                  setDraft((p) => ({
                    ...p,
                    blobSha256: null,
                    defaultModelPath: val,
                    modelUrl: val,
                  }));
                }}
                className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-200 outline-none focus:border-amber-400"
              >
                {draft.blobSha256 && (
                  <option value="__CUSTOM__">
                    Đang dùng .glb tải lên ({draft.modelMeta?.filename || draft.blobSha256.slice(0, 10)})
                  </option>
                )}
                {BUILTIN_MODEL_PATHS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <FieldHelpLabel label="Mã Slug (ID)" helpKey="slug" />
                <input
                  type="text"
                  value={draft.slug}
                  disabled={!isNewUnsaved}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
                    }))
                  }
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs font-mono text-stone-100 disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Thẻ phân loại (Tags)" helpKey="description" />
                <input
                  type="text"
                  value={draft.tags.join(', ')}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      tags: e.target.value
                        .split(',')
                        .map((s) => s.trim().toLowerCase())
                        .filter(Boolean),
                    }))
                  }
                  placeholder="forest, magic, interact..."
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Tên hiển thị (VI)" helpKey="name" />
                <input
                  type="text"
                  value={draft.name.vi}
                  onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, vi: e.target.value } }))}
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Display Name (EN)" helpKey="name" />
                <input
                  type="text"
                  value={draft.name.en}
                  onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, en: e.target.value } }))}
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <FieldHelpLabel label="Mô tả (Tiếng Việt)" helpKey="description" />
                <textarea
                  rows={2}
                  value={draft.description.vi}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, description: { ...p.description, vi: e.target.value } }))
                  }
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <FieldHelpLabel label="Description (English)" helpKey="description" />
                <textarea
                  rows={2}
                  value={draft.description.en}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, description: { ...p.description, en: e.target.value } }))
                  }
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                />
              </div>
            </div>
          </div>
          )}

          {/* TAB BEHAVIOR: Behavior Type + Collapsible Info Card + Behavior Config */}
          {inspectorTab === 'BEHAVIOR' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <FieldHelpLabel label="Loại Hành Vi (12 loại Data-Driven)" helpKey="behaviorType" />
              <select
                value={draft.behaviorType}
                onChange={(e) => handleBehaviorTypeChange(e.target.value as AssetBehaviorType)}
                className="w-full rounded-xl border border-amber-500/50 bg-stone-950 px-2.5 py-2 text-xs font-bold text-amber-200 outline-none"
              >
                {ASSET_BEHAVIOR_LIST.map((bt) => (
                  <option key={bt} value={bt}>
                    {ASSET_BEHAVIOR_META[bt].name.vi} ({bt})
                  </option>
                ))}
              </select>
            </div>

            {/* Compact Collapsible Behavior Info Card */}
            <div
              className="rounded-xl border p-2.5 space-y-2 text-xs"
              style={{
                borderColor: `${activeBehaviorMeta.badgeColor}66`,
                backgroundColor: `${activeBehaviorMeta.badgeColor}14`,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowBehaviorGuide((v) => !v)}
                  className="inline-flex items-center gap-1.5 font-bold text-stone-100 text-left"
                >
                  <Info className="w-3.5 h-3.5 shrink-0" style={{ color: activeBehaviorMeta.badgeColor }} />
                  <span className="text-[11px]">{activeBehaviorMeta.name.vi}</span>
                  <span className="text-[10px] text-amber-300 underline ml-1">
                    {showBehaviorGuide ? 'Thu gọn' : 'Chi tiết'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={applyRecommendedForBehavior}
                  className="rounded-lg border border-stone-600 bg-stone-950/80 px-2 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-400"
                >
                  Áp dụng gợi ý
                </button>
              </div>
              {showBehaviorGuide && (
                <div className="text-[11px] text-stone-200 leading-relaxed space-y-1 pt-1 border-t border-stone-700/50">
                  <div>
                    <span className="font-semibold text-amber-300">Kích hoạt: </span>
                    {activeBehaviorMeta.triggerMechanism.vi}
                  </div>
                  <div>
                    <span className="font-semibold text-emerald-300">Tác động: </span>
                    {activeBehaviorMeta.gameplayImpact.vi}
                  </div>
                  <div>
                    <span className="font-semibold text-cyan-300">Ví dụ: </span>
                    {activeBehaviorMeta.examples.vi}
                  </div>
                  <div className="text-[10px] text-stone-400">
                    Gợi ý: <code className="text-stone-200">{activeBehaviorMeta.recommendedCollider}</code> •{' '}
                    <code className="text-stone-200">{activeBehaviorMeta.recommendedAnimationMode}</code>
                  </div>
                </div>
              )}
            </div>

            {/* Dynamic Behavior-Specific Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
              {draft.behaviorType === 'STEALTH_HIDE' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính ẩn thân (m)" helpKey="triggerRadius" />
                    <AdminNumericInput
                      value={Number(bc.triggerRadius ?? 1.85)}
                      min={0.5}
                      max={12}
                      step={0.1}
                      onChange={(v) => setBc('triggerRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Khoảng cách bị lộ (m)" helpKey="revealDistance" />
                    <AdminNumericInput
                      value={Number(bc.revealDistance ?? 2.6)}
                      min={0.8}
                      max={10}
                      step={0.1}
                      onChange={(v) => setBc('revealDistance', v)}
                    />
                  </div>
                </>
              )}

              {draft.behaviorType === 'SLOW_ZONE' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính vùng làm chậm (m)" helpKey="triggerRadius" />
                    <AdminNumericInput
                      value={Number(bc.triggerRadius ?? 1.45)}
                      min={0.5}
                      max={12}
                      step={0.1}
                      onChange={(v) => setBc('triggerRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Hệ số tốc độ (0.15 – 0.95)" helpKey="slowMultiplier" />
                    <AdminNumericInput
                      value={Number(bc.slowMultiplier ?? 0.55)}
                      min={0.15}
                      max={0.95}
                      step={0.05}
                      onChange={(v) => setBc('slowMultiplier', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Sát thương độc/giây (tùy chọn)" helpKey="damagePerTick" />
                    <AdminNumericInput
                      value={Number(bc.dotDamagePerSec ?? 0)}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(v) => setBc('dotDamagePerSec', v)}
                    />
                  </div>
                </>
              )}

              {(draft.behaviorType === 'SHOP_FORGE' || draft.behaviorType === 'PORTAL_WAYPOINT') && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính tương tác [E] (m)" helpKey="interactRadius" />
                    <AdminNumericInput
                      value={Number(bc.interactRadius ?? 3.2)}
                      min={1.2}
                      max={10}
                      step={0.2}
                      onChange={(v) => setBc('interactRadius', v)}
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <FieldHelpLabel label="Nhãn nút [E] (Tiếng Việt)" helpKey="interactRadius" showInlineHint={false} />
                    <input
                      type="text"
                      value={String((bc.promptLabel as { vi?: string })?.vi ?? '')}
                      onChange={(e) =>
                        setBc('promptLabel', {
                          vi: e.target.value,
                          en: (bc.promptLabel as { en?: string })?.en || draft.name.en,
                        })
                      }
                      placeholder="Mở Bàn Rèn / Cửa Hàng..."
                      className="w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
                    />
                  </div>
                  {draft.behaviorType === 'SHOP_FORGE' && (
                    <div className="space-y-1.5 sm:col-span-3 pt-1 border-t border-stone-800">
                      <FieldHelpLabel
                        label="Chức năng hoạt động của Trạm này (có thể chọn 1 hoặc nhiều)"
                        helpKey="mapAssetStationServices"
                      />
                      <div className="flex flex-wrap gap-3">
                        {(
                          [
                            { id: 'SHOP', label: 'Mua bán Vật Phẩm & Vũ Khí' },
                            { id: 'EXCHANGE', label: 'Đổi Ma Thạch → Tiền Tệ' },
                            { id: 'FORGE', label: 'Cường Hóa & Sửa Độ Bền' },
                            { id: 'REPAIR', label: 'Sửa Độ Bền Trang Bị' },
                          ] as const
                        ).map((svc) => {
                          const currentServices = Array.isArray(bc.stationServices)
                            ? (bc.stationServices as string[])
                            : ['SHOP', 'EXCHANGE', 'FORGE'];
                          const checked = currentServices.includes(svc.id);
                          return (
                            <label
                              key={svc.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? Array.from(new Set([...currentServices, svc.id]))
                                    : currentServices.filter((x) => x !== svc.id);
                                  setBc('stationServices', next.length > 0 ? next : [svc.id]);
                                }}
                              />
                              {svc.label}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {draft.behaviorType === 'SPEED_BOOST' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính kích hoạt (m)" helpKey="triggerRadius" />
                    <AdminNumericInput
                      value={Number(bc.triggerRadius ?? 2.6)}
                      min={0.8}
                      max={10}
                      step={0.2}
                      onChange={(v) => setBc('triggerRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Hệ số tăng tốc" helpKey="boostMultiplier" />
                    <AdminNumericInput
                      value={Number(bc.boostMultiplier ?? 1.45)}
                      min={1.1}
                      max={2.5}
                      step={0.05}
                      onChange={(v) => setBc('boostMultiplier', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Thời gian hiệu lực (s)" helpKey="boostMultiplier" showInlineHint={false} />
                    <AdminNumericInput
                      value={Number(bc.boostDurationSec ?? 6)}
                      min={1}
                      max={60}
                      step={1}
                      onChange={(v) => setBc('boostDurationSec', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Thời gian hồi (s)" helpKey="respawnSec" showInlineHint={false} />
                    <AdminNumericInput
                      value={Number(bc.cooldownSec ?? 18)}
                      min={1}
                      max={180}
                      step={1}
                      onChange={(v) => setBc('cooldownSec', v)}
                    />
                  </div>
                </>
              )}

              {draft.behaviorType === 'HEAL_REST' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính hồi máu (m)" helpKey="triggerRadius" />
                    <AdminNumericInput
                      value={Number(bc.triggerRadius ?? 3.4)}
                      min={1}
                      max={12}
                      step={0.2}
                      onChange={(v) => setBc('triggerRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Lượng HP hồi / giây" helpKey="healPerSec" />
                    <AdminNumericInput
                      value={Number(bc.healPerSec ?? 8)}
                      min={1}
                      max={200}
                      step={1}
                      onChange={(v) => setBc('healPerSec', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Màu ánh sáng" helpKey="healPerSec" showInlineHint={false} />
                    <input
                      type="color"
                      value={String(bc.lightColor || '#34d399')}
                      onChange={(e) => setBc('lightColor', e.target.value)}
                      className="h-8 w-full rounded-lg border border-stone-700 bg-stone-950 p-0.5"
                    />
                  </div>
                </>
              )}

              {draft.behaviorType === 'DAMAGE_HAZARD' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính nguy hiểm (m)" helpKey="triggerRadius" />
                    <AdminNumericInput
                      value={Number(bc.triggerRadius ?? 1.8)}
                      min={0.5}
                      max={12}
                      step={0.1}
                      onChange={(v) => setBc('triggerRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Sát thương mỗi nhịp" helpKey="damagePerTick" />
                    <AdminNumericInput
                      value={Number(bc.damagePerTick ?? 6)}
                      min={1}
                      max={200}
                      step={1}
                      onChange={(v) => setBc('damagePerTick', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Chu kỳ nhịp (giây)" helpKey="damagePerTick" showInlineHint={false} />
                    <AdminNumericInput
                      value={Number(bc.tickIntervalSec ?? 1.0)}
                      min={0.25}
                      max={10}
                      step={0.1}
                      onChange={(v) => setBc('tickIntervalSec', v)}
                    />
                  </div>
                </>
              )}

              {draft.behaviorType === 'BOUNCE_PAD' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính bệ bật (m)" helpKey="triggerRadius" />
                    <AdminNumericInput
                      value={Number(bc.triggerRadius ?? 1.5)}
                      min={0.5}
                      max={8}
                      step={0.1}
                      onChange={(v) => setBc('triggerRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Lực đẩy bật (m/s)" helpKey="impulseForce" />
                    <AdminNumericInput
                      value={Number(bc.impulseForce ?? 18)}
                      min={5}
                      max={45}
                      step={1}
                      onChange={(v) => setBc('impulseForce', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Hồi chiêu bệ (s)" helpKey="respawnSec" showInlineHint={false} />
                    <AdminNumericInput
                      value={Number(bc.cooldownSec ?? 1.5)}
                      min={0.5}
                      max={30}
                      step={0.5}
                      onChange={(v) => setBc('cooldownSec', v)}
                    />
                  </div>
                </>
              )}

              {draft.behaviorType === 'RESOURCE_NODE' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính thu hoạch [E] (m)" helpKey="interactRadius" />
                    <AdminNumericInput
                      value={Number(bc.interactRadius ?? 2.5)}
                      min={1.2}
                      max={8}
                      step={0.2}
                      onChange={(v) => setBc('interactRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Vàng thưởng" helpKey="goldReward" />
                    <AdminNumericInput
                      value={Number(bc.goldReward ?? 25)}
                      min={0}
                      max={5000}
                      step={5}
                      onChange={(v) => setBc('goldReward', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="XP thưởng" helpKey="goldReward" showInlineHint={false} />
                    <AdminNumericInput
                      value={Number(bc.xpReward ?? 15)}
                      min={0}
                      max={5000}
                      step={5}
                      onChange={(v) => setBc('xpReward', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Thời gian hồi sinh (s)" helpKey="respawnSec" />
                    <AdminNumericInput
                      value={Number(bc.respawnSec ?? 45)}
                      min={5}
                      max={600}
                      step={5}
                      onChange={(v) => setBc('respawnSec', v)}
                    />
                  </div>
                </>
              )}

              {draft.behaviorType === 'EXPLOSIVE_BARREL' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính nổ AoE (m)" helpKey="triggerRadius" />
                    <AdminNumericInput
                      value={Number(bc.explosionRadius ?? 5.5)}
                      min={1.5}
                      max={18}
                      step={0.5}
                      onChange={(v) => setBc('explosionRadius', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Sát thương nổ" helpKey="damagePerTick" />
                    <AdminNumericInput
                      value={Number(bc.explosionDamage ?? 35)}
                      min={5}
                      max={500}
                      step={5}
                      onChange={(v) => setBc('explosionDamage', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Thời gian hồi sinh (s)" helpKey="respawnSec" />
                    <AdminNumericInput
                      value={Number(bc.respawnSec ?? 30)}
                      min={5}
                      max={300}
                      step={5}
                      onChange={(v) => setBc('respawnSec', v)}
                    />
                  </div>
                </>
              )}

              {draft.behaviorType === 'LIGHT_BEACON' && (
                <>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Màu ánh sáng" helpKey="healPerSec" showInlineHint={false} />
                    <input
                      type="color"
                      value={String(bc.lightColor || '#ffaa44')}
                      onChange={(e) => setBc('lightColor', e.target.value)}
                      className="h-8 w-full rounded-lg border border-stone-700 bg-stone-950 p-0.5"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Cường độ sáng" helpKey="defaultScale" showInlineHint={false} />
                    <AdminNumericInput
                      value={Number(bc.lightIntensity ?? 2.6)}
                      min={0.2}
                      max={8}
                      step={0.2}
                      onChange={(v) => setBc('lightIntensity', v)}
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tầm chiếu sáng (m)" helpKey="triggerRadius" showInlineHint={false} />
                    <AdminNumericInput
                      value={Number(bc.lightDistance ?? 14)}
                      min={3}
                      max={40}
                      step={1}
                      onChange={(v) => setBc('lightDistance', v)}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
          )}

          {/* TAB TRANSFORM: Live Sliders + Transform & Visuals */}
          {inspectorTab === 'TRANSFORM' && (
          <div className="space-y-3">
            {/* Instant Live Sliders (Drag -> observe 3D model immediately on the left) */}
            <div className="rounded-xl border border-stone-800 bg-stone-950/65 p-3 space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <FieldHelpLabel label="Tỉ lệ gốc (Scale)" helpKey="defaultScale" />
                  <span className="font-mono text-xs font-bold text-amber-300">{draft.transform.defaultScale.toFixed(2)}×</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0.1}
                    max={4.0}
                    step={0.05}
                    value={Math.min(4, Math.max(0.1, draft.transform.defaultScale))}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, transform: { ...p.transform, defaultScale: Number(e.target.value) } }))
                    }
                    className="flex-1 accent-amber-400"
                  />
                  <div className="w-20">
                    <AdminNumericInput
                      value={draft.transform.defaultScale}
                      min={0.05}
                      max={10}
                      step={0.05}
                      onChange={(v) =>
                        setDraft((p) => ({ ...p, transform: { ...p.transform, defaultScale: v } }))
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <FieldHelpLabel label="Độ cao Offset Y (m)" helpKey="offsetY" />
                  <span className="font-mono text-xs font-bold text-amber-300">{draft.transform.offsetY.toFixed(2)}m</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-2.5}
                    max={3.5}
                    step={0.05}
                    value={Math.min(3.5, Math.max(-2.5, draft.transform.offsetY))}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, transform: { ...p.transform, offsetY: Number(e.target.value) } }))
                    }
                    className="flex-1 accent-amber-400"
                  />
                  <div className="w-20">
                    <AdminNumericInput
                      value={draft.transform.offsetY}
                      min={-5}
                      max={10}
                      step={0.05}
                      onChange={(v) =>
                        setDraft((p) => ({ ...p, transform: { ...p.transform, offsetY: v } }))
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <FieldHelpLabel label="Góc xoay Y (°)" helpKey="rotationY" />
                  <span className="font-mono text-xs font-bold text-amber-300">{draft.transform.rotationYDeg}°</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={Math.min(180, Math.max(-180, draft.transform.rotationYDeg))}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, transform: { ...p.transform, rotationYDeg: Number(e.target.value) } }))
                    }
                    className="flex-1 accent-amber-400"
                  />
                  <div className="w-20">
                    <AdminNumericInput
                      value={draft.transform.rotationYDeg}
                      min={-180}
                      max={180}
                      step={5}
                      onChange={(v) =>
                        setDraft((p) => ({ ...p, transform: { ...p.transform, rotationYDeg: v } }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <FieldHelpLabel label="Scale Min" helpKey="scaleRange" />
                <AdminNumericInput
                  value={draft.transform.scaleMin}
                  min={0.1}
                  max={8}
                  step={0.05}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      transform: {
                        ...p.transform,
                        scaleMin: v,
                        scaleMax: Math.max(v, p.transform.scaleMax),
                      },
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Scale Max" helpKey="scaleRange" />
                <AdminNumericInput
                  value={draft.transform.scaleMax}
                  min={draft.transform.scaleMin}
                  max={8}
                  step={0.05}
                  onChange={(v) =>
                    setDraft((p) => ({ ...p, transform: { ...p.transform, scaleMax: v } }))
                  }
                />
              </div>
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-950/50 p-2.5 flex flex-col gap-2 text-xs text-stone-200">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.transform.foliageTintable}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      transform: { ...p.transform, foliageTintable: e.target.checked },
                    }))
                  }
                  className="accent-amber-400"
                />
                <FieldHelpLabel label="Nhuộm màu theo Biome" helpKey="mapAssetFoliageTintable" />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.transform.randomRotationY}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      transform: { ...p.transform, randomRotationY: e.target.checked },
                    }))
                  }
                  className="accent-amber-400"
                />
                <FieldHelpLabel label="Xoay ngẫu nhiên 360° khi sinh trên map" helpKey="mapAssetRandomRotationY" />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.transform.castShadow}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      transform: { ...p.transform, castShadow: e.target.checked },
                    }))
                  }
                  className="accent-amber-400"
                />
                <FieldHelpLabel label="Đổ bóng 3D (Cast Shadow)" helpKey="mapAssetCastShadow" />
              </div>
            </div>
          </div>
          )}

          {/* TAB ANIM_VFX: Animation Binding + Asset & Player VFX */}
          {inspectorTab === 'ANIM_VFX' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <FieldHelpLabel label="Chế độ Hoạt ảnh" helpKey="animationMode" />
                <select
                  value={draft.animation.mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as AssetAnimationMode;
                    setDraft((p) => ({
                      ...p,
                      animation: { ...p.animation, mode: nextMode },
                    }));
                    const glbClips = previewStats?.animations ?? [];
                    if (nextMode === 'NONE') {
                      setSelectedPreviewAnim({ source: 'NONE', id: '' });
                    } else if (nextMode === 'SHADER_SWAY') {
                      setSelectedPreviewAnim({ source: 'PROCEDURAL', id: 'FOLIAGE_SWAY' });
                      setPreviewAnimPlaying(true);
                    } else if (nextMode === 'POOLED_TRIGGER') {
                      const trig =
                        (draft.animation.triggerClip && glbClips.find((c) => c.name === draft.animation.triggerClip)) ||
                        (draft.animation.interactClip && glbClips.find((c) => c.name === draft.animation.interactClip));
                      if (trig) {
                        setSelectedPreviewAnim({ source: 'GLB', id: trig.name });
                      } else {
                        setSelectedPreviewAnim({ source: 'PROCEDURAL', id: 'PROP_TRIGGER_BOUNCE' });
                      }
                      setPreviewAnimPlaying(true);
                    } else if (nextMode === 'GLB_CLIP_LOOP') {
                      const idle = draft.animation.idleClip && glbClips.find((c) => c.name === draft.animation.idleClip);
                      if (idle) {
                        setSelectedPreviewAnim({ source: 'GLB', id: idle.name });
                      } else if (glbClips.length > 0) {
                        setSelectedPreviewAnim({ source: 'GLB', id: glbClips[0].name });
                      } else if (proceduralPreviewAnims.length > 0) {
                        setSelectedPreviewAnim({ source: 'PROCEDURAL', id: proceduralPreviewAnims[0].id });
                      }
                      setPreviewAnimPlaying(true);
                    }
                  }}
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
                >
                  {ANIMATION_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Tốc độ phát (animSpeed)" helpKey="animationClips" showInlineHint={false} />
                <AdminNumericInput
                  value={draft.animation.animSpeed}
                  min={0.1}
                  max={4}
                  step={0.1}
                  onChange={(v) => {
                    setDraft((p) => ({ ...p, animation: { ...p.animation, animSpeed: v } }));
                    setPreviewAnimSpeed(v);
                  }}
                />
              </div>

              {(
                [
                  ['idleClip', 'Clip đứng yên (idleClip)'],
                  ['triggerClip', 'Clip kích hoạt (triggerClip)'],
                  ['interactClip', 'Clip tương tác [E] (interactClip)'],
                ] as const
              ).map(([field, label]) => (
                <div key={field} className="space-y-1">
                  <FieldHelpLabel label={label} helpKey="animationClips" showInlineHint={field === 'idleClip'} />
                  {detectedAnimations.length > 0 ? (
                    <select
                      value={draft.animation[field]}
                      onChange={(e) => {
                        const clipName = e.target.value;
                        setDraft((p) => ({
                          ...p,
                          animation: { ...p.animation, [field]: clipName },
                        }));
                        if (clipName) {
                          setSelectedPreviewAnim({ source: 'GLB', id: clipName });
                          setPreviewAnimPlaying(true);
                        }
                      }}
                      className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-cyan-200"
                    >
                      <option value="">— Không gán clip —</option>
                      {detectedAnimations.map((a) => (
                        <option key={a.name} value={a.name}>
                          {a.name} ({a.durationSec}s)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={draft.animation[field]}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          animation: { ...p.animation, [field]: e.target.value },
                        }))
                      }
                      placeholder="Tên clip (nếu có trong .glb)..."
                      className="w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
                    />
                  )}
                </div>
              ))}
            </div>

            {/* Sub-panel 4B: Asset Ambient Self-VFX */}
            {(() => {
              const av = (bc.assetVfx as Partial<AssetAmbientVfxConfig> | undefined) || buildDefaultAssetVfx('NONE');
              const avPreset: AssetAmbientVfxPreset = ASSET_AMBIENT_VFX_PRESETS.includes(av.preset as AssetAmbientVfxPreset)
                ? (av.preset as AssetAmbientVfxPreset)
                : 'NONE';
              const avMeta = ASSET_AMBIENT_VFX_META[avPreset] || ASSET_AMBIENT_VFX_META.NONE;
              const updateAv = (patch: Partial<AssetAmbientVfxConfig>) => {
                setBc('assetVfx', {
                  preset: avPreset,
                  color: av.color || avMeta.defaultColor,
                  intensity: Number(av.intensity ?? 1.0),
                  speed: Number(av.speed ?? 1.0),
                  radius: Number(av.radius ?? 1.4),
                  ...patch,
                });
              };
              return (
                <div className="mt-3 pt-3 border-t border-stone-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <FieldHelpLabel label="Hiệu ứng tự thân Asset (Hạt / Vòng sáng quanh vật thể)" helpKey="assetVfx" />
                    {avPreset !== 'NONE' && (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border border-stone-700 bg-stone-950 px-2.5 py-0.5 text-[10px] font-bold text-stone-200"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: av.color || avMeta.defaultColor }}
                        />
                        {avPreset}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-2 space-y-1">
                      <label className="text-[11px] font-semibold text-stone-300">Kiểu hạt tự thân</label>
                      <select
                        value={avPreset}
                        onChange={(e) => {
                          const nextPreset = e.target.value as AssetAmbientVfxPreset;
                          const nextMeta = ASSET_AMBIENT_VFX_META[nextPreset];
                          updateAv({ preset: nextPreset, color: nextMeta.defaultColor });
                        }}
                        className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                      >
                        {ASSET_AMBIENT_VFX_PRESETS.map((p) => (
                          <option key={p} value={p}>
                            {ASSET_AMBIENT_VFX_META[p].name.vi} ({p})
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-stone-400">{avMeta.desc.vi}</p>
                    </div>
                    {avPreset !== 'NONE' && (
                      <>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-stone-300">Màu hạt</label>
                          <input
                            type="color"
                            value={av.color || avMeta.defaultColor}
                            onChange={(e) => updateAv({ color: e.target.value })}
                            className="h-8 w-full cursor-pointer rounded-xl border border-stone-700 bg-stone-950 px-1"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-stone-300">Bán kính tỏa (m)</label>
                          <AdminNumericInput
                            value={Number(av.radius ?? 1.4)}
                            min={0.4}
                            max={4.5}
                            step={0.1}
                            onChange={(v) => updateAv({ radius: v })}
                          />
                        </div>
                        <div className="col-span-2 space-y-1">
                          <label className="text-[11px] font-semibold text-stone-300">Cường độ / Tốc độ</label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <AdminNumericInput
                              value={Number(av.intensity ?? 1.0)}
                              min={0.2}
                              max={2.5}
                              step={0.1}
                              title="Cường độ sáng (0.2–2.5)"
                              onChange={(v) => updateAv({ intensity: v })}
                            />
                            <AdminNumericInput
                              value={Number(av.speed ?? 1.0)}
                              min={0.2}
                              max={3.0}
                              step={0.1}
                              title="Tốc độ chuyển động (0.2–3.0)"
                              onChange={(v) => updateAv({ speed: v })}
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Sub-panel 4C: Player Interaction VFX & Body Reaction */}
            {(() => {
              const pe = (bc.playerEffect as Partial<PlayerInteractionEffectConfig> | undefined) || buildDefaultPlayerEffect('NONE');
              const pePreset: PlayerEffectPreset = PLAYER_EFFECT_PRESETS.includes(pe.preset as PlayerEffectPreset)
                ? (pe.preset as PlayerEffectPreset)
                : 'NONE';
              const peBodyAnim: PlayerEffectBodyAnim = PLAYER_EFFECT_BODY_ANIMS.includes(pe.bodyAnim as PlayerEffectBodyAnim)
                ? (pe.bodyAnim as PlayerEffectBodyAnim)
                : 'NONE';
              const peMeta = PLAYER_EFFECT_PRESET_META[pePreset] || PLAYER_EFFECT_PRESET_META.NONE;
              const updatePe = (patch: Partial<PlayerInteractionEffectConfig>) => {
                setBc('playerEffect', {
                  preset: pePreset,
                  color: pe.color || peMeta.defaultColor,
                  durationSec: Number(pe.durationSec ?? 1.2),
                  intensity: Number(pe.intensity ?? 1.0),
                  bodyAnim: peBodyAnim,
                  ...patch,
                });
              };
              return (
                <div className="mt-3 pt-3 border-t border-stone-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <FieldHelpLabel label="Hiệu ứng tương tác lên Player (VFX & Hoạt ảnh nhân vật)" helpKey="playerEffect" />
                    <div className="flex items-center gap-1.5">
                      {pePreset !== 'NONE' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowPlayerVfxOnPreview((v) => !v)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                              showPlayerVfxOnPreview
                                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                : 'border-stone-700 bg-stone-950 text-stone-300 hover:border-cyan-500/50'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" />
                            {showPlayerVfxOnPreview ? 'Đang hiện trên 3D' : 'Xem thử lên 3D'}
                          </button>
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full border border-stone-700 bg-stone-950 px-2.5 py-0.5 text-[10px] font-bold text-stone-200"
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: pe.color || peMeta.defaultColor }}
                            />
                            {pePreset}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-2 space-y-1">
                      <label className="text-[11px] font-semibold text-stone-300">Hiệu ứng 3D trên Player</label>
                      <select
                        value={pePreset}
                        onChange={(e) => {
                          const nextPreset = e.target.value as PlayerEffectPreset;
                          const nextMeta = PLAYER_EFFECT_PRESET_META[nextPreset];
                          updatePe({ preset: nextPreset, color: nextMeta.defaultColor });
                          setShowPlayerVfxOnPreview(nextPreset !== 'NONE');
                        }}
                        className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                      >
                        {PLAYER_EFFECT_PRESETS.map((p) => (
                          <option key={p} value={p}>
                            {PLAYER_EFFECT_PRESET_META[p].name.vi} ({p})
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-stone-400">{peMeta.desc.vi}</p>
                    </div>
                    {pePreset !== 'NONE' && (
                      <>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-stone-300">Màu hiệu ứng</label>
                          <input
                            type="color"
                            value={pe.color || peMeta.defaultColor}
                            onChange={(e) => updatePe({ color: e.target.value })}
                            className="h-8 w-full cursor-pointer rounded-xl border border-stone-700 bg-stone-950 px-1"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-stone-300">Phản ứng Player</label>
                          <select
                            value={peBodyAnim}
                            onChange={(e) => updatePe({ bodyAnim: e.target.value as PlayerEffectBodyAnim })}
                            className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2 py-1.5 text-xs text-stone-100"
                          >
                            {PLAYER_EFFECT_BODY_ANIMS.map((b) => (
                              <option key={b} value={b}>
                                {PLAYER_EFFECT_BODY_ANIM_META[b].name.vi}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-2 space-y-1">
                          <label className="text-[11px] font-semibold text-stone-300">Thời lượng (s) / Cường độ</label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <AdminNumericInput
                              value={Number(pe.durationSec ?? 1.2)}
                              min={0.3}
                              max={12}
                              step={0.1}
                              title="Thời lượng (giây)"
                              onChange={(v) => updatePe({ durationSec: v })}
                            />
                            <AdminNumericInput
                              value={Number(pe.intensity ?? 1.0)}
                              min={0.2}
                              max={2.5}
                              step={0.1}
                              title="Cường độ (0.2–2.5)"
                              onChange={(v) => updatePe({ intensity: v })}
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
          )}

          {/* TAB PHYSICS: Collider & Placement Rules */}
          {inspectorTab === 'PHYSICS' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2 space-y-1">
                <FieldHelpLabel label="Loại Collider" helpKey="colliderType" />
                <select
                  value={draft.collider.type}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      collider: { ...p.collider, type: e.target.value as AssetColliderType },
                    }))
                  }
                  className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                >
                  {COLLIDER_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Bán kính Collider (m)" helpKey="colliderType" />
                <AdminNumericInput
                  value={draft.collider.radius}
                  min={0.15}
                  max={12}
                  step={0.1}
                  onChange={(v) =>
                    setDraft((p) => ({ ...p, collider: { ...p.collider, radius: v } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Chiều cao Collider (m)" helpKey="colliderType" />
                <AdminNumericInput
                  value={draft.collider.height}
                  min={0.2}
                  max={20}
                  step={0.2}
                  onChange={(v) =>
                    setDraft((p) => ({ ...p, collider: { ...p.collider, height: v } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Bán kính chiếm chỗ" helpKey="footprintRadius" />
                <AdminNumericInput
                  value={draft.placement.footprintRadius}
                  min={0.3}
                  max={15}
                  step={0.1}
                  onChange={(v) =>
                    setDraft((p) => ({ ...p, placement: { ...p.placement, footprintRadius: v } }))
                  }
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Khoảng cách min (m)" helpKey="defaultMinSpacing" />
                <AdminNumericInput
                  value={draft.placement.defaultMinSpacing}
                  min={0.5}
                  max={120}
                  step={0.5}
                  onChange={(v) =>
                    setDraft((p) => ({ ...p, placement: { ...p.placement, defaultMinSpacing: v } }))
                  }
                />
              </div>
            </div>
            <div className="rounded-xl border border-stone-800 bg-stone-950/50 p-2.5 flex flex-col gap-2 text-xs text-stone-200">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.placement.allowOnRoad}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      placement: { ...p.placement, allowOnRoad: e.target.checked },
                    }))
                  }
                  className="accent-amber-400"
                />
                <FieldHelpLabel label="Cho phép trên đường mòn" helpKey="mapAssetAllowOnRoad" />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.placement.allowNearWater}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      placement: { ...p.placement, allowNearWater: e.target.checked },
                    }))
                  }
                  className="accent-amber-400"
                />
                <FieldHelpLabel label="Cho phép sát bờ nước" helpKey="mapAssetAllowNearWater" />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.placement.showOnMinimap}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      placement: { ...p.placement, showOnMinimap: e.target.checked },
                    }))
                  }
                  className="accent-amber-400"
                />
                <FieldHelpLabel label="Hiện mốc trên Minimap" helpKey="mapAssetShowOnMinimap" />
              </div>
            </div>
          </div>
          )}
          </div>
        </section>
      </div>
    </div>
  );
}
