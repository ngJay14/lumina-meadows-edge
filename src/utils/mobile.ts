import { useEffect, useState } from 'react';

export interface MobileEnv {
  /** True on phones/tablets with touch / coarse pointer */
  isTouchDevice: boolean;
  /** True when viewport height > width */
  isPortrait: boolean;
  /** True when running on a phone/compact touch viewport in landscape (short screen height) */
  isCompactLandscape: boolean;
  /** Mandatory landscape enforcement on mobile phones/tablets held vertically */
  mustRotateToLandscape: boolean;
  width: number;
  height: number;
}

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
  return coarse || mobileUa || (hasTouch && Math.min(window.innerWidth, window.innerHeight) <= 950);
}

function readEnv(): MobileEnv {
  if (typeof window === 'undefined') {
    return {
      isTouchDevice: false,
      isPortrait: false,
      isCompactLandscape: false,
      mustRotateToLandscape: false,
      width: 1280,
      height: 720,
    };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const isTouchDevice = detectTouchDevice();
  const isPortrait = height > width;
  const minDim = Math.min(width, height);
  const isCompactLandscape = !isPortrait && (minDim <= 540 || (isTouchDevice && minDim <= 760));

  // Enforce mandatory landscape on any phone / touch device (or mobile-width portrait viewport <= 900px)
  const mustRotateToLandscape = isPortrait && (isTouchDevice || width <= 900);

  return {
    isTouchDevice,
    isPortrait,
    isCompactLandscape,
    mustRotateToLandscape,
    width,
    height,
  };
}

export function useMobileEnv(): MobileEnv {
  const [env, setEnv] = useState<MobileEnv>(() => readEnv());

  useEffect(() => {
    const update = () => setEnv(readEnv());
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('orientationchange', update, { passive: true });
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return env;
}

/**
 * Attempts browser Fullscreen + Screen Orientation Lock ('landscape').
 * Works natively on Android Chrome / Edge / PWA; on iOS Safari gracefully falls back to physical rotation.
 */
export async function requestFullscreenLandscape(): Promise<boolean> {
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      }
    }
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape');
    }
    return true;
  } catch {
    return false;
  }
}

export function isIosSafariBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return isIos && !isStandalone;
}

export async function toggleFullscreen(): Promise<'OK' | 'IOS_GUIDE'> {
  if (isIosSafariBrowser()) {
    return 'IOS_GUIDE';
  }
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      const ok = await requestFullscreenLandscape();
      if (!ok) return 'IOS_GUIDE';
    }
    return 'OK';
  } catch {
    return 'IOS_GUIDE';
  }
}
