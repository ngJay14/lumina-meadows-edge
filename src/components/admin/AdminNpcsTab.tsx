import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  NPC_BLESSING_STATS,
  NPC_MOVEMENT_MODE_META,
  NPC_MOVEMENT_MODES,
  NPC_QUEST_KINDS,
  NPC_ROLE_META,
  NPC_ROLES,
  NPC_SERVICE_KINDS,
  NPC_SERVICE_META,
  sanitizeNpcDefinition,
  type NpcDefinition,
  type NpcServiceKind,
} from '../../../shared/npcTypes.mjs';
import { getAdminToken } from '../../net/adminClient';
import { useItemAssetStore } from '../../store/useItemAssetStore';
import { useNpcStore } from '../../store/useNpcStore';
import { GlbPreview3D } from './GlbPreview3D';
import { AdminJsonToolkit } from './AdminJsonToolkit';

interface AdminNpcsTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

function createBlankNpc(): NpcDefinition {
  const suffix = Date.now().toString(36).slice(-4);
  return sanitizeNpcDefinition({
    id: `npc_custom_${suffix}`,
    slug: `npc_custom_${suffix}`,
    role: 'MERCHANT',
    isEnabled: true,
    sortOrder: 20,
    name: { vi: 'NPC Mới', en: 'New NPC' },
    title: { vi: 'Cư Dân Lumina', en: 'Lumina Citizen' },
    description: { vi: 'Mô tả vai trò của NPC.', en: 'NPC role description.' },
    lore: { vi: 'Cốt truyện nhân vật NPC.', en: 'NPC background lore.' },
    defaultModelPath: '/models/npcs/npc_merchant.glb',
    services: {
      enabledServices: ['DIALOGUE_LORE', 'SHOP_BUY'],
      shopPriceMult: 1.0,
      sellBuybackMult: 1.0,
      manaStoneExchangeBonusPct: 0,
      acceptedSellTypes: ['WEAPON', 'MANA_STONE'],
      healFee: 0,
      healHpPct: 1.0,
      healStaminaPct: 1.0,
      healCooldownSec: 120,
      blessingBuff: { stat: 'NONE', mult: 1.2, durationSec: 90 },
      repairDiscountPct: 0,
      waypointFee: 0,
    },
    dialogue: {
      rootNodeId: 'root',
      nodes: [
        {
          id: 'root',
          speakerMood: 'FRIENDLY',
          loreTag: 'greeting',
          text: { vi: 'Chào lữ khách! Ngươi cần gì?', en: 'Greetings traveler! What do you need?' },
          options: [
            { id: 'opt_1', label: { vi: 'Xem hàng hóa', en: 'View wares' }, nextNodeId: null, triggerService: 'SHOP_BUY' },
          ],
        },
      ],
    },
    isBuiltin: false,
  });
}

export function AdminNpcsTab({ pushToast }: AdminNpcsTabProps) {
  const token = getAdminToken() || '';
  const onToast = pushToast;
  const [npcs, setNpcs] = useState<NpcDefinition[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<NpcDefinition | null>(null);
  const [subTab, setSubTab] = useState<'BASIC' | 'MODEL' | 'SERVICES' | 'SHOP' | 'DIALOGUE' | 'QUESTS'>('BASIC');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingGlb, setUploadingGlb] = useState(false);
  const [previewAnim, setPreviewAnim] = useState<string>('idle');
  const glbInputRef = useRef<HTMLInputElement>(null);

  const allItems = useItemAssetStore((s) => s.items);

  const loadNpcs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/npcs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.npcs)) {
        setNpcs(data.npcs);
        useNpcStore.getState().applyNpcList(data.npcs, data.version);
        if (data.npcs.length > 0) {
          setSelectedId((prev) => {
            const found = data.npcs.find((n: NpcDefinition) => n.id === prev);
            const target = found || data.npcs[0];
            setDraft(structuredClone(target));
            return target.id;
          });
        }
      } else {
        onToast('err', data?.error || 'Không tải được danh sách NPC.');
      }
    } catch (err) {
      onToast('err', `Lỗi tải NPC: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [token, onToast]);

  useEffect(() => {
    void loadNpcs();
  }, [loadNpcs]);

  const handleSelect = (npc: NpcDefinition) => {
    setSelectedId(npc.id);
    setDraft(structuredClone(npc));
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/npcs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ npc: draft }),
      });
      const data = await res.json();
      if (data?.ok) {
        setNpcs(data.npcs);
        useNpcStore.getState().applyNpcList(data.npcs, data.version);
        setSelectedId(data.npc.id);
        setDraft(structuredClone(data.npc));
        onToast('ok', `Đã lưu NPC "${data.npc.name.vi}" thành công!`);
      } else {
        onToast('err', data?.error || 'Không thể lưu NPC.');
      }
    } catch (err) {
      onToast('err', `Lỗi lưu NPC: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (npc: NpcDefinition) => {
    if (npc.isBuiltin) {
      onToast('err', 'Không thể xóa NPC gốc mặc định (có thể tắt isEnabled).');
      return;
    }
    if (!window.confirm(`Xóa NPC "${npc.name.vi}"?`)) return;
    try {
      const res = await fetch(`/api/admin/npcs/${encodeURIComponent(npc.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.ok) {
        setNpcs(data.npcs);
        useNpcStore.getState().applyNpcList(data.npcs, data.version);
        if (data.npcs.length > 0) handleSelect(data.npcs[0]);
        else setDraft(null);
        onToast('ok', 'Đã xóa NPC.');
      } else {
        onToast('err', data?.error || 'Lỗi xóa NPC.');
      }
    } catch (err) {
      onToast('err', `Lỗi xóa NPC: ${(err as Error).message}`);
    }
  };

  const handleUploadGlb = async (file: File) => {
    if (!draft) return;
    setUploadingGlb(true);
    try {
      const buf = await file.arrayBuffer();
      const res = await fetch('/api/admin/npcs/upload-glb', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'x-asset-filename': encodeURIComponent(file.name),
        },
        body: buf,
      });
      const data = await res.json();
      if (data?.ok && data.sha256) {
        setDraft({
          ...draft,
          blobSha256: data.sha256,
          modelUrl: `/api/blobs/${data.sha256}`,
          modelMeta: data.meta || {},
        });
        onToast('ok', `Đã upload model 3D (${file.name})! Nhấn Lưu để áp dụng.`);
      } else {
        onToast('err', data?.error || 'Upload GLB thất bại.');
      }
    } catch (err) {
      onToast('err', `Lỗi upload GLB: ${(err as Error).message}`);
    } finally {
      setUploadingGlb(false);
    }
  };

  const toggleService = (svc: NpcServiceKind) => {
    if (!draft) return;
    const cur = draft.services.enabledServices;
    const exists = cur.includes(svc);
    const next = exists ? (cur.length > 1 ? cur.filter((x) => x !== svc) : cur) : [...cur, svc];
    setDraft({ ...draft, services: { ...draft.services, enabledServices: next } });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Sidebar: NPC Roster */}
      <div className="lg:col-span-3 rounded-2xl bg-slate-900/90 border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
            <Users className="w-4 h-4" />
            Kho NPC ({npcs.length})
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void loadNpcs()}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              title="Tải lại"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                const blank = createBlankNpc();
                setSelectedId(blank.id);
                setDraft(blank);
              }}
              className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm
            </button>
          </div>
        </div>

        <div className="space-y-1.5 max-h-[68vh] overflow-y-auto pr-0.5">
          {npcs.map((n) => {
            const meta = NPC_ROLE_META[n.role] || NPC_ROLE_META.CUSTOM;
            const active = selectedId === n.id;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => handleSelect(n)}
                className={`w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-amber-500/15 border-amber-400/80 text-amber-100'
                    : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate flex items-center gap-1.5">
                    <span>{meta.badge}</span>
                    <span>{n.name.vi}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {meta.label.vi} · {n.services.enabledServices.length} dịch vụ
                  </div>
                </div>
                {!n.isEnabled && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 shrink-0">Ẩn</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Main Editor */}
      <div className="lg:col-span-9 rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-4">
        {!draft ? (
          <div className="p-10 text-center text-xs text-slate-400">Chọn một NPC để chỉnh sửa hoặc tạo mới.</div>
        ) : (
          <>
            {/* Top Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-extrabold text-amber-200 flex items-center gap-2">
                  <span>{NPC_ROLE_META[draft.role]?.badge}</span>
                  <span>{draft.name.vi}</span>
                  <span className="text-[10px] font-mono text-slate-400">({draft.id})</span>
                </h3>
                <div className="text-[11px] text-slate-400">{draft.title.vi}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <AdminJsonToolkit
                  sectionName="NPC Definition"
                  filePrefix={`npc_${draft.slug}`}
                  sampleData={draft}
                  currentData={draft}
                  onApply={(parsed) => setDraft(sanitizeNpcDefinition(parsed))}
                  guideText="Import/Export toàn bộ cấu hình NPC (model, services, shopOffers, dialogue, quests)."
                  compact
                />
                <button
                  type="button"
                  onClick={() => {
                    const copy = sanitizeNpcDefinition({
                      ...structuredClone(draft),
                      id: `npc_copy_${Date.now().toString(36).slice(-4)}`,
                      slug: `${draft.slug}_copy_${Date.now().toString(36).slice(-3)}`,
                      isBuiltin: false,
                      name: { vi: `${draft.name.vi} (Bản sao)`, en: `${draft.name.en} (Copy)` },
                    });
                    setSelectedId(copy.id);
                    setDraft(copy);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" /> Nhân bản
                </button>
                {!draft.isBuiltin && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(draft)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Xóa
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Đang lưu...' : 'Lưu NPC'}
                </button>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['BASIC', 'Thông tin & Di chuyển'],
                  ['MODEL', 'Model 3D & Animation'],
                  ['SERVICES', 'Dịch vụ & Hồi phục'],
                  ['SHOP', `Mua & Barter (${draft.shopOffers.length})`],
                  ['DIALOGUE', `Hội thoại & Lore (${draft.dialogue.nodes.length})`],
                  ['QUESTS', `Nhiệm vụ (${draft.quests.length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubTab(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                    subTab === id
                      ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* SUB-TAB 1: BASIC */}
            {subTab === 'BASIC' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Tên NPC (VI)</span>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={draft.name.vi}
                    onChange={(e) => setDraft({ ...draft, name: { ...draft.name, vi: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">NPC Name (EN)</span>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={draft.name.en}
                    onChange={(e) => setDraft({ ...draft, name: { ...draft.name, en: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Danh hiệu (VI)</span>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={draft.title.vi}
                    onChange={(e) => setDraft({ ...draft, title: { ...draft.title, vi: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Title (EN)</span>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={draft.title.en}
                    onChange={(e) => setDraft({ ...draft, title: { ...draft.title, en: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Vai trò (Role)</span>
                  <select
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={draft.role}
                    onChange={(e) => setDraft({ ...draft, role: e.target.value as NpcDefinition['role'] })}
                  >
                    {NPC_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {NPC_ROLE_META[r].badge} {NPC_ROLE_META[r].label.vi} ({r})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Chế độ di chuyển mặc định</span>
                  <select
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={draft.interaction.defaultMovementMode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        interaction: {
                          ...draft.interaction,
                          defaultMovementMode: e.target.value as NpcDefinition['interaction']['defaultMovementMode'],
                        },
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
                <div className="grid grid-cols-3 gap-2 md:col-span-2">
                  <label className="space-y-1">
                    <span className="text-slate-400">Tầm tương tác (m)</span>
                    <input
                      type="number"
                      step="0.2"
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                      value={draft.interaction.interactRadius}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          interaction: { ...draft.interaction, interactRadius: Number(e.target.value) || 3.4 },
                        })
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Tốc độ đi bộ (m/s)</span>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                      value={draft.interaction.defaultMoveSpeed}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          interaction: { ...draft.interaction, defaultMoveSpeed: Number(e.target.value) || 2.0 },
                        })
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Màu Minimap</span>
                    <input
                      type="color"
                      className="w-full h-8 rounded bg-slate-950 border border-slate-700"
                      value={draft.interaction.markerColorHex}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          interaction: { ...draft.interaction, markerColorHex: e.target.value },
                        })
                      }
                    />
                  </label>
                </div>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-slate-400">Tiểu sử / Cốt truyện (VI)</span>
                  <textarea
                    rows={2}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={draft.lore.vi}
                    onChange={(e) => setDraft({ ...draft, lore: { ...draft.lore, vi: e.target.value } })}
                  />
                </label>
                <label className="flex items-center gap-2 md:col-span-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-emerald-400 w-4 h-4"
                    checked={draft.isEnabled}
                    onChange={(e) => setDraft({ ...draft, isEnabled: e.target.checked })}
                  />
                  <span className="font-semibold text-slate-200">Kích hoạt NPC này trong thế giới game</span>
                </label>
              </div>
            )}

            {/* SUB-TAB 2: MODEL 3D */}
            {subTab === 'MODEL' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <div className="h-64 rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                    <GlbPreview3D
                      url={draft.modelUrl || draft.defaultModelPath}
                      scale={draft.transform.scale}
                      offsetY={draft.transform.offsetY}
                      rotationYDeg={draft.transform.rotationYDeg || 0}
                      preferredClipName={previewAnim}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(['idle', 'walk', 'talk', 'greet', 'trade', 'work'] as const).map((clip) => (
                      <button
                        key={clip}
                        type="button"
                        onClick={() => setPreviewAnim(draft.animations[clip] || clip)}
                        className={`px-2 py-1 rounded text-[10px] font-mono border ${
                          previewAnim === (draft.animations[clip] || clip)
                            ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                            : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        ▶ {clip}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={glbInputRef}
                      type="file"
                      accept=".glb"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadGlb(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingGlb}
                      onClick={() => glbInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" /> {uploadingGlb ? 'Đang tải...' : 'Upload .GLB mới'}
                    </button>
                    <a
                      href="/api/admin/gltf-template?category=npc_character"
                      download="lumina_npc_template.gltf"
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-200 font-bold flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Tải mẫu .glTF
                    </a>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-slate-400">Đường dẫn model mặc định</span>
                    <select
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono"
                      value={draft.defaultModelPath}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          defaultModelPath: e.target.value,
                          blobSha256: null,
                          modelUrl: e.target.value,
                        })
                      }
                    >
                      <option value="/models/npcs/npc_merchant.glb">/models/npcs/npc_merchant.glb</option>
                      <option value="/models/npcs/npc_blacksmith.glb">/models/npcs/npc_blacksmith.glb</option>
                      <option value="/models/npcs/npc_chronicler.glb">/models/npcs/npc_chronicler.glb</option>
                      <option value="/models/npcs/npc_alchemist.glb">/models/npcs/npc_alchemist.glb</option>
                      <option value="/models/npcs/npc_scout.glb">/models/npcs/npc_scout.glb</option>
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-400">Tỉ lệ (Scale)</span>
                      <input
                        type="number"
                        step="0.05"
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                        value={draft.transform.scale}
                        onChange={(e) =>
                          setDraft({ ...draft, transform: { ...draft.transform, scale: Number(e.target.value) || 1 } })
                        }
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">Offset Y</span>
                      <input
                        type="number"
                        step="0.05"
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                        value={draft.transform.offsetY}
                        onChange={(e) =>
                          setDraft({ ...draft, transform: { ...draft.transform, offsetY: Number(e.target.value) || 0 } })
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 3: SERVICES & HEAL COOLDOWN */}
            {subTab === 'SERVICES' && (
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="font-bold text-amber-300">Bật/Tắt Hành Động Tương Tác Của NPC</div>
                  <div className="flex flex-wrap gap-1.5">
                    {NPC_SERVICE_KINDS.map((svc) => {
                      const active = draft.services.enabledServices.includes(svc);
                      return (
                        <button
                          key={svc}
                          type="button"
                          onClick={() => toggleService(svc)}
                          className={`px-2.5 py-1.5 rounded-lg border font-bold transition ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          {active ? '✓ ' : ''}{NPC_SERVICE_META[svc].label.vi}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-slate-400">Hệ số giá bán (×)</span>
                    <input
                      type="number"
                      step="0.05"
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                      value={draft.services.shopPriceMult}
                      onChange={(e) =>
                        setDraft({ ...draft, services: { ...draft.services, shopPriceMult: Number(e.target.value) || 1 } })
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Hệ số thu mua (×)</span>
                    <input
                      type="number"
                      step="0.05"
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                      value={draft.services.sellBuybackMult}
                      onChange={(e) =>
                        setDraft({ ...draft, services: { ...draft.services, sellBuybackMult: Number(e.target.value) || 1 } })
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Bonus đổi Ma Thạch (%)</span>
                    <input
                      type="number"
                      step="5"
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                      value={draft.services.manaStoneExchangeBonusPct}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          services: { ...draft.services, manaStoneExchangeBonusPct: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-emerald-300 font-semibold">Cooldown Hồi Phục (giây)</span>
                    <input
                      type="number"
                      min={0}
                      max={3600}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-emerald-500/40 font-mono"
                      value={draft.services.healCooldownSec}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          services: { ...draft.services, healCooldownSec: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Phí Hồi Phục</span>
                    <input
                      type="number"
                      min={0}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                      value={draft.services.healFee}
                      onChange={(e) =>
                        setDraft({ ...draft, services: { ...draft.services, healFee: Math.max(0, Number(e.target.value) || 0) } })
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Ban Phước Buff</span>
                    <select
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700"
                      value={draft.services.blessingBuff.stat}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          services: {
                            ...draft.services,
                            blessingBuff: {
                              ...draft.services.blessingBuff,
                              stat: e.target.value as NpcDefinition['services']['blessingBuff']['stat'],
                            },
                          },
                        })
                      }
                    >
                      {NPC_BLESSING_STATS.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            {/* SUB-TAB 4: SHOP & BARTER OFFERS */}
            {subTab === 'SHOP' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-amber-300">Danh Sách Mua Bán & Trao Đổi (Barter)</div>
                  <button
                    type="button"
                    onClick={() => {
                      const firstItemId = allItems[0]?.id || 'item_health_potion';
                      setDraft({
                        ...draft,
                        shopOffers: [
                          ...draft.shopOffers,
                          {
                            id: `offer_${Date.now().toString(36).slice(-4)}`,
                            mode: 'BUY',
                            itemId: firstItemId,
                            qty: 1,
                            priceOverride: 25,
                            discountPct: 0,
                            barterCosts: [],
                            minLevel: 1,
                            maxStockPerSession: 0,
                            enabled: true,
                          },
                        ],
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm mặt hàng
                  </button>
                </div>

                {draft.shopOffers.map((offer, idx) => (
                  <div
                    key={offer.id}
                    className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Loại</span>
                        <select
                          className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700"
                          value={offer.mode}
                          onChange={(e) => {
                            const next = [...draft.shopOffers];
                            next[idx] = { ...offer, mode: e.target.value === 'BARTER' ? 'BARTER' : 'BUY' };
                            setDraft({ ...draft, shopOffers: next });
                          }}
                        >
                          <option value="BUY">Mua bằng tiền</option>
                          <option value="BARTER">Đổi vật phẩm</option>
                        </select>
                      </label>
                      <label className="space-y-0.5 sm:col-span-2">
                        <span className="text-[10px] text-slate-400">Vật phẩm bán/nhận</span>
                        <select
                          className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700"
                          value={offer.itemId}
                          onChange={(e) => {
                            const next = [...draft.shopOffers];
                            next[idx] = { ...offer, itemId: e.target.value };
                            setDraft({ ...draft, shopOffers: next });
                          }}
                        >
                          {allItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name.vi} ({it.itemType})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">SL</span>
                        <input
                          type="number"
                          min={1}
                          className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono"
                          value={offer.qty}
                          onChange={(e) => {
                            const next = [...draft.shopOffers];
                            next[idx] = { ...offer, qty: Math.max(1, Number(e.target.value) || 1) };
                            setDraft({ ...draft, shopOffers: next });
                          }}
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Giá (BUY)</span>
                        <input
                          type="number"
                          min={0}
                          disabled={offer.mode === 'BARTER'}
                          className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono disabled:opacity-40"
                          value={offer.priceOverride ?? 0}
                          onChange={(e) => {
                            const next = [...draft.shopOffers];
                            next[idx] = { ...offer, priceOverride: Math.max(0, Number(e.target.value) || 0) };
                            setDraft({ ...draft, shopOffers: next });
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, shopOffers: draft.shopOffers.filter((_, i) => i !== idx) })
                        }
                        className="px-2 py-1.5 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-200 font-bold"
                      >
                        Xóa
                      </button>
                    </div>

                    {offer.mode === 'BARTER' && (
                      <div className="pl-2 border-l-2 border-purple-500/50 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-purple-300">Nguyên liệu cần đổi:</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...draft.shopOffers];
                              next[idx] = {
                                ...offer,
                                barterCosts: [
                                  ...offer.barterCosts,
                                  { itemId: allItems[0]?.id || 'mana_stone_dew', qty: 1 },
                                ],
                              };
                              setDraft({ ...draft, shopOffers: next });
                            }}
                            className="text-[10px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-200 font-bold"
                          >
                            + Nguyên liệu
                          </button>
                        </div>
                        {offer.barterCosts.map((c, ci) => (
                          <div key={ci} className="flex items-center gap-2">
                            <select
                              className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-700"
                              value={c.itemId}
                              onChange={(e) => {
                                const next = [...draft.shopOffers];
                                const costs = [...offer.barterCosts];
                                costs[ci] = { ...c, itemId: e.target.value };
                                next[idx] = { ...offer, barterCosts: costs };
                                setDraft({ ...draft, shopOffers: next });
                              }}
                            >
                              {allItems.map((it) => (
                                <option key={it.id} value={it.id}>{it.name.vi}</option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={1}
                              className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono"
                              value={c.qty}
                              onChange={(e) => {
                                const next = [...draft.shopOffers];
                                const costs = [...offer.barterCosts];
                                costs[ci] = { ...c, qty: Math.max(1, Number(e.target.value) || 1) };
                                next[idx] = { ...offer, barterCosts: costs };
                                setDraft({ ...draft, shopOffers: next });
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...draft.shopOffers];
                                next[idx] = { ...offer, barterCosts: offer.barterCosts.filter((_, j) => j !== ci) };
                                setDraft({ ...draft, shopOffers: next });
                              }}
                              className="text-rose-300 text-xs px-1.5"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* SUB-TAB 5: DIALOGUE & LORE */}
            {subTab === 'DIALOGUE' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-sky-300">Cây Hội Thoại & Cốt Truyện (Song ngữ VI/EN)</div>
                  <button
                    type="button"
                    onClick={() => {
                      const nodeId = `node_${Date.now().toString(36).slice(-4)}`;
                      setDraft({
                        ...draft,
                        dialogue: {
                          ...draft.dialogue,
                          nodes: [
                            ...draft.dialogue.nodes,
                            {
                              id: nodeId,
                              speakerMood: 'FRIENDLY',
                              loreTag: 'lore',
                              text: { vi: 'Nội dung hội thoại mới...', en: 'New dialogue text...' },
                              options: [],
                            },
                          ],
                        },
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm nhánh thoại
                  </button>
                </div>

                {draft.dialogue.nodes.map((node, ni) => (
                  <div key={node.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-amber-300">Node: {node.id}</span>
                      {ni > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              dialogue: {
                                ...draft.dialogue,
                                nodes: draft.dialogue.nodes.filter((_, idx) => idx !== ni),
                              },
                            })
                          }
                          className="text-rose-300 text-[11px] font-bold"
                        >
                          Xóa nhánh
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Lời thoại (VI)"
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700"
                      value={node.text.vi}
                      onChange={(e) => {
                        const nodes = [...draft.dialogue.nodes];
                        nodes[ni] = { ...node, text: { ...node.text, vi: e.target.value } };
                        setDraft({ ...draft, dialogue: { ...draft.dialogue, nodes } });
                      }}
                    />
                    <textarea
                      rows={2}
                      placeholder="Dialogue (EN)"
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700"
                      value={node.text.en}
                      onChange={(e) => {
                        const nodes = [...draft.dialogue.nodes];
                        nodes[ni] = { ...node, text: { ...node.text, en: e.target.value } };
                        setDraft({ ...draft, dialogue: { ...draft.dialogue, nodes } });
                      }}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* SUB-TAB 6: BOUNTY QUESTS */}
            {subTab === 'QUESTS' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-rose-300">Nhiệm Vụ Săn Thưởng (Event-Driven)</div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft({
                        ...draft,
                        quests: [
                          ...draft.quests,
                          {
                            id: `quest_${Date.now().toString(36).slice(-4)}`,
                            title: { vi: 'Nhiệm vụ mới', en: 'New Quest' },
                            description: { vi: 'Mô tả mục tiêu nhiệm vụ.', en: 'Quest objective description.' },
                            kind: 'KILL_MOB',
                            targetId: 'ANY',
                            targetLabel: { vi: 'Quái vật bất kỳ', en: 'Any Monster' },
                            targetCount: 5,
                            rewardCurrency: 100,
                            rewardExp: 120,
                            rewardItems: [],
                            repeatable: true,
                            enabled: true,
                          },
                        ],
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm nhiệm vụ
                  </button>
                </div>

                {draft.quests.map((q, qi) => (
                  <div key={q.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        className="sm:col-span-2 px-2 py-1 rounded bg-slate-900 border border-slate-700"
                        value={q.title.vi}
                        onChange={(e) => {
                          const quests = [...draft.quests];
                          quests[qi] = { ...q, title: { ...q.title, vi: e.target.value } };
                          setDraft({ ...draft, quests });
                        }}
                      />
                      <select
                        className="px-2 py-1 rounded bg-slate-900 border border-slate-700"
                        value={q.kind}
                        onChange={(e) => {
                          const quests = [...draft.quests];
                          quests[qi] = { ...q, kind: e.target.value as NpcDefinition['quests'][number]['kind'] };
                          setDraft({ ...draft, quests });
                        }}
                      >
                        {NPC_QUEST_KINDS.map((k) => (
                          <option key={k} value={k}>{k}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, quests: draft.quests.filter((_, i) => i !== qi) })}
                        className="px-2 py-1 rounded bg-rose-950/70 text-rose-200 font-bold"
                      >
                        Xóa
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Số lượng mục tiêu</span>
                        <input
                          type="number"
                          min={1}
                          className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono"
                          value={q.targetCount}
                          onChange={(e) => {
                            const quests = [...draft.quests];
                            quests[qi] = { ...q, targetCount: Math.max(1, Number(e.target.value) || 1) };
                            setDraft({ ...draft, quests });
                          }}
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Thưởng tiền tệ</span>
                        <input
                          type="number"
                          min={0}
                          className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono"
                          value={q.rewardCurrency}
                          onChange={(e) => {
                            const quests = [...draft.quests];
                            quests[qi] = { ...q, rewardCurrency: Math.max(0, Number(e.target.value) || 0) };
                            setDraft({ ...draft, quests });
                          }}
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-slate-400">Thưởng EXP</span>
                        <input
                          type="number"
                          min={0}
                          className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono"
                          value={q.rewardExp}
                          onChange={(e) => {
                            const quests = [...draft.quests];
                            quests[qi] = { ...q, rewardExp: Math.max(0, Number(e.target.value) || 0) };
                            setDraft({ ...draft, quests });
                          }}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
