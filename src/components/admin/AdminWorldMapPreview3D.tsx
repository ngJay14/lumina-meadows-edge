import { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  CloudSnow,
  Compass,
  Crown,
  Eye,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  RefreshCw,
  Skull,
  Sun,
  Trees,
  X,
} from 'lucide-react';
import {
  computeBossArenaSpecs,
  computeWorldBridges,
  mulberry32,
  sampleRiverPolyline,
  signedDistanceToRegion,
  WorldRegionConfig,
  WorldRegionsConfig,
} from '../../../shared/worldRegions.mjs';
import { MapAssetDefinition } from '../../../shared/mapAssetTypes.mjs';
import { CreatureAssetDefinition } from '../../../shared/creatureAssetTypes.mjs';
import { WeatherPresetDefinition } from '../../../shared/weatherTypes.mjs';
import {
  DynamicMapAssetInstance,
  generateDynamicMapAssetsForWorld,
} from '../../data/dynamicMapAssets';
import { bakeWorldBiomeAssets } from '../../utils/biomeTextureBaker';
import { WeatherPreviewRenderer } from '../canvas/WeatherSystem3D';

interface AdminWorldMapPreview3DProps {
  draft: WorldRegionsConfig;
  mapAssets: MapAssetDefinition[];
  creatureAssets: CreatureAssetDefinition[];
  weatherPresets: WeatherPresetDefinition[];
  initialRegionId?: string;
  onClose: () => void;
}

class PreviewErrorBoundary extends Component<
  { fallback?: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback?: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback ?? null;
    return this.props.children;
  }
}

interface ExtractedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
}

function extractParts(source: THREE.Object3D): ExtractedPart[] {
  const parts: ExtractedPart[] = [];
  source.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(source.matrixWorld).invert();
  source.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const localMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
    parts.push({ geometry: mesh.geometry, material: mesh.material, localMatrix });
  });
  return parts;
}

function InstancedPreviewAsset({
  asset,
  instances,
}: {
  asset: MapAssetDefinition;
  instances: DynamicMapAssetInstance[];
}) {
  const gltf = useGLTF(asset.modelUrl || asset.defaultModelPath);
  const parts = useMemo(() => extractParts(gltf.scene), [gltf.scene]);
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  useEffect(() => {
    if (instances.length === 0 || parts.length === 0) return;
    const dummy = new THREE.Object3D();
    const composed = new THREE.Matrix4();
    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const imesh = meshRefs.current[pIdx];
      if (!imesh) continue;
      const localMat = parts[pIdx].localMatrix;
      for (let i = 0; i < instances.length; i++) {
        const inst = instances[i];
        dummy.position.set(inst.x, inst.y, inst.z);
        dummy.rotation.set(0, inst.rotationY, 0);
        dummy.scale.set(inst.scale, inst.scale, inst.scale);
        dummy.updateMatrix();
        composed.multiplyMatrices(dummy.matrix, localMat);
        imesh.setMatrixAt(i, composed);
      }
      imesh.count = instances.length;
      imesh.instanceMatrix.needsUpdate = true;
    }
  }, [parts, instances]);

  if (instances.length === 0 || parts.length === 0) return null;
  return (
    <group>
      {parts.map((part, idx) => (
        <instancedMesh
          key={`${asset.id}-${idx}-${instances.length}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material, instances.length]}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

function PreviewGroundAndWater({
  draft,
  halfSize,
  showWater,
}: {
  draft: WorldRegionsConfig;
  halfSize: number;
  showWater: boolean;
}) {
  const baked = useMemo(() => bakeWorldBiomeAssets(draft, halfSize, 512), [draft, halfSize]);
  const bridges = useMemo(() => computeWorldBridges(draft), [draft]);

  useEffect(() => {
    return () => {
      baked.colorTexture?.dispose?.();
    };
  }, [baked]);

  const riverGeos = useMemo(() => {
    if (!showWater) return [];
    return (draft.waterways?.rivers || []).map((river) => {
      const poly = sampleRiverPolyline(river.points, 12);
      const positions: number[] = [];
      const indices: number[] = [];
      const hw = (river.width || 10) * 0.5;
      for (let i = 0; i < poly.length; i++) {
        const curr = poly[i];
        const prev = poly[Math.max(0, i - 1)];
        const next = poly[Math.min(poly.length - 1, i + 1)];
        let tx = next[0] - prev[0];
        let tz = next[1] - prev[1];
        const l = Math.hypot(tx, tz) || 1;
        tx /= l;
        tz /= l;
        const nx = -tz;
        const nz = tx;
        positions.push(curr[0] - nx * hw, 0.14, curr[1] - nz * hw);
        positions.push(curr[0] + nx * hw, 0.14, curr[1] + nz * hw);
        if (i < poly.length - 1) {
          const b = i * 2;
          indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return { id: river.id, geo, color: river.color || '#2b6cb0' };
    });
  }, [draft.waterways?.rivers, showWater]);

  useEffect(() => {
    return () => {
      for (const r of riverGeos) r.geo.dispose();
    };
  }, [riverGeos]);

  return (
    <group>
      {/* Pre-baked Biome Ground Plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[halfSize * 2, halfSize * 2]} />
        <meshStandardMaterial
          map={baked.colorTexture}
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>

      {/* Rivers */}
      {showWater &&
        riverGeos.map((r) => (
          <mesh key={r.id} geometry={r.geo}>
            <meshStandardMaterial color={r.color} roughness={0.22} metalness={0.12} transparent opacity={0.88} />
          </mesh>
        ))}

      {/* Lakes */}
      {showWater &&
        (draft.waterways?.lakes || []).map((lk) => (
          <mesh
            key={lk.id}
            position={[lk.x, 0.13, lk.z]}
            rotation={[-Math.PI / 2, 0, -((lk.rotationDeg || 0) * Math.PI) / 180]}
            scale={[lk.radiusX, lk.radiusZ, 1]}
          >
            <circleGeometry args={[1, 32]} />
            <meshStandardMaterial color={lk.color || '#2b6cb0'} roughness={0.2} metalness={0.12} transparent opacity={0.88} />
          </mesh>
        ))}

      {/* Bridges */}
      {showWater &&
        bridges.map((br) => (
          <mesh
            key={br.id}
            position={[br.x, 0.45, br.z]}
            rotation={[0, -br.angle, 0]}
          >
            <boxGeometry args={[br.width, 0.35, br.length]} />
            <meshStandardMaterial color="#8a5a36" roughness={0.85} />
          </mesh>
        ))}
    </group>
  );
}

function BossModelMarker({
  modelUrl,
  scale,
}: {
  modelUrl: string;
  scale: number;
}) {
  const gltf = useGLTF(modelUrl);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  return <primitive object={cloned} scale={scale} />;
}

function FreeFlyOrbitRig({
  flyTarget,
  cameraFocusRef,
  onClearFlyTarget,
}: {
  flyTarget: { x: number; z: number; dist: number; seq: number } | null;
  cameraFocusRef: React.MutableRefObject<THREE.Vector3>;
  onClearFlyTarget: () => void;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const desiredTargetRef = useRef(new THREE.Vector3());
  const desiredCamRef = useRef(new THREE.Vector3());
  const flyingRef = useRef(false);

  useEffect(() => {
    if (!flyTarget) return;
    desiredTargetRef.current.set(flyTarget.x, 0, flyTarget.z);
    desiredCamRef.current.set(
      flyTarget.x,
      Math.max(18, flyTarget.dist * 0.72),
      flyTarget.z + Math.max(24, flyTarget.dist * 0.85)
    );
    flyingRef.current = true;
  }, [flyTarget?.seq]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
      keysRef.current[e.code] = true;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        flyingRef.current = false;
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const ctrl = controlsRef.current;
    if (!ctrl) return;

    if (flyingRef.current) {
      const alpha = 1 - Math.exp(-5.5 * dt);
      ctrl.target.lerp(desiredTargetRef.current, alpha);
      camera.position.lerp(desiredCamRef.current, alpha);
      if (
        ctrl.target.distanceTo(desiredTargetRef.current) < 0.8 &&
        camera.position.distanceTo(desiredCamRef.current) < 1.5
      ) {
        flyingRef.current = false;
        onClearFlyTarget();
      }
    } else {
      const keys = keysRef.current;
      const moveF = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      const moveR = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      const moveY = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
      if (moveF !== 0 || moveR !== 0 || moveY !== 0) {
        const boost = keys.ShiftLeft || keys.ShiftRight ? 2.8 : 1.0;
        const speed = Math.max(38, camera.position.y * 1.15) * boost * dt;
        camera.getWorldDirection(forwardRef.current);
        forwardRef.current.y = 0;
        if (forwardRef.current.lengthSq() > 1e-4) forwardRef.current.normalize();
        rightRef.current.crossVectors(forwardRef.current, camera.up).normalize();

        const dx = (forwardRef.current.x * moveF + rightRef.current.x * moveR) * speed;
        const dz = (forwardRef.current.z * moveF + rightRef.current.z * moveR) * speed;
        const dy = moveY * speed * 0.7;

        ctrl.target.x += dx;
        ctrl.target.z += dz;
        camera.position.x += dx;
        camera.position.z += dz;
        camera.position.y = Math.max(6, Math.min(460, camera.position.y + dy));
      }
    }

    cameraFocusRef.current.copy(ctrl.target);
    ctrl.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI * 0.47}
      minDistance={8}
      maxDistance={520}
    />
  );
}

export function AdminWorldMapPreview3D({
  draft,
  mapAssets,
  creatureAssets,
  weatherPresets,
  initialRegionId,
  onClose,
}: AdminWorldMapPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraFocusRef = useRef(new THREE.Vector3(0, 0, 0));

  const [previewSeed, setPreviewSeed] = useState(1337);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isNightPreview, setIsNightPreview] = useState(false);
  const [showAssets, setShowAssets] = useState(true);
  const [showMobs, setShowMobs] = useState(true);
  const [showBosses, setShowBosses] = useState(true);
  const [showBorders, setShowBorders] = useState(true);
  const [showWater, setShowWater] = useState(true);
  const [showWeather, setShowWeather] = useState(true);
  const [showDrawer, setShowDrawer] = useState(true);
  const [weatherOverrideId, setWeatherOverrideId] = useState<string>('AUTO_SELECTED');
  const [focusedRegionId, setFocusedRegionId] = useState<string>(initialRegionId || draft.regions[0]?.id || '');

  const initReg = draft.regions.find((r) => r.id === initialRegionId) || draft.regions[0];
  const [flyTarget, setFlyTarget] = useState<{ x: number; z: number; dist: number; seq: number } | null>(() =>
    initReg ? { x: initReg.centerX, z: initReg.centerZ, dist: 140, seq: 1 } : { x: 0, z: 0, dist: 280, seq: 1 }
  );

  const halfSize = draft.worldBounds.soloHalfSize || 360;

  const mapAssetsById = useMemo(() => {
    const m: Record<string, MapAssetDefinition> = {};
    for (const a of mapAssets) m[a.id] = a;
    return m;
  }, [mapAssets]);

  const creaturesById = useMemo(() => {
    const m: Record<string, CreatureAssetDefinition> = {};
    for (const c of creatureAssets) m[c.id] = c;
    return m;
  }, [creatureAssets]);

  // Compute all procedural & fixed dynamic map assets across the entire draft map
  const allAssetInstances = useMemo(
    () => generateDynamicMapAssetsForWorld(draft, mapAssetsById, previewSeed, halfSize),
    [draft, mapAssetsById, previewSeed, halfSize]
  );

  const instancesByAssetId = useMemo(() => {
    const grouped: Record<string, DynamicMapAssetInstance[]> = {};
    for (const inst of allAssetInstances) {
      if (!grouped[inst.assetId]) grouped[inst.assetId] = [];
      grouped[inst.assetId].push(inst);
    }
    return grouped;
  }, [allAssetInstances]);

  // Compute all Boss Arenas
  const bossArenas = useMemo(
    () =>
      computeBossArenaSpecs(draft, {
        mode: 'SOLO',
        playerCount: 1,
        halfSize,
        tutorialMode: false,
      }),
    [draft, halfSize]
  );

  // Compute representative Mob Spawn markers per region deterministically
  const mobMarkers = useMemo(() => {
    const out: Array<{
      key: string;
      regionId: string;
      creatureId: string;
      name: string;
      color: string;
      x: number;
      z: number;
      count: number;
    }> = [];
    for (const reg of draft.regions) {
      if (!reg.enabled || !Array.isArray(reg.mobSpawns)) continue;
      for (let idx = 0; idx < reg.mobSpawns.length; idx++) {
        const rule = reg.mobSpawns[idx];
        if (!rule.enabled) continue;
        const creature = creaturesById[rule.creatureId];
        const count = Math.max(1, Math.min(20, Math.round(rule.targetCount || 3)));
        const rng = mulberry32((previewSeed ^ (idx * 7919) ^ reg.centerX) >>> 0);
        const radius = Math.min(reg.width, reg.height) * 0.34;
        for (let m = 0; m < Math.min(count, 8); m++) {
          const ang = (m / Math.max(1, Math.min(count, 8))) * Math.PI * 2 + rng() * 0.7;
          const dist = radius * (0.2 + rng() * 0.75);
          const x = reg.centerX + Math.cos(ang) * dist;
          const z = reg.centerZ + Math.sin(ang) * dist;
          if (signedDistanceToRegion(x, z, reg) > 2) continue;
          out.push({
            key: `${reg.id}_${rule.id}_${m}`,
            regionId: reg.id,
            creatureId: rule.creatureId,
            name: creature?.name?.vi || rule.creatureId,
            color: creature?.vfx?.telegraphColor || '#f43f5e',
            x,
            z,
            count,
          });
        }
      }
    }
    return out;
  }, [draft.regions, creaturesById, previewSeed]);

  // Summary counts per region for the Inspector Drawer
  const regionStats = useMemo(() => {
    const byRegion: Record<string, { assets: number; mobRules: number; mobTotal: number; bosses: number }> = {};
    for (const r of draft.regions) {
      const mobRules = (r.mobSpawns || []).filter((m) => m.enabled);
      byRegion[r.id] = {
        assets: 0,
        mobRules: mobRules.length,
        mobTotal: mobRules.reduce((acc, m) => acc + (m.targetCount || 0), 0),
        bosses: bossArenas.filter((b) => b.regionId === r.id).length,
      };
    }
    for (const inst of allAssetInstances) {
      if (byRegion[inst.regionId]) byRegion[inst.regionId].assets += 1;
    }
    return byRegion;
  }, [draft.regions, allAssetInstances, bossArenas]);

  const activeWeatherPreset = useMemo(() => {
    if (!showWeather) return null;
    if (weatherOverrideId !== 'AUTO_SELECTED') {
      return weatherPresets.find((w) => w.id === weatherOverrideId) || null;
    }
    const reg = draft.regions.find((r) => r.id === focusedRegionId);
    const wid = reg?.weather?.defaultWeatherId || 'weather_clear';
    return weatherPresets.find((w) => w.id === wid) || null;
  }, [showWeather, weatherOverrideId, focusedRegionId, draft.regions, weatherPresets]);

  const jumpTo = (x: number, z: number, dist = 115, regionId?: string) => {
    if (regionId) setFocusedRegionId(regionId);
    setFlyTarget((prev) => ({ x, z, dist, seq: (prev?.seq || 0) + 1 }));
  };

  const toggleBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fallback gracefully if fullscreen API is restricted
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) onClose();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[95] bg-stone-950 flex flex-col select-none"
    >
      {/* Top Floating Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-stone-950/92 border-b border-stone-800 backdrop-blur-md z-20">
        <div className="flex items-center gap-2.5">
          <div className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-extrabold flex items-center gap-1.5">
            <Compass className="w-4 h-4" />
            3D Map Preview Toàn Bản Đồ ({halfSize * 2}×{halfSize * 2}m)
          </div>
          <span className="hidden lg:inline text-[11px] text-stone-400">
            Kéo chuột: Xoay / Pan • Cuộn: Zoom • <b className="text-stone-200">WASD</b>: Bay ngang • <b className="text-stone-200">Q/E</b>: Độ cao • <b className="text-stone-200">Shift</b>: Bay nhanh
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Layer toggles */}
          <button
            type="button"
            onClick={() => setShowAssets((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
              showAssets ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200' : 'bg-stone-900 border-stone-700 text-stone-400'
            }`}
          >
            <Trees className="w-3.5 h-3.5" />
            Assets ({allAssetInstances.length})
          </button>
          <button
            type="button"
            onClick={() => setShowMobs((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
              showMobs ? 'bg-rose-500/20 border-rose-400/50 text-rose-200' : 'bg-stone-900 border-stone-700 text-stone-400'
            }`}
          >
            <Skull className="w-3.5 h-3.5" />
            Mobs ({mobMarkers.length})
          </button>
          <button
            type="button"
            onClick={() => setShowBosses((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
              showBosses ? 'bg-amber-500/20 border-amber-400/50 text-amber-200' : 'bg-stone-900 border-stone-700 text-stone-400'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            Bosses ({bossArenas.length})
          </button>
          <button
            type="button"
            onClick={() => setShowBorders((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
              showBorders ? 'bg-sky-500/20 border-sky-400/50 text-sky-200' : 'bg-stone-900 border-stone-700 text-stone-400'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Vùng
          </button>
          <button
            type="button"
            onClick={() => setShowWater((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
              showWater ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200' : 'bg-stone-900 border-stone-700 text-stone-400'
            }`}
          >
            Sông/Hồ
          </button>

          {/* Weather Selector */}
          <div className="inline-flex items-center gap-1 bg-stone-900 border border-stone-700 rounded-lg px-2 py-1">
            <CloudSnow className="w-3.5 h-3.5 text-sky-300" />
            <select
              value={showWeather ? weatherOverrideId : 'OFF'}
              onChange={(e) => {
                if (e.target.value === 'OFF') {
                  setShowWeather(false);
                } else {
                  setShowWeather(true);
                  setWeatherOverrideId(e.target.value);
                }
              }}
              className="bg-transparent text-[11px] font-bold text-stone-200 outline-none"
            >
              <option value="AUTO_SELECTED" className="bg-stone-900">Thời tiết vùng đang chọn</option>
              <option value="OFF" className="bg-stone-900">Tắt Thời tiết</option>
              {weatherPresets.map((w) => (
                <option key={w.id} value={w.id} className="bg-stone-900">
                  {w.name.vi}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setIsNightPreview((v) => !v)}
            className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-bold inline-flex items-center gap-1"
            title="Chuyển Ngày / Đêm"
          >
            {isNightPreview ? <Moon className="w-3.5 h-3.5 text-indigo-300" /> : <Sun className="w-3.5 h-3.5 text-amber-300" />}
            {isNightPreview ? 'Đêm' : 'Ngày'}
          </button>

          <button
            type="button"
            onClick={() => setPreviewSeed((s) => s + 17)}
            className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-bold inline-flex items-center gap-1"
            title="Đổi Seed rải ngẫu nhiên"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Seed #{previewSeed}
          </button>

          <button
            type="button"
            onClick={() => setShowDrawer((v) => !v)}
            className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-bold inline-flex items-center gap-1"
          >
            <Eye className="w-3.5 h-3.5" />
            Thống kê
          </button>

          <button
            type="button"
            onClick={() => void toggleBrowserFullscreen()}
            className="px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1"
            title="Toàn màn hình trình duyệt"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {isFullscreen ? 'Thu nhỏ' : 'Fullscreen'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            Đóng
          </button>
        </div>
      </div>

      {/* Main 3D Viewport + Quick Jump Bar + Stats Drawer */}
      <div className="relative flex-1 overflow-hidden">
        <Canvas
          dpr={[1, 1.5]}
          camera={{ fov: 46, near: 1, far: 1400, position: [0, 140, 180] }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
        >
          <color attach="background" args={[isNightPreview ? '#0a1024' : '#b7d8e8']} />
          <fog attach="fog" args={[isNightPreview ? '#0a1024' : '#b7d8e8', 220, 980]} />
          <ambientLight intensity={isNightPreview ? 0.35 : 0.72} />
          <hemisphereLight
            args={[isNightPreview ? '#334155' : '#fff5d6', isNightPreview ? '#0f172a' : '#3d5a35', isNightPreview ? 0.45 : 0.95]}
          />
          <directionalLight
            position={[120, 220, 110]}
            intensity={isNightPreview ? 0.55 : 1.45}
            color={isNightPreview ? '#93c5fd' : '#fff4d4'}
          />

          <FreeFlyOrbitRig
            flyTarget={flyTarget}
            cameraFocusRef={cameraFocusRef}
            onClearFlyTarget={() => setFlyTarget(null)}
          />

          <PreviewGroundAndWater draft={draft} halfSize={halfSize} showWater={showWater} />

          {/* All Spawned Map Assets (InstancedMesh per assetId) */}
          {showAssets &&
            Object.entries(instancesByAssetId).map(([assetId, list]) => {
              const asset = mapAssetsById[assetId];
              if (!asset || list.length === 0) return null;
              return (
                <PreviewErrorBoundary key={assetId}>
                  <Suspense fallback={null}>
                    <InstancedPreviewAsset asset={asset} instances={list} />
                  </Suspense>
                </PreviewErrorBoundary>
              );
            })}

          {/* Mob Distribution Markers */}
          {showMobs &&
            mobMarkers.map((m) => (
              <group key={m.key} position={[m.x, 0, m.z]}>
                <mesh position={[0, 1.1, 0]}>
                  <capsuleGeometry args={[0.55, 1.1, 4, 8]} />
                  <meshStandardMaterial color={m.color} emissive={m.color} emissiveIntensity={0.45} />
                </mesh>
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.16, 0]}>
                  <ringGeometry args={[1.4, 1.75, 16]} />
                  <meshBasicMaterial color={m.color} transparent opacity={0.65} side={THREE.DoubleSide} />
                </mesh>
              </group>
            ))}

          {/* Boss Arenas + 3D Boss Models */}
          {showBosses &&
            bossArenas.map((arena) => {
              const bossCreature = arena.creatureId ? creaturesById[arena.creatureId] : null;
              const bossUrl = bossCreature?.modelUrl || bossCreature?.defaultModelPath || '/models/boss_guardian.glb';
              const bossScale = bossCreature?.transform?.defaultScale || 1.3;
              return (
                <group key={arena.arenaId} position={[arena.center[0], 0, arena.center[1]]}>
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.22, 0]}>
                    <ringGeometry args={[arena.radius - 0.6, arena.radius + 0.5, 48]} />
                    <meshBasicMaterial color="#f59e0b" transparent opacity={0.85} side={THREE.DoubleSide} />
                  </mesh>
                  <PreviewErrorBoundary
                    fallback={
                      <mesh position={[0, 2.4, 0]}>
                        <coneGeometry args={[1.6, 4.8, 8]} />
                        <meshStandardMaterial color="#f43f5e" emissive="#f43f5e" emissiveIntensity={0.5} />
                      </mesh>
                    }
                  >
                    <Suspense fallback={null}>
                      <BossModelMarker modelUrl={bossUrl} scale={bossScale} />
                    </Suspense>
                  </PreviewErrorBoundary>
                  <Html position={[0, 6.8, 0]} center distanceFactor={95}>
                    <div className="px-2.5 py-1 rounded-lg bg-stone-950/90 border border-amber-400/70 text-amber-200 text-[11px] font-extrabold whitespace-nowrap shadow-xl pointer-events-none">
                      👑 {arena.customName || bossCreature?.name?.vi || arena.arenaId} (HP ×{(arena.hpMult ?? 1).toFixed(1)})
                    </div>
                  </Html>
                </group>
              );
            })}

          {/* Region Borders, Waypoints & Labels */}
          {showBorders &&
            draft.regions
              .filter((r) => r.enabled)
              .map((reg: WorldRegionConfig) => (
                <group key={reg.id}>
                  {/* Region Center Label */}
                  <Html position={[reg.centerX, 12, reg.centerZ]} center distanceFactor={160}>
                    <div
                      className="px-2.5 py-1 rounded-full bg-stone-950/85 border text-[11px] font-extrabold whitespace-nowrap shadow-lg pointer-events-none"
                      style={{ borderColor: reg.waypoint?.color || '#34d399', color: '#fff' }}
                    >
                      {reg.name.vi} <span className="text-stone-400 font-normal">Lv.{reg.levelMin}–{reg.levelMax}</span>
                    </div>
                  </Html>
                  {/* Region Ellipse Perimeter */}
                  <mesh
                    position={[reg.centerX, 0.2, reg.centerZ]}
                    rotation={[-Math.PI / 2, 0, -((reg.rotationDeg || 0) * Math.PI) / 180]}
                    scale={[reg.width * 0.5, reg.height * 0.5, 1]}
                  >
                    <ringGeometry args={[0.985, 1.0, 48]} />
                    <meshBasicMaterial
                      color={reg.waypoint?.color || '#ffffff'}
                      transparent
                      opacity={0.55}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  {/* Waypoint Pillar */}
                  {reg.waypoint && (
                    <mesh position={[reg.waypoint.x, 3.0, reg.waypoint.z]}>
                      <cylinderGeometry args={[0.45, 0.75, 6.0, 8]} />
                      <meshStandardMaterial
                        color={reg.waypoint.color || '#38bdf8'}
                        emissive={reg.waypoint.color || '#38bdf8'}
                        emissiveIntensity={0.8}
                      />
                    </mesh>
                  )}
                </group>
              ))}

          {/* Active Weather 3D Preview centered on camera focus */}
          {activeWeatherPreset && (
            <WeatherPreviewRenderer
              preset={activeWeatherPreset}
              quality="BALANCED"
              centerOverride={cameraFocusRef.current}
            />
          )}
        </Canvas>

        {/* Bottom-Left Quick Region Jump Pills */}
        <div className="absolute bottom-3 left-3 right-3 lg:right-80 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
          <button
            type="button"
            onClick={() => jumpTo(0, 0, halfSize * 1.1)}
            className="pointer-events-auto px-2.5 py-1 rounded-full bg-stone-950/90 hover:bg-stone-800 border border-stone-600 text-white text-[11px] font-bold shadow-lg inline-flex items-center gap-1"
          >
            <Navigation className="w-3 h-3 text-emerald-400" />
            Toàn Cảnh
          </button>
          {draft.regions
            .filter((r) => r.enabled)
            .map((reg) => (
              <button
                key={reg.id}
                type="button"
                onClick={() => jumpTo(reg.centerX, reg.centerZ, 115, reg.id)}
                className={`pointer-events-auto px-2.5 py-1 rounded-full border text-[11px] font-bold shadow-lg transition-colors ${
                  focusedRegionId === reg.id
                    ? 'bg-emerald-500/30 border-emerald-400 text-white'
                    : 'bg-stone-950/85 hover:bg-stone-800 border-stone-700 text-stone-200'
                }`}
              >
                {reg.name.vi}
              </button>
            ))}
        </div>

        {/* Right Collapsible Distribution Inspector Drawer */}
        {showDrawer && (
          <div className="absolute top-3 right-3 bottom-16 w-72 rounded-2xl bg-stone-950/92 border border-stone-800 backdrop-blur-md p-3 flex flex-col gap-2.5 overflow-y-auto z-10 shadow-2xl">
            <div className="text-xs font-extrabold text-white flex items-center justify-between border-b border-stone-800 pb-2">
              <span>Phân Bố Toàn Bản Đồ</span>
              <span className="text-[10px] text-emerald-300 font-mono">
                {allAssetInstances.length} props
              </span>
            </div>

            {draft.regions
              .filter((r) => r.enabled)
              .map((reg) => {
                const st = regionStats[reg.id] || { assets: 0, mobRules: 0, mobTotal: 0, bosses: 0 };
                const wPreset = weatherPresets.find((w) => w.id === reg.weather?.defaultWeatherId);
                return (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => jumpTo(reg.centerX, reg.centerZ, 105, reg.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                      focusedRegionId === reg.id
                        ? 'bg-emerald-500/15 border-emerald-400/50'
                        : 'bg-stone-900/70 border-stone-800 hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-white truncate">{reg.name.vi}</span>
                      <span className="text-[10px] text-stone-400 font-mono">
                        Lv.{reg.levelMin}-{reg.levelMax}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-200 font-semibold">
                        🌲 {st.assets} Assets
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-200 font-semibold">
                        💀 {st.mobTotal} Mobs
                      </span>
                      {st.bosses > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 font-semibold">
                          👑 {st.bosses} Boss
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[10px] text-sky-300 truncate">
                      ☁️ {wPreset?.name.vi || reg.weather?.defaultWeatherId || 'Quang Đãng'}{' '}
                      ({reg.weather?.mode === 'DYNAMIC_CYCLE' ? 'Chu kỳ động' : 'Cố định'})
                    </div>
                  </button>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}
