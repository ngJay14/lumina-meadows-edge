import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Download,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Sword,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ITEM_RARITIES,
  ITEM_RARITY_META,
  ITEM_TYPE_META,
  ITEM_TYPES,
  REPAIR_TARGET_SCOPES,
  WEAPON_CLASS_META,
  WEAPON_CLASSES,
  type ItemAssetDefinition,
  type ItemAssetType,
  type ItemRarity,
  type ItemWeaponClass,
  type RepairTargetScope,
} from '../../../shared/itemAssetTypes.mjs';
import {
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  type AssetAmbientVfxPreset,
} from '../../../shared/mapAssetTypes.mjs';
import {
  type AdminGltfTemplatePresetMeta,
  deleteAdminItemAsset,
  downloadAdminGltfTemplate,
  fetchAdminItemCatalog,
  saveAdminItemAsset,
  uploadAdminItemGlb,
  uploadAdminItemIcon,
} from '../../net/adminClient';
import { applyLiveItemCatalog } from '../../store/useItemAssetStore';
import { AdminNumericInput } from './AdminNumericInput';
import { AdminJsonToolkit } from './AdminJsonToolkit';
import { AdminLoreMetaSection } from './AdminLoreMetaSection';
import { AssetMediaViewer } from './AssetMediaViewer';
import { FieldHelpLabel } from './FieldHelpLabel';

function defaultModelForItemType(itemType: ItemAssetType): string {
  switch (itemType) {
    case 'WEAPON':
      return '/models/weapon_sword.glb';
    case 'CONSUMABLE_HP':
      return '/models/item_health_potion.glb';
    case 'CONSUMABLE_STAMINA':
      return '/models/item_stamina_tonic.glb';
    case 'TORCH':
      return '/models/torch.glb';
    case 'TACTICAL':
      return '/models/item_smoke_bomb.glb';
    case 'AMMO':
      return '/models/item_arrow_bundle.glb';
    case 'REPAIR_ITEM':
      return '/models/item_whetstone.glb';
    case 'ENHANCE_STONE':
      return '/models/item_enhance_stone_common.glb';
    default:
      return '/models/mana_stone_void.glb';
  }
}

interface AdminItemsTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

function defaultIconForItemType(itemType: ItemAssetType): string {
  switch (itemType) {
    case 'WEAPON':
      return '/icons/items/rusty-short-sword.png';
    case 'CONSUMABLE_HP':
      return '/icons/items/item_health_potion.png';
    case 'CONSUMABLE_STAMINA':
      return '/icons/items/item_stamina_tonic.png';
    case 'TORCH':
      return '/icons/items/item_night_torch.png';
    case 'TACTICAL':
      return '/icons/items/item_smoke_bomb.png';
    case 'AMMO':
      return '/icons/items/item_arrow_bundle.png';
    case 'REPAIR_ITEM':
      return '/icons/items/item_whetstone.png';
    case 'ENHANCE_STONE':
      return '/icons/items/item_enhance_stone_common.png';
    default:
      return '/icons/items/mana_stone_void.png';
  }
}

function createBlankItem(itemType: ItemAssetType = 'WEAPON'): ItemAssetDefinition {
  const id = `custom_${itemType.toLowerCase()}_${Date.now().toString(36)}`;
  return {
    id,
    slug: id,
    itemType,
    weaponClass: itemType === 'WEAPON' ? 'SWORD' : null,
    rarity: 'RARE',
    name: { vi: itemType === 'WEAPON' ? 'Vũ Khí Mới' : 'Vật Phẩm Mới', en: itemType === 'WEAPON' ? 'New Weapon' : 'New Item' },
    description: { vi: 'Vật phẩm tùy chỉnh từ Kho Vũ Khí & Item.', en: 'Custom item from the Weapons & Items Library.' },
    colorHex: ITEM_TYPE_META[itemType]?.color || '#f59e0b',
    iconBlobSha256: null,
    iconUrl: defaultIconForItemType(itemType),
    modelBlobSha256: null,
    defaultModelPath: defaultModelForItemType(itemType),
    modelUrl: defaultModelForItemType(itemType),
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { defaultScale: 1, offsetY: 0, rotationYDeg: 0, tintHex: '', emissiveHex: '' },
    animation: { idleDropClip: '', equipSwingClip: '', useClip: '', breakClip: '', animSpeed: 1, crossfadeSec: 0.15 },
    ambientVfx: { preset: 'NONE', color: '#facc15', intensity: 1, speed: 1, radius: 0.85 },
    stats:
      itemType === 'WEAPON'
        ? {
            damageBonus: 18,
            attackSpeedMultiplier: 1.05,
            critChanceBonus: 0.08,
            range: 2.3,
            weaponArt: 'DASH_SLASH',
            staminaCostAttack: 0,
            staminaCostSkill: 28,
            hasDurability: true,
            maxDurability: 90,
            durabilityLossPerHit: 1,
            lowDurabilityWarnPct: 25,
          }
        : itemType === 'CONSUMABLE_STAMINA'
          ? { staminaRestoreFlat: 50, staminaRestorePct: 0, staminaRegenBuffMult: 1.35, staminaRegenBuffSec: 10, clearsExhausted: false }
          : itemType === 'REPAIR_ITEM'
            ? { repairFlat: 50, repairPct: 0, targetScope: 'ALL_WEAPONS', usableInInventory: true }
            : itemType === 'ENHANCE_STONE'
              ? { enhanceSuccessBonus: 0.1, enhancePowerMult: 1.15, enhanceProtectLevel: false, enhanceMaxTargetLevel: 0 }
              : itemType === 'CONSUMABLE_HP'
                ? { healPct: 0.4, healFlat: 0 }
                : {},
    buyPrice: 45,
    sellPrice: 18,
    shopEnabled: true,
    stackable: itemType !== 'WEAPON',
    maxStack: itemType === 'WEAPON' ? 1 : 20,
    cooldownSec: 1.5,
    isBuiltin: false,
  };
}

export function AdminItemsTab({ pushToast }: AdminItemsTabProps) {
  const [items, setItems] = useState<ItemAssetDefinition[]>([]);
  const [templates, setTemplates] = useState<Record<string, AdminGltfTemplatePresetMeta>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ItemAssetType | 'ALL'>('ALL');
  const [draft, setDraft] = useState<ItemAssetDefinition>(() => createBlankItem('WEAPON'));

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminItemCatalog();
    if (res.ok && Array.isArray(res.items)) {
      const nonMana = res.items.filter((i) => i.itemType !== 'MANA_STONE');
      setItems(nonMana);
      setTemplates(res.templates ?? {});
      applyLiveItemCatalog(res.currencies, res.items, res.version);
      if (nonMana.length > 0) {
        setDraft((prev) => nonMana.find((i) => i.id === prev.id) ?? nonMana[0]);
      }
    } else {
      pushToast('err', res.error || 'Lỗi tải Kho Vũ Khí & Item.');
    }
    setLoading(false);
  }, [pushToast]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (typeFilter !== 'ALL' && it.itemType !== typeFilter) return false;
      if (!q) return true;
      return (
        it.name.vi.toLowerCase().includes(q) ||
        it.name.en.toLowerCase().includes(q) ||
        it.id.toLowerCase().includes(q)
      );
    });
  }, [items, search, typeFilter]);

  const handleUploadGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await uploadAdminItemGlb(file);
    if (!res.ok || !res.sha256 || !res.url) {
      pushToast('err', res.error || 'Upload .glb thất bại.');
      return;
    }
    setDraft((p) => ({
      ...p,
      modelBlobSha256: res.sha256!,
      modelUrl: res.url!,
      modelMeta: res.modelMeta ?? p.modelMeta,
    }));
    pushToast('ok', `Đã tải model 3D (${res.modelMeta?.triangleCount ?? 0} tam giác, ${res.modelMeta?.animations?.length ?? 0} clips).`);
  };

  const handleUploadIcon = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await uploadAdminItemIcon(file);
    if (!res.ok || !res.sha256 || !res.url) {
      pushToast('err', res.error || 'Upload ảnh icon thất bại.');
      return;
    }
    setDraft((p) => ({ ...p, iconBlobSha256: res.sha256!, iconUrl: res.url! }));
    pushToast('ok', 'Đã tải ảnh icon 2D thành công!');
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await saveAdminItemAsset(draft);
    setSaving(false);
    if (!res.ok || !res.items) {
      pushToast('err', res.error || 'Lưu vật phẩm thất bại.');
      return;
    }
    const nonMana = res.items.filter((i) => i.itemType !== 'MANA_STONE');
    setItems(nonMana);
    if (res.item) setDraft(res.item);
    applyLiveItemCatalog(res.currencies, res.items, res.version);
    pushToast('ok', `Đã lưu & đồng bộ Live: ${draft.name.vi}`);
  };

  const handleDelete = async () => {
    if (draft.isBuiltin) return;
    const res = await deleteAdminItemAsset(draft.id);
    if (!res.ok || !res.items) {
      pushToast('err', res.error || 'Xóa thất bại.');
      return;
    }
    const nonMana = res.items.filter((i) => i.itemType !== 'MANA_STONE');
    setItems(nonMana);
    if (nonMana[0]) setDraft(nonMana[0]);
    applyLiveItemCatalog(res.currencies, res.items, res.version);
    pushToast('ok', 'Đã xóa vật phẩm.');
  };

  const nonManaTypes = ITEM_TYPES.filter((t) => t !== 'MANA_STONE');

  return (
    <div className="space-y-4">
      {/* Header + Template Downloads */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-stone-900/80 border border-stone-700/80">
        <div>
          <h2 className="text-sm font-extrabold text-amber-200 flex items-center gap-1.5">
            <Sword className="w-4 h-4 text-amber-400" />
            Kho Vũ Khí & Vật Phẩm 3D (Độ Bền • Thể Lực • Giá Bán Động)
          </h2>
          <p className="text-xs text-stone-400">
            Quản lý model 3D (.glb), ảnh icon 2D, animation, độ bền vũ khí, vật phẩm hồi thể lực/sửa chữa và giá bán tại Cửa Hàng.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(templates)
            .filter(([k]) => k !== 'currency_mana_stone')
            .map(([key, meta]) => (
              <button
                key={key}
                type="button"
                onClick={() => void downloadAdminGltfTemplate(key, meta.filename)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[11px] font-semibold text-amber-200"
                title={meta.desc.vi}
              >
                <Download className="w-3.5 h-3.5" />
                Mẫu {key.replace('_', ' ')}
              </button>
            ))}
          <button
            type="button"
            onClick={() => void loadCatalog()}
            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-300"
            title="Tải lại"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left List */}
        <div className="lg:col-span-4 space-y-2.5 p-3 rounded-xl bg-stone-900/75 border border-stone-700/80">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm vũ khí / vật phẩm..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
              />
            </div>
            <button
              type="button"
              onClick={() => setDraft(createBlankItem(typeFilter === 'ALL' ? 'WEAPON' : typeFilter))}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/70 text-xs font-bold text-amber-200"
            >
              <Plus className="w-3.5 h-3.5" /> Tạo mới
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setTypeFilter('ALL')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                typeFilter === 'ALL' ? 'bg-amber-500/25 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-700 text-stone-400'
              }`}
            >
              Tất cả ({items.length})
            </button>
            {nonManaTypes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                  typeFilter === t ? 'bg-amber-500/25 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-700 text-stone-400'
                }`}
              >
                {ITEM_TYPE_META[t].label.vi}
              </button>
            ))}
          </div>

          <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
            {filtered.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => setDraft(it)}
                className={`w-full text-left p-2 rounded-lg border flex items-center gap-2.5 transition ${
                  draft.id === it.id
                    ? 'bg-amber-500/15 border-amber-400/80'
                    : 'bg-stone-950/70 border-stone-800 hover:border-stone-600'
                }`}
              >
                <div
                  className="w-9 h-9 rounded-lg bg-stone-900 border flex items-center justify-center shrink-0 overflow-hidden"
                  style={{ borderColor: it.colorHex || ITEM_RARITY_META[it.rarity].color }}
                >
                  {it.iconUrl ? (
                    <img src={it.iconUrl} alt="" className="w-7 h-7 object-contain" />
                  ) : (
                    <Box className="w-4 h-4" style={{ color: it.colorHex }} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-stone-100 truncate">{it.name.vi}</div>
                  <div className="text-[10px] text-stone-400 flex items-center gap-1.5">
                    <span>{ITEM_TYPE_META[it.itemType]?.label.vi}</span>
                    <span>•</span>
                    <span className="text-amber-300 font-mono">✦ {it.buyPrice}</span>
                    {it.shopEnabled && <span className="text-emerald-400">• Bán</span>}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Inspector */}
        <div className="lg:col-span-8 space-y-3 p-3.5 rounded-xl bg-stone-900/75 border border-stone-700/80">
          {/* 3D + 2D Icon Preview & Uploads */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <AssetMediaViewer
                modelUrl={draft.modelUrl}
                iconUrl={draft.iconUrl}
                scale={draft.transform.defaultScale}
                offsetY={draft.transform.offsetY}
                rotationYDeg={draft.transform.rotationYDeg}
                assetVfx={draft.ambientVfx}
                accentColor={draft.colorHex || ITEM_RARITY_META[draft.rarity].color}
                title={draft.name.vi || draft.name.en}
                heightClass="h-60"
                onClearIcon={
                  draft.iconBlobSha256
                    ? () =>
                        setDraft((p) => ({
                          ...p,
                          iconBlobSha256: null,
                          iconUrl: defaultIconForItemType(p.itemType),
                        }))
                    : undefined
                }
              />
            </div>

            <div className="md:col-span-7 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldHelpLabel label="Tên Tiếng Việt" helpKey="itemNameVi" />
                  <input
                    type="text"
                    value={draft.name.vi}
                    onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, vi: e.target.value } }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                  />
                </div>
                <div>
                  <FieldHelpLabel label="Tên Tiếng Anh" helpKey="itemNameEn" />
                  <input
                    type="text"
                    value={draft.name.en}
                    onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, en: e.target.value } }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <FieldHelpLabel label="Phân loại" helpKey="itemType" />
                  <select
                    value={draft.itemType}
                    onChange={(e) => setDraft((p) => ({ ...p, itemType: e.target.value as ItemAssetType }))}
                    className="w-full px-2 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                  >
                    {nonManaTypes.map((t) => (
                      <option key={t} value={t}>{ITEM_TYPE_META[t].label.vi}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldHelpLabel label="Độ hiếm" helpKey="itemRarity" />
                  <select
                    value={draft.rarity}
                    onChange={(e) => setDraft((p) => ({ ...p, rarity: e.target.value as ItemRarity }))}
                    className="w-full px-2 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                  >
                    {ITEM_RARITIES.map((r) => (
                      <option key={r} value={r}>{ITEM_RARITY_META[r].label.vi}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldHelpLabel label="Màu đại diện" helpKey="itemColorHex" />
                  <input
                    type="color"
                    value={draft.colorHex || '#f59e0b'}
                    onChange={(e) => setDraft((p) => ({ ...p, colorHex: e.target.value }))}
                    className="w-full h-8 rounded-lg bg-stone-950 border border-stone-700 cursor-pointer"
                  />
                </div>
              </div>

              {/* Upload GLB + Icon 2D */}
              <div className="space-y-1">
                <FieldHelpLabel label="Tài nguyên 3D (.glb) & Icon 2D" helpKey="itemMediaUpload" />
                <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-xs font-bold text-sky-200">
                  <Upload className="w-3.5 h-3.5" />
                  Tải Model 3D (.glb)
                  <input type="file" accept=".glb" className="hidden" onChange={handleUploadGlb} />
                </label>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/60 text-xs font-bold text-purple-200">
                  <ImageIcon className="w-3.5 h-3.5" />
                  Tải Ảnh Icon 2D
                  <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" className="hidden" onChange={handleUploadIcon} />
                </label>
                {draft.iconUrl && (
                  <img src={draft.iconUrl} alt="icon" className="w-8 h-8 rounded border border-stone-600 object-contain bg-stone-950 p-0.5" />
                )}
                </div>
              </div>

              {/* Pricing & Shop toggle */}
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-stone-800">
                <div>
                  <FieldHelpLabel label="Giá Mua (Cửa Hàng)" helpKey="itemBuyPrice" />
                  <AdminNumericInput
                    value={draft.buyPrice}
                    min={0}
                    max={999999}
                    step={1}
                    onChange={(v) => setDraft((p) => ({ ...p, buyPrice: v }))}
                  />
                </div>
                <div>
                  <FieldHelpLabel label="Giá Bán Lại" helpKey="itemSellPrice" />
                  <AdminNumericInput
                    value={draft.sellPrice}
                    min={0}
                    max={999999}
                    step={1}
                    onChange={(v) => setDraft((p) => ({ ...p, sellPrice: v }))}
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Bán ở Cửa Hàng" helpKey="itemShopEnabled" />
                  <label className="flex items-center gap-2 text-xs font-bold text-emerald-300 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={draft.shopEnabled}
                      onChange={(e) => setDraft((p) => ({ ...p, shopEnabled: e.target.checked }))}
                    />
                    Kích hoạt
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Dynamic Stats by Type */}
          <div className="p-3 rounded-xl bg-stone-950/75 border border-stone-800 space-y-2.5">
            <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Thông số động ({ITEM_TYPE_META[draft.itemType]?.label.vi})
            </div>

            {draft.itemType === 'WEAPON' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <FieldHelpLabel label="Hệ Vũ Khí" helpKey="itemWeaponClass" />
                  <select
                    value={draft.weaponClass || 'SWORD'}
                    onChange={(e) => setDraft((p) => ({ ...p, weaponClass: e.target.value as ItemWeaponClass }))}
                    className="w-full px-2 py-1 rounded bg-stone-900 border border-stone-700 text-xs text-stone-100"
                  >
                    {WEAPON_CLASSES.map((wc) => (
                      <option key={wc} value={wc}>{WEAPON_CLASS_META[wc].label.vi}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldHelpLabel label="Sát thương (+ATK)" helpKey="itemDamageBonus" />
                  <AdminNumericInput value={draft.stats.damageBonus ?? 10} min={1} max={500} step={1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, damageBonus: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Tốc đánh (×)" helpKey="itemAttackSpeed" />
                  <AdminNumericInput value={draft.stats.attackSpeedMultiplier ?? 1} min={0.4} max={2.5} step={0.05} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, attackSpeedMultiplier: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Tầm đánh (m)" helpKey="itemRange" />
                  <AdminNumericInput value={draft.stats.range ?? 2.2} min={1} max={30} step={0.1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, range: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Độ Bền Tối Đa" helpKey="itemMaxDurability" />
                  <AdminNumericInput value={draft.stats.maxDurability ?? 80} min={5} max={1000} step={5} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, maxDurability: v, hasDurability: true } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Mất Độ Bền / Đòn" helpKey="itemDurabilityLossPerHit" />
                  <AdminNumericInput value={draft.stats.durabilityLossPerHit ?? 1} min={0} max={25} step={1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, durabilityLossPerHit: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Thể Lực Tốn (Skill R)" helpKey="itemStaminaCostSkill" />
                  <AdminNumericInput value={draft.stats.staminaCostSkill ?? 30} min={0} max={100} step={1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, staminaCostSkill: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Tỉ lệ Chí mạng (0-1)" helpKey="itemCritChanceBonus" />
                  <AdminNumericInput value={draft.stats.critChanceBonus ?? 0} min={0} max={1} step={0.02} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, critChanceBonus: v } }))} />
                </div>
              </div>
            )}

            {draft.itemType === 'CONSUMABLE_HP' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldHelpLabel label="Hồi % Máu (0-1)" helpKey="itemHealPct" />
                  <AdminNumericInput value={draft.stats.healPct ?? 0.4} min={0} max={1} step={0.05} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, healPct: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Hồi Máu Cố Định (+HP)" helpKey="itemHealFlat" />
                  <AdminNumericInput value={draft.stats.healFlat ?? 0} min={0} max={1000} step={5} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, healFlat: v } }))} />
                </div>
              </div>
            )}

            {draft.itemType === 'CONSUMABLE_STAMINA' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <FieldHelpLabel label="Hồi Thể Lực (+Flat)" helpKey="itemStaminaRestoreFlat" />
                  <AdminNumericInput value={draft.stats.staminaRestoreFlat ?? 45} min={0} max={500} step={5} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, staminaRestoreFlat: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Hồi % Thể Lực (0-1)" helpKey="itemStaminaRestorePct" />
                  <AdminNumericInput value={draft.stats.staminaRestorePct ?? 0} min={0} max={1} step={0.1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, staminaRestorePct: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Buff Hồi Thể Lực (×)" helpKey="itemStaminaRegenBuffMult" />
                  <AdminNumericInput value={draft.stats.staminaRegenBuffMult ?? 1.3} min={1} max={4} step={0.1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, staminaRegenBuffMult: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Thời gian Buff (s)" helpKey="itemStaminaRegenBuffSec" />
                  <AdminNumericInput value={draft.stats.staminaRegenBuffSec ?? 8} min={0} max={120} step={1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, staminaRegenBuffSec: v } }))} />
                </div>
                <div className="col-span-2 space-y-1">
                  <FieldHelpLabel label="Xóa ngay trạng thái Kiệt Sức (Exhausted)" helpKey="itemClearsExhausted" />
                  <label className="inline-flex items-center gap-2 text-xs text-cyan-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.stats.clearsExhausted)}
                      onChange={(e) => setDraft((p) => ({ ...p, stats: { ...p.stats, clearsExhausted: e.target.checked } }))}
                    />
                    Kích hoạt
                  </label>
                </div>
              </div>
            )}

            {draft.itemType === 'REPAIR_ITEM' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <FieldHelpLabel label="Phục Hồi Độ Bền (+Flat)" helpKey="itemRepairFlat" />
                  <AdminNumericInput value={draft.stats.repairFlat ?? 40} min={0} max={1000} step={5} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, repairFlat: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Phục Hồi % Độ Bền (0-1)" helpKey="itemRepairPct" />
                  <AdminNumericInput value={draft.stats.repairPct ?? 0} min={0} max={1} step={0.1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, repairPct: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Phạm vi áp dụng" helpKey="itemRepairScope" />
                  <select
                    value={draft.stats.targetScope || 'ALL_WEAPONS'}
                    onChange={(e) => setDraft((p) => ({ ...p, stats: { ...p.stats, targetScope: e.target.value as RepairTargetScope } }))}
                    className="w-full px-2 py-1 rounded bg-stone-900 border border-stone-700 text-xs text-stone-100"
                  >
                    {REPAIR_TARGET_SCOPES.map((sc) => (
                      <option key={sc} value={sc}>{sc}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {draft.itemType === 'ENHANCE_STONE' && (
              <div className="space-y-2 p-2.5 rounded-lg bg-orange-950/25 border border-orange-500/35">
                <div className="text-[11px] font-bold text-orange-300">
                  Thông số Đá Cường Hóa (set động theo độ hiếm)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <FieldHelpLabel label="+Tỉ lệ thành công (0-1)" helpKey="itemEnhanceSuccessBonus" />
                    <AdminNumericInput
                      value={draft.stats.enhanceSuccessBonus ?? 0}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, enhanceSuccessBonus: v } }))}
                    />
                  </div>
                  <div>
                    <FieldHelpLabel label="Hệ số sức mạnh (×)" helpKey="itemEnhancePowerMult" />
                    <AdminNumericInput
                      value={draft.stats.enhancePowerMult ?? 1.0}
                      min={0.5}
                      max={3.0}
                      step={0.05}
                      onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, enhancePowerMult: v } }))}
                    />
                  </div>
                  <div>
                    <FieldHelpLabel label="Cấp mục tiêu tối đa (0=∞)" helpKey="itemEnhanceMaxTargetLevel" />
                    <AdminNumericInput
                      value={draft.stats.enhanceMaxTargetLevel ?? 0}
                      min={0}
                      max={20}
                      step={1}
                      onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, enhanceMaxTargetLevel: v } }))}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Bảo vệ cấp (không bị rớt cấp khi thất bại)" helpKey="itemEnhanceProtectLevel" />
                  <label className="inline-flex items-center gap-2 text-xs text-emerald-300 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.stats.enhanceProtectLevel)}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, stats: { ...p.stats, enhanceProtectLevel: e.target.checked } }))
                      }
                      className="rounded border-stone-600 bg-stone-900"
                    />
                    Kích hoạt bảo vệ cấp
                  </label>
                </div>
              </div>
            )}

            {(draft.itemType === 'TORCH' || draft.itemType === 'TACTICAL') && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <FieldHelpLabel label="Thời gian hiệu lực (s)" helpKey="itemDurationSec" />
                  <AdminNumericInput value={draft.stats.durationSec ?? 15} min={1} max={180} step={1} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, durationSec: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Bán kính (m)" helpKey="itemEffectRadius" />
                  <AdminNumericInput value={draft.stats.effectRadius ?? draft.stats.lightRadius ?? 6} min={1} max={32} step={0.5} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, effectRadius: v, lightRadius: v } }))} />
                </div>
                <div>
                  <FieldHelpLabel label="Sát thương (nếu có)" helpKey="itemTacticalDamage" />
                  <AdminNumericInput value={draft.stats.damage ?? 0} min={0} max={300} step={2} onChange={(v) => setDraft((p) => ({ ...p, stats: { ...p.stats, damage: v } }))} />
                </div>
              </div>
            )}

            {/* Ambient VFX + Scale */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-stone-800">
              <div>
                <FieldHelpLabel label="Hiệu ứng Hào Quang 3D" helpKey="itemAmbientVfx" />
                <select
                  value={draft.ambientVfx.preset}
                  onChange={(e) => setDraft((p) => ({ ...p, ambientVfx: { ...p.ambientVfx, preset: e.target.value as AssetAmbientVfxPreset } }))}
                  className="w-full px-2 py-1 rounded bg-stone-900 border border-stone-700 text-xs text-stone-100"
                >
                  {ASSET_AMBIENT_VFX_PRESETS.map((pr) => (
                    <option key={pr} value={pr}>{ASSET_AMBIENT_VFX_META[pr]?.name.vi || pr}</option>
                  ))}
                </select>
              </div>
              <div>
                <FieldHelpLabel label="Tỉ lệ 3D (Scale)" helpKey="itemDefaultScale" />
                <AdminNumericInput value={draft.transform.defaultScale} min={0.1} max={5} step={0.05} onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, defaultScale: v } }))} />
              </div>
              <div>
                <FieldHelpLabel label="Clip rớt đất (idleDropClip)" helpKey="itemIdleDropClip" />
                <input
                  type="text"
                  value={draft.animation.idleDropClip}
                  placeholder="idle_drop"
                  onChange={(e) => setDraft((p) => ({ ...p, animation: { ...p.animation, idleDropClip: e.target.value } }))}
                  className="w-full px-2 py-1 rounded bg-stone-900 border border-stone-700 text-xs text-stone-100"
                />
              </div>
            </div>
          </div>

          {/* Lore, Description, Element, Origin & Tactical Tip */}
          <AdminLoreMetaSection
            value={draft}
            onChange={(patch) => setDraft((p) => ({ ...p, ...patch }))}
          />

          {/* Save / Delete Bar */}
          <div className="flex items-center justify-between gap-2 pt-1">
            {!draft.isBuiltin ? (
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/60 text-xs font-bold text-rose-200"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa
              </button>
            ) : (
              <span className="text-[11px] text-stone-500">Vật phẩm hệ thống (chỉnh sửa & đồng bộ Live)</span>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <AdminJsonToolkit<typeof draft>
                sectionName={`Vật phẩm: ${draft.name.vi}`}
                filePrefix={`item_${draft.id}`}
                sampleData={draft}
                currentData={draft}
                compact
                guideText="Import JSON để áp dụng nhanh thông số stats, buyPrice, sellPrice, durability cho Vũ khí / Vật phẩm."
                validate={(parsed) => {
                  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return { ok: false, error: 'JSON phải là object ItemAssetDefinition.' };
                  }
                  const merged = { ...draft, ...(parsed as Partial<typeof draft>), id: draft.id };
                  return { ok: true, data: merged, summary: `Hợp lệ — cập nhật vật phẩm "${merged.name?.vi || merged.id}"` };
                }}
                onApply={(merged) => setDraft(merged)}
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold shadow"
              >
                <Save className="w-4 h-4" /> {saving ? 'Đang lưu...' : 'Lưu & Đồng bộ Live'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
