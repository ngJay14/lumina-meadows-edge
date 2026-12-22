import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Crosshair,
  Flame,
  Heart,
  Lock,
  Shield,
  Sparkles,
  Swords,
  Users,
  Wind,
  X,
  Zap,
  ArrowLeftRight,
} from 'lucide-react';
import {
  CHARACTER_ARCHETYPE_META,
  CHARACTER_GENDER_META,
  CHARACTER_GENDERS,
  resolveSkinModelUrlForGender,
  sanitizeCharacterGender,
  SKIN_EXCHANGE_LOCATION_META,
  SKIN_VFX_PRESET_META,
  type CharacterGender,
} from '../../../shared/characterTypes.mjs';
import { WEAPON_CLASS_META, type ItemWeaponClass } from '../../../shared/itemAssetTypes.mjs';
import { useCharacterStore } from '../../store/useCharacterStore';
import { useGameStore } from '../../store/useGameStore';
import { useItemAssetStore } from '../../store/useItemAssetStore';
import { CharacterPreview3D } from '../shared/CharacterPreview3D';

const RARITY_BADGE: Record<string, string> = {
  COMMON: 'bg-slate-700/80 text-slate-200 border-slate-500/40',
  RARE: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
  EPIC: 'bg-purple-500/20 text-purple-300 border-purple-400/40',
  LEGENDARY: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
};

export function CharacterLockerModal() {
  const lockerOpen = useCharacterStore((s) => s.lockerOpen);
  const setLockerOpen = useCharacterStore((s) => s.setLockerOpen);
  const characters = useCharacterStore((s) => s.characters);
  const skins = useCharacterStore((s) => s.skins);
  const selectedCharacterId = useCharacterStore((s) => s.selectedCharacterId);
  const selectedSkins = useCharacterStore((s) => s.selectedSkins);
  const selectedGenders = useCharacterStore((s) => s.selectedGenders);
  const unlockedSkinIds = useCharacterStore((s) => s.unlockedSkinIds);
  const selectCharacter = useCharacterStore((s) => s.selectCharacter);
  const selectSkin = useCharacterStore((s) => s.selectSkin);
  const selectGender = useCharacterStore((s) => s.selectGender);
  const acquireSkin = useCharacterStore((s) => s.acquireSkin);

  const language = useGameStore((s) => s.language);
  const player = useGameStore((s) => s.player);
  const mode = useGameStore((s) => s.mode);
  const started = useGameStore((s) => s.started);
  const profileId = localStorage.getItem('lumina_profile_id_v1') || localStorage.getItem('lumina_profile_id') || '';
  const itemById = useItemAssetStore((s) => s.byId);
  const primaryCurrency = useItemAssetStore((s) => s.primaryCurrency);

  const [viewingCharId, setViewingCharId] = useState<string>(selectedCharacterId);
  const [viewingSkinId, setViewingSkinId] = useState<string>('');
  const [rightTab, setRightTab] = useState<'INFO' | 'SKINS'>('INFO');
  const [highlightSkillSlot, setHighlightSkillSlot] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const enabledCharacters = useMemo(() => characters.filter((c) => c.isEnabled), [characters]);

  const loadCatalogAndProfile = useCharacterStore((s) => s.loadCatalogAndProfile);

  useEffect(() => {
    if (!lockerOpen) {
      setFeedback(null);
      setHighlightSkillSlot(null);
      return;
    }
    // Always refresh per-user unlocked skins & catalog from server when opening the locker
    void loadCatalogAndProfile(profileId);
    const chId = enabledCharacters.some((c) => c.id === selectedCharacterId)
      ? selectedCharacterId
      : enabledCharacters[0]?.id || 'char_swordsman';
    setViewingCharId(chId);
    const skId =
      selectedSkins[chId] ||
      skins.find((s) => s.characterId === chId && s.isDefault)?.id ||
      skins.find((s) => s.characterId === chId)?.id ||
      '';
    setViewingSkinId(skId);
  }, [lockerOpen, profileId]);

  const activeChar = useMemo(
    () => enabledCharacters.find((c) => c.id === viewingCharId) || enabledCharacters[0] || null,
    [enabledCharacters, viewingCharId]
  );

  const charSkins = useMemo(
    () => skins.filter((s) => s.characterId === activeChar?.id && s.isEnabled),
    [skins, activeChar?.id]
  );

  // Always keep viewingSkinId strictly synced to a valid skin of the currently selected character
  useEffect(() => {
    if (!activeChar) return;
    if (charSkins.length === 0) {
      if (viewingSkinId !== '') setViewingSkinId('');
      return;
    }
    if (!charSkins.some((s) => s.id === viewingSkinId)) {
      const preferred =
        charSkins.find((s) => s.id === selectedSkins[activeChar.id])?.id ||
        charSkins.find((s) => s.isDefault)?.id ||
        charSkins[0].id;
      setViewingSkinId(preferred);
    }
  }, [activeChar?.id, charSkins, viewingSkinId, selectedSkins]);

  const activeSkin = useMemo(
    () =>
      charSkins.find((s) => s.id === viewingSkinId) ||
      charSkins.find((s) => s.id === selectedSkins[activeChar?.id || '']) ||
      charSkins[0] ||
      null,
    [charSkins, viewingSkinId, selectedSkins, activeChar?.id]
  );

  if (!lockerOpen || !activeChar) return null;

  const isEn = language === 'en';
  const isCurrentChar = selectedCharacterId === activeChar.id;
  const isSkinOwned =
    !activeSkin ||
    activeSkin.isDefault ||
    activeSkin.acquisition?.mode === 'FREE' ||
    unlockedSkinIds.includes(activeSkin.id);
  const isSkinEquipped = activeSkin ? selectedSkins[activeChar.id] === activeSkin.id : false;

  const handleSelectChar = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await selectCharacter(activeChar.id, profileId);
    setBusy(false);
    if (res.ok) {
      // Also apply character base stats if not mid-PvP
      if (mode !== 'PVP') {
        useGameStore.setState((st) => ({
          player: {
            ...st.player,
            maxHp: Math.max(st.player.maxHp, activeChar.baseStats.maxHp),
            currentHp: Math.min(Math.max(st.player.maxHp, activeChar.baseStats.maxHp), st.player.currentHp),
          },
        }));
      }
      setFeedback({
        ok: true,
        msg: isEn
          ? `Selected ${activeChar.name.en}!`
          : `Đã chọn nhân vật ${activeChar.name.vi}!`,
      });
    } else {
      setFeedback({ ok: false, msg: res.error || 'Error' });
    }
  };

  const handleEquipSkin = async (skinId: string) => {
    setBusy(true);
    setFeedback(null);
    const res = await selectSkin(activeChar.id, skinId, profileId);
    setBusy(false);
    if (res.ok) {
      setFeedback({
        ok: true,
        msg: isEn ? 'Skin equipped!' : 'Đã trang bị trang phục!',
      });
    } else {
      setFeedback({ ok: false, msg: res.error || 'Error' });
    }
  };

  const handleAcquireSkin = async (method: 'SHOP' | 'EXCHANGE') => {
    if (!activeSkin) return;
    setBusy(true);
    setFeedback(null);
    const res = await acquireSkin({
      skinId: activeSkin.id,
      method,
      location: 'LOCKER',
      saveMode: mode === 'COOP' ? 'COOP' : 'SOLO',
      profileId,
      clientGold: player.embers,
      clientItemBag: player.itemBag ?? {},
    });
    setBusy(false);
    if (res.ok) {
      // Sync local currency/itemBag immediately
      useGameStore.setState((st) => ({
        player: {
          ...st.player,
          embers: typeof res.remainingGold === 'number' ? res.remainingGold : st.player.embers,
          itemBag: res.itemBag ? res.itemBag : st.player.itemBag,
        },
      }));
      await selectSkin(activeChar.id, activeSkin.id, profileId);
      setFeedback({
        ok: true,
        msg: isEn
          ? `Unlocked & equipped ${activeSkin.name.en}!`
          : `Đã mở khóa và trang bị ${activeSkin.name.vi}!`,
      });
    } else {
      setFeedback({ ok: false, msg: res.error || (isEn ? 'Transaction failed.' : 'Giao dịch thất bại.') });
    }
  };

  const activeGender: CharacterGender = sanitizeCharacterGender(
    selectedGenders[activeChar.id],
    activeChar.defaultGender || (activeChar.archetype === 'RANGER' ? 'FEMALE' : 'MALE')
  );
  const previewModelUrl =
    resolveSkinModelUrlForGender(activeSkin, activeGender) || '/models/player.glb';

  const handleSelectGender = async (gender: CharacterGender) => {
    setFeedback(null);
    await selectGender(activeChar.id, gender, profileId);
  };

  const archMeta = CHARACTER_ARCHETYPE_META[activeChar.archetype] || CHARACTER_ARCHETYPE_META.CUSTOM;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4">
      <div className="relative w-full max-w-6xl max-h-[94dvh] flex flex-col rounded-2xl border border-amber-500/35 bg-stone-950/95 text-stone-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-amber-500/20 bg-gradient-to-r from-stone-900 via-stone-950 to-stone-900">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display font-extrabold text-sm sm:text-base text-amber-200 leading-tight">
                {isEn ? 'Character Roster & Skin Wardrobe' : 'Kho Nhân Vật & Kho Trang Phục'}
              </h2>
              <p className="text-[11px] text-stone-400">
                {isEn
                  ? 'Preview 3D animations, test 4 active skills, and customize skins'
                  : 'Xem trước 3D, thử bộ 4 kỹ năng động và tùy biến trang phục nhân vật'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-900 border border-amber-500/30 text-xs font-mono font-bold text-amber-300">
              <span>{primaryCurrency.symbol || '✦'}</span>
              <span>{player.embers}</span>
            </div>
            <button
              type="button"
              onClick={() => setLockerOpen(false)}
              className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main 3-column body */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 sm:p-4">
          {/* Left: Character Roster */}
          <div className="lg:col-span-3 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto pb-1 lg:pb-0">
            {enabledCharacters.map((ch) => {
              const selected = ch.id === activeChar.id;
              const equipped = ch.id === selectedCharacterId;
              const meta = CHARACTER_ARCHETYPE_META[ch.archetype] || CHARACTER_ARCHETYPE_META.CUSTOM;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setViewingCharId(ch.id);
                    const defSk =
                      selectedSkins[ch.id] ||
                      skins.find((s) => s.characterId === ch.id && s.isDefault)?.id ||
                      skins.find((s) => s.characterId === ch.id)?.id ||
                      '';
                    setViewingSkinId(defSk);
                    setHighlightSkillSlot(null);
                    setFeedback(null);
                  }}
                  className={`min-w-[175px] lg:min-w-0 text-left p-3 rounded-xl border transition ${
                    selected
                      ? 'bg-amber-500/15 border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.18)]'
                      : 'bg-stone-900/75 border-stone-800 hover:border-amber-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider text-stone-950"
                      style={{ backgroundColor: meta.colorHex }}
                    >
                      {isEn ? meta.label.en : meta.label.vi}
                    </span>
                    {equipped && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400">
                        <Check className="w-3 h-3" /> {isEn ? 'Active' : 'Đang chọn'}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 font-bold text-sm text-amber-100 truncate">
                    {isEn ? ch.name.en : ch.name.vi}
                  </div>
                  <div className="text-[11px] text-stone-400 truncate">
                    {isEn ? ch.title.en : ch.title.vi}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-[10px] font-mono text-stone-300">
                    <span>♥ {ch.baseStats.maxHp}</span>
                    <span>⚔ {ch.baseStats.baseAtk}</span>
                    <span>⚡ {ch.baseStats.maxStamina}</span>
                  </div>
                  {ch.weaponConfig && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {ch.weaponConfig.allowedPrimaryWeapons.slice(0, 2).map((wc) => (
                        <span
                          key={`p-${wc}`}
                          className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[9px] font-semibold text-amber-200"
                        >
                          {isEn ? '1: ' : 'Chính: '}
                          {WEAPON_CLASS_META[wc as ItemWeaponClass]?.label?.[language] || wc}
                        </span>
                      ))}
                      {ch.weaponConfig.allowedSecondaryWeapons.slice(0, 2).map((wc) => (
                        <span
                          key={`s-${wc}`}
                          className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-[9px] font-semibold text-sky-200"
                        >
                          {isEn ? '2: ' : 'Phụ: '}
                          {WEAPON_CLASS_META[wc as ItemWeaponClass]?.label?.[language] || wc}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Center: 3D Preview + Gender Toggle + Action Bar */}
          <div className="lg:col-span-5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-900/90 border border-stone-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
                {isEn ? 'Character Gender' : 'Giới Tính Nhân Vật'}
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-stone-950 border border-stone-800">
                {CHARACTER_GENDERS.map((g) => {
                  const gMeta = CHARACTER_GENDER_META[g];
                  const active = activeGender === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => void handleSelectGender(g)}
                      className={`px-3 py-1 rounded-md text-xs font-extrabold transition flex items-center gap-1.5 ${
                        active
                          ? g === 'FEMALE'
                            ? 'bg-pink-500/25 border border-pink-400/70 text-pink-200 shadow-[0_0_10px_rgba(244,114,182,0.22)]'
                            : 'bg-sky-500/25 border border-sky-400/70 text-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.22)]'
                          : 'text-stone-400 hover:text-stone-100 border border-transparent'
                      }`}
                    >
                      <span>{gMeta.symbol}</span>
                      <span>{isEn ? gMeta.label.en : gMeta.label.vi}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <CharacterPreview3D
              modelUrl={previewModelUrl}
              transform={activeSkin?.transform}
              skinVfx={activeSkin?.skinVfx ?? null}
              skills={activeChar.skills}
              language={language}
              heightClass="h-64 sm:h-80"
              highlightSkillSlot={highlightSkillSlot}
            />

            {feedback && (
              <div
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  feedback.ok
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                }`}
              >
                {feedback.msg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || isCurrentChar || (started && mode === 'PVP')}
                onClick={handleSelectChar}
                className={`flex-1 py-2.5 px-4 rounded-xl font-extrabold text-xs transition ${
                  isCurrentChar
                    ? 'bg-emerald-600/30 border border-emerald-400/50 text-emerald-200 cursor-default'
                    : started && mode === 'PVP'
                      ? 'bg-stone-800 text-stone-500 cursor-not-allowed'
                      : 'bg-amber-500 hover:bg-amber-400 text-stone-950 active:scale-[0.98]'
                }`}
              >
                {isCurrentChar
                  ? isEn
                    ? '✓ Currently Selected Character'
                    : '✓ Nhân Vật Đang Sử Dụng'
                  : started && mode === 'PVP'
                    ? isEn
                      ? 'Locked during PvP Match'
                      : 'Khóa đổi tướng trong trận PvP'
                    : isEn
                      ? `Play as ${activeChar.name.en}`
                      : `Chọn ${activeChar.name.vi}`}
              </button>
            </div>
          </div>

          {/* Right: Info & 4 Skills OR Skin Wardrobe */}
          <div className="lg:col-span-4 flex flex-col gap-2.5 min-h-0">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-900 border border-stone-800">
              <button
                type="button"
                onClick={() => setRightTab('INFO')}
                className={`py-1.5 rounded-lg text-xs font-bold transition ${
                  rightTab === 'INFO' ? 'bg-amber-500 text-stone-950' : 'text-stone-300 hover:text-white'
                }`}
              >
                {isEn ? 'Info & 4 Skills' : 'Thông Tin & 4 Kỹ Năng'}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('SKINS')}
                className={`py-1.5 rounded-lg text-xs font-bold transition ${
                  rightTab === 'SKINS' ? 'bg-amber-500 text-stone-950' : 'text-stone-300 hover:text-white'
                }`}
              >
                {isEn ? `Skins (${charSkins.length})` : `Kho Skin (${charSkins.length})`}
              </button>
            </div>

            {rightTab === 'INFO' ? (
              <div className="flex flex-col gap-2.5 overflow-y-auto pr-1">
                <div className="p-3 rounded-xl bg-stone-900/80 border border-stone-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-amber-200 text-sm">
                      {isEn ? activeChar.name.en : activeChar.name.vi}
                    </h3>
                    <span
                      className="px-2 py-0.5 rounded text-[10px] font-bold text-stone-950"
                      style={{ backgroundColor: archMeta.colorHex }}
                    >
                      {isEn ? archMeta.label.en : archMeta.label.vi}
                    </span>
                  </div>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    {isEn ? activeChar.description.en : activeChar.description.vi}
                  </p>
                  {activeChar.lore?.vi && (
                    <p className="text-[11px] italic text-stone-400 border-l-2 border-amber-500/40 pl-2">
                      {isEn ? activeChar.lore.en : activeChar.lore.vi}
                    </p>
                  )}

                  {/* Base stats grid */}
                  <div className="grid grid-cols-3 gap-1.5 pt-1.5 text-[11px] font-mono">
                    <div className="px-2 py-1 rounded bg-stone-950/80 border border-stone-800 flex items-center gap-1">
                      <Heart className="w-3 h-3 text-rose-400" /> {activeChar.baseStats.maxHp}
                    </div>
                    <div className="px-2 py-1 rounded bg-stone-950/80 border border-stone-800 flex items-center gap-1">
                      <Swords className="w-3 h-3 text-amber-400" /> {activeChar.baseStats.baseAtk}
                    </div>
                    <div className="px-2 py-1 rounded bg-stone-950/80 border border-stone-800 flex items-center gap-1">
                      <Shield className="w-3 h-3 text-sky-400" /> {activeChar.baseStats.baseDef}
                    </div>
                    <div className="px-2 py-1 rounded bg-stone-950/80 border border-stone-800 flex items-center gap-1">
                      <Zap className="w-3 h-3 text-cyan-300" /> {activeChar.baseStats.maxStamina}
                    </div>
                    <div className="px-2 py-1 rounded bg-stone-950/80 border border-stone-800 flex items-center gap-1">
                      <Wind className="w-3 h-3 text-emerald-400" /> {activeChar.baseStats.moveSpeed}
                    </div>
                    <div className="px-2 py-1 rounded bg-stone-950/80 border border-stone-800 flex items-center gap-1">
                      <Flame className="w-3 h-3 text-orange-400" /> {Math.round(activeChar.baseStats.critRate * 100)}%
                    </div>
                  </div>
                  {(activeChar.baseStats.basicAttackUsesStamina || activeChar.baseStats.secondaryAttackUsesStamina) && (
                    <div className="mt-1.5 px-2 py-1 rounded bg-cyan-950/50 border border-cyan-500/30 text-[10px] text-cyan-200 flex items-center justify-between gap-2">
                      <span>{isEn ? '⚡ Basic Attack Cost:' : '⚡ Đánh thường tốn Thể Lực:'}</span>
                      <span className="font-mono font-bold">
                        {activeChar.baseStats.basicAttackUsesStamina ? `LMB ${activeChar.baseStats.basicAttackStaminaCost}` : 'LMB 0'}
                        {' · '}
                        {activeChar.baseStats.secondaryAttackUsesStamina ? `RMB ${activeChar.baseStats.secondaryAttackStaminaCost}` : 'RMB 0'}
                      </span>
                    </div>
                  )}
                </div>

                {/* 4 Skills List */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300/90 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    {isEn ? '4 Active Skills (Click to Preview)' : 'Bộ 4 Kỹ Năng (Bấm để xem 3D)'}
                  </div>
                  {activeChar.skills.map((sk) => (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => setHighlightSkillSlot(sk.slot)}
                      className={`w-full text-left p-2.5 rounded-xl border transition ${
                        highlightSkillSlot === sk.slot
                          ? 'bg-amber-500/15 border-amber-400'
                          : 'bg-stone-900/75 border-stone-800 hover:border-amber-500/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-5 rounded-md text-[10px] font-extrabold flex items-center justify-center text-stone-950 shrink-0"
                            style={{ backgroundColor: sk.vfxColorHex }}
                          >
                            {sk.slot}
                          </span>
                          <span className="font-bold text-xs text-stone-100 truncate">
                            {isEn ? sk.name.en : sk.name.vi}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-stone-300 shrink-0">
                          <span className="text-sky-300">⚡{sk.staminaCost}</span>
                          <span className="text-amber-300">{sk.cooldownSec}s</span>
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-stone-400 leading-snug">
                        {isEn ? sk.description.en : sk.description.vi}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-stone-500 font-mono">
                        <Crosshair className="w-3 h-3 text-amber-400/80" />
                        <span>{sk.damageZones?.[0]?.shape || 'CIRCLE'}</span>
                        <span>· ×{sk.damageZones?.[0]?.damageMult ?? 1.5} ATK</span>
                        <span>· Clip: {sk.clip}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* Skin Wardrobe Tab (strictly filtered to activeChar) */
              <div className="flex flex-col gap-2 overflow-y-auto pr-1">
                <div className="px-1 text-[11px] font-bold text-amber-300/90 flex items-center justify-between">
                  <span>
                    {isEn
                      ? `Skins for ${activeChar.name.en}`
                      : `Trang phục của ${activeChar.name.vi}`}
                  </span>
                  <span className="font-mono text-stone-400">{charSkins.length}</span>
                </div>
                {charSkins.map((sk) => {
                  const owned = sk.isDefault || sk.acquisition?.mode === 'FREE' || unlockedSkinIds.includes(sk.id);
                  const equipped = selectedSkins[activeChar.id] === sk.id;
                  const viewing = activeSkin?.id === sk.id;
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => {
                        setViewingSkinId(sk.id);
                        setFeedback(null);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition ${
                        viewing
                          ? owned
                            ? 'bg-amber-500/15 border-amber-400'
                            : 'bg-stone-900/95 border-rose-400/60'
                          : owned
                            ? 'bg-stone-900/80 border-stone-800 hover:border-amber-500/40'
                            : 'bg-stone-950/85 border-stone-800/80 opacity-80 hover:opacity-100 hover:border-stone-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-bold text-xs truncate flex items-center gap-1.5 ${owned ? 'text-amber-100' : 'text-stone-400'}`}>
                          {!owned && <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                          {isEn ? sk.name.en : sk.name.vi}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${RARITY_BADGE[sk.rarity] || RARITY_BADGE.COMMON}`}>
                          {sk.rarity}
                        </span>
                      </div>
                      {sk.skinVfx && sk.skinVfx.auraPreset !== 'NONE' && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold border"
                            style={{
                              borderColor: `${sk.skinVfx.primaryColor}66`,
                              backgroundColor: `${sk.skinVfx.primaryColor}20`,
                              color: sk.skinVfx.primaryColor,
                            }}
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            {SKIN_VFX_PRESET_META[sk.skinVfx.auraPreset]?.label?.[language] || sk.skinVfx.auraPreset}
                          </span>
                          {sk.skinVfx.skillTintHex && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-purple-500/20 border border-purple-400/35 text-purple-200">
                              {isEn ? 'Custom Skill VFX' : 'Đổi màu Skill'}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="mt-1 flex items-center justify-between text-[10px]">
                        <span className={owned ? 'text-emerald-400 font-semibold' : 'text-rose-300 font-semibold flex items-center gap-1'}>
                          {equipped
                            ? isEn ? '✓ Equipped' : '✓ Đang mặc'
                            : owned
                              ? isEn ? '✓ Owned' : '✓ Đã sở hữu'
                              : (
                                <>
                                  <Lock className="w-3 h-3" />
                                  {isEn ? 'Locked' : 'Đã khóa'}
                                  {sk.acquisition.priceAmount > 0
                                    ? ` · ${sk.acquisition.priceAmount} ${primaryCurrency.symbol || '✦'}`
                                    : ''}
                                </>
                              )}
                        </span>
                        <span className="text-stone-500">
                          {(sk.acquisition.exchangeLocations || [])
                            .map((l) => (isEn ? SKIN_EXCHANGE_LOCATION_META[l]?.label.en : SKIN_EXCHANGE_LOCATION_META[l]?.label.vi) || l)
                            .slice(0, 2)
                            .join(' · ')}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {/* Selected Skin Detail + Lore + Equip/Buy/Exchange */}
                {activeSkin && (
                  <div className="p-3 rounded-xl bg-stone-900/90 border border-amber-500/25 space-y-2 mt-1">
                    <div className="text-xs font-bold text-amber-200">
                      {isEn ? activeSkin.name.en : activeSkin.name.vi}
                    </div>
                    <p className="text-[11px] text-stone-300 leading-relaxed">
                      {isEn ? activeSkin.description.en : activeSkin.description.vi}
                    </p>
                    {activeSkin.lore?.vi && (
                      <p className="text-[11px] text-stone-400 italic border-l-2 border-amber-500/40 pl-2">
                        {isEn ? activeSkin.lore.en : activeSkin.lore.vi}
                      </p>
                    )}
                    {activeSkin.flavorQuote?.vi && (
                      <p className="text-[10px] text-amber-300/80">
                        {isEn ? activeSkin.flavorQuote.en : activeSkin.flavorQuote.vi}
                      </p>
                    )}

                    {isSkinOwned ? (
                      <button
                        type="button"
                        disabled={busy || isSkinEquipped}
                        onClick={() => handleEquipSkin(activeSkin.id)}
                        className={`w-full py-2 rounded-lg font-bold text-xs transition ${
                          isSkinEquipped
                            ? 'bg-emerald-600/25 border border-emerald-400/40 text-emerald-200 cursor-default'
                            : 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                        }`}
                      >
                        {isSkinEquipped
                          ? isEn ? '✓ Equipped' : '✓ Đang trang bị'
                          : isEn ? 'Equip Skin' : 'Trang Bị Skin'}
                      </button>
                    ) : (
                      <div className="space-y-1.5 pt-1">
                        <div className="w-full py-1.5 px-2.5 rounded-lg bg-stone-950 border border-rose-500/40 text-rose-300 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-not-allowed">
                          <Lock className="w-3.5 h-3.5" />
                          <span>
                            {isEn ? 'Locked — Purchase or exchange to equip' : 'Đã khóa — Hãy mua hoặc trao đổi để chọn'}
                          </span>
                        </div>
                        {activeSkin.acquisition.exchangeLocations.includes('LOCKER') ? (
                          <>
                            {(activeSkin.acquisition.mode === 'SHOP' || activeSkin.acquisition.mode === 'SHOP_AND_EXCHANGE') && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAcquireSkin('SHOP')}
                                className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                              >
                                <Coins className="w-3.5 h-3.5" />
                                <span>
                                  {isEn ? 'Buy for' : 'Mua bằng'} {activeSkin.acquisition.priceAmount} {primaryCurrency.symbol || '✦'}
                                </span>
                              </button>
                            )}
                            {(activeSkin.acquisition.mode === 'EXCHANGE' || activeSkin.acquisition.mode === 'SHOP_AND_EXCHANGE') &&
                              activeSkin.acquisition.exchangeCosts.length > 0 && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleAcquireSkin('EXCHANGE')}
                                  className="w-full py-2 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
                                >
                                  <ArrowLeftRight className="w-3.5 h-3.5" />
                                  <span>
                                    {isEn ? 'Exchange:' : 'Đổi bằng:'}{' '}
                                    {activeSkin.acquisition.exchangeCosts
                                      .map((c) => {
                                        const it = itemById[c.itemId];
                                        const nm = it ? (isEn ? it.name.en : it.name.vi) : c.itemId;
                                        return `${c.qty}× ${nm}`;
                                      })
                                      .join(', ')}
                                  </span>
                                </button>
                              )}
                          </>
                        ) : (
                          <div className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2">
                            {isEn
                              ? 'Available at in-game Shop / Exchange Station.'
                              : 'Skin này chỉ bán / trao đổi tại Cửa Hàng hoặc Quầy Trao Đổi trong bản đồ.'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
