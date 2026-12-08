import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AlertTriangle, Film, Pause, Play, RotateCw } from 'lucide-react';

export interface GlbInspectAnimation {
  name: string;
  durationSec: number;
}

export interface GlbInspectStats {
  meshCount: number;
  triangleCount: number;
  nodeNames: string[];
  animations?: GlbInspectAnimation[];
}

interface GlbPreview3DProps {
  url: string;
  scale: number;
  offsetY: number;
  rotationYDeg: number;
  label?: string;
  preferredClipName?: string;
  animSpeed?: number;
  onStats?: (stats: GlbInspectStats | null) => void;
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

function LoadedPreviewMesh({
  scene,
  clips,
  activeClipName,
  isPlaying,
  playbackSpeed,
  scale,
  offsetY,
  rotationYDeg,
  autoRotate,
}: {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
  activeClipName: string;
  isPlaying: boolean;
  playbackSpeed: number;
  scale: number;
  offsetY: number;
  rotationYDeg: number;
  autoRotate: boolean;
}) {
  const spinRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const rotYRad = (rotationYDeg * Math.PI) / 180;

  useEffect(() => {
    if (!clips || clips.length === 0 || !activeClipName) {
      mixerRef.current = null;
      return;
    }
    const clip = clips.find((c) => c.name === activeClipName);
    if (!clip) {
      mixerRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    mixerRef.current = mixer;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      mixerRef.current = null;
    };
  }, [scene, clips, activeClipName]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (spinRef.current && autoRotate) {
      spinRef.current.rotation.y += dt * 0.55;
    }
    if (mixerRef.current && isPlaying) {
      mixerRef.current.update(dt * playbackSpeed);
    }
  });

  useEffect(() => {
    if (spinRef.current) spinRef.current.rotation.y = 0;
  }, [scene]);

  return (
    <group ref={spinRef}>
      <group position={[0, offsetY, 0]} rotation={[0, rotYRad, 0]} scale={scale}>
        <primitive object={scene} />
      </group>
    </group>
  );
}

export function GlbPreview3D({
  url,
  scale,
  offsetY,
  rotationYDeg,
  label,
  preferredClipName,
  animSpeed = 1.0,
  onStats,
}: GlbPreview3DProps) {
  const [loadedScene, setLoadedScene] = useState<THREE.Object3D | null>(null);
  const [loadedClips, setLoadedClips] = useState<THREE.AnimationClip[]>([]);
  const [activeClipName, setActiveClipName] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(animSpeed);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [cameraDist, setCameraDist] = useState(4.2);

  useEffect(() => {
    setPlaybackSpeed(animSpeed);
  }, [animSpeed]);

  useEffect(() => {
    if (preferredClipName && loadedClips.some((c) => c.name === preferredClipName)) {
      setActiveClipName(preferredClipName);
    }
  }, [preferredClipName, loadedClips]);

  useEffect(() => {
    let cancelled = false;
    let currentScene: THREE.Object3D | null = null;
    setLoading(true);
    setError(null);

    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        currentScene = gltf.scene;
        let meshCount = 0;
        let triangleCount = 0;
        const nodeNames: string[] = [];

        gltf.scene.traverse((obj) => {
          if (obj.name && nodeNames.length < 40) nodeNames.push(obj.name);
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            meshCount += 1;
            const geo = m.geometry;
            if (geo) {
              if (geo.index) {
                triangleCount += Math.round(geo.index.count / 3);
              } else if (geo.attributes?.position) {
                triangleCount += Math.round(geo.attributes.position.count / 3);
              }
            }
          }
        });

        const clips = Array.isArray(gltf.animations) ? gltf.animations : [];
        const animStats: GlbInspectAnimation[] = clips.map((c, idx) => ({
          name: c.name || `Clip_${idx + 1}`,
          durationSec: Math.round((c.duration || 0) * 100) / 100,
        }));

        const box = new THREE.Box3().setFromObject(gltf.scene);
        const sphere = new THREE.Sphere();
        box.getBoundingSphere(sphere);
        const r = Math.max(0.8, Math.min(8, sphere.radius || 1.2));
        setCameraDist(Number((r * 2.6 + 1.2).toFixed(2)));

        setLoadedScene(gltf.scene);
        setLoadedClips(clips);
        if (clips.length > 0) {
          const pref = preferredClipName && clips.find((c) => c.name === preferredClipName);
          setActiveClipName(pref ? pref.name : clips[0].name);
        } else {
          setActiveClipName('');
        }
        setLoading(false);
        onStats?.({ meshCount, triangleCount, nodeNames, animations: animStats });
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setLoadedScene(null);
        setLoadedClips([]);
        setActiveClipName('');
        setLoading(false);
        setError(
          err instanceof Error
            ? `Không thể đọc model .glb: ${err.message}`
            : 'Không thể hiển thị model .glb này.'
        );
        onStats?.(null);
      }
    );

    return () => {
      cancelled = true;
      if (currentScene) disposeObject3D(currentScene);
    };
  }, [url, onStats]);

  const camPos = useMemo<[number, number, number]>(
    () => [cameraDist * 0.72, cameraDist * 0.62, cameraDist * 0.85],
    [cameraDist]
  );

  return (
    <div className="relative w-full h-64 sm:h-72 rounded-2xl overflow-hidden bg-gradient-to-b from-stone-900 via-[#1b1917] to-stone-950 border border-stone-700/90 shadow-inner">
      {/* Top Overlay Badge */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-2.5 py-1 rounded-lg bg-stone-950/85 border border-stone-700/80 text-[11px] font-bold text-amber-200 truncate max-w-[70%]">
          {label || 'Xem trước 3D'}
        </span>
        <button
          type="button"
          onClick={() => setAutoRotate((v) => !v)}
          className={`pointer-events-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
            autoRotate
              ? 'bg-amber-500/25 border-amber-400/70 text-amber-200'
              : 'bg-stone-950/80 border-stone-700 text-stone-400'
          }`}
        >
          <RotateCw className={`w-3 h-3 ${autoRotate ? 'animate-spin' : ''}`} />
          Xoay
        </button>
      </div>

      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-stone-950/60 text-xs font-semibold text-amber-200">
          Đang tải model 3D...
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-4 text-center bg-stone-950/85 text-xs text-rose-300 gap-2">
          <AlertTriangle className="w-6 h-6 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <Canvas camera={{ position: camPos, fov: 42 }} dpr={[1, 1.5]}>
        <color attach="background" args={['#141210']} />
        <ambientLight intensity={0.85} />
        <hemisphereLight args={['#fff5dc', '#334155', 0.75]} />
        <directionalLight position={[6, 10, 6]} intensity={1.35} />
        <directionalLight position={[-5, 4, -5]} intensity={0.45} color="#93c5fd" />

        <gridHelper args={[10, 10, '#78716c', '#292524']} position={[0, 0, 0]} />

        {loadedScene && (
          <LoadedPreviewMesh
            scene={loadedScene}
            clips={loadedClips}
            activeClipName={activeClipName}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            scale={scale}
            offsetY={offsetY}
            rotationYDeg={rotationYDeg}
            autoRotate={autoRotate}
          />
        )}

        <OrbitControls enableDamping dampingFactor={0.08} target={[0, 0.8, 0]} />
      </Canvas>

      {/* Bottom Bar: Animation Controls (when clips exist) or Hint */}
      {loadedClips.length > 0 ? (
        <div className="absolute bottom-2 left-2.5 right-2.5 z-10 flex flex-wrap items-center gap-1.5 rounded-xl bg-stone-950/90 border border-stone-700/80 px-2 py-1.5">
          <Film className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <select
            value={activeClipName}
            onChange={(e) => setActiveClipName(e.target.value)}
            className="flex-1 min-w-[110px] rounded-md bg-stone-900 border border-stone-700 px-1.5 py-0.5 text-[11px] text-amber-100 outline-none"
          >
            {loadedClips.map((c, idx) => (
              <option key={`${c.name}-${idx}`} value={c.name}>
                {c.name} ({c.duration.toFixed(2)}s)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/30"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {isPlaying ? 'Tạm dừng' : 'Chạy'}
          </button>
          <select
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
            className="rounded-md bg-stone-900 border border-stone-700 px-1 py-0.5 text-[10px] text-stone-200 outline-none"
            title="Tốc độ phát animation"
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1.0×</option>
            <option value={1.5}>1.5×</option>
            <option value={2}>2.0×</option>
          </select>
        </div>
      ) : (
        <div className="absolute bottom-2 left-2.5 z-10 text-[10px] text-stone-400 pointer-events-none">
          Kéo chuột để xoay 360° • Cuộn để phóng to/thu nhỏ
        </div>
      )}
    </div>
  );
}
