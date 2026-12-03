import { useEffect } from 'react';
import { GameScene } from './components/canvas/GameScene';
import { FloatingDamageOverlay } from './components/ui/FloatingDamageOverlay';
import { HUD } from './components/ui/HUD';
import { ForgeModal } from './components/ui/ForgeModal';
import { InventoryModal } from './components/ui/InventoryModal';
import { LandscapeGate } from './components/ui/LandscapeGate';
import { MobileControls } from './components/ui/MobileControls';
import { Overlays } from './components/ui/Overlays';
import { PauseModal } from './components/ui/PauseModal';
import { TutorialOverlay } from './components/ui/TutorialOverlay';
import { useGameStore } from './store/useGameStore';
import { soundEngine } from './utils/audio';

export function App() {
  const started = useGameStore((s) => s.started);
  const gameOver = useGameStore((s) => s.gameOver);
  const inBossFight = useGameStore((s) => s.localInActiveBossFight);
  const shrineLit = useGameStore((s) => s.shrineLit);

  // Bind global pointerdown/keydown/touchstart AudioContext unlock for Chrome & Safari
  useEffect(() => {
    soundEngine.bindGlobalUnlock();
  }, []);

  // Dynamically switch procedural background music & meadow wind ambience
  useEffect(() => {
    if (!started) {
      soundEngine.setBgmMood('OFF');
      return;
    }
    if (!gameOver && inBossFight) {
      soundEngine.setBgmMood('BOSS');
    } else if (shrineLit) {
      soundEngine.setBgmMood('VICTORY');
    } else {
      soundEngine.setBgmMood('MEADOW');
    }
  }, [started, gameOver, inBossFight, shrineLit]);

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
      <PauseModal />
      <TutorialOverlay />
      <Overlays />
      <LandscapeGate />
    </main>
  );
}

export default App;
