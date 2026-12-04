import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { BossMudPuddle } from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { useResolvedAssetScene } from '../../store/useAssetStore';

const BOSS_MUD_GLB = '/models/boss_mud_puddle.glb';

const SingleBossMudPuddle = memo(function SingleBossMudPuddle({
  puddle,
  sourceScene,
}: {
  puddle: BossMudPuddle;
  sourceScene: THREE.Object3D;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const removedRef = useRef(false);

  const { clonedScene, bubblesObj, ownedMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const mats: THREE.Material[] = [];

    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        const cloneMat = (m: THREE.Material) => {
          const copy = m.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            copy.transparent = true;
            copy.opacity = 1;
            copy.polygonOffset = true;
            copy.polygonOffsetFactor = -2;
            copy.polygonOffsetUnits = -2;
            copy.needsUpdate = true;
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneMat)
          : cloneMat(mesh.material);
      }
    });

    const bubbles = c.getObjectByName('Bubbles') ?? null;
    return { clonedScene: c, bubblesObj: bubbles, ownedMats: mats };
  }, [sourceScene]);

  // Dispose cloned materials cleanly when puddle is removed/unmounted (zero memory leaks)
  useEffect(() => {
    return () => {
      for (let i = 0; i < ownedMats.length; i++) {
        ownedMats[i].dispose();
      }
    };
  }, [ownedMats]);

  useFrame((state) => {
    if (removedRef.current) return;
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;

    const now = performance.now();
    const elapsedMs = now - puddle.createdAt;
    const remainingMs = puddle.durationMs - elapsedMs;

    // Lifecycle finished -> remove from store so React unmounts & disposes GPU materials
    if (remainingMs <= 0) {
      removedRef.current = true;
      store.removeBossMudPuddle(puddle.id);
      return;
    }

    let scaleFactor = 1;
    let opacity = 1;

    if (elapsedMs < 200) {
      // Snappy 0.2s splatter pop-in with slight overshoot
      const t = Math.max(0, Math.min(1, elapsedMs / 200));
      const eased = 1 - Math.pow(1 - t, 3);
      scaleFactor = eased * (1 + Math.sin(t * Math.PI) * 0.12);
    } else if (remainingMs < 500) {
      // Smooth 0.5s shrink & fade-out before vanishing
      const k = Math.max(0, remainingMs / 500);
      scaleFactor = k * k * (3 - 2 * k); // smoothstep
      opacity = k;
    }

    if (groupRef.current) {
      const s = Math.max(0.001, puddle.scale * scaleFactor);
      groupRef.current.scale.set(s, Math.max(0.001, scaleFactor), s);
    }

    for (let i = 0; i < ownedMats.length; i++) {
      const mat = ownedMats[i];
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.opacity = opacity;
      }
    }

    // Subtle pulsing bubbles animation
    if (bubblesObj) {
      const t = state.clock.elapsedTime;
      const pulse = 1 + Math.sin(t * 4.4 + puddle.x * 1.7 + puddle.z) * 0.18;
      bubblesObj.scale.set(1 + (pulse - 1) * 0.35, pulse, 1 + (pulse - 1) * 0.35);
      bubblesObj.position.y = Math.sin(t * 3.2 + puddle.z) * 0.008;
    }
  });

  return (
    <group
      ref={groupRef}
      position={[puddle.x, puddle.y, puddle.z]}
      rotation={[0, puddle.rotationY, 0]}
      scale={[0.001, 0.001, 0.001]}
    >
      <primitive object={clonedScene} />
    </group>
  );
});

interface DropletState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  bossTint: boolean;
}

const DROPLET_POOL_SIZE = 10;

/**
 * Zero-allocation pooled low-poly mud droplets kicking up under the player's feet
 * whenever they trudge through a natural or Boss mud puddle.
 */
function MudSplatterParticles() {
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const spawnTimerRef = useRef(0);
  const cursorRef = useRef(0);

  const pool = useMemo<DropletState[]>(
    () =>
      Array.from({ length: DROPLET_POOL_SIZE }, () => ({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.36,
        bossTint: false,
      })),
    []
  );

  const naturalMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#4A3525', flatShading: true, roughness: 0.4 }),
    []
  );
  const bossMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#5C366B',
        emissive: '#4B1D5C',
        emissiveIntensity: 0.35,
        flatShading: true,
        roughness: 0.3,
      }),
    []
  );

  useEffect(() => {
    return () => {
      naturalMat.dispose();
      bossMat.dispose();
    };
  }, [naturalMat, bossMat]);

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);

    const speedSq =
      gameRefs.playerVelocity.x * gameRefs.playerVelocity.x +
      gameRefs.playerVelocity.z * gameRefs.playerVelocity.z;

    if (
      store.started &&
      !store.gameOver &&
      !store.isSpectating &&
      gameRefs.inMudSlow &&
      speedSq > 0.35
    ) {
      spawnTimerRef.current += dt;
      if (spawnTimerRef.current >= 0.095) {
        spawnTimerRef.current = 0;
        const d = pool[cursorRef.current % DROPLET_POOL_SIZE];
        cursorRef.current++;
        const p = gameRefs.playerVisualPosition;
        const angle = Math.random() * Math.PI * 2;
        const spd = 1.1 + Math.random() * 1.3;
        d.active = true;
        d.x = p.x + Math.cos(angle) * 0.25;
        d.y = 0.16;
        d.z = p.z + Math.sin(angle) * 0.25;
        d.vx = Math.cos(angle) * spd;
        d.vy = 2.0 + Math.random() * 1.1;
        d.vz = Math.sin(angle) * spd;
        d.age = 0;
        d.maxAge = 0.32 + Math.random() * 0.14;
        d.bossTint = gameRefs.inBossMud;
      }
    }

    for (let i = 0; i < DROPLET_POOL_SIZE; i++) {
      const d = pool[i];
      const mesh = meshRefs.current[i];
      if (!mesh) continue;

      if (!d.active) {
        mesh.visible = false;
        continue;
      }

      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        mesh.visible = false;
        continue;
      }

      d.vy -= 9.5 * dt;
      d.x += d.vx * dt;
      d.y = Math.max(0.05, d.y + d.vy * dt);
      d.z += d.vz * dt;

      const life = 1 - d.age / d.maxAge;
      const sc = Math.max(0.01, life * 0.95);
      mesh.visible = true;
      mesh.position.set(d.x, d.y, d.z);
      mesh.scale.set(sc, sc, sc);
      mesh.material = d.bossTint ? bossMat : naturalMat;
    }
  });

  return (
    <group>
      {pool.map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          visible={false}
          material={naturalMat}
        >
          <dodecahedronGeometry args={[0.09, 0]} />
        </mesh>
      ))}
    </group>
  );
}

export function BossMudManager() {
  const scene = useResolvedAssetScene('boss_mud_puddle');
  const bossMudPuddles = useGameStore((s) => s.bossMudPuddles);

  return (
    <group>
      {bossMudPuddles.map((puddle) => (
        <SingleBossMudPuddle key={puddle.id} puddle={puddle} sourceScene={scene} />
      ))}
      <MudSplatterParticles />
    </group>
  );
}

useGLTF.preload(BOSS_MUD_GLB);
