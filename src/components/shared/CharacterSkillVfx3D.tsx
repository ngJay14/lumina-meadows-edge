import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SkillFieldVfxStyle, SkillVfxPreset } from '../../../shared/characterTypes.mjs';
import {
  createEnergyBeamMaterial,
  createFresnelDomeMaterial,
  createPolarVortexDiscGeometry,
  createRuneSigilMaterial,
  createSlashRibbonGeometry,
  createSlashRibbonMaterial,
  createVortexGroundMaterial,
  getSharedVfxTextures,
} from '../../vfx/vfxAtlas';

// =============================================================================
// SHARED MODULE-LEVEL GEOMETRIES (Zero per-cast / per-frame GPU allocations)
// =============================================================================
const SLASH_RIBBON_WIDE_GEO = createSlashRibbonGeometry(1.0, Math.PI * 0.92, 0.46, 26);
const SLASH_RIBBON_WHIRL_GEO = createSlashRibbonGeometry(1.0, Math.PI * 1.42, 0.44, 34);
const SLASH_RIBBON_TWIN_GEO = createSlashRibbonGeometry(1.0, Math.PI * 0.68, 0.34, 20);
const POLAR_VORTEX_GEO = createPolarVortexDiscGeometry(0.06, 1.0, 36);
const SIGIL_PLANE_GEO = new THREE.PlaneGeometry(2.0, 2.0);
const FRESNEL_DOME_GEO = new THREE.SphereGeometry(1.0, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
const FULL_SPHERE_GEO = new THREE.IcosahedronGeometry(0.24, 1);
const RIFT_ELLIPSE_GEO = new THREE.CylinderGeometry(0.18, 0.18, 2.6, 12, 1, true);
const BEAM_COLUMN_GEO = new THREE.CylinderGeometry(0.32, 0.62, 5.2, 16, 1, true);
const HOLY_SWORD_BLADE_GEO = new THREE.ConeGeometry(0.22, 2.8, 4);
const HOLY_SWORD_GUARD_GEO = new THREE.BoxGeometry(1.05, 0.12, 0.16);
const MACH_CONE_GEO = new THREE.ConeGeometry(0.55, 1.15, 14, 1, true);
const ARROW_LANCE_SHAFT_GEO = new THREE.CylinderGeometry(0.028, 0.036, 1.55, 6);
const ARROW_LANCE_HEAD_GEO = new THREE.ConeGeometry(0.085, 0.34, 4);
const ARROW_RAIN_SHAFT_GEO = new THREE.CylinderGeometry(0.022, 0.022, 1.35, 5);
const ARROW_RAIN_HEAD_GEO = new THREE.ConeGeometry(0.06, 0.24, 4);
const SHURIKEN_BLADE_GEO = new THREE.ConeGeometry(0.07, 0.3, 4);
const SHURIKEN_CORE_GEO = new THREE.OctahedronGeometry(0.09, 0);
const SHURIKEN_TRAIL_GEO = new THREE.ConeGeometry(0.075, 0.68, 6);
const ARCANE_HALO_GEO = new THREE.TorusGeometry(0.36, 0.038, 6, 20);
const ARCANE_TAIL_GEO = new THREE.ConeGeometry(0.15, 1.05, 7);
const ICE_SPIKE_GEO = new THREE.ConeGeometry(0.21, 1.65, 5);
const SPARK_GEO = new THREE.OctahedronGeometry(0.095, 0);
const SMOKE_PUFF_GEO = new THREE.DodecahedronGeometry(0.42, 1);
const SHADOW_SILHOUETTE_GEO = new THREE.CapsuleGeometry(0.24, 0.92, 4, 8);
const STREAK_LANCE_GEO = new THREE.ConeGeometry(0.36, 2.6, 10, 1, true);
const LEAF_SHARD_GEO = new THREE.OctahedronGeometry(0.11, 0);
const GLINT_CARD_GEO = new THREE.PlaneGeometry(0.75, 0.75);
const HEAL_PLUS_V_GEO = new THREE.BoxGeometry(0.085, 0.3, 0.085);
const HEAL_PLUS_H_GEO = new THREE.BoxGeometry(0.3, 0.085, 0.085);
const FLAME_CONE_GEO = new THREE.ConeGeometry(0.22, 1.05, 5);

const STEEL_MAT = new THREE.MeshStandardMaterial({
  color: '#e2e8f0',
  metalness: 0.88,
  roughness: 0.2,
});

const SLOTS_4 = [0, 1, 2, 3];
const SLOTS_6 = [0, 1, 2, 3, 4, 5];
const SLOTS_8 = [0, 1, 2, 3, 4, 5, 6, 7];
const SLOTS_10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export interface CharacterSkillVfx3DProps {
  preset: Exclude<SkillVfxPreset, 'AUTO' | 'NONE'>;
  colorHex: string;
  /** Controlled progress 0..1 (for Preview); if omitted, computes from createdAt..expiresAt */
  progress?: number;
  createdAt?: number;
  expiresAt?: number;
  radius?: number;
  length?: number;
  angleDeg?: number;
  offsetZ?: number;
  projectileCount?: number;
  /** True in Admin/Locker preview so projectiles visibly fly out; false in live world where ProjectileManager flies them */
  renderProjectiles?: boolean;
}

/**
 * AAA Stylized 3D Character Skill VFX Renderer (16 completely distinct, class-authentic presets).
 * Built on zero-allocation custom GLSL shaders (calligraphy slash ribbons, curl-flowmap vortexes,
 * Fresnel energy domes, SDF geometric sigils, Mach shock-cones, shadow afterimages, arrow volleys).
 */
export const CharacterSkillVfx3D = memo(function CharacterSkillVfx3D({
  preset,
  colorHex,
  progress: controlledProgress,
  createdAt = 0,
  expiresAt = 1,
  radius = 3.2,
  length = 6.0,
  angleDeg = 45,
  offsetZ = 0,
  projectileCount = 3,
  renderProjectiles = false,
}: CharacterSkillVfx3DProps) {
  const rootRef = useRef<THREE.Group>(null);
  const subRefs = useRef<(THREE.Object3D | null)[]>([]);
  const spinRefs = useRef<(THREE.Object3D | null)[]>([]);
  const matRefs = useRef<(THREE.Material | null)[]>([]);
  const elapsedRef = useRef(0);

  const color = useMemo(() => colorHex || '#38bdf8', [colorHex]);
  const secondaryColor = useMemo(() => {
    const c = new THREE.Color(color);
    c.offsetHSL(0.07, 0.1, 0.18);
    return `#${c.getHexString()}`;
  }, [color]);

  const projCount = Math.max(1, Math.min(7, Math.round(projectileCount || 3)));
  const projIndices = useMemo(() => Array.from({ length: projCount }, (_, i) => i), [projCount]);

  // Preset-specific shader materials (disposed cleanly on unmount/change)
  const shaders = useMemo(() => {
    const suite = getSharedVfxTextures();
    const slashA = createSlashRibbonMaterial(color, { additive: true, streakScale: 2.5 });
    const slashB = createSlashRibbonMaterial(secondaryColor, { additive: true, streakScale: 3.2 });
    const darkSlash = createSlashRibbonMaterial(color, { additive: false, streakScale: 3.4 });
    const vortex = createVortexGroundMaterial(color, { swirl: 2.8, spin: 1.8, additive: true });
    const vortexRing = createVortexGroundMaterial(color, { swirl: 1.6, spin: 1.4, additive: true, ringMode: true });
    const dome = createFresnelDomeMaterial(color);
    const sigil6 = createRuneSigilMaterial(color, 6);
    const sigil4 = createRuneSigilMaterial(color, 4);
    const sigil5 = createRuneSigilMaterial(color, 5);
    const beam = createEnergyBeamMaterial(color);
    const glintMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      map: suite.glint,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    return { slashA, slashB, darkSlash, vortex, vortexRing, dome, sigil6, sigil4, sigil5, beam, glintMat };
  }, [color, secondaryColor]);

  useEffect(() => {
    return () => {
      Object.values(shaders).forEach((m) => m.dispose());
    };
  }, [shaders]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    elapsedRef.current += dt;
    const t = elapsedRef.current;

    let p = 0;
    if (typeof controlledProgress === 'number') {
      p = Math.max(0, Math.min(1, controlledProgress));
    } else {
      const dur = Math.max(120, expiresAt - createdAt);
      p = Math.max(0, Math.min(1, (Date.now() - createdAt) / dur));
    }

    // 5-beat timing curve: crisp anticipation (0..0.14) -> climax punch (0.14..0.55) -> cooling aftermath (0.55..1.0)
    const easeOut = 1 - Math.pow(1 - p, 3);
    const climax = p < 0.14 ? p / 0.14 : Math.max(0, 1 - Math.pow((p - 0.14) / 0.86, 1.55));
    const impactPop = p < 0.2 ? Math.pow(p / 0.2, 2) : Math.max(0, 1 - (p - 0.2) / 0.8);

    // Sync shared shader uniforms (zero allocations)
    shaders.slashA.uniforms.uTime.value = t;
    shaders.slashA.uniforms.uProgress.value = Math.max(0, (p - 0.35) / 0.65);
    shaders.slashA.uniforms.uOpacity.value = Math.min(1, climax * 1.15);

    shaders.slashB.uniforms.uTime.value = t * 1.25;
    shaders.slashB.uniforms.uProgress.value = Math.max(0, (p - 0.3) / 0.7);
    shaders.slashB.uniforms.uOpacity.value = Math.min(1, climax * 1.05);

    shaders.darkSlash.uniforms.uTime.value = t * 1.4;
    shaders.darkSlash.uniforms.uProgress.value = Math.max(0, (p - 0.4) / 0.6);
    shaders.darkSlash.uniforms.uOpacity.value = Math.min(0.92, climax * 1.0);

    shaders.vortex.uniforms.uTime.value = t;
    shaders.vortex.uniforms.uDissolve.value = Math.max(0, (p - 0.48) / 0.52);
    shaders.vortex.uniforms.uOpacity.value = climax * 0.92;

    shaders.vortexRing.uniforms.uTime.value = t;
    shaders.vortexRing.uniforms.uDissolve.value = Math.max(0, (p - 0.42) / 0.58);
    shaders.vortexRing.uniforms.uOpacity.value = climax * 0.96;

    shaders.dome.uniforms.uTime.value = t;
    shaders.dome.uniforms.uOpacity.value = climax * 0.95;

    shaders.sigil6.uniforms.uTime.value = t;
    shaders.sigil6.uniforms.uOpacity.value = climax * 0.95;

    shaders.sigil4.uniforms.uTime.value = t * 1.1;
    shaders.sigil4.uniforms.uOpacity.value = climax * 0.95;

    shaders.sigil5.uniforms.uTime.value = t * 1.3;
    shaders.sigil5.uniforms.uOpacity.value = climax * 0.95;

    shaders.beam.uniforms.uTime.value = t;
    shaders.beam.uniforms.uOpacity.value = climax * 0.95;

    shaders.glintMat.opacity = Math.max(0.01, impactPop * 0.98);

    for (let i = 0; i < matRefs.current.length; i++) {
      const m = matRefs.current[i];
      if (m && 'opacity' in m) {
        (m as THREE.MeshBasicMaterial).opacity = Math.max(0.02, climax * 0.9);
      }
    }

    // =========================================================================
    // SWORDSMAN 1: BLADE_DASH — Aerodynamic wind-lance spear cone + twin ribbons
    // =========================================================================
    if (preset === 'BLADE_DASH') {
      const dashLen = Math.min(5.6, Math.max(2.8, length * 0.72));
      const cone = subRefs.current[0];
      if (cone) {
        cone.position.set(0, 1.0, 0.6 + easeOut * dashLen * 0.78);
        cone.rotation.set(Math.PI / 2, t * 8, 0);
        const w = 0.8 + Math.sin(p * Math.PI) * 0.65;
        cone.scale.set(w, 0.9 + easeOut * 0.8, w);
      }
      const arc = subRefs.current[1];
      if (arc) {
        arc.position.set(0, 1.05, 0.7 + easeOut * dashLen * 0.68);
        arc.rotation.set(0.28, -0.5 + easeOut * 1.6, -0.32);
        const s = 1.2 + easeOut * 0.85;
        arc.scale.set(s, s, s);
      }
      const wake = subRefs.current[2];
      if (wake) {
        wake.position.set(0, 0.16, 0.35 + easeOut * dashLen * 0.45);
        wake.scale.set(1.15, 1, 1.8 + easeOut * 2.2);
      }
      for (let i = 0; i < 6; i++) {
        const sp = subRefs.current[3 + i];
        if (!sp) continue;
        const side = i % 2 === 0 ? 1 : -1;
        sp.position.set(
          side * (0.35 + (i * 0.14) + easeOut * 0.6),
          0.4 + (i % 3) * 0.38,
          0.2 + easeOut * dashLen * (0.4 + (i % 3) * 0.22)
        );
        sp.scale.set(0.7, 0.7, 2.2 * (1 - p * 0.5));
      }
      return;
    }

    // =========================================================================
    // SWORDSMAN 2: BLADE_WHIRLWIND — Dual-tier helical slash ribbons + ground scorch vortex
    // =========================================================================
    if (preset === 'BLADE_WHIRLWIND') {
      const r = Math.max(1.8, Math.min(4.2, radius * 0.86));
      const r1 = subRefs.current[0];
      const r2 = subRefs.current[1];
      const ground = subRefs.current[2];
      if (r1) {
        r1.position.set(0, 0.92 + p * 0.25, 0);
        r1.rotation.set(0.14, p * Math.PI * 5.4, 0.12);
        const s = r * (0.58 + easeOut * 0.52);
        r1.scale.set(s, 1.15, s);
      }
      if (r2) {
        r2.position.set(0, 1.38 - p * 0.18, 0);
        r2.rotation.set(-0.22, -p * Math.PI * 4.6 + 2.1, -0.15);
        const s = r * (0.45 + easeOut * 0.48);
        r2.scale.set(s, 1.0, s);
      }
      if (ground) {
        ground.position.set(0, 0.16, 0);
        const s = r * (0.4 + easeOut * 0.75);
        ground.scale.set(s, 1, s);
      }
      for (let i = 0; i < 8; i++) {
        const sp = subRefs.current[3 + i];
        if (!sp) continue;
        const ang = (i / 8) * Math.PI * 2 + p * Math.PI * 4.2;
        const sr = r * (0.48 + easeOut * 0.58);
        sp.position.set(Math.cos(ang) * sr, 0.28 + p * 1.9 + (i % 2) * 0.32, Math.sin(ang) * sr);
        sp.rotation.set(t * 7, ang, t * 5);
        const sc = (0.75 + Math.sin(p * Math.PI) * 0.65);
        sp.scale.set(sc, sc * 1.8, sc);
      }
      return;
    }

    // =========================================================================
    // SWORDSMAN 3: CRESCENT_WAVE — Twin carved energy crescent arcs + ground fissure sparks
    // =========================================================================
    if (preset === 'CRESCENT_WAVE') {
      const dist = Math.min(6.8, Math.max(3.6, radius));
      const flyP = Math.max(0, Math.min(1, (p - 0.1) / 0.85));
      const outer = subRefs.current[0];
      const inner = subRefs.current[1];
      if (outer) {
        outer.position.set(0, 1.05, 0.55 + flyP * dist);
        outer.rotation.set(0.18, 0, 0);
        const s = 1.1 + flyP * 1.25;
        outer.scale.set(s * 1.35, 1.2, s * 0.95);
      }
      if (inner) {
        inner.position.set(0, 1.08, 0.78 + flyP * dist);
        inner.rotation.set(-0.22, 0, 0);
        const s = 0.85 + flyP * 1.0;
        inner.scale.set(s * 1.25, 1.0, s * 0.85);
      }
      for (let i = 0; i < 6; i++) {
        const sp = subRefs.current[2 + i];
        if (!sp) continue;
        const spread = ((i - 2.5) / 2.5) * 1.65;
        sp.position.set(
          spread * (0.6 + flyP * 0.95),
          0.22 + Math.sin(p * Math.PI + i) * 0.65,
          0.4 + flyP * dist * 0.92
        );
        sp.rotation.set(t * 8, i, t * 6);
      }
      return;
    }

    // =========================================================================
    // SWORDSMAN 4: HOLY_SLAM — Celestial descending sword + beam + 4-fold sanctuary sigil
    // =========================================================================
    if (preset === 'HOLY_SLAM') {
      const zOff = Math.min(2.2, Math.max(0, offsetZ));
      const r = Math.max(2.2, Math.min(4.5, radius * 0.85));
      const dropP = Math.min(1, p * 2.5);
      const sword = subRefs.current[0];
      const beam = subRefs.current[1];
      const sigil = subRefs.current[2];
      const ring = subRefs.current[3];
      if (sword) {
        const yDrop = THREE.MathUtils.lerp(5.2, 1.2, dropP * dropP);
        sword.position.set(0, yDrop, zOff);
        const sc = 0.85 + Math.sin(Math.min(1, p * 1.8) * Math.PI) * 0.35;
        sword.scale.set(sc, sc, sc);
      }
      if (beam) {
        beam.position.set(0, 2.5, zOff);
        const w = p < 0.25 ? 0.35 + p * 3.5 : 1.25 * (1 - (p - 0.25) * 0.45);
        beam.scale.set(w, 1.0, w);
      }
      if (sigil) {
        sigil.position.set(0, 0.18, zOff);
        const s = r * (0.35 + easeOut * 0.82);
        sigil.scale.set(s, s, 1);
      }
      if (ring) {
        ring.position.set(0, 0.22, zOff);
        const s = r * (0.25 + easeOut * 1.05);
        ring.scale.set(s, 1, s);
      }
      for (let i = 0; i < 8; i++) {
        const sh = subRefs.current[4 + i];
        if (!sh) continue;
        const ang = (i / 8) * Math.PI * 2;
        const dist = 0.45 + easeOut * r * 0.85;
        sh.position.set(
          Math.cos(ang) * dist,
          0.22 + Math.sin(Math.min(1, Math.max(0, (p - 0.16) / 0.84)) * Math.PI) * 2.1,
          zOff + Math.sin(ang) * dist
        );
        sh.rotation.set(t * 5 + i, ang, t * 4);
      }
      return;
    }

    // =========================================================================
    // ROGUE 1: SHADOW_LUNGE — 3 Phantom afterimage silhouettes + crimson X-cut at target
    // =========================================================================
    if (preset === 'SHADOW_LUNGE') {
      const dashLen = Math.min(5.8, Math.max(2.8, length * 0.72));
      for (let i = 0; i < 4; i++) {
        const ghost = subRefs.current[i];
        if (!ghost) continue;
        const frac = i / 3;
        const gZ = -0.3 + frac * dashLen * Math.min(1, p * 1.9);
        ghost.position.set(Math.sin(i * 2.1) * 0.18, 0.95, gZ);
        ghost.rotation.set(0.24, 0, (i % 2 === 0 ? 1 : -1) * 0.12);
        const gs = (0.75 + frac * 0.28) * Math.max(0.01, 1 - Math.max(0, p - 0.25 - frac * 0.12) * 1.4);
        ghost.scale.set(gs, gs, gs);
      }
      const x1 = subRefs.current[4];
      const x2 = subRefs.current[5];
      const cutP = Math.max(0, Math.min(1, (p - 0.18) / 0.65));
      if (x1) {
        x1.position.set(0, 1.05, dashLen * 0.85);
        x1.rotation.set(0.68, 0, 0.78);
        const s = 0.55 + cutP * 1.35;
        x1.scale.set(s, 1, s);
      }
      if (x2) {
        x2.position.set(0, 1.05, dashLen * 0.85);
        x2.rotation.set(-0.68, 0, -0.78);
        const s = 0.55 + cutP * 1.35;
        x2.scale.set(s, 1, s);
      }
      return;
    }

    // =========================================================================
    // ROGUE 2: SHURIKEN_FAN — Muzzle fan arc + spinning metallic 4-blade shurikens with ink trails
    // =========================================================================
    if (preset === 'SHURIKEN_FAN') {
      const spreadRad = ((angleDeg || 52) * Math.PI) / 180;
      const travelDist = Math.min(7.8, Math.max(3.8, length * 0.58));
      const muzzleArc = subRefs.current[projCount];
      if (muzzleArc) {
        muzzleArc.position.set(0, 1.05, 0.45);
        const s = 0.8 + easeOut * 1.25;
        muzzleArc.scale.set(s, 1, s);
      }
      for (let i = 0; i < projCount; i++) {
        const node = subRefs.current[i];
        const spin = spinRefs.current[i];
        if (!node) continue;
        const frac = projCount === 1 ? 0 : i / (projCount - 1) - 0.5;
        const yaw = frac * spreadRad;
        const flyP = Math.max(0, Math.min(1, (p - 0.12) / 0.8));
        const d = renderProjectiles ? 0.6 + flyP * travelDist : 0.45 + flyP * 1.75;
        node.visible = flyP > 0.01 && flyP < 0.98;
        node.position.set(Math.sin(yaw) * d, 1.05, Math.cos(yaw) * d);
        node.rotation.set(0, yaw, 0);
        if (spin) spin.rotation.y += dt * 36;
      }
      return;
    }

    // =========================================================================
    // ROGUE 3: TWIN_FLURRY — 4 Rapid crisscrossing calligraphy X-slashes + crimson sparks
    // =========================================================================
    if (preset === 'TWIN_FLURRY') {
      const angles: [number, number, number][] = [
        [0.62, 0.25, 0.72],
        [-0.58, -0.25, -0.75],
        [0.35, -0.45, -0.42],
        [-0.38, 0.45, 0.48],
      ];
      for (let i = 0; i < 4; i++) {
        const sl = subRefs.current[i];
        if (!sl) continue;
        const localP = Math.max(0, Math.min(1, (p - i * 0.12) / 0.55));
        sl.visible = localP > 0.01 && localP < 0.99;
        const [rx, ry, rz] = angles[i];
        sl.position.set((i % 2 === 0 ? -0.25 : 0.25), 0.95 + (i % 2) * 0.22, 0.9 + localP * 1.15);
        sl.rotation.set(rx, ry + (i % 2 === 0 ? -0.8 + localP * 2.1 : 0.8 - localP * 2.1), rz);
        const s = 0.85 + localP * 1.15;
        sl.scale.set(s, 1, s);
      }
      for (let i = 0; i < 6; i++) {
        const sp = subRefs.current[4 + i];
        if (!sp) continue;
        const ang = ((i - 2.5) / 2.6) * 1.15;
        const d = 0.8 + easeOut * 2.8;
        sp.position.set(Math.sin(ang) * d, 0.82 + Math.sin(p * Math.PI * 2 + i) * 0.5, Math.cos(ang) * d);
        sp.rotation.set(t * 14, i, t * 9);
      }
      return;
    }

    // =========================================================================
    // ROGUE 4: SHADOW_VEIL — Eclipse dark vortex + billowing violet smoke dome
    // =========================================================================
    if (preset === 'SHADOW_VEIL') {
      const r = Math.max(2.0, Math.min(4.2, radius * 0.82));
      const baseVortex = subRefs.current[8];
      if (baseVortex) {
        baseVortex.position.set(0, 0.16, 0);
        const s = r * (0.4 + easeOut * 0.82);
        baseVortex.scale.set(s, 1, s);
      }
      for (let i = 0; i < 8; i++) {
        const puff = subRefs.current[i];
        if (!puff) continue;
        const ang = (i / 8) * Math.PI * 2 + p * 2.4;
        const d = 0.5 + easeOut * r * 0.85;
        puff.position.set(
          Math.cos(ang) * d,
          0.42 + Math.sin(p * Math.PI + i * 0.9) * 0.65 + p * 0.55,
          Math.sin(ang) * d
        );
        const s = 0.65 + easeOut * 1.25;
        puff.scale.set(s, s * 0.78, s);
        puff.rotation.set(t * 2.2, ang, t * 1.6);
      }
      return;
    }

    // =========================================================================
    // MAGE 1: ARCANE_BOLT — Vertical 6-fold cast sigil + orbiting polyhedra & spiraling tails
    // =========================================================================
    if (preset === 'ARCANE_BOLT') {
      const spreadRad = ((angleDeg || 26) * Math.PI) / 180;
      const travelDist = Math.min(8.5, Math.max(4.2, length * 0.55));
      const castSigil = subRefs.current[projCount];
      if (castSigil) {
        castSigil.position.set(0, 1.2, 0.85);
        const s = 0.35 + Math.sin(Math.min(1, p * 1.5) * Math.PI) * 0.85;
        castSigil.scale.set(s, s, 1);
      }
      for (let i = 0; i < projCount; i++) {
        const node = subRefs.current[i];
        const spin = spinRefs.current[i];
        if (!node) continue;
        const frac = projCount === 1 ? 0 : i / (projCount - 1) - 0.5;
        const yaw = frac * spreadRad;
        const flyP = Math.max(0, Math.min(1, (p - 0.14) / 0.78));
        const d = renderProjectiles ? 0.85 + flyP * travelDist : 0.65 + flyP * 1.85;
        node.visible = flyP > 0.01 && flyP < 0.98;
        node.position.set(
          Math.sin(yaw) * d,
          1.2 + Math.sin(flyP * Math.PI * 3 + i * 1.5) * 0.14,
          Math.cos(yaw) * d
        );
        node.rotation.set(0, yaw, 0);
        const s = 0.75 + Math.sin(flyP * Math.PI) * 0.45;
        node.scale.set(s, s, s);
        if (spin) {
          spin.rotation.x += dt * 14;
          spin.rotation.z += dt * 11;
        }
      }
      return;
    }

    // =========================================================================
    // MAGE 2: ARCANE_NOVA — Expanding Fresnel refraction dome + hexagonal SDF sigil + bursts
    // =========================================================================
    if (preset === 'ARCANE_NOVA') {
      const r = Math.max(2.2, Math.min(4.8, radius * 0.86));
      const dome = subRefs.current[0];
      const sigil = subRefs.current[1];
      const ring = subRefs.current[2];
      if (dome) {
        dome.position.set(0, 0.12, 0);
        const s = 0.35 + easeOut * r * 0.92;
        dome.scale.set(s, s * 0.72, s);
      }
      if (sigil) {
        sigil.position.set(0, 0.18, 0);
        const s = r * (0.45 + easeOut * 0.75);
        sigil.scale.set(s, s, 1);
      }
      if (ring) {
        ring.position.set(0, 0.22, 0);
        const s = r * (0.3 + easeOut * 1.05);
        ring.scale.set(s, 1, s);
      }
      for (let i = 0; i < 8; i++) {
        const sp = subRefs.current[3 + i];
        if (!sp) continue;
        const ang = (i / 8) * Math.PI * 2 + p * 1.6;
        const d = 0.4 + easeOut * r * 1.05;
        sp.position.set(Math.cos(ang) * d, 0.85 + Math.sin(p * Math.PI + i) * 0.65, Math.sin(ang) * d);
        sp.rotation.set(t * 9, ang, t * 7);
      }
      return;
    }

    // =========================================================================
    // MAGE 3: FROST_TEMPEST — Erupting asymmetric crystal spire crown + frost cracks + snow swirl
    // =========================================================================
    if (preset === 'FROST_TEMPEST') {
      const zOff = renderProjectiles ? Math.min(2.6, Math.max(1.2, offsetZ * 0.55)) : offsetZ;
      const r = Math.max(2.0, Math.min(4.0, radius * 0.82));
      const floorCrack = subRefs.current[8];
      const swirl = subRefs.current[9];
      if (floorCrack) {
        floorCrack.position.set(0, 0.16, zOff);
        const s = r * (0.35 + easeOut * 0.85);
        floorCrack.scale.set(s, 1, s);
      }
      if (swirl) {
        swirl.position.set(0, 1.35 + p * 0.85, zOff);
        swirl.rotation.set(0.18, p * Math.PI * 5.2, -0.14);
        const s = 0.55 + easeOut * r * 0.88;
        swirl.scale.set(s, 1.2, s);
      }
      for (let i = 0; i < 8; i++) {
        const spike = subRefs.current[i];
        if (!spike) continue;
        const ang = (i / 8) * Math.PI * 2 + (i % 2) * 0.22;
        const dist = (i % 2 === 0 ? 0.48 : 0.92) * r * 0.78;
        const erupt = Math.sin(Math.min(1, p * 1.65) * Math.PI * 0.5);
        spike.position.set(Math.cos(ang) * dist, erupt * (i % 2 === 0 ? 0.72 : 0.52), zOff + Math.sin(ang) * dist);
        spike.rotation.set(
          (i % 2 === 0 ? 0.22 : -0.28) * Math.cos(ang),
          ang,
          (i % 2 === 0 ? -0.22 : 0.28) * Math.sin(ang)
        );
        const h = 0.2 + erupt * (i % 2 === 0 ? 1.35 : 0.95);
        spike.scale.set(0.95, h, 0.95);
      }
      return;
    }

    // =========================================================================
    // MAGE 4: BLINK_SURGE — Vertical dimensional space-time rift tear + implosion star burst
    // =========================================================================
    if (preset === 'BLINK_SURGE') {
      const zOff = Math.min(2.0, Math.max(0, offsetZ * 0.45));
      const r = Math.max(1.8, Math.min(3.8, radius * 0.78));
      const rift = subRefs.current[0];
      const halo = subRefs.current[1];
      const glint = subRefs.current[2];
      if (rift) {
        rift.position.set(0, 1.35, zOff);
        const open = Math.sin(Math.min(1, p * 1.45) * Math.PI);
        rift.scale.set(0.25 + open * 1.4, 1.15 + open * 0.45, 0.14);
        rift.rotation.set(0, t * 1.2, 0.08);
      }
      if (halo) {
        halo.position.set(0, 1.25, zOff);
        // Implosion dip then expansion burst
        const sc = p < 0.28 ? 1.4 - p * 3.2 : 0.5 + (p - 0.28) * r * 1.25;
        halo.scale.set(Math.max(0.2, sc), Math.max(0.2, sc), 1);
      }
      if (glint) {
        glint.position.set(0, 1.3, zOff);
        const gs = 0.6 + impactPop * 3.2;
        glint.scale.set(gs, gs, 1);
        glint.rotation.set(0, 0, t * 2.5);
      }
      for (let i = 0; i < 6; i++) {
        const sp = subRefs.current[3 + i];
        if (!sp) continue;
        const ang = (i / 6) * Math.PI * 2 - p * 4.5;
        const d = p < 0.25 ? (1 - p * 3) * 1.6 : (p - 0.25) * r * 1.1;
        sp.position.set(Math.cos(ang) * Math.max(0.15, d), 0.75 + (i % 3) * 0.45, zOff + Math.sin(ang) * Math.max(0.15, d));
        sp.rotation.set(t * 8, ang, t * 6);
      }
      return;
    }

    // =========================================================================
    // RANGER 1: PIERCING_ARROW — High-velocity wind-lance arrows + twin Mach shock-cones
    // =========================================================================
    if (preset === 'PIERCING_ARROW') {
      const spreadRad = ((angleDeg || 18) * Math.PI) / 180;
      const travelDist = Math.min(9.5, Math.max(4.5, length * 0.58));
      const flyP = Math.max(0, Math.min(1, (p - 0.1) / 0.82));
      const mach1 = subRefs.current[projCount];
      const mach2 = subRefs.current[projCount + 1];
      if (mach1) {
        mach1.position.set(0, 1.05, 0.9 + flyP * 2.4);
        mach1.rotation.set(-Math.PI / 2, t * 6, 0);
        const s = 0.65 + easeOut * 1.15;
        mach1.scale.set(s, 0.9, s);
      }
      if (mach2) {
        mach2.position.set(0, 1.05, 1.7 + flyP * 4.0);
        mach2.rotation.set(-Math.PI / 2, -t * 7, 0);
        const s = 0.45 + easeOut * 0.95;
        mach2.scale.set(s, 1.1, s);
      }
      for (let i = 0; i < projCount; i++) {
        const node = subRefs.current[i];
        if (!node) continue;
        const frac = projCount === 1 ? 0 : i / (projCount - 1) - 0.5;
        const yaw = frac * spreadRad;
        const d = renderProjectiles ? 0.8 + flyP * travelDist : 0.65 + flyP * 2.1;
        node.visible = flyP > 0.01 && flyP < 0.98;
        node.position.set(Math.sin(yaw) * d, 1.05, Math.cos(yaw) * d);
        node.rotation.set(0, yaw, 0);
      }
      return;
    }

    // =========================================================================
    // RANGER 2: ARROW_RAIN — 10 Plunging emerald sky-arrows slamming into ground + shock disc
    // =========================================================================
    if (preset === 'ARROW_RAIN') {
      const zOff = renderProjectiles ? Math.min(2.8, Math.max(1.2, offsetZ * 0.52)) : offsetZ;
      const r = Math.max(2.0, Math.min(4.4, radius * 0.84));
      const zoneRing = subRefs.current[10];
      if (zoneRing) {
        zoneRing.position.set(0, 0.16, zOff);
        const s = r * (0.4 + easeOut * 0.82);
        zoneRing.scale.set(s, 1, s);
      }
      for (let i = 0; i < 10; i++) {
        const arr = subRefs.current[i];
        if (!arr) continue;
        const ang = i * 2.39996; // Golden angle distribution inside circle
        const radFrac = Math.sqrt((i + 0.5) / 10);
        const ax = Math.cos(ang) * r * 0.82 * radFrac;
        const az = zOff + Math.sin(ang) * r * 0.82 * radFrac;
        const startDelay = (i % 5) * 0.07;
        const fallP = Math.max(0, Math.min(1, (p - startDelay) / 0.42));
        arr.visible = p > startDelay;
        const yPos = fallP < 1 ? THREE.MathUtils.lerp(6.8, 0.62, fallP * fallP) : 0.62;
        arr.position.set(ax, yPos, az);
        arr.rotation.set(0.14, ang, -0.06);
      }
      return;
    }

    // =========================================================================
    // RANGER 3: WIND_VAULT — Sweeping emerald gale crescent + swirling wind/leaf ribbons under boots
    // =========================================================================
    if (preset === 'WIND_VAULT') {
      const r = Math.max(2.0, Math.min(4.5, radius * 0.82));
      const gale = subRefs.current[0];
      const footSwirl = subRefs.current[1];
      if (gale) {
        gale.position.set(0, 0.95, 0.6 + easeOut * r * 0.95);
        gale.rotation.set(0.12, 0, 0);
        const s = 1.0 + easeOut * 1.4;
        gale.scale.set(s * 1.25, 1.15, s * 0.85);
      }
      if (footSwirl) {
        footSwirl.position.set(0, 0.22 + p * 0.35, -0.35 - easeOut * 1.4);
        footSwirl.rotation.set(0.1, p * Math.PI * 4.5, 0);
        const s = 0.85 + easeOut * 1.15;
        footSwirl.scale.set(s, 1, s);
      }
      for (let i = 0; i < 6; i++) {
        const leaf = subRefs.current[2 + i];
        if (!leaf) continue;
        const ang = (i / 6) * Math.PI * 2 + p * 5.2;
        const d = 0.55 + easeOut * 2.1;
        leaf.position.set(Math.cos(ang) * d, 0.3 + p * 1.55 + (i % 2) * 0.25, Math.sin(ang) * d * 0.7);
        leaf.rotation.set(t * 7 + i, t * 9, t * 5);
      }
      return;
    }

    // =========================================================================
    // RANGER 4: STARLIGHT_BARRAGE — Zodiac 5-point constellation arc + 7 starlight arrows + star glints
    // =========================================================================
    if (preset === 'STARLIGHT_BARRAGE') {
      const spreadRad = ((angleDeg || 48) * Math.PI) / 180;
      const travelDist = Math.min(9.5, Math.max(4.6, length * 0.54));
      const zodiac = subRefs.current[projCount];
      const arcRibbon = subRefs.current[projCount + 1];
      if (zodiac) {
        zodiac.position.set(0, 1.1, 0.9);
        const s = 0.55 + Math.sin(Math.min(1, p * 1.4) * Math.PI) * 1.25;
        zodiac.scale.set(s, s, 1);
      }
      if (arcRibbon) {
        arcRibbon.position.set(0, 1.05, 0.65 + easeOut * 1.2);
        const s = 1.1 + easeOut * 1.4;
        arcRibbon.scale.set(s, 1, s);
      }
      for (let i = 0; i < projCount; i++) {
        const node = subRefs.current[i];
        const glint = spinRefs.current[i];
        if (!node) continue;
        const frac = projCount === 1 ? 0 : i / (projCount - 1) - 0.5;
        const yaw = frac * spreadRad;
        const stagger = Math.abs(frac) * 0.14;
        const flyP = Math.max(0, Math.min(1, (p - 0.1 - stagger) / 0.78));
        const d = renderProjectiles ? 0.8 + flyP * travelDist : 0.65 + flyP * 2.2;
        node.visible = flyP > 0.01 && flyP < 0.98;
        node.position.set(Math.sin(yaw) * d, 1.08, Math.cos(yaw) * d);
        node.rotation.set(0, yaw, 0);
        if (glint) {
          glint.rotation.z = t * 4 + i;
          const gs = 0.7 + Math.sin(flyP * Math.PI) * 0.85;
          glint.scale.set(gs, gs, 1);
        }
      }
    }
  });

  // ---------------------------------------------------------------------------
  // RENDER TREES — 16 DISTINCT 3D TOPOLOGIES
  // ---------------------------------------------------------------------------

  if (preset === 'BLADE_DASH') {
    return (
      <group ref={rootRef}>
        <mesh ref={(el) => { subRefs.current[0] = el; }} geometry={STREAK_LANCE_GEO} material={shaders.beam} renderOrder={14} />
        <mesh ref={(el) => { subRefs.current[1] = el; }} geometry={SLASH_RIBBON_WIDE_GEO} material={shaders.slashA} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[2] = el; }} geometry={POLAR_VORTEX_GEO} material={shaders.vortex} renderOrder={12} />
        {SLOTS_6.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[3 + i] = el; }} geometry={SPARK_GEO} renderOrder={15}>
            <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={i % 2 === 0 ? color : secondaryColor} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'BLADE_WHIRLWIND') {
    return (
      <group ref={rootRef}>
        <mesh ref={(el) => { subRefs.current[0] = el; }} geometry={SLASH_RIBBON_WHIRL_GEO} material={shaders.slashA} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[1] = el; }} geometry={SLASH_RIBBON_WHIRL_GEO} material={shaders.slashB} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[2] = el; }} geometry={POLAR_VORTEX_GEO} material={shaders.vortex} renderOrder={12} />
        {SLOTS_8.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[3 + i] = el; }} geometry={SPARK_GEO} renderOrder={15}>
            <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={i % 2 === 0 ? '#fef08a' : secondaryColor} transparent opacity={0.92} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'CRESCENT_WAVE') {
    return (
      <group ref={rootRef}>
        <mesh ref={(el) => { subRefs.current[0] = el; }} geometry={SLASH_RIBBON_WIDE_GEO} material={shaders.slashA} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[1] = el; }} geometry={SLASH_RIBBON_TWIN_GEO} material={shaders.slashB} renderOrder={16} />
        {SLOTS_6.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[2 + i] = el; }} geometry={SPARK_GEO} renderOrder={15}>
            <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={secondaryColor} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'HOLY_SLAM') {
    return (
      <group ref={rootRef}>
        <group ref={(el) => { subRefs.current[0] = el; }}>
          <mesh rotation={[Math.PI, 0, 0]} geometry={HOLY_SWORD_BLADE_GEO} renderOrder={16}>
            <meshBasicMaterial ref={(el) => { matRefs.current[0] = el; }} color="#fef08a" transparent opacity={0.92} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
          <mesh position={[0, 1.35, 0]} geometry={HOLY_SWORD_GUARD_GEO} renderOrder={16}>
            <meshBasicMaterial ref={(el) => { matRefs.current[1] = el; }} color={color} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
        <mesh ref={(el) => { subRefs.current[1] = el; }} geometry={BEAM_COLUMN_GEO} material={shaders.beam} renderOrder={14} />
        <mesh ref={(el) => { subRefs.current[2] = el; }} rotation={[-Math.PI / 2, 0, 0]} geometry={SIGIL_PLANE_GEO} material={shaders.sigil4} renderOrder={13} />
        <mesh ref={(el) => { subRefs.current[3] = el; }} geometry={POLAR_VORTEX_GEO} material={shaders.vortexRing} renderOrder={13} />
        {SLOTS_8.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[4 + i] = el; }} geometry={SPARK_GEO} renderOrder={15}>
            <meshBasicMaterial ref={(el) => { matRefs.current[2 + i] = el; }} color={i % 2 === 0 ? '#fef08a' : color} transparent opacity={0.92} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'SHADOW_LUNGE') {
    return (
      <group ref={rootRef}>
        {SLOTS_4.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[i] = el; }} geometry={SHADOW_SILHOUETTE_GEO} renderOrder={14}>
            <meshStandardMaterial
              ref={(el) => { matRefs.current[i] = el; }}
              color="#1e1b4b"
              emissive={color}
              emissiveIntensity={2.1}
              transparent
              opacity={0.7}
              depthWrite={false}
            />
          </mesh>
        ))}
        <mesh ref={(el) => { subRefs.current[4] = el; }} geometry={SLASH_RIBBON_TWIN_GEO} material={shaders.slashA} renderOrder={16} />
        <mesh ref={(el) => { subRefs.current[5] = el; }} geometry={SLASH_RIBBON_TWIN_GEO} material={shaders.slashB} renderOrder={16} />
      </group>
    );
  }

  if (preset === 'SHURIKEN_FAN') {
    return (
      <group ref={rootRef}>
        {projIndices.map((idx) => (
          <group key={idx} ref={(el) => { subRefs.current[idx] = el; }}>
            <group ref={(el) => { spinRefs.current[idx] = el; }}>
              <mesh position={[0, 0, 0.18]} rotation={[Math.PI / 2, 0, 0]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh position={[0, 0, -0.18]} rotation={[-Math.PI / 2, 0, 0]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh position={[0.18, 0, 0]} rotation={[0, 0, -Math.PI / 2]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh position={[-0.18, 0, 0]} rotation={[0, 0, Math.PI / 2]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh geometry={SHURIKEN_CORE_GEO}>
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={3.4} />
              </mesh>
            </group>
            <mesh position={[0, 0, -0.38]} rotation={[-Math.PI / 2, 0, 0]} geometry={SHURIKEN_TRAIL_GEO} renderOrder={14}>
              <meshBasicMaterial ref={(el) => { matRefs.current[idx] = el; }} color={color} transparent opacity={0.62} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
          </group>
        ))}
        <mesh ref={(el) => { subRefs.current[projCount] = el; }} geometry={SLASH_RIBBON_TWIN_GEO} material={shaders.darkSlash} renderOrder={14} />
      </group>
    );
  }

  if (preset === 'TWIN_FLURRY') {
    return (
      <group ref={rootRef}>
        {SLOTS_4.map((i) => (
          <mesh
            key={i}
            ref={(el) => { subRefs.current[i] = el; }}
            geometry={SLASH_RIBBON_TWIN_GEO}
            material={i % 2 === 0 ? shaders.slashA : shaders.slashB}
            renderOrder={15 + (i % 2)}
          />
        ))}
        {SLOTS_6.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[4 + i] = el; }} geometry={SPARK_GEO} renderOrder={16}>
            <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={i % 2 === 0 ? '#fda4af' : color} transparent opacity={0.92} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'SHADOW_VEIL') {
    return (
      <group ref={rootRef}>
        {SLOTS_8.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[i] = el; }} geometry={SMOKE_PUFF_GEO} renderOrder={14}>
            <meshStandardMaterial
              ref={(el) => { matRefs.current[i] = el; }}
              color="#140c2b"
              emissive={color}
              emissiveIntensity={1.65}
              transparent
              opacity={0.74}
              depthWrite={false}
            />
          </mesh>
        ))}
        <mesh ref={(el) => { subRefs.current[8] = el; }} geometry={POLAR_VORTEX_GEO} material={shaders.vortex} renderOrder={12} />
      </group>
    );
  }

  if (preset === 'ARCANE_BOLT') {
    return (
      <group ref={rootRef}>
        {projIndices.map((idx) => (
          <group key={idx} ref={(el) => { subRefs.current[idx] = el; }}>
            <mesh geometry={FULL_SPHERE_GEO}>
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={3.6} roughness={0.15} />
            </mesh>
            <mesh ref={(el) => { spinRefs.current[idx] = el; }} geometry={ARCANE_HALO_GEO} renderOrder={15}>
              <meshBasicMaterial ref={(el) => { matRefs.current[idx] = el; }} color={secondaryColor} transparent opacity={0.88} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <mesh position={[0, 0, -0.52]} rotation={[-Math.PI / 2, 0, 0]} geometry={ARCANE_TAIL_GEO} renderOrder={14}>
              <meshBasicMaterial color={secondaryColor} transparent opacity={0.48} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
          </group>
        ))}
        <mesh ref={(el) => { subRefs.current[projCount] = el; }} geometry={SIGIL_PLANE_GEO} material={shaders.sigil6} renderOrder={15} />
      </group>
    );
  }

  if (preset === 'ARCANE_NOVA') {
    return (
      <group ref={rootRef}>
        <mesh ref={(el) => { subRefs.current[0] = el; }} geometry={FRESNEL_DOME_GEO} material={shaders.dome} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[1] = el; }} rotation={[-Math.PI / 2, 0, 0]} geometry={SIGIL_PLANE_GEO} material={shaders.sigil6} renderOrder={13} />
        <mesh ref={(el) => { subRefs.current[2] = el; }} geometry={POLAR_VORTEX_GEO} material={shaders.vortexRing} renderOrder={13} />
        {SLOTS_8.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[3 + i] = el; }} geometry={SPARK_GEO} renderOrder={16}>
            <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={secondaryColor} transparent opacity={0.92} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'FROST_TEMPEST') {
    return (
      <group ref={rootRef}>
        {SLOTS_8.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[i] = el; }} geometry={ICE_SPIKE_GEO} renderOrder={14}>
            <meshStandardMaterial
              ref={(el) => { matRefs.current[i] = el; }}
              color="#e0f2fe"
              emissive={color}
              emissiveIntensity={2.0}
              roughness={0.14}
              metalness={0.28}
              transparent
              opacity={0.88}
            />
          </mesh>
        ))}
        <mesh ref={(el) => { subRefs.current[8] = el; }} geometry={POLAR_VORTEX_GEO} material={shaders.vortex} renderOrder={12} />
        <mesh ref={(el) => { subRefs.current[9] = el; }} geometry={SLASH_RIBBON_WHIRL_GEO} material={shaders.slashB} renderOrder={15} />
      </group>
    );
  }

  if (preset === 'BLINK_SURGE') {
    return (
      <group ref={rootRef}>
        <mesh ref={(el) => { subRefs.current[0] = el; }} geometry={RIFT_ELLIPSE_GEO} material={shaders.beam} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[1] = el; }} geometry={SIGIL_PLANE_GEO} material={shaders.sigil5} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[2] = el; }} geometry={GLINT_CARD_GEO} material={shaders.glintMat} renderOrder={16} />
        {SLOTS_6.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[3 + i] = el; }} geometry={SPARK_GEO} renderOrder={16}>
            <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={i % 2 === 0 ? '#f0abfc' : secondaryColor} transparent opacity={0.92} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'PIERCING_ARROW') {
    return (
      <group ref={rootRef}>
        {projIndices.map((idx) => (
          <group key={idx} ref={(el) => { subRefs.current[idx] = el; }}>
            <mesh rotation={[Math.PI / 2, 0, 0]} geometry={ARROW_LANCE_SHAFT_GEO} renderOrder={15}>
              <meshBasicMaterial ref={(el) => { matRefs.current[idx] = el; }} color={color} transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <mesh position={[0, 0, 0.85]} rotation={[Math.PI / 2, 0, 0]} geometry={ARROW_LANCE_HEAD_GEO} renderOrder={16}>
              <meshBasicMaterial color="#ffffff" transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <mesh position={[0, 0, -0.55]} rotation={[-Math.PI / 2, 0, 0]} geometry={ARCANE_TAIL_GEO} renderOrder={14}>
              <meshBasicMaterial color={secondaryColor} transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
          </group>
        ))}
        <mesh ref={(el) => { subRefs.current[projCount] = el; }} geometry={MACH_CONE_GEO} material={shaders.beam} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[projCount + 1] = el; }} geometry={MACH_CONE_GEO} material={shaders.beam} renderOrder={15} />
      </group>
    );
  }

  if (preset === 'ARROW_RAIN') {
    return (
      <group ref={rootRef}>
        {SLOTS_10.map((i) => (
          <group key={i} ref={(el) => { subRefs.current[i] = el; }}>
            <mesh geometry={ARROW_RAIN_SHAFT_GEO} renderOrder={15}>
              <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={i % 2 === 0 ? color : secondaryColor} transparent opacity={0.94} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <mesh position={[0, -0.72, 0]} rotation={[Math.PI, 0, 0]} geometry={ARROW_RAIN_HEAD_GEO} renderOrder={16}>
              <meshBasicMaterial color="#ffffff" transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
          </group>
        ))}
        <mesh ref={(el) => { subRefs.current[10] = el; }} geometry={POLAR_VORTEX_GEO} material={shaders.vortexRing} renderOrder={12} />
      </group>
    );
  }

  if (preset === 'WIND_VAULT') {
    return (
      <group ref={rootRef}>
        <mesh ref={(el) => { subRefs.current[0] = el; }} geometry={SLASH_RIBBON_WIDE_GEO} material={shaders.slashA} renderOrder={15} />
        <mesh ref={(el) => { subRefs.current[1] = el; }} geometry={SLASH_RIBBON_WHIRL_GEO} material={shaders.slashB} renderOrder={14} />
        {SLOTS_6.map((i) => (
          <mesh key={i} ref={(el) => { subRefs.current[2 + i] = el; }} geometry={LEAF_SHARD_GEO} renderOrder={15}>
            <meshBasicMaterial ref={(el) => { matRefs.current[i] = el; }} color={i % 2 === 0 ? '#86efac' : color} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
    );
  }

  // STARLIGHT_BARRAGE
  return (
    <group ref={rootRef}>
      {projIndices.map((idx) => (
        <group key={idx} ref={(el) => { subRefs.current[idx] = el; }}>
          <mesh rotation={[Math.PI / 2, 0, 0]} geometry={ARROW_LANCE_SHAFT_GEO} renderOrder={15}>
            <meshBasicMaterial ref={(el) => { matRefs.current[idx] = el; }} color={color} transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
          <mesh position={[0, 0, 0.82]} rotation={[Math.PI / 2, 0, 0]} geometry={ARROW_LANCE_HEAD_GEO} renderOrder={16}>
            <meshBasicMaterial color="#fef08a" transparent opacity={0.96} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
          <mesh
            ref={(el) => { spinRefs.current[idx] = el; }}
            position={[0, 0, 0.65]}
            geometry={GLINT_CARD_GEO}
            material={shaders.glintMat}
            renderOrder={16}
          />
        </group>
      ))}
      <mesh ref={(el) => { subRefs.current[projCount] = el; }} geometry={SIGIL_PLANE_GEO} material={shaders.sigil5} renderOrder={15} />
      <mesh ref={(el) => { subRefs.current[projCount + 1] = el; }} geometry={SLASH_RIBBON_WIDE_GEO} material={shaders.slashB} renderOrder={14} />
    </group>
  );
});

export interface SkillFieldVfx3DProps {
  style: Exclude<SkillFieldVfxStyle, 'AUTO'>;
  colorHex: string;
  radius: number;
  createdAt?: number;
  expiresAt?: number;
  previewLoop?: boolean;
}

/**
 * AAA Shader-Powered Persistent Skill Field renderer shared between Live World and Admin 3D Preview.
 * Uses curl-flowmap polar vortex disc + SDF geometric rune sigil + style-specific 3D volumetric elements.
 */
export const SkillFieldVfx3D = memo(function SkillFieldVfx3D({
  style,
  colorHex,
  radius,
  createdAt = 0,
  expiresAt = 1,
  previewLoop = false,
}: SkillFieldVfx3DProps) {
  const vortexRef = useRef<THREE.Mesh>(null);
  const sigilRef = useRef<THREE.Mesh>(null);
  const itemRefs = useRef<(THREE.Object3D | null)[]>([]);
  const phaseRef = useRef(0);

  const safeRadius = Math.max(0.6, Math.min(14, radius || 3.4));
  const color = useMemo(() => colorHex || '#38bdf8', [colorHex]);
  const accentColor = useMemo(() => {
    const c = new THREE.Color(color);
    c.offsetHSL(0.05, 0.08, 0.22);
    return `#${c.getHexString()}`;
  }, [color]);

  const fieldMats = useMemo(() => {
    const swirl = style === 'VORTEX_WELL' ? -4.2 : style === 'FROST_FIELD' ? 1.4 : 2.6;
    const spin = style === 'VORTEX_WELL' ? -2.8 : style === 'HEAL_SANCTUARY' ? 0.8 : 1.3;
    const vortexMat = createVortexGroundMaterial(color, {
      swirl,
      spin,
      additive: style !== 'POISON_CLOUD',
    });
    const sigilSides =
      style === 'HEAL_SANCTUARY' ? 4 : style === 'CURSE_SIGIL' ? 5 : style === 'FROST_FIELD' ? 6 : 8;
    const sigilMat = createRuneSigilMaterial(accentColor, sigilSides);
    return { vortexMat, sigilMat };
  }, [color, accentColor, style]);

  useEffect(() => {
    return () => {
      fieldMats.vortexMat.dispose();
      fieldMats.sigilMat.dispose();
    };
  }, [fieldMats]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    phaseRef.current += dt;
    const t = phaseRef.current;

    let fade = 1.0;
    if (!previewLoop) {
      const now = Date.now();
      const total = Math.max(200, expiresAt - createdAt);
      const elapsed = now - createdAt;
      const p = Math.max(0, Math.min(1, elapsed / total));
      if (p < 0.08) fade = p / 0.08;
      else if (p > 0.84) fade = Math.max(0, (1 - p) / 0.16);
    }

    fieldMats.vortexMat.uniforms.uTime.value = t;
    fieldMats.vortexMat.uniforms.uOpacity.value = (style === 'POISON_CLOUD' ? 0.68 : 0.78) * fade;
    fieldMats.vortexMat.uniforms.uDissolve.value = (1 - fade) * 0.5;
    fieldMats.sigilMat.uniforms.uTime.value = t;
    fieldMats.sigilMat.uniforms.uOpacity.value = 0.72 * fade;

    const pulse = 1 + Math.sin(t * 3.6) * 0.03;
    if (vortexRef.current) {
      const s = safeRadius * pulse;
      vortexRef.current.scale.set(s, 1, s);
    }
    if (sigilRef.current) {
      const s = safeRadius * 0.92;
      sigilRef.current.scale.set(s, s, 1);
    }

    for (let i = 0; i < 8; i++) {
      const node = itemRefs.current[i];
      if (!node) continue;
      const baseAng = (i / 8) * Math.PI * 2;

      if (style === 'HEAL_SANCTUARY' || style === 'BUFF_BANNER') {
        const cycle = (t * 0.85 + i * 0.17) % 1;
        const ang = baseAng + t * 0.65;
        const dist = safeRadius * (0.3 + (i % 3) * 0.22);
        node.position.set(Math.cos(ang) * dist, 0.28 + cycle * 2.1, Math.sin(ang) * dist);
        node.rotation.set(0, t * 2.2 + i, 0);
        const sc = Math.sin(cycle * Math.PI) * 1.15 * fade;
        node.scale.set(sc, sc, sc);
      } else if (style === 'FROST_FIELD') {
        const ang = baseAng + 0.2;
        const dist = safeRadius * (0.68 + (i % 2) * 0.18);
        const h = (0.75 + Math.sin(t * 3.2 + i) * 0.15) * fade;
        node.position.set(Math.cos(ang) * dist, 0.45 * h, Math.sin(ang) * dist);
        node.rotation.set(Math.sin(ang) * 0.2, ang, -Math.cos(ang) * 0.2);
        node.scale.set(0.85 * fade, h, 0.85 * fade);
      } else if (style === 'POISON_CLOUD') {
        const cycle = (t * 0.55 + i * 0.23) % 1;
        const ang = baseAng + t * 0.4;
        const dist = safeRadius * (0.28 + (i % 3) * 0.24);
        node.position.set(Math.cos(ang) * dist, 0.25 + Math.sin(cycle * Math.PI) * 1.05, Math.sin(ang) * dist);
        const sc = (0.65 + Math.sin(cycle * Math.PI) * 0.65) * fade;
        node.scale.set(sc, sc * 0.78, sc);
        node.rotation.set(t * 0.7, ang, t * 0.5);
      } else if (style === 'FLAME_GROUND') {
        const ang = baseAng + Math.sin(t * 2 + i) * 0.08;
        const dist = safeRadius * (0.45 + (i % 2) * 0.32);
        const flicker = (0.75 + Math.sin(t * 14 + i * 2.1) * 0.28) * fade;
        node.position.set(Math.cos(ang) * dist, 0.4 * flicker, Math.sin(ang) * dist);
        node.scale.set(0.95 * fade, flicker * 1.25, 0.95 * fade);
        node.rotation.set(0, t * 3 + i, 0);
      } else if (style === 'VORTEX_WELL') {
        const cycle = (t * 1.1 + i * 0.125) % 1;
        const inv = 1 - cycle;
        const ang = baseAng - t * 3.8 + cycle * 2.6;
        const dist = Math.max(0.2, safeRadius * inv);
        node.position.set(Math.cos(ang) * dist, 0.22 + cycle * 0.75, Math.sin(ang) * dist);
        node.rotation.set(t * 5, ang, t * 4);
        const sc = Math.sin(cycle * Math.PI) * 1.3 * fade;
        node.scale.set(sc, sc, sc);
      } else {
        const ang = baseAng + t * 1.1;
        const dist = safeRadius * 0.78;
        node.position.set(Math.cos(ang) * dist, 0.55 + Math.sin(t * 4.5 + i) * 0.25, Math.sin(ang) * dist);
        node.rotation.set(Math.PI, ang, 0);
        const sc = (0.8 + Math.sin(t * 4 + i) * 0.2) * fade;
        node.scale.set(sc, sc, sc);
      }
    }
  });

  return (
    <group>
      {/* Swirling curl-flowmap ground vortex */}
      <mesh ref={vortexRef} geometry={POLAR_VORTEX_GEO} position={[0, 0.14, 0]} material={fieldMats.vortexMat} renderOrder={11} />
      {/* Geometric SDF rune sigil */}
      <mesh ref={sigilRef} geometry={SIGIL_PLANE_GEO} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.155, 0]} material={fieldMats.sigilMat} renderOrder={12} />

      {/* Style-specific 3D volumetric elements (8 pooled slots) */}
      {SLOTS_8.map((i) => {
        if (style === 'HEAL_SANCTUARY') {
          return (
            <group key={i} ref={(el) => { itemRefs.current[i] = el; }}>
              <mesh geometry={HEAL_PLUS_V_GEO} renderOrder={14}>
                <meshBasicMaterial color={accentColor} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
              </mesh>
              <mesh geometry={HEAL_PLUS_H_GEO} renderOrder={14}>
                <meshBasicMaterial color={accentColor} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
              </mesh>
            </group>
          );
        }
        const geo =
          style === 'FROST_FIELD'
            ? ICE_SPIKE_GEO
            : style === 'POISON_CLOUD'
              ? SMOKE_PUFF_GEO
              : style === 'FLAME_GROUND'
                ? FLAME_CONE_GEO
                : SPARK_GEO;
        return (
          <mesh key={i} ref={(el) => { itemRefs.current[i] = el; }} geometry={geo} renderOrder={14}>
            <meshBasicMaterial
              color={i % 2 === 0 ? color : accentColor}
              transparent
              opacity={style === 'POISON_CLOUD' ? 0.55 : 0.85}
              depthWrite={false}
              blending={style === 'POISON_CLOUD' ? THREE.NormalBlending : THREE.AdditiveBlending}
            />
          </mesh>
        );
      })}
    </group>
  );
});
