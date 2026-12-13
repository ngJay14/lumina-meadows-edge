import { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { ASSET_FIELD_HELP } from '../../../shared/mapAssetTypes.mjs';
import { CREATURE_FIELD_HELP } from '../../../shared/creatureAssetTypes.mjs';
import { SKILL_FIELD_HELP } from '../../../shared/bossSkillTypes.mjs';
import { ADMIN_FIELD_HELP } from './adminFieldHelp';

interface FieldHelpLabelProps {
  label: string;
  helpKey: string;
  showInlineHint?: boolean;
  className?: string;
}

/**
 * Reusable Admin Field Label with interactive (?) popover explaining:
 * 1) Cách sử dụng (Usage)
 * 2) Chi tiết logic xử lý trong game (Runtime Logic)
 * 3) Ví dụ cụ thể (Examples)
 */
export function FieldHelpLabel({
  label,
  helpKey,
  showInlineHint = false,
  className = '',
}: FieldHelpLabelProps) {
  const [open, setOpen] = useState(false);
  const entry =
    ASSET_FIELD_HELP[helpKey] ??
    CREATURE_FIELD_HELP[helpKey] ??
    SKILL_FIELD_HELP[helpKey] ??
    ADMIN_FIELD_HELP[helpKey];

  return (
    <div className={`space-y-0.5 ${className}`}>
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold text-stone-200">{label}</span>
        {entry && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOpen((v) => !v);
            }}
            title="Xem hướng dẫn sử dụng & logic xử lý"
            className={`inline-flex items-center justify-center rounded-full p-0.5 transition ${
              open
                ? 'bg-amber-400/25 text-amber-300 ring-1 ring-amber-400/60'
                : 'text-stone-400 hover:bg-stone-800 hover:text-amber-300'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {showInlineHint && entry && (
        <p className="text-[10px] leading-snug text-stone-400">{entry.shortHint}</p>
      )}

      {open && entry && (
        <div className="rounded-xl border border-amber-500/40 bg-stone-950/95 p-2.5 text-[11px] leading-relaxed text-stone-200 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-1">
            <span className="font-bold text-amber-300">{label}</span>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              }}
              className="rounded p-0.5 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div>
            <span className="font-semibold text-emerald-300">Cách dùng: </span>
            <span className="text-stone-300">{entry.usage}</span>
          </div>
          <div>
            <span className="font-semibold text-cyan-300">Logic trong game: </span>
            <span className="text-stone-300">{entry.logicDetail}</span>
          </div>
          <div>
            <span className="font-semibold text-amber-300">Ví dụ: </span>
            <span className="font-mono text-[10px] text-amber-100/90">{entry.example}</span>
          </div>
        </div>
      )}
    </div>
  );
}
