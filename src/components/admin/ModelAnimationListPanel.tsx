import { Film, Pause, Play, Sparkles, Square } from 'lucide-react';
import type { GlbInspectAnimation } from './GlbPreview3D';
import type { ProceduralPreviewAnimDef } from './skinPreviewAnimations';

export interface SelectedModelAnimation {
  source: 'NONE' | 'GLB' | 'PROCEDURAL';
  id: string;
}

interface ModelAnimationListPanelProps {
  glbClips: GlbInspectAnimation[];
  proceduralAnims: ProceduralPreviewAnimDef[];
  selected: SelectedModelAnimation;
  onSelect: (next: SelectedModelAnimation) => void;
  isPlaying: boolean;
  onTogglePlaying: () => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  /** Compact chip-strip mode for pinned 3-pane studio viewport */
  compact?: boolean;
}

export function ModelAnimationListPanel({
  glbClips,
  proceduralAnims,
  selected,
  onSelect,
  isPlaying,
  onTogglePlaying,
  speed,
  onSpeedChange,
  compact = false,
}: ModelAnimationListPanelProps) {
  const totalCount = glbClips.length + proceduralAnims.length;

  return (
    <div className={`rounded-xl border border-stone-800 bg-stone-950/75 ${compact ? 'p-2 space-y-1.5' : 'p-3 space-y-2.5'}`}>
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
            <Film className="w-3.5 h-3.5 text-cyan-300" />
            Danh sách Animation ({totalCount})
          </span>
          {glbClips.length > 0 && (
            <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
              {glbClips.length} GLB Clip
            </span>
          )}
          {proceduralAnims.length > 0 && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
              {proceduralAnims.length} Engine
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={selected.source === 'NONE'}
            onClick={onTogglePlaying}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-2 py-1 text-[10px] font-bold text-cyan-200 transition disabled:opacity-40"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {isPlaying ? 'Tạm dừng' : 'Phát'}
          </button>

          <select
            value={speed}
            onChange={(e) => onSpeedChange(Number(e.target.value))}
            title="Tốc độ phát animation"
            className="rounded-lg border border-stone-700 bg-stone-900 px-1.5 py-1 text-[10px] font-mono text-stone-200 outline-none"
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1.0×</option>
            <option value={1.5}>1.5×</option>
            <option value={2}>2.0×</option>
          </select>

          <button
            type="button"
            onClick={() => onSelect({ source: 'NONE', id: '' })}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
              selected.source === 'NONE'
                ? 'border-stone-500 bg-stone-800 text-stone-100'
                : 'border-stone-700 bg-stone-900/70 text-stone-400 hover:text-stone-200'
            }`}
            title="Đưa model về tư thế tĩnh gốc"
          >
            <Square className="w-2.5 h-2.5" />
            Tĩnh
          </button>
        </div>
      </div>

      {/* Selectable Animation Grid / Compact Strip */}
      {totalCount === 0 ? (
        <p className="text-[11px] text-stone-500">
          Model này chưa có clip nhúng hay hiệu ứng procedural nào.
        </p>
      ) : compact ? (
        <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto pr-0.5">
          {glbClips.map((clip, idx) => {
            const active = selected.source === 'GLB' && selected.id === clip.name;
            return (
              <button
                key={`glb-${clip.name}-${idx}`}
                type="button"
                onClick={() => onSelect({ source: 'GLB', id: clip.name })}
                title={`GLB AnimationClip: ${clip.name} (${clip.durationSec}s)`}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                    : 'border-stone-800 bg-stone-900/80 text-stone-300 hover:border-stone-600'
                }`}
              >
                <span className="truncate max-w-[120px]">{clip.name}</span>
                <span className="rounded bg-cyan-500/25 px-1 text-[9px] font-mono text-cyan-200">
                  {clip.durationSec.toFixed(1)}s
                </span>
              </button>
            );
          })}

          {proceduralAnims.map((anim) => {
            const active = selected.source === 'PROCEDURAL' && selected.id === anim.id;
            return (
              <button
                key={`proc-${anim.id}`}
                type="button"
                onClick={() => onSelect({ source: 'PROCEDURAL', id: anim.id })}
                title={anim.desc}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-stone-800 bg-stone-900/80 text-stone-300 hover:border-stone-600'
                }`}
              >
                <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                <span className="truncate max-w-[140px]">{anim.label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
          {glbClips.map((clip, idx) => {
            const active = selected.source === 'GLB' && selected.id === clip.name;
            return (
              <button
                key={`glb-${clip.name}-${idx}`}
                type="button"
                onClick={() => onSelect({ source: 'GLB', id: clip.name })}
                title={`GLB AnimationClip: ${clip.name} (${clip.durationSec}s)`}
                className={`text-left rounded-lg border px-2.5 py-1.5 transition ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 shadow-sm shadow-cyan-500/20'
                    : 'border-stone-800 bg-stone-900/80 text-stone-300 hover:border-stone-600 hover:bg-stone-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold truncate">{clip.name}</span>
                  <span className="shrink-0 rounded bg-cyan-500/25 px-1 py-0.5 text-[9px] font-mono font-bold text-cyan-200">
                    GLB
                  </span>
                </div>
                <div className="text-[10px] font-mono text-stone-400 mt-0.5">
                  {clip.durationSec.toFixed(2)}s
                </div>
              </button>
            );
          })}

          {proceduralAnims.map((anim) => {
            const active = selected.source === 'PROCEDURAL' && selected.id === anim.id;
            return (
              <button
                key={`proc-${anim.id}`}
                type="button"
                onClick={() => onSelect({ source: 'PROCEDURAL', id: anim.id })}
                title={anim.desc}
                className={`text-left rounded-lg border px-2.5 py-1.5 transition ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100 shadow-sm shadow-amber-500/20'
                    : 'border-stone-800 bg-stone-900/80 text-stone-300 hover:border-stone-600 hover:bg-stone-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold truncate">{anim.label}</span>
                  <span className="shrink-0 inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300">
                    <Sparkles className="w-2.5 h-2.5" />
                    Engine
                  </span>
                </div>
                <div className="text-[10px] text-stone-400 truncate mt-0.5">{anim.desc}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
