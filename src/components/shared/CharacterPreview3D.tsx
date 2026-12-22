import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Play, Pause, RotateCcw, Sparkles, Crosshair } from 'lucide-react';
import {
  resolveFieldVfxStyle,
  resolveSkillVfxPreset,
  SKILL_EFFECT_TYPE_META,
  type CharacterSkillDefinition,
  type CharacterSkinVfxConfig,
  type SkinTransformConfig,
} from '../../../shared/characterTypes.mjs';
import { CharacterSkillVfx3D, SkillFieldVfx3D } from './CharacterSkillVfx3D';
import { CharacterSkinVfxRig } from './CharacterSkinVfxRig';

interface ErrorBoundaryState {
  hasError: boolean;
}
class PreviewErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center text-xs text-amber-300/80 bg-slate-950/90">
          Không thể tải bản xem trước 3D.
        </div>
      );
    }
    return this.props.children;
  }
}

function CharacterSceneMesh({
  modelUrl,
  transform,
  activeClip,
  playing,
  animSpeed,
  triggerId,
  onClipsLoaded,
  onProgress,
}: {
  modelUrl: string;
  transform?: Partial<SkinTransformConfig>;
  activeClip: string;
  playing: boolean;
  animSpeed: number;
  triggerId: number;
  onClipsLoaded?: (names: string[]) => void;
  onProgress?: (sec: number, dur: number) => void;
}) {
  const [loadedScene, setLoadedScene] = useState<THREE.Group | null>(null);
  const [clips, setClips] = useState<THREE.AnimationClip[]>([]);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionRef = useRef<THREE.AnimationAction | null>(null);
  const groupRef = useRef<THREE.Group>(null);
  const lastReportRef = useRef(0);

  useEffect(() => {
    if (!modelUrl) return;
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (cancelled) return;
        const cloned = cloneSkinned(gltf.scene) as THREE.Group;
        cloned.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
          // Hide empty damage-zone marker helper meshes if any
          if (/^(dmg_zone|damage_zone|hitbox)/i.test(obj.name)) {
            obj.visible = false;
          }
        });
        const nextClips = gltf.animations || [];
        setLoadedScene(cloned);
        setClips(nextClips);
        onClipsLoaded?.(nextClips.map((c) => c.name));
      },
      undefined,
      () => {
        if (!cancelled) {
          setLoadedScene(null);
          setClips([]);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [modelUrl]);

  useEffect(() => {
    if (!loadedScene) return;
    const mixer = new THREE.AnimationMixer(loadedScene);
    mixerRef.current = mixer;
    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(loadedScene);
      mixerRef.current = null;
      actionRef.current = null;
    };
  }, [loadedScene]);

  useEffect(() => {
    const mixer = mixerRef.current;
    if (!mixer || clips.length === 0) return;
    const found =
      clips.find((c) => c.name === activeClip) ||
      clips.find((c) => c.name.toLowerCase() === activeClip.toLowerCase()) ||
      clips.find((c) => c.name.toLowerCase() === 'idle') ||
      clips[0];
    if (!found) return;
    const prevAction = actionRef.current;
    const act = mixer.clipAction(found);
    act.reset();
    act.setLoop(THREE.LoopRepeat, Infinity);
    act.play();
    const isSkillClip = /^skill/i.test(found.name);
    if (prevAction && prevAction !== act) {
      prevAction.crossFadeTo(act, isSkillClip ? 0.08 : 0.14, false);
    } else {
      act.fadeIn(isSkillClip ? 0.06 : 0.12);
    }
    actionRef.current = act;
    onProgress?.(0, found.duration || 1);
  }, [clips, activeClip, triggerId]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const mixer = mixerRef.current;
    if (mixer && playing) {
      mixer.update(dt * Math.max(0.1, animSpeed));
    }
    const act = actionRef.current;
    if (act && onProgress) {
      const now = performance.now();
      if (now - lastReportRef.current > 60) {
        lastReportRef.current = now;
        const dur = act.getClip().duration || 1;
        onProgress(act.time % dur, dur);
      }
    }
  });

  const scale = transform?.scale ?? 1;
  const offsetY = transform?.offsetY ?? 0;
  const rotY = ((transform?.rotationYDeg ?? 0) * Math.PI) / 180;

  return (
    <group ref={groupRef} scale={[scale, scale, scale]} position={[0, offsetY, 0]} rotation={[0, rotY, 0]}>
      {loadedScene && <primitive object={loadedScene} />}
    </group>
  );
}

export interface CharacterPreview3DProps {
  modelUrl: string;
  transform?: Partial<SkinTransformConfig>;
  skills?: CharacterSkillDefinition[];
  language?: 'vi' | 'en';
  heightClass?: string;
  compact?: boolean;
  highlightSkillSlot?: number | null;
  topRightSlot?: ReactNode;
  skinVfx?: CharacterSkinVfxConfig | null;
}

export function CharacterPreview3D({
  modelUrl,
  transform,
  skills = [],
  language = 'vi',
  heightClass = 'h-72',
  compact = false,
  highlightSkillSlot = null,
  topRightSlot,
  skinVfx = null,
}: CharacterPreview3DProps) {
  const [clipNames, setClipNames] = useState<string[]>([]);
  const [activeClip, setActiveClip] = useState<string>('idle');
  const [activeSkill, setActiveSkill] = useState<CharacterSkillDefinition | null>(null);
  const [playing, setPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1);
  const [triggerId, setTriggerId] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (highlightSkillSlot != null) {
      const sk = skills.find((s) => s.slot === highlightSkillSlot) || null;
      if (sk) {
        setActiveSkill(sk);
        setActiveClip(sk.clip || `Skill_${sk.slot}`);
        setPlaying(true);
        setTriggerId((v) => v + 1);
      }
    }
  }, [highlightSkillSlot, skills]);

  const primaryZone = useMemo(() => activeSkill?.damageZones?.[0] || null, [activeSkill]);
  const activeVfxPreset = useMemo(
    () => (activeSkill ? resolveSkillVfxPreset(activeSkill) : null),
    [activeSkill]
  );

  const handleSelectClip = (clip: string) => {
    setActiveSkill(null);
    setActiveClip(clip);
    setPlaying(true);
    setTriggerId((v) => v + 1);
  };

  const handleTestSkill = (sk: CharacterSkillDefinition) => {
    setActiveSkill(sk);
    setActiveClip(sk.clip || `Skill_${sk.slot}`);
    setPlaying(true);
    setTriggerId((v) => v + 1);
  };

  return (
    <div className="flex flex-col gap-2 w-full">
      <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-amber-500/25 bg-gradient-to-b from-slate-900 via-slate-950 to-black`}>
        <PreviewErrorBoundary>
          <Canvas shadows camera={{ position: [0, 2.6, 5.4], fov: 38 }} dpr={[1, 1.5]}>
            <color attach="background" args={['#0b1120']} />
            <ambientLight intensity={0.75} />
            <directionalLight position={[4, 7, 5]} intensity={1.35} castShadow />
            <directionalLight position={[-4, 3, -4]} intensity={0.45} color="#7dd3fc" />
            <gridHelper args={[12, 12, '#334155', '#1e293b']} position={[0, 0.005, 0]} />
            <Suspense fallback={null}>
              <CharacterSceneMesh
                modelUrl={modelUrl}
                transform={transform}
                activeClip={activeClip}
                playing={playing}
                animSpeed={animSpeed}
                triggerId={triggerId}
                onClipsLoaded={setClipNames}
                onProgress={(t, d) => setProgress(d > 0 ? t / d : 0)}
              />
            </Suspense>
            {skinVfx && skinVfx.auraPreset !== 'NONE' && (
              <CharacterSkinVfxRig skinVfx={skinVfx} />
            )}
            {activeSkill && activeVfxPreset && (
              <CharacterSkillVfx3D
                preset={activeVfxPreset}
                colorHex={skinVfx?.skillTintHex || activeSkill.vfxColorHex}
                progress={progress}
                radius={primaryZone?.radius}
                length={primaryZone?.length}
                angleDeg={primaryZone?.angleDeg}
                offsetZ={primaryZone?.offsetZ}
                projectileCount={primaryZone?.projectileCount}
                renderProjectiles
              />
            )}
            {activeSkill &&
              Array.isArray(activeSkill.effects) &&
              activeSkill.effects
                .filter((eff) => eff.vfxEnabled !== false && (eff.durationSec > 0 || eff.effectType !== 'INSTANT_DAMAGE'))
                .map((eff) => {
                  const meta = SKILL_EFFECT_TYPE_META[eff.effectType];
                  return (
                    <group key={eff.id} position={[eff.offsetX || 0, 0.03, eff.offsetZ || 0]}>
                      <SkillFieldVfx3D
                        style={resolveFieldVfxStyle(eff)}
                        colorHex={eff.vfxColorHex || meta?.colorHex || activeSkill.vfxColorHex}
                        radius={Math.min(4.2, eff.radius || 3.0)}
                        previewLoop
                      />
                    </group>
                  );
                })}
            <ContactShadows position={[0, 0.01, 0]} opacity={0.55} scale={8} blur={2} far={3} />
            <OrbitControls makeDefault target={[0, 1.0, 0]} minDistance={2.2} maxDistance={11} maxPolarAngle={Math.PI * 0.49} />
          </Canvas>
        </PreviewErrorBoundary>

        {/* Top-left Active Clip / Skill Badge */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-amber-400/25 text-[11px] text-amber-200 backdrop-blur-sm">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span className="font-semibold">
            {activeSkill
              ? `[${activeSkill.slot}] ${language === 'en' ? activeSkill.name.en : activeSkill.name.vi}`
              : activeClip}
          </span>
          {activeSkill && (
            <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
              ⚡ {activeSkill.staminaCost}
            </span>
          )}
        </div>

        {/* Top-right Playback Controls */}
        <div className="absolute top-2 right-2 flex items-center gap-1">
          {topRightSlot}
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="p-1.5 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-amber-400"
            title={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setAnimSpeed((s) => (s === 1 ? 0.5 : s === 0.5 ? 1.5 : 1))}
            className="px-2 py-1 rounded-lg bg-slate-950/80 border border-slate-700 text-[10px] font-mono text-slate-200 hover:border-amber-400"
            title="Animation Speed"
          >
            {animSpeed}x
          </button>
          <button
            type="button"
            onClick={() => handleSelectClip('idle')}
            className="p-1.5 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-amber-400"
            title="Reset"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Skill Test Bar (4 Character Skills with Damage Zone Overlay) */}
      {skills.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {skills.map((sk) => {
            const isSelected = activeSkill?.slot === sk.slot;
            return (
              <button
                key={sk.slot}
                type="button"
                onClick={() => handleTestSkill(sk)}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-left transition text-[11px] ${
                  isSelected
                    ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                    : 'bg-slate-900/80 border-slate-700/80 text-slate-300 hover:border-amber-500/50'
                }`}
              >
                <span
                  className="w-5 h-5 shrink-0 rounded flex items-center justify-center font-bold text-[10px] text-slate-950"
                  style={{ backgroundColor: sk.vfxColorHex || '#f59e0b' }}
                >
                  {sk.slot}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold leading-tight">
                    {language === 'en' ? sk.name.en : sk.name.vi}
                  </div>
                  <div className="text-[9px] text-slate-400 flex items-center gap-1">
                    <Crosshair className="w-2.5 h-2.5" />
                    <span>{sk.damageZones?.[0]?.shape || 'CIRCLE'}</span>
                    <span>· ⚡{sk.staminaCost}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Raw Animation Clip Selector */}
      {!compact && clipNames.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {clipNames.map((cn) => (
            <button
              key={cn}
              type="button"
              onClick={() => handleSelectClip(cn)}
              className={`px-2 py-0.5 rounded text-[10px] font-mono border transition ${
                !activeSkill && activeClip === cn
                  ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                  : 'bg-slate-900/70 border-slate-700/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {cn}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
