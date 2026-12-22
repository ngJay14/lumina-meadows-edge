import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { AdminJsonToolkit } from './AdminJsonToolkit';
import {
  Download,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import {
  CHARACTER_ARCHETYPES,
  CHARACTER_ARCHETYPE_META,
  DAMAGE_ZONE_SHAPES,
  DAMAGE_ZONE_SHAPE_META,
  SKIN_ACQUISITION_MODES,
  SKIN_EXCHANGE_LOCATIONS,
  SKIN_EXCHANGE_LOCATION_META,
  SKIN_RARITIES,
  SKIN_VFX_PRESETS,
  SKIN_VFX_PRESET_META,
  SKILL_BUFF_STATS,
  SKILL_BUFF_STAT_META,
  SKILL_EFFECT_TYPES,
  SKILL_EFFECT_TYPE_META,
  SKILL_FIELD_VFX_STYLES,
  SKILL_FIELD_VFX_STYLE_META,
  SKILL_TARGET_TEAMS,
  SKILL_TARGET_TEAM_META,
  SKILL_VFX_PRESETS,
  SKILL_VFX_PRESET_META,
  createPresetSkillEffect,
  ensureFourCharacterSkills,
  getDefaultWeaponConfigForArchetype,
  sanitizeSkinVfxConfig,
  type CharacterDefinition,
  type CharacterSkinDefinition,
  type DamageZoneShape,
  type SkillBuffStat,
  type SkillEffectDefinition,
  type SkillEffectType,
  type SkillFieldVfxStyle,
  type SkillTargetTeam,
  type SkillVfxPreset,
  type SkinExchangeLocation,
  type SkinVfxPreset,
} from '../../../shared/characterTypes.mjs';
import { WEAPON_CLASSES, WEAPON_CLASS_META } from '../../../shared/itemAssetTypes.mjs';
import {
  deleteAdminCharacter,
  deleteAdminCharacterSkin,
  fetchAdminCharacters,
  saveAdminCharacter,
  saveAdminCharacterSkin,
  toggleAdminCharacter,
  uploadAdminCharacterSkinGlb,
} from '../../net/characterClient';
import { downloadAdminGltfTemplate } from '../../net/adminClient';
import { useCharacterStore } from '../../store/useCharacterStore';
import { useItemAssetStore } from '../../store/useItemAssetStore';
import { CharacterPreview3D } from '../shared/CharacterPreview3D';
import { ModelDownloadButtons } from './ModelDownloadButtons';

interface AdminCharactersTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

function createBlankCharacter(): CharacterDefinition {
  const slug = `hero_${Date.now().toString(36)}`;
  return {
    id: `char_${slug}`,
    slug,
    archetype: 'CUSTOM',
    isEnabled: true,
    sortOrder: 10,
    name: { vi: 'Nhân Vật Mới', en: 'New Hero' },
    title: { vi: 'Lữ Khách Lumina', en: 'Lumina Wayfarer' },
    description: { vi: 'Mô tả lớp nhân vật mới.', en: 'Description of the new character class.' },
    lore: { vi: 'Cốt truyện nhân vật mới.', en: 'Lore of the new character.' },
    iconBlobSha256: null,
    iconUrl: '',
    defaultSkinId: '',
    defaultGender: 'MALE',
    weaponConfig: getDefaultWeaponConfigForArchetype('CUSTOM'),
    baseStats: {
      maxHp: 105,
      baseAtk: 18,
      baseDef: 5,
      moveSpeed: 7.4,
      critRate: 0.15,
      critMult: 1.55,
      maxStamina: 105,
      staminaRegenPerSec: 22,
      dodgeCost: 22,
      baseInventorySlots: 16,
      basicAttackUsesStamina: false,
      basicAttackStaminaCost: 0,
      secondaryAttackUsesStamina: false,
      secondaryAttackStaminaCost: 0,
    },
    skills: ensureFourCharacterSkills(
      [1, 2, 3, 4].map((slot) => ({ slot, slug: `skill_${slot}`, clip: `Skill_${slot}`, vfxPreset: 'NONE' }))
    ),
    unlockConfig: {
      mode: 'FREE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 0,
      exchangeCosts: [],
      exchangeLocations: ['LOCKER'],
      stationAssetIds: [],
    },
    isBuiltin: false,
  };
}

function createBlankSkin(characterId: string, isDefault = false): CharacterSkinDefinition {
  const slug = isDefault ? `default_${Date.now().toString(36)}` : `skin_${Date.now().toString(36)}`;
  return {
    id: `skin_${slug}`,
    slug,
    characterId,
    rarity: isDefault ? 'COMMON' : 'RARE',
    isDefault,
    isEnabled: true,
    name: isDefault
      ? { vi: 'Trang Phục Mặc Định', en: 'Default Skin' }
      : { vi: 'Trang Phục Mới', en: 'New Skin' },
    description: { vi: 'Mô tả trang phục.', en: 'Skin description.' },
    lore: { vi: 'Cốt truyện trang phục.', en: 'Skin lore.' },
    flavorQuote: { vi: '', en: '' },
    origin: isDefault
      ? { vi: 'Mặc định theo nhân vật', en: 'Character Default' }
      : { vi: 'Cửa Hàng Quang Thạch', en: 'Lumina Shard Shop' },
    iconBlobSha256: null,
    iconUrl: '',
    modelBlobSha256: null,
    defaultModelPath: '/models/characters/char_swordsman_default.glb',
    modelUrl: '/models/characters/char_swordsman_default.glb',
    femaleModelBlobSha256: null,
    femaleDefaultModelPath: '/models/characters/char_swordsman_default_female.glb',
    femaleModelUrl: '/models/characters/char_swordsman_default_female.glb',
    modelMeta: {
      meshCount: 0,
      triangleCount: 0,
      nodeNames: [],
      animations: [],
      detectedDamageZones: [],
      detectedSkills: [],
    },
    transform: { scale: 1, offsetY: 0, rotationYDeg: 0, tintHex: '', emissiveHex: '' },
    animationBindings: {
      idle: 'idle',
      walk: 'walk',
      run: 'run',
      dodge: 'dodge',
      hurt: 'hurt',
      death: 'death',
      skill1: 'Skill_1',
      skill2: 'Skill_2',
      skill3: 'Skill_3',
      skill4: 'Skill_4',
    },
    ambientVfx: { preset: 'NONE', color: '#38bdf8', intensity: 1, speed: 1, radius: 1 },
    skinVfx: sanitizeSkinVfxConfig({ auraPreset: isDefault ? 'NONE' : 'SOLAR_AURA' }),
    acquisition: {
      mode: isDefault ? 'FREE' : 'SHOP',
      currencyId: 'currency_lumina_shard',
      priceAmount: isDefault ? 0 : 150,
      exchangeCosts: [],
      exchangeLocations: isDefault ? ['LOCKER'] : ['SHOP', 'LOCKER'],
      stationAssetIds: [],
    },
    isBuiltin: false,
  };
}

export function AdminCharactersTab({ pushToast }: AdminCharactersTabProps) {
  const [characters, setCharacters] = useState<CharacterDefinition[]>([]);
  const [skins, setSkins] = useState<CharacterSkinDefinition[]>([]);
  const [charDraft, setCharDraft] = useState<CharacterDefinition>(() => createBlankCharacter());
  const [skinDraft, setSkinDraft] = useState<CharacterSkinDefinition | null>(null);
  const [subTab, setSubTab] = useState<'INFO' | 'SKILLS' | 'SKINS'>('INFO');
  const [activeSkillIdx, setActiveSkillIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const currencies = useItemAssetStore((s) => s.currencies);
  const allItems = useItemAssetStore((s) => s.items);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const res = await fetchAdminCharacters();
    if (res.ok) {
      const chs = res.characters || [];
      const sks = res.skins || [];
      setCharacters(chs);
      setSkins(sks);
      useCharacterStore.getState().applyLiveCatalog(chs, sks);
      if (chs.length > 0) {
        setCharDraft((prev) => chs.find((c) => c.id === prev.id) || chs[0]);
      }
    } else {
      const msg = res.error || 'Lỗi tải kho nhân vật.';
      setLoadError(msg);
      pushToast('err', msg);
    }
    setLoading(false);
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const charSkins = useMemo(
    () => skins.filter((s) => s.characterId === charDraft.id),
    [skins, charDraft.id]
  );

  useEffect(() => {
    if (charSkins.length > 0) {
      setSkinDraft((prev) =>
        prev && prev.characterId === charDraft.id
          ? charSkins.find((s) => s.id === prev.id) || charSkins.find((s) => s.isDefault) || charSkins[0]
          : charSkins.find((s) => s.isDefault) || charSkins[0]
      );
    } else {
      setSkinDraft((prev) =>
        prev && prev.characterId === charDraft.id ? prev : createBlankSkin(charDraft.id, true)
      );
    }
  }, [charDraft.id, charSkins]);

  const handleToggleChar = async (ch: CharacterDefinition) => {
    const res = await toggleAdminCharacter(ch.id, !ch.isEnabled);
    if (res.ok && res.characters && res.skins) {
      setCharacters(res.characters);
      setSkins(res.skins);
      useCharacterStore.getState().applyLiveCatalog(res.characters, res.skins);
      if (charDraft.id === ch.id && res.character) setCharDraft(res.character);
      pushToast('ok', `${ch.name.vi}: ${!ch.isEnabled ? 'Đã BẬT cho người chơi chọn' : 'Đã TẮT (ẩn khỏi người chơi)'}`);
    } else {
      pushToast('err', res.error || 'Không thể bật/tắt nhân vật.');
    }
  };

  const handleSaveCharacter = async () => {
    setSaving(true);
    const isNewChar = !characters.some((c) => c.id === charDraft.id);
    const shouldSaveDefaultSkin =
      skinDraft &&
      skinDraft.characterId === charDraft.id &&
      (isNewChar || charSkins.length === 0 || skinDraft.isDefault);
    const defaultSkinPayload = shouldSaveDefaultSkin
      ? { ...skinDraft, characterId: charDraft.id, isDefault: true }
      : null;
    const res = await saveAdminCharacter(
      defaultSkinPayload ? { ...charDraft, defaultSkinId: defaultSkinPayload.id } : charDraft,
      defaultSkinPayload
    );
    setSaving(false);
    if (res.ok && res.characters && res.skins) {
      setCharacters(res.characters);
      setSkins(res.skins);
      useCharacterStore.getState().applyLiveCatalog(res.characters, res.skins);
      if (res.character) setCharDraft(res.character);
      if (res.skin) setSkinDraft(res.skin);
      pushToast('ok', `Đã lưu nhân vật ${charDraft.name.vi}, model 3D & bộ 4 kỹ năng!`);
    } else {
      pushToast('err', res.error || 'Lỗi lưu nhân vật.');
    }
  };

  const handleDeleteCharacter = async (id: string) => {
    const res = await deleteAdminCharacter(id);
    if (res.ok && res.characters && res.skins) {
      setCharacters(res.characters);
      setSkins(res.skins);
      useCharacterStore.getState().applyLiveCatalog(res.characters, res.skins);
      if (res.characters[0]) setCharDraft(res.characters[0]);
      pushToast('ok', 'Đã xóa nhân vật.');
    } else {
      pushToast('err', res.error || 'Không thể xóa nhân vật.');
    }
  };

  const handleSaveSkin = async () => {
    if (!skinDraft) return;
    setSaving(true);
    const isNewChar = !characters.some((c) => c.id === charDraft.id);
    if (isNewChar) {
      const charRes = await saveAdminCharacter(
        { ...charDraft, defaultSkinId: skinDraft.id },
        { ...skinDraft, characterId: charDraft.id, isDefault: true }
      );
      setSaving(false);
      if (charRes.ok && charRes.characters && charRes.skins) {
        setCharacters(charRes.characters);
        setSkins(charRes.skins);
        useCharacterStore.getState().applyLiveCatalog(charRes.characters, charRes.skins);
        if (charRes.character) setCharDraft(charRes.character);
        if (charRes.skin) setSkinDraft(charRes.skin);
        pushToast('ok', `Đã tạo nhân vật ${charDraft.name.vi} & lưu skin ${skinDraft.name.vi}!`);
      } else {
        pushToast('err', charRes.error || 'Lỗi lưu nhân vật & skin.');
      }
      return;
    }
    const res = await saveAdminCharacterSkin({ ...skinDraft, characterId: charDraft.id });
    setSaving(false);
    if (res.ok && res.characters && res.skins) {
      setCharacters(res.characters);
      setSkins(res.skins);
      useCharacterStore.getState().applyLiveCatalog(res.characters, res.skins);
      if (res.skin) setSkinDraft(res.skin);
      pushToast('ok', `Đã lưu skin ${skinDraft.name.vi}!`);
    } else {
      pushToast('err', res.error || 'Lỗi lưu skin.');
    }
  };

  const handleDeleteSkin = async (id: string) => {
    const res = await deleteAdminCharacterSkin(id);
    if (res.ok && res.characters && res.skins) {
      setCharacters(res.characters);
      setSkins(res.skins);
      useCharacterStore.getState().applyLiveCatalog(res.characters, res.skins);
      pushToast('ok', 'Đã xóa skin.');
    } else {
      pushToast('err', res.error || 'Không thể xóa skin.');
    }
  };

  const handleUploadGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetSkin = skinDraft && skinDraft.characterId === charDraft.id
      ? skinDraft
      : createBlankSkin(charDraft.id, charSkins.length === 0);
    setSaving(true);
    const res = await uploadAdminCharacterSkinGlb(file, targetSkin.id);
    setSaving(false);
    if (!res.ok) {
      pushToast('err', res.error || 'Upload .glb thất bại.');
      return;
    }
    const resolvedModelUrl =
      res.modelUrl ||
      res.url ||
      (res.sha256 ? `/api/blobs/${res.sha256}` : targetSkin.modelUrl);
    const nextSkin: CharacterSkinDefinition = {
      ...(res.skin || targetSkin),
      characterId: charDraft.id,
      modelBlobSha256: res.sha256 || res.skin?.modelBlobSha256 || targetSkin.modelBlobSha256,
      modelUrl: resolvedModelUrl,
      modelMeta: res.modelMeta || res.skin?.modelMeta || targetSkin.modelMeta,
    };
    setSkinDraft(nextSkin);
    if (!charDraft.isBuiltin) {
      setCharDraft((prev) => {
        const hasAuto = prev.skills.some((sk) => !sk.vfxPreset || sk.vfxPreset === 'AUTO');
        if (!hasAuto) return prev;
        return {
          ...prev,
          skills: prev.skills.map((sk) =>
            !sk.vfxPreset || sk.vfxPreset === 'AUTO' ? { ...sk, vfxPreset: 'NONE' } : sk
          ),
        };
      });
    }
    if (res.skins && res.skins.length > 0) {
      setSkins(res.skins);
      useCharacterStore.getState().applyLiveCatalog(characters, res.skins);
    }
    const tris = nextSkin.modelMeta?.triangleCount || 0;
    const clipCount = nextSkin.modelMeta?.animations?.length || 0;
    const dzCount = nextSkin.modelMeta?.detectedDamageZones?.length || 0;
    const skCount = nextSkin.modelMeta?.detectedSkills?.length || 0;
    pushToast(
      'ok',
      `Đã tải ${file.name} (${tris} tris, ${clipCount} clips, ${dzCount} DMG_ZONE, ${skCount} kỹ năng)!`
    );
  };

  const handleApplyDetectedSkillsFromGlb = () => {
    const detected = skinDraft?.modelMeta?.detectedSkills;
    if (!detected || detected.length === 0) {
      pushToast('err', 'File .glb hiện tại chưa có extras.luminaCharacterSkills hoặc node DMG_ZONE_*.');
      return;
    }
    setCharDraft((prev) => ({
      ...prev,
      skills: ensureFourCharacterSkills(detected),
    }));
    pushToast('ok', 'Đã áp dụng tự động bộ 4 kỹ năng & vùng gây sát thương từ file .glb! Bấm Lưu Nhân Vật để xác nhận.');
  };

  const activeSkill = charDraft.skills[activeSkillIdx] || charDraft.skills[0];

  const updateActiveSkill = (patch: Partial<typeof activeSkill>) => {
    setCharDraft((prev) => {
      const next = [...prev.skills];
      next[activeSkillIdx] = { ...next[activeSkillIdx], ...patch };
      return { ...prev, skills: next };
    });
  };

  const activeEffects: SkillEffectDefinition[] =
    Array.isArray(activeSkill.effects) && activeSkill.effects.length > 0
      ? activeSkill.effects
      : [createPresetSkillEffect('INSTANT_DAMAGE', 0)];

  const commitEffects = (nextEffects: SkillEffectDefinition[]) => {
    const safeEffects = nextEffects.length > 0 ? nextEffects.slice(0, 6) : [createPresetSkillEffect('INSTANT_DAMAGE', 0)];
    const e0 = safeEffects[0];
    const zones = [...activeSkill.damageZones];
    zones[0] = {
      ...(zones[0] || { nodeName: `DMG_ZONE_Skill${activeSkill.slot}` }),
      shape: e0.shape,
      radius: e0.radius,
      innerRadius: e0.innerRadius,
      angleDeg: e0.angleDeg,
      width: e0.width,
      length: e0.length,
      offsetX: e0.offsetX,
      offsetY: e0.offsetY,
      offsetZ: e0.offsetZ,
      hitTimeSec: e0.delaySec,
      damageMult: Math.max(0.1, e0.damageMult || 1.0),
      knockback: Math.max(0, e0.knockback || 0),
      projectileCount: e0.projectileCount,
      projectileSpeed: e0.projectileSpeed,
    };
    updateActiveSkill({ effects: safeEffects, damageZones: zones });
  };

  const addSkillEffect = (effectType: SkillEffectType) => {
    if (activeEffects.length >= 6) {
      pushToast('err', 'Mỗi kỹ năng hỗ trợ tối đa 6 hiệu ứng cùng lúc.');
      return;
    }
    const created = createPresetSkillEffect(effectType, activeEffects.length);
    created.id = `eff_${activeSkill.slot}_${Date.now().toString(36)}_${activeEffects.length}`;
    commitEffects([...activeEffects, created]);
  };

  const updateSkillEffect = (idx: number, patch: Partial<SkillEffectDefinition>) => {
    const next = activeEffects.map((e, i) => (i === idx ? { ...e, ...patch } : e));
    commitEffects(next);
  };

  const removeSkillEffect = (idx: number) => {
    if (activeEffects.length <= 1) {
      pushToast('err', 'Mỗi kỹ năng cần ít nhất 1 hiệu ứng.');
      return;
    }
    commitEffects(activeEffects.filter((_, i) => i !== idx));
  };

  const toggleEffectBuffStat = (idx: number, stat: SkillBuffStat) => {
    const cur = activeEffects[idx]?.buffStats || ['SPEED'];
    const has = cur.includes(stat);
    const next = has ? cur.filter((s) => s !== stat) : [...cur, stat];
    updateSkillEffect(idx, { buffStats: next.length > 0 ? next : [stat] });
  };

  const toggleAllEffectBuffStats = (idx: number) => {
    const cur = activeEffects[idx]?.buffStats || [];
    const allSelected = SKILL_BUFF_STATS.every((s) => cur.includes(s));
    updateSkillEffect(idx, { buffStats: allSelected ? ['SPEED'] : [...SKILL_BUFF_STATS] });
  };

  const toggleLocation = (loc: SkinExchangeLocation) => {
    if (!skinDraft) return;
    const cur = skinDraft.acquisition.exchangeLocations || [];
    const next = cur.includes(loc) ? cur.filter((x) => x !== loc) : [...cur, loc];
    setSkinDraft({
      ...skinDraft,
      acquisition: { ...skinDraft.acquisition, exchangeLocations: next.length ? next : ['LOCKER'] },
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/90 border border-slate-800">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="font-bold text-sm text-amber-200">Kho Nhân Vật, Bộ 4 Kỹ Năng Động & Kho Skin</h3>
            <p className="text-[11px] text-slate-400">
              Cấu hình động nhân vật, bật/tắt quyền chọn, vùng gây sát thương từ .gltf/.glb, giá bán & nơi trao đổi skin.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadAdminGltfTemplate('character_hero', 'lumina_character_hero_template.gltf')}
            className="px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/40 text-sky-200 text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Tải Mẫu .glTF (có DMG_ZONE_*)
          </button>
          <button
            type="button"
            onClick={() => {
              const nextChar = createBlankCharacter();
              const nextSkin = createBlankSkin(nextChar.id, true);
              nextChar.defaultSkinId = nextSkin.id;
              setCharDraft(nextChar);
              setSkinDraft(nextSkin);
              setSubTab('INFO');
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm Nhân Vật
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
            title="Tải lại"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Character List with Enable/Disable Toggle */}
        <div className="xl:col-span-3 space-y-2">
          <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
            <span className="font-bold text-slate-300">Danh Sách Nhân Vật ({characters.length})</span>
            <span>{skins.length} Skin</span>
          </div>
          {loading && characters.length === 0 && (
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-400 text-center">
              Đang tải danh sách nhân vật & skin...
            </div>
          )}
          {loadError && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 space-y-2">
              <div>{loadError}</div>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/50 text-[11px] font-bold"
              >
                Thử tải lại
              </button>
            </div>
          )}
          {characters.map((ch) => {
            const active = ch.id === charDraft.id;
            const meta = CHARACTER_ARCHETYPE_META[ch.archetype] || CHARACTER_ARCHETYPE_META.CUSTOM;
            return (
              <div
                key={ch.id}
                onClick={() => setCharDraft(ch)}
                className={`p-3 rounded-xl border cursor-pointer transition ${
                  active
                    ? 'bg-amber-500/15 border-amber-400'
                    : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="px-1.5 py-0.5 rounded text-[9px] font-extrabold text-slate-950"
                    style={{ backgroundColor: meta.colorHex }}
                  >
                    {meta.label.vi}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleChar(ch);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      ch.isEnabled
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                    }`}
                    title="Bật/tắt quyền cho phép user chọn nhân vật này"
                  >
                    {ch.isEnabled ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                    {ch.isEnabled ? 'Đang Bật' : 'Đã Tắt'}
                  </button>
                </div>
                <div className="mt-1.5 font-bold text-sm text-slate-100">{ch.name.vi}</div>
                <div className="text-[11px] text-slate-400">{ch.name.en}</div>
                <div className="mt-1.5 text-[10px] text-slate-500 font-mono">
                  Skins: {skins.filter((s) => s.characterId === ch.id).length} · 4 Skills
                </div>
              </div>
            );
          })}
        </div>

        {/* Center: Live 3D Preview (Character + Skin + Animations + Damage Zones) */}
        <div className="xl:col-span-4 space-y-3">
          <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Live 3D Preview & Test Kỹ Năng
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {skinDraft?.name.vi || 'Default'}
              </span>
            </div>
            <CharacterPreview3D
              modelUrl={skinDraft?.modelUrl || skinDraft?.defaultModelPath || '/models/player.glb'}
              topRightSlot={
                <ModelDownloadButtons
                  modelUrl={skinDraft?.modelUrl || skinDraft?.defaultModelPath || '/models/player.glb'}
                  filenameBase={skinDraft?.slug || charDraft.slug}
                  compact
                />
              }
              transform={skinDraft?.transform}
              skinVfx={skinDraft?.skinVfx ?? null}
              skills={charDraft.skills}
              language="vi"
              heightClass="h-80"
              highlightSkillSlot={subTab === 'SKILLS' ? activeSkill?.slot : null}
            />
          </div>
        </div>

        {/* Right: Sub-tab Editor (INFO / SKILLS / SKINS) */}
        <div className="xl:col-span-5 space-y-3">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setSubTab('INFO')}
              className={`py-1.5 rounded-lg text-[11px] font-bold ${
                subTab === 'INFO' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
              }`}
            >
              1. Thông Tin
            </button>
            <button
              type="button"
              onClick={() => setSubTab('SKILLS')}
              className={`py-1.5 rounded-lg text-[11px] font-bold ${
                subTab === 'SKILLS' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
              }`}
            >
              2. 4 Kỹ Năng
            </button>
            <button
              type="button"
              onClick={() => setSubTab('SKINS')}
              className={`py-1.5 rounded-lg text-[11px] font-bold ${
                subTab === 'SKINS' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
              }`}
            >
              3. Skin ({charSkins.length})
            </button>
          </div>

          {subTab === 'INFO' && (
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400">Tên (VI)</span>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={charDraft.name.vi}
                    onChange={(e) => setCharDraft({ ...charDraft, name: { ...charDraft.name, vi: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Name (EN)</span>
                  <input
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={charDraft.name.en}
                    onChange={(e) => setCharDraft({ ...charDraft, name: { ...charDraft.name, en: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Lớp (Archetype)</span>
                  <select
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                    value={charDraft.archetype}
                    onChange={(e) => setCharDraft({ ...charDraft, archetype: e.target.value as CharacterDefinition['archetype'] })}
                  >
                    {CHARACTER_ARCHETYPES.map((a) => (
                      <option key={a} value={a}>{CHARACTER_ARCHETYPE_META[a].label.vi} ({a})</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Trạng thái hiển thị</span>
                  <button
                    type="button"
                    onClick={() => setCharDraft({ ...charDraft, isEnabled: !charDraft.isEnabled })}
                    className={`w-full py-1.5 px-2.5 rounded-lg border font-bold text-left ${
                      charDraft.isEnabled
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                    }`}
                  >
                    {charDraft.isEnabled ? '✓ Cho phép user chọn' : '✕ Đang tắt (ẩn khỏi user)'}
                  </button>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-slate-400">Mô tả (VI)</span>
                <textarea
                  rows={2}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                  value={charDraft.description.vi}
                  onChange={(e) => setCharDraft({ ...charDraft, description: { ...charDraft.description, vi: e.target.value } })}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-slate-400">Cốt truyện / Lore (VI)</span>
                <textarea
                  rows={2}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700"
                  value={charDraft.lore.vi}
                  onChange={(e) => setCharDraft({ ...charDraft, lore: { ...charDraft.lore, vi: e.target.value } })}
                />
              </label>

              <div className="grid grid-cols-3 gap-2 pt-1">
                {(
                  [
                    ['maxHp', 'Max HP'],
                    ['baseAtk', 'Base ATK'],
                    ['baseDef', 'Base DEF'],
                    ['moveSpeed', 'Tốc độ'],
                    ['maxStamina', 'Max Thể Lực'],
                    ['staminaRegenPerSec', 'Hồi Thể Lực/s'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="space-y-1">
                    <span className="text-[10px] text-slate-400">{label}</span>
                    <input
                      type="number"
                      step={key === 'moveSpeed' ? '0.1' : '1'}
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                      value={charDraft.baseStats[key]}
                      onChange={(e) =>
                        setCharDraft({
                          ...charDraft,
                          baseStats: { ...charDraft.baseStats, [key]: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  </label>
                ))}
              </div>

              {/* Dynamic Basic Attack Stamina/Mana Cost Settings */}
              <div className="p-3 rounded-lg bg-slate-950/90 border border-cyan-500/35 space-y-2">
                <div className="text-[11px] font-bold text-cyan-300">
                  Tiêu Hao Thể Lực / Mana Đòn Đánh Thường (LMB & RMB)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-2 rounded bg-slate-900/80 border border-slate-800 space-y-1.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[11px] text-slate-200 font-semibold">Đánh chính [LMB] tốn Thể Lực/Mana</span>
                      <input
                        type="checkbox"
                        className="accent-cyan-400 w-4 h-4"
                        checked={Boolean(charDraft.baseStats.basicAttackUsesStamina)}
                        onChange={(e) =>
                          setCharDraft({
                            ...charDraft,
                            baseStats: {
                              ...charDraft.baseStats,
                              basicAttackUsesStamina: e.target.checked,
                              basicAttackStaminaCost:
                                e.target.checked && (charDraft.baseStats.basicAttackStaminaCost || 0) <= 0
                                  ? 5
                                  : charDraft.baseStats.basicAttackStaminaCost || 0,
                            },
                          })
                        }
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">Chi phí LMB (0–50)</span>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step={1}
                        disabled={!charDraft.baseStats.basicAttackUsesStamina}
                        className="w-20 px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-xs disabled:opacity-40"
                        value={charDraft.baseStats.basicAttackStaminaCost ?? 0}
                        onChange={(e) =>
                          setCharDraft({
                            ...charDraft,
                            baseStats: {
                              ...charDraft.baseStats,
                              basicAttackStaminaCost: Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0))),
                            },
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="p-2 rounded bg-slate-900/80 border border-slate-800 space-y-1.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[11px] text-slate-200 font-semibold">Đánh phụ [RMB] tốn Thể Lực/Mana</span>
                      <input
                        type="checkbox"
                        className="accent-cyan-400 w-4 h-4"
                        checked={Boolean(charDraft.baseStats.secondaryAttackUsesStamina)}
                        onChange={(e) =>
                          setCharDraft({
                            ...charDraft,
                            baseStats: {
                              ...charDraft.baseStats,
                              secondaryAttackUsesStamina: e.target.checked,
                              secondaryAttackStaminaCost:
                                e.target.checked && (charDraft.baseStats.secondaryAttackStaminaCost || 0) <= 0
                                  ? 6
                                  : charDraft.baseStats.secondaryAttackStaminaCost || 0,
                            },
                          })
                        }
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">Chi phí RMB (0–50)</span>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step={1}
                        disabled={!charDraft.baseStats.secondaryAttackUsesStamina}
                        className="w-20 px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-xs disabled:opacity-40"
                        value={charDraft.baseStats.secondaryAttackStaminaCost ?? 0}
                        onChange={(e) =>
                          setCharDraft({
                            ...charDraft,
                            baseStats: {
                              ...charDraft.baseStats,
                              secondaryAttackStaminaCost: Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0))),
                            },
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Class-Specific Primary & Secondary Weapon Restrictions */}
              <div className="p-3 rounded-lg bg-slate-950/90 border border-amber-500/35 space-y-2.5">
                <div className="text-[11px] font-bold text-amber-300">
                  Vũ Khí Riêng Của Nhân Vật (Chính [LMB] & Phụ [RMB])
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] text-slate-400">Vũ Khí Chính [LMB] được phép dùng:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {WEAPON_CLASSES.map((wc) => {
                      const cur = charDraft.weaponConfig?.allowedPrimaryWeapons || [];
                      const active = cur.includes(wc);
                      return (
                        <button
                          key={`prim-${wc}`}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? cur.length > 1 ? cur.filter((x) => x !== wc) : cur
                              : [...cur, wc];
                            setCharDraft({
                              ...charDraft,
                              weaponConfig: {
                                ...(charDraft.weaponConfig || getDefaultWeaponConfigForArchetype(charDraft.archetype)),
                                allowedPrimaryWeapons: next,
                              },
                            });
                          }}
                          className={`px-2 py-1 rounded-md border text-[10px] font-bold transition ${
                            active
                              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {active ? '✓ ' : ''}{WEAPON_CLASS_META[wc].label.vi}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] text-slate-400">Vũ Khí Phụ [RMB] được phép dùng:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {WEAPON_CLASSES.map((wc) => {
                      const cur = charDraft.weaponConfig?.allowedSecondaryWeapons || [];
                      const active = cur.includes(wc);
                      return (
                        <button
                          key={`sec-${wc}`}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? cur.length > 1 ? cur.filter((x) => x !== wc) : cur
                              : [...cur, wc];
                            setCharDraft({
                              ...charDraft,
                              weaponConfig: {
                                ...(charDraft.weaponConfig || getDefaultWeaponConfigForArchetype(charDraft.archetype)),
                                allowedSecondaryWeapons: next,
                              },
                            });
                          }}
                          className={`px-2 py-1 rounded-md border text-[10px] font-bold transition ${
                            active
                              ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {active ? '✓ ' : ''}{WEAPON_CLASS_META[wc].label.vi}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Upload Default Character 3D Model (.GLB) directly in INFO tab */}
              <div className="p-3 rounded-lg bg-slate-950/90 border border-sky-500/35 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold text-sky-300">
                      Model 3D Nhân Vật Mặc Định (.GLB)
                    </div>
                    <div className="text-[10px] text-slate-400 truncate font-mono">
                      {skinDraft?.modelUrl || skinDraft?.defaultModelPath || '/models/characters/char_swordsman_default.glb'}
                    </div>
                  </div>
                  <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" /> Tải lên .GLB
                    <input type="file" accept=".glb" className="hidden" onChange={handleUploadGlb} />
                  </label>
                </div>
                {skinDraft?.modelMeta && (skinDraft.modelMeta.triangleCount > 0 || (skinDraft.modelMeta.animations?.length ?? 0) > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-[10px]">
                    <div className="flex flex-wrap gap-2 font-mono text-slate-300">
                      <span>Tris: <strong className="text-amber-300">{skinDraft.modelMeta.triangleCount}</strong></span>
                      <span>Meshes: <strong className="text-amber-300">{skinDraft.modelMeta.meshCount}</strong></span>
                      <span>Clips: <strong className="text-emerald-300">{skinDraft.modelMeta.animations?.length || 0}</strong></span>
                      {(skinDraft.modelMeta.detectedDamageZones?.length ?? 0) > 0 && (
                        <span>DMG_ZONE: <strong className="text-purple-300">{skinDraft.modelMeta.detectedDamageZones.length}</strong></span>
                      )}
                    </div>
                    {(skinDraft.modelMeta.detectedSkills?.length ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={handleApplyDetectedSkillsFromGlb}
                        className="px-2 py-0.5 rounded bg-purple-600/30 hover:bg-purple-600/45 border border-purple-400/40 text-purple-200 font-bold flex items-center gap-1"
                      >
                        <Wand2 className="w-3 h-3" /> Áp dụng {skinDraft.modelMeta.detectedSkills.length} kỹ năng từ .GLB
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                {!charDraft.isBuiltin ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteCharacter(charDraft.id)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Xóa
                  </button>
                ) : (
                  <span className="text-[10px] text-slate-500">Nhân vật mặc định (dùng nút Tắt để ẩn)</span>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  <AdminJsonToolkit<typeof charDraft>
                    sectionName={`Nhân vật: ${charDraft.name.vi}`}
                    filePrefix={`character_${charDraft.id}`}
                    sampleData={charDraft}
                    currentData={charDraft}
                    compact
                    guideText="Import JSON để nạp nhanh bộ chỉ số baseStats, unlockConfig và 4 kỹ năng (skills) của nhân vật."
                    validate={(parsed) => {
                      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                        return { ok: false, error: 'JSON phải là object CharacterDefinition.' };
                      }
                      const merged = { ...charDraft, ...(parsed as Partial<typeof charDraft>), id: charDraft.id };
                      return { ok: true, data: merged, summary: `Hợp lệ — cập nhật nhân vật "${merged.name?.vi || merged.id}"` };
                    }}
                    onApply={(merged) => setCharDraft(merged)}
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveCharacter()}
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" /> Lưu Nhân Vật
                  </button>
                </div>
              </div>
            </div>
          )}

          {subTab === 'SKILLS' && activeSkill && (
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  {[0, 1, 2, 3].map((i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setActiveSkillIdx(i)}
                      className={`px-3 py-1 rounded-lg font-bold border ${
                        activeSkillIdx === i
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-950 text-slate-300 border-slate-700'
                      }`}
                    >
                      Skill {i + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleApplyDetectedSkillsFromGlb}
                  className="px-2.5 py-1 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/40 text-purple-200 font-bold flex items-center gap-1 text-[11px]"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Áp Dụng Từ .GLB
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400">Tên Kỹ Năng (VI)</span>
                  <input
                    className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                    value={activeSkill.name.vi}
                    onChange={(e) => updateActiveSkill({ name: { ...activeSkill.name, vi: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Animation Clip</span>
                  <input
                    className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono"
                    value={activeSkill.clip}
                    onChange={(e) => updateActiveSkill({ clip: e.target.value })}
                  />
                </label>
              </div>

              {/* Dynamic Skill 3D VFX Source Selector: GLB Built-in Only vs + System VFX */}
              {(() => {
                const useSystemVfx = (activeSkill.vfxPreset || 'AUTO') !== 'NONE';
                return (
                  <div className="p-2.5 rounded-lg bg-slate-950/85 border border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" /> Nguồn Hiệu Ứng 3D Kỹ Năng (VFX)
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {useSystemVfx
                            ? 'Đang cộng thêm hiệu ứng 3D của hệ thống lên trên animation nhân vật.'
                            : 'Chỉ dùng hiệu ứng có sẵn trong file .GLB — không chồng hiệu ứng mặc định của hệ thống.'}
                        </div>
                      </div>
                      <div className="flex items-center rounded-lg bg-slate-900 p-0.5 border border-slate-700/80">
                        <button
                          type="button"
                          onClick={() => updateActiveSkill({ vfxPreset: 'NONE' })}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition ${
                            !useSystemVfx
                              ? 'bg-emerald-500 text-slate-950 shadow'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Chỉ VFX file .GLB
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveSkill({
                              vfxPreset: useSystemVfx ? activeSkill.vfxPreset : 'AUTO',
                            })
                          }
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition ${
                            useSystemVfx
                              ? 'bg-sky-500 text-slate-950 shadow'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          + Thêm VFX Hệ Thống
                        </button>
                      </div>
                    </div>

                    {useSystemVfx && (
                      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800/80">
                        <label className="col-span-2 space-y-1">
                          <span className="text-[10px] text-slate-400">Kiểu VFX Hệ Thống</span>
                          <select
                            className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-[11px]"
                            value={activeSkill.vfxPreset || 'AUTO'}
                            onChange={(e) => updateActiveSkill({ vfxPreset: e.target.value as SkillVfxPreset })}
                          >
                            {SKILL_VFX_PRESETS.filter((p) => p !== 'NONE').map((preset) => (
                              <option key={preset} value={preset}>
                                {SKILL_VFX_PRESET_META[preset].label.vi}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] text-slate-400">Màu VFX Hệ Thống</span>
                          <input
                            type="color"
                            className="w-full h-8 rounded bg-slate-900 border border-slate-700"
                            value={activeSkill.vfxColorHex}
                            onChange={(e) => updateActiveSkill({ vfxColorHex: e.target.value })}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Thể lực (⚡)</span>
                  <input
                    type="number"
                    className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                    value={activeSkill.staminaCost}
                    onChange={(e) => updateActiveSkill({ staminaCost: Number(e.target.value) || 0 })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Hồi chiêu (s)</span>
                  <input
                    type="number"
                    step="0.5"
                    className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                    value={activeSkill.cooldownSec}
                    onChange={(e) => updateActiveSkill({ cooldownSec: Number(e.target.value) || 1 })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Lướt (m)</span>
                  <input
                    type="number"
                    step="0.5"
                    className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono"
                    value={activeSkill.dashDistance}
                    onChange={(e) => updateActiveSkill({ dashDistance: Number(e.target.value) || 0 })}
                  />
                </label>
              </div>

              {/* Dynamic Multi-Effect Stack Editor (1..6 effects per skill) */}
              <div className="p-3 rounded-lg bg-slate-950/90 border border-amber-500/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-amber-300">
                      Danh Sách Hiệu Ứng Kỹ Năng ({activeEffects.length}/6 — Có thể gắn nhiều hiệu ứng)
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Hiệu ứng phe Địch gây sát thương/khống chế lên quái &amp; Boss; hiệu ứng Đồng Đội hồi máu/buff cho bản thân &amp; đồng đội Co-op trong vùng.
                    </div>
                  </div>
                  {activeEffects.length > 0 && (() => {
                    const anyVfxOn = activeEffects.some((e) => e.vfxEnabled !== false);
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          commitEffects(activeEffects.map((e) => ({ ...e, vfxEnabled: !anyVfxOn })))
                        }
                        className={`px-2.5 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1.5 transition ${
                          anyVfxOn
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25'
                            : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700'
                        }`}
                        title="Bật hoặc tắt hiển thị VFX vùng cho tất cả hiệu ứng trong danh sách (thông số vẫn luôn áp dụng)"
                      >
                        {anyVfxOn ? <ToggleRight className="w-3.5 h-3.5 text-emerald-400" /> : <ToggleLeft className="w-3.5 h-3.5 text-slate-400" />}
                        {anyVfxOn ? 'Tắt VFX tất cả (Chỉ thông số)' : 'Bật VFX tất cả hiệu ứng'}
                      </button>
                    );
                  })()}
                </div>

                {/* Quick-Add Effect Preset Bar */}
                <div className="flex flex-wrap gap-1.5">
                  {SKILL_EFFECT_TYPES.map((et) => {
                    const meta = SKILL_EFFECT_TYPE_META[et];
                    return (
                      <button
                        key={et}
                        type="button"
                        disabled={activeEffects.length >= 6}
                        onClick={() => addSkillEffect(et)}
                        className="px-2 py-1 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-[10px] font-semibold flex items-center gap-1 transition-colors"
                        style={{ color: meta.colorHex }}
                      >
                        <Plus className="w-3 h-3" /> {meta.shortLabel.vi}
                      </button>
                    );
                  })}
                </div>

                {/* Individual Effect Cards */}
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {activeEffects.map((eff, eIdx) => {
                    const effMeta = SKILL_EFFECT_TYPE_META[eff.effectType] || SKILL_EFFECT_TYPE_META.INSTANT_DAMAGE;
                    const teamMeta = SKILL_TARGET_TEAM_META[eff.targetTeam] || SKILL_TARGET_TEAM_META.ENEMY;
                    const allBuffsSelected = SKILL_BUFF_STATS.every((st) => eff.buffStats?.includes(st));
                    return (
                      <div
                        key={eff.id || eIdx}
                        className="p-2.5 rounded-lg bg-slate-900/95 border border-slate-700/80 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-950 border"
                              style={{ borderColor: `${effMeta.colorHex}66`, color: effMeta.colorHex }}
                            >
                              #{eIdx + 1} {effMeta.label.vi}
                            </span>
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-950/80"
                              style={{ color: teamMeta.colorHex }}
                            >
                              {teamMeta.label.vi}
                            </span>
                            {eff.durationSec > 0 ? (
                              <span className="text-[10px] text-sky-300 font-mono">
                                Vùng {eff.durationSec}s (mỗi {eff.tickIntervalSec}s)
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-mono">Tức thì</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateSkillEffect(eIdx, { vfxEnabled: eff.vfxEnabled === false })}
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 transition ${
                                eff.vfxEnabled !== false
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25'
                                  : 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25'
                              }`}
                              title={
                                eff.vfxEnabled !== false
                                  ? 'Đang hiển thị cả hiệu ứng VFX vùng và áp dụng thông số kỹ năng. Bấm để tắt VFX (chỉ áp dụng thông số).'
                                  : 'Đang tắt hiệu ứng VFX vùng, chỉ áp dụng thông số kỹ năng. Bấm để bật lại VFX vùng.'
                              }
                            >
                              {eff.vfxEnabled !== false ? (
                                <>
                                  <ToggleRight className="w-3.5 h-3.5 text-emerald-400" /> VFX + Thông số
                                </>
                              ) : (
                                <>
                                  <ToggleLeft className="w-3.5 h-3.5 text-amber-400" /> Chỉ thông số
                                </>
                              )}
                            </button>
                            {activeEffects.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeSkillEffect(eIdx)}
                                className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300"
                                title="Xóa hiệu ứng này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Row 1: Effect Type, Target Team, Shape */}
                        <div className="grid grid-cols-3 gap-2">
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Loại hiệu ứng</span>
                            <select
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px]"
                              value={eff.effectType}
                              onChange={(e) => {
                                const nextType = e.target.value as SkillEffectType;
                                const nextMeta = SKILL_EFFECT_TYPE_META[nextType];
                                updateSkillEffect(eIdx, {
                                  effectType: nextType,
                                  targetTeam: nextMeta.defaultTeam,
                                  vfxStyle: nextMeta.defaultStyle,
                                });
                              }}
                            >
                              {SKILL_EFFECT_TYPES.map((et) => (
                                <option key={et} value={et}>{SKILL_EFFECT_TYPE_META[et].label.vi}</option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Phe mục tiêu</span>
                            <select
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px]"
                              value={eff.targetTeam}
                              onChange={(e) => updateSkillEffect(eIdx, { targetTeam: e.target.value as SkillTargetTeam })}
                            >
                              {SKILL_TARGET_TEAMS.map((tm) => (
                                <option key={tm} value={tm}>{SKILL_TARGET_TEAM_META[tm].label.vi}</option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Hình dạng vùng</span>
                            <select
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px]"
                              value={eff.shape}
                              onChange={(e) => updateSkillEffect(eIdx, { shape: e.target.value as DamageZoneShape })}
                            >
                              {DAMAGE_ZONE_SHAPES.map((sh) => (
                                <option key={sh} value={sh}>{DAMAGE_ZONE_SHAPE_META[sh].label.vi}</option>
                              ))}
                            </select>
                          </label>
                        </div>

                        {/* Row 2: Spatial Geometry & Timing */}
                        <div className="grid grid-cols-4 gap-2">
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Bán kính/Rộng</span>
                            <input
                              type="number"
                              step="0.2"
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                              value={eff.radius}
                              onChange={(e) => {
                                const v = Number(e.target.value) || 1;
                                updateSkillEffect(eIdx, { radius: v, width: v });
                              }}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Dài / Tầm (m)</span>
                            <input
                              type="number"
                              step="0.2"
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                              value={eff.length}
                              onChange={(e) => updateSkillEffect(eIdx, { length: Number(e.target.value) || 1 })}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Offset Z (+Trước)</span>
                            <input
                              type="number"
                              step="0.2"
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                              value={eff.offsetZ}
                              onChange={(e) => updateSkillEffect(eIdx, { offsetZ: Number(e.target.value) || 0 })}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Độ trễ (s)</span>
                            <input
                              type="number"
                              step="0.05"
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                              value={eff.delaySec}
                              onChange={(e) => updateSkillEffect(eIdx, { delaySec: Math.max(0, Number(e.target.value) || 0) })}
                            />
                          </label>
                        </div>

                        {/* Row 3: Persistence, Tick, VFX Style & Color */}
                        <div className="grid grid-cols-4 gap-2">
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Tồn tại vùng (s)</span>
                            <input
                              type="number"
                              step="0.5"
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                              value={eff.durationSec}
                              onChange={(e) => updateSkillEffect(eIdx, { durationSec: Math.max(0, Number(e.target.value) || 0) })}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-slate-400">Nhịp tick (s)</span>
                            <input
                              type="number"
                              step="0.1"
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                              value={eff.tickIntervalSec}
                              onChange={(e) => updateSkillEffect(eIdx, { tickIntervalSec: Math.max(0.2, Number(e.target.value) || 0.5) })}
                            />
                          </label>
                          <label className={`space-y-0.5 ${eff.vfxEnabled === false ? 'opacity-45' : ''}`}>
                            <span className="text-[10px] text-slate-400">Kiểu VFX Vùng</span>
                            <select
                              disabled={eff.vfxEnabled === false}
                              className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] disabled:cursor-not-allowed"
                              value={eff.vfxStyle || 'AUTO'}
                              onChange={(e) => updateSkillEffect(eIdx, { vfxStyle: e.target.value as SkillFieldVfxStyle })}
                            >
                              {SKILL_FIELD_VFX_STYLES.map((st) => (
                                <option key={st} value={st}>{SKILL_FIELD_VFX_STYLE_META[st].label.vi}</option>
                              ))}
                            </select>
                          </label>
                          <label className={`space-y-0.5 ${eff.vfxEnabled === false ? 'opacity-45' : ''}`}>
                            <span className="text-[10px] text-slate-400">Màu riêng</span>
                            <input
                              type="color"
                              disabled={eff.vfxEnabled === false}
                              className="w-full h-7 rounded bg-slate-950 border border-slate-700 disabled:cursor-not-allowed"
                              value={eff.vfxColorHex || effMeta.colorHex}
                              onChange={(e) => updateSkillEffect(eIdx, { vfxColorHex: e.target.value })}
                            />
                          </label>
                        </div>

                        {/* Row 4: Effect-Specific Magnitudes */}
                        <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800/80">
                          {(eff.effectType === 'INSTANT_DAMAGE' ||
                            eff.effectType === 'PERSISTENT_DOT' ||
                            eff.effectType === 'SLOW_ZONE' ||
                            eff.effectType === 'STUN_ROOT' ||
                            eff.effectType === 'KNOCKBACK_PULL') && (
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-400">Hệ số ST (×ATK)</span>
                              <input
                                type="number"
                                step="0.1"
                                className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                                value={eff.damageMult}
                                onChange={(e) => updateSkillEffect(eIdx, { damageMult: Math.max(0, Number(e.target.value) || 0) })}
                              />
                            </label>
                          )}

                          {(eff.effectType === 'INSTANT_DAMAGE' || eff.effectType === 'KNOCKBACK_PULL') && (
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-400">Đẩy (+) / Hút (-)</span>
                              <input
                                type="number"
                                step="0.5"
                                className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                                value={eff.knockback}
                                onChange={(e) => updateSkillEffect(eIdx, { knockback: Number(e.target.value) || 0 })}
                              />
                            </label>
                          )}

                          {eff.effectType === 'SLOW_ZONE' && (
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-sky-300">Tỉ lệ làm chậm (%)</span>
                              <input
                                type="number"
                                step="5"
                                className="w-full px-1.5 py-1 rounded bg-slate-950 border border-sky-700/60 font-mono text-[11px]"
                                value={Math.round((eff.slowPct || 0) * 100)}
                                onChange={(e) =>
                                  updateSkillEffect(eIdx, { slowPct: Math.max(0, Math.min(0.85, (Number(e.target.value) || 0) / 100)) })
                                }
                              />
                            </label>
                          )}

                          {eff.effectType === 'HEAL_ZONE' && (
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-emerald-300">Hồi máu (% MaxHP)</span>
                              <input
                                type="number"
                                step="1"
                                className="w-full px-1.5 py-1 rounded bg-slate-950 border border-emerald-700/60 font-mono text-[11px]"
                                value={Math.round((eff.healPct || 0) * 100)}
                                onChange={(e) =>
                                  updateSkillEffect(eIdx, { healPct: Math.max(0, Math.min(0.6, (Number(e.target.value) || 0) / 100)) })
                                }
                              />
                            </label>
                          )}

                          {eff.effectType === 'DEBUFF_VULNERABLE' && (
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-pink-300">Tăng ST nhận (%)</span>
                              <input
                                type="number"
                                step="5"
                                className="w-full px-1.5 py-1 rounded bg-slate-950 border border-pink-700/60 font-mono text-[11px]"
                                value={Math.round((eff.vulnerablePct || 0) * 100)}
                                onChange={(e) =>
                                  updateSkillEffect(eIdx, { vulnerablePct: Math.max(0, Math.min(0.85, (Number(e.target.value) || 0) / 100)) })
                                }
                              />
                            </label>
                          )}

                          {eff.effectType !== 'INSTANT_DAMAGE' && eff.effectType !== 'HEAL_ZONE' && (
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-slate-400">Hiệu lực (s)</span>
                              <input
                                type="number"
                                step="0.5"
                                className="w-full px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[11px]"
                                value={eff.statusDurationSec}
                                onChange={(e) =>
                                  updateSkillEffect(eIdx, { statusDurationSec: Math.max(0.3, Number(e.target.value) || 1) })
                                }
                              />
                            </label>
                          )}

                          <label className="flex items-center gap-1.5 pt-4 text-[10px] text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(eff.followCaster)}
                              onChange={(e) => updateSkillEffect(eIdx, { followCaster: e.target.checked })}
                            />
                            Bám theo nhân vật
                          </label>
                        </div>

                        {/* Dynamic BUFF_ZONE Stat Selector (Speed / ATK / Damage Reduction / Stamina Regen / ALL) */}
                        {eff.effectType === 'BUFF_ZONE' && (
                          <div className="p-2 rounded bg-amber-950/25 border border-amber-500/30 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-[10px] font-bold text-amber-300">
                                Chọn chỉ số Buff động trong vùng:
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleAllEffectBuffStats(eIdx)}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  allBuffsSelected
                                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                                    : 'bg-slate-900 text-amber-200 border-amber-500/40 hover:bg-slate-800'
                                }`}
                              >
                                {allBuffsSelected ? '✓ Đang chọn TẤT CẢ (ALL)' : 'Chọn tất cả (ALL)'}
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {SKILL_BUFF_STATS.map((st) => {
                                const active = eff.buffStats?.includes(st);
                                const stMeta = SKILL_BUFF_STAT_META[st];
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => toggleEffectBuffStat(eIdx, st)}
                                    className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors ${
                                      active
                                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {stMeta.label.vi}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {eff.buffStats?.includes('SPEED') && (
                                <label className="space-y-0.5">
                                  <span className="text-[10px] text-sky-300">Tốc chạy (×)</span>
                                  <input
                                    type="number"
                                    step="0.05"
                                    className="w-full px-1.5 py-1 rounded bg-slate-950 border border-sky-700/60 font-mono text-[11px]"
                                    value={eff.speedMult}
                                    onChange={(e) =>
                                      updateSkillEffect(eIdx, { speedMult: Math.max(1, Number(e.target.value) || 1) })
                                    }
                                  />
                                </label>
                              )}
                              {eff.buffStats?.includes('ATK') && (
                                <label className="space-y-0.5">
                                  <span className="text-[10px] text-amber-300">Sát thương (×ATK)</span>
                                  <input
                                    type="number"
                                    step="0.05"
                                    className="w-full px-1.5 py-1 rounded bg-slate-950 border border-amber-700/60 font-mono text-[11px]"
                                    value={eff.atkMult}
                                    onChange={(e) =>
                                      updateSkillEffect(eIdx, { atkMult: Math.max(1, Number(e.target.value) || 1) })
                                    }
                                  />
                                </label>
                              )}
                              {eff.buffStats?.includes('DAMAGE_REDUCTION') && (
                                <label className="space-y-0.5">
                                  <span className="text-[10px] text-emerald-300">Giảm ST (%)</span>
                                  <input
                                    type="number"
                                    step="5"
                                    className="w-full px-1.5 py-1 rounded bg-slate-950 border border-emerald-700/60 font-mono text-[11px]"
                                    value={Math.round((eff.damageReductionPct || 0) * 100)}
                                    onChange={(e) =>
                                      updateSkillEffect(eIdx, {
                                        damageReductionPct: Math.max(0, Math.min(0.65, (Number(e.target.value) || 0) / 100)),
                                      })
                                    }
                                  />
                                </label>
                              )}
                              {eff.buffStats?.includes('STAMINA_REGEN') && (
                                <label className="space-y-0.5">
                                  <span className="text-[10px] text-purple-300">Hồi thể lực (×)</span>
                                  <input
                                    type="number"
                                    step="0.1"
                                    className="w-full px-1.5 py-1 rounded bg-slate-950 border border-purple-700/60 font-mono text-[11px]"
                                    value={eff.staminaRegenMult}
                                    onChange={(e) =>
                                      updateSkillEffect(eIdx, { staminaRegenMult: Math.max(1, Number(e.target.value) || 1) })
                                    }
                                  />
                                </label>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveCharacter()}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> Lưu Bộ 4 Kỹ Năng
                </button>
              </div>
            </div>
          )}

          {subTab === 'SKINS' && skinDraft && (
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-bold text-amber-300">
                  Skin của {charDraft.name.vi} ({charSkins.length})
                </span>
              </div>
              {/* Skin switcher */}
              <div className="flex flex-wrap items-center gap-1.5">
                {charSkins.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSkinDraft(s)}
                    className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] ${
                      skinDraft.id === s.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700'
                    }`}
                  >
                    {s.name.vi} {s.isDefault ? '★' : ''}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSkinDraft(createBlankSkin(charDraft.id))}
                  className="px-2.5 py-1 rounded-lg bg-sky-600/25 border border-sky-400/40 text-sky-200 font-bold text-[11px] flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Thêm Skin
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400">Tên Skin (VI)</span>
                  <input
                    className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                    value={skinDraft.name.vi}
                    onChange={(e) => setSkinDraft({ ...skinDraft, name: { ...skinDraft.name, vi: e.target.value } })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Độ hiếm</span>
                  <select
                    className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700"
                    value={skinDraft.rarity}
                    onChange={(e) => setSkinDraft({ ...skinDraft, rarity: e.target.value as CharacterSkinDefinition['rarity'] })}
                  >
                    {SKIN_RARITIES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-slate-400">Mô tả Skin (VI)</span>
                <textarea
                  rows={2}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700"
                  value={skinDraft.description.vi}
                  onChange={(e) => setSkinDraft({ ...skinDraft, description: { ...skinDraft.description, vi: e.target.value } })}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-slate-400">Cốt truyện / Lore Skin (VI)</span>
                <textarea
                  rows={2}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700"
                  value={skinDraft.lore.vi}
                  onChange={(e) => setSkinDraft({ ...skinDraft, lore: { ...skinDraft.lore, vi: e.target.value } })}
                />
              </label>

              {/* Upload GLB */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-[11px] text-slate-300 truncate max-w-[220px]">
                  Model: <span className="font-mono text-amber-300">{skinDraft.modelUrl || skinDraft.defaultModelPath}</span>
                </div>
                <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Upload .GLB
                  <input type="file" accept=".glb" className="hidden" onChange={handleUploadGlb} />
                </label>
              </div>

              {/* Multi-Layer Skin VFX Editor (Live 3D Preview) */}
              <div className="p-3 rounded-lg bg-slate-950/90 border border-purple-500/35 space-y-2.5">
                <div className="text-[11px] font-bold text-purple-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> Hiệu Ứng VFX Skin (Hào Quang, Trail & Tông Màu Skill)
                </div>
                {(() => {
                  const vfx = skinDraft.skinVfx || sanitizeSkinVfxConfig(null, skinDraft.ambientVfx);
                  const updateVfx = (patch: Partial<typeof vfx>) =>
                    setSkinDraft({
                      ...skinDraft,
                      skinVfx: { ...vfx, ...patch },
                    });
                  return (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-[10px] text-slate-400">Preset Hào Quang Skin</span>
                          <select
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px]"
                            value={vfx.auraPreset}
                            onChange={(e) => {
                              const nextPreset = e.target.value as SkinVfxPreset;
                              const meta = SKIN_VFX_PRESET_META[nextPreset];
                              updateVfx({
                                auraPreset: nextPreset,
                                primaryColor: meta?.defaultPrimary || vfx.primaryColor,
                                secondaryColor: meta?.defaultSecondary || vfx.secondaryColor,
                                trailColor: meta?.defaultPrimary || vfx.trailColor,
                              });
                            }}
                          >
                            {SKIN_VFX_PRESETS.map((p) => (
                              <option key={p} value={p}>
                                {SKIN_VFX_PRESET_META[p].label.vi} ({p})
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="space-y-1">
                            <span className="text-[10px] text-slate-400">Màu Chính</span>
                            <input
                              type="color"
                              className="w-full h-7 rounded bg-slate-900 border border-slate-700 cursor-pointer"
                              value={vfx.primaryColor}
                              onChange={(e) => updateVfx({ primaryColor: e.target.value })}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[10px] text-slate-400">Màu Phụ</span>
                            <input
                              type="color"
                              className="w-full h-7 rounded bg-slate-900 border border-slate-700 cursor-pointer"
                              value={vfx.secondaryColor}
                              onChange={(e) => updateVfx({ secondaryColor: e.target.value })}
                            />
                          </label>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-400">Cường độ ({vfx.intensity.toFixed(2)})</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.2"
                            max="2.5"
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[11px]"
                            value={vfx.intensity}
                            onChange={(e) => updateVfx({ intensity: Math.max(0.2, Math.min(2.5, Number(e.target.value) || 1)) })}
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-400">Tốc độ ({vfx.speed.toFixed(2)})</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.2"
                            max="3.0"
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[11px]"
                            value={vfx.speed}
                            onChange={(e) => updateVfx({ speed: Math.max(0.2, Math.min(3.0, Number(e.target.value) || 1)) })}
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-400">Bán kính ({vfx.radius.toFixed(2)})</span>
                          <input
                            type="number"
                            step="0.05"
                            min="0.4"
                            max="3.0"
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[11px]"
                            value={vfx.radius}
                            onChange={(e) => updateVfx({ radius: Math.max(0.4, Math.min(3.0, Number(e.target.value) || 1)) })}
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-3 gap-2 items-end">
                        <label className="flex items-center gap-1.5 text-[10px] text-slate-200 cursor-pointer pb-1">
                          <input
                            type="checkbox"
                            checked={Boolean(vfx.trailEnabled)}
                            onChange={(e) => updateVfx({ trailEnabled: e.target.checked })}
                          />
                          Vệt di chuyển (Trail)
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-400">Màu Vũ Khí (Hex)</span>
                          <input
                            type="text"
                            placeholder="#f97316"
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[11px]"
                            value={vfx.weaponGlowHex}
                            onChange={(e) => updateVfx({ weaponGlowHex: e.target.value })}
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-400">Đổi màu Skill (Hex)</span>
                          <input
                            type="text"
                            placeholder="#f97316"
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[11px]"
                            value={vfx.skillTintHex}
                            onChange={(e) => updateVfx({ skillTintHex: e.target.value })}
                          />
                        </label>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Dynamic Pricing & Exchange Location Settings */}
              <div className="p-3 rounded-lg bg-slate-950/90 border border-amber-500/30 space-y-2.5">
                <div className="text-[11px] font-bold text-amber-300">Cấu Hình Bán & Trao Đổi Động</div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Chế độ nhận</span>
                    <select
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700"
                      value={skinDraft.acquisition.mode}
                      onChange={(e) =>
                        setSkinDraft({
                          ...skinDraft,
                          acquisition: { ...skinDraft.acquisition, mode: e.target.value as CharacterSkinDefinition['acquisition']['mode'] },
                        })
                      }
                    >
                      {SKIN_ACQUISITION_MODES.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Tiền tệ</span>
                    <select
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700"
                      value={skinDraft.acquisition.currencyId}
                      onChange={(e) =>
                        setSkinDraft({
                          ...skinDraft,
                          acquisition: { ...skinDraft.acquisition, currencyId: e.target.value },
                        })
                      }
                    >
                      {currencies.map((c) => (
                        <option key={c.id} value={c.id}>{c.name.vi}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Giá tiền</span>
                    <input
                      type="number"
                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono"
                      value={skinDraft.acquisition.priceAmount}
                      onChange={(e) =>
                        setSkinDraft({
                          ...skinDraft,
                          acquisition: { ...skinDraft.acquisition, priceAmount: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                    />
                  </label>
                </div>

                {/* Exchange Item Barter Cost */}
                {(skinDraft.acquisition.mode === 'EXCHANGE' || skinDraft.acquisition.mode === 'SHOP_AND_EXCHANGE') && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">Vật phẩm trao đổi (Ma Thạch / Đá hiếm)</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSkinDraft({
                            ...skinDraft,
                            acquisition: {
                              ...skinDraft.acquisition,
                              exchangeCosts: [
                                ...(skinDraft.acquisition.exchangeCosts || []),
                                { itemId: allItems[0]?.id || 'mana_stone_ember', qty: 3 },
                              ],
                            },
                          })
                        }
                        className="text-[10px] text-sky-300 hover:underline font-bold"
                      >
                        + Thêm vật phẩm
                      </button>
                    </div>
                    {(skinDraft.acquisition.exchangeCosts || []).map((cost, ci) => (
                      <div key={ci} className="flex items-center gap-1.5">
                        <select
                          className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-700"
                          value={cost.itemId}
                          onChange={(e) => {
                            const next = [...skinDraft.acquisition.exchangeCosts];
                            next[ci] = { ...next[ci], itemId: e.target.value };
                            setSkinDraft({ ...skinDraft, acquisition: { ...skinDraft.acquisition, exchangeCosts: next } });
                          }}
                        >
                          {allItems.map((it) => (
                            <option key={it.id} value={it.id}>{it.name.vi} ({it.itemType})</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono"
                          value={cost.qty}
                          onChange={(e) => {
                            const next = [...skinDraft.acquisition.exchangeCosts];
                            next[ci] = { ...next[ci], qty: Math.max(1, Number(e.target.value) || 1) };
                            setSkinDraft({ ...skinDraft, acquisition: { ...skinDraft.acquisition, exchangeCosts: next } });
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = skinDraft.acquisition.exchangeCosts.filter((_, idx) => idx !== ci);
                            setSkinDraft({ ...skinDraft, acquisition: { ...skinDraft.acquisition, exchangeCosts: next } });
                          }}
                          className="p-1 text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Exchange Locations */}
                <div className="space-y-1">
                  <span className="text-[10px] text-slate-400">Nơi bán / trao đổi (chọn nhiều):</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SKIN_EXCHANGE_LOCATIONS.map((loc) => {
                      const checked = (skinDraft.acquisition.exchangeLocations || []).includes(loc);
                      return (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => toggleLocation(loc)}
                          className={`px-2 py-1 rounded-md border text-[10px] font-bold ${
                            checked
                              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                              : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          {checked ? '✓ ' : ''}{SKIN_EXCHANGE_LOCATION_META[loc].label.vi}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                {!skinDraft.isDefault ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteSkin(skinDraft.id)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Xóa Skin
                  </button>
                ) : (
                  <span className="text-[10px] text-slate-500">Skin mặc định của nhân vật</span>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSkin()}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> Lưu Skin
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
