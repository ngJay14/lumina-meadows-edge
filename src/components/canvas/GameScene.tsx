import { Suspense, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { LightingAndSky } from './LightingAndSky';
import { CameraRig } from './CameraRig';
import { WorldEnvironment } from './WorldEnvironment';
import { ManifestChunkStreamer } from './ManifestChunkStreamer';
import { VfxLayer } from './VfxLayer';
import { SkillTelegraphLayer } from './SkillTelegraphLayer';
import { NetworkSync } from './NetworkSync';
import { ToxicFogZone } from './ToxicFogZone';
import { Player } from '../entities/Player';
import { RemotePlayers } from '../entities/RemotePlayers';
import { EnemyManager } from '../entities/Enemy';
import { Boss } from '../entities/Boss';
import { ProjectileManager } from '../entities/ProjectileManager';
import { LootManager } from '../entities/LootManager';
import { BossMudManager } from './BossMudManager';
import { InteractiveWorldEntities } from './InteractiveWorldEntities';
import { WorldNpcsAndStores } from './WorldNpcsAndStores';
import { TutorialBeacon } from './TutorialBeacon';
import { AimTelegraph } from './AimTelegraph';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { useMobileEnv } from '../../utils/mobile';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import { ensureLocalDreiDecoders } from '../../utils/gltfLoaders';
import { registerWebGLContextLossHandler } from '../../utils/modelCache';

ensureLocalDreiDecoders();

/**
 * Thermal-friendly FPS governor for BALANCED (60 FPS cap on 120Hz ProMotion screens)
 * and ECO (40 FPS cap). When targetFps === 0 (HIGH), Canvas runs standard frameloop="always".
 */
function FrameRateDriver({ targetFps }: { targetFps: number }) {
  const invalidate = useThree((s) => s.invalidate);

  // Count actual WebGL rendered frames for the live HUD FPS badge (zero React re-renders)
  useFrame(() => {
    gameRefs.renderedFrameCount += 1;
  });

  useEffect(() => {
    if (targetFps <= 0) return;
    let rafId = 0;
    let lastRenderAt = 0;
    // Slight cushion prevents 60Hz VSync displays from oscillating down to 30 FPS
    const minIntervalMs = targetFps >= 60 ? 1000 / 63 : 1000 / (targetFps + 2);

    const tick = (now: number) => {
      if (!document.hidden && now - lastRenderAt >= minIntervalMs) {
        lastRenderAt = now;
        invalidate();
      }
      rafId = requestAnimationFrame(tick);
    };

    invalidate();
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [targetFps, invalidate]);

  return null;
}

/**
 * Pre-warms WebGL shader programs once after scene & VFX pools mount (Spec D.2)
 * so the very first combat skill / Weapon Art / Boss slam never causes a 150-300ms shader hitch!
 */
function ShaderPrewarmer({ worldVersion }: { worldVersion: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const cleanupContextGuard = registerWebGLContextLossHandler(gl.domElement, {
      onLost: () => {
        console.warn('[Lumina WebGL] Context lost — flushed GPU LRU cache, awaiting restore.');
      },
      onRestored: () => {
        console.info('[Lumina WebGL] Context restored.');
      },
    });
    const rafId = requestAnimationFrame(() => {
      try {
        gl.compile(scene, camera);
      } catch {
        // Ignore if context is lost
      }
    });
    return () => {
      cancelAnimationFrame(rafId);
      cleanupContextGuard();
    };
  }, [gl, scene, camera, worldVersion]);

  return null;
}

export function GameScene() {
  const pvpMatchEnded = useGameStore((s) => s.pvpMatchEnded);
  const mapGenerating = useGameStore((s) => s.mapGenerating);
  const worldVersion = useGameStore((s) => s.worldVersion);
  const mode = useGameStore((s) => s.mode);
  const pauseOpen = useGameStore((s) => s.pauseOpen);
  const hasPendingPerks = useGameStore((s) => s.pendingPerkChoices.length > 0);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const { isTouchDevice, mustRotateToLandscape } = useMobileEnv();
  const qualityConfig = getGraphicsConfig(graphicsQuality, isTouchDevice);

  return (
    <div className="w-full h-full">
      <Canvas
        shadows={qualityConfig.shadows}
        dpr={qualityConfig.dpr}
        frameloop={qualityConfig.targetFps > 0 ? 'demand' : 'always'}
        gl={{
          powerPreference: qualityConfig.powerPreference,
          antialias: qualityConfig.antialias,
        }}
        camera={{ fov: 42, near: 0.5, far: 160, position: [14.5, 17.5, 43.5] }}
      >
        <FrameRateDriver targetFps={qualityConfig.targetFps} />
        <LightingAndSky />
        <CameraRig />
        <NetworkSync />

        <Suspense fallback={null}>
          <ShaderPrewarmer worldVersion={worldVersion} />
          <Physics
            gravity={[0, -20, 0]}
            paused={
              pvpMatchEnded ||
              mapGenerating ||
              mustRotateToLandscape ||
              (mode === 'SOLO' && (pauseOpen || hasPendingPerks))
            }
          >
            <WorldEnvironment />
            <ManifestChunkStreamer />
            <Player />
          </Physics>

          <RemotePlayers />
          <EnemyManager />
          <Boss />
          <ProjectileManager />
          <BossMudManager />
          <InteractiveWorldEntities />
          <WorldNpcsAndStores />
          <LootManager />
          <ToxicFogZone />
          <VfxLayer />
          <SkillTelegraphLayer />
          <AimTelegraph />
          <TutorialBeacon />
        </Suspense>
      </Canvas>
    </div>
  );
}
