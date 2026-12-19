import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, HelpCircle, X } from 'lucide-react';

interface AdminAccordionSectionProps {
  title: string;
  badge?: string;
  subtitle?: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  accent?: 'amber' | 'emerald' | 'rose' | 'sky' | 'purple' | 'stone';
  rightSlot?: ReactNode;
  children: ReactNode;
}

const ACCENT_BORDER: Record<NonNullable<AdminAccordionSectionProps['accent']>, string> = {
  amber: 'border-[#7c5a3a]/70',
  emerald: 'border-emerald-500/40',
  rose: 'border-rose-500/40',
  sky: 'border-sky-500/40',
  purple: 'border-purple-500/40',
  stone: 'border-stone-700/80',
};

export function AdminAccordionSection({
  title,
  badge,
  subtitle,
  icon,
  defaultOpen = false,
  accent = 'amber',
  rightSlot,
  children,
}: AdminAccordionSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={`rounded-2xl bg-[#16100c]/95 border ${ACCENT_BORDER[accent]} shadow-lg overflow-hidden`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-500/5 transition"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open ? (
            <ChevronDown className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          )}
          {icon && <span className="shrink-0">{icon}</span>}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display font-bold text-sm text-amber-100 truncate">{title}</span>
              {badge && (
                <span className="px-2 py-0.5 rounded-full bg-[#261a11] border border-[#6e5034]/70 text-[10px] font-mono text-amber-300">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && !open && (
              <div className="text-[11px] text-stone-400 truncate mt-0.5">{subtitle}</div>
            )}
          </div>
        </div>
        {rightSlot && (
          <div onClick={(e) => e.stopPropagation()} className="shrink-0">
            {rightSlot}
          </div>
        )}
      </button>
      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-[#5b4129]/45 bg-[#110c09]/70">{children}</div>
      )}
    </div>
  );
}

interface AdminInfoToggleProps {
  label?: string;
  children: ReactNode;
}

export function AdminInfoToggle({ label = 'Hướng dẫn nhanh', children }: AdminInfoToggleProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1d140e] hover:bg-[#2a1d14] border border-[#6e5034]/65 text-[11px] font-semibold text-amber-200 transition"
      >
        <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
        <span>{label}</span>
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      </button>
      {open && (
        <div className="p-3 rounded-xl bg-[#16100c] border border-[#6e5034]/60 text-xs text-stone-300 leading-relaxed">
          {children}
        </div>
      )}
    </div>
  );
}

interface AdminDetailDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

export function AdminDetailDrawer({ open, title, subtitle, onClose, children }: AdminDetailDrawerProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] h-full bg-[#140e0a] border-l-2 border-[#7c5a3a]/85 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#5b4129]/70 flex items-center justify-between gap-2 bg-[#1c130d]">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-base text-amber-100 truncate">{title}</h3>
            {subtitle && <p className="text-[11px] text-stone-400 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">{children}</div>
      </div>
    </div>
  );
}
