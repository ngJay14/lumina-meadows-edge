import { Component, ErrorInfo, lazy, ReactNode, Suspense, useEffect, useState } from 'react';
import { GameScene } from './components/canvas/GameScene';
import { FloatingDamageOverlay } from './components/ui/FloatingDamageOverlay';
import { HUD } from './components/ui/HUD';
import { ForgeModal } from './components/ui/ForgeModal';
import { InventoryModal } from './components/ui/InventoryModal';
import { ItemInspectModal } from './components/ui/ItemInspectModal';
import { LandscapeGate } from './components/ui/LandscapeGate';
import { MobileControls } from './components/ui/MobileControls';
import { Overlays } from './components/ui/Overlays';
import { RoomToastStack } from './components/ui/RoomToastStack';
import { PauseModal } from './components/ui/PauseModal';
import { PortalTravelModal } from './components/ui/PortalTravelModal';
import { TutorialOverlay } from './components/ui/TutorialOverlay';
import { useGameStore } from './store/useGameStore';
import { soundEngine } from './utils/audio';
import { fetchAndApplyLiveGameConfig, getLiveGameConfig } from './data/gameConfig';
import { gameRefs } from './store/gameRefs';
import { fetchAndApplyLiveWorldRegions } from './data/worldRegionsStore';
import { fetchAndApplyAssetManifest } from './store/useAssetStore';
import { fetchAndApplyLiveMapAssets } from './store/useMapAssetStore';
import { fetchAndApplyLiveWeatherPresets } from './store/useWeatherStore';
import { fetchAndApplyLiveCreatureAssets } from './store/useCreatureAssetStore';
import { fetchAndApplyLiveSkills } from './store/useSkillCatalogStore';
import { fetchAndApplyLiveItemCatalog } from './store/useItemAssetStore';
import { fetchAndApplyLiveNpcs } from './store/useNpcStore';
import { useCharacterStore } from './store/useCharacterStore';
import { CharacterLockerModal } from './components/ui/CharacterLockerModal';
import { NpcInteractModal } from './components/ui/NpcInteractModal';

const AdminPage = lazy(() =>
  import('./components/admin/AdminPage').then((m) => ({ default: m.AdminPage }))
);

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase();
  const h = window.location.hash.toLowerCase();
  return p === '/admin' || p.startsWith('/admin/') || h === '#/admin' || h.startsWith('#/admin/');
}

class GameErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error?.message || 'Unexpected runtime error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Lumina GameErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      const lang = useGameStore.getState().language;
      return (
        <div className="min-h-[100dvh] w-screen bg-stone-950 text-amber-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-stone-900/95 border border-rose-500/60 p-5 shadow-2xl space-y-3 text-center">
            <h2 className="font-display text-lg font-extrabold text-rose-300">
              {lang === 'en' ? 'Display Error Detected' : 'Đã xảy ra lỗi hiển thị'}
            </h2>
            <p className="text-xs text-stone-300 leading-relaxed">
              {lang === 'en'
                ? 'The game encountered an unexpected UI error. Please reload to continue your adventure.'
                : 'Trò chơi gặp sự cố giao diện ngoài ý muốn. Hãy tải lại trang để tiếp tục cuộc phiêu lưu.'}
            </p>
            {this.state.errorMsg && (
              <pre className="text-[10px] font-mono text-rose-200/85 bg-stone-950/90 border border-stone-800 rounded-lg p-2 overflow-x-auto text-left">
                {this.state.errorMsg}
              </pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs transition active:scale-95"
            >
              {lang === 'en' ? 'Reload Game' : 'Tải lại trò chơi'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function GameApp() {
  const started = useGameStore((s) => s.started);
  const gameOver = useGameStore((s) => s.gameOver);
  const victory = useGameStore((s) => s.victory);
  const inBossFight = useGameStore((s) => s.localInActiveBossFight);
  const shrineLit = useGameStore((s) => s.shrineLit);
  const isNight = useGameStore((s) => s.isNight);
  const mode = useGameStore((s) => s.mode);
  const zone = useGameStore((s) => s.currentZone);
  const forgeOpen = useGameStore((s) => s.forgeOpen);
  const [inMobCombat, setInMobCombat] = useState(false);

  // Track recent mob combat engagement (6s default hold) without per-frame React churn
  useEffect(() => {
    if (!started || gameOver) {
      setInMobCombat(false);
      return;
    }
    const id = window.setInterval(() => {
      const holdMs = (getLiveGameConfig().audio?.combatHoldSec || 6) * 1000;
      const now = performance.now();
      const recentHit = gameRefs.lastAttackedAt > 0 && now - gameRefs.lastAttackedAt < holdMs;
      const recentHurt = gameRefs.playerHurtFlashUntil > 0 && now - gameRefs.playerHurtFlashUntil < holdMs;
      const engaged = recentHit || recentHurt;
      setInMobCombat((prev) => (prev === engaged ? prev : engaged));
    }, 500);
    return () => window.clearInterval(id);
  }, [started, gameOver]);

  // Load persisted live GameConfig & 3D Asset Skin Manifest from server on boot + unlock audio on user gesture
  useEffect(() => {
    soundEngine.bindGlobalUnlock();
    void fetchAndApplyLiveGameConfig();
    void fetchAndApplyLiveWorldRegions();
    void fetchAndApplyAssetManifest();
    void fetchAndApplyLiveMapAssets();
    void fetchAndApplyLiveWeatherPresets();
    void fetchAndApplyLiveCreatureAssets();
    void fetchAndApplyLiveSkills();
    void fetchAndApplyLiveItemCatalog();
    void fetchAndApplyLiveNpcs();
    void useCharacterStore.getState().loadCatalogAndProfile();

    // Re-sync live GameConfig whenever user switches back to the game tab (covers Solo mode without WebSocket)
    let lastFocusSyncAt = Date.now();
    const syncConfigOnResume = () => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastFocusSyncAt < 1500) return;
      lastFocusSyncAt = now;
      void fetchAndApplyLiveGameConfig();
    };
    window.addEventListener('focus', syncConfigOnResume);
    document.addEventListener('visibilitychange', syncConfigOnResume);
    return () => {
      window.removeEventListener('focus', syncConfigOnResume);
      document.removeEventListener('visibilitychange', syncConfigOnResume);
    };
  }, []);

  // Dynamically switch strictly mutually-exclusive BGM across 8 contexts
  useEffect(() => {
    if (!started) {
      soundEngine.setBgmContext('MENU');
      return;
    }
    if (victory || shrineLit) {
      soundEngine.setBgmContext('VICTORY');
    } else if (!gameOver && inBossFight) {
      soundEngine.setBgmContext('BOSS');
    } else if (!gameOver && mode === 'PVP') {
      soundEngine.setBgmContext('PVP');
    } else if (!gameOver && inMobCombat) {
      soundEngine.setBgmContext('COMBAT');
    } else if (isNight) {
      soundEngine.setBgmContext('EXPLORE_NIGHT');
    } else if (forgeOpen || zone === 'START_CLEARING') {
      soundEngine.setBgmContext('SAFE_ZONE');
    } else {
      soundEngine.setBgmContext('EXPLORE_DAY');
    }
  }, [started, gameOver, victory, inBossFight, shrineLit, isNight, mode, zone, forgeOpen, inMobCombat]);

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
      <NpcInteractModal />
      <MobileControls />
      <InventoryModal />
      <ForgeModal />
      <ItemInspectModal />
      <PortalTravelModal />
      <PauseModal />
      <TutorialOverlay />
      <Overlays />
      <CharacterLockerModal />
      <RoomToastStack />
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

  return (
    <GameErrorBoundary>
      <GameApp />
    </GameErrorBoundary>
  );
}

export default App;
