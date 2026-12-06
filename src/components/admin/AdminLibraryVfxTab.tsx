import { FormEvent, lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Database,
  Download,
  Film,
  Flame,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BlobStorageStats,
  deleteAdminModelSkin,
  deleteAdminVfx,
  fetchAdminModelSkins,
  fetchAdminVfxList,
  ModelSkinRecord,
  pruneAdminOrphanBlobs,
  saveAdminVfx,
  SKIN_CATEGORIES,
  SkinAnimationBinding,
  SkinCategory,
  updateAdminModelSkin,
  uploadAdminModelSkin,
  VfxAttachSocket,
  VfxDefinitionRecord,
  VfxType,
} from '../../net/adminClient';
import { GlbInspectStats, GlbPreview3D } from './GlbPreview3D';

const AdminSkinsTab = lazy(() =>
  import('./AdminSkinsTab').then((m) => ({ default: m.AdminSkinsTab }))
);

interface AdminLibraryVfxTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

const CATEGORY_LABELS: Record<SkinCategory, { vi: string; rig: string }> = {
  character: { vi: 'Nhân vật', rig: 'HumanoidRig' },
  npc: { vi: 'NPC', rig: 'HumanoidRig' },
  mob: { vi: 'Quái (Mob)', rig: 'CreatureRig' },
  boss: { vi: 'Boss', rig: 'CreatureRig' },
  weapon: { vi: 'Vũ khí', rig: 'PropRig' },
  item: { vi: 'Vật phẩm', rig: 'PropRig' },
  asset: { vi: 'Cảnh quan', rig: 'PropRig' },
  special_asset: { vi: 'Vật thể tương tác', rig: 'PropRig' },
  vfx: { vi: 'Hiệu ứng VFX', rig: 'PropRig' },
  currency: { vi: 'Tiền tệ', rig: 'PropRig' },
  chest: { vi: 'Rương', rig: 'PropRig' },
  portal: { vi: 'Cổng dịch chuyển', rig: 'PropRig' },
  store: { vi: 'Cửa hàng', rig: 'PropRig' },
};

const DB_STORAGE_SOFT_CAP_BYTES = 100 * 1024 * 1024; // 100 MB visual reference bar

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminLibraryVfxTab({ pushToast }: AdminLibraryVfxTabProps) {
  const [subTab, setSubTab] = useState<'LIBRARY' | 'VFX' | 'LEGACY'>('LIBRARY');
  const [activeCategory, setActiveCategory] = useState<SkinCategory>('character');
  const [skins, setSkins] = useState<ModelSkinRecord[]>([]);
  const [vfxList, setVfxList] = useState<VfxDefinitionRecord[]>([]);
  const [blobStats, setBlobStats] = useState<BlobStorageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [gcBusy, setGcBusy] = useState(false);

  // Selected skin inspector state
  const [selectedSkinId, setSelectedSkinId] = useState<string | null>(null);
  const [editScale, setEditScale] = useState(1);
  const [editOffsetY, setEditOffsetY] = useState(0);
  const [editRotationY, setEditRotationY] = useState(0);
  const [editBindings, setEditBindings] = useState<Record<string, SkinAnimationBinding>>({});
  const [previewClip, setPreviewClip] = useState<string | null>(null);
  const [newSlotKey, setNewSlotKey] = useState('');
  const [savingSkin, setSavingSkin] = useState(false);

  // Upload state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);
  const [uploadInspect, setUploadInspect] = useState<GlbInspectStats | null>(null);
  const [uploadNameVi, setUploadNameVi] = useState('');
  const [uploadNameEn, setUploadNameEn] = useState('');
  const [uploadOwner, setUploadOwner] = useState('');
  const [uploadScale, setUploadScale] = useState(1);
  const [uploadOffsetY, setUploadOffsetY] = useState(0);
  const [uploadRotationY, setUploadRotationY] = useState(0);
  const [uploadUnlock, setUploadUnlock] = useState<'FREE' | 'STORE' | 'EVENT'>('FREE');
  const [uploadDefault, setUploadDefault] = useState(false);
  const [uploading, setUploading] = useState(false);

  // VFX Studio form state
  const [editingVfxId, setEditingVfxId] = useState<string>('');
  const [vfxNameVi, setVfxNameVi] = useState('');
  const [vfxNameEn, setVfxNameEn] = useState('');
  const [vfxDescVi, setVfxDescVi] = useState('');
  const [vfxDescEn, setVfxDescEn] = useState('');
  const [vfxType, setVfxType] = useState<VfxType>('PROCEDURAL_SHADER');
  const [vfxSkinId, setVfxSkinId] = useState<string>('');
  const [vfxSocket, setVfxSocket] = useState<VfxAttachSocket>('VFX_ORIGIN');
  const [vfxDurationMs, setVfxDurationMs] = useState(600);
  const [vfxScale, setVfxScale] = useState(1.0);
  const [vfxShaderJson, setVfxShaderJson] = useState('{\n  "color": "#fbbf24",\n  "intensity": 1.4\n}');
  const [savingVfx, setSavingVfx] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [skinsRes, vfxRes] = await Promise.all([
      fetchAdminModelSkins(),
      fetchAdminVfxList(),
    ]);
    setLoading(false);
    if (skinsRes?.ok) {
      setSkins(skinsRes.skins);
      setBlobStats(skinsRes.blobStats);
    }
    if (vfxRes?.ok) {
      setVfxList(vfxRes.vfx);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    return () => {
      if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
    };
  }, [uploadPreviewUrl]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of SKIN_CATEGORIES) counts[c] = 0;
    for (const s of skins) counts[s.category] = (counts[s.category] || 0) + 1;
    return counts;
  }, [skins]);

  const filteredSkins = useMemo(
    () => skins.filter((s) => s.category === activeCategory),
    [skins, activeCategory]
  );

  const selectedSkin = useMemo(
    () => filteredSkins.find((s) => s.id === selectedSkinId) || filteredSkins[0] || null,
    [filteredSkins, selectedSkinId]
  );

  useEffect(() => {
    if (!selectedSkin) return;
    setSelectedSkinId(selectedSkin.id);
    setEditScale(selectedSkin.scale);
    setEditOffsetY(selectedSkin.offsetY);
    setEditRotationY(selectedSkin.rotationY);
    setEditBindings({ ...(selectedSkin.animationBindings || {}) });
    setPreviewClip(selectedSkin.detectedAnimations[0]?.name || null);
  }, [selectedSkin?.id]);

  const handleSelectUploadFile = (file: File | null) => {
    if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
    setUploadFile(file);
    setUploadInspect(null);
    if (file) {
      setUploadPreviewUrl(URL.createObjectURL(file));
      const base = file.name.replace(/\.glb$/i, '');
      if (!uploadNameVi) setUploadNameVi(base);
      if (!uploadNameEn) setUploadNameEn(base);
    } else {
      setUploadPreviewUrl(null);
    }
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      pushToast('err', 'Vui lòng chọn file .glb để tải lên.');
      return;
    }
    setUploading(true);
    const res = await uploadAdminModelSkin({
      file: uploadFile,
      category: activeCategory,
      nameVi: uploadNameVi.trim() || uploadFile.name,
      nameEn: uploadNameEn.trim() || uploadNameVi.trim() || uploadFile.name,
      ownerEntityId: uploadOwner.trim() || undefined,
      scale: uploadScale,
      offsetY: uploadOffsetY,
      rotationY: uploadRotationY,
      unlockType: uploadUnlock,
      isDefault: uploadDefault,
    });
    setUploading(false);
    if (!res.ok || !res.skin) {
      pushToast('err', res.error || 'Upload .glb thất bại.');
      return;
    }
    pushToast(
      'ok',
      `Đã lưu "${res.skin.nameI18n.vi}" (${res.skin.triangles.toLocaleString()} tris, ${res.skin.detectedAnimations.length} animation clips).`
    );
    handleSelectUploadFile(null);
    setUploadNameVi('');
    setUploadNameEn('');
    setUploadOwner('');
    setUploadScale(1);
    setUploadOffsetY(0);
    setUploadRotationY(0);
    setUploadOpen(false);
    setSelectedSkinId(res.skin.id);
    await loadAll();
  };

  const handleSaveSelectedSkin = async () => {
    if (!selectedSkin) return;
    setSavingSkin(true);
    const res = await updateAdminModelSkin(selectedSkin.id, {
      scale: editScale,
      offsetY: editOffsetY,
      rotationY: editRotationY,
      animationBindings: editBindings,
    });
    setSavingSkin(false);
    if (!res.ok) {
      pushToast('err', res.error || 'Không thể lưu cấu hình skin.');
      return;
    }
    pushToast('ok', `Đã lưu Transform & ${Object.keys(editBindings).length} Animation Bindings.`);
    await loadAll();
  };

  const handleDeleteSkin = async (skin: ModelSkinRecord) => {
    if (!window.confirm(`Xóa skin "${skin.nameI18n.vi}" (${skin.id})?`)) return;
    const res = await deleteAdminModelSkin(skin.id);
    if (!res.ok) {
      pushToast('err', res.error || 'Không thể xóa skin.');
      return;
    }
    pushToast('ok', `Đã xóa skin "${skin.nameI18n.vi}".`);
    if (selectedSkinId === skin.id) setSelectedSkinId(null);
    await loadAll();
  };

  const handleAddBindingSlot = () => {
    const slot = newSlotKey.trim();
    if (!slot) return;
    const defaultClip = selectedSkin?.detectedAnimations[0]?.name || slot;
    setEditBindings((prev) => ({
      ...prev,
      [slot]: {
        clipName: defaultClip,
        speed: 1.0,
        loop: !slot.includes('atk') && !slot.includes('skill') && !slot.includes('death'),
        hitTriggerMs: null,
        vfxId: null,
      },
    }));
    setNewSlotKey('');
  };

  const handleRunOrphanGc = async () => {
    if (
      !window.confirm(
        'Chạy Orphan Blob GC? Hệ thống sẽ xóa mọi blob trong asset_blobs không còn được tham chiếu bởi bất kỳ model_skins, world_releases hoặc skin legacy nào.'
      )
    ) {
      return;
    }
    setGcBusy(true);
    const res = await pruneAdminOrphanBlobs({ dryRun: false, minAgeSeconds: 0 });
    setGcBusy(false);
    if (!res.ok) {
      pushToast('err', res.error || 'Orphan Blob GC thất bại.');
      return;
    }
    pushToast(
      'ok',
      `Orphan Blob GC hoàn tất: đã dọn ${res.deletedCount ?? 0} blob mồ côi (giải phóng ${formatBytes(res.freedBytes ?? 0)}).`
    );
    await loadAll();
  };

  const handleEditVfx = (v: VfxDefinitionRecord) => {
    setEditingVfxId(v.id);
    setVfxNameVi(v.nameI18n.vi);
    setVfxNameEn(v.nameI18n.en);
    setVfxDescVi(v.descriptionI18n.vi);
    setVfxDescEn(v.descriptionI18n.en);
    setVfxType(v.vfxType);
    setVfxSkinId(v.skinId || '');
    setVfxSocket(v.attachSocket);
    setVfxDurationMs(v.durationMs);
    setVfxScale(v.scale);
    setVfxShaderJson(JSON.stringify(v.shaderConfig || {}, null, 2));
  };

  const handleResetVfxForm = () => {
    setEditingVfxId('');
    setVfxNameVi('');
    setVfxNameEn('');
    setVfxDescVi('');
    setVfxDescEn('');
    setVfxType('PROCEDURAL_SHADER');
    setVfxSkinId('');
    setVfxSocket('VFX_ORIGIN');
    setVfxDurationMs(600);
    setVfxScale(1.0);
    setVfxShaderJson('{\n  "color": "#fbbf24",\n  "intensity": 1.4\n}');
  };

  const handleSaveVfxSubmit = async (e: FormEvent) => {
    e.preventDefault();
    let parsedShader: Record<string, unknown> = {};
    try {
      parsedShader = vfxShaderJson.trim() ? JSON.parse(vfxShaderJson) : {};
    } catch {
      pushToast('err', 'shader_config JSON không hợp lệ.');
      return;
    }
    setSavingVfx(true);
    const res = await saveAdminVfx({
      id: editingVfxId.trim() || undefined,
      nameI18n: { vi: vfxNameVi.trim() || 'Hiệu ứng mới', en: vfxNameEn.trim() || vfxNameVi.trim() || 'New VFX' },
      descriptionI18n: { vi: vfxDescVi.trim(), en: vfxDescEn.trim() },
      vfxType,
      skinId: vfxSkinId || null,
      shaderConfig: parsedShader,
      durationMs: vfxDurationMs,
      attachSocket: vfxSocket,
      scale: vfxScale,
    });
    setSavingVfx(false);
    if (!res.ok) {
      pushToast('err', res.error || 'Không thể lưu VFX.');
      return;
    }
    pushToast('ok', `Đã lưu VFX "${res.vfx?.id}".`);
    handleResetVfxForm();
    await loadAll();
  };

  const handleDeleteVfx = async (v: VfxDefinitionRecord) => {
    if (!window.confirm(`Xóa VFX "${v.nameI18n.vi}" (${v.id})?`)) return;
    const res = await deleteAdminVfx(v.id);
    if (!res.ok) {
      pushToast('err', res.error || 'Không thể xóa VFX.');
      return;
    }
    pushToast('ok', `Đã xóa VFX "${v.id}".`);
    await loadAll();
  };

  const dbUsagePct = Math.min(
    100,
    Math.round(((blobStats?.totalBytes || 0) / DB_STORAGE_SOFT_CAP_BYTES) * 100)
  );
  const vfxCategorySkins = useMemo(() => skins.filter((s) => s.category === 'vfx'), [skins]);

  return (
    <section className="space-y-4">
      {/* Top DB Storage Usage Bar + Orphan Blob GC + Sub-tab switcher */}
      <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('LIBRARY')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              subTab === 'LIBRARY'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            Thư viện 3D (13 Category • {skins.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('VFX')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              subTab === 'VFX'
                ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200'
                : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            VFX Studio ({vfxList.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('LEGACY')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              subTab === 'LEGACY'
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Skin Legacy v1
          </button>
        </div>

        {/* DB Storage Bar & Orphan Blob GC */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[220px] flex-1 sm:flex-initial">
            <div className="flex items-center justify-between text-[11px] text-stone-300 mb-1">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Database className="w-3.5 h-3.5 text-amber-400" />
                Dung lượng DB (`asset_blobs`)
              </span>
              <span className="font-mono text-amber-200 font-bold">
                {formatBytes(blobStats?.totalBytes || 0)} ({blobStats?.totalBlobs || 0} blobs)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-stone-950 border border-stone-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  dbUsagePct > 80 ? 'bg-rose-500' : dbUsagePct > 50 ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.max(4, dbUsagePct)}%` }}
              />
            </div>
            <div className="text-[10px] text-stone-500 mt-0.5 flex justify-between">
              <span>GLB: {blobStats?.glbCount || 0} • Icon: {blobStats?.iconCount || 0}</span>
              <span>Server LRU: {formatBytes(blobStats?.lru?.bytes || 0)} / 32 MB</span>
            </div>
          </div>

          <button
            type="button"
            disabled={gcBusy}
            onClick={handleRunOrphanGc}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-xs font-bold text-rose-200 transition disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {gcBusy ? 'Đang dọn...' : 'Orphan Blob GC'}
          </button>

          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-xs text-stone-300"
            title="Tải lại"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ================= SUB-TAB 1: 13-CATEGORY 3D LIBRARY ================= */}
      {subTab === 'LIBRARY' && (
        <div className="space-y-4">
          {/* 13 Category Tabs */}
          <div className="flex flex-wrap gap-1.5 bg-stone-900/75 border border-stone-800 rounded-2xl p-2.5">
            {SKIN_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setActiveCategory(cat);
                  setSelectedSkinId(null);
                }}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                  activeCategory === cat
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-stone-950/80 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                {CATEGORY_LABELS[cat].vi}{' '}
                <span className="font-mono text-[10px] opacity-75">({categoryCounts[cat] || 0})</span>
              </button>
            ))}
          </div>

          {/* Action Bar for Active Category */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-900/80 border border-stone-800 rounded-2xl px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-amber-200">
                {CATEGORY_LABELS[activeCategory].vi}{' '}
                <span className="font-mono text-xs text-stone-400">
                  [{activeCategory} • {CATEGORY_LABELS[activeCategory].rig}]
                </span>
              </h3>
              <p className="text-[11px] text-stone-400">
                Chuẩn glTF 2.0: 1 unit = 1m, mặt +Z, chân Y = 0. Tải file .gltf mẫu để dựng model chuẩn socket trong Blender.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/admin/templates/${activeCategory}.gltf`}
                download={`lumina_${activeCategory}_template.gltf`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-950/80 hover:bg-sky-900/80 border border-sky-500/50 text-xs font-bold text-sky-200 transition"
              >
                <Download className="w-3.5 h-3.5" />
                Tải `.gltf` mẫu ({activeCategory})
              </a>
              <button
                type="button"
                onClick={() => setUploadOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold transition"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadOpen ? 'Đóng form Upload' : 'Upload .glb mới'}
              </button>
            </div>
          </div>

          {/* Upload Panel */}
          {uploadOpen && (
            <form
              onSubmit={handleUploadSubmit}
              className="rounded-2xl bg-stone-900/95 border border-amber-500/40 p-4 grid grid-cols-1 lg:grid-cols-2 gap-4"
            >
              <div className="space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Tải lên model .glb mới vào nhóm [{activeCategory}]
                </h4>

                <input
                  type="file"
                  accept=".glb,model/gltf-binary"
                  onChange={(e) => handleSelectUploadFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-stone-300 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-500/20 file:text-amber-200 hover:file:bg-amber-500/30"
                />

                {uploadFile && (
                  <div className="rounded-xl bg-stone-950 border border-stone-800 p-2.5 text-[11px] space-y-1">
                    <div className="flex justify-between">
                      <span className="text-stone-400">Dung lượng:</span>
                      <span
                        className={`font-mono font-bold ${
                          uploadFile.size > 1.5 * 1024 * 1024 ? 'text-amber-300' : 'text-emerald-300'
                        }`}
                      >
                        {formatBytes(uploadFile.size)} / 5.00 MB max
                      </span>
                    </div>
                    {uploadInspect && (
                      <div className="flex justify-between">
                        <span className="text-stone-400">Preview Inspect:</span>
                        <span className="font-mono text-stone-200">
                          {uploadInspect.triangleCount.toLocaleString()} tris • {uploadInspect.meshCount} meshes •{' '}
                          {uploadInspect.animations?.length || 0} clips
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Tên (Tiếng Việt)</label>
                    <input
                      type="text"
                      value={uploadNameVi}
                      onChange={(e) => setUploadNameVi(e.target.value)}
                      placeholder="VD: Hiệp sĩ Ánh Sáng"
                      className="w-full px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Name (English)</label>
                    <input
                      type="text"
                      value={uploadNameEn}
                      onChange={(e) => setUploadNameEn(e.target.value)}
                      placeholder="e.g. Radiant Knight"
                      className="w-full px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Owner Entity ID</label>
                    <input
                      type="text"
                      value={uploadOwner}
                      onChange={(e) => setUploadOwner(e.target.value)}
                      placeholder="player / boss_1"
                      className="w-full px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Unlock Type</label>
                    <select
                      value={uploadUnlock}
                      onChange={(e) => setUploadUnlock(e.target.value as 'FREE' | 'STORE' | 'EVENT')}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      <option value="FREE">FREE</option>
                      <option value="STORE">STORE</option>
                      <option value="EVENT">EVENT</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uploadDefault}
                        onChange={(e) => setUploadDefault(e.target.checked)}
                        className="rounded border-stone-600"
                      />
                      Đặt mặc định
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-stone-400">Scale ({uploadScale})</label>
                    <input
                      type="range"
                      min={0.1}
                      max={4}
                      step={0.05}
                      value={uploadScale}
                      onChange={(e) => setUploadScale(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-stone-400">Offset Y ({uploadOffsetY}m)</label>
                    <input
                      type="range"
                      min={-3}
                      max={3}
                      step={0.05}
                      value={uploadOffsetY}
                      onChange={(e) => setUploadOffsetY(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-stone-400">Rot Y ({uploadRotationY}°)</label>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      value={uploadRotationY}
                      onChange={(e) => setUploadRotationY(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={uploading || !uploadFile}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 font-extrabold text-xs disabled:opacity-50"
                >
                  {uploading ? 'Đang parse binary .glb & lưu DB...' : 'Lưu vào Thư viện 3D'}
                </button>
              </div>

              <div>
                {uploadPreviewUrl ? (
                  <GlbPreview3D
                    url={uploadPreviewUrl}
                    scale={uploadScale}
                    offsetY={uploadOffsetY}
                    rotationYDeg={uploadRotationY}
                    label={uploadFile?.name || 'Xem trước upload'}
                    onStats={setUploadInspect}
                  />
                ) : (
                  <div className="h-64 sm:h-72 rounded-2xl border border-dashed border-stone-700 bg-stone-950/60 flex flex-col items-center justify-center text-xs text-stone-500 gap-2">
                    <Upload className="w-7 h-7 text-stone-600" />
                    <span>Chọn file .glb để xem trước 3D trực tiếp tại đây</span>
                  </div>
                )}
              </div>
            </form>
          )}

          {/* Main Split View: Skin List + Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left List */}
            <div className="lg:col-span-4 space-y-2 max-h-[680px] overflow-y-auto pr-1">
              {filteredSkins.length === 0 ? (
                <div className="rounded-2xl bg-stone-900/70 border border-stone-800 p-6 text-center text-xs text-stone-400">
                  Chưa có model skin nào trong nhóm <strong className="text-amber-300">{activeCategory}</strong>.
                </div>
              ) : (
                filteredSkins.map((skin) => {
                  const isSel = selectedSkin?.id === skin.id;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      onClick={() => setSelectedSkinId(skin.id)}
                      className={`w-full text-left rounded-xl p-3 border transition ${
                        isSel
                          ? 'bg-amber-500/15 border-amber-400/80'
                          : 'bg-stone-900/80 border-stone-800 hover:border-stone-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-100 truncate">{skin.nameI18n.vi}</div>
                          <div className="text-[10px] font-mono text-stone-400 truncate">{skin.id}</div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            skin.budget.level === 'HIGH'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : skin.budget.level === 'WARN'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          }`}
                        >
                          {skin.budget.level}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-mono text-stone-400">
                        <span>{skin.triangles.toLocaleString()} tris</span>
                        <span>• {formatBytes(skin.byteSize)}</span>
                        <span>• {skin.detectedAnimations.length} clips</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right Inspector */}
            <div className="lg:col-span-8">
              {selectedSkin ? (
                <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-amber-200">{selectedSkin.nameI18n.vi}</h4>
                      <p className="text-[11px] font-mono text-stone-400">
                        {selectedSkin.id} • {selectedSkin.triangles.toLocaleString()} tris • {selectedSkin.meshes} meshes •{' '}
                        {formatBytes(selectedSkin.byteSize)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSkin(selectedSkin)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-xs font-bold text-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Xóa
                    </button>
                  </div>

                  {/* Mobile Budget Warnings */}
                  {selectedSkin.budget.warnings.length > 0 ? (
                    <div className="rounded-xl bg-amber-950/40 border border-amber-500/50 p-3 space-y-1">
                      {selectedSkin.budget.warnings.map((w) => (
                        <div key={w.code} className="flex items-start gap-2 text-xs text-amber-200">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <span>{w.vi}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/40 px-3 py-2 flex items-center gap-2 text-xs text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Đạt chuẩn ngân sách đa giác & dung lượng Mobile.</span>
                    </div>
                  )}

                  {/* 3D Preview + Clip Selector */}
                  {selectedSkin.url && (
                    <div className="space-y-2">
                      <GlbPreview3D
                        url={selectedSkin.url}
                        scale={editScale}
                        offsetY={editOffsetY}
                        rotationYDeg={editRotationY}
                        label={`${selectedSkin.nameI18n.vi}${previewClip ? ` • ▶ ${previewClip}` : ''}`}
                        activeClipName={previewClip}
                      />
                      {selectedSkin.detectedAnimations.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-stone-400 inline-flex items-center gap-1 mr-1">
                            <Film className="w-3.5 h-3.5 text-amber-400" />
                            Clips ({selectedSkin.detectedAnimations.length}):
                          </span>
                          {selectedSkin.detectedAnimations.map((a) => (
                            <button
                              key={a.name}
                              type="button"
                              onClick={() => setPreviewClip(a.name)}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-mono border transition ${
                                previewClip === a.name
                                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              {a.name} ({a.durationSec}s)
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Transform Sliders */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-stone-950/60 border border-stone-800 rounded-xl p-3">
                    <div>
                      <label className="flex justify-between text-[11px] text-stone-300 mb-1">
                        <span>Scale</span>
                        <span className="font-mono text-amber-300">{editScale}x</span>
                      </label>
                      <input
                        type="range"
                        min={0.1}
                        max={4}
                        step={0.05}
                        value={editScale}
                        onChange={(e) => setEditScale(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-[11px] text-stone-300 mb-1">
                        <span>Offset Y</span>
                        <span className="font-mono text-amber-300">{editOffsetY}m</span>
                      </label>
                      <input
                        type="range"
                        min={-3}
                        max={3}
                        step={0.05}
                        value={editOffsetY}
                        onChange={(e) => setEditOffsetY(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-[11px] text-stone-300 mb-1">
                        <span>Rotation Y</span>
                        <span className="font-mono text-amber-300">{editRotationY}°</span>
                      </label>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={5}
                        value={editRotationY}
                        onChange={(e) => setEditRotationY(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                    </div>
                  </div>

                  {/* Unlimited Animation Clip Bindings Editor */}
                  <div className="space-y-2.5 bg-stone-950/60 border border-stone-800 rounded-xl p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-200">
                        Animation Bindings (Không giới hạn Clip + Hit Trigger + VFX)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newSlotKey}
                          onChange={(e) => setNewSlotKey(e.target.value)}
                          placeholder="Slot mới (VD: custom_spin_slash)"
                          className="px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100"
                        />
                        <button
                          type="button"
                          onClick={handleAddBindingSlot}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-xs font-bold text-amber-200"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Thêm
                        </button>
                      </div>
                    </div>

                    {Object.keys(editBindings).length === 0 ? (
                      <p className="text-[11px] text-stone-500">
                        Chưa gán binding nào. Nếu thiếu clip, client tự động chuyển sang procedural fallback không lỗi.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {Object.entries(editBindings).map(([slot, b]) => (
                          <div
                            key={slot}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-stone-900/90 border border-stone-800 rounded-xl p-2"
                          >
                            <div className="sm:col-span-2 font-mono text-[11px] font-bold text-amber-300 truncate">
                              {slot}
                            </div>
                            <div className="sm:col-span-3">
                              <input
                                type="text"
                                list={`clips-${selectedSkin.id}`}
                                value={b.clipName}
                                onChange={(e) =>
                                  setEditBindings((prev) => ({
                                    ...prev,
                                    [slot]: { ...prev[slot], clipName: e.target.value },
                                  }))
                                }
                                placeholder="Clip name"
                                className="w-full px-2 py-1 rounded-lg bg-stone-950 border border-stone-700 text-[11px] text-stone-100"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <input
                                type="number"
                                step={0.1}
                                min={0.1}
                                max={4}
                                value={b.speed}
                                onChange={(e) =>
                                  setEditBindings((prev) => ({
                                    ...prev,
                                    [slot]: { ...prev[slot], speed: Number(e.target.value) || 1 },
                                  }))
                                }
                                title="Tốc độ phát (Speed)"
                                className="w-full px-2 py-1 rounded-lg bg-stone-950 border border-stone-700 text-[11px] font-mono text-stone-100"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                placeholder="hitMs"
                                value={b.hitTriggerMs ?? ''}
                                onChange={(e) =>
                                  setEditBindings((prev) => ({
                                    ...prev,
                                    [slot]: {
                                      ...prev[slot],
                                      hitTriggerMs: e.target.value === '' ? null : Number(e.target.value),
                                    },
                                  }))
                                }
                                title="hitTriggerMs (ms)"
                                className="w-full px-2 py-1 rounded-lg bg-stone-950 border border-stone-700 text-[11px] font-mono text-stone-100"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <select
                                value={b.vfxId || ''}
                                onChange={(e) =>
                                  setEditBindings((prev) => ({
                                    ...prev,
                                    [slot]: { ...prev[slot], vfxId: e.target.value || null },
                                  }))
                                }
                                className="w-full px-2 py-1 rounded-lg bg-stone-950 border border-stone-700 text-[11px] text-stone-100"
                              >
                                <option value="">— VFX —</option>
                                {vfxList.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.nameI18n.vi}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-1 flex items-center justify-end gap-1">
                              <input
                                type="checkbox"
                                checked={b.loop}
                                title="Loop"
                                onChange={(e) =>
                                  setEditBindings((prev) => ({
                                    ...prev,
                                    [slot]: { ...prev[slot], loop: e.target.checked },
                                  }))
                                }
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setEditBindings((prev) => {
                                    const next = { ...prev };
                                    delete next[slot];
                                    return next;
                                  })
                                }
                                className="p-1 text-rose-400 hover:text-rose-200"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <datalist id={`clips-${selectedSkin.id}`}>
                          {selectedSkin.detectedAnimations.map((a) => (
                            <option key={a.name} value={a.name} />
                          ))}
                        </datalist>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingSkin}
                      onClick={() => void handleSaveSelectedSkin()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold transition disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingSkin ? 'Đang lưu...' : 'Lưu Transform & Animation Bindings'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-stone-900/70 border border-stone-800 p-10 text-center text-xs text-stone-400">
                  Chọn một skin ở cột trái hoặc nhấn <strong>Upload .glb mới</strong> để bắt đầu.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 2: VFX STUDIO CRUD ================= */}
      {subTab === 'VFX' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleSaveVfxSubmit}
            className="lg:col-span-5 rounded-2xl bg-stone-900/90 border border-fuchsia-500/40 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-fuchsia-200">
                {editingVfxId ? `Sửa VFX: ${editingVfxId}` : 'Tạo VFX Definition mới'}
              </h3>
              {editingVfxId && (
                <button
                  type="button"
                  onClick={handleResetVfxForm}
                  className="text-[11px] text-stone-400 hover:text-stone-200 underline"
                >
                  Tạo mới
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-stone-400 mb-1">VFX ID (tùy chọn)</label>
              <input
                type="text"
                value={editingVfxId}
                onChange={(e) => setEditingVfxId(e.target.value)}
                placeholder="vfx_radiant_slash"
                className="w-full px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-stone-400 mb-1">Tên (VI)</label>
                <input
                  type="text"
                  required
                  value={vfxNameVi}
                  onChange={(e) => setVfxNameVi(e.target.value)}
                  placeholder="Chém Ánh Sáng"
                  className="w-full px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400 mb-1">Name (EN)</label>
                <input
                  type="text"
                  required
                  value={vfxNameEn}
                  onChange={(e) => setVfxNameEn(e.target.value)}
                  placeholder="Radiant Slash"
                  className="w-full px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-stone-400 mb-1">Loại VFX</label>
                <select
                  value={vfxType}
                  onChange={(e) => setVfxType(e.target.value as VfxType)}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                >
                  <option value="GLB_ANIMATED">GLB_ANIMATED</option>
                  <option value="BILLBOARD">BILLBOARD</option>
                  <option value="PROCEDURAL_SHADER">PROCEDURAL_SHADER</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-stone-400 mb-1">Attach Socket</label>
                <select
                  value={vfxSocket}
                  onChange={(e) => setVfxSocket(e.target.value as VfxAttachSocket)}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                >
                  <option value="VFX_ORIGIN">VFX_ORIGIN</option>
                  <option value="GROUND">GROUND</option>
                  <option value="CENTER">CENTER</option>
                  <option value="RIGHT_HAND">RIGHT_HAND</option>
                  <option value="TARGET">TARGET</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-stone-400 mb-1">Duration (ms)</label>
                <input
                  type="number"
                  min={50}
                  max={60000}
                  value={vfxDurationMs}
                  onChange={(e) => setVfxDurationMs(Number(e.target.value) || 600)}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400 mb-1">Scale</label>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  max={20}
                  value={vfxScale}
                  onChange={(e) => setVfxScale(Number(e.target.value) || 1)}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400 mb-1">GLB Skin (nếu có)</label>
                <select
                  value={vfxSkinId}
                  onChange={(e) => setVfxSkinId(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                >
                  <option value="">— Không —</option>
                  {vfxCategorySkins.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameI18n.vi}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-stone-400 mb-1">shader_config (JSON)</label>
              <textarea
                rows={4}
                value={vfxShaderJson}
                onChange={(e) => setVfxShaderJson(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-xs font-mono text-amber-100"
              />
            </div>

            <button
              type="submit"
              disabled={savingVfx}
              className="w-full py-2.5 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 text-stone-950 font-extrabold text-xs transition disabled:opacity-50"
            >
              {savingVfx ? 'Đang lưu...' : 'Lưu VFX Definition'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2">
            {vfxList.length === 0 ? (
              <div className="rounded-2xl bg-stone-900/70 border border-stone-800 p-8 text-center text-xs text-stone-400">
                Chưa có VFX definition nào. Hãy tạo mới ở form bên trái.
              </div>
            ) : (
              vfxList.map((v) => (
                <div
                  key={v.id}
                  className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-stone-100">{v.nameI18n.vi}</span>
                      <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/20 border border-fuchsia-400/50 text-[10px] font-mono text-fuchsia-200">
                        {v.vfxType}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-950 border border-stone-700 text-[10px] font-mono text-stone-300">
                        {v.attachSocket}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-stone-400 mt-1">
                      {v.id} • {v.durationMs}ms • scale {v.scale}x {v.skinId ? `• skin:${v.skinId}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditVfx(v)}
                      className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-amber-200"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteVfx(v)}
                      className="p-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 3: LEGACY SKINS (v1) ================= */}
      {subTab === 'LEGACY' && (
        <Suspense
          fallback={
            <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-8 text-center text-xs text-stone-400">
              Đang tải giao diện Skin Legacy v1...
            </div>
          }
        >
          <AdminSkinsTab pushToast={pushToast} />
        </Suspense>
      )}
    </section>
  );
}
