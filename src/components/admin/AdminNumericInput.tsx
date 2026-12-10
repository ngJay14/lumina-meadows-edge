import { KeyboardEvent, useEffect, useState } from 'react';

interface AdminNumericInputProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  allowDecimal?: boolean;
  className?: string;
  title?: string;
  placeholder?: string;
  disabled?: boolean;
}

const DEFAULT_NUMERIC_INPUT_CLASS =
  'w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-1.5 text-xs font-mono text-stone-100 placeholder-stone-500 focus:border-amber-400 focus:outline-none select-text';

/**
 * Ergonomic numeric input for Admin forms:
 * - Allows clearing the field completely with Backspace/Delete without snapping to fallback mid-edit.
 * - Allows typing multi-digit numbers (e.g. typing "2" on the way to "250" even when min=30).
 * - Updates live preview whenever the typed number is already in [min, max], and clamps cleanly on Blur / Enter.
 * - Automatically infers decimal input when `step` is fractional (0 < step < 1) unless overridden.
 */
export function AdminNumericInput({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  allowDecimal,
  className = '',
  title,
  placeholder,
  disabled = false,
}: AdminNumericInputProps) {
  const isDecimal = allowDecimal ?? (step > 0 && step < 1);
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(() => String(value));

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      setText(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    let clamped = Math.max(min, Math.min(max, parsed));
    if (!isDecimal) {
      clamped = Math.round(clamped);
    } else {
      clamped = Math.round(clamped * 1000) / 1000;
    }
    onChange(clamped);
    setText(String(clamped));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      commit(text);
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setText(String(value));
      e.currentTarget.blur();
    }
  };

  return (
    <input
      type="text"
      inputMode={isDecimal ? 'decimal' : 'numeric'}
      value={text}
      title={title}
      placeholder={placeholder}
      disabled={disabled}
      step={step}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const nextRaw = e.target.value;
        // Allow empty string, optional leading minus, digits, and optional decimal dot
        const pattern = isDecimal ? /^-?\d*\.?\d*$/ : /^-?\d*$/;
        if (!pattern.test(nextRaw)) return;
        setText(nextRaw);

        if (nextRaw !== '' && nextRaw !== '-' && nextRaw !== '.' && nextRaw !== '-.') {
          const parsed = Number(nextRaw);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            const normalized = isDecimal
              ? Math.round(parsed * 1000) / 1000
              : Math.round(parsed);
            onChange(normalized);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(text);
      }}
      onKeyDown={handleKeyDown}
      className={className || DEFAULT_NUMERIC_INPUT_CLASS}
    />
  );
}
