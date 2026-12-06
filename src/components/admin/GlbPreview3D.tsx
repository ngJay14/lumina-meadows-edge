import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { createConfiguredGltfLoader } from '../../utils/gltfLoaders';
import { disposeThreeObject, registerWebGLContextLossHandler } from '../../utils/modelCache';

export interface GlbInspectStats {
  meshCount: number;
  triangleCount: number;
  nodeNames: string[];
  animations?: { name: string; durationSec: number }[];
}

interface GlbPreview3DProps {
  url: string;
  scale: number;
  offsetY: number;
  rotationYDeg: number;
  label?: string;
  activeClipName?: string | null;
  onStats?: (stats: GlbInspectStats | null) => void;
}

function PreviewContextGuard() {
  const gl = useThree((s) => s.gl);
  useEffect(() => registerWebGLContextLossHandler(gl.domElement), [gl]);
  return null;
}

function LoadedPreviewMesh({
  scene,
  animations,
  activeClipName,
  scale,
  offsetY,
  rotationYDeg,
  autoRotate,
}: {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  activeClipName?: string | null;
  scale: number;
  offsetY: number;
  rotationYDeg: number;
  autoRotate: boolean;
}) {
  const spinRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const rotYRad = (rotationYDeg * Math.PI) / 180;

  useEffect(() => {
    if (spinRef.current) spinRef.current.rotation.y = 0;
  }, [scene]);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(scene);
    mixerRef.current = mixer;

    const clip = activeClipName
      ? animations.find((a) => a.name === activeClipName) || animations[0]
      : animations[0];
    if (clip) {
      const action = mixer.clipAction(clip);
      action.reset().play();
    }

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      mixerRef.current = null;
    };
  }, [scene, animations, activeClipName]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    mixerRef.current?.update(dt);
    if (spinRef.current && autoRotate) {
      spinRef.current.rotation.y += dt * 0.55;
    }
  });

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
  activeClipName,
  onStats,
}: GlbPreview3DProps) {
  const [loadedScene, setLoadedScene] = useState<THREE.Object3D | null>(null);
  const [loadedAnims, setLoadedAnims] = useState<THREE.AnimationClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [cameraDist, setCameraDist] = useState(4.2);

  useEffect(() => {
    let cancelled = false;
    let currentScene: THREE.Object3D | null = null;
    setLoading(true);
    setError(null);

    const loader = createConfiguredGltfLoader();
    loader.load(
      url,
      (gltf) => {
        if (cancelled) {
          disposeThreeObject(gltf.scene);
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

        const box = new THREE.Box3().setFromObject(gltf.scene);
        const sphere = new THREE.Sphere();
        box.getBoundingSphere(sphere);
        const r = Math.max(0.8, Math.min(8, sphere.radius || 1.2));
        setCameraDist(Number((r * 2.6 + 1.2).toFixed(2)));

        const anims = gltf.animations || [];
        setLoadedScene(gltf.scene);
        setLoadedAnims(anims);
        setLoading(false);
        onStats?.({
          meshCount,
          triangleCount,
          nodeNames,
          animations: anims.map((a) => ({
            name: a.name,
            durationSec: Math.round(a.duration * 1000) / 1000,
          })),
        });
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setLoadedScene(null);
        setLoadedAnims([]);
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
      if (currentScene) disposeThreeObject(currentScene);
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
        <span className="px-2.5 py-1 rounded-lg bg-stone-950/85 border border-stone-700/80 text-[11px] font-bold text-amber-200 truncate max-w-[75%]">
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
        <PreviewContextGuard />
        <color attach="background" args={['#141210']} />
        <ambientLight intensity={0.85} />
        <hemisphereLight args={['#fff5dc', '#334155', 0.75]} />
        <directionalLight position={[6, 10, 6]} intensity={1.35} />
        <directionalLight position={[-5, 4, -5]} intensity={0.45} color="#93c5fd" />

        <gridHelper args={[10, 10, '#78716c', '#292524']} position={[0, 0, 0]} />

        {loadedScene && (
          <LoadedPreviewMesh
            scene={loadedScene}
            animations={loadedAnims}
            activeClipName={activeClipName}
            scale={scale}
            offsetY={offsetY}
            rotationYDeg={rotationYDeg}
            autoRotate={autoRotate}
          />
        )}

        <OrbitControls enableDamping dampingFactor={0.08} target={[0, 0.8, 0]} />
      </Canvas>

      <div className="absolute bottom-2 left-2.5 z-10 text-[10px] text-stone-400 pointer-events-none">
        Kéo chuột để xoay 360° • Cuộn để phóng to/thu nhỏ
      </div>
    </div>
  );
}
