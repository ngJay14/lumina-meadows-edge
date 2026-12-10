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
import { fetchAndApplyLiveWorldRegions } from './data/worldRegionsStore';
import { fetchAndApplyAssetManifest } from './store/useAssetStore';
import { fetchAndApplyLiveMapAssets } from './store/useMapAssetStore';
import { fetchAndApplyLiveCreatureAssets } from './store/useCreatureAssetStore';
import { fetchAndApplyLiveSkills } from './store/useSkillCatalogStore';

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

  // Load persisted live GameConfig & 3D Asset Skin Manifest from server on boot + unlock audio on user gesture
  useEffect(() => {
    soundEngine.bindGlobalUnlock();
    void fetchAndApplyLiveGameConfig();
    void fetchAndApplyLiveWorldRegions();
    void fetchAndApplyAssetManifest();
    void fetchAndApplyLiveMapAssets();
    void fetchAndApplyLiveCreatureAssets();
    void fetchAndApplyLiveSkills();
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
