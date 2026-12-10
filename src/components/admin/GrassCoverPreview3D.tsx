import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Footprints, Pause, Play } from 'lucide-react';
import type { TerrainMaterial } from '../../../shared/terrainMaterials.mjs';
import {
  applyGrassCoverUniforms,
  createGrassShaderMaterial,
  createGrassTuftGeometry,
} from '../canvas/InteractiveGrass';
import { requestTerrainGlb } from '../../utils/terrainMaterialRuntime';

function buildPreviewPebbleGeo(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = Math.sin((i + 1) * 12.9898) * 43758.5453;
    const j = 0.85 + (k - Math.floor(k)) * 0.3;
    pos.setXYZ(i, pos.getX(i) * j, pos.getY(i) * j * 0.6, pos.getZ(i) * j);
  }
  geo.translate(0, 0.28, 0);
  geo.computeVertexNormals();
  return geo;
}

function normalizeGlbMesh(root: THREE.Object3D, mesh: THREE.Mesh, isGrass: boolean): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);
  geo.computeBoundingBox();
  if (isGrass) {
    const h = Math.max(0.01, geo.boundingBox!.max.y);
    const p = geo.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = 0.5;
      uv[i * 2 + 1] = Math.max(0, Math.min(1, p.getY(i) / h));
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return geo;
}

function GrassPatchScene({
  material,
  playing,
  simulateWalker,
}: {
  material: TerrainMaterial;
  playing: boolean;
  simulateWalker: boolean;
}) {
  const grassMeshRef = useRef<THREE.InstancedMesh>(null);
  const pebbleMeshRef = useRef<THREE.InstancedMesh>(null);
  const walkerRef = useRef<THREE.Mesh>(null);
  const timeRef = useRef(0);

  const defaultGrassGeo = useMemo(() => createGrassTuftGeometry(), []);
  const defaultPebbleGeo = useMemo(() => buildPreviewPebbleGeo(), []);
  const [customGeos, setCustomGeos] = useState<{
    grass: THREE.BufferGeometry | null;
    pebble: THREE.BufferGeometry | null;
  }>({ grass: null, pebble: null });

  useEffect(() => {
    const sha = material.blobSha256;
    if (!sha) {
      setCustomGeos({ grass: null, pebble: null });
      return;
    }
    let cancelled = false;
    let built: THREE.BufferGeometry[] = [];
    void requestTerrainGlb(sha).then((gltf) => {
      if (cancelled || !gltf) return;
      let gMesh: THREE.Mesh | null = null;
      let pMesh: THREE.Mesh | null = null;
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (/^grass_/i.test(o.name) && !gMesh) gMesh = m;
        else if (/^pebble_/i.test(o.name) && !pMesh) pMesh = m;
      });
      const g = gMesh ? normalizeGlbMesh(gltf.scene, gMesh, true) : null;
      const p = pMesh ? normalizeGlbMesh(gltf.scene, pMesh, false) : null;
      built = [g, p].filter((x): x is THREE.BufferGeometry => Boolean(x));
      setCustomGeos({ grass: g, pebble: p });
    });
    return () => {
      cancelled = true;
      built.forEach((g) => g.dispose());
    };
  }, [material.blobSha256]);

  const grassMat = useMemo(() => createGrassShaderMaterial(material), []);
  const pebbleMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, flatShading: true }),
    []
  );

  // Sync uniforms live whenever Admin drags any slider or color picker
  useEffect(() => {
    applyGrassCoverUniforms(grassMat, material);
  }, [grassMat, material]);

  useEffect(() => {
    return () => {
      defaultGrassGeo.dispose();
      defaultPebbleGeo.dispose();
      grassMat.dispose();
      pebbleMat.dispose();
    };
  }, [defaultGrassGeo, defaultPebbleGeo, grassMat, pebbleMat]);

  const p = material.params || {};
  const grassCount = Math.max(0, Math.min(90, Math.round(45 * (p.grassDensity ?? 1))));
  const pebbleCount = Math.max(0, Math.min(48, Math.round(24 * (p.pebbleDensity ?? 0.25))));

  useEffect(() => {
    const mesh = grassMeshRef.current;
    if (!mesh || grassCount === 0) return;
    const dummy = new THREE.Object3D();
    const gMin = p.grassScaleMin ?? 0.72;
    const gMax = Math.max(gMin, p.grassScaleMax ?? 1.3);
    const hMult = p.grassHeightMult ?? 1.0;
    const colors = new Float32Array(grassCount * 3);
    for (let i = 0; i < grassCount; i++) {
      const a = i * 2.3999632; // golden angle spiral for natural patch
      const r = Math.sqrt((i + 0.5) / Math.max(1, grassCount)) * 2.35;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h1 = Math.sin(i * 12.9898) * 43758.5453;
      const f1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 78.233 + 3.1) * 43758.5453;
      const f2 = h2 - Math.floor(h2);
      const s = gMin + f1 * (gMax - gMin);
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, f2 * Math.PI * 2, 0);
      dummy.scale.set(s, s * hMult * (0.88 + f2 * 0.28), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const j = 0.88 + f1 * 0.24;
      colors[i * 3] = j;
      colors[i * 3 + 1] = j;
      colors[i * 3 + 2] = j;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.instanceColor.needsUpdate = true;
  }, [grassCount, p.grassScaleMin, p.grassScaleMax, p.grassHeightMult, customGeos.grass]);

  useEffect(() => {
    const mesh = pebbleMeshRef.current;
    if (!mesh || pebbleCount === 0) return;
    const dummy = new THREE.Object3D();
    const pMin = p.pebbleScaleMin ?? 0.07;
    const pMax = Math.max(pMin, p.pebbleScaleMax ?? 0.19);
    const col = new THREE.Color(material.accentColor || '#8a8f86');
    const colors = new Float32Array(pebbleCount * 3);
    for (let i = 0; i < pebbleCount; i++) {
      const a = i * 2.3999632 + 1.1;
      const r = Math.sqrt((i + 0.3) / Math.max(1, pebbleCount)) * 2.4;
      const h1 = Math.sin(i * 45.164 + 7) * 43758.5453;
      const f1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 19.123 + 2) * 43758.5453;
      const f2 = h2 - Math.floor(h2);
      const s = pMin + f1 * (pMax - pMin);
      dummy.position.set(Math.cos(a) * r, -0.01, Math.sin(a) * r);
      dummy.rotation.set((f1 - 0.5) * 0.25, f2 * Math.PI * 2, (f2 - 0.5) * 0.25);
      dummy.scale.set(s * 1.4, s, s * 1.2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const j = 0.8 + f1 * 0.4;
      colors[i * 3] = col.r * j;
      colors[i * 3 + 1] = col.g * j;
      colors[i * 3 + 2] = col.b * j;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.instanceColor.needsUpdate = true;
  }, [pebbleCount, p.pebbleScaleMin, p.pebbleScaleMax, material.accentColor, customGeos.pebble]);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (playing) timeRef.current += dt;
    const t = timeRef.current;
    grassMat.uniforms.uTime.value = t;
    if (simulateWalker) {
      const wx = Math.sin(t * 1.15) * 1.85;
      const wz = Math.cos(t * 0.72) * 1.25;
      (grassMat.uniforms.uPlayerPos.value as THREE.Vector3).set(wx, 0, wz);
      if (walkerRef.current) {
        walkerRef.current.visible = true;
        walkerRef.current.position.set(wx, 0.35, wz);
      }
    } else {
      (grassMat.uniforms.uPlayerPos.value as THREE.Vector3).set(9999, 0, 9999);
      if (walkerRef.current) walkerRef.current.visible = false;
    }
  });

  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[4, 7, 4]} intensity={1.15} color="#fff6e0" />
      {/* Ground disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
        <circleGeometry args={[3.0, 36]} />
        <meshStandardMaterial color="#3b4d32" roughness={0.96} />
      </mesh>
      <gridHelper args={[6, 6, '#576b4c', '#2c3827']} position={[0, 0.001, 0]} />

      {grassCount > 0 && (
        <instancedMesh
          key={`g-${grassCount}-${customGeos.grass ? 'c' : 'd'}`}
          ref={grassMeshRef}
          args={[customGeos.grass || defaultGrassGeo, grassMat, grassCount]}
        />
      )}
      {pebbleCount > 0 && (
        <instancedMesh
          key={`p-${pebbleCount}-${customGeos.pebble ? 'c' : 'd'}`}
          ref={pebbleMeshRef}
          args={[customGeos.pebble || defaultPebbleGeo, pebbleMat, pebbleCount]}
        />
      )}

      {/* Dummy walker orb to preview playerBendRadius & playerBendStrength */}
      <mesh ref={walkerRef} visible={simulateWalker} position={[0, 0.35, 0]}>
        <sphereGeometry args={[0.28, 16, 16]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.5} />
      </mesh>

      <OrbitControls
        enablePan={false}
        minDistance={2.2}
        maxDistance={7.5}
        maxPolarAngle={Math.PI * 0.47}
        target={[0, 0.35, 0]}
      />
    </>
  );
}

export function GrassCoverPreview3D({ material }: { material: TerrainMaterial }) {
  const [playing, setPlaying] = useState(true);
  const [simulateWalker, setSimulateWalker] = useState(true);

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-xl border border-lime-500/35 bg-gradient-to-b from-slate-900 to-stone-950">
      <Canvas camera={{ position: [2.8, 2.1, 3.2], fov: 42 }} dpr={[1, 1.5]}>
        <GrassPatchScene material={material} playing={playing} simulateWalker={simulateWalker} />
      </Canvas>
      <div className="absolute top-2 left-2 flex items-center gap-1.5 rounded-lg bg-stone-950/85 border border-stone-700/80 px-2 py-1 text-[10px] font-semibold text-lime-200">
        <span>Demo 3D Cỏ Đung Đưa</span>
        <span className="text-stone-400">• {material.params?.swayPreset || 'BREEZE'}</span>
      </div>
      <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSimulateWalker((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
            simulateWalker
              ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
              : 'border-stone-700 bg-stone-900/90 text-stone-300 hover:bg-stone-800'
          }`}
        >
          <Footprints className="h-3 w-3" />
          {simulateWalker ? 'Đang thử rẽ cỏ' : 'Thử rẽ cỏ'}
        </button>
        <button
          type="button"
          onClick={() => setPlaying((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-900/90 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:bg-stone-800"
        >
          {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {playing ? 'Tạm dừng' : 'Chạy gió'}
        </button>
      </div>
    </div>
  );
}
