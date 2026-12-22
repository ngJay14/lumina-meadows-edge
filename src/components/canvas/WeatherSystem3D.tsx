import { Component, ReactNode, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { WeatherPresetDefinition } from '../../../shared/weatherTypes.mjs';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import {
  fetchAndApplyLiveWeatherPresets,
  resolveActiveWeatherAtPosition,
  useWeatherStore,
} from '../../store/useWeatherStore';
import { sampleLiveWaterAt } from '../../data/worldRegionsStore';

// Module-level scratch objects (strictly zero allocations inside useFrame)
const _dummy = new THREE.Object3D();
const _fallbackParticleGeo = new THREE.OctahedronGeometry(0.11, 0);
const _fallbackFootprintGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.02, 8);
const _lightningRingGeo = new THREE.RingGeometry(2.15, 2.45, 28);
const _lightningFillGeo = new THREE.CircleGeometry(2.35, 28);
const _lightningBoltGeo = new THREE.CylinderGeometry(0.18, 0.42, 22, 6);
const _auraRingGeo = new THREE.RingGeometry(0.62, 0.92, 24);
const _auraOrbGeo = new THREE.OctahedronGeometry(0.085, 0);
const AURA_ORB_SLOTS = [0, 1, 2, 3, 4, 5];

class WeatherModelErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function extractFirstMeshGeometryAndMaterial(scene: THREE.Object3D): {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | null;
} | null {
  let found: { geometry: THREE.BufferGeometry; material: THREE.Material | null } | null = null;
  scene.traverse((child) => {
    if (found) return;
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      found = { geometry: mesh.geometry, material: mat || null };
    }
  });
  return found;
}

/**
 * Instanced 3D Weather Particles wrapped seamlessly around the viewer/player.
 */
function WeatherParticlesCore({
  preset,
  count,
  geometry,
  intensityMult,
  centerOverride,
}: {
  preset: WeatherPresetDefinition;
  count: number;
  geometry: THREE.BufferGeometry;
  intensityMult: number;
  centerOverride?: THREE.Vector3;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const pCfg = preset.particles;

  const material = useMemo(() => {
    const hasEmissive = pCfg.emissiveColor && pCfg.emissiveColor !== '#000000';
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(pCfg.color || '#e0f2fe'),
      emissive: hasEmissive ? new THREE.Color(pCfg.emissiveColor) : new THREE.Color('#000000'),
      emissiveIntensity: hasEmissive ? 0.55 : 0,
      roughness: 0.45,
      metalness: 0.05,
      transparent: true,
      opacity: preset.iconKey === 'rain' || preset.iconKey === 'storm' ? 0.72 : 0.92,
      depthWrite: false,
    });
  }, [pCfg.color, pCfg.emissiveColor, preset.iconKey]);

  useEffect(() => () => material.dispose(), [material]);

  const effectiveCount = Math.max(0, Math.min(1200, Math.round(count * intensityMult)));

  const stateBuf = useMemo(() => {
    const n = Math.max(1, effectiveCount);
    const ox = new Float32Array(n);
    const oy = new Float32Array(n);
    const oz = new Float32Array(n);
    const phase = new Float32Array(n);
    const scale = new Float32Array(n);
    const radius = pCfg.areaRadius || 28;
    const height = pCfg.spawnHeight || 18;
    const sMin = pCfg.scaleMin || 0.6;
    const sMax = Math.max(sMin, pCfg.scaleMax || 1.3);

    for (let i = 0; i < n; i++) {
      // Deterministic golden-ratio spread
      const r1 = ((i * 0.61803398875) % 1) * 2 - 1;
      const r2 = (((i * 0.38196601125) + 0.17) % 1);
      const r3 = (((i * 0.75487766625) + 0.31) % 1) * 2 - 1;
      ox[i] = r1 * radius;
      oy[i] = r2 * height;
      oz[i] = r3 * radius;
      phase[i] = (i * 1.618) % (Math.PI * 2);
      scale[i] = sMin + (((i * 0.41421356) % 1) * (sMax - sMin));
    }
    return { ox, oy, oz, phase, scale, radius, height };
  }, [effectiveCount, pCfg.areaRadius, pCfg.spawnHeight, pCfg.scaleMin, pCfg.scaleMax]);

  useFrame((state, rawDt) => {
    const imesh = meshRef.current;
    if (!imesh || effectiveCount <= 0) return;
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const focus = centerOverride || gameRefs.playerVisualPosition;
    const { ox, oy, oz, phase, scale, radius, height } = stateBuf;
    const span = radius * 2;
    const fall = pCfg.fallSpeed;
    const wx = pCfg.windX;
    const wz = pCfg.windZ;
    const turb = pCfg.turbulence;
    const spin = pCfg.spinSpeed;
    const isRain = preset.iconKey === 'rain' || preset.iconKey === 'storm';
    const rainTiltZ = isRain ? Math.atan2(wx, Math.max(1, fall)) : 0;

    for (let i = 0; i < effectiveCount; i++) {
      let x = ox[i] + wx * dt + (turb > 0 ? Math.sin(t * 1.4 + phase[i]) * turb * dt : 0);
      let y = oy[i] - fall * dt;
      let z = oz[i] + wz * dt + (turb > 0 ? Math.cos(t * 1.2 + phase[i]) * turb * dt : 0);

      if (y < 0.05) {
        y = height + (y % height);
      } else if (y > height + 1) {
        y = 0.2;
      }

      // Wrap relative to focus so weather box smoothly follows player
      let dx = x - focus.x;
      let dz = z - focus.z;
      if (dx > radius) x -= span * Math.ceil((dx - radius) / span);
      else if (dx < -radius) x += span * Math.ceil((-radius - dx) / span);
      if (dz > radius) z -= span * Math.ceil((dz - radius) / span);
      else if (dz < -radius) z += span * Math.ceil((-radius - dz) / span);

      ox[i] = x;
      oy[i] = y;
      oz[i] = z;

      _dummy.position.set(x, y, z);
      if (isRain) {
        _dummy.rotation.set(0, 0, -rainTiltZ);
      } else if (spin > 0) {
        _dummy.rotation.set(
          phase[i] + t * spin * 0.7,
          phase[i] * 1.3 + t * spin,
          phase[i] * 0.5 + t * spin * 0.4
        );
      } else {
        _dummy.rotation.set(0, phase[i], 0);
      }
      const sc = scale[i];
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      imesh.setMatrixAt(i, _dummy.matrix);
    }
    imesh.count = effectiveCount;
    imesh.instanceMatrix.needsUpdate = true;
  });

  if (effectiveCount <= 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, effectiveCount]}
      frustumCulled={false}
      renderOrder={4}
    />
  );
}

function GlbWeatherParticles(props: {
  url: string;
  preset: WeatherPresetDefinition;
  count: number;
  intensityMult: number;
  centerOverride?: THREE.Vector3;
}) {
  const gltf = useGLTF(props.url);
  const extracted = useMemo(() => extractFirstMeshGeometryAndMaterial(gltf.scene), [gltf.scene]);
  return (
    <WeatherParticlesCore
      preset={props.preset}
      count={props.count}
      geometry={extracted?.geometry || _fallbackParticleGeo}
      intensityMult={props.intensityMult}
      centerOverride={props.centerOverride}
    />
  );
}

/**
 * Zero-allocation Ring-Buffer 3D Ground Footprints that smoothly fade over time.
 */
function FootprintTrailCore({
  preset,
  maxSlots,
  geometry,
}: {
  preset: WeatherPresetDefinition;
  maxSlots: number;
  geometry: THREE.BufferGeometry;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const fCfg = preset.footprints;

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(fCfg.color || '#64748b'),
        roughness: 0.92,
        metalness: 0.0,
        transparent: true,
        opacity: Math.max(0.75, fCfg.opacity ?? 0.88),
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    [fCfg.color, fCfg.opacity]
  );

  useEffect(() => () => material.dispose(), [material]);

  const pool = useMemo(() => {
    const n = Math.max(16, maxSlots);
    return {
      n,
      head: 0,
      x: new Float32Array(n),
      z: new Float32Array(n),
      yaw: new Float32Array(n),
      bornAt: new Float32Array(n).fill(-9999),
      side: new Int8Array(n),
      lastLocalX: Number.NaN,
      lastLocalZ: Number.NaN,
      nextFootSign: 1,
    };
  }, [maxSlots]);

  useFrame((state) => {
    const imesh = meshRef.current;
    if (!imesh) return;
    const t = state.clock.elapsedTime;
    const fadeSec = Math.max(1.5, fCfg.fadeDurationSec || 8.0);
    const strideM = Math.max(0.35, fCfg.strideDistanceM || 0.85);
    const baseScale = fCfg.scale || 1.0;

    // Track local player footsteps when footprints are enabled and player is grounded on dry land
    // Note: playerVisualPosition.y is the physics body center (~0.9m), so grounded check is py < 1.85
    if (fCfg.enabled) {
      const px = gameRefs.playerVisualPosition.x;
      const pz = gameRefs.playerVisualPosition.z;
      const py = gameRefs.playerVisualPosition.y;
      if (Number.isNaN(pool.lastLocalX)) {
        pool.lastLocalX = px;
        pool.lastLocalZ = pz;
      } else if (py < 1.85 && !gameRefs.isSwimmingLocal) {
        const dx = px - pool.lastLocalX;
        const dz = pz - pool.lastLocalZ;
        const dist = Math.hypot(dx, dz);
        if (dist >= strideM && dist < 8.0) {
          const water = sampleLiveWaterAt(px, pz);
          if (!water.inWater) {
            const yaw = Math.atan2(dx, dz);
            const perpX = Math.cos(yaw) * 0.22 * pool.nextFootSign;
            const perpZ = -Math.sin(yaw) * 0.22 * pool.nextFootSign;
            const slot = pool.head;
            pool.x[slot] = px + perpX;
            pool.z[slot] = pz + perpZ;
            pool.yaw[slot] = yaw;
            pool.bornAt[slot] = t;
            pool.side[slot] = pool.nextFootSign;
            pool.head = (slot + 1) % pool.n;
            pool.nextFootSign = pool.nextFootSign === 1 ? -1 : 1;
          }
          pool.lastLocalX = px;
          pool.lastLocalZ = pz;
        } else if (dist >= 8.0) {
          // Teleport / respawn — reset stride anchor without dropping stray prints
          pool.lastLocalX = px;
          pool.lastLocalZ = pz;
        }
      }
    }

    let visibleCount = 0;
    for (let i = 0; i < pool.n; i++) {
      const age = t - pool.bornAt[i];
      if (age < 0 || age >= fadeSec) continue;
      // Hold full size for first 45% of lifetime, then smoothly shrink/fade out
      const lifeNorm = age / fadeSec;
      const fade = lifeNorm < 0.45 ? 1.0 : Math.max(0, 1.0 - (lifeNorm - 0.45) / 0.55);
      const sc = baseScale * 1.45 * (0.25 + 0.75 * fade);
      _dummy.position.set(pool.x[i], 0.055, pool.z[i]);
      _dummy.rotation.set(0, pool.yaw[i], 0);
      _dummy.scale.set(sc * (pool.side[i] < 0 ? -1 : 1), sc, sc);
      _dummy.updateMatrix();
      imesh.setMatrixAt(visibleCount, _dummy.matrix);
      visibleCount++;
    }
    imesh.count = visibleCount;
    imesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, Math.max(16, maxSlots)]}
      frustumCulled={false}
      renderOrder={5}
    />
  );
}

function GlbFootprintTrail(props: {
  url: string;
  preset: WeatherPresetDefinition;
  maxSlots: number;
}) {
  const gltf = useGLTF(props.url);
  const extracted = useMemo(() => extractFirstMeshGeometryAndMaterial(gltf.scene), [gltf.scene]);
  return (
    <FootprintTrailCore
      preset={props.preset}
      maxSlots={props.maxSlots}
      geometry={extracted?.geometry || _fallbackFootprintGeo}
    />
  );
}

/**
 * Telegraphed Lightning Hazard Manager for Thunderstorm weather.
 */
function LightningHazardRig({ preset }: { preset: WeatherPresetDefinition }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const fillRef = useRef<THREE.Mesh>(null);
  const boltRef = useRef<THREE.Mesh>(null);

  const strikeRef = useRef<{
    active: boolean;
    x: number;
    z: number;
    phase: 'TELEGRAPH' | 'STRIKE';
    timer: number;
    nextAt: number;
  }>({
    active: false,
    x: 0,
    z: 0,
    phase: 'TELEGRAPH',
    timer: 0,
    nextAt: 6.0,
  });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const st = strikeRef.current;

    // Decay ambient lightning sky flash
    if (gameRefs.weatherLightningFlash > 0) {
      gameRefs.weatherLightningFlash = Math.max(0, gameRefs.weatherLightningFlash - dt * 3.8);
    }

    const enabled = preset.atmosphere.lightningEnabled;
    if (!enabled) {
      if (ringRef.current) ringRef.current.visible = false;
      if (fillRef.current) fillRef.current.visible = false;
      if (boltRef.current) boltRef.current.visible = false;
      return;
    }

    if (!st.active && t >= st.nextAt) {
      const px = gameRefs.playerVisualPosition.x;
      const pz = gameRefs.playerVisualPosition.z;
      const angle = ((t * 13.37) % (Math.PI * 2));
      const dist = 2.8 + ((t * 7.13) % 5.5);
      st.active = true;
      st.x = px + Math.cos(angle) * dist;
      st.z = pz + Math.sin(angle) * dist;
      st.phase = 'TELEGRAPH';
      st.timer = 1.6;
      st.nextAt = t + Math.max(4.5, preset.atmosphere.lightningIntervalSec || 10.5);
    }

    if (st.active) {
      st.timer -= dt;
      if (st.phase === 'TELEGRAPH') {
        const prog = 1 - Math.max(0, st.timer / 1.6);
        if (ringRef.current) {
          ringRef.current.visible = true;
          ringRef.current.position.set(st.x, 0.08, st.z);
        }
        if (fillRef.current) {
          fillRef.current.visible = true;
          fillRef.current.position.set(st.x, 0.07, st.z);
          const sc = 0.25 + 0.75 * prog;
          fillRef.current.scale.set(sc, sc, 1);
        }
        if (boltRef.current) boltRef.current.visible = false;

        if (st.timer <= 0) {
          st.phase = 'STRIKE';
          st.timer = 0.28;
          gameRefs.weatherLightningFlash = 1.0;
          // Apply damage if hazard is enabled & player stands inside strike radius
          if (preset.playerEffects.lightningHazardEnabled && preset.playerEffects.lightningHazardDamage > 0) {
            const store = useGameStore.getState();
            if (store.started && !store.gameOver && !store.pvpMatchEnded) {
              const d = Math.hypot(
                gameRefs.playerVisualPosition.x - st.x,
                gameRefs.playerVisualPosition.z - st.z
              );
              if (d <= 2.45) {
                store.applyBossMudDotDamage(preset.playerEffects.lightningHazardDamage, 'BURN');
              }
            }
          }
        }
      } else {
        if (ringRef.current) ringRef.current.visible = false;
        if (fillRef.current) fillRef.current.visible = false;
        if (boltRef.current) {
          boltRef.current.visible = true;
          boltRef.current.position.set(st.x, 11, st.z);
        }
        if (st.timer <= 0) {
          st.active = false;
          if (boltRef.current) boltRef.current.visible = false;
        }
      }
    }
  });

  return (
    <group>
      <mesh ref={ringRef} geometry={_lightningRingGeo} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh ref={fillRef} geometry={_lightningFillGeo} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <meshBasicMaterial color="#7dd3fc" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <mesh ref={boltRef} geometry={_lightningBoltGeo} visible={false}>
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0.95} />
      </mesh>
    </group>
  );
}

/**
 * Reusable Weather FX Renderer (also used inside Admin 3D Map Preview when overridePreset is supplied).
 */
export function WeatherPreviewRenderer({
  preset,
  intensityMult = 1.0,
  quality = 'BALANCED',
  centerOverride,
}: {
  preset: WeatherPresetDefinition;
  intensityMult?: number;
  quality?: 'ECO' | 'BALANCED' | 'HIGH';
  centerOverride?: THREE.Vector3;
}) {
  const count =
    quality === 'HIGH'
      ? preset.particles.countHigh
      : quality === 'ECO'
        ? preset.particles.countEco
        : preset.particles.countBalanced;

  if (!preset.particles.enabled || count <= 0) return null;

  const modelUrl = preset.particleModelUrl || preset.defaultParticleModelPath;
  const fallback = (
    <WeatherParticlesCore
      preset={preset}
      count={count}
      geometry={_fallbackParticleGeo}
      intensityMult={intensityMult}
      centerOverride={centerOverride}
    />
  );

  if (!modelUrl) return fallback;

  return (
    <WeatherModelErrorBoundary key={modelUrl} fallback={fallback}>
      <Suspense fallback={fallback}>
        <GlbWeatherParticles
          url={modelUrl}
          preset={preset}
          count={count}
          intensityMult={intensityMult}
          centerOverride={centerOverride}
        />
      </Suspense>
    </WeatherModelErrorBoundary>
  );
}

/**
 * Lightweight 3D aura attached around the local player visualizing active weather impact
 * (frost chill ring, swirling sand gusts, rain ripples, sakura/autumn/spore motes).
 */
function PlayerWeatherAura({ preset }: { preset: WeatherPresetDefinition }) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const orbRefs = useRef<(THREE.Mesh | null)[]>([]);

  const eff = preset.playerEffects;
  const hasImpact =
    preset.id !== 'weather_clear' &&
    (Math.abs(eff.moveSpeedMult - 1) > 0.01 ||
      eff.windPushForce > 0.05 ||
      Math.abs(eff.staminaDrainMult - 1) > 0.02 ||
      Math.abs(eff.staminaRegenMult - 1) > 0.02 ||
      eff.dotDamagePerSec > 0);

  const auraColor = useMemo(() => {
    switch (preset.iconKey) {
      case 'snow':
      case 'blizzard':
        return '#7dd3fc';
      case 'rain':
      case 'storm':
        return '#38bdf8';
      case 'sand':
      case 'heat':
        return '#f59e0b';
      case 'sakura':
        return '#f472b6';
      case 'leaf':
        return '#fb923c';
      case 'spore':
        return '#a78bfa';
      default:
        return '#94a3b8';
    }
  }, [preset.iconKey]);

  useFrame((state) => {
    const grp = groupRef.current;
    if (!grp) return;
    grp.visible = hasImpact;
    if (!hasImpact) return;

    const t = state.clock.elapsedTime;
    const pos = gameRefs.playerVisualPosition;
    grp.position.set(pos.x, 0.06, pos.z);

    if (ringRef.current) {
      const pulse = 0.92 + Math.sin(t * 3.2) * 0.1;
      ringRef.current.scale.set(pulse, pulse, 1);
      ringRef.current.rotation.z = t * (eff.windPushForce > 0 ? 2.4 : 0.9);
    }

    const spinSpeed = eff.windPushForce > 0 ? 3.2 : 1.6;
    for (let i = 0; i < AURA_ORB_SLOTS.length; i++) {
      const orb = orbRefs.current[i];
      if (!orb) continue;
      const ang = t * spinSpeed + (i / AURA_ORB_SLOTS.length) * Math.PI * 2;
      const r = 0.72 + Math.sin(t * 2.1 + i) * 0.14;
      const y = 0.35 + ((t * 0.6 + i * 0.25) % 1.35);
      orb.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
      orb.rotation.set(t * 2, ang, t);
    }
  });

  return (
    <group ref={groupRef} visible={hasImpact}>
      <mesh ref={ringRef} geometry={_auraRingGeo} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
        <meshBasicMaterial color={auraColor} transparent opacity={0.42} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {AURA_ORB_SLOTS.map((slot) => (
        <mesh
          key={slot}
          ref={(el) => {
            orbRefs.current[slot] = el;
          }}
          geometry={_auraOrbGeo}
        >
          <meshBasicMaterial color={auraColor} transparent opacity={0.72} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Main Gameplay Weather System mounted inside GameScene.tsx.
 * Evaluates active region weather deterministically, updates gameRefs.activeWeather
 * for Player.tsx & LightingAndSky.tsx, renders 3D instanced weather particles,
 * 3D fading ground footprints, and thunderstorm lightning hazards.
 */
export function WeatherSystem3D() {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const mode = useGameStore((s) => s.mode);
  const mapSeed = useGameStore((s) => s.mapSeed);
  const activeWeatherId = useWeatherStore((s) => s.activeWeatherId);
  const presetsById = useWeatherStore((s) => s.presetsById);
  const loaded = useWeatherStore((s) => s.loaded);
  const setActiveWeatherForHud = useWeatherStore((s) => s.setActiveWeatherForHud);

  useEffect(() => {
    if (!loaded) {
      void fetchAndApplyLiveWeatherPresets();
    }
  }, [loaded]);

  const lastCheckAtRef = useRef(0);
  const lastDotAtRef = useRef(0);
  const intensityRef = useRef(1.0);
  const transitionRef = useRef(1.0);

  const activePreset = presetsById[activeWeatherId] || presetsById.weather_clear;

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now();
    const elapsedSec = state.clock.elapsedTime;

    // Evaluate active biome weather every ~350ms (zero overhead)
    if (now - lastCheckAtRef.current >= 350) {
      lastCheckAtRef.current = now;
      if (mode === 'PVP') {
        const clear = presetsById.weather_clear;
        if (clear) {
          setActiveWeatherForHud(clear.id, 'pvp_arena', 'FIXED', 0, 1.0, clear.id);
        }
        intensityRef.current = 1.0;
        transitionRef.current = 1.0;
      } else {
        const pos = gameRefs.playerVisualPosition;
        const resolved = resolveActiveWeatherAtPosition(pos.x, pos.z, mapSeed || 1337, elapsedSec);
        intensityRef.current = resolved.intensityMult;
        transitionRef.current = resolved.transitionFactor;
        setActiveWeatherForHud(
          resolved.preset.id,
          resolved.regionId,
          resolved.phase,
          resolved.phaseRemainingSec,
          resolved.transitionFactor,
          resolved.nextWeatherId
        );
      }
    }

    // Smoothly interpolate active weather gameplay & atmosphere refs scaled by transitionFactor
    if (activePreset) {
      const aw = gameRefs.activeWeather;
      const alpha = 1 - Math.exp(-2.2 * dt);
      const tf = Math.max(0, Math.min(1, transitionRef.current));
      const eff = activePreset.playerEffects;
      const atm = activePreset.atmosphere;
      const p = activePreset.particles;
      const windMag = Math.hypot(p.windX, p.windZ) || 1;

      const targetMoveMult = 1 + (eff.moveSpeedMult - 1) * tf;
      const targetDrainMult = 1 + (eff.staminaDrainMult - 1) * tf;
      const targetRegenMult = 1 + (eff.staminaRegenMult - 1) * tf;
      const targetFogMult = 1 + (atm.fogDensityMult - 1) * tf;
      const targetSunMult = 1 + (atm.sunIntensityMult - 1) * tf;

      aw.id = activePreset.id;
      aw.moveSpeedMult = THREE.MathUtils.lerp(aw.moveSpeedMult, targetMoveMult, alpha);
      aw.staminaDrainMult = THREE.MathUtils.lerp(aw.staminaDrainMult, targetDrainMult, alpha);
      aw.staminaRegenMult = THREE.MathUtils.lerp(aw.staminaRegenMult, targetRegenMult, alpha);
      aw.windPushX = THREE.MathUtils.lerp(aw.windPushX, (p.windX / windMag) * eff.windPushForce * tf, alpha);
      aw.windPushZ = THREE.MathUtils.lerp(aw.windPushZ, (p.windZ / windMag) * eff.windPushForce * tf, alpha);
      aw.fogDensityMult = THREE.MathUtils.lerp(aw.fogDensityMult, targetFogMult, alpha);
      aw.fogTint = atm.fogTint || '#ffffff';
      aw.fogTintStrength = THREE.MathUtils.lerp(aw.fogTintStrength, atm.fogTintStrength * tf, alpha);
      aw.sunIntensityMult = THREE.MathUtils.lerp(aw.sunIntensityMult, targetSunMult, alpha);

      // Optional environmental weather DoT (active when transitionFactor >= 0.4)
      if (eff.dotDamagePerSec > 0 && tf >= 0.4 && now - lastDotAtRef.current >= 1000) {
        lastDotAtRef.current = now;
        const store = useGameStore.getState();
        if (store.started && !store.gameOver && !store.pvpMatchEnded) {
          store.applyBossMudDotDamage(Math.max(1, Math.round(eff.dotDamagePerSec)), 'BURN');
        }
      }
    }
  });

  if (!activePreset || mode === 'PVP') return null;

  const footprintMaxSlots =
    graphicsQuality === 'HIGH' ? 160 : graphicsQuality === 'ECO' ? 48 : 96;
  const fpUrl = activePreset.footprints.modelUrl || activePreset.footprints.defaultModelPath;
  const fpFallback = (
    <FootprintTrailCore
      preset={activePreset}
      maxSlots={footprintMaxSlots}
      geometry={_fallbackFootprintGeo}
    />
  );

  return (
    <group>
      <WeatherPreviewRenderer
        preset={activePreset}
        intensityMult={intensityRef.current}
        quality={graphicsQuality}
      />
      {fpUrl ? (
        <WeatherModelErrorBoundary key={fpUrl} fallback={fpFallback}>
          <Suspense fallback={fpFallback}>
            <GlbFootprintTrail
              url={fpUrl}
              preset={activePreset}
              maxSlots={footprintMaxSlots}
            />
          </Suspense>
        </WeatherModelErrorBoundary>
      ) : (
        fpFallback
      )}
      <PlayerWeatherAura preset={activePreset} />
      <LightningHazardRig preset={activePreset} />
    </group>
  );
}
