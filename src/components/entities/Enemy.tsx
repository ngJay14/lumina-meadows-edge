import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { EnemyEntity, EnemyKind, EnemyState } from '../../types/game';
import { ENEMY_TEMPLATES } from '../../data/enemies';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { useResolvedAssetGltf } from '../../store/useAssetStore';
import { useCreatureAssetStore } from '../../store/useCreatureAssetStore';
import { AmbientVfxRig } from '../canvas/AmbientVfxRig';
import { AssetKey } from '../../data/assetCatalog';
import { canObserverSeeTarget } from '../../data/worldLayout';
import {
  AnimProfile,
  AnimStateName,
  CreatureClipState,
  CrossfadeAnimator,
  EmbeddedGlbAnimator,
  slerpYaw,
} from '../../utils/animationMixer';
import { getOrCreateEnemyRuntime, stepHostEnemyAi } from '../../utils/enemyAi';
import { constrainLiveCreatureToHabitat } from '../../data/worldRegionsStore';
import { detectTouchDevice } from '../../utils/mobile';
import { getStreamConfig, isWithinStreamRadius } from '../../utils/mapStreamer';
import { getLocalizedEnemyName } from '../../i18n/translations';

const IS_MOBILE_TOUCH = detectTouchDevice();
const ENEMY_SHADOW_CULL_DIST_SQ = 22 * 22;

// Module-level pre-allocated colors & shared contact-shadow geometries (zero per-frame/per-mob allocations)
const COLOR_WHITE = new THREE.Color('#ffffff');
const COLOR_BLACK = new THREE.Color('#000000');
const COLOR_TELEGRAPH_RED = new THREE.Color('#ff3b30');
const COLOR_NIGHT_SLIME = new THREE.Color('#9333ea');
const COLOR_NIGHT_MOB = new THREE.Color('#dc2626');
const SHARED_SLIME_SHADOW_GEO = new THREE.CircleGeometry(0.56, 12);
const SHARED_WOLF_SHADOW_GEO = new THREE.CircleGeometry(0.72, 12);
const SHARED_ENEMY_RIPPLE_GEO = new THREE.RingGeometry(0.46, 0.62, 24);

const ENEMY_GLB_PATHS: Record<EnemyKind, string> = {
  SLIME: '/models/enemy_slime.glb',
  WISP: '/models/enemy_wisp.glb',
  WOLF: '/models/enemy_wolf.glb',
};

const ENEMY_ASSET_KEYS: Record<EnemyKind, AssetKey> = {
  SLIME: 'enemy_slime',
  WISP: 'enemy_wisp',
  WOLF: 'enemy_wolf',
};

const BUILTIN_CREATURE_IDS: Record<EnemyKind, string> = {
  SLIME: 'builtin_shadow_slime',
  WISP: 'builtin_stone_wisp',
  WOLF: 'builtin_blight_wolf',
};

const customCreatureGltfCache = new Map<string, Promise<{ scene: THREE.Object3D; clips: THREE.AnimationClip[] }>>();
const sharedCreatureLoader = new GLTFLoader();

function loadCustomCreatureGltf(url: string): Promise<{ scene: THREE.Object3D; clips: THREE.AnimationClip[] }> {
  let promise = customCreatureGltfCache.get(url);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      sharedCreatureLoader.load(
        url,
        (gltf) => resolve({ scene: gltf.scene, clips: gltf.animations ?? [] }),
        undefined,
        reject
      );
    });
    customCreatureGltfCache.set(url, promise);
  }
  return promise;
}

const SingleEnemy = memo(function SingleEnemy({ enemy }: { enemy: EnemyEntity }) {
  const { scene: defaultScene, animations: defaultClips } = useResolvedAssetGltf(ENEMY_ASSET_KEYS[enemy.kind]);
  const resolvedCreatureId = enemy.creatureId || BUILTIN_CREATURE_IDS[enemy.kind];
  const creatureDef = useCreatureAssetStore((s) =>
    resolvedCreatureId ? s.byId[resolvedCreatureId] : undefined
  );
  const customModelUrl =
    creatureDef?.modelUrl && creatureDef.modelUrl !== ENEMY_GLB_PATHS[enemy.kind]
      ? creatureDef.modelUrl
      : enemy.modelUrl && enemy.modelUrl !== ENEMY_GLB_PATHS[enemy.kind]
        ? enemy.modelUrl
        : null;
  const [customLoaded, setCustomLoaded] = useState<{
    url: string;
    scene: THREE.Object3D;
    clips: THREE.AnimationClip[];
  } | null>(null);

  useEffect(() => {
    if (!customModelUrl) {
      setCustomLoaded(null);
      return;
    }
    let alive = true;
    loadCustomCreatureGltf(customModelUrl)
      .then((res) => {
        if (alive) setCustomLoaded({ url: customModelUrl, scene: res.scene, clips: res.clips });
      })
      .catch(() => {
        if (alive) setCustomLoaded(null);
      });
    return () => {
      alive = false;
    };
  }, [customModelUrl]);

  const useCustom = Boolean(customLoaded && customLoaded.url === customModelUrl);
  const scene = useCustom ? customLoaded!.scene : defaultScene;
  const embeddedClips = useCustom ? customLoaded!.clips : defaultClips;
  const hasEmbeddedClips = embeddedClips.length > 0;
  // Always prefer live creatureDef transform values so Admin edits ("Lưu & Đồng bộ Live")
  // apply immediately without being shadowed by stale spawn-time snapshots!
  const customTintHex = creatureDef ? creatureDef.transform.tintHex || '' : enemy.tintHex || '';
  const customEmissiveHex = creatureDef?.transform.emissiveHex || '';
  const customScale = creatureDef
    ? (creatureDef.transform.defaultScale ?? 1.0) * (enemy.isElite ? 1.25 : 1.0)
    : (enemy.scale ?? 1.0);
  const customOffsetY = creatureDef?.transform.offsetY ?? 0;
  const customRotYRad = ((creatureDef?.transform.rotationYDeg ?? 0) * Math.PI) / 180;
  const customHpBarOffset = creatureDef?.transform.hpBarHeightOffset ?? enemy.hpBarHeightOffset;
  const customCastShadow = creatureDef?.transform.castShadow !== false;
  const customEmissiveColor = useMemo(
    () => (customEmissiveHex ? new THREE.Color(customEmissiveHex) : null),
    [customEmissiveHex]
  );
  const customHurtFlashColor = useMemo(
    () => (creatureDef?.vfx?.hurtFlashColor ? new THREE.Color(creatureDef.vfx.hurtFlashColor) : COLOR_WHITE),
    [creatureDef?.vfx?.hurtFlashColor]
  );
  const customTelegraphColor = useMemo(
    () => (creatureDef?.vfx?.telegraphColor ? new THREE.Color(creatureDef.vfx.telegraphColor) : COLOR_TELEGRAPH_RED),
    [creatureDef?.vfx?.telegraphColor]
  );

  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const shadowMeshRef = useRef<THREE.Mesh>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const swimRippleGroupRef = useRef<THREE.Group>(null);
  const swimRipple1Ref = useRef<THREE.Mesh>(null);
  const swimRipple1MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const swimRipple2Ref = useRef<THREE.Mesh>(null);
  const swimRipple2MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const hpBarWrapRef = useRef<HTMLDivElement>(null);
  const animatorRef = useRef<CrossfadeAnimator | null>(null);
  const glbAnimatorRef = useRef<EmbeddedGlbAnimator | null>(null);
  const lastHpBarVisibleRef = useRef<boolean | null>(null);
  const lastCastShadowRef = useRef<boolean>(true);
  const enemyRef = useRef(enemy);
  enemyRef.current = enemy;

  const initialHabitat = creatureDef?.ai?.habitat ?? enemy.habitat ?? 'LAND';
  const isAquaticOrAmphibious = initialHabitat === 'WATER' || initialHabitat === 'AMPHIBIOUS';
  const submergeRef = useRef(initialHabitat === 'WATER' ? 1.0 : 0.0);
  const submergeUniformsRef = useRef({
    uSubmerge: { value: initialHabitat === 'WATER' ? 1.0 : 0.0 },
    uWaterlineY: { value: 0.3 },
  });

  const guestPosRef = useRef(new THREE.Vector3(...enemy.position));
  const netVelRef = useRef(new THREE.Vector2(0, 0));
  const yawRef = useRef(0);
  const aiStateRef = useRef<EnemyState>(enemy.state);
  const wolfPhaseRef = useRef(0);
  const prevStateRef = useRef<EnemyState>(enemy.state);
  const lastHabitatSampleRef = useRef({ x: NaN, z: NaN, isSwimming: false, elevationY: 0 });
  const [isInHtmlRange, setIsInHtmlRange] = useState(false);
  const htmlRangeRef = useRef(false);

  const tpl = ENEMY_TEMPLATES[enemy.kind];
  const resetCounter = useGameStore((s) => s.resetCounter);
  const isNight = useGameStore((s) => s.isNight);
  const language = useGameStore((s) => s.language);

  const {
    clonedScene,
    shadowMeshes,
    flashMats,
    coreMats,
    wispRocksObj,
    wolfRig,
    ownedMats,
  } = useMemo(() => {
    const clone = SkeletonUtils.clone(scene);
    const tintColor = customTintHex ? new THREE.Color(customTintHex) : null;
    const allMats: THREE.Material[] = [];
    const bodyFlash: THREE.MeshStandardMaterial[] = [];
    const cores: THREE.MeshStandardMaterial[] = [];
    const castMeshes: THREE.Mesh[] = [];

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        if (isAquaticOrAmphibious) {
          mesh.renderOrder = 3;
        }
        castMeshes.push(mesh);

        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          allMats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            if (tintColor) {
              copy.color.lerp(tintColor, 0.52);
            }
            if (isAquaticOrAmphibious) {
              copy.transparent = true;
              copy.depthWrite = true;
              copy.customProgramCacheKey = () => 'lumina_aquatic_submerge_v1';
              copy.onBeforeCompile = (shader) => {
                shader.uniforms.uSubmerge = submergeUniformsRef.current.uSubmerge;
                shader.uniforms.uWaterlineY = submergeUniformsRef.current.uWaterlineY;
                shader.vertexShader = shader.vertexShader
                  .replace(
                    '#include <common>',
                    '#include <common>\nvarying float vLuminaWorldY;'
                  )
                  .replace(
                    '#include <project_vertex>',
                    '#include <project_vertex>\nvLuminaWorldY = (modelMatrix * vec4(transformed, 1.0)).y;'
                  );
                shader.fragmentShader = shader.fragmentShader
                  .replace(
                    '#include <common>',
                    '#include <common>\nuniform float uSubmerge;\nuniform float uWaterlineY;\nvarying float vLuminaWorldY;'
                  )
                  .replace(
                    '#include <dithering_fragment>',
                    `if (uSubmerge > 0.01) {
                      float subMask = 1.0 - smoothstep(uWaterlineY - 0.14, uWaterlineY + 0.06, vLuminaWorldY);
                      float wetBand = exp(-pow((vLuminaWorldY - uWaterlineY) * 14.0, 2.0)) * 0.24 * uSubmerge;
                      vec3 waterTint = vec3(0.08, 0.35, 0.48);
                      gl_FragColor.rgb = mix(gl_FragColor.rgb, waterTint, subMask * 0.56 * uSubmerge);
                      gl_FragColor.rgb += vec3(0.42, 0.78, 0.92) * wetBand;
                      gl_FragColor.a *= mix(1.0, 0.32, subMask * uSubmerge);
                    }
                    #include <dithering_fragment>`
                  );
              };
            }
            const n = copy.name;
            if (n.includes('Wisp_Core')) {
              cores.push(copy);
            } else if (!n.includes('Eye')) {
              bodyFlash.push(copy);
            }
            copy.needsUpdate = true;
          }
          return copy;
        };

        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });

    const rocks = clone.getObjectByName('Wisp_Rocks') ?? null;

    const wBody = clone.getObjectByName('Wolf_Body') ?? null;
    const wHead = clone.getObjectByName('Wolf_Head') ?? null;
    const wTail = clone.getObjectByName('Wolf_Tail') ?? null;
    const wLegFL = clone.getObjectByName('Wolf_Leg_FL') ?? null;
    const wLegFR = clone.getObjectByName('Wolf_Leg_FR') ?? null;
    const wLegBL = clone.getObjectByName('Wolf_Leg_BL') ?? null;
    const wLegBR = clone.getObjectByName('Wolf_Leg_BR') ?? null;

    return {
      clonedScene: clone,
      shadowMeshes: castMeshes,
      flashMats: bodyFlash,
      coreMats: cores,
      wispRocksObj: rocks,
      wolfRig:
        wBody || wLegFL
          ? {
              body: wBody,
              bodyBaseY: wBody ? wBody.position.y : 0.56,
              head: wHead,
              tail: wTail,
              legFL: wLegFL,
              legFR: wLegFR,
              legBL: wLegBL,
              legBR: wLegBR,
            }
          : null,
      ownedMats: allMats,
    };
  }, [scene, customTintHex, isAquaticOrAmphibious]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  // Setup THREE.AnimationMixer:
  // 1) If custom .glb has embedded AnimationClips, bind them via EmbeddedGlbAnimator using Admin clip mappings
  //    (completely bypassing synthetic Slime/Wisp bounce procedural tracks).
  // 2) Otherwise fall back to CrossfadeAnimator respecting fallbackRig.
  useEffect(() => {
    const root = groupRef.current;
    if (!root) return;

    if (hasEmbeddedClips) {
      if (bodyRef.current) {
        bodyRef.current.position.set(0, 0, 0);
        bodyRef.current.rotation.set(0, 0, 0);
        bodyRef.current.scale.setScalar(1);
      }
      const glbAnim = new EmbeddedGlbAnimator(clonedScene, embeddedClips, creatureDef?.animation);
      glbAnimatorRef.current = glbAnim;
      animatorRef.current = null;
      return () => {
        glbAnim.dispose();
        glbAnimatorRef.current = null;
      };
    }

    const fb = creatureDef?.animation?.fallbackProceduralRig;
    if (String(fb) === 'NONE') {
      animatorRef.current = null;
      glbAnimatorRef.current = null;
      return;
    }
    const profile: AnimProfile =
      fb === 'SLIME' || fb === 'WISP' || fb === 'WOLF' || fb === 'BOSS' ? fb : enemy.kind;
    const anim = new CrossfadeAnimator(root, 'EnemyBodyAnim', profile);
    animatorRef.current = anim;
    glbAnimatorRef.current = null;
    return () => {
      anim.dispose(root);
      animatorRef.current = null;
    };
  }, [
    enemy.kind,
    enemy.state === 'DEAD',
    hasEmbeddedClips,
    clonedScene,
    embeddedClips,
    creatureDef?.animation,
    customOffsetY,
    customRotYRad,
    customScale,
  ]);

  useEffect(() => {
    const store = useGameStore.getState();
    const useNetSim =
      (store.mode === 'COOP' || store.mode === 'PVP') &&
      (gameRefs.serverAuthoritativeSim || !store.isHost);
    if (useNetSim) {
      const net = gameRefs.enemyNetTargets.get(enemy.id);
      if (net) guestPosRef.current.copy(net.pos);
      else guestPosRef.current.set(...enemy.position);
      netVelRef.current.set(net?.vx ?? 0, net?.vz ?? 0);
      gameRefs.enemyPositions.set(enemy.id, guestPosRef.current);
    } else {
      getOrCreateEnemyRuntime(enemy);
    }
    return () => {
      gameRefs.enemyPositions.delete(enemy.id);
      gameRefs.enemyKnockbacks.delete(enemy.id);
      gameRefs.enemyAiRuntime.delete(enemy.id);
    };
  }, [enemy.id]);

  // Snap cleanly on respawn (DEAD -> PATROL) for both Local AI and Server-Authoritative Sim
  useEffect(() => {
    const store = useGameStore.getState();
    const useNetSim =
      (store.mode === 'COOP' || store.mode === 'PVP') &&
      (gameRefs.serverAuthoritativeSim || !store.isHost);
    const justRespawned = prevStateRef.current === 'DEAD' && enemy.state === 'PATROL';
    prevStateRef.current = enemy.state;

    if (justRespawned) {
      if (useNetSim) {
        const net = gameRefs.enemyNetTargets.get(enemy.id);
        if (net) guestPosRef.current.copy(net.pos);
        else guestPosRef.current.set(...enemy.spawnPos);
        netVelRef.current.set(0, 0);
      } else {
        const rt = getOrCreateEnemyRuntime(enemy);
        rt.pos.set(...enemy.spawnPos);
        rt.vel.set(0, 0);
        rt.aiState = 'PATROL';
        rt.stateTimer = 0;
      }
    }
  }, [enemy.id, enemy.state]);

  useEffect(() => {
    const store = useGameStore.getState();
    const useNetSim =
      (store.mode === 'COOP' || store.mode === 'PVP') &&
      (gameRefs.serverAuthoritativeSim || !store.isHost);
    if (useNetSim) {
      const net = gameRefs.enemyNetTargets.get(enemy.id);
      if (net) {
        guestPosRef.current.copy(net.pos);
        netVelRef.current.set(net.vx, net.vz);
      } else {
        guestPosRef.current.set(...enemy.position);
        netVelRef.current.set(0, 0);
      }
      gameRefs.enemyPositions.set(enemy.id, guestPosRef.current);
    } else {
      const rt = getOrCreateEnemyRuntime(enemy);
      rt.pos.set(...enemy.position);
      rt.vel.set(0, 0);
      rt.aiState = enemy.state;
      rt.stateTimer = 0;
    }
  }, [resetCounter]);

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) {
      if (hpBarWrapRef.current) hpBarWrapRef.current.style.display = 'none';
      return;
    }

    const now = performance.now();
    const useNetSim =
      (store.mode === 'COOP' || store.mode === 'PVP') &&
      (gameRefs.serverAuthoritativeSim || !store.isHost);
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    if (!useNetSim) {
      gameRefs.lastHostAiFrameAt = now;
    }

    if (enemy.state === 'DEAD') {
      if (!useNetSim && store.started) {
        stepHostEnemyAi(enemy, dt, now, t, store);
      }
      return;
    }

    if (!store.started || (store.mode === 'SOLO' && store.gameOver)) return;
    if (
      store.mode === 'SOLO' &&
      (store.inventoryOpen || store.pauseOpen || store.pendingPerkChoices.length > 0)
    ) {
      return;
    }
    if (now < gameRefs.hitStopUntil) return;

    let pos: THREE.Vector3;
    let movingSpeed = 0;
    let isSwimming = false;
    let elevationY = 0;
    const habitat = creatureDef?.ai?.habitat ?? enemy.habitat ?? 'LAND';
    const cullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius;

    if (useNetSim) {
      pos = guestPosRef.current;
      const netVel = netVelRef.current;
      if (gameRefs.enemyPositions.get(enemy.id) !== pos) {
        gameRefs.enemyPositions.set(enemy.id, pos);
      }
      const net = gameRefs.enemyNetTargets.get(enemy.id);

      // Early spatial culling BEFORE dead-reckoning & habitat polyline evaluation (cuts ~85% CPU on 68-80 mobs!)
      const checkX = net ? net.pos.x : pos.x;
      const checkZ = net ? net.pos.z : pos.z;
      const inRangeNow = isWithinStreamRadius(checkX, checkZ, cullR);
      if (!inRangeNow) {
        if (net) {
          pos.set(net.pos.x, net.pos.y, net.pos.z);
          netVel.set(net.vx, net.vz);
          yawRef.current = net.yaw;
          aiStateRef.current = net.state;
        }
        if (groupRef.current && groupRef.current.visible) {
          groupRef.current.visible = false;
        }
        if (htmlRangeRef.current && !isWithinStreamRadius(checkX, checkZ, cullR + 4)) {
          htmlRangeRef.current = false;
          setIsInHtmlRange(false);
        }
        return;
      }

      if (net) {
        const prevX = pos.x;
        const prevZ = pos.z;
        // Smooth Velocity-Blended Interpolation (eliminates Guest double-extrapolation overshoot/snapback!)
        const rawAgeSec = Math.max(0, (now - net.receivedAt) / 1000);
        const ageSec = Math.min(0.08, rawAgeSec);
        const staleDecay = rawAgeSec > 0.12 ? Math.exp(-(rawAgeSec - 0.12) * 10) : 1;
        const targetX = net.pos.x + net.vx * ageSec * staleDecay;
        const targetZ = net.pos.z + net.vz * ageSec * staleDecay;
        const dx = targetX - pos.x;
        const dz = targetZ - pos.z;

        if (dx * dx + dz * dz > 36) {
          pos.set(targetX, net.pos.y, targetZ);
          netVel.set(net.vx, net.vz);
        } else {
          pos.x = THREE.MathUtils.damp(pos.x, targetX, 14, dt);
          pos.y = THREE.MathUtils.damp(pos.y, net.pos.y, 14, dt);
          pos.z = THREE.MathUtils.damp(pos.z, targetZ, 14, dt);
          netVel.x = THREE.MathUtils.damp(netVel.x, net.vx * staleDecay, 15, dt);
          netVel.y = THREE.MathUtils.damp(netVel.y, net.vz * staleDecay, 15, dt);
        }

        yawRef.current = net.yaw;
        aiStateRef.current = net.state;
        const velSpeed = Math.hypot(netVel.x, netVel.y);
        const corrSpeed = Math.hypot(pos.x - prevX, pos.z - prevZ) / Math.max(0.001, dt);
        movingSpeed = Math.max(velSpeed, corrSpeed * 0.72);
      }
      if (!enemy.isMinion) {
        const hs = lastHabitatSampleRef.current;
        const hdx = pos.x - hs.x;
        const hdz = pos.z - hs.z;
        if (Number.isNaN(hs.x) || hdx * hdx + hdz * hdz > 0.0225) {
          const habRes = constrainLiveCreatureToHabitat(pos.x, pos.z, pos.x, pos.z, habitat);
          hs.x = pos.x;
          hs.z = pos.z;
          hs.isSwimming = habRes.isSwimming;
          hs.elevationY = habRes.elevationY;
        }
        isSwimming = hs.isSwimming;
        elevationY = hs.elevationY;
      }
    } else {
      const rt = stepHostEnemyAi(enemy, dt, now, t, store);
      pos = rt.pos;
      yawRef.current = rt.yaw;
      aiStateRef.current = rt.aiState;
      movingSpeed = rt.movingSpeed;
      isSwimming = rt.isSwimming;
      elevationY = rt.elevationY;
    }

    // Bush Stealth Visibility (tracks spectated player when in Spectator Mode)
    const specTarget =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId
        ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
        : undefined;
    const obs = specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerVisualPosition;
    const inStreamRange = isWithinStreamRadius(pos.x, pos.z, cullR);
    const isVisibleToLocal = inStreamRange && canObserverSeeTarget(obs.x, obs.z, pos.x, pos.z);
    if (inStreamRange && !htmlRangeRef.current) {
      htmlRangeRef.current = true;
      setIsInHtmlRange(true);
    } else if (!inStreamRange && htmlRangeRef.current && !isWithinStreamRadius(pos.x, pos.z, cullR + 4)) {
      htmlRangeRef.current = false;
      setIsInHtmlRange(false);
    }

    // Smooth gradual submerge / emerge blend (WATER always 1.0; AMPHIBIOUS sinks/emerges gradually over ~1s!)
    const targetSubmerge = habitat === 'WATER' ? 1.0 : habitat === 'AMPHIBIOUS' && isSwimming ? 1.0 : 0.0;
    submergeRef.current =
      habitat === 'WATER'
        ? 1.0
        : THREE.MathUtils.damp(submergeRef.current, targetSubmerge, 2.6, dt);
    const submerge = submergeRef.current;

    if (isAquaticOrAmphibious) {
      const baseWaterline = (enemy.kind === 'WISP' ? 0.62 : 0.3) * Math.max(0.7, customScale);
      submergeUniformsRef.current.uSubmerge.value = submerge;
      submergeUniformsRef.current.uWaterlineY.value =
        habitat === 'AMPHIBIOUS'
          ? THREE.MathUtils.lerp(0.02, baseWaterline, submerge)
          : baseWaterline;
    }

    if (groupRef.current) {
      groupRef.current.visible = isVisibleToLocal;
      if (isVisibleToLocal) {
        const sinkAmount = enemy.kind === 'WISP' ? 0.36 : 0.14;
        const bob = Math.sin(t * 2.8 + pos.x * 0.4 + pos.z * 0.4) * 0.045 * submerge;
        const targetY =
          elevationY * (1 - submerge) - sinkAmount * submerge + bob;
        const nextY = THREE.MathUtils.damp(groupRef.current.position.y, targetY, habitat === 'AMPHIBIOUS' ? 5.5 : 10, dt);
        groupRef.current.position.set(pos.x, nextY, pos.z);
        slerpYaw(groupRef.current.quaternion, yawRef.current, 12, dt);

        // Fade ground shadow out as creature submerges into water
        if (shadowMeshRef.current && shadowMatRef.current) {
          shadowMeshRef.current.visible = submerge < 0.92;
          shadowMatRef.current.opacity = 0.38 * (1 - submerge);
        }

        // Animate concentric water-surface ripple rings around swimming aquatic/amphibious mobs
        if (swimRippleGroupRef.current) {
          const showRipples = submerge > 0.06;
          swimRippleGroupRef.current.visible = showRipples;
          if (showRipples) {
            swimRippleGroupRef.current.position.y = 0.075 - nextY;
            const rate = movingSpeed > 0.35 ? 1.05 : 0.52;
            const p1 = (t * rate + pos.x * 0.13) % 1;
            const p2 = (p1 + 0.5) % 1;
            const baseR = Math.max(0.85, customScale * 1.15);
            if (swimRipple1Ref.current) {
              const s1 = baseR * (0.85 + p1 * 1.45);
              swimRipple1Ref.current.scale.set(s1, s1, 1);
            }
            if (swimRipple1MatRef.current) {
              swimRipple1MatRef.current.opacity = (1 - p1) * 0.55 * submerge;
            }
            if (swimRipple2Ref.current) {
              const s2 = baseR * (0.85 + p2 * 1.45);
              swimRipple2Ref.current.scale.set(s2, s2, 1);
            }
            if (swimRipple2MatRef.current) {
              swimRipple2MatRef.current.opacity = (1 - p2) * 0.55 * submerge;
            }
          }
        }

        // Dynamically cull shadow-map casting beyond 22m to slash shadow-pass draw calls in big fights
        const dxObs = pos.x - obs.x;
        const dzObs = pos.z - obs.z;
        const shouldCast = customCastShadow && dxObs * dxObs + dzObs * dzObs <= ENEMY_SHADOW_CULL_DIST_SQ;
        if (shouldCast !== lastCastShadowRef.current) {
          lastCastShadowRef.current = shouldCast;
          for (let i = 0; i < shadowMeshes.length; i++) {
            shadowMeshes[i].castShadow = shouldCast;
          }
        }
      }
    }
    if (hpBarWrapRef.current && lastHpBarVisibleRef.current !== isVisibleToLocal) {
      lastHpBarVisibleRef.current = isVisibleToLocal;
      hpBarWrapRef.current.style.display = isVisibleToLocal ? 'flex' : 'none';
    }
    if (!inStreamRange) return;

    const isTelegraphing = aiStateRef.current === 'TELEGRAPH';
    const isAttacking = aiStateRef.current === 'ATTACK';
    const isHurt = now < enemy.hurtFlashUntil;

    // 1) Priority: Real embedded .glb AnimationClips bound in Admin Console
    if (glbAnimatorRef.current) {
      const clipState: CreatureClipState = isHurt
        ? 'HURT'
        : isAttacking
          ? 'ATTACK'
          : isTelegraphing
            ? 'TELEGRAPH'
            : isSwimming
              ? 'SWIM'
              : aiStateRef.current === 'CHASE' && movingSpeed > 0.25
                ? 'CHASE'
                : movingSpeed > 0.25
                  ? 'WALK'
                  : 'IDLE';
      glbAnimatorRef.current.transitionTo(clipState);
      glbAnimatorRef.current.update(dt);
    } else if (enemy.kind === 'WOLF' && wolfRig) {
      const speedRatio = Math.min(1.6, movingSpeed / Math.max(0.1, tpl.speed));
      if (isTelegraphing) {
        if (wolfRig.body) {
          wolfRig.body.position.y = THREE.MathUtils.damp(wolfRig.body.position.y, wolfRig.bodyBaseY - 0.12, 14, dt);
          wolfRig.body.rotation.x = THREE.MathUtils.damp(wolfRig.body.rotation.x, -0.24, 14, dt);
        }
        if (wolfRig.head) {
          wolfRig.head.rotation.x = THREE.MathUtils.damp(wolfRig.head.rotation.x, 0.28, 16, dt);
          wolfRig.head.rotation.y = THREE.MathUtils.damp(wolfRig.head.rotation.y, 0, 12, dt);
        }
        if (wolfRig.tail) {
          wolfRig.tail.rotation.x = THREE.MathUtils.damp(wolfRig.tail.rotation.x, 0.35, 14, dt);
          wolfRig.tail.rotation.y = THREE.MathUtils.damp(wolfRig.tail.rotation.y, 0, 14, dt);
        }
        if (wolfRig.legFL) wolfRig.legFL.rotation.x = THREE.MathUtils.damp(wolfRig.legFL.rotation.x, -0.45, 16, dt);
        if (wolfRig.legFR) wolfRig.legFR.rotation.x = THREE.MathUtils.damp(wolfRig.legFR.rotation.x, -0.45, 16, dt);
        if (wolfRig.legBL) wolfRig.legBL.rotation.x = THREE.MathUtils.damp(wolfRig.legBL.rotation.x, 0.55, 16, dt);
        if (wolfRig.legBR) wolfRig.legBR.rotation.x = THREE.MathUtils.damp(wolfRig.legBR.rotation.x, 0.55, 16, dt);
      } else if (isAttacking) {
        if (wolfRig.body) {
          wolfRig.body.position.y = THREE.MathUtils.damp(wolfRig.body.position.y, wolfRig.bodyBaseY + 0.16, 22, dt);
          wolfRig.body.rotation.x = THREE.MathUtils.damp(wolfRig.body.rotation.x, 0.28, 22, dt);
        }
        if (wolfRig.head) {
          wolfRig.head.rotation.x = THREE.MathUtils.damp(wolfRig.head.rotation.x, -0.22, 22, dt);
          wolfRig.head.rotation.y = THREE.MathUtils.damp(wolfRig.head.rotation.y, 0, 16, dt);
        }
        if (wolfRig.tail) {
          wolfRig.tail.rotation.x = THREE.MathUtils.damp(wolfRig.tail.rotation.x, -0.3, 18, dt);
        }
        if (wolfRig.legFL) wolfRig.legFL.rotation.x = THREE.MathUtils.damp(wolfRig.legFL.rotation.x, -1.05, 24, dt);
        if (wolfRig.legFR) wolfRig.legFR.rotation.x = THREE.MathUtils.damp(wolfRig.legFR.rotation.x, -0.95, 24, dt);
        if (wolfRig.legBL) wolfRig.legBL.rotation.x = THREE.MathUtils.damp(wolfRig.legBL.rotation.x, 0.92, 24, dt);
        if (wolfRig.legBR) wolfRig.legBR.rotation.x = THREE.MathUtils.damp(wolfRig.legBR.rotation.x, 0.85, 24, dt);
      } else if (movingSpeed > 0.3) {
        wolfPhaseRef.current += dt * (9.5 + speedRatio * 5.5);
        const ph = wolfPhaseRef.current;
        const amp = 0.48 + Math.min(0.42, speedRatio * 0.35);
        const frontA = Math.sin(ph) * amp;
        const frontB = Math.sin(ph + 0.65) * amp;
        const backA = Math.sin(ph + Math.PI) * amp;
        const backB = Math.sin(ph + Math.PI + 0.65) * amp;

        if (wolfRig.legFL) wolfRig.legFL.rotation.x = THREE.MathUtils.damp(wolfRig.legFL.rotation.x, frontA, 18, dt);
        if (wolfRig.legFR) wolfRig.legFR.rotation.x = THREE.MathUtils.damp(wolfRig.legFR.rotation.x, frontB, 18, dt);
        if (wolfRig.legBL) wolfRig.legBL.rotation.x = THREE.MathUtils.damp(wolfRig.legBL.rotation.x, backB, 18, dt);
        if (wolfRig.legBR) wolfRig.legBR.rotation.x = THREE.MathUtils.damp(wolfRig.legBR.rotation.x, backA, 18, dt);

        if (wolfRig.body) {
          wolfRig.body.position.y = THREE.MathUtils.damp(
            wolfRig.body.position.y,
            wolfRig.bodyBaseY + Math.abs(Math.sin(ph)) * 0.08 * speedRatio,
            16,
            dt
          );
          wolfRig.body.rotation.x = THREE.MathUtils.damp(
            wolfRig.body.rotation.x,
            Math.cos(ph) * 0.14 * speedRatio,
            16,
            dt
          );
        }
        if (wolfRig.head) {
          wolfRig.head.rotation.x = THREE.MathUtils.damp(
            wolfRig.head.rotation.x,
            -Math.cos(ph) * 0.1 * speedRatio,
            14,
            dt
          );
          wolfRig.head.rotation.y = THREE.MathUtils.damp(wolfRig.head.rotation.y, 0, 12, dt);
        }
        if (wolfRig.tail) {
          wolfRig.tail.rotation.y = THREE.MathUtils.damp(wolfRig.tail.rotation.y, Math.sin(ph) * 0.25, 14, dt);
          wolfRig.tail.rotation.x = THREE.MathUtils.damp(wolfRig.tail.rotation.x, -0.15, 12, dt);
        }
      } else {
        if (wolfRig.body) {
          wolfRig.body.position.y = THREE.MathUtils.damp(
            wolfRig.body.position.y,
            wolfRig.bodyBaseY + Math.sin(t * 2.8) * 0.025,
            10,
            dt
          );
          wolfRig.body.rotation.x = THREE.MathUtils.damp(wolfRig.body.rotation.x, 0, 10, dt);
        }
        if (wolfRig.head) {
          wolfRig.head.rotation.x = THREE.MathUtils.damp(wolfRig.head.rotation.x, Math.sin(t * 1.9) * 0.04, 10, dt);
          wolfRig.head.rotation.y = THREE.MathUtils.damp(wolfRig.head.rotation.y, Math.sin(t * 1.1 + pos.x) * 0.18, 8, dt);
        }
        if (wolfRig.tail) {
          wolfRig.tail.rotation.y = THREE.MathUtils.damp(wolfRig.tail.rotation.y, Math.sin(t * 3.6) * 0.22, 10, dt);
          wolfRig.tail.rotation.x = THREE.MathUtils.damp(wolfRig.tail.rotation.x, 0, 10, dt);
        }
        if (wolfRig.legFL) wolfRig.legFL.rotation.x = THREE.MathUtils.damp(wolfRig.legFL.rotation.x, 0, 12, dt);
        if (wolfRig.legFR) wolfRig.legFR.rotation.x = THREE.MathUtils.damp(wolfRig.legFR.rotation.x, 0, 12, dt);
        if (wolfRig.legBL) wolfRig.legBL.rotation.x = THREE.MathUtils.damp(wolfRig.legBL.rotation.x, 0, 12, dt);
        if (wolfRig.legBR) wolfRig.legBR.rotation.x = THREE.MathUtils.damp(wolfRig.legBR.rotation.x, 0, 12, dt);
      }
    } else {
      const animState: AnimStateName =
        isTelegraphing || isAttacking ? 'ATTACK' : movingSpeed > 0.35 ? 'RUN' : 'IDLE';
      animatorRef.current?.transitionTo(animState, 0.15);
      animatorRef.current?.update(dt);
    }

    // Spin orbiting Wisp_Rocks smoothly
    if (enemy.kind === 'WISP' && wispRocksObj) {
      wispRocksObj.rotation.y += dt * (isTelegraphing ? 6.5 : 1.55);
    }

    const nightColor = enemyRef.current.kind === 'SLIME' ? COLOR_NIGHT_SLIME : COLOR_NIGHT_MOB;
    for (let i = 0; i < flashMats.length; i++) {
      const mat = flashMats[i];
      if (isHurt) {
        mat.emissive.copy(customHurtFlashColor);
        mat.emissiveIntensity = 1.05;
      } else if (isTelegraphing) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.035);
        mat.emissive.copy(customTelegraphColor);
        mat.emissiveIntensity = 0.5 + pulse * 0.85;
      } else if (gameRefs.nightFactor > 0.15) {
        // Subtle red/purple sinister night-empowered aura on mobs (+25% damage at night!)
        mat.emissive.copy(customEmissiveColor ?? nightColor);
        mat.emissiveIntensity = (customEmissiveColor ? 0.55 : 0.36) * Math.max(0.5, gameRefs.nightFactor);
      } else if (customEmissiveColor) {
        mat.emissive.copy(customEmissiveColor);
        mat.emissiveIntensity = 0.42;
      } else if (mat.emissiveIntensity !== 0) {
        mat.emissive.copy(COLOR_BLACK);
        mat.emissiveIntensity = 0;
      }
    }

    if (enemy.kind === 'WISP') {
      for (let i = 0; i < coreMats.length; i++) {
        const cm = coreMats[i];
        cm.emissiveIntensity = THREE.MathUtils.damp(
          cm.emissiveIntensity,
          isTelegraphing ? 5.0 : 2.2,
          10,
          dt
        );
      }
    }
  });

  if (enemy.state === 'DEAD') return null;

  const hpPct = Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100));

  return (
    <group ref={groupRef} position={enemy.position}>
      <mesh
        ref={shadowMeshRef}
        position={[0, 0.04, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={customScale}
        geometry={enemy.kind === 'WOLF' ? SHARED_WOLF_SHADOW_GEO : SHARED_SLIME_SHADOW_GEO}
      >
        <meshBasicMaterial ref={shadowMatRef} color="#182613" transparent opacity={0.38} />
      </mesh>

      {isAquaticOrAmphibious && (
        <group ref={swimRippleGroupRef} visible={false} position={[0, 0.075, 0]}>
          <mesh
            ref={swimRipple1Ref}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_ENEMY_RIPPLE_GEO}
            renderOrder={3}
          >
            <meshBasicMaterial
              ref={swimRipple1MatRef}
              color="#e0f2fe"
              transparent
              opacity={0.5}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh
            ref={swimRipple2Ref}
            position={[0, 0.005, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_ENEMY_RIPPLE_GEO}
            renderOrder={3}
          >
            <meshBasicMaterial
              ref={swimRipple2MatRef}
              color="#bae6fd"
              transparent
              opacity={0.5}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      <group ref={bodyRef} name="EnemyBodyAnim">
        <group
          position={[0, customOffsetY, 0]}
          rotation={[0, customRotYRad, 0]}
          scale={customScale}
        >
          <primitive object={clonedScene} />
        </group>
      </group>

      {creatureDef?.vfx?.ambientVfx && creatureDef.vfx.ambientVfx.preset !== 'NONE' && (
        <AmbientVfxRig vfx={creatureDef.vfx.ambientVfx} scale={customScale} />
      )}

      {isInHtmlRange && enemy.hp < enemy.maxHp && (
        <Html
          position={[
            0,
            customHpBarOffset
              ? customHpBarOffset * Math.max(0.85, customScale)
              : enemy.kind === 'WISP'
                ? IS_MOBILE_TOUCH
                  ? 2.42
                  : 2.28
                : IS_MOBILE_TOUCH
                  ? 1.88
                  : 1.72,
            0,
          ]}
          center
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            ref={hpBarWrapRef}
            className={`flex flex-col items-center -translate-y-1/2 ${
              IS_MOBILE_TOUCH ? 'w-12 gap-0 pb-1.5' : 'w-20 gap-0.5 pb-1'
            }`}
          >
            <div
              className={`font-semibold text-stone-100 whitespace-nowrap leading-none flex items-center gap-0.5 ${
                IS_MOBILE_TOUCH ? 'text-[7px] mb-0.5' : 'text-[9px]'
              }`}
              style={{ textShadow: '0 1px 2px rgba(0,0,0,0.95)' }}
            >
              {enemy.isElite && (
                <span className="text-amber-300 font-black" title="Quái Tinh Anh (Elite)">
                  ★
                </span>
              )}
              <span className="font-mono font-extrabold text-amber-300">
                Lv.{enemy.level ?? 1}
              </span>
              <span>
                {creatureDef
                  ? language === 'en'
                    ? creatureDef.name.en
                    : creatureDef.name.vi
                  : getLocalizedEnemyName(enemy.kind || enemy.name, language)}
              </span>
              {isNight && (
                <span className="text-rose-400 font-extrabold" title="Ban Đêm: +25% Sát thương">
                  ☾
                </span>
              )}
            </div>
            <div
              className={`w-full rounded-full bg-stone-950/85 border border-stone-700/80 overflow-hidden ${
                IS_MOBILE_TOUCH ? 'h-1' : 'h-1.5'
              }`}
            >
              <div
                className="h-full bg-gradient-to-r from-red-600 to-rose-400 transition-all duration-100"
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <div
              className={`font-mono font-bold text-rose-200 leading-none ${
                IS_MOBILE_TOUCH ? 'text-[6px] mt-0.5' : 'text-[8px]'
              }`}
              style={{ textShadow: '0 1px 2px rgba(0,0,0,0.95)' }}
            >
              {Math.max(0, Math.ceil(enemy.hp))}/{enemy.maxHp}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}, (prev, next) =>
  prev.enemy.id === next.enemy.id &&
  prev.enemy.hp === next.enemy.hp &&
  prev.enemy.maxHp === next.enemy.maxHp &&
  prev.enemy.state === next.enemy.state &&
  prev.enemy.level === next.enemy.level &&
  prev.enemy.hurtFlashUntil === next.enemy.hurtFlashUntil &&
  prev.enemy.creatureId === next.enemy.creatureId &&
  prev.enemy.modelUrl === next.enemy.modelUrl
);

export function EnemyManager() {
  const enemies = useGameStore((s) => s.enemies);
  return (
    <group>
      {enemies.map((enemy) => (
        <SingleEnemy key={enemy.id} enemy={enemy} />
      ))}
    </group>
  );
}

useGLTF.preload(ENEMY_GLB_PATHS.SLIME);
useGLTF.preload(ENEMY_GLB_PATHS.WISP);
useGLTF.preload(ENEMY_GLB_PATHS.WOLF);
