import { useEffect, useState } from 'react';
import { Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import type {
  CharacterDefinition,
  CharacterStaminaRule,
  CurrencyDefinition,
  ItemDefinition,
  ItemRepairRule,
} from '../../data/worldManifest';
import {
  deleteAdminCharacter,
  deleteAdminCurrency,
  deleteAdminItem,
  deleteAdminRepairRule,
  fetchAdminCharacters,
  fetchAdminCurrencies,
  fetchAdminItems,
  fetchAdminRepairRules,
  saveAdminCharacter,
  saveAdminCurrency,
  saveAdminItem,
  saveAdminRepairRule,
} from '../../net/adminClient';

interface Props {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

type SubTab = 'CHARACTERS' | 'CURRENCIES' | 'ITEMS' | 'REPAIR_RULES';

const ITEM_TYPES: ItemDefinition['itemType'][] = [
  'WEAPON',
  'CONSUMABLE',
  'MATERIAL_MANA_STONE',
  'REPAIR_ITEM',
  'BAG_UPGRADE',
  'TRAP',
  'KEY_ITEM',
];
const WEAPON_CLASSES: Array<NonNullable<ItemDefinition['weaponClass']>> = [
  'SWORD',
  'GREATSWORD',
  'BOW',
  'STAFF',
  'SPEAR',
  'DAGGER',
  'SHIELD',
];
const RARITIES: ItemDefinition['rarity'][] = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'];
const REPAIR_SCOPES: ItemRepairRule['targetScope'][] = [
  'ALL_DURABLE',
  'ITEM_TYPE',
  'WEAPON_CLASS',
  'SPECIFIC_ITEM',
];

export function AdminCharactersItemsTab({ pushToast }: Props) {
  const [subTab, setSubTab] = useState<SubTab>('CHARACTERS');
  const [loading, setLoading] = useState(false);

  const [characters, setCharacters] = useState<CharacterDefinition[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyDefinition[]>([]);
  const [items, setItems] = useState<ItemDefinition[]>([]);
  const [repairRules, setRepairRules] = useState<ItemRepairRule[]>([]);

  // Active editors
  const [editChar, setEditChar] = useState<CharacterDefinition | null>(null);
  const [editCur, setEditCur] = useState<CurrencyDefinition | null>(null);
  const [editItem, setEditItem] = useState<ItemDefinition | null>(null);
  const [editRule, setEditRule] = useState<ItemRepairRule | null>(null);

  const loadAll = async () => {
    setLoading(true);
    const [chars, curs, its, rules] = await Promise.all([
      fetchAdminCharacters(),
      fetchAdminCurrencies(),
      fetchAdminItems(),
      fetchAdminRepairRules(),
    ]);
    setCharacters(chars);
    setCurrencies(curs);
    setItems(its);
    setRepairRules(rules);
    setLoading(false);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const createBlankCharacter = (): CharacterDefinition => ({
    id: `char_${Date.now().toString(36)}`,
    name: { vi: 'Nhân Vật Mới', en: 'New Character' },
    info: { vi: 'Chiến binh mới', en: 'New Warrior' },
    description: { vi: 'Mô tả tiếng Việt', en: 'English description' },
    lore: { vi: 'Truyền thuyết', en: 'Lore' },
    defaultSkinId: null,
    baseStats: {
      maxHp: 120,
      baseAtk: 14,
      baseDef: 4,
      moveSpeed: 6.4,
      agility: 12,
      critRate: 0.1,
      critMult: 1.5,
      maxStamina: 100,
      staminaRegenPerSec: 22,
      staminaRegenDelayMs: 750,
      exhaustedLockMs: 1400,
      dashIframeMs: 320,
      baseInventorySlots: 16,
    },
    staminaAnimationRules: [
      { actionOrClipKey: 'dash_roll', mode: 'INSTANT', cost: 25, minStaminaRequired: 15 },
      { actionOrClipKey: 'run', mode: 'PER_SEC', cost: 14, minStaminaRequired: 5 },
    ],
    innateSkillIds: [],
    startingItemIds: ['rusty-short-sword', 'hunters-shortbow'],
    unlockType: 'FREE',
    isActive: true,
  });

  const createBlankCurrency = (): CurrencyDefinition => ({
    id: `cur_${Date.now().toString(36)}`,
    slug: `cur-${Date.now().toString(36)}`,
    isDefaultPrimary: false,
    name: { vi: 'Tiền Tệ Mới', en: 'New Currency' },
    description: { vi: 'Mô tả tiền tệ', en: 'Currency description' },
    lore: { vi: '', en: '' },
    logoBlobId: null,
    skinId: null,
    dropVfxId: null,
    maxStack: 999999,
  });

  const createBlankItem = (): ItemDefinition => ({
    id: `item_${Date.now().toString(36)}`,
    itemType: 'WEAPON',
    weaponClass: 'SWORD',
    rarity: 'COMMON',
    name: { vi: 'Vật Phẩm Mới', en: 'New Item' },
    description: { vi: 'Mô tả vật phẩm', en: 'Item description' },
    lore: { vi: '', en: '' },
    iconBlobId: null,
    defaultSkinId: null,
    stats: { damage: 15, range: 2.5, bonusInventorySlots: 4 },
    attachedSkillIds: [],
    actionVfxId: null,
    hasDurability: true,
    maxDurability: 100,
    durabilityLossPerUse: 1,
    breakVfxId: 'vfx_weapon_break',
    staminaCostOverride: null,
    stackable: false,
    maxStack: 1,
    droppable: true,
  });

  const createBlankRule = (): ItemRepairRule => ({
    id: `rule_${Date.now().toString(36)}`,
    repairItemId: items.find((i) => i.itemType === 'REPAIR_ITEM')?.id || 'repair_ancient_whetstone',
    targetScope: 'ALL_DURABLE',
    targetFilterValue: null,
    durabilityRestoreFlat: 40,
    durabilityRestorePct: 0,
    allowOvercap: false,
    usableInInventory: true,
    requiresStoreOrNpc: false,
    currencyFeeId: null,
    currencyFeeAmount: 0,
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-900/80 border border-stone-800 rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['CHARACTERS', `Nhân vật & Stamina (${characters.length})`],
              ['CURRENCIES', `Tiền tệ (${currencies.length})`],
              ['ITEMS', `Vật phẩm / Vũ khí (${items.length})`],
              ['REPAIR_RULES', `Quy tắc Sửa chữa (${repairRules.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                subTab === key
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Tải lại
        </button>
      </div>

      {/* ================= SUB-TAB 1: CHARACTERS & STAMINA MATRIX ================= */}
      {subTab === 'CHARACTERS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2">
            <button
              type="button"
              onClick={() => setEditChar(createBlankCharacter())}
              className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tạo Nhân Vật mới
            </button>
            {characters.map((ch) => (
              <div
                key={ch.id}
                onClick={() => setEditChar(JSON.parse(JSON.stringify(ch)))}
                className={`cursor-pointer rounded-xl border p-3 transition ${
                  editChar?.id === ch.id
                    ? 'bg-amber-950/30 border-amber-400'
                    : 'bg-stone-900/80 border-stone-800 hover:border-stone-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-amber-200">{ch.name.vi} / {ch.name.en}</span>
                  <span className="text-[11px] font-mono text-emerald-300">{ch.baseStats.baseInventorySlots} ô túi</span>
                </div>
                <div className="text-[11px] text-stone-400 mt-1 font-mono">
                  ID: {ch.id} • HP {ch.baseStats.maxHp} • STM {ch.baseStats.maxStamina} • {ch.staminaAnimationRules.length} rules
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-7">
            {editChar ? (
              <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-amber-200 text-sm">Chỉnh sửa Nhân vật: {editChar.id}</h3>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await saveAdminCharacter({
                          ...editChar,
                          expectedUpdatedAt: editChar.updatedAt ?? null,
                        });
                        if (res.ok) {
                          pushToast('ok', `Đã lưu nhân vật ${editChar.id}`);
                          await loadAll();
                          if (res.character) setEditChar(res.character);
                        } else {
                          pushToast('err', res.error || 'Lỗi lưu nhân vật');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                    >
                      <Save className="w-3.5 h-3.5" /> Lưu Draft
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await deleteAdminCharacter(editChar.id);
                        if (res.ok) {
                          pushToast('ok', `Đã xóa nhân vật ${editChar.id}`);
                          setEditChar(null);
                          await loadAll();
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-900/80 hover:bg-rose-800 text-rose-100 text-xs font-bold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-stone-400">ID</span>
                    <input
                      value={editChar.id}
                      onChange={(e) => setEditChar({ ...editChar, id: e.target.value })}
                      className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Tên (VI)</span>
                    <input
                      value={editChar.name.vi}
                      onChange={(e) => setEditChar({ ...editChar, name: { ...editChar.name, vi: e.target.value } })}
                      className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-stone-400">Name (EN)</span>
                    <input
                      value={editChar.name.en}
                      onChange={(e) => setEditChar({ ...editChar, name: { ...editChar.name, en: e.target.value } })}
                      className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {(
                    [
                      ['maxHp', 'Max HP'],
                      ['baseAtk', 'Base ATK'],
                      ['baseDef', 'Base DEF'],
                      ['moveSpeed', 'Move Speed'],
                      ['maxStamina', 'Max Stamina'],
                      ['staminaRegenPerSec', 'Regen/s'],
                      ['exhaustedLockMs', 'Exhaust Lock (ms)'],
                      ['dashIframeMs', 'Dash iFrame (ms)'],
                      ['baseInventorySlots', 'Base Bag Slots'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-stone-400">{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={editChar.baseStats[field]}
                        onChange={(e) =>
                          setEditChar({
                            ...editChar,
                            baseStats: { ...editChar.baseStats, [field]: Number(e.target.value) },
                          })
                        }
                        className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2 py-1 text-stone-100 font-mono"
                      />
                    </label>
                  ))}
                </div>

                {/* Stamina by Animation Matrix */}
                <div className="pt-2 border-t border-stone-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300">Ma trận Stamina theo Animation</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditChar({
                          ...editChar,
                          staminaAnimationRules: [
                            ...editChar.staminaAnimationRules,
                            { actionOrClipKey: 'new_clip', mode: 'INSTANT', cost: 15, minStaminaRequired: 10 },
                          ],
                        })
                      }
                      className="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-amber-200 text-[11px] font-bold"
                    >
                      + Thêm Rule
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {editChar.staminaAnimationRules.map((rule, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center text-xs">
                        <input
                          value={rule.actionOrClipKey}
                          onChange={(e) => {
                            const next: CharacterStaminaRule[] = [...editChar.staminaAnimationRules];
                            next[idx] = { ...rule, actionOrClipKey: e.target.value };
                            setEditChar({ ...editChar, staminaAnimationRules: next });
                          }}
                          className="col-span-4 rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100"
                          placeholder="clip_key"
                        />
                        <select
                          value={rule.mode}
                          onChange={(e) => {
                            const next: CharacterStaminaRule[] = [...editChar.staminaAnimationRules];
                            next[idx] = { ...rule, mode: e.target.value as 'INSTANT' | 'PER_SEC' };
                            setEditChar({ ...editChar, staminaAnimationRules: next });
                          }}
                          className="col-span-3 rounded bg-stone-950 border border-stone-700 px-1.5 py-1 text-stone-100"
                        >
                          <option value="INSTANT">INSTANT</option>
                          <option value="PER_SEC">PER_SEC</option>
                        </select>
                        <input
                          type="number"
                          value={rule.cost}
                          onChange={(e) => {
                            const next: CharacterStaminaRule[] = [...editChar.staminaAnimationRules];
                            next[idx] = { ...rule, cost: Number(e.target.value) };
                            setEditChar({ ...editChar, staminaAnimationRules: next });
                          }}
                          className="col-span-2 rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100"
                          title="Cost"
                        />
                        <input
                          type="number"
                          value={rule.minStaminaRequired}
                          onChange={(e) => {
                            const next: CharacterStaminaRule[] = [...editChar.staminaAnimationRules];
                            next[idx] = { ...rule, minStaminaRequired: Number(e.target.value) };
                            setEditChar({ ...editChar, staminaAnimationRules: next });
                          }}
                          className="col-span-2 rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100"
                          title="Min Required"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditChar({
                              ...editChar,
                              staminaAnimationRules: editChar.staminaAnimationRules.filter((_, i) => i !== idx),
                            })
                          }
                          className="col-span-1 text-rose-400 hover:text-rose-300 font-bold"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-stone-900/60 border border-stone-800 p-8 text-center text-xs text-stone-400">
                Chọn một Nhân vật bên trái hoặc bấm "Tạo Nhân Vật mới".
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 2: CURRENCIES ================= */}
      {subTab === 'CURRENCIES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2">
            <button
              type="button"
              onClick={() => setEditCur(createBlankCurrency())}
              className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tạo Tiền tệ mới
            </button>
            {currencies.map((c) => (
              <div
                key={c.id}
                onClick={() => setEditCur(JSON.parse(JSON.stringify(c)))}
                className={`cursor-pointer rounded-xl border p-3 ${
                  editCur?.id === c.id ? 'bg-amber-950/30 border-amber-400' : 'bg-stone-900/80 border-stone-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-amber-200">{c.name.vi} / {c.name.en}</span>
                  {c.isDefaultPrimary && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">PRIMARY</span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-stone-400 mt-1">slug: {c.slug} • max: {c.maxStack}</div>
              </div>
            ))}
          </div>
          <div className="lg:col-span-7">
            {editCur ? (
              <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-amber-200 text-sm">Tiền tệ: {editCur.id}</h3>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await saveAdminCurrency({ ...editCur, expectedUpdatedAt: editCur.updatedAt ?? null });
                        if (res.ok) {
                          pushToast('ok', `Đã lưu tiền tệ ${editCur.id}`);
                          await loadAll();
                        } else pushToast('err', res.error || 'Lỗi lưu tiền tệ');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                    >
                      Lưu
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await deleteAdminCurrency(editCur.id);
                        if (res.ok) {
                          pushToast('ok', `Đã xóa tiền tệ ${editCur.id}`);
                          setEditCur(null);
                          await loadAll();
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-900 text-rose-100 font-bold"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input value={editCur.id} onChange={(e) => setEditCur({ ...editCur, id: e.target.value })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 font-mono text-stone-100" placeholder="ID" />
                  <input value={editCur.name.vi} onChange={(e) => setEditCur({ ...editCur, name: { ...editCur.name, vi: e.target.value } })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100" placeholder="Tên VI" />
                  <input value={editCur.name.en} onChange={(e) => setEditCur({ ...editCur, name: { ...editCur.name, en: e.target.value } })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100" placeholder="Name EN" />
                </div>
                <label className="inline-flex items-center gap-2 text-stone-200">
                  <input type="checkbox" checked={editCur.isDefaultPrimary} onChange={(e) => setEditCur({ ...editCur, isDefaultPrimary: e.target.checked })} />
                  Đặt làm tiền tệ chính mặc định (Primary Currency)
                </label>
              </div>
            ) : (
              <div className="rounded-2xl bg-stone-900/60 border border-stone-800 p-8 text-center text-xs text-stone-400">
                Chọn tiền tệ bên trái để chỉnh sửa.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 3: ITEMS / WEAPONS & DURABILITY ================= */}
      {subTab === 'ITEMS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2 max-h-[600px] overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => setEditItem(createBlankItem())}
              className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tạo Vật phẩm / Vũ khí mới
            </button>
            {items.map((it) => (
              <div
                key={it.id}
                onClick={() => setEditItem(JSON.parse(JSON.stringify(it)))}
                className={`cursor-pointer rounded-xl border p-2.5 ${
                  editItem?.id === it.id ? 'bg-amber-950/30 border-amber-400' : 'bg-stone-900/80 border-stone-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-amber-200">{it.name.vi} / {it.name.en}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-800 text-sky-300">{it.itemType}</span>
                </div>
                <div className="text-[10px] font-mono text-stone-400 mt-0.5">
                  {it.id} • {it.rarity} • {it.hasDurability ? `Dur ${it.maxDurability}` : `Stack ${it.maxStack}`}
                </div>
              </div>
            ))}
          </div>
          <div className="lg:col-span-7">
            {editItem ? (
              <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-amber-200 text-sm">Vật phẩm: {editItem.id}</h3>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await saveAdminItem({ ...editItem, expectedUpdatedAt: editItem.updatedAt ?? null });
                        if (res.ok) {
                          pushToast('ok', `Đã lưu vật phẩm ${editItem.id}`);
                          await loadAll();
                          if (res.item) setEditItem(res.item);
                        } else pushToast('err', res.error || 'Lỗi lưu vật phẩm');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                    >
                      Lưu
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await deleteAdminItem(editItem.id);
                        if (res.ok) {
                          pushToast('ok', `Đã xóa vật phẩm ${editItem.id}`);
                          setEditItem(null);
                          await loadAll();
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-900 text-rose-100 font-bold"
                    >
                      Xóa
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input value={editItem.id} onChange={(e) => setEditItem({ ...editItem, id: e.target.value })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 font-mono text-stone-100" placeholder="ID" />
                  <input value={editItem.name.vi} onChange={(e) => setEditItem({ ...editItem, name: { ...editItem.name, vi: e.target.value } })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100" placeholder="Tên VI" />
                  <input value={editItem.name.en} onChange={(e) => setEditItem({ ...editItem, name: { ...editItem.name, en: e.target.value } })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100" placeholder="Name EN" />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <select value={editItem.itemType} onChange={(e) => setEditItem({ ...editItem, itemType: e.target.value as ItemDefinition['itemType'] })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100">
                    {ITEM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <select value={editItem.weaponClass || ''} onChange={(e) => setEditItem({ ...editItem, weaponClass: (e.target.value || null) as ItemDefinition['weaponClass'] })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100">
                    <option value="">(No Weapon Class)</option>
                    {WEAPON_CLASSES.map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                  <select value={editItem.rarity} onChange={(e) => setEditItem({ ...editItem, rarity: e.target.value as ItemDefinition['rarity'] })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100">
                    {RARITIES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center">
                  <label className="inline-flex items-center gap-1.5 text-stone-200">
                    <input
                      type="checkbox"
                      checked={editItem.hasDurability}
                      onChange={(e) =>
                        setEditItem({
                          ...editItem,
                          hasDurability: e.target.checked,
                          stackable: e.target.checked ? false : editItem.stackable,
                          maxStack: e.target.checked ? 1 : Math.max(1, editItem.maxStack),
                        })
                      }
                    />
                    Có Độ Bền
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-stone-400">Max Durability</span>
                    <input type="number" disabled={!editItem.hasDurability} value={editItem.maxDurability} onChange={(e) => setEditItem({ ...editItem, maxDurability: Number(e.target.value) })} className="w-full rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100 disabled:opacity-40" />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-stone-400">Loss/Use</span>
                    <input type="number" disabled={!editItem.hasDurability} value={editItem.durabilityLossPerUse} onChange={(e) => setEditItem({ ...editItem, durabilityLossPerUse: Number(e.target.value) })} className="w-full rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100 disabled:opacity-40" />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-stone-400">Max Stack</span>
                    <input type="number" disabled={editItem.hasDurability} value={editItem.maxStack} onChange={(e) => setEditItem({ ...editItem, maxStack: Number(e.target.value) })} className="w-full rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100 disabled:opacity-40" />
                  </label>
                </div>

                {editItem.itemType === 'BAG_UPGRADE' && (
                  <label className="block space-y-1">
                    <span className="text-emerald-300 font-bold">Số ô túi cộng thêm (bonusInventorySlots)</span>
                    <input
                      type="number"
                      min={1}
                      max={64}
                      value={Number(editItem.stats?.bonusInventorySlots ?? 4)}
                      onChange={(e) =>
                        setEditItem({
                          ...editItem,
                          stats: { ...editItem.stats, bonusInventorySlots: Number(e.target.value) },
                        })
                      }
                      className="w-40 rounded bg-stone-950 border border-emerald-600 px-2 py-1 font-mono text-stone-100"
                    />
                  </label>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-stone-900/60 border border-stone-800 p-8 text-center text-xs text-stone-400">
                Chọn vật phẩm bên trái để chỉnh sửa.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 4: REPAIR RULES ================= */}
      {subTab === 'REPAIR_RULES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2">
            <button
              type="button"
              onClick={() => setEditRule(createBlankRule())}
              className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tạo Quy tắc Sửa chữa mới
            </button>
            {repairRules.map((rr) => (
              <div
                key={rr.id}
                onClick={() => setEditRule(JSON.parse(JSON.stringify(rr)))}
                className={`cursor-pointer rounded-xl border p-3 ${
                  editRule?.id === rr.id ? 'bg-amber-950/30 border-amber-400' : 'bg-stone-900/80 border-stone-800'
                }`}
              >
                <div className="font-bold text-xs text-amber-200">{rr.id}</div>
                <div className="text-[11px] font-mono text-stone-400 mt-0.5">
                  Item: {rr.repairItemId} • Scope: {rr.targetScope} • +{rr.durabilityRestoreFlat} / +{rr.durabilityRestorePct}%
                </div>
              </div>
            ))}
          </div>
          <div className="lg:col-span-7">
            {editRule ? (
              <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-amber-200 text-sm">Quy tắc: {editRule.id}</h3>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await saveAdminRepairRule({ ...editRule, expectedUpdatedAt: editRule.updatedAt ?? null });
                        if (res.ok) {
                          pushToast('ok', `Đã lưu quy tắc ${editRule.id}`);
                          await loadAll();
                        } else pushToast('err', res.error || 'Lỗi lưu quy tắc');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                    >
                      Lưu
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await deleteAdminRepairRule(editRule.id);
                        if (res.ok) {
                          pushToast('ok', `Đã xóa quy tắc ${editRule.id}`);
                          setEditRule(null);
                          await loadAll();
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-900 text-rose-100 font-bold"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input value={editRule.id} onChange={(e) => setEditRule({ ...editRule, id: e.target.value })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 font-mono text-stone-100" placeholder="Rule ID" />
                  <select value={editRule.repairItemId} onChange={(e) => setEditRule({ ...editRule, repairItemId: e.target.value })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100">
                    {items.filter((i) => i.itemType === 'REPAIR_ITEM').map((i) => (
                      <option key={i.id} value={i.id}>{i.name.vi} ({i.id})</option>
                    ))}
                  </select>
                  <select value={editRule.targetScope} onChange={(e) => setEditRule({ ...editRule, targetScope: e.target.value as ItemRepairRule['targetScope'] })} className="rounded bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100">
                    {REPAIR_SCOPES.map((sc) => <option key={sc} value={sc}>{sc}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <label className="space-y-0.5">
                    <span className="text-stone-400">Hồi Flat</span>
                    <input type="number" value={editRule.durabilityRestoreFlat} onChange={(e) => setEditRule({ ...editRule, durabilityRestoreFlat: Number(e.target.value) })} className="w-full rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100" />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-stone-400">Hồi %</span>
                    <input type="number" value={editRule.durabilityRestorePct} onChange={(e) => setEditRule({ ...editRule, durabilityRestorePct: Number(e.target.value) })} className="w-full rounded bg-stone-950 border border-stone-700 px-2 py-1 font-mono text-stone-100" />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-stone-200 mt-4">
                    <input type="checkbox" checked={editRule.usableInInventory} onChange={(e) => setEditRule({ ...editRule, usableInInventory: e.target.checked })} />
                    Dùng trong túi
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-stone-200 mt-4">
                    <input type="checkbox" checked={editRule.requiresStoreOrNpc} onChange={(e) => setEditRule({ ...editRule, requiresStoreOrNpc: e.target.checked })} />
                    Cần NPC/Store
                  </label>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-stone-900/60 border border-stone-800 p-8 text-center text-xs text-stone-400">
                Chọn quy tắc sửa chữa bên trái để chỉnh sửa.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
