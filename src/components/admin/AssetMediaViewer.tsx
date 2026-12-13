import { ReactNode, useEffect, useState } from 'react';
import {
  Box,
  Columns2,
  Grid2x2,
  Image as ImageIcon,
  Maximize2,
  Moon,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AssetAmbientVfxConfig } from '../../../shared/mapAssetTypes.mjs';
import { GlbPreview3D } from './GlbPreview3D';

export type MediaViewerMode = '3D' | '2D' | 'SPLIT';
type IconBgStyle = 'DARK' | 'CHECKER' | 'SLOT';
type IconZoom = 'FIT' | '1X' | '2X';

interface AssetMediaViewerProps {
  modelUrl?: string | null;
  iconUrl?: string | null;
  scale?: number;
  offsetY?: number;
  rotationYDeg?: number;
  assetVfx?: Partial<AssetAmbientVfxConfig> | null;
  accentColor?: string;
  title?: string;
  symbol?: string;
  empty3DContent?: ReactNode;
  empty2DIcon?: ReactNode;
  heightClass?: string;
  onClearIcon?: () => void;
}

const CHECKER_STYLE: React.CSSProperties = {
  backgroundColor: '#1c1917',
  backgroundImage:
    'linear-gradient(45deg, #292524 25%, transparent 25%), linear-gradient(-45deg, #292524 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #292524 75%), linear-gradient(-45deg, transparent 75%, #292524 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

export function AssetMediaViewer({
  modelUrl,
  iconUrl,
  scale = 1,
  offsetY = 0,
  rotationYDeg = 0,
  assetVfx,
  accentColor = '#f59e0b',
  title = 'Asset',
  symbol,
  empty3DContent,
  empty2DIcon,
  heightClass = 'h-60',
  onClearIcon,
}: AssetMediaViewerProps) {
  const [mode, setMode] = useState<MediaViewerMode>('3D');
  const [bgStyle, setBgStyle] = useState<IconBgStyle>('CHECKER');
  const [zoom, setZoom] = useState<IconZoom>('FIT');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setNaturalSize(null);
  }, [iconUrl]);

  const render3DPane = () =>
    modelUrl ? (
      <GlbPreview3D
        url={modelUrl}
        scale={scale}
        offsetY={offsetY}
        rotationYDeg={rotationYDeg}
        assetVfx={assetVfx}
        className="w-full h-full"
      />
    ) : (
      empty3DContent ?? (
        <div className="w-full h-full flex flex-col items-center justify-center text-stone-500 text-xs gap-1.5 px-3 text-center">
          <Box className="w-8 h-8 opacity-40" />
          <span>Chưa có model 3D (.glb)</span>
        </div>
      )
    );

  const render2DPane = (compact = false) => {
    const imgSizeClass =
      zoom === '1X'
        ? 'w-16 h-16'
        : zoom === '2X'
          ? 'w-28 h-28'
          : compact
            ? 'max-w-[78%] max-h-[78%]'
            : 'max-w-[72%] max-h-[72%]';

    return (
      <div className="w-full h-full flex flex-col bg-stone-950">
        {/* Main 2D Canvas */}
        <div
          className="flex-1 min-h-0 relative flex items-center justify-center overflow-hidden p-2"
          style={bgStyle === 'CHECKER' ? CHECKER_STYLE : undefined}
        >
          {iconUrl ? (
            bgStyle === 'SLOT' ? (
              <div
                className="p-2.5 rounded-2xl bg-gradient-to-b from-stone-900/95 to-stone-950/95 border-2 flex items-center justify-center shadow-xl"
                style={{
                  borderColor: accentColor,
                  boxShadow: `0 0 22px ${accentColor}35`,
                }}
              >
                <img
                  src={iconUrl}
                  alt={title}
                  onLoad={(e) =>
                    setNaturalSize({
                      w: e.currentTarget.naturalWidth,
                      h: e.currentTarget.naturalHeight,
                    })
                  }
                  className={`${imgSizeClass} object-contain select-none`}
                />
              </div>
            ) : (
              <img
                src={iconUrl}
                alt={title}
                onLoad={(e) =>
                  setNaturalSize({
                    w: e.currentTarget.naturalWidth,
                    h: e.currentTarget.naturalHeight,
                  })
                }
                className={`${imgSizeClass} object-contain select-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]`}
              />
            )
          ) : (
            <div className="flex flex-col items-center justify-center text-center gap-1.5 px-2">
              <div
                className="w-14 h-14 rounded-xl bg-stone-900/90 border-2 flex items-center justify-center shadow-lg"
                style={{
                  borderColor: accentColor,
                  boxShadow: `0 0 16px ${accentColor}28`,
                }}
              >
                {empty2DIcon ??
                  (symbol ? (
                    <span className="text-2xl font-black" style={{ color: accentColor }}>
                      {symbol}
                    </span>
                  ) : (
                    <ImageIcon className="w-6 h-6 opacity-70" style={{ color: accentColor }} />
                  ))}
              </div>
              <span className="text-[11px] font-semibold text-stone-400">Chưa có ảnh Icon 2D</span>
              {!compact && (
                <span className="text-[10px] text-stone-500">
                  Bấm &ldquo;Tải Ảnh Icon 2D&rdquo; (PNG / WebP / SVG)
                </span>
              )}
            </div>
          )}

          {/* Top-right quick controls */}
          {iconUrl && (
            <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
              {naturalSize && !compact && (
                <span className="px-1.5 py-0.5 rounded bg-stone-950/85 border border-stone-700/80 text-[9px] font-mono text-stone-300">
                  {naturalSize.w}×{naturalSize.h}
                </span>
              )}
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="p-1 rounded bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-stone-200"
                title="Phóng to Icon 2D"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              {onClearIcon && (
                <button
                  type="button"
                  onClick={onClearIcon}
                  className="p-1 rounded bg-rose-950/90 hover:bg-rose-900 border border-rose-500/60 text-rose-200"
                  title="Gỡ ảnh Icon 2D"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Bottom 2D Toolbar + In-game Slot Scale Preview */}
        <div className="px-2 py-1 border-t border-stone-800 bg-stone-900/95 flex items-center justify-between gap-1.5 text-[10px]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setBgStyle('CHECKER')}
              className={`p-1 rounded border ${
                bgStyle === 'CHECKER'
                  ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                  : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
              }`}
              title="Nền ô cờ (kiểm tra trong suốt)"
            >
              <Grid2x2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setBgStyle('DARK')}
              className={`p-1 rounded border ${
                bgStyle === 'DARK'
                  ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                  : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
              }`}
              title="Nền tối"
            >
              <Moon className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setBgStyle('SLOT')}
              className={`p-1 rounded border ${
                bgStyle === 'SLOT'
                  ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                  : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
              }`}
              title="Khung ô Túi Đồ"
            >
              <Sparkles className="w-3 h-3" />
            </button>
          </div>

          {!compact && (
            <div className="flex items-center gap-1">
              {(['FIT', '1X', '2X'] as IconZoom[]).map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={`px-1.5 py-0.5 rounded font-bold border ${
                    zoom === z
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {z === 'FIT' ? 'Vừa' : z.toLowerCase()}
                </button>
              ))}
            </div>
          )}

          {/* Mini in-game slot size preview */}
          {!compact && iconUrl && (
            <div className="hidden sm:flex items-center gap-1 pl-1 border-l border-stone-700/80" title="Xem kích thước thực trên HUD / Túi đồ">
              <div
                className="w-6 h-6 rounded bg-stone-950 border flex items-center justify-center overflow-hidden"
                style={{ borderColor: accentColor }}
              >
                <img src={iconUrl} alt="" className="w-5 h-5 object-contain" />
              </div>
              <div
                className="w-4 h-4 rounded bg-stone-950 border flex items-center justify-center overflow-hidden"
                style={{ borderColor: accentColor }}
              >
                <img src={iconUrl} alt="" className="w-3.5 h-3.5 object-contain" />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className={`rounded-xl bg-stone-950 border border-stone-700 overflow-hidden flex flex-col ${heightClass}`}>
        {/* Top Viewer Mode Switcher */}
        <div className="px-2 py-1 bg-stone-900/95 border-b border-stone-800 flex items-center justify-between gap-1 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMode('3D')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                mode === '3D'
                  ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                  : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
              }`}
            >
              <Box className="w-3 h-3" /> 3D
            </button>
            <button
              type="button"
              onClick={() => setMode('2D')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                mode === '2D'
                  ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                  : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
              }`}
            >
              <ImageIcon className="w-3 h-3" /> Icon 2D
              {iconUrl && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
            </button>
            <button
              type="button"
              onClick={() => setMode('SPLIT')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                mode === 'SPLIT'
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
              }`}
              title="Xem đồng thời Model 3D và Icon 2D"
            >
              <Columns2 className="w-3 h-3" /> 3D + 2D
            </button>
          </div>
          <span className="text-[9px] text-stone-500 font-mono truncate max-w-[110px]">
            {mode === '2D'
              ? iconUrl
                ? 'Icon 2D'
                : 'Mặc định'
              : modelUrl
                ? modelUrl.split('/').pop()
                : 'No GLB'}
          </span>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 min-h-0 relative">
          {mode === '3D' && render3DPane()}
          {mode === '2D' && render2DPane(false)}
          {mode === 'SPLIT' && (
            <div className="w-full h-full grid grid-cols-2 divide-x divide-stone-800">
              <div className="min-w-0 min-h-0 relative">{render3DPane()}</div>
              <div className="min-w-0 min-h-0 relative">{render2DPane(true)}</div>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Lightbox for 2D Icon Inspection */}
      {lightboxOpen && iconUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-stone-900 border border-stone-700 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2.5 border-b border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-purple-400 shrink-0" />
                <span className="text-xs font-extrabold text-stone-100 truncate">{title} — Icon 2D</span>
                {naturalSize && (
                  <span className="text-[10px] font-mono text-stone-400">
                    ({naturalSize.w}×{naturalSize.h}px)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="h-72 flex items-center justify-center p-6" style={CHECKER_STYLE}>
              <img
                src={iconUrl}
                alt={title}
                className="max-w-full max-h-full object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.75)]"
              />
            </div>
            <div className="px-3.5 py-2.5 bg-stone-950 border-t border-stone-800 flex items-center justify-between text-[11px] text-stone-400">
              <span>Xem trước kích thước Túi đồ &amp; Hotbar:</span>
              <div className="flex items-center gap-2">
                {[48, 36, 24].map((px) => (
                  <div
                    key={px}
                    className="rounded-lg bg-stone-900 border flex items-center justify-center overflow-hidden"
                    style={{ width: px, height: px, borderColor: accentColor }}
                    title={`${px}×${px}px`}
                  >
                    <img src={iconUrl} alt="" className="w-[82%] h-[82%] object-contain" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
