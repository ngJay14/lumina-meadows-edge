import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadAdminModelFile } from '../../net/adminClient';

interface ModelDownloadButtonsProps {
  modelUrl?: string | null;
  filenameBase?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable Admin toolbar buttons to download back any existing 3D model
 * as either binary `.glb` or lossless self-contained `.gltf` JSON for Blender editing.
 */
export function ModelDownloadButtons({
  modelUrl,
  filenameBase,
  compact = false,
  className = '',
}: ModelDownloadButtonsProps) {
  const [busy, setBusy] = useState<'glb' | 'gltf' | null>(null);
  const cleanUrl = String(modelUrl || '').trim();
  if (!cleanUrl) return null;

  const baseName =
    filenameBase ||
    cleanUrl
      .split('/')
      .pop()
      ?.replace(/\.(glb|gltf)$/i, '') ||
    'model_3d';

  const handleDownload = async (fmt: 'glb' | 'gltf') => {
    if (busy) return;
    setBusy(fmt);
    try {
      await downloadAdminModelFile(cleanUrl, baseName, fmt);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={`inline-flex items-center gap-1 ${className}`}>
      <button
        type="button"
        disabled={busy !== null}
        onClick={(e) => {
          e.stopPropagation();
          void handleDownload('glb');
        }}
        title="Tải ngược file .GLB hiện hữu về máy"
        className={`${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
        } rounded bg-slate-900/90 hover:bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-semibold inline-flex items-center gap-1 disabled:opacity-50 backdrop-blur-sm transition-colors`}
      >
        <Download className="w-3 h-3" />
        {busy === 'glb' ? '...' : '.GLB'}
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={(e) => {
          e.stopPropagation();
          void handleDownload('gltf');
        }}
        title="Tải ngược file .GLTF (JSON tự chứa, mở được trực tiếp trong Blender)"
        className={`${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
        } rounded bg-slate-900/90 hover:bg-sky-500/20 border border-sky-500/40 text-sky-200 font-semibold inline-flex items-center gap-1 disabled:opacity-50 backdrop-blur-sm transition-colors`}
      >
        <Download className="w-3 h-3" />
        {busy === 'gltf' ? '...' : '.GLTF'}
      </button>
    </div>
  );
}
