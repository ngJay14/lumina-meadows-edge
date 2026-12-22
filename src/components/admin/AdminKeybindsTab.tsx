import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Keyboard,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  buildDefaultKeybindsConfig,
  findKeybindConflicts,
  formatKeyCodeLabel,
  KEYBIND_ACTION_META,
  KEYBIND_CATEGORIES,
  KEYBIND_CATEGORY_META,
  type KeybindActionId,
  type KeybindsConfig,
} from '../../../shared/keybindsConfig.mjs';

interface AdminKeybindsTabProps {
  keybinds: KeybindsConfig;
  saving: boolean;
  onChange: (next: KeybindsConfig) => void;
  onSave: (next: KeybindsConfig) => Promise<void>;
}

const DISALLOWED_CAPTURE_CODES = new Set(['Escape', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']);

export function AdminKeybindsTab({
  keybinds,
  saving,
  onChange,
  onSave,
}: AdminKeybindsTabProps) {
  const [capturing, setCapturing] = useState<{
    actionId: KeybindActionId;
    slot: 'primary' | 'secondary';
  } | null>(null);
  const [activeCategory, setActiveCategory] = useState<'ALL' | (typeof KEYBIND_CATEGORIES)[number]>('ALL');

  const conflicts = useMemo(() => findKeybindConflicts(keybinds), [keybinds]);
  const conflictCount = Object.keys(conflicts).length;

  useEffect(() => {
    if (!capturing) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturing(null);
        return;
      }
      if (DISALLOWED_CAPTURE_CODES.has(e.code)) return;

      const { actionId, slot } = capturing;
      const cur = keybinds[actionId];
      const nextSlot =
        slot === 'primary'
          ? {
              primary: e.code,
              secondary: cur.secondary === e.code ? '' : cur.secondary,
            }
          : {
              primary: cur.primary,
              secondary: e.code === cur.primary ? '' : e.code,
            };

      onChange({
        ...keybinds,
        [actionId]: nextSlot,
      });
      setCapturing(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturing, keybinds, onChange]);

  const handleResetOne = (actionId: KeybindActionId) => {
    const meta = KEYBIND_ACTION_META.find((m) => m.id === actionId);
    if (!meta) return;
    onChange({
      ...keybinds,
      [actionId]: { primary: meta.defaultPrimary, secondary: meta.defaultSecondary },
    });
  };

  const handleClearSecondary = (actionId: KeybindActionId) => {
    onChange({
      ...keybinds,
      [actionId]: { ...keybinds[actionId], secondary: '' },
    });
  };

  const handleResetAll = () => {
    setCapturing(null);
    onChange(buildDefaultKeybindsConfig());
  };

  const handleSwapConflict = (code: string, actions: KeybindActionId[]) => {
    if (actions.length < 2) return;
    const [, b] = actions;
    const metaB = KEYBIND_ACTION_META.find((m) => m.id === b);
    const next = { ...keybinds };
    const slotB = { ...next[b] };
    if (slotB.primary === code) {
      slotB.primary = metaB && metaB.defaultPrimary !== code ? metaB.defaultPrimary : slotB.secondary || metaB?.defaultPrimary || 'KeyK';
    }
    if (slotB.secondary === code) {
      slotB.secondary = '';
    }
    next[b] = slotB;
    onChange(next);
  };

  const categoriesToShow =
    activeCategory === 'ALL' ? KEYBIND_CATEGORIES : KEYBIND_CATEGORIES.filter((c) => c === activeCategory);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="p-3.5 rounded-2xl bg-[#16100c] border border-[#7c5a3a]/75 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-center">
            <Keyboard className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-amber-100">
              Gán Phím Điều Khiển Động (In-Game Keybinds)
            </h2>
            <p className="text-[11px] text-stone-400">
              Bấm vào ô phím bất kỳ rồi nhấn phím mới trên bàn phím để gán. Tự động đồng bộ realtime tới HUD, bảng phím tắt & người chơi.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-bold transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Mặc định toàn bộ
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSave(keybinds)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 hover:brightness-110 border border-amber-300/70 text-amber-50 text-xs font-extrabold shadow transition disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu & Áp Dụng Ngay'}
          </button>
        </div>
      </div>

      {/* Conflict Banner */}
      {conflictCount > 0 && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/70 text-rose-100 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-extrabold text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            Phát hiện {conflictCount} phím đang bị gán trùng cho nhiều hành động:
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(conflicts).map(([code, actions]) => (
              <div
                key={code}
                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-stone-950/80 border border-rose-400/50 text-[11px]"
              >
                <kbd className="px-1.5 py-0.5 rounded bg-rose-600/30 border border-rose-400 text-rose-100 font-mono font-bold">
                  {formatKeyCodeLabel(code)}
                </kbd>
                <span className="text-stone-300">
                  {actions
                    .map((id) => KEYBIND_ACTION_META.find((m) => m.id === id)?.label.vi ?? id)
                    .join(' ↔ ')}
                </span>
                <button
                  type="button"
                  onClick={() => handleSwapConflict(code, actions)}
                  title="Đặt lại hành động bị trùng thứ hai về mặc định"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 text-[10px] font-bold"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  Gỡ trùng
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveCategory('ALL')}
          className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
            activeCategory === 'ALL'
              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
              : 'bg-stone-900/80 border-stone-700 text-stone-300 hover:text-amber-200'
          }`}
        >
          Tất cả ({KEYBIND_ACTION_META.length})
        </button>
        {KEYBIND_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
              activeCategory === cat
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-stone-900/80 border-stone-700 text-stone-300 hover:text-amber-200'
            }`}
          >
            {KEYBIND_CATEGORY_META[cat].vi}
          </button>
        ))}
      </div>

      {/* Keybind Groups */}
      <div className="space-y-4">
        {categoriesToShow.map((cat) => {
          const items = KEYBIND_ACTION_META.filter((m) => m.category === cat);
          return (
            <div
              key={cat}
              className="rounded-2xl bg-[#16100c] border border-[#7c5a3a]/65 overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-stone-950/75 border-b border-stone-800/90 flex items-center justify-between">
                <span className="font-display font-bold text-xs uppercase tracking-wider text-amber-300">
                  {KEYBIND_CATEGORY_META[cat].vi} • {KEYBIND_CATEGORY_META[cat].en}
                </span>
                <span className="text-[10px] text-stone-400">
                  Nhấn Esc để hủy khi đang chờ phím
                </span>
              </div>
              <div className="divide-y divide-stone-800/70">
                {items.map((meta) => {
                  const binding = keybinds[meta.id] ?? {
                    primary: meta.defaultPrimary,
                    secondary: meta.defaultSecondary,
                  };
                  const isCapPrimary = capturing?.actionId === meta.id && capturing.slot === 'primary';
                  const isCapSecondary = capturing?.actionId === meta.id && capturing.slot === 'secondary';
                  const primaryConflict = Boolean(binding.primary && conflicts[binding.primary]);
                  const secondaryConflict = Boolean(binding.secondary && conflicts[binding.secondary]);
                  const isModified =
                    binding.primary !== meta.defaultPrimary || binding.secondary !== meta.defaultSecondary;

                  return (
                    <div
                      key={meta.id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-stone-900/35 transition"
                    >
                      <div className="min-w-[200px] flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-amber-100">{meta.label.vi}</span>
                          <span className="text-[10px] text-stone-500">({meta.label.en})</span>
                          {isModified && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-bold text-amber-300">
                              Đã đổi
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-stone-400 mt-0.5">{meta.desc.vi}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {/* Primary Key Slot */}
                        <div className="flex flex-col items-start gap-0.5">
                          <span className="text-[9px] uppercase tracking-wider text-stone-500 font-semibold">
                            Phím chính
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCapturing(isCapPrimary ? null : { actionId: meta.id, slot: 'primary' })
                            }
                            className={`min-w-[92px] px-3 py-1.5 rounded-lg font-mono text-xs font-extrabold border transition ${
                              isCapPrimary
                                ? 'bg-amber-500/25 border-amber-300 text-amber-100 animate-pulse ring-2 ring-amber-400/60'
                                : primaryConflict
                                  ? 'bg-rose-950/80 border-rose-400 text-rose-200'
                                  : 'bg-stone-950 border-stone-700 hover:border-amber-400 text-amber-200'
                            }`}
                          >
                            {isCapPrimary ? 'Bấm phím...' : formatKeyCodeLabel(binding.primary)}
                          </button>
                        </div>

                        {/* Secondary Key Slot */}
                        <div className="flex flex-col items-start gap-0.5">
                          <span className="text-[9px] uppercase tracking-wider text-stone-500 font-semibold">
                            Phím phụ
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setCapturing(isCapSecondary ? null : { actionId: meta.id, slot: 'secondary' })
                              }
                              className={`min-w-[82px] px-2.5 py-1.5 rounded-lg font-mono text-xs font-bold border transition ${
                                isCapSecondary
                                  ? 'bg-sky-500/25 border-sky-300 text-sky-100 animate-pulse ring-2 ring-sky-400/60'
                                  : secondaryConflict
                                    ? 'bg-rose-950/80 border-rose-400 text-rose-200'
                                    : binding.secondary
                                      ? 'bg-stone-950 border-stone-700 hover:border-sky-400 text-sky-200'
                                      : 'bg-stone-950/50 border-dashed border-stone-700 hover:border-stone-500 text-stone-500'
                              }`}
                            >
                              {isCapSecondary
                                ? 'Bấm phím...'
                                : binding.secondary
                                  ? formatKeyCodeLabel(binding.secondary)
                                  : '+ Gán'}
                            </button>
                            {binding.secondary && (
                              <button
                                type="button"
                                onClick={() => handleClearSecondary(meta.id)}
                                title="Xóa phím phụ"
                                className="p-1.5 rounded-lg bg-stone-900 hover:bg-rose-950/80 border border-stone-700 hover:border-rose-500/60 text-stone-400 hover:text-rose-200 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Reset single */}
                        <button
                          type="button"
                          disabled={!isModified}
                          onClick={() => handleResetOne(meta.id)}
                          title="Khôi phục mặc định cho hành động này"
                          className="mt-3.5 p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-30 border border-stone-700 text-stone-300 transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
