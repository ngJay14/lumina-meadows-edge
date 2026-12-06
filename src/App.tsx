import { lazy, Suspense, useEffect, useState } from 'react';
import { GameScene } from './components/canvas/GameScene';
import { FloatingDamageOverlay } from './components/ui/FloatingDamageOverlay';
import { HUD } from './components/ui/HUD';
import { ForgeModal } from './components/ui/ForgeModal';
import { InventoryModal } from './components/ui/InventoryModal';
import { LandscapeGate } from './components/ui/LandscapeGate';
import { MobileControls } from './components/ui/MobileControls';
import { Overlays } from './components/ui/Overlays';
import { PauseModal } from './components/ui/PauseModal';
import { PortalTravelModal } from './components/ui/PortalTravelModal';
import { TutorialOverlay } from './components/ui/TutorialOverlay';
import { useGameStore } from './store/useGameStore';
import { soundEngine } from './utils/audio';
import { fetchAndApplyLiveGameConfig } from './data/gameConfig';
import {
  fetchAndApplyWorldManifest,
  getDraftPreviewBannerLabel,
  getWorldManifestState,
  subscribeWorldManifest,
  type WorldManifestState,
} from './data/worldManifest';
import { fetchAndApplyAssetManifest } from './store/useAssetStore';

const AdminPage = lazy(() =>
  import('./components/admin/AdminPage').then((m) => ({ default: m.AdminPage }))
);

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase();
  const h = window.location.hash.toLowerCase();
  return p === '/admin' || p.startsWith('/admin/') || h === '#/admin' || h.startsWith('#/admin/');
}

function GameApp() {
  const started = useGameStore((s) => s.started);
  const gameOver = useGameStore((s) => s.gameOver);
  const inBossFight = useGameStore((s) => s.localInActiveBossFight);
  const shrineLit = useGameStore((s) => s.shrineLit);
  const isNight = useGameStore((s) => s.isNight);
  const language = useGameStore((s) => s.language);
  const [manifestState, setManifestState] = useState<WorldManifestState>(() =>
    getWorldManifestState()
  );

  // Load persisted live World Manifest (or Admin Draft Playtest), GameConfig & 3D Asset Skin Manifest on boot
  useEffect(() => {
    soundEngine.bindGlobalUnlock();
    const unsub = subscribeWorldManifest(setManifestState);
    void fetchAndApplyLiveGameConfig().then(() => fetchAndApplyWorldManifest());
    void fetchAndApplyAssetManifest();
    return unsub;
  }, []);

  // Dynamically switch strictly mutually-exclusive BGM (Boss > Victory > Night Eerie > Meadow Day)
  useEffect(() => {
    if (!started) {
      soundEngine.setBgmMood('OFF');
      return;
    }
    if (!gameOver && inBossFight) {
      soundEngine.setBgmMood('BOSS');
    } else if (shrineLit) {
      soundEngine.setBgmMood('VICTORY');
    } else if (isNight) {
      soundEngine.setBgmMood('NIGHT');
    } else {
      soundEngine.setBgmMood('MEADOW');
    }
  }, [started, gameOver, inBossFight, shrineLit, isNight]);

  return (
    <main
      className="relative w-screen h-[100dvh] overflow-hidden bg-stone-950 select-none touch-none"
      onContextMenu={(e) => {
        const el = e.target as HTMLElement | null;
        if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) {
          e.preventDefault();
        }
      }}
    >
      <GameScene />
      <FloatingDamageOverlay />
      <HUD />
      <MobileControls />
      <InventoryModal />
      <ForgeModal />
      <PortalTravelModal />
      <PauseModal />
      <TutorialOverlay />
      <Overlays />
      <LandscapeGate />
      {manifestState.previewMode && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-2 rounded-full border border-amber-400/60 bg-stone-950/90 px-3.5 py-1.5 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur-md pointer-events-auto">
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
          <span>{getDraftPreviewBannerLabel(language)}</span>
          <button
            type="button"
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.delete('preview');
              window.location.href = url.toString();
            }}
            className="ml-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] text-amber-100 hover:bg-amber-500/40 transition-colors"
          >
            {language === 'en' ? 'Exit' : 'Thoát'}
          </button>
        </div>
      )}
    </main>
  );
}

export function App() {
  const [adminRoute, setAdminRoute] = useState<boolean>(() => isAdminPath());

  useEffect(() => {
    const onNav = () => setAdminRoute(isAdminPath());
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);
    return () => {
      window.removeEventListener('popstate', onNav);
      window.removeEventListener('hashchange', onNav);
    };
  }, []);

  if (adminRoute) {
    return (
      <Suspense
        fallback={
          <div className="min-h-[100dvh] w-screen bg-stone-950 text-amber-200 flex items-center justify-center text-sm font-semibold">
            Đang tải trang Quản trị...
          </div>
        }
      >
        <AdminPage />
      </Suspense>
    );
  }

  return <GameApp />;
}

export default App;
