import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';

export interface ScaleTierEntry {
  label: string;
  scale: number;
  minScale?: number;
  maxScale?: number;
  probability: number;
}

const CANONICAL_TIERS: Array<{ key: string; title: string; defaultMin: number; defaultMax: number; defaultProb: number }> = [
  { key: 'small', title: 'Small (Nhỏ)', defaultMin: 0.7, defaultMax: 0.9, defaultProb: 0.25 },
  { key: 'medium', title: 'Medium (Vừa)', defaultMin: 0.9, defaultMax: 1.15, defaultProb: 0.5 },
  { key: 'large', title: 'Large (Lớn)', defaultMin: 1.15, defaultMax: 1.4, defaultProb: 0.2 },
  { key: 'giant', title: 'Giant (Khổng lồ)', defaultMin: 1.45, defaultMax: 1.8, defaultProb: 0.05 },
];

export function ensureCanonicalScaleTiers(raw?: ScaleTierEntry[] | null): ScaleTierEntry[] {
  const byLabel = new Map<string, ScaleTierEntry>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item.label === 'string') {
        byLabel.set(item.label.toLowerCase(), item);
      }
    }
  }
  return CANONICAL_TIERS.map((tier) => {
    const existing = byLabel.get(tier.key);
    if (existing) {
      const minScale = Number(existing.minScale ?? existing.scale ?? tier.defaultMin);
      const maxScale = Number(existing.maxScale ?? existing.scale ?? tier.defaultMax);
      const safeMin = Number.isFinite(minScale) && minScale > 0 ? minScale : tier.defaultMin;
      const safeMax = Number.isFinite(maxScale) && maxScale >= safeMin ? maxScale : Math.max(safeMin, tier.defaultMax);
      return {
        label: tier.key,
        minScale: Number(safeMin.toFixed(2)),
        maxScale: Number(safeMax.toFixed(2)),
        scale: Number(((safeMin + safeMax) / 2).toFixed(3)),
        probability: Number(Math.max(0, Number(existing.probability ?? 0)).toFixed(4)),
      };
    }
    return {
      label: tier.key,
      minScale: tier.defaultMin,
      maxScale: tier.defaultMax,
      scale: Number(((tier.defaultMin + tier.defaultMax) / 2).toFixed(3)),
      probability: tier.defaultProb,
    };
  });
}

interface ScaleDistributionEditorProps {
  value: ScaleTierEntry[];
  onChange: (next: ScaleTierEntry[]) => void;
}

export function ScaleDistributionEditor({ value, onChange }: ScaleDistributionEditorProps) {
  const tiers = ensureCanonicalScaleTiers(value);
  const sum = tiers.reduce((acc, t) => acc + (Number(t.probability) || 0), 0);
  const isValidSum = Math.abs(sum - 1.0) <= 0.001;

  const updateTier = (idx: number, patch: Partial<ScaleTierEntry>) => {
    const next = tiers.map((t, i) => {
      if (i !== idx) return t;
      const minS = patch.minScale !== undefined ? Math.max(0.1, Math.min(5, patch.minScale)) : (t.minScale ?? t.scale);
      const maxS = patch.maxScale !== undefined ? Math.max(minS, Math.min(6, patch.maxScale)) : Math.max(minS, t.maxScale ?? t.scale);
      const prob = patch.probability !== undefined ? Math.max(0, Math.min(1, patch.probability)) : t.probability;
      return {
        ...t,
        minScale: Number(minS.toFixed(2)),
        maxScale: Number(maxS.toFixed(2)),
        scale: Number(((minS + maxS) / 2).toFixed(3)),
        probability: Number(prob.toFixed(4)),
      };
    });
    onChange(next);
  };

  const handleAutoNormalize = () => {
    const total = tiers.reduce((acc, t) => acc + Math.max(0, Number(t.probability) || 0), 0);
    if (total <= 1e-9) {
      onChange(
        tiers.map((t) => ({
          ...t,
          probability: 0.25,
        }))
      );
      return;
    }
    let running = 0;
    const normalized = tiers.map((t, idx) => {
      if (idx === tiers.length - 1) {
        const rem = Math.max(0, Number((1 - running).toFixed(4)));
        return { ...t, probability: rem };
      }
      const p = Number(((Math.max(0, Number(t.probability) || 0) / total)).toFixed(4));
      running += p;
      return { ...t, probability: p };
    });
    onChange(normalized);
  };

  return (
    <div className="rounded-xl bg-stone-950/80 border border-stone-800 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] font-extrabold text-amber-200 uppercase tracking-wider">
          Phân bổ kích thước (scale_distribution)
        </div>
        <button
          type="button"
          onClick={handleAutoNormalize}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-[10px] font-bold text-amber-200 transition"
        >
          <Sparkles className="w-3 h-3" />
          Tự chuẩn hóa tổng = 1.0
        </button>
      </div>

      {/* Live sum validation banner */}
      <div
        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold flex items-center justify-between ${
          isValidSum
            ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300'
            : 'bg-rose-950/75 border border-rose-500/60 text-rose-200'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {isValidSum ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
          )}
          Tổng xác suất: <strong className="font-mono">{sum.toFixed(4)}</strong>
        </span>
        {!isValidSum && <span className="text-[10px] font-bold">Lệch khỏi 1.0 ± 0.001!</span>}
      </div>

      <div className="space-y-2">
        {tiers.map((tier, idx) => {
          const meta = CANONICAL_TIERS[idx];
          const minVal = tier.minScale ?? tier.scale;
          const maxVal = tier.maxScale ?? tier.scale;
          return (
            <div key={tier.label} className="rounded-lg bg-stone-900/80 border border-stone-800 p-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-stone-200">{meta?.title || tier.label}</span>
                <span className="font-mono text-amber-300 font-bold">
                  {(tier.probability * 100).toFixed(1)}% ({tier.probability.toFixed(3)})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={tier.probability}
                onChange={(e) => updateTier(idx, { probability: Number(e.target.value) })}
                className="w-full accent-amber-400 h-1.5 cursor-pointer"
              />
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <label className="block">
                  <span className="text-stone-400">minScale</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0.1}
                    max={5}
                    value={minVal}
                    onChange={(e) => updateTier(idx, { minScale: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded bg-stone-950 border border-stone-700 px-1.5 py-1 text-stone-100 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-stone-400">maxScale</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0.1}
                    max={6}
                    value={maxVal}
                    onChange={(e) => updateTier(idx, { maxScale: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded bg-stone-950 border border-stone-700 px-1.5 py-1 text-stone-100 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-stone-400">prob</span>
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    max={1}
                    value={tier.probability}
                    onChange={(e) => updateTier(idx, { probability: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded bg-stone-950 border border-stone-700 px-1.5 py-1 text-stone-100 font-mono"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
