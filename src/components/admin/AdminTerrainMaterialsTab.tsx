import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import type { WorldRegionsConfig } from '../../../shared/worldRegions.mjs';
import {
  GRASS_SWAY_PRESETS,
  TERRAIN_MATERIAL_KINDS,
  TERRAIN_STYLES,
  type GrassSwayPreset,
  type TerrainMaterial,
  type TerrainMaterialKind,
  type TerrainStyle,
} from '../../../shared/terrainMaterials.mjs';
import {
  downloadAdminGltfTemplate,
  fetchAdminWorldRegions,
  saveAdminWorldRegions,
  uploadAdminTerrainMaterialGlb,
} from '../../net/adminClient';
import { applyLiveWorldRegions } from '../../data/worldRegionsStore';
import {
  getBridgeSurfaceTexture,
  getGroundDetail,
  TERRAIN_DETAIL_SIZE,
} from '../../utils/terrainMaterialRuntime';
import { GlbPreview3D } from './GlbPreview3D';
import { GrassCoverPreview3D } from './GrassCoverPreview3D';
import { AdminNumericInput } from './AdminNumericInput';
import { FieldHelpLabel } from './FieldHelpLabel';

const SWAY_PRESET_LABELS: Record<GrassSwayPreset, { label: string; windSpeed: number; windStrength: number; gustStrength: number }> = {
  BREEZE: { label: 'Gió nhẹ (Breeze)', windSpeed: 2.0, windStrength: 0.18, gustStrength: 0.06 },
  WINDY: { label: 'Gió mạnh (Windy)', windSpeed: 2.8, windStrength: 0.28, gustStrength: 0.12 },
  WAVE_FIELD: { label: 'Sóng đồng cỏ (Wave Field)', windSpeed: 2.2, windStrength: 0.24, gustStrength: 0.08 },
  PULSE: { label: 'Nhịp thở huyền ảo (Pulse)', windSpeed: 1.4, windStrength: 0.16, gustStrength: 0.04 },
  NONE: { label: 'Đứng yên (None)', windSpeed: 0, windStrength: 0, gustStrength: 0 },
};

interface AdminTerrainMaterialsTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

const KIND_META: Record<
  TerrainMaterialKind,
  {
    label: string;
    short: string;
    badge: string;
    templateKey: string;
    templateFile: string;
    blenderGuide: string;
  }
> = {
  GROUND: {
    label: 'Nền Đất (Ground)',
    short: 'Nền Đất',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    templateKey: 'terrain_ground',
    templateFile: 'lumina_terrain_ground_template.gltf',
    blenderGuide:
      'Tile phẳng 4×4m, UV 0–1 tileable, đặt tên material là "Lumina_Ground" và nhúng texture (512×512 khuyến nghị). Engine tự trích texture vào atlas và pha trộn mượt theo biome.',
  },
  TRAIL: {
    label: 'Đường Mòn (Trail)',
    short: 'Đường Mòn',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    templateKey: 'terrain_trail',
    templateFile: 'lumina_terrain_trail_template.gltf',
    blenderGuide:
      'Tile 4×4m tileable, đặt tên material là "Lumina_Trail". Engine tự động làm mờ viền (feather) vào nền đất xung quanh.',
  },
  WATER: {
    label: 'Mặt Nước (Water)',
    short: 'Mặt Nước',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    templateKey: 'terrain_water',
    templateFile: 'lumina_terrain_water_template.gltf',
    blenderGuide:
      'Material "Lumina_Water" (màu cơ bản) + extras.luminaWater (flowSpeed, waveScale, shimmerStrength, foamWidth, opacity). Sóng nước được shader tự động hoạt ảnh.',
  },
  BANK: {
    label: 'Bờ Sông & Hồ (Riverbank)',
    short: 'Bờ Sông & Hồ',
    badge: 'bg-yellow-500/20 text-yellow-200 border-yellow-500/40',
    templateKey: 'terrain_bank',
    templateFile: 'lumina_terrain_bank_template.gltf',
    blenderGuide:
      'Tile 4×4m tileable, đặt tên material là "Lumina_Bank" và nhúng texture cát/sỏi/bùn/tuyết. Engine tự làm mờ viền (feather) trải dọc 2 bên bờ sông và quanh hồ.',
  },
  BRIDGE: {
    label: 'Cầu (Bridge)',
    short: 'Cầu',
    badge: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    templateKey: 'terrain_bridge',
    templateFile: 'lumina_terrain_bridge_template.gltf',
    blenderGuide:
      'Trục dọc cầu = +X, 1 unit = 1m, mặt ván Y=0..0.26. Bắt buộc có node "Deck"; tuỳ chọn "Rail_*", "Post_*", "Ramp_*". Collider vẫn do Rapier tự sinh an toàn.',
  },
  GROUND_COVER: {
    label: 'Cỏ Đung Đưa & Đá Cuội (Ground Cover)',
    short: 'Cỏ Đung Đưa & Đá',
    badge: 'bg-lime-500/20 text-lime-300 border-lime-500/40',
    templateKey: 'terrain_ground_cover',
    templateFile: 'lumina_terrain_ground_cover_template.gltf',
    blenderGuide:
      'Asset cỏ đung đưa ("Grass_*", cao ~0.6m, gốc Y=0) & đá cuội ("Pebble_*", ~0.1–0.3m). Rải InstancedMesh theo chunk, 0 collider, tự chạy Vertex Shader gió & rẽ cỏ theo thông số bên dưới.',
  },
};

function ProceduralTilePreview({ material }: { material: TerrainMaterial }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = TERRAIN_DETAIL_SIZE;
    canvas.width = size;
    canvas.height = size;

    if (material.kind === 'GROUND' || material.kind === 'TRAIL' || material.kind === 'BANK') {
      const detail = getGroundDetail(material);
      const hex = material.color.replace('#', '');
      const n = parseInt(hex, 16);
      const br = Number.isFinite(n) ? (n >> 16) & 255 : 100;
      const bg = Number.isFinite(n) ? (n >> 8) & 255 : 140;
      const bb = Number.isFinite(n) ? n & 255 : 80;
      const img = ctx.createImageData(size, size);
      const px = img.data;
      for (let i = 0; i < size * size; i++) {
        const k = (detail.data[i * 4] / 128);
        px[i * 4] = Math.max(0, Math.min(255, Math.round(br * k)));
        px[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(bg * k)));
        px[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(bb * k)));
        px[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return;
    }

    if (material.kind === 'BRIDGE') {
      const tex = getBridgeSurfaceTexture(material, 1, 1);
      const texImg = tex.image as { data: Uint8Array; width: number; height: number };
      canvas.width = texImg.width;
      canvas.height = texImg.height;
      const img = ctx.createImageData(texImg.width, texImg.height);
      img.data.set(texImg.data);
      ctx.putImageData(img, 0, 0);
      return;
    }

    // Swatch preview for WATER / GROUND_COVER procedural defaults
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, material.color);
    grad.addColorStop(1, material.accentColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    if (material.kind === 'WATER') {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 3;
      for (let y = 24; y < size; y += 32) {
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const wy = y + Math.sin(x * 0.08 + y) * 6;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
    } else if (material.kind === 'GROUND_COVER') {
      // Draw stylized grass tufts + pebbles dots
      ctx.fillStyle = material.accentColor;
      for (let i = 0; i < 24; i++) {
        const x = ((i * 73) % (size - 32)) + 16;
        const y = ((i * 137) % (size - 32)) + 16;
        ctx.beginPath();
        ctx.ellipse(x, y, 7 + (i % 5), 5 + (i % 4), i * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = material.color;
      ctx.lineWidth = 4;
      for (let i = 0; i < 18; i++) {
        const x = ((i * 97 + 20) % (size - 24)) + 12;
        const y = ((i * 61 + 30) % (size - 24)) + 18;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 6, y - 18);
        ctx.moveTo(x, y);
        ctx.lineTo(x + 2, y - 22);
        ctx.moveTo(x, y);
        ctx.lineTo(x + 8, y - 16);
        ctx.stroke();
      }
    }
  }, [material]);

  return (
    <div className="relative flex h-56 items-center justify-center overflow-hidden rounded-xl border border-stone-700/80 bg-stone-950">
      <canvas
        ref={canvasRef}
        className="h-48 w-48 rounded-lg border border-stone-700 shadow-lg object-cover"
      />
      <span className="absolute bottom-2 left-2 rounded-md bg-stone-900/90 px-2 py-0.5 text-[10px] font-semibold text-stone-300 border border-stone-700">
        Procedural mặc định — upload .glb để ghi đè
      </span>
    </div>
  );
}

export function AdminTerrainMaterialsTab({ pushToast }: AdminTerrainMaterialsTabProps) {
  const [draft, setDraft] = useState<WorldRegionsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [kindFilter, setKindFilter] = useState<'ALL' | TerrainMaterialKind>('ALL');
  const [selectedId, setSelectedId] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadConfig = async () => {
    setLoading(true);
    const res = await fetchAdminWorldRegions();
    if (res?.ok && res.config) {
      setDraft(res.config);
      setDirty(false);
      if (!selectedId && res.config.terrainMaterials?.length) {
        setSelectedId(res.config.terrainMaterials[0].id);
      }
    } else {
      pushToast('err', 'Không tải được Kho Vật Liệu Địa Hình.');
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const materials = useMemo(() => draft?.terrainMaterials || [], [draft]);

  const filteredMaterials = useMemo(() => {
    if (kindFilter === 'ALL') return materials;
    return materials.filter((m) => m.kind === kindFilter);
  }, [materials, kindFilter]);

  const selected = useMemo(
    () => materials.find((m) => m.id === selectedId) || filteredMaterials[0] || null,
    [materials, selectedId, filteredMaterials]
  );

  const updateDraft = (mutator: (next: WorldRegionsConfig) => void) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const clone = JSON.parse(JSON.stringify(prev)) as WorldRegionsConfig;
      mutator(clone);
      return clone;
    });
    setDirty(true);
  };

  const updateSelected = (patch: (m: TerrainMaterial) => void) => {
    if (!selected) return;
    updateDraft((cfg) => {
      const target = cfg.terrainMaterials.find((m) => m.id === selected.id);
      if (target) patch(target);
    });
  };

  const handleCreateNew = (kind: TerrainMaterialKind) => {
    const slug = `${kind.toLowerCase()}_${Date.now().toString(36).slice(-5)}`;
    const defaultsByKind: Record<TerrainMaterialKind, { style: TerrainStyle; color: string; accent: string }> = {
      GROUND: { style: 'GRASS', color: '#5c8a52', accent: '#3f683a' },
      TRAIL: { style: 'DIRT', color: '#c29e6e', accent: '#9e7a4f' },
      WATER: { style: 'WATER', color: '#2b6cb0', accent: '#8fd3e8' },
      BANK: { style: 'SAND', color: '#bfa982', accent: '#d4c29a' },
      BRIDGE: { style: 'TIMBER', color: '#8c5a32', accent: '#6b4222' },
      GROUND_COVER: { style: 'GRASS', color: '#5e964d', accent: '#8a8f86' },
    };
    const d = defaultsByKind[kind];
    const item: TerrainMaterial = {
      id: slug,
      kind,
      name: { vi: `${KIND_META[kind].short} Mới`, en: `New ${kind}` },
      style: d.style,
      color: d.color,
      accentColor: d.accent,
      tileSizeM: 4,
      blobSha256: null,
      params:
        kind === 'GROUND_COVER'
          ? {
              grassDensity: 1,
              grassScaleMin: 0.72,
              grassScaleMax: 1.3,
              grassHeightMult: 1.0,
              grassTipColor: '#98db5c',
              swayPreset: 'BREEZE',
              windSpeed: 2.0,
              windStrength: 0.18,
              gustStrength: 0.06,
              windDirectionDeg: 35,
              playerBendRadius: 1.5,
              playerBendStrength: 0.72,
              pebbleDensity: 0.3,
              pebbleScaleMin: 0.08,
              pebbleScaleMax: 0.2,
            }
          : kind === 'BANK'
            ? { bankWidthExtra: 3.6 }
            : {},
      isBuiltin: false,
    };
    updateDraft((cfg) => {
      cfg.terrainMaterials.push(item);
    });
    setKindFilter(kind);
    setSelectedId(slug);
    setUploadWarnings([]);
  };

  const handleDeleteSelected = () => {
    if (!selected || selected.isBuiltin) return;
    updateDraft((cfg) => {
      cfg.terrainMaterials = cfg.terrainMaterials.filter((m) => m.id !== selected.id);
    });
    setSelectedId('');
    setUploadWarnings([]);
  };

  const handleUploadGlb = async (file: File) => {
    if (!selected) return;
    setUploading(true);
    setUploadWarnings([]);
    const res = await uploadAdminTerrainMaterialGlb(file, selected.kind);
    setUploading(false);
    if (!res.ok || !res.sha256) {
      pushToast('err', res.error || 'Upload .glb thất bại.');
      return;
    }
    const info = res.terrain;
    setUploadWarnings(info?.warnings || []);
    updateSelected((m) => {
      m.blobSha256 = res.sha256!;
      m.modelMeta = {
        filename: res.filename || file.name,
        sizeBytes: res.byteSize || file.size,
        materialNames: info?.materialNames || [],
        nodeNames: info?.nodeNames || [],
      };
      // Apply extras from Blender template if present
      const exMeta = info?.extras?.luminaTerrainMaterial as
        | { tileSizeM?: number; name?: { vi?: string; en?: string } }
        | undefined;
      if (exMeta && typeof exMeta.tileSizeM === 'number' && Number.isFinite(exMeta.tileSizeM)) {
        m.tileSizeM = Math.max(0.5, Math.min(32, exMeta.tileSizeM));
      }
      if (m.kind === 'WATER' && info?.extras?.luminaWater) {
        const w = info.extras.luminaWater as Record<string, unknown>;
        for (const k of ['flowSpeed', 'waveScale', 'shimmerStrength', 'foamWidth', 'opacity'] as const) {
          if (typeof w[k] === 'number' && Number.isFinite(w[k])) m.params[k] = w[k] as number;
        }
      }
      if (m.kind === 'GROUND_COVER' && info?.extras?.luminaGroundCover) {
        const gc = info.extras.luminaGroundCover as Record<string, unknown>;
        for (const k of [
          'grassDensity',
          'grassScaleMin',
          'grassScaleMax',
          'grassHeightMult',
          'windSpeed',
          'windStrength',
          'gustStrength',
          'windDirectionDeg',
          'playerBendRadius',
          'playerBendStrength',
          'pebbleDensity',
          'pebbleScaleMin',
          'pebbleScaleMax',
        ] as const) {
          if (typeof gc[k] === 'number' && Number.isFinite(gc[k])) m.params[k] = gc[k] as number;
        }
        if (typeof gc.swayPreset === 'string' && GRASS_SWAY_PRESETS.includes(gc.swayPreset as GrassSwayPreset)) {
          m.params.swayPreset = gc.swayPreset as GrassSwayPreset;
        }
        if (typeof gc.grassTipColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(gc.grassTipColor)) {
          m.params.grassTipColor = gc.grassTipColor;
        }
      }
    });
    pushToast('ok', `Đã tải lên ${file.name}. Nhấn "Lưu & Áp dụng Live" để đồng bộ lên bản đồ!`);
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    const res = await saveAdminWorldRegions(draft);
    setSaving(false);
    if (res.ok && res.config) {
      setDraft(res.config);
      applyLiveWorldRegions(res.config, res.version);
      setDirty(false);
      pushToast('ok', 'Đã lưu & đồng bộ Kho Vật Liệu Địa Hình lên tất cả người chơi!');
    } else {
      pushToast('err', res.error || 'Lưu thất bại.');
    }
  };

  const handleDownloadTemplate = async (kind: TerrainMaterialKind) => {
    const meta = KIND_META[kind];
    const ok = await downloadAdminGltfTemplate(meta.templateKey, meta.templateFile);
    if (ok) {
      pushToast('ok', `Đã tải file mẫu ${meta.templateFile}`);
    } else {
      pushToast('err', 'Không tải được file mẫu .gltf.');
    }
  };

  if (loading || !draft) {
    return (
      <div className="flex items-center justify-center py-16 text-stone-400 text-sm">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Đang tải Kho Vật Liệu Địa Hình...
      </div>
    );
  }

  const trailMaterials = materials.filter((m) => m.kind === 'TRAIL');
  const bridgeMaterials = materials.filter((m) => m.kind === 'BRIDGE');
  const bankMaterials = materials.filter((m) => m.kind === 'BANK');

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 p-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-amber-200">
            <Layers className="h-5 w-5 text-emerald-400" />
            Kho Vật Liệu Địa Hình & Ground-Cover (.glb Blender)
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            Quản lý nền đất, đường mòn, mặt nước, cầu và lớp phủ cỏ + đá cuội. Tải file mẫu .gltf, chỉnh trong Blender và upload .glb (≤5MB) để ghi đè trực tiếp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadConfig}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-700 bg-stone-800 px-3 py-2 text-xs font-semibold text-stone-200 hover:bg-stone-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Tải lại
          </button>
          <button
            type="button"
            disabled={saving || !dirty}
            onClick={handleSave}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow transition ${
              dirty
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-stone-800 text-stone-500 cursor-not-allowed'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Đang lưu...' : dirty ? 'Lưu & Áp dụng Live' : 'Đã đồng bộ'}
          </button>
        </div>
      </div>

      {/* Global default surfaces + Template download strip */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-3.5 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Vật liệu mặc định toàn bản đồ (Đường Mòn, Bờ Sông &amp; Cầu)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1 text-xs">
              <FieldHelpLabel label="Nền đường mòn" helpKey="terrainDefaultTrail" />
              <select
                value={draft.terrainSurfaces?.trailMaterialId || 'trail_dirt'}
                onChange={(e) =>
                  updateDraft((cfg) => {
                    cfg.terrainSurfaces.trailMaterialId = e.target.value;
                  })
                }
                className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
              >
                {trailMaterials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name.vi} ({m.blobSha256 ? '.glb' : m.style})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 text-xs">
              <FieldHelpLabel label="Bờ sông / hồ mặc định" helpKey="terrainDefaultBank" />
              <select
                value={draft.terrainSurfaces?.bankMaterialId || 'bank_sand'}
                onChange={(e) =>
                  updateDraft((cfg) => {
                    cfg.terrainSurfaces.bankMaterialId = e.target.value;
                  })
                }
                className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
              >
                {bankMaterials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name.vi} ({m.blobSha256 ? '.glb' : m.style})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 text-xs">
              <FieldHelpLabel label="Kiểu cầu sông sâu" helpKey="terrainDefaultBridge" />
              <select
                value={draft.terrainSurfaces?.bridgeMaterialId || 'bridge_timber'}
                onChange={(e) =>
                  updateDraft((cfg) => {
                    cfg.terrainSurfaces.bridgeMaterialId = e.target.value;
                  })
                }
                className="w-full rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
              >
                {bridgeMaterials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name.vi} ({m.blobSha256 ? '.glb' : m.style})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-3.5 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
            Tải File Mẫu Blender (.gltf — Chuẩn 1 unit = 1m, Y = 0)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TERRAIN_MATERIAL_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => handleDownloadTemplate(k)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-[11px] font-semibold text-stone-200 hover:border-sky-500/60 hover:text-sky-200"
              >
                <Download className="h-3 w-3 text-sky-400" />
                {KIND_META[k].short}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filter pills + Create buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setKindFilter('ALL')}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              kindFilter === 'ALL'
                ? 'bg-amber-500 text-stone-950'
                : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
            }`}
          >
            Tất cả ({materials.length})
          </button>
          {TERRAIN_MATERIAL_KINDS.map((k) => {
            const count = materials.filter((m) => m.kind === k).length;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  kindFilter === k
                    ? 'bg-amber-500 text-stone-950'
                    : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                }`}
              >
                {KIND_META[k].short} ({count})
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => handleCreateNew(kindFilter === 'ALL' ? 'GROUND' : kindFilter)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-500/50 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
        >
          <Plus className="h-3.5 w-3.5" />
          Tạo {kindFilter === 'ALL' ? 'Nền Đất' : KIND_META[kindFilter].short} mới
        </button>
      </div>

      {/* Main split pane */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left list */}
        <div className="lg:col-span-4 space-y-1.5 max-h-[640px] overflow-y-auto pr-1">
          {filteredMaterials.map((m) => {
            const active = selected?.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedId(m.id);
                  setUploadWarnings([]);
                }}
                className={`w-full text-left rounded-xl border p-2.5 transition flex items-center gap-3 ${
                  active
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-stone-800 bg-stone-900/70 hover:border-stone-700'
                }`}
              >
                <div
                  className="h-9 w-9 shrink-0 rounded-lg border border-white/15 shadow-inner"
                  style={{
                    background: `linear-gradient(135deg, ${m.color} 0%, ${m.accentColor} 100%)`,
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-stone-100">{m.name.vi}</span>
                    {m.blobSha256 && (
                      <span className="shrink-0 rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                        .GLB
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[9px] font-semibold ${KIND_META[m.kind].badge}`}
                    >
                      {KIND_META[m.kind].short}
                    </span>
                    <span className="truncate text-[10px] text-stone-400 font-mono">{m.id}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right inspector */}
        <div className="lg:col-span-8">
          {!selected ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-8 text-center text-sm text-stone-400">
              Chọn một vật liệu bên trái để xem trước và tuỳ chỉnh.
            </div>
          ) : (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/75 p-4 space-y-4">
              {/* Top row */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-stone-100">{selected.name.vi}</span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${KIND_META[selected.kind].badge}`}
                    >
                      {KIND_META[selected.kind].label}
                    </span>
                    {selected.isBuiltin && (
                      <span className="rounded bg-stone-800 px-2 py-0.5 text-[10px] text-stone-400">
                        Mặc định hệ thống
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400 mt-1">
                    {KIND_META[selected.kind].blenderGuide}
                  </p>
                </div>
                {!selected.isBuiltin && (
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Xoá
                  </button>
                )}
              </div>

              {/* Preview + GLB upload */}
              <div className="space-y-2.5">
                {selected.kind === 'GROUND_COVER' ? (
                  <GrassCoverPreview3D material={selected} />
                ) : selected.blobSha256 ? (
                  <GlbPreview3D
                    url={`/api/blobs/${selected.blobSha256}`}
                    scale={selected.kind === 'BRIDGE' ? 0.35 : 1}
                    offsetY={0}
                    rotationYDeg={0}
                    label={selected.modelMeta?.filename || selected.id}
                    className="h-56"
                  />
                ) : (
                  <ProceduralTilePreview material={selected} />
                )}

                <FieldHelpLabel label="Tải lên model / vật liệu 3D (.glb)" helpKey="terrainGlbUpload" />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".glb"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleUploadGlb(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Đang kiểm tra & tải lên...' : 'Upload file .glb (Blender)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate(selected.kind)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-700 bg-stone-800 px-3 py-2 text-xs font-semibold text-stone-200 hover:bg-stone-700"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-400" />
                    Tải mẫu {KIND_META[selected.kind].short}
                  </button>
                  {selected.blobSha256 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected((m) => {
                          m.blobSha256 = null;
                          delete m.modelMeta;
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
                    >
                      Gỡ .glb (về mặc định)
                    </button>
                  )}
                </div>

                {selected.blobSha256 && selected.modelMeta && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>{selected.modelMeta.filename}</strong> ({Math.round((selected.modelMeta.sizeBytes || 0) / 1024)} KB)
                      {selected.modelMeta.materialNames.length > 0 &&
                        ` • Materials: ${selected.modelMeta.materialNames.join(', ')}`}
                      {selected.modelMeta.nodeNames.length > 0 &&
                        ` • Nodes: ${selected.modelMeta.nodeNames.slice(0, 6).join(', ')}`}
                    </span>
                  </div>
                )}

                {uploadWarnings.length > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 space-y-1">
                    {uploadWarnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Editable properties */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1 text-xs">
                  <FieldHelpLabel label="Tên tiếng Việt" helpKey="terrainMatName" />
                  <input
                    type="text"
                    value={selected.name.vi}
                    onChange={(e) =>
                      updateSelected((m) => {
                        m.name.vi = e.target.value;
                      })
                    }
                    className="w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                  />
                </div>
                <div className="space-y-1 text-xs">
                  <FieldHelpLabel label="English Name" helpKey="terrainMatName" />
                  <input
                    type="text"
                    value={selected.name.en}
                    onChange={(e) =>
                      updateSelected((m) => {
                        m.name.en = e.target.value;
                      })
                    }
                    className="w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                  />
                </div>

                <div className="space-y-1 text-xs">
                  <FieldHelpLabel label="Màu chính (Albedo / Tint)" helpKey="terrainColor" />
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selected.color}
                      onChange={(e) =>
                        updateSelected((m) => {
                          m.color = e.target.value;
                        })
                      }
                      className="h-9 w-12 rounded-lg border border-stone-700 bg-stone-950 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={selected.color}
                      onChange={(e) =>
                        updateSelected((m) => {
                          if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) m.color = e.target.value;
                        })
                      }
                      className="flex-1 rounded-xl border border-stone-700 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-200"
                    />
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <FieldHelpLabel
                    label={
                      selected.kind === 'GROUND_COVER'
                        ? 'Màu Đá Cuội (Pebble Tint)'
                        : selected.kind === 'BRIDGE'
                          ? 'Màu Lan Can (Rail)'
                          : 'Màu Nhấn (Accent)'
                    }
                    helpKey="terrainAccentColor"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selected.accentColor}
                      onChange={(e) =>
                        updateSelected((m) => {
                          m.accentColor = e.target.value;
                        })
                      }
                      className="h-9 w-12 rounded-lg border border-stone-700 bg-stone-950 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={selected.accentColor}
                      onChange={(e) =>
                        updateSelected((m) => {
                          if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) m.accentColor = e.target.value;
                        })
                      }
                      className="flex-1 rounded-xl border border-stone-700 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-200"
                    />
                  </div>
                </div>

                {(selected.kind === 'GROUND' || selected.kind === 'TRAIL' || selected.kind === 'BANK') && (
                  <>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Hoa văn procedural mặc định" helpKey="terrainStyle" />
                      <select
                        value={selected.style}
                        onChange={(e) =>
                          updateSelected((m) => {
                            m.style = e.target.value as TerrainStyle;
                          })
                        }
                        className="w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                      >
                        {TERRAIN_STYLES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Kích thước 1 ô lặp (mét)" helpKey="terrainTileSizeM" />
                      <AdminNumericInput
                        value={selected.tileSizeM}
                        min={0.5}
                        max={32}
                        step={0.5}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.tileSizeM = v;
                          })
                        }
                      />
                    </div>
                  </>
                )}

                {selected.kind === 'BANK' && (
                  <div className="space-y-1 text-xs sm:col-span-2">
                    <FieldHelpLabel label="Độ rộng bờ mở rộng mỗi phía (mét, 1.0 – 8.0)" helpKey="terrainBankWidthExtra" />
                    <AdminNumericInput
                      value={selected.params.bankWidthExtra ?? 3.6}
                      min={1}
                      max={8}
                      step={0.2}
                      onChange={(v) =>
                        updateSelected((m) => {
                          m.params.bankWidthExtra = v;
                        })
                      }
                    />
                  </div>
                )}

                {selected.kind === 'GROUND_COVER' && (
                  <>
                    {/* Grass tip color */}
                    <div className="space-y-1 text-xs sm:col-span-2">
                      <FieldHelpLabel label="Màu Ngọn Cỏ (Grass Tip Gradient)" helpKey="terrainGrassTipColor" />
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={selected.params.grassTipColor || '#98db5c'}
                          onChange={(e) =>
                            updateSelected((m) => {
                              m.params.grassTipColor = e.target.value;
                            })
                          }
                          className="h-9 w-12 rounded-lg border border-stone-700 bg-stone-950 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={selected.params.grassTipColor || '#98db5c'}
                          onChange={(e) =>
                            updateSelected((m) => {
                              if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
                                m.params.grassTipColor = e.target.value;
                              }
                            })
                          }
                          className="flex-1 rounded-xl border border-stone-700 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-200"
                        />
                      </div>
                    </div>

                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Mật độ cỏ (0 – 2.0)" helpKey="terrainGrassDensity" />
                      <AdminNumericInput
                        value={selected.params.grassDensity ?? 1}
                        min={0}
                        max={2}
                        step={0.05}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.grassDensity = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Hệ số chiều cao lá cỏ (0.4 – 2.5)" helpKey="terrainGrassHeightMult" />
                      <AdminNumericInput
                        value={selected.params.grassHeightMult ?? 1}
                        min={0.4}
                        max={2.5}
                        step={0.05}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.grassHeightMult = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Scale cỏ nhỏ nhất (0.3 – 3.0)" helpKey="terrainGrassScaleRange" />
                      <AdminNumericInput
                        value={selected.params.grassScaleMin ?? 0.72}
                        min={0.3}
                        max={3}
                        step={0.05}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.grassScaleMin = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Scale cỏ lớn nhất (0.35 – 3.5)" helpKey="terrainGrassScaleRange" />
                      <AdminNumericInput
                        value={selected.params.grassScaleMax ?? 1.3}
                        min={0.35}
                        max={3.5}
                        step={0.05}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.grassScaleMax = v;
                          })
                        }
                      />
                    </div>

                    {/* Sway animation block */}
                    <div className="sm:col-span-2 rounded-xl border border-lime-500/30 bg-lime-950/20 p-3 space-y-3 mt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <FieldHelpLabel label="Animation Cỏ Đung Đưa & Rẽ Cỏ (Vertex Shader)" helpKey="terrainSwayPreset" />
                        <select
                          value={selected.params.swayPreset || 'BREEZE'}
                          onChange={(e) => {
                            const preset = e.target.value as GrassSwayPreset;
                            const d = SWAY_PRESET_LABELS[preset];
                            updateSelected((m) => {
                              m.params.swayPreset = preset;
                              m.params.windSpeed = d.windSpeed;
                              m.params.windStrength = d.windStrength;
                              m.params.gustStrength = d.gustStrength;
                            });
                          }}
                          className="rounded-lg border border-lime-600/50 bg-stone-950 px-2.5 py-1.5 text-xs font-semibold text-lime-200"
                        >
                          {GRASS_SWAY_PRESETS.map((pr) => (
                            <option key={pr} value={pr}>
                              {SWAY_PRESET_LABELS[pr].label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1 text-xs">
                          <FieldHelpLabel label="Tốc độ gió (0 – 6)" helpKey="terrainWindSpeed" />
                          <AdminNumericInput
                            value={selected.params.windSpeed ?? 2.0}
                            min={0}
                            max={6}
                            step={0.1}
                            onChange={(v) =>
                              updateSelected((m) => {
                                m.params.windSpeed = v;
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1 text-xs">
                          <FieldHelpLabel label="Độ nghiêng gió (0 – 0.6)" helpKey="terrainWindStrength" />
                          <AdminNumericInput
                            value={selected.params.windStrength ?? 0.18}
                            min={0}
                            max={0.6}
                            step={0.02}
                            onChange={(v) =>
                              updateSelected((m) => {
                                m.params.windStrength = v;
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1 text-xs">
                          <FieldHelpLabel label="Gió giật (0 – 0.3)" helpKey="terrainGustStrength" />
                          <AdminNumericInput
                            value={selected.params.gustStrength ?? 0.06}
                            min={0}
                            max={0.3}
                            step={0.01}
                            onChange={(v) =>
                              updateSelected((m) => {
                                m.params.gustStrength = v;
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1 text-xs">
                          <FieldHelpLabel label="Hướng gió (0° – 360°)" helpKey="terrainWindDirectionDeg" />
                          <AdminNumericInput
                            value={selected.params.windDirectionDeg ?? 35}
                            min={0}
                            max={360}
                            step={5}
                            onChange={(v) =>
                              updateSelected((m) => {
                                m.params.windDirectionDeg = v;
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1 text-xs">
                          <FieldHelpLabel label="Bán kính rẽ cỏ (m)" helpKey="terrainPlayerBendRadius" />
                          <AdminNumericInput
                            value={selected.params.playerBendRadius ?? 1.5}
                            min={0}
                            max={3.5}
                            step={0.1}
                            onChange={(v) =>
                              updateSelected((m) => {
                                m.params.playerBendRadius = v;
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1 text-xs">
                          <FieldHelpLabel label="Lực rạp khi đi qua" helpKey="terrainPlayerBendStrength" />
                          <AdminNumericInput
                            value={selected.params.playerBendStrength ?? 0.72}
                            min={0}
                            max={1.5}
                            step={0.05}
                            onChange={(v) =>
                              updateSelected((m) => {
                                m.params.playerBendStrength = v;
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Mật độ đá cuội (0 – 2.0)" helpKey="terrainPebbleDensity" />
                      <AdminNumericInput
                        value={selected.params.pebbleDensity ?? 0.25}
                        min={0}
                        max={2}
                        step={0.05}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.pebbleDensity = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Đá cuội nhỏ nhất (m)" helpKey="terrainPebbleScaleRange" />
                      <AdminNumericInput
                        value={selected.params.pebbleScaleMin ?? 0.07}
                        min={0.03}
                        max={0.6}
                        step={0.01}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.pebbleScaleMin = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs sm:col-span-2">
                      <FieldHelpLabel label="Đá cuội lớn nhất (m)" helpKey="terrainPebbleScaleRange" />
                      <AdminNumericInput
                        value={selected.params.pebbleScaleMax ?? 0.19}
                        min={0.04}
                        max={0.9}
                        step={0.01}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.pebbleScaleMax = v;
                          })
                        }
                      />
                    </div>
                  </>
                )}

                {selected.kind === 'WATER' && (
                  <>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Tốc độ chảy (flowSpeed)" helpKey="terrainWaterFlowSpeed" />
                      <AdminNumericInput
                        value={selected.params.flowSpeed ?? 0.95}
                        min={0}
                        max={3}
                        step={0.05}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.flowSpeed = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Độ rộng bọt bờ (foamWidth)" helpKey="terrainWaterFoamWidth" />
                      <AdminNumericInput
                        value={selected.params.foamWidth ?? 0.12}
                        min={0}
                        max={0.35}
                        step={0.01}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.foamWidth = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Độ trong đục (opacity)" helpKey="terrainWaterOpacity" />
                      <AdminNumericInput
                        value={selected.params.opacity ?? 0.85}
                        min={0.3}
                        max={1}
                        step={0.02}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.opacity = v;
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <FieldHelpLabel label="Độ lấp lánh (shimmerStrength)" helpKey="terrainWaterShimmer" />
                      <AdminNumericInput
                        value={selected.params.shimmerStrength ?? 0.55}
                        min={0}
                        max={1.5}
                        step={0.05}
                        onChange={(v) =>
                          updateSelected((m) => {
                            m.params.shimmerStrength = v;
                          })
                        }
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
