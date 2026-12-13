import { ChangeEvent, useCallback, useEffect, useState } from 'react';
import {
  Coins,
  Download,
  Gem,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ITEM_RARITIES,
  ITEM_RARITY_META,
  type CurrencyDefinition,
  type ItemAssetDefinition,
  type ItemRarity,
} from '../../../shared/itemAssetTypes.mjs';
import {
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  type AssetAmbientVfxPreset,
} from '../../../shared/mapAssetTypes.mjs';
import {
  deleteAdminItemAsset,
  downloadAdminGltfTemplate,
  fetchAdminItemCatalog,
  saveAdminCurrency,
  saveAdminItemAsset,
  uploadAdminItemGlb,
  uploadAdminItemIcon,
} from '../../net/adminClient';
import { applyLiveItemCatalog } from '../../store/useItemAssetStore';
import { AdminNumericInput } from './AdminNumericInput';
import { AdminLoreMetaSection } from './AdminLoreMetaSection';
import { AssetMediaViewer } from './AssetMediaViewer';
import { FieldHelpLabel } from './FieldHelpLabel';

interface AdminEconomyTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

function createBlankManaStone(): ItemAssetDefinition {
  const id = `mana_stone_${Date.now().toString(36)}`;
  return {
    id,
    slug: id,
    itemType: 'MANA_STONE',
    weaponClass: null,
    rarity: 'RARE',
    name: { vi: 'Ma Thạch Mới', en: 'New Mana Stone' },
    description: { vi: 'Ma thạch rớt từ quái, đổi lấy tiền tệ chính tại Cửa Hàng.', en: 'Mana Stone dropped by monsters, exchanged for currency at Shop.' },
    colorHex: '#a855f7',
    iconBlobSha256: null,
    iconUrl: '/icons/items/mana_stone_void.png',
    modelBlobSha256: null,
    defaultModelPath: '/models/mana_stone_void.glb',
    modelUrl: '/models/mana_stone_void.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { defaultScale: 0.85, offsetY: 0, rotationYDeg: 0, tintHex: '', emissiveHex: '' },
    animation: { idleDropClip: 'idle_spin', equipSwingClip: '', useClip: '', breakClip: '', animSpeed: 1, crossfadeSec: 0.15 },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#a855f7', intensity: 1, speed: 1, radius: 0.75 },
    stats: { exchangeValue: 30, tier: 5 },
    buyPrice: 0,
    sellPrice: 30,
    shopEnabled: false,
    stackable: true,
    maxStack: 999,
    cooldownSec: 0,
    isBuiltin: false,
  };
}

export function AdminEconomyTab({ pushToast }: AdminEconomyTabProps) {
  const [section, setSection] = useState<'CURRENCY' | 'MANA_STONES'>('CURRENCY');
  const [currencies, setCurrencies] = useState<CurrencyDefinition[]>([]);
  const [manaStones, setManaStones] = useState<ItemAssetDefinition[]>([]);
  const [curDraft, setCurDraft] = useState<CurrencyDefinition | null>(null);
  const [msDraft, setMsDraft] = useState<ItemAssetDefinition>(() => createBlankManaStone());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminItemCatalog();
    if (res.ok) {
      const curs = res.currencies ?? [];
      const stones = (res.items ?? []).filter((i) => i.itemType === 'MANA_STONE');
      setCurrencies(curs);
      setManaStones(stones);
      applyLiveItemCatalog(res.currencies, res.items, res.version);
      if (curs[0]) setCurDraft((prev) => curs.find((c) => c.id === prev?.id) ?? curs[0]);
      if (stones[0]) setMsDraft((prev) => stones.find((s) => s.id === prev.id) ?? stones[0]);
    } else {
      pushToast('err', res.error || 'Lỗi tải Tiền Tệ & Ma Thạch.');
    }
    setLoading(false);
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleUploadGlb = async (e: ChangeEvent<HTMLInputElement>, target: 'CURRENCY' | 'MANA_STONE') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await uploadAdminItemGlb(file);
    if (!res.ok || !res.sha256 || !res.url) {
      pushToast('err', res.error || 'Upload .glb thất bại.');
      return;
    }
    if (target === 'CURRENCY') {
      setCurDraft((p) => (p ? { ...p, modelBlobSha256: res.sha256!, modelUrl: res.url!, modelMeta: res.modelMeta ?? p.modelMeta } : p));
    } else {
      setMsDraft((p) => ({ ...p, modelBlobSha256: res.sha256!, modelUrl: res.url!, modelMeta: res.modelMeta ?? p.modelMeta }));
    }
    pushToast('ok', 'Đã tải model 3D (.glb) thành công!');
  };

  const handleUploadIcon = async (e: ChangeEvent<HTMLInputElement>, target: 'CURRENCY' | 'MANA_STONE') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await uploadAdminItemIcon(file);
    if (!res.ok || !res.sha256 || !res.url) {
      pushToast('err', res.error || 'Upload ảnh icon thất bại.');
      return;
    }
    if (target === 'CURRENCY') {
      setCurDraft((p) => (p ? { ...p, iconBlobSha256: res.sha256!, iconUrl: res.url! } : p));
    } else {
      setMsDraft((p) => ({ ...p, iconBlobSha256: res.sha256!, iconUrl: res.url! }));
    }
    pushToast('ok', 'Đã tải ảnh Icon 2D thành công!');
  };

  const handleSaveCurrency = async () => {
    if (!curDraft) return;
    setSaving(true);
    const res = await saveAdminCurrency(curDraft);
    setSaving(false);
    if (!res.ok) {
      pushToast('err', res.error || 'Lưu tiền tệ thất bại.');
      return;
    }
    if (res.currencies) setCurrencies(res.currencies);
    if (res.currency) setCurDraft(res.currency);
    applyLiveItemCatalog(res.currencies, res.items, res.version);
    pushToast('ok', `Đã lưu & đồng bộ Tiền Tệ: ${curDraft.name.vi}`);
  };

  const handleSaveManaStone = async () => {
    setSaving(true);
    const payload: ItemAssetDefinition = {
      ...msDraft,
      itemType: 'MANA_STONE',
      sellPrice: msDraft.stats.exchangeValue ?? msDraft.sellPrice ?? 10,
    };
    const res = await saveAdminItemAsset(payload);
    setSaving(false);
    if (!res.ok || !res.items) {
      pushToast('err', res.error || 'Lưu Ma Thạch thất bại.');
      return;
    }
    const stones = res.items.filter((i) => i.itemType === 'MANA_STONE');
    setManaStones(stones);
    if (res.item) setMsDraft(res.item);
    applyLiveItemCatalog(res.currencies, res.items, res.version);
    pushToast('ok', `Đã lưu & đồng bộ Ma Thạch: ${msDraft.name.vi}`);
  };

  const handleDeleteManaStone = async () => {
    if (msDraft.isBuiltin) return;
    const res = await deleteAdminItemAsset(msDraft.id);
    if (!res.ok || !res.items) {
      pushToast('err', res.error || 'Xóa Ma Thạch thất bại.');
      return;
    }
    const stones = res.items.filter((i) => i.itemType === 'MANA_STONE');
    setManaStones(stones);
    if (stones[0]) setMsDraft(stones[0]);
    applyLiveItemCatalog(res.currencies, res.items, res.version);
    pushToast('ok', 'Đã xóa Ma Thạch.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-stone-900/80 border border-stone-700/80">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('CURRENCY')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition ${
              section === 'CURRENCY'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-stone-950 border-stone-700 text-stone-400'
            }`}
          >
            <Coins className="w-4 h-4" /> Tiền Tệ Chính ({currencies.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('MANA_STONES')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition ${
              section === 'MANA_STONES'
                ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                : 'bg-stone-950 border-stone-700 text-stone-400'
            }`}
          >
            <Gem className="w-4 h-4" /> Kho Ma Thạch ({manaStones.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void downloadAdminGltfTemplate('currency_mana_stone', 'lumina_currency_mana_stone_template.gltf')}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-bold text-amber-200"
          >
            <Download className="w-3.5 h-3.5" /> Tải Mẫu 3D Tiền Tệ / Ma Thạch (.gltf)
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {section === 'CURRENCY' && curDraft && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 rounded-xl bg-stone-900/75 border border-stone-700/80">
          <div className="lg:col-span-5">
            <AssetMediaViewer
              modelUrl={curDraft.modelUrl}
              iconUrl={curDraft.iconUrl}
              scale={curDraft.transform.defaultScale}
              offsetY={curDraft.transform.offsetY}
              rotationYDeg={curDraft.transform.rotationYDeg}
              assetVfx={curDraft.ambientVfx}
              accentColor={curDraft.colorHex || '#facc15'}
              title={curDraft.name.vi || curDraft.name.en}
              symbol={curDraft.symbol}
              heightClass="h-64"
              empty3DContent={
                <div className="w-full h-full flex flex-col items-center justify-center text-stone-500 text-xs gap-2">
                  <Coins className="w-10 h-10 text-amber-400/60" />
                  <span>Đang dùng tinh thể 3D mặc định ({curDraft.symbol})</span>
                  <span className="text-[10px]">Tải lên file .glb để thay model 3D riêng</span>
                </div>
              }
              onClearIcon={
                curDraft.iconBlobSha256
                  ? () =>
                      setCurDraft((p) =>
                        p ? { ...p, iconBlobSha256: null, iconUrl: '/icons/items/currency_lumina_shard.png' } : p
                      )
                  : undefined
              }
            />
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldHelpLabel label="Tên Tiền Tệ (VI)" helpKey="currencyNameVi" />
                <input
                  type="text"
                  value={curDraft.name.vi}
                  onChange={(e) => setCurDraft((p) => (p ? { ...p, name: { ...p.name, vi: e.target.value } } : p))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                />
              </div>
              <div>
                <FieldHelpLabel label="Currency Name (EN)" helpKey="currencyNameEn" />
                <input
                  type="text"
                  value={curDraft.name.en}
                  onChange={(e) => setCurDraft((p) => (p ? { ...p, name: { ...p.name, en: e.target.value } } : p))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <FieldHelpLabel label="Ký hiệu (Symbol)" helpKey="currencySymbol" />
                <input
                  type="text"
                  value={curDraft.symbol}
                  onChange={(e) => setCurDraft((p) => (p ? { ...p, symbol: e.target.value } : p))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-amber-300 font-bold"
                />
              </div>
              <div>
                <FieldHelpLabel label="Màu sắc" helpKey="currencyColorHex" />
                <input
                  type="color"
                  value={curDraft.colorHex || '#facc15'}
                  onChange={(e) => setCurDraft((p) => (p ? { ...p, colorHex: e.target.value } : p))}
                  className="w-full h-8 rounded-lg bg-stone-950 border border-stone-700 cursor-pointer"
                />
              </div>
              <div>
                <FieldHelpLabel label="Hào quang 3D" helpKey="currencyAmbientVfx" />
                <select
                  value={curDraft.ambientVfx.preset}
                  onChange={(e) => setCurDraft((p) => (p ? { ...p, ambientVfx: { ...p.ambientVfx, preset: e.target.value as AssetAmbientVfxPreset } } : p))}
                  className="w-full px-2 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                >
                  {ASSET_AMBIENT_VFX_PRESETS.map((pr) => (
                    <option key={pr} value={pr}>{ASSET_AMBIENT_VFX_META[pr]?.name.vi || pr}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <FieldHelpLabel label="Model 3D (.glb) & Ảnh Icon 2D" helpKey="itemMediaUpload" />
              <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-xs font-bold text-sky-200">
                <Upload className="w-3.5 h-3.5" /> Tải Model 3D (.glb)
                <input type="file" accept=".glb" className="hidden" onChange={(e) => void handleUploadGlb(e, 'CURRENCY')} />
              </label>
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/60 text-xs font-bold text-purple-200">
                <ImageIcon className="w-3.5 h-3.5" /> Tải Ảnh Icon 2D
                <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" className="hidden" onChange={(e) => void handleUploadIcon(e, 'CURRENCY')} />
              </label>
              {curDraft.iconUrl && (
                <img src={curDraft.iconUrl} alt="currency" className="w-8 h-8 rounded border border-amber-400/60 object-contain bg-stone-950 p-0.5" />
              )}
              </div>
            </div>

            <AdminLoreMetaSection
              value={curDraft}
              onChange={(patch) => setCurDraft((p) => (p ? { ...p, ...patch } : p))}
            />

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveCurrency()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold shadow"
              >
                <Save className="w-4 h-4" /> {saving ? 'Đang lưu...' : 'Lưu & Đồng bộ Live Tiền Tệ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {section === 'MANA_STONES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Mana Stone List (10+ stones) */}
          <div className="lg:col-span-4 space-y-2 p-3 rounded-xl bg-stone-900/75 border border-stone-700/80">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-purple-200">Danh sách Ma Thạch ({manaStones.length})</span>
              <button
                type="button"
                onClick={() => setMsDraft(createBlankManaStone())}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400 text-xs font-bold text-purple-100"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm Ma Thạch
              </button>
            </div>

            <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
              {manaStones.map((ms) => (
                <button
                  key={ms.id}
                  type="button"
                  onClick={() => setMsDraft(ms)}
                  className={`w-full text-left p-2 rounded-lg border flex items-center gap-2.5 transition ${
                    msDraft.id === ms.id
                      ? 'bg-purple-500/15 border-purple-400'
                      : 'bg-stone-950/70 border-stone-800 hover:border-stone-600'
                  }`}
                >
                  <div
                    className="w-9 h-9 rounded-lg bg-stone-900 border flex items-center justify-center shrink-0"
                    style={{ borderColor: ms.colorHex }}
                  >
                    {ms.iconUrl ? (
                      <img src={ms.iconUrl} alt="" className="w-7 h-7 object-contain" />
                    ) : (
                      <Gem className="w-4 h-4" style={{ color: ms.colorHex }} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-stone-100 truncate">{ms.name.vi}</div>
                    <div className="text-[10px] text-stone-400 flex items-center gap-1.5">
                      <span style={{ color: ITEM_RARITY_META[ms.rarity].color }}>{ITEM_RARITY_META[ms.rarity].label.vi}</span>
                      <span>•</span>
                      <span className="text-amber-300 font-mono">Đổi = {ms.stats.exchangeValue ?? ms.sellPrice} {curDraft?.symbol || '✦'}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Mana Stone Editor */}
          <div className="lg:col-span-8 space-y-3 p-3.5 rounded-xl bg-stone-900/75 border border-stone-700/80">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <AssetMediaViewer
                  modelUrl={msDraft.modelUrl}
                  iconUrl={msDraft.iconUrl}
                  scale={msDraft.transform.defaultScale}
                  offsetY={msDraft.transform.offsetY}
                  rotationYDeg={msDraft.transform.rotationYDeg}
                  assetVfx={msDraft.ambientVfx}
                  accentColor={msDraft.colorHex || '#a855f7'}
                  title={msDraft.name.vi || msDraft.name.en}
                  heightClass="h-60"
                  empty3DContent={
                    <div className="w-full h-full flex flex-col items-center justify-center text-stone-500 text-xs gap-1.5">
                      <Gem className="w-9 h-9" style={{ color: msDraft.colorHex }} />
                      <span>Tinh thể 3D mặc định</span>
                    </div>
                  }
                  empty2DIcon={<Gem className="w-6 h-6" style={{ color: msDraft.colorHex }} />}
                  onClearIcon={
                    msDraft.iconBlobSha256
                      ? () =>
                          setMsDraft((p) => ({
                            ...p,
                            iconBlobSha256: null,
                            iconUrl: '/icons/items/mana_stone_void.png',
                          }))
                      : undefined
                  }
                />
              </div>

              <div className="md:col-span-7 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldHelpLabel label="Tên Ma Thạch (VI)" helpKey="manaStoneNameVi" />
                    <input
                      type="text"
                      value={msDraft.name.vi}
                      onChange={(e) => setMsDraft((p) => ({ ...p, name: { ...p.name, vi: e.target.value } }))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <FieldHelpLabel label="Mana Stone Name (EN)" helpKey="manaStoneNameEn" />
                    <input
                      type="text"
                      value={msDraft.name.en}
                      onChange={(e) => setMsDraft((p) => ({ ...p, name: { ...p.name, en: e.target.value } }))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <FieldHelpLabel label={`Tỷ giá đổi (${curDraft?.name.vi || 'Quang Thạch'})`} helpKey="manaStoneExchangeValue" />
                    <AdminNumericInput
                      value={msDraft.stats.exchangeValue ?? msDraft.sellPrice ?? 10}
                      min={1}
                      max={100000}
                      step={1}
                      onChange={(v) => setMsDraft((p) => ({ ...p, sellPrice: v, stats: { ...p.stats, exchangeValue: v } }))}
                    />
                  </div>
                  <div>
                    <FieldHelpLabel label="Độ hiếm" helpKey="manaStoneRarity" />
                    <select
                      value={msDraft.rarity}
                      onChange={(e) => setMsDraft((p) => ({ ...p, rarity: e.target.value as ItemRarity }))}
                      className="w-full px-2 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      {ITEM_RARITIES.map((r) => (
                        <option key={r} value={r}>{ITEM_RARITY_META[r].label.vi}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldHelpLabel label="Màu tinh thể / cột sáng" helpKey="manaStoneColorHex" />
                    <input
                      type="color"
                      value={msDraft.colorHex || '#a855f7'}
                      onChange={(e) => setMsDraft((p) => ({ ...p, colorHex: e.target.value, ambientVfx: { ...p.ambientVfx, color: e.target.value } }))}
                      className="w-full h-8 rounded-lg bg-stone-950 border border-stone-700 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldHelpLabel label="Hào quang 3D quanh Ma Thạch" helpKey="manaStoneAmbientVfx" />
                    <select
                      value={msDraft.ambientVfx.preset}
                      onChange={(e) => setMsDraft((p) => ({ ...p, ambientVfx: { ...p.ambientVfx, preset: e.target.value as AssetAmbientVfxPreset } }))}
                      className="w-full px-2 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      {ASSET_AMBIENT_VFX_PRESETS.map((pr) => (
                        <option key={pr} value={pr}>{ASSET_AMBIENT_VFX_META[pr]?.name.vi || pr}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldHelpLabel label="Cấp bậc hiển thị (Tier 1-20)" helpKey="manaStoneTier" />
                    <AdminNumericInput
                      value={msDraft.stats.tier ?? 1}
                      min={1}
                      max={20}
                      step={1}
                      onChange={(v) => setMsDraft((p) => ({ ...p, stats: { ...p.stats, tier: v } }))}
                    />
                  </div>
                </div>

                <div className="space-y-1 pt-1">
                  <FieldHelpLabel label="Model 3D (.glb) & Ảnh Icon 2D" helpKey="itemMediaUpload" />
                  <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-xs font-bold text-sky-200">
                    <Upload className="w-3.5 h-3.5" /> Tải Model 3D (.glb)
                    <input type="file" accept=".glb" className="hidden" onChange={(e) => void handleUploadGlb(e, 'MANA_STONE')} />
                  </label>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/60 text-xs font-bold text-purple-200">
                    <ImageIcon className="w-3.5 h-3.5" /> Tải Ảnh Icon 2D
                    <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" className="hidden" onChange={(e) => void handleUploadIcon(e, 'MANA_STONE')} />
                  </label>
                  {msDraft.iconUrl && (
                    <img src={msDraft.iconUrl} alt="ms" className="w-8 h-8 rounded border border-purple-400/60 object-contain bg-stone-950 p-0.5" />
                  )}
                  </div>
                </div>
              </div>
            </div>

            <AdminLoreMetaSection
              value={msDraft}
              onChange={(patch) => setMsDraft((p) => ({ ...p, ...patch }))}
            />

            <div className="flex items-center justify-between pt-2 border-t border-stone-800">
              {!msDraft.isBuiltin ? (
                <button
                  type="button"
                  onClick={() => void handleDeleteManaStone()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/60 text-xs font-bold text-rose-200"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Xóa Ma Thạch
                </button>
              ) : (
                <span className="text-[11px] text-stone-500">Ma thạch mặc định (có thể chỉnh sửa tỷ giá, ảnh, model 3D Live)</span>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveManaStone()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-500 hover:bg-purple-400 text-white text-xs font-extrabold shadow"
              >
                <Save className="w-4 h-4" /> {saving ? 'Đang lưu...' : 'Lưu & Đồng bộ Live Ma Thạch'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
