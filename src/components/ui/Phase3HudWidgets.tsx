import { useEffect, useState } from 'react';
import { localizeText } from '../../../shared/index.mjs';
import { KEYBINDS, matchesKeybind } from '../../data/keybinds';
import { getManifestCharacters } from '../../data/worldManifest';
import { useGameStore } from '../../store/useGameStore';
import {
  EMOTE_CATALOG,
  FALLBACK_STARTER_CHARACTER,
  usePhase3Store,
} from '../../store/usePhase3Store';
import { NpcStoreEventModals } from './NpcStoreEventModals';

export function Phase3HudWidgets() {
  const started = useGameStore((s) => s.started);
  const language = useGameStore((s) => s.language);
  const equippedMelee = useGameStore((s) => s.player.equippedMelee);
  const equippedBow = useGameStore((s) => s.player.equippedBow);

  const stamina = usePhase3Store((s) => s.stamina);
  const maxStamina = usePhase3Store((s) => s.maxStamina);
  const staminaExhausted = usePhase3Store((s) => s.staminaExhausted);
  const dashIframeActive = usePhase3Store((s) => s.dashIframeActive);
  const emoteWheelOpen = usePhase3Store((s) => s.emoteWheelOpen);
  const setEmoteWheelOpen = usePhase3Store((s) => s.setEmoteWheelOpen);
  const activeEmote = usePhase3Store((s) => s.activeEmote);
  const triggerEmote = usePhase3Store((s) => s.triggerEmote);
  const lowDurabilityWarning = usePhase3Store((s) => s.lowDurabilityWarning);
  const activeCharacter = usePhase3Store((s) => s.activeCharacter);
  const selectedCharacterId = usePhase3Store((s) => s.selectedCharacterId);
  const selectCharacter = usePhase3Store((s) => s.selectCharacter);
  const toast = usePhase3Store((s) => s.toast);

  const [charModalOpen, setCharModalOpen] = useState(false);

  const lang = language === 'en' ? 'en' : 'vi';

  // Hotkey from single-source KEYBINDS.EMOTE toggles Emote Wheel
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (matchesKeybind('EMOTE', e.code) && !e.repeat) {
        setEmoteWheelOpen(!usePhase3Store.getState().emoteWheelOpen);
      }
      if (matchesKeybind('PAUSE', e.code) && usePhase3Store.getState().emoteWheelOpen) {
        setEmoteWheelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, setEmoteWheelOpen]);

  if (!started) return null;

  const staminaPct = Math.max(0, Math.min(100, (stamina / Math.max(1, maxStamina)) * 100));
  const manifestChars = getManifestCharacters().filter((c) => c.isActive !== false);
  const characters = manifestChars.length > 0 ? manifestChars : [FALLBACK_STARTER_CHARACTER];
  const isUnarmed = Boolean(equippedMelee?.isUnarmed);

  const activeEmoteMeta = activeEmote
    ? EMOTE_CATALOG.find((e) => e.key === activeEmote.key) ?? EMOTE_CATALOG[0]
    : null;

  return (
    <>
      {/* Responsive Stamina Bar + Low Durability / Unarmed / Character / Emote Controls */}
      <div
        className="fixed left-3 bottom-3 sm:left-4 sm:bottom-4 z-30 pointer-events-auto flex flex-col gap-1.5 select-none"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {/* Low Durability or Unarmed Indicator */}
        {(lowDurabilityWarning || isUnarmed) && (
          <div
            className={`px-2.5 py-1 rounded-lg border text-[10px] sm:text-xs font-bold shadow-lg backdrop-blur-sm flex items-center gap-1.5 ${
              isUnarmed
                ? 'bg-stone-900/90 border-stone-400/70 text-stone-200'
                : 'bg-red-950/90 border-red-400/80 text-red-200 animate-pulse'
            }`}
          >
            <span>{isUnarmed ? '✊' : '⚠️'}</span>
            <span>
              {isUnarmed
                ? lang === 'vi'
                  ? `Đánh tay không (${equippedMelee.damageBonus} ATK)`
                  : `Unarmed Strike (${equippedMelee.damageBonus} ATK)`
                : lang === 'vi'
                ? 'Độ bền vũ khí ≤ 20% — Hãy sửa chữa!'
                : 'Weapon durability ≤ 20% — Repair soon!'}
            </span>
          </div>
        )}

        {/* Stamina Bar (Unified Fantasy-Amber Token) */}
        <div
          data-testid="stamina-bar"
          className="w-44 sm:w-56 rounded-xl fantasy-panel px-2.5 py-1.5"
        >
          <div className="flex items-center justify-between text-[10px] font-bold mb-1">
            <span className={staminaExhausted ? 'text-red-400 animate-pulse' : 'text-amber-300'}>
              {staminaExhausted
                ? lang === 'vi'
                  ? '⚡ KIỆT SỨC'
                  : '⚡ EXHAUSTED'
                : lang === 'vi'
                ? '⚡ THỂ LỰC'
                : '⚡ STAMINA'}
            </span>
            <span className="font-mono text-stone-200">
              {Math.round(stamina)}/{Math.round(maxStamina)}
              {dashIframeActive ? ' 🛡️' : ''}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-stone-800 overflow-hidden border border-stone-700/80">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${staminaPct}%`,
                background: staminaExhausted
                  ? 'linear-gradient(90deg, #dc2626, #f87171)'
                  : 'linear-gradient(90deg, #f59e0b, #fde047)',
              }}
            />
          </div>
        </div>

        {/* Action Row: Emote Wheel & Character Switcher (touch target >= 44px on mobile/tablet) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-keybind="EMOTE"
            onClick={() => setEmoteWheelOpen(!emoteWheelOpen)}
            className="touch-target-44 lg:min-h-[36px] px-2.5 py-1 rounded-lg fantasy-btn-ghost text-amber-200 text-xs font-bold shadow-lg flex items-center gap-1.5 whitespace-nowrap active:scale-95 transition"
            title={
              lang === 'vi'
                ? `Biểu cảm (Phím ${KEYBINDS.EMOTE.label})`
                : `Emotes (Key ${KEYBINDS.EMOTE.label})`
            }
          >
            <span>👋</span>
            <span>
              {lang === 'vi'
                ? `Biểu cảm [${KEYBINDS.EMOTE.label}]`
                : `Emote [${KEYBINDS.EMOTE.label}]`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setCharModalOpen(true)}
            className="touch-target-44 lg:min-h-[36px] px-2.5 py-1 rounded-lg fantasy-btn-ghost border-emerald-500/50 text-emerald-200 text-xs font-bold shadow-lg flex items-center gap-1.5 whitespace-nowrap active:scale-95 transition"
          >
            <span>🛡️</span>
            <span className="max-w-[110px] truncate">{localizeText(activeCharacter.name, lang)}</span>
          </button>
        </div>

        {/* Equipped Durability Mini-Readout */}
        {(equippedMelee?.maxDurability || equippedBow?.maxDurability) ? (
          <div className="flex items-center gap-2 text-[10px] text-stone-300 font-mono">
            {equippedMelee?.maxDurability ? (
              <span>
                ⚔️ {equippedMelee.currentDurability ?? equippedMelee.maxDurability}/{equippedMelee.maxDurability}
              </span>
            ) : null}
            {equippedBow?.maxDurability ? (
              <span>
                🏹 {equippedBow.currentDurability ?? equippedBow.maxDurability}/{equippedBow.maxDurability}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Local Active Emote Banner */}
      {activeEmoteMeta && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none px-4 py-1.5 rounded-full bg-amber-500/95 text-stone-950 font-bold text-xs sm:text-sm shadow-2xl animate-bounce">
          {activeEmoteMeta.icon} {localizeText(activeEmoteMeta.label, lang)}
        </div>
      )}

      {/* Emote Wheel Popover */}
      {emoteWheelOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/35 backdrop-blur-[2px] pointer-events-auto">
          <div className="w-[300px] sm:w-[340px] rounded-2xl fantasy-modal p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-amber-200 text-sm">
                {lang === 'vi' ? 'Vòng Biểu Cảm (Co-op)' : 'Emote Wheel (Co-op)'}
              </h3>
              <button
                type="button"
                onClick={() => setEmoteWheelOpen(false)}
                className="w-8 h-8 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {EMOTE_CATALOG.map((em) => (
                <button
                  key={em.key}
                  type="button"
                  onClick={() => triggerEmote(em.key)}
                  className="min-h-[64px] rounded-xl bg-stone-900/90 hover:bg-amber-500/20 border border-amber-500/35 hover:border-amber-400 flex flex-col items-center justify-center gap-1 active:scale-95 transition"
                >
                  <span className="text-xl">{em.icon}</span>
                  <span className="text-[11px] font-semibold text-amber-100">
                    {localizeText(em.label, lang)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Character Selection Modal */}
      {charModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 pointer-events-auto">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-[#16100b] border-2 border-amber-500/70 p-4 sm:p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-display font-extrabold text-amber-200 text-base sm:text-lg">
                  {lang === 'vi' ? 'Chọn Nhân Vật' : 'Select Character'}
                </h2>
                <p className="text-xs text-stone-400">
                  {lang === 'vi'
                    ? 'Áp dụng chỉ số gốc, skin mặc định, số ô túi đồ và quy tắc thể lực.'
                    : 'Applies base stats, default skin, inventory slots, and stamina animation rules.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCharModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {characters.map((ch) => {
                const isSelected = ch.id === selectedCharacterId;
                return (
                  <div
                    key={ch.id}
                    className={`rounded-xl border-2 p-3 flex flex-col justify-between gap-2 transition ${
                      isSelected
                        ? 'bg-amber-950/35 border-amber-400 shadow-lg'
                        : 'bg-stone-900/80 border-stone-700/80 hover:border-amber-500/50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-amber-200 text-sm">
                          {localizeText(ch.name, lang)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-emerald-300">
                          {ch.baseStats.baseInventorySlots} {lang === 'vi' ? 'ô túi' : 'slots'}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-100/80 mt-1">
                        {localizeText(ch.info, lang) || localizeText(ch.description, lang)}
                      </p>
                      <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] font-mono text-stone-300">
                        <span>HP: {ch.baseStats.maxHp}</span>
                        <span>ATK: {ch.baseStats.baseAtk}</span>
                        <span>DEF: {ch.baseStats.baseDef}</span>
                        <span>SPD: {ch.baseStats.moveSpeed}</span>
                        <span>STM: {ch.baseStats.maxStamina}</span>
                        <span>iFrame: {ch.baseStats.dashIframeMs}ms</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        selectCharacter(ch.id);
                        setCharModalOpen(false);
                      }}
                      className={`min-h-[40px] w-full rounded-lg font-display font-bold text-xs transition ${
                        isSelected
                          ? 'bg-emerald-600/80 text-white'
                          : 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                      }`}
                    >
                      {isSelected
                        ? lang === 'vi'
                          ? '✓ Đang sử dụng'
                          : '✓ Active'
                        : lang === 'vi'
                        ? 'Chọn nhân vật'
                        : 'Select Character'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Phase 6: NPC Dialogue, Store Barter, Blacksmith Repair & Dynamic Events HUD/Modals */}
      <NpcStoreEventModals />

      {/* Phase 3 Toast Banner */}
      {toast && (
        <div
          className={`fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold shadow-2xl backdrop-blur-md pointer-events-none ${
            toast.tone === 'error'
              ? 'bg-red-950/95 border-red-400 text-red-100'
              : toast.tone === 'warn'
              ? 'bg-amber-950/95 border-amber-400 text-amber-100'
              : toast.tone === 'success'
              ? 'bg-emerald-950/95 border-emerald-400 text-emerald-100'
              : 'bg-stone-950/95 border-stone-500 text-stone-100'
          }`}
        >
          {toast.text}
        </div>
      )}
    </>
  );
}
