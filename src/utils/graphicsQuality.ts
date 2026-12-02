import { detectTouchDevice } from './mobile';

export type GraphicsQuality = 'ECO' | 'BALANCED' | 'HIGH';

export interface GraphicsQualityConfig {
  id: GraphicsQuality;
  label: string;
  shortLabel: string;
  description: string;
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  propCastShadow: boolean;
  grassDensityMult: number;
  cloudRingCount: number;
  cloudOuterCount: number;
  /** 0 = uncapped VSync; >0 = target FPS cap (saves huge heat on 120Hz ProMotion & Eco mode) */
  targetFps: number;
  minimapFps: number;
  powerPreference: WebGLPowerPreference;
}

const STORAGE_KEY = 'lumina_graphics_quality_v1';

export function isMacDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Macintosh|MacIntel|MacPPC|Mac68K/i.test(navigator.userAgent);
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
  // Default to BALANCED on iPhone/mobile & thin fanless MacBooks for cool thermals + crisp visuals
  if (detectTouchDevice() || isMacDevice()) {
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
        description: 'Tắt bóng động cây/đá • DPR 1.0 • 40 FPS — giảm ~75% nhiệt & pin',
        dpr: [1, 1],
        shadows: false,
        shadowMapSize: 512,
        propCastShadow: false,
        grassDensityMult: isTouch ? 0.16 : 0.26,
        cloudRingCount: 12,
        cloudOuterCount: 8,
        targetFps: 40,
        minimapFps: 10,
        powerPreference: 'low-power',
      };

    case 'HIGH':
      return {
        id: 'HIGH',
        label: 'Cao (Đẹp tối đa)',
        shortLabel: 'Cao',
        description: 'Bóng đổ sắc nét • DPR tối đa • Full cỏ — vẫn giữ toàn bộ tối ưu InstancedMesh',
        dpr: isTouch ? [1, 1.4] : [1, 2],
        shadows: true,
        shadowMapSize: isTouch ? 1024 : 2048,
        propCastShadow: true,
        grassDensityMult: isTouch ? 0.45 : 1.0,
        cloudRingCount: 24,
        cloudOuterCount: 16,
        targetFps: 0,
        minimapFps: 20,
        powerPreference: 'high-performance',
      };

    case 'BALANCED':
    default:
      return {
        id: 'BALANCED',
        label: 'Cân bằng (Khuyên dùng)',
        shortLabel: 'Cân bằng',
        description: 'Đẹp ~95% • DPR tối ưu • 60 FPS — mát hơn rõ rệt trên iPhone & MacBook',
        dpr: isTouch ? [1, 1.2] : [1, 1.5],
        shadows: true,
        shadowMapSize: isTouch ? 768 : 1024,
        propCastShadow: true,
        grassDensityMult: isTouch ? 0.3 : 0.55,
        cloudRingCount: 18,
        cloudOuterCount: 12,
        targetFps: 60,
        minimapFps: 15,
        powerPreference: 'default',
      };
  }
}
