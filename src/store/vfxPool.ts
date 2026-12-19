import {
  FloatingDamage,
  MeshVfxKind,
  ProjectileEntity,
  RingVfx,
  SlashVfx,
} from '../types/game';

export const SLASH_POOL_SIZE = 16;
export const RING_POOL_SIZE = 20;
export const MESH_VFX_PER_KIND = 4;
export const DAMAGE_TEXT_POOL_SIZE = 24;
export const PROJECTILE_POOL_SIZE = 32;

export interface PooledSlash {
  active: boolean;
  position: [number, number, number];
  yaw: number;
  range: number;
  color: string;
  comboStep: number;
  createdAt: number;
}

export interface PooledRing {
  active: boolean;
  position: [number, number, number];
  maxRadius: number;
  color: string;
  durationMs: number;
  createdAt: number;
}

export interface PooledMeshVfx {
  active: boolean;
  kind: MeshVfxKind;
  position: [number, number, number];
  yaw: number;
  scale: number;
  durationMs: number;
  createdAt: number;
}

export interface PooledFloatingDamage {
  active: boolean;
  text: string;
  x: number;
  y: number;
  z: number;
  color: string;
  isCrit: boolean;
  isLevelUp: boolean;
  isHeal: boolean;
  createdAt: number;
  durationMs: number;
  dirtyDom: boolean;
}

export interface PooledProjectile {
  active: boolean;
  id: string;
  owner: 'PLAYER' | 'ENEMY' | 'BOSS';
  kind: ProjectileEntity['kind'];
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  damage: number;
  isCrit: boolean;
  radius: number;
  color: string;
  createdAt: number;
  maxLifeMs: number;
  cosmeticOnly: boolean;
  hideVisual: boolean;
  pierceObstacles: boolean;
  pierceTargets: boolean;
  damageMultiplier: number;
  hasArc: boolean;
  arcStartX: number;
  arcStartY: number;
  arcStartZ: number;
  arcTargetX: number;
  arcTargetY: number;
  arcTargetZ: number;
  arcDurationMs: number;
  arcHeight: number;
  hitIds: Set<string>;
}

const MESH_VFX_KINDS: MeshVfxKind[] = [
  'FORGE_UPGRADE',
  'DASH_SLASH',
  'SOLAR_WHIRLWIND',
  'BLIGHT_EXPLOSION',
];

function createEmptySlash(): PooledSlash {
  return {
    active: false,
    position: [0, 0, 0],
    yaw: 0,
    range: 2,
    color: '#ffffff',
    comboStep: 1,
    createdAt: 0,
  };
}

function createEmptyRing(): PooledRing {
  return {
    active: false,
    position: [0, 0, 0],
    maxRadius: 2,
    color: '#ffffff',
    durationMs: 450,
    createdAt: 0,
  };
}

function createEmptyMeshVfx(kind: MeshVfxKind): PooledMeshVfx {
  return {
    active: false,
    kind,
    position: [0, 0, 0],
    yaw: 0,
    scale: 1,
    durationMs: 600,
    createdAt: 0,
  };
}

function createEmptyFloatingDamage(): PooledFloatingDamage {
  return {
    active: false,
    text: '',
    x: 0,
    y: 0,
    z: 0,
    color: '#ffffff',
    isCrit: false,
    isLevelUp: false,
    isHeal: false,
    createdAt: 0,
    durationMs: 950,
    dirtyDom: false,
  };
}

function createEmptyProjectile(): PooledProjectile {
  return {
    active: false,
    id: '',
    owner: 'PLAYER',
    kind: 'ARROW',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    damage: 10,
    isCrit: false,
    radius: 0.4,
    color: '#ffffff',
    createdAt: 0,
    maxLifeMs: 2000,
    cosmeticOnly: false,
    hideVisual: false,
    pierceObstacles: false,
    pierceTargets: false,
    damageMultiplier: 1,
    hasArc: false,
    arcStartX: 0,
    arcStartY: 0,
    arcStartZ: 0,
    arcTargetX: 0,
    arcTargetY: 0,
    arcTargetZ: 0,
    arcDurationMs: 620,
    arcHeight: 3.4,
    hitIds: new Set<string>(),
  };
}

let projSeq = 0;

/**
 * High-frequency mutable Object Pools for VFX, Floating Damage, and Projectiles.
 * Zero React mounts/unmounts, zero Zustand setState calls, zero Three.js geometry/material
 * allocations during combat — eliminates combat frame spikes & shader stutter completely!
 */
export const vfxPool = {
  slashes: Array.from({ length: SLASH_POOL_SIZE }, createEmptySlash),
  slashCursor: 0,

  rings: Array.from({ length: RING_POOL_SIZE }, createEmptyRing),
  ringCursor: 0,

  meshVfx: MESH_VFX_KINDS.flatMap((kind) =>
    Array.from({ length: MESH_VFX_PER_KIND }, () => createEmptyMeshVfx(kind))
  ),
  meshCursorByKind: {
    FORGE_UPGRADE: 0,
    DASH_SLASH: 0,
    SOLAR_WHIRLWIND: 0,
    BLIGHT_EXPLOSION: 0,
  } as Record<MeshVfxKind, number>,

  floatingDamages: Array.from({ length: DAMAGE_TEXT_POOL_SIZE }, createEmptyFloatingDamage),
  damageCursor: 0,
  /** Live DOM element refs mounted once by FloatingDamageOverlay (updated imperatively in useFrame) */
  damageDomNodes: new Array<HTMLDivElement | null>(DAMAGE_TEXT_POOL_SIZE).fill(null),

  projectiles: Array.from({ length: PROJECTILE_POOL_SIZE }, createEmptyProjectile),
  projCursor: 0,
};

export function spawnPooledSlash(item: Omit<SlashVfx, 'id' | 'createdAt'>): void {
  // Prefer an inactive slot; otherwise overwrite oldest ring-buffer slot
  let slot: PooledSlash | null = null;
  for (let i = 0; i < SLASH_POOL_SIZE; i++) {
    const idx = (vfxPool.slashCursor + i) % SLASH_POOL_SIZE;
    if (!vfxPool.slashes[idx].active) {
      slot = vfxPool.slashes[idx];
      vfxPool.slashCursor = (idx + 1) % SLASH_POOL_SIZE;
      break;
    }
  }
  if (!slot) {
    slot = vfxPool.slashes[vfxPool.slashCursor];
    vfxPool.slashCursor = (vfxPool.slashCursor + 1) % SLASH_POOL_SIZE;
  }
  slot.active = true;
  slot.position[0] = item.position[0];
  slot.position[1] = item.position[1];
  slot.position[2] = item.position[2];
  slot.yaw = item.yaw;
  slot.range = item.range;
  slot.color = item.color;
  slot.comboStep = item.comboStep;
  slot.createdAt = performance.now();
}

export function spawnPooledRing(item: Omit<RingVfx, 'id' | 'createdAt'>): void {
  let slot: PooledRing | null = null;
  for (let i = 0; i < RING_POOL_SIZE; i++) {
    const idx = (vfxPool.ringCursor + i) % RING_POOL_SIZE;
    if (!vfxPool.rings[idx].active) {
      slot = vfxPool.rings[idx];
      vfxPool.ringCursor = (idx + 1) % RING_POOL_SIZE;
      break;
    }
  }
  if (!slot) {
    slot = vfxPool.rings[vfxPool.ringCursor];
    vfxPool.ringCursor = (vfxPool.ringCursor + 1) % RING_POOL_SIZE;
  }
  slot.active = true;
  slot.position[0] = item.position[0];
  slot.position[1] = item.position[1];
  slot.position[2] = item.position[2];
  slot.maxRadius = item.maxRadius;
  slot.color = item.color;
  slot.durationMs = item.durationMs;
  slot.createdAt = performance.now();
}

export function spawnPooledMeshVfx(item: {
  kind: MeshVfxKind;
  position: [number, number, number];
  yaw: number;
  scale?: number;
  durationMs: number;
}): void {
  const kindIdx = MESH_VFX_KINDS.indexOf(item.kind);
  if (kindIdx < 0) return;
  const baseOffset = kindIdx * MESH_VFX_PER_KIND;
  let cursor = vfxPool.meshCursorByKind[item.kind] ?? 0;

  let slot: PooledMeshVfx | null = null;
  for (let i = 0; i < MESH_VFX_PER_KIND; i++) {
    const localIdx = (cursor + i) % MESH_VFX_PER_KIND;
    const candidate = vfxPool.meshVfx[baseOffset + localIdx];
    if (!candidate.active) {
      slot = candidate;
      cursor = (localIdx + 1) % MESH_VFX_PER_KIND;
      break;
    }
  }
  if (!slot) {
    slot = vfxPool.meshVfx[baseOffset + cursor];
    cursor = (cursor + 1) % MESH_VFX_PER_KIND;
  }
  vfxPool.meshCursorByKind[item.kind] = cursor;

  slot.active = true;
  slot.position[0] = item.position[0];
  slot.position[1] = item.position[1];
  slot.position[2] = item.position[2];
  slot.yaw = item.yaw;
  slot.scale = item.scale ?? 1;
  slot.durationMs = item.durationMs;
  slot.createdAt = performance.now();
}

export function spawnPooledFloatingDamage(item: Omit<FloatingDamage, 'id' | 'createdAt'>): void {
  let slot: PooledFloatingDamage | null = null;
  for (let i = 0; i < DAMAGE_TEXT_POOL_SIZE; i++) {
    const idx = (vfxPool.damageCursor + i) % DAMAGE_TEXT_POOL_SIZE;
    if (!vfxPool.floatingDamages[idx].active) {
      slot = vfxPool.floatingDamages[idx];
      vfxPool.damageCursor = (idx + 1) % DAMAGE_TEXT_POOL_SIZE;
      break;
    }
  }
  if (!slot) {
    slot = vfxPool.floatingDamages[vfxPool.damageCursor];
    vfxPool.damageCursor = (vfxPool.damageCursor + 1) % DAMAGE_TEXT_POOL_SIZE;
  }
  slot.active = true;
  slot.text = item.text;
  slot.x = item.position[0];
  slot.y = item.position[1];
  slot.z = item.position[2];
  slot.color = item.color;
  slot.isCrit = Boolean(item.isCrit);
  slot.isLevelUp = Boolean(item.isLevelUp);
  slot.isHeal = Boolean(item.isHeal);
  slot.createdAt = performance.now();
  slot.durationMs = item.isLevelUp ? 1350 : 950;
  slot.dirtyDom = true;
}

export function spawnPooledProjectile(
  proj: Omit<ProjectileEntity, 'id' | 'createdAt'> & { cosmeticOnly?: boolean }
): string {
  let slot: PooledProjectile | null = null;
  for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
    const idx = (vfxPool.projCursor + i) % PROJECTILE_POOL_SIZE;
    if (!vfxPool.projectiles[idx].active) {
      slot = vfxPool.projectiles[idx];
      vfxPool.projCursor = (idx + 1) % PROJECTILE_POOL_SIZE;
      break;
    }
  }
  if (!slot) {
    slot = vfxPool.projectiles[vfxPool.projCursor];
    vfxPool.projCursor = (vfxPool.projCursor + 1) % PROJECTILE_POOL_SIZE;
  }
  projSeq += 1;
  slot.active = true;
  slot.id = `proj-${projSeq}`;
  slot.owner = proj.owner;
  slot.kind = proj.kind;
  slot.x = proj.position[0];
  slot.y = proj.position[1];
  slot.z = proj.position[2];
  slot.vx = proj.velocity[0];
  slot.vy = proj.velocity[1];
  slot.vz = proj.velocity[2];
  slot.yaw = Math.atan2(proj.velocity[0], proj.velocity[2]);
  slot.damage = proj.damage;
  slot.isCrit = Boolean(proj.isCrit);
  slot.radius = proj.radius;
  slot.color = proj.color;
  slot.createdAt = performance.now();
  slot.maxLifeMs = proj.maxLifeMs;
  slot.cosmeticOnly = Boolean(proj.cosmeticOnly);
  slot.hideVisual = Boolean(proj.hideVisual);
  slot.pierceObstacles = Boolean(proj.pierceObstacles);
  slot.pierceTargets = Boolean(proj.pierceTargets);
  slot.damageMultiplier = proj.damageMultiplier ?? 1;
  if (proj.arcStart && proj.arcTarget) {
    slot.hasArc = true;
    slot.arcStartX = proj.arcStart[0];
    slot.arcStartY = proj.arcStart[1];
    slot.arcStartZ = proj.arcStart[2];
    slot.arcTargetX = proj.arcTarget[0];
    slot.arcTargetY = proj.arcTarget[1];
    slot.arcTargetZ = proj.arcTarget[2];
    slot.arcDurationMs = Math.max(120, proj.arcDurationMs ?? 620);
    slot.arcHeight = proj.arcHeight ?? 3.4;
  } else {
    slot.hasArc = false;
  }
  slot.hitIds.clear();
  return slot.id;
}

export function removePooledProjectile(id: string): void {
  for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
    const p = vfxPool.projectiles[i];
    if (p.active && p.id === id) {
      p.active = false;
      return;
    }
  }
}

export function resetAllVfxPools(): void {
  for (let i = 0; i < SLASH_POOL_SIZE; i++) vfxPool.slashes[i].active = false;
  for (let i = 0; i < RING_POOL_SIZE; i++) vfxPool.rings[i].active = false;
  for (let i = 0; i < vfxPool.meshVfx.length; i++) vfxPool.meshVfx[i].active = false;
  for (let i = 0; i < DAMAGE_TEXT_POOL_SIZE; i++) {
    vfxPool.floatingDamages[i].active = false;
    const node = vfxPool.damageDomNodes[i];
    if (node) node.style.display = 'none';
  }
  for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
    vfxPool.projectiles[i].active = false;
    vfxPool.projectiles[i].hitIds.clear();
  }
}
