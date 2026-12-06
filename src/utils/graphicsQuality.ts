import { detectTouchDevice } from './mobile';

export type GraphicsQuality = 'ECO' | 'BALANCED' | 'HIGH';

export interface GraphicsQualityConfig {
  id: GraphicsQuality;
  label: string;
  shortLabel: string;
  description: string;
  dpr: [number, number];
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  propCastShadow: boolean;
  useLightMaterials: boolean;
  grassDensityMult: number;
  cloudRingCount: number;
  cloudOuterCount: number;
  /** 0 = native VSync frameloop="always"; >0 = thermal-friendly FPS cap (e.g., 30 FPS on mobile/ECO) */
  targetFps: number;
  minimapFps: number;
  /** 64x64m Chebyshev chunk stream radius: ECO=1 (3x3), BALANCED=2 (5x5), HIGH=3 (7x7) */
  chunkStreamRadius: 1 | 2 | 3;
  powerPreference: WebGLPowerPreference;
}

const STORAGE_KEY = 'lumina_graphics_quality_v1';

export function isMacDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Macintosh|MacIntel|MacPPC|Mac68K/i.test(navigator.userAgent);
}

export function isLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return cores <= 4 || mem <= 4;
}

export function getDefaultGraphicsQuality(): GraphicsQuality {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'ECO' || saved === 'BALANCED' || saved === 'HIGH') {
        return saved;
      }
    } catch {
      // Ignore storage access errors (private browsing)
    }
  }
  // Auto-detect low-end mobile devices (Spec B.1: <= 4 cores or <= 4GB RAM -> ECO/LOW preset)
  const isTouch = detectTouchDevice();
  if (isTouch && isLowEndDevice()) {
    return 'ECO';
  }
  // Default to BALANCED on mobile & thin fanless MacBooks for cool thermals + smooth gameplay
  if (isTouch || isMacDevice()) {
    return 'BALANCED';
  }
  return 'HIGH';
}

export function saveGraphicsQuality(quality: GraphicsQuality): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, quality);
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function cycleGraphicsQuality(current: GraphicsQuality): GraphicsQuality {
  if (current === 'BALANCED') return 'ECO';
  if (current === 'ECO') return 'HIGH';
  return 'BALANCED';
}

export function getGraphicsConfig(
  quality: GraphicsQuality,
  isTouch: boolean
): GraphicsQualityConfig {
  switch (quality) {
    case 'ECO':
      return {
        id: 'ECO',
        label: 'Tiết kiệm pin (Mát nhất)',
        shortLabel: 'Eco',
        description: 'Tắt bóng động & AA • DPR 1.0 • 30 FPS • Lambert nhẹ — giảm ~75% nhiệt & lag',
        dpr: [1, 1],
        antialias: false,
        shadows: false,
        shadowMapSize: 512,
        propCastShadow: false,
        useLightMaterials: true,
        grassDensityMult: isTouch ? 0.14 : 0.24,
        cloudRingCount: 10,
        cloudOuterCount: 6,
        targetFps: 30,
        minimapFps: 10,
        chunkStreamRadius: 1,
        powerPreference: 'low-power',
      };

    case 'HIGH':
      return {
        id: 'HIGH',
        label: 'Cao (Đẹp tối đa)',
        shortLabel: 'Cao',
        description: 'Bóng đổ sắc nét • DPR tối đa • Full cỏ — vẫn giữ toàn bộ tối ưu InstancedMesh',
        dpr: isTouch ? [1, 1.4] : [1, 2],
        antialias: !isTouch,
        shadows: true,
        shadowMapSize: isTouch ? 1024 : 2048,
        propCastShadow: true,
        useLightMaterials: false,
        grassDensityMult: isTouch ? 0.42 : 1.0,
        cloudRingCount: 24,
        cloudOuterCount: 16,
        targetFps: isTouch ? 45 : 0,
        minimapFps: 20,
        chunkStreamRadius: 3,
        powerPreference: isTouch ? 'default' : 'high-performance',
      };

    case 'BALANCED':
    default:
      return {
        id: 'BALANCED',
        label: 'Cân bằng (Khuyên dùng)',
        shortLabel: 'Cân bằng',
        description: isTouch
          ? 'Mobile mượt 30 FPS • DPR 1.25 • Lambert nhẹ — chống nóng máy & tụt FPS'
          : 'Desktop mượt VSync • DPR 1.5 • Bóng 1024 — tối ưu cho MacBook & Laptop',
        dpr: isTouch ? [1, 1.25] : [1, 1.5],
        antialias: !isTouch,
        shadows: true,
        shadowMapSize: isTouch ? 512 : 1024,
        propCastShadow: !isTouch,
        useLightMaterials: isTouch,
        grassDensityMult: isTouch ? 0.24 : 0.55,
        cloudRingCount: isTouch ? 14 : 18,
        cloudOuterCount: isTouch ? 8 : 12,
        // Desktop uses native VSync (0 -> frameloop="always") to eliminate custom-timer micro-stutter!
        targetFps: isTouch ? 30 : 0,
        minimapFps: isTouch ? 10 : 15,
        chunkStreamRadius: 2,
        powerPreference: 'default',
      };
  }
}
