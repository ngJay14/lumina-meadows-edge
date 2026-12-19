import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { ModelDownloadButtons } from './ModelDownloadButtons';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Play, Repeat, RotateCcw, Sparkles } from 'lucide-react';
import type { BossSkillDefinition } from '../../../shared/bossSkillTypes.mjs';
import { SKILL_HAZARD_META } from '../../../shared/bossSkillTypes.mjs';
import type { CreatureAssetDefinition } from '../../../shared/creatureAssetTypes.mjs';
import {
  buildTelegraphPlan,
  getEffectiveSkillParams,
  resolveSkillExecution,
  type BossTelegraphPlan,
  type ResolvedBossSkillExecution,
} from '../../../shared/bossSkillEngine.mjs';
import { BossTelegraph3D } from '../entities/BossTelegraph3D';
import {
  applyProceduralSkinPreview,
  restoreInitialPose,
  snapshotInitialPose,
  type ScenePoseSnapshot,
} from './skinPreviewAnimations';

// Shared module-level geometries for zero per-frame allocation in 3D Demo
const DEMO_PROJ_GEO = new THREE.SphereGeometry(1, 14, 14);
const DEMO_RING_GEO = new THREE.RingGeometry(0.84, 1.0, 32);
const DEMO_DISC_GEO = new THREE.CircleGeometry(1, 28);
const DEMO_PILLAR_GEO = new THREE.CylinderGeometry(0.42, 0.55, 1.5, 12);
const DEMO_DUMMY_BODY_GEO = new THREE.CapsuleGeometry(0.35, 0.9, 6, 12);
const DEMO_DUMMY_RING_GEO = new THREE.RingGeometry(0.5, 0.62, 24);

interface DemoSimVisualState {
  stage: 'IDLE' | 'TELEGRAPH' | 'IMPACT' | 'RECOVERY';
  plan: BossTelegraphPlan | null;
  progress: number;
  exec: ResolvedBossSkillExecution | null;
  impactElapsed: number;
  bossOffset: [number, number];
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose?.();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose?.());
      } else {
        mesh.material?.dispose?.();
      }
    }
  });
}

function mapSlotToProceduralId(slot: string): string {
  switch (slot) {
    case 'skill1':
      return 'BOSS_SLAM';
    case 'skill2':
      return 'BOSS_SWEEP';
    case 'roar':
      return 'BOSS_IDLE';
    case 'dash':
      return 'BOSS_WALK';
    default:
      return 'BOSS_SLAM';
  }
}

function BossSkillDemoScene({
  modelUrl,
  bossScale,
  bossOffsetY,
  bossRotYDeg,
  bossAttack,
  bossName,
  skill,
  phase,
  targetDist,
  animClipOverride,
  playTrigger,
  autoLoop,
  onStageChange,
}: {
  modelUrl: string;
  bossScale: number;
  bossOffsetY: number;
  bossRotYDeg: number;
  bossAttack: number;
  bossName: string;
  skill: BossSkillDefinition;
  phase: 1 | 2;
  targetDist: number;
  animClipOverride?: string;
  playTrigger: number;
  autoLoop: boolean;
  onStageChange: (stage: DemoSimVisualState['stage']) => void;
}) {
  const [loaded, setLoaded] = useState<{
    scene: THREE.Object3D;
    clips: THREE.AnimationClip[];
    pose: ScenePoseSnapshot;
  } | null>(null);

  const bossGroupRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const procTimeRef = useRef(0);

  const stageRef = useRef<DemoSimVisualState['stage']>('IDLE');
  const timerRef = useRef(0);
  const planRef = useRef<BossTelegraphPlan | null>(null);
  const execRef = useRef<ResolvedBossSkillExecution | null>(null);
  const impactElapsedRef = useRef(0);
  const [renderPlan, setRenderPlan] = useState<BossTelegraphPlan | null>(null);
  const [renderExec, setRenderExec] = useState<ResolvedBossSkillExecution | null>(null);
  const [telegraphProgress, setTelegraphProgress] = useState(0);

  // Refs for animated impact visuals (projectiles, rings, hazards, summons)
  const projRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const hazardRefs = useRef<(THREE.Mesh | null)[]>([]);
  const summonRefs = useRef<(THREE.Group | null)[]>([]);

  // Load Boss GLB model
  useEffect(() => {
    let alive = true;
    const loader = new GLTFLoader();
    loader.load(
      modelUrl || '/models/boss_guardian.glb',
      (gltf) => {
        if (!alive) {
          disposeObject3D(gltf.scene);
          return;
        }
        const pose = snapshotInitialPose(gltf.scene);
        setLoaded((prev) => {
          if (prev) disposeObject3D(prev.scene);
          return { scene: gltf.scene, clips: gltf.animations || [], pose };
        });
      },
      undefined,
      () => {
        if (alive) setLoaded(null);
      }
    );
    return () => {
      alive = false;
    };
  }, [modelUrl]);

  useEffect(() => {
    return () => {
      if (loaded) disposeObject3D(loaded.scene);
    };
  }, [loaded]);

  // Setup animation mixer if clip matches
  useEffect(() => {
    if (!loaded) return;
    restoreInitialPose(loaded.pose);
    mixerRef.current = null;
    if (animClipOverride && loaded.clips.length > 0) {
      const clip = loaded.clips.find((c) => c.name === animClipOverride);
      if (clip) {
        const mixer = new THREE.AnimationMixer(loaded.scene);
        mixer.clipAction(clip).play();
        mixerRef.current = mixer;
      }
    }
  }, [loaded, animClipOverride]);

  const startDemoCast = () => {
    const plan = buildTelegraphPlan({
      skillDef: skill,
      bossPos: [0, 0],
      targetPos: [0, targetDist],
      targetVel: [0, 0],
      arenaCenter: [0, 0],
      arenaRadius: 14,
      phase,
    });
    planRef.current = plan;
    execRef.current = null;
    stageRef.current = 'TELEGRAPH';
    timerRef.current = 0;
    impactElapsedRef.current = 0;
    setRenderPlan(plan);
    setRenderExec(null);
    setTelegraphProgress(0.05);
    onStageChange('TELEGRAPH');
  };

  // Trigger cast whenever playTrigger increments or skill/phase/dist changes while autoLoop is on
  useEffect(() => {
    if (playTrigger > 0) {
      startDemoCast();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playTrigger]);

  useEffect(() => {
    if (autoLoop) {
      startDemoCast();
    } else {
      stageRef.current = 'IDLE';
      planRef.current = null;
      execRef.current = null;
      setRenderPlan(null);
      setRenderExec(null);
      onStageChange('IDLE');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skill, phase, targetDist, autoLoop]);

  const rotYRad = ((bossRotYDeg || 0) * Math.PI) / 180;

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    procTimeRef.current += dt;

    // Animate Boss 3D model
    if (loaded) {
      if (mixerRef.current) {
        mixerRef.current.update(dt);
      } else {
        const procId =
          stageRef.current === 'TELEGRAPH' || stageRef.current === 'IMPACT'
            ? mapSlotToProceduralId(skill.presentation.defaultAnimSlot)
            : 'BOSS_IDLE';
        applyProceduralSkinPreview(loaded.pose, procId, procTimeRef.current, dt);
      }
    }

    if (stageRef.current === 'IDLE') {
      if (bossGroupRef.current) {
        bossGroupRef.current.position.x = THREE.MathUtils.damp(bossGroupRef.current.position.x, 0, 10, dt);
        bossGroupRef.current.position.z = THREE.MathUtils.damp(bossGroupRef.current.position.z, 0, 10, dt);
      }
      return;
    }

    timerRef.current += dt;

    if (stageRef.current === 'TELEGRAPH') {
      const plan = planRef.current;
      const dur = Math.max(0.25, plan?.telegraphSec ?? skill.timing.telegraphSec);
      const p = Math.min(1, timerRef.current / dur);
      setTelegraphProgress(p);

      if (timerRef.current >= dur && plan) {
        const exec = resolveSkillExecution({
          skillDef: skill,
          telegraphPlan: plan,
          bossPos: [0, 0],
          bossAttack,
          phase,
          speedFactor: phase >= 2 ? 1.2 : 1.0,
          arenaCenter: [0, 0],
          arenaRadius: 14,
          bossName,
        });
        execRef.current = exec;
        setRenderExec(exec);
        setRenderPlan(null);
        stageRef.current = 'IMPACT';
        timerRef.current = 0;
        impactElapsedRef.current = 0;
        onStageChange('IMPACT');
      }
      return;
    }

    if (stageRef.current === 'IMPACT') {
      const exec = execRef.current;
      impactElapsedRef.current += dt;
      const t = impactElapsedRef.current;

      // Update DASH_CHARGE Boss movement
      if (exec && exec.dashCharges.length > 0 && bossGroupRef.current) {
        const dc = exec.dashCharges[0];
        const frac = Math.min(1, t / Math.max(0.12, dc.durationSec));
        bossGroupRef.current.position.x = dc.startX + (dc.endX - dc.startX) * frac;
        bossGroupRef.current.position.z = dc.startZ + (dc.endZ - dc.startZ) * frac;
      }

      // Update projectiles (linear & parabolic)
      if (exec) {
        for (let i = 0; i < exec.projectiles.length; i++) {
          const mesh = projRefs.current[i];
          const p = exec.projectiles[i];
          if (!mesh) continue;
          if (p.arcStart && p.arcTarget && p.arcDurationMs) {
            const frac = Math.min(1, (t * 1000) / p.arcDurationMs);
            const x = p.arcStart[0] + (p.arcTarget[0] - p.arcStart[0]) * frac;
            const z = p.arcStart[2] + (p.arcTarget[2] - p.arcStart[2]) * frac;
            const y =
              p.arcStart[1] +
              (p.arcTarget[1] - p.arcStart[1]) * frac +
              4 * (p.arcHeight || 3) * frac * (1 - frac);
            mesh.position.set(x, y, z);
            mesh.visible = frac < 1;
          } else {
            mesh.position.set(
              p.position[0] + p.velocity[0] * t,
              p.position[1] + p.velocity[1] * t,
              p.position[2] + p.velocity[2] * t
            );
            mesh.visible = t * 1000 < p.maxLifeMs;
          }
        }

        // Update expanding rings
        for (let i = 0; i < exec.rings.length; i++) {
          const mesh = ringRefs.current[i];
          const r = exec.rings[i];
          if (!mesh) continue;
          const frac = Math.min(1, (t * 1000) / r.durationMs);
          const s = Math.max(0.1, r.maxRadius * frac);
          mesh.scale.set(s, s, 1);
          mesh.visible = frac < 1;
        }

        // Update ground hazards (appear after delayMs)
        for (let i = 0; i < exec.hazards.length; i++) {
          const mesh = hazardRefs.current[i];
          const hz = exec.hazards[i];
          if (!mesh) continue;
          const activeMs = t * 1000 - (hz.delayMs || 0);
          mesh.visible = activeMs >= 0 && activeMs <= Math.min(hz.durationMs, 2400);
          if (mesh.visible) {
            const pop = Math.min(1, activeMs / 180);
            const s = hz.radius * pop;
            mesh.scale.set(s, s, 1);
          }
        }

        // Update summon markers
        for (let i = 0; i < summonRefs.current.length; i++) {
          const g = summonRefs.current[i];
          if (!g) continue;
          const pop = Math.min(1, t / 0.35);
          g.scale.set(pop, pop, pop);
        }
      }

      const impactWindow =
        skill.deliveryType === 'PARABOLIC_HAZARD'
          ? Math.max(1.5, (skill.payload.arcDurationMs + 1100) / 1000)
          : skill.deliveryType === 'DASH_CHARGE'
            ? Math.max(1.1, (exec?.dashCharges[0]?.durationSec || 0.6) + 0.55)
            : 1.35;

      if (t >= impactWindow) {
        stageRef.current = 'RECOVERY';
        timerRef.current = 0;
        setRenderExec(null);
        onStageChange('RECOVERY');
      }
      return;
    }

    if (stageRef.current === 'RECOVERY') {
      if (bossGroupRef.current) {
        bossGroupRef.current.position.x = THREE.MathUtils.damp(bossGroupRef.current.position.x, 0, 8, dt);
        bossGroupRef.current.position.z = THREE.MathUtils.damp(bossGroupRef.current.position.z, 0, 8, dt);
      }
      const recDur = Math.max(0.45, Math.min(1.5, skill.timing.recoverySec));
      if (timerRef.current >= recDur) {
        if (autoLoop) {
          startDemoCast();
        } else {
          stageRef.current = 'IDLE';
          onStageChange('IDLE');
        }
      }
    }
  });

  const hazardColor = SKILL_HAZARD_META[skill.payload.hazardKind]?.color || '#7e22ce';

  return (
    <>
      <color attach="background" args={['#0c0a09']} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[8, 16, 10]} intensity={1.35} />
      <pointLight position={[-6, 6, -6]} intensity={0.55} color="#f59e0b" />

      {/* Circular Arena Floor + 1m Grid */}
      <gridHelper args={[28, 28, '#44403c', '#1c1917']} position={[0, 0.01, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[13.8, 14.0, 64]} />
        <meshBasicMaterial color="#78716c" transparent opacity={0.35} side={THREE.DoubleSide} />
      </mesh>

      {/* 3D Boss Model */}
      <group ref={bossGroupRef} position={[0, 0, 0]}>
        {loaded && (
          <group
            position={[0, bossOffsetY, 0]}
            rotation={[0, rotYRad, 0]}
            scale={bossScale}
          >
            <primitive object={loaded.scene} />
          </group>
        )}
      </group>

      {/* 3D Dummy Player Target */}
      <group position={[0, 0, targetDist]}>
        <mesh position={[0, 0.85, 0]} geometry={DEMO_DUMMY_BODY_GEO}>
          <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.35} />
        </mesh>
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={DEMO_DUMMY_RING_GEO}>
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.8} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Live 3D Telegraph (identical component as real game!) */}
      {renderPlan && <BossTelegraph3D plan={renderPlan} progressOverride={telegraphProgress} />}

      {/* Live 3D Impact Visuals */}
      {renderExec && (
        <>
          {renderExec.projectiles.map((p, idx) => (
            <mesh
              key={`p-${idx}`}
              ref={(el) => {
                projRefs.current[idx] = el;
              }}
              position={p.position}
              scale={p.radius}
              geometry={DEMO_PROJ_GEO}
            >
              <meshStandardMaterial
                color={p.color}
                emissive={p.color}
                emissiveIntensity={0.85}
              />
            </mesh>
          ))}

          {renderExec.rings.map((r, idx) => (
            <mesh
              key={`r-${idx}`}
              ref={(el) => {
                ringRefs.current[idx] = el;
              }}
              position={r.position}
              rotation={[-Math.PI / 2, 0, 0]}
              geometry={DEMO_RING_GEO}
            >
              <meshBasicMaterial
                color={r.color}
                transparent
                opacity={0.85}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          ))}

          {renderExec.hazards.map((hz, idx) => (
            <mesh
              key={`h-${idx}`}
              ref={(el) => {
                hazardRefs.current[idx] = el;
              }}
              position={[hz.x, 0.12, hz.z]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              geometry={DEMO_DISC_GEO}
            >
              <meshBasicMaterial
                color={hazardColor}
                transparent
                opacity={0.55}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          ))}

          {renderExec.summons.flatMap((sm, sIdx) =>
            sm.points.map((pt, pIdx) => (
              <group
                key={`s-${sIdx}-${pIdx}`}
                ref={(el) => {
                  summonRefs.current[sIdx * 8 + pIdx] = el;
                }}
                position={[pt[0], 0, pt[1]]}
              >
                <mesh position={[0, 0.75, 0]} geometry={DEMO_PILLAR_GEO}>
                  <meshStandardMaterial
                    color="#10b981"
                    emissive="#10b981"
                    emissiveIntensity={0.7}
                    transparent
                    opacity={0.78}
                  />
                </mesh>
              </group>
            ))
          )}
        </>
      )}

      <OrbitControls
        makeDefault
        target={[0, 1.4, targetDist * 0.35]}
        minDistance={6}
        maxDistance={28}
        maxPolarAngle={Math.PI / 2.15}
      />
    </>
  );
}

export interface BossSkillPreview3DProps {
  skill: BossSkillDefinition;
  bosses: CreatureAssetDefinition[];
  /** Optional locked Boss (when opened inside AdminCreatureAssetsTab for a specific Boss) */
  lockedBoss?: CreatureAssetDefinition | null;
  animClipOverride?: string;
  className?: string;
}

export function BossSkillPreview3D({
  skill,
  bosses,
  lockedBoss = null,
  animClipOverride = '',
  className = 'h-72',
}: BossSkillPreview3DProps) {
  const bossList = useMemo(
    () => bosses.filter((c) => c.category === 'BOSS'),
    [bosses]
  );
  const [selectedBossId, setSelectedBossId] = useState<string>(
    lockedBoss?.id || bossList[0]?.id || ''
  );
  const [phase, setPhase] = useState<1 | 2>(1);
  const [targetDist, setTargetDist] = useState<number>(6.5);
  const [autoLoop, setAutoLoop] = useState<boolean>(true);
  const [playTrigger, setPlayTrigger] = useState<number>(1);
  const [stage, setStage] = useState<DemoSimVisualState['stage']>('IDLE');

  const activeBoss = useMemo(() => {
    if (lockedBoss) return lockedBoss;
    return bossList.find((b) => b.id === selectedBossId) || bossList[0] || null;
  }, [lockedBoss, bossList, selectedBossId]);

  const effectiveAnimClip =
    animClipOverride ||
    ((skill as BossSkillDefinition & { sourceClip?: string }).sourceClip ?? '');
  const bossAtk = activeBoss?.combat?.attack ?? 26;
  const eff = getEffectiveSkillParams(skill, phase, null);
  const estDamage = Math.round(bossAtk * (phase >= 2 ? activeBoss?.skills?.phase2AtkMult ?? 1.28 : 1.0) * eff.damageMult);

  const stageLabel =
    stage === 'TELEGRAPH'
      ? '1. Cảnh báo (Telegraph)'
      : stage === 'IMPACT'
        ? '2. Tung chiêu (Impact)'
        : stage === 'RECOVERY'
          ? '3. Hồi chiêu (Recovery)'
          : 'Sẵn sàng';

  const stageBadgeClass =
    stage === 'TELEGRAPH'
      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
      : stage === 'IMPACT'
        ? 'border-rose-400/60 bg-rose-500/25 text-rose-200'
        : stage === 'RECOVERY'
          ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
          : 'border-stone-700 bg-stone-900 text-stone-400';

  return (
    <div className="rounded-xl border border-stone-800 bg-stone-950/90 overflow-hidden space-y-2 p-2.5">
      {/* Top Bar: Boss Selector + Demo Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-[11px] font-bold text-stone-100 truncate">
            Demo 3D với Boss
          </span>
          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${stageBadgeClass}`}>
            {stageLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!lockedBoss && bossList.length > 0 && (
            <select
              value={activeBoss?.id || ''}
              onChange={(e) => setSelectedBossId(e.target.value)}
              className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-[10px] text-stone-200"
              title="Chọn model Boss 3D để chạy thử chiêu"
            >
              {bossList.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name.vi}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setPlayTrigger((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 px-2.5 py-1 text-[11px] font-bold transition"
          >
            <Play className="w-3 h-3 fill-current" />
            Chạy thử chiêu
          </button>

          <button
            type="button"
            onClick={() => setAutoLoop((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
              autoLoop
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-stone-700 bg-stone-900 text-stone-400'
            }`}
            title="Tự động lặp lại chiêu liên tục"
          >
            <Repeat className="w-3 h-3" />
            Lặp
          </button>
        </div>
      </div>

      {/* 3D Canvas Viewport */}
      <div className={`relative w-full rounded-lg overflow-hidden border border-stone-800 ${className}`}>
        <Canvas camera={{ position: [9, 10.5, 13], fov: 44 }} dpr={[1, 1.5]}>
          <BossSkillDemoScene
            modelUrl={activeBoss?.modelUrl || '/models/boss_guardian.glb'}
            bossScale={activeBoss?.transform?.defaultScale ?? 1.0}
            bossOffsetY={activeBoss?.transform?.offsetY ?? 0}
            bossRotYDeg={activeBoss?.transform?.rotationYDeg ?? 0}
            bossAttack={bossAtk}
            bossName={activeBoss?.name?.vi || 'Boss'}
            skill={skill}
            phase={phase}
            targetDist={targetDist}
            animClipOverride={effectiveAnimClip}
            playTrigger={playTrigger}
            autoLoop={autoLoop}
            onStageChange={setStage}
          />
        </Canvas>

        {/* Bottom-left live stats overlay */}
        <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-1.5 text-[10px]">
          <span className="rounded bg-stone-950/85 border border-stone-700/80 px-2 py-0.5 text-stone-200 font-mono">
            DMG ước tính: <strong className="text-rose-300">{estDamage}</strong>
          </span>
          <span className="rounded bg-stone-950/85 border border-stone-700/80 px-2 py-0.5 text-stone-200 font-mono">
            Telegraph: <strong className="text-amber-300">{eff.telegraphSec}s</strong>
          </span>
          <span className="rounded bg-stone-950/85 border border-stone-700/80 px-2 py-0.5 text-stone-200 font-mono">
            CD: <strong className="text-sky-300">{eff.cooldownSec}s</strong>
          </span>
        </div>

        <div className="absolute top-2 right-2 z-10">
          <ModelDownloadButtons
            modelUrl={activeBoss?.modelUrl || '/models/boss_guardian.glb'}
            filenameBase={activeBoss?.slug || 'boss_model'}
            compact
          />
        </div>

        <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-stone-950/80 px-1.5 py-0.5 text-[9px] text-stone-400">
          Kéo xoay 360° • Cuộn zoom
        </div>
      </div>

      {/* Simulation Controls: Phase 1/2 + Dummy Target Distance */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1">
          <span className="text-stone-400 font-semibold">Giai đoạn:</span>
          {([1, 2] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPhase(p)}
              className={`rounded-md border px-2 py-0.5 font-bold transition ${
                phase === p
                  ? p === 2
                    ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                    : 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                  : 'border-stone-800 bg-stone-900 text-stone-400'
              }`}
            >
              Phase {p}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <span className="text-stone-400 font-semibold">Cự ly mục tiêu:</span>
          {[
            { label: 'Gần (3.5m)', v: 3.5 },
            { label: 'Trung (6.5m)', v: 6.5 },
            { label: 'Xa (10.5m)', v: 10.5 },
          ].map((opt) => (
            <button
              key={opt.v}
              type="button"
              onClick={() => setTargetDist(opt.v)}
              className={`rounded-md border px-2 py-0.5 font-semibold transition ${
                targetDist === opt.v
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                  : 'border-stone-800 bg-stone-900 text-stone-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPlayTrigger((n) => n + 1)}
            className="rounded-md border border-stone-800 bg-stone-900 p-1 text-stone-400 hover:text-stone-200"
            title="Phát lại từ đầu"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
