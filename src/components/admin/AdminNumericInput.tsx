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
}

/**
 * Ergonomic numeric input for Admin forms:
 * - Allows clearing the field completely with Backspace/Delete without snapping to fallback mid-edit.
 * - Allows typing multi-digit numbers (e.g. typing "2" on the way to "250" even when min=30).
 * - Updates live preview whenever the typed number is already in [min, max], and clamps cleanly on Blur / Enter.
 */
export function AdminNumericInput({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  allowDecimal = false,
  className = '',
  title,
  placeholder,
}: AdminNumericInputProps) {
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
    if (!allowDecimal) {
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
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={text}
      title={title}
      placeholder={placeholder}
      step={step}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const nextRaw = e.target.value;
        // Allow empty string, optional leading minus, digits, and optional decimal dot
        const pattern = allowDecimal ? /^-?\d*\.?\d*$/ : /^-?\d*$/;
        if (!pattern.test(nextRaw)) return;
        setText(nextRaw);

        if (nextRaw !== '' && nextRaw !== '-' && nextRaw !== '.' && nextRaw !== '-.') {
          const parsed = Number(nextRaw);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            const normalized = allowDecimal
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
      className={className}
    />
  );
}
