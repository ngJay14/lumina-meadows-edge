import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import { useMobileEnv } from '../../utils/mobile';
import { TORCH_FADE_MS } from '../../data/perks';
import { getLiveGameConfig } from '../../data/gameConfig';
import {
  interpolateBiomeAtmosphere,
  sampleBiomeAt,
  type BiomeAtmosphereResult,
  type BiomeSampleResult,
} from '../../../shared/index.mjs';
import { getCachedBiomeRuntime } from '../../utils/biomeTextureBaker';
import { soundEngine, type BgmMood } from '../../utils/audio';

// Module-level pre-allocated colors & vectors (zero allocations in useFrame)
const SUN_OFFSET = new THREE.Vector3(24, 34, 18);

const DAY_SKY = new THREE.Color('#cce8d4');
const LIT_SKY = new THREE.Color('#fce8bc');
const NIGHT_SKY = new THREE.Color('#070a17');

const DAY_SUN = new THREE.Color('#fff1cc');
const LIT_SUN = new THREE.Color('#ffd97d');
const NIGHT_MOON = new THREE.Color('#4f6d9a');

const DAY_AMBIENT = new THREE.Color('#fff7e6');
const NIGHT_AMBIENT = new THREE.Color('#0b1026');

const DAY_HEMI_SKY = new THREE.Color('#ffe9b8');
const DAY_HEMI_GROUND = new THREE.Color('#487535');
const NIGHT_HEMI_SKY = new THREE.Color('#0b1026');
const NIGHT_HEMI_GROUND = new THREE.Color('#090d1f');

const PERSONAL_NIGHT_COLOR = new THREE.Color('#b8c4e8');
const TORCH_WARM_COLOR = new THREE.Color('#ff9e44');

const _targetSky = new THREE.Color();
const _targetSun = new THREE.Color();
const _targetAmb = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGnd = new THREE.Color();
const _targetPersonal = new THREE.Color();
const _biomeFogCol = new THREE.Color('#cce8d4');
const _biomeSkyCol = new THREE.Color('#cce8d4');
const _biomeSunCol = new THREE.Color('#fff1cc');
const _biomeGndCol = new THREE.Color('#487535');

const _biomeSampleScratch: BiomeSampleResult = {
  primaryIndex: 0,
  secondaryIndex: 0,
  blendWeight: 0,
  accent: 0.5,
  primaryMapId: '',
  secondaryMapId: '',
  primaryWeight: 1,
  secondaryWeight: 0,
};

const _biomeAtmScratch: BiomeAtmosphereResult = {
  fogRgb: [0.8, 0.91, 0.83],
  skyTopRgb: [0.373, 0.659, 0.827],
  skyHorizonRgb: [0.918, 0.957, 0.957],
  groundRgb: [0.416, 0.6, 0.306],
  accentRgb: [0.655, 0.788, 0.341],
  sunRgb: [1.0, 0.945, 0.8],
  ambientIntensity: 0.75,
  bgmMoodA: 'MEADOW',
  bgmMoodB: 'MEADOW',
  bgmWeightB: 0,
  bgmGain: 1.0,
};

function toValidBgmMood(raw: string, isNight: boolean): BgmMood {
  if (isNight) return 'NIGHT';
  if (raw === 'NIGHT' || raw === 'BOSS' || raw === 'VICTORY' || raw === 'MEADOW') return raw;
  return 'MEADOW';
}

export function LightingAndSky() {
  const { gl } = useThree();
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const resetCounter = useGameStore((s) => s.resetCounter);
  const { isTouchDevice } = useMobileEnv();
  const qualityConfig = getGraphicsConfig(graphicsQuality, isTouchDevice);

  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const personalLightRef = useRef<THREE.PointLight>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const bgRef = useRef<THREE.Color>(null);

  const lastSnapXRef = useRef(Number.NaN);
  const lastSnapZRef = useRef(Number.NaN);
  const cycleElapsedRef = useRef(0);
  const lastClockSyncAtRef = useRef(0);
  const lastBgmBlendAtRef = useRef(0);
  const smoothedFogRef = useRef(new THREE.Color('#cce8d4'));
  const smoothedSkyRef = useRef(new THREE.Color('#cce8d4'));
  const smoothedAmbFactorRef = useRef(1.0);

  // Reset day/night clock cleanly whenever a fresh match/map launches
  useEffect(() => {
    cycleElapsedRef.current = 0;
    lastClockSyncAtRef.current = 0;
    gameRefs.isNight = false;
    gameRefs.nightFactor = 0;
  }, [resetCounter]);

  // Sync live WebGLRenderer shadowMap state cleanly whenever user switches Eco / Balanced / High
  useEffect(() => {
    gl.shadowMap.enabled = qualityConfig.shadows;
    gl.shadowMap.needsUpdate = true;
    const dl = dirLightRef.current;
    if (dl && dl.shadow.map) {
      dl.shadow.map.dispose();
      dl.shadow.map = null;
    }
    lastSnapXRef.current = Number.NaN;
    lastSnapZRef.current = Number.NaN;
  }, [gl, qualityConfig.shadows, qualityConfig.shadowMapSize]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const store = useGameStore.getState();
    const shrineLit = store.shrineLit;
    const isPvp = store.mode === 'PVP';
    const isHostOrSolo = store.mode === 'SOLO' || (store.isHost && !gameRefs.serverAuthoritativeSim);

    // 1. Host / Solo Authoritative Day/Night Cycle Clock
    if (store.started && !store.pvpMatchEnded && isHostOrSolo) {
      let targetNight = false;
      let remSec = 0;

      if (store.tutorialMode) {
        targetNight = gameRefs.tutorialForceNight;
        remSec = targetNight ? 60 : 180;
      } else if (!isPvp && shrineLit) {
        // Exception (Solo & Co-op only): Once all Bosses are defeated and Spirit Lantern is lit, warm golden day lasts permanently!
        targetNight = false;
        remSec = 0;
      } else {
        // Solo, Co-op, and PvP all alternate Day (180s) <-> Night (60s)!
        // Never pause the world clock during Forge/Store or in Multiplayer so every player stays 100% synced.
        const soloPaused =
          store.mode === 'SOLO' &&
          (store.inventoryOpen || store.pauseOpen || store.pendingPerkChoices.length > 0);
        if (!soloPaused) {
          cycleElapsedRef.current += dt;
        }
        const timers = getLiveGameConfig().worldTimers;
        const daySec = Math.max(15, timers.dayDurationSec);
        const nightSec = Math.max(15, timers.nightDurationSec);
        const totalSec = daySec + nightSec;
        const phasePos = cycleElapsedRef.current % totalSec;
        if (phasePos < daySec) {
          targetNight = false;
          remSec = daySec - phasePos;
        } else {
          targetNight = true;
          remSec = totalSec - phasePos;
        }
      }

      const flipped = targetNight !== gameRefs.isNight;
      gameRefs.isNight = targetNight;
      gameRefs.dayNightRemainingSec = remSec;

      // Sync to Zustand immediately on transition or at ~1Hz for HUD countdown (zero per-frame setState!)
      if (flipped || now - lastClockSyncAtRef.current >= 900) {
        lastClockSyncAtRef.current = now;
        store.syncDayNightState(targetNight, remSec);
      }
    }

    // 2. Smooth 4-5s nightFactor interpolation via THREE.MathUtils.damp (0 = Day, 1 = Night)
    const desiredNightFactor = gameRefs.isNight ? 1 : 0;
    gameRefs.nightFactor = THREE.MathUtils.damp(gameRefs.nightFactor, desiredNightFactor, 0.85, dt);
    const nf = gameRefs.nightFactor;

    // Determine active viewer target (spectated player or local player)
    const specTarget =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId
        ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
        : undefined;
    const focusPos =
      specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerVisualPosition;

    // 2B. Sample continuous Biome atmosphere & BGM crossfade at player (x, z) (zero allocations)
    const biomeRuntime = getCachedBiomeRuntime();
    let hasBiome = false;
    if (biomeRuntime && biomeRuntime.preparedMaps.length > 0) {
      sampleBiomeAt(focusPos.x, focusPos.z, biomeRuntime.preparedMaps, _biomeSampleScratch);
      interpolateBiomeAtmosphere(_biomeSampleScratch, biomeRuntime.preparedMaps, _biomeAtmScratch);
      hasBiome = true;

      _biomeFogCol.setRGB(_biomeAtmScratch.fogRgb[0], _biomeAtmScratch.fogRgb[1], _biomeAtmScratch.fogRgb[2]);
      // Blend sky horizon & top softly for isometric backdrop
      _biomeSkyCol.setRGB(
        _biomeAtmScratch.skyHorizonRgb[0] * 0.65 + _biomeAtmScratch.skyTopRgb[0] * 0.35,
        _biomeAtmScratch.skyHorizonRgb[1] * 0.65 + _biomeAtmScratch.skyTopRgb[1] * 0.35,
        _biomeAtmScratch.skyHorizonRgb[2] * 0.65 + _biomeAtmScratch.skyTopRgb[2] * 0.35
      );
      _biomeSunCol.setRGB(_biomeAtmScratch.sunRgb[0], _biomeAtmScratch.sunRgb[1], _biomeAtmScratch.sunRgb[2]);
      _biomeGndCol.setRGB(
        _biomeAtmScratch.groundRgb[0] * 0.72,
        _biomeAtmScratch.groundRgb[1] * 0.72,
        _biomeAtmScratch.groundRgb[2] * 0.72
      );

      const dampAlpha = 1 - Math.exp(-3.2 * dt);
      smoothedFogRef.current.lerp(_biomeFogCol, dampAlpha);
      smoothedSkyRef.current.lerp(_biomeSkyCol, dampAlpha);
      smoothedAmbFactorRef.current = THREE.MathUtils.damp(
        smoothedAmbFactorRef.current,
        Math.max(0.45, Math.min(1.4, _biomeAtmScratch.ambientIntensity / 0.75)),
        3.2,
        dt
      );

      if (now - lastBgmBlendAtRef.current >= 100) {
        lastBgmBlendAtRef.current = now;
        const mA = toValidBgmMood(_biomeAtmScratch.bgmMoodA, gameRefs.isNight);
        const mB = toValidBgmMood(_biomeAtmScratch.bgmMoodB, gameRefs.isNight);
        soundEngine.setBiomeBgmBlend(mA, mB, _biomeAtmScratch.bgmWeightB, _biomeAtmScratch.bgmGain);
      }
    }

    // Evaluate active torch strength (20s burn, smooth 2s fade-out at end!)
    let torchStrength = 0;
    if (specTarget && specTarget.alive) {
      torchStrength = specTarget.torchActive ? 1 : 0;
    } else if (gameRefs.torchUntil > now) {
      const remMs = gameRefs.torchUntil - now;
      torchStrength = remMs < TORCH_FADE_MS ? Math.max(0, remMs / TORCH_FADE_MS) : 1;
    }

    // 3. Blend Directional Light (Sun -> Cool Dim Moonlight)
    if (dirLightRef.current) {
      const snapX = Math.round(focusPos.x);
      const snapZ = Math.round(focusPos.z);
      if (snapX !== lastSnapXRef.current || snapZ !== lastSnapZRef.current) {
        lastSnapXRef.current = snapX;
        lastSnapZRef.current = snapZ;
        dirLightRef.current.position.set(snapX + SUN_OFFSET.x, SUN_OFFSET.y, snapZ + SUN_OFFSET.z);
        dirLightRef.current.target.position.set(snapX, 0, snapZ);
        dirLightRef.current.target.updateMatrixWorld();
      }

      const daySunColor = shrineLit ? LIT_SUN : hasBiome ? _biomeSunCol : DAY_SUN;
      _targetSun.copy(daySunColor).lerp(NIGHT_MOON, nf);
      dirLightRef.current.color.copy(_targetSun);
      const dayIntensity = (shrineLit ? 2.5 : 1.95) * (hasBiome ? smoothedAmbFactorRef.current : 1.0);
      dirLightRef.current.intensity = THREE.MathUtils.lerp(dayIntensity, 0.21, nf);
    }

    // 4. Blend Hemisphere Light
    if (hemiLightRef.current) {
      _targetHemiSky.copy(hasBiome ? smoothedSkyRef.current : DAY_HEMI_SKY).lerp(NIGHT_HEMI_SKY, nf);
      _targetHemiGnd.copy(hasBiome ? _biomeGndCol : DAY_HEMI_GROUND).lerp(NIGHT_HEMI_GROUND, nf);
      hemiLightRef.current.color.copy(_targetHemiSky);
      hemiLightRef.current.groundColor.copy(_targetHemiGnd);
      const dayHemi = (shrineLit ? 1.1 : 0.85) * (hasBiome ? smoothedAmbFactorRef.current : 1.0);
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(dayHemi, 0.16, nf);
    }

    // 5. Blend Ambient Light
    if (ambientRef.current) {
      _targetAmb.copy(DAY_AMBIENT).lerp(NIGHT_AMBIENT, nf);
      ambientRef.current.color.copy(_targetAmb);
      const dayAmb = (shrineLit ? 0.55 : 0.38) * (hasBiome ? smoothedAmbFactorRef.current : 1.0);
      ambientRef.current.intensity = THREE.MathUtils.lerp(dayAmb, 0.14, nf);
    }

    // 6. Blend Sky Background & Camera-Distance-Calibrated Night Fog
    // NOTE: Isometric camera sits ~27m from the player, so night fog MUST start past ~28.5m
    // (otherwise fog swallows the player themselves!) and push far out when Torch is lit.
    const baseSky = shrineLit ? LIT_SKY : hasBiome ? smoothedSkyRef.current : DAY_SKY;
    const baseFog = shrineLit ? LIT_SKY : hasBiome ? smoothedFogRef.current : DAY_SKY;
    _targetSky.copy(baseSky).lerp(NIGHT_SKY, nf);
    if (bgRef.current) {
      bgRef.current.copy(_targetSky);
    }
    if (fogRef.current) {
      fogRef.current.color.copy(baseFog).lerp(NIGHT_SKY, nf);
      const nightNear = THREE.MathUtils.lerp(28.5, 35.5, torchStrength);
      const nightFar = THREE.MathUtils.lerp(42.5, 58.0, torchStrength);
      fogRef.current.near = THREE.MathUtils.lerp(36, nightNear, nf);
      fogRef.current.far = THREE.MathUtils.lerp(84, nightFar, nf);
    }

    // 7. Personal Vision PointLight (Three.js r155+ physical intensity):
    // Narrow cool moonlit aura (~9m) by default at night -> wide warm flickering Torchlight (~20m+)!
    if (personalLightRef.current) {
      const lightY = THREE.MathUtils.lerp(2.45, 3.15, torchStrength);
      personalLightRef.current.position.set(focusPos.x, lightY, focusPos.z);

      const flicker =
        torchStrength > 0.01
          ? (Math.sin(t * 14.0) * 5.5 + Math.cos(t * 23.5) * 3.2) * torchStrength
          : 0;
      const baseNightIntensity = 22.0 * nf;
      const torchIntensity = (78.0 + flicker) * torchStrength;
      const desiredIntensity = Math.max(baseNightIntensity, torchIntensity);
      const desiredDistance = THREE.MathUtils.lerp(12.5, 26.0, torchStrength);
      const desiredDecay = THREE.MathUtils.lerp(1.4, 1.22, torchStrength);

      _targetPersonal.copy(PERSONAL_NIGHT_COLOR).lerp(TORCH_WARM_COLOR, torchStrength);
      personalLightRef.current.color.copy(_targetPersonal);
      const nextPersonalIntensity = THREE.MathUtils.damp(
        personalLightRef.current.intensity,
        desiredIntensity,
        10,
        dt
      );
      personalLightRef.current.intensity = nextPersonalIntensity;
      // Hide pointLight during daytime when off so Three.js skips it in fragment shader loops!
      personalLightRef.current.visible = nextPersonalIntensity > 0.08;
      personalLightRef.current.distance = THREE.MathUtils.damp(
        personalLightRef.current.distance,
        desiredDistance,
        8,
        dt
      );
      personalLightRef.current.decay = desiredDecay;
    }
  });

  return (
    <>
      <color ref={bgRef} attach="background" args={['#cce8d4']} />
      <fog ref={fogRef} attach="fog" args={['#cce8d4', 32, 74]} />
      <ambientLight ref={ambientRef} intensity={0.38} color="#fff7e6" />
      <hemisphereLight
        ref={hemiLightRef}
        args={['#ffe9b8', '#487535', 0.85]}
        position={[0, 30, 0]}
      />
      <directionalLight
        key={`sun-${qualityConfig.shadowMapSize}-${qualityConfig.shadows}`}
        ref={dirLightRef}
        position={[24, 34, 18]}
        intensity={1.95}
        color="#fff1cc"
        castShadow={qualityConfig.shadows}
        shadow-mapSize-width={qualityConfig.shadowMapSize}
        shadow-mapSize-height={qualityConfig.shadowMapSize}
        shadow-camera-near={1}
        shadow-camera-far={95}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-bias={-0.0005}
      />
      {/* Personal Vision / Torch PointLight tracking viewer at y = 1.6m */}
      <pointLight
        ref={personalLightRef}
        position={[0, 1.6, 29]}
        color="#ff9e44"
        intensity={0}
        distance={7.5}
        decay={1.8}
      />
    </>
  );
}
