import type { LocalizedText } from './i18n.mjs';

export interface NpcPolygonPoint {
  x: number;
  z: number;
}

export interface NpcRuntimeState {
  placementId: string;
  npcId: string;
  zoneId: string;
  name: LocalizedText;
  npcRoles: string[];
  storeId: string | null;
  skinId: string | null;
  invulnerable: boolean;
  safeAuraRadiusM: number;
  movementMode: 'STATIC' | 'ROAM_POLYGON';
  x: number;
  z: number;
  vx: number;
  vz: number;
  facingY: number;
  roamPolygon: NpcPolygonPoint[];
  waypoints: NpcPolygonPoint[];
  waypointIdx: number;
  roamSpeed: number;
  waitUntilMs: number;
  interactingPlayerId: string | null;
  interactTargetX: number;
  interactTargetZ: number;
  isMoving: boolean;
}

export function isPointInNpcPolygon(px: number, pz: number, polygon: NpcPolygonPoint[]): boolean;
export function computePolygonCentroid(polygon: NpcPolygonPoint[]): NpcPolygonPoint;
export function createNpcRuntimeState(placement: any, npcDef: any): NpcRuntimeState;
export function applyDamageToNpc(
  npcState: NpcRuntimeState | null,
  rawDamage: number
): { appliedDamage: 0; invulnerable: true; npcId?: string; placementId?: string };
export function isPlayerInNpcSafeAura(
  playerX: number,
  playerZ: number,
  npcState: NpcRuntimeState | null
): boolean;
export function startNpcInteraction(
  npcState: NpcRuntimeState | null,
  playerId: string,
  playerX: number,
  playerZ: number
): boolean;
export function endNpcInteraction(
  npcState: NpcRuntimeState | null,
  playerId?: string | null
): boolean;
export function stepNpcRoam(npcState: NpcRuntimeState | null, rawDt: number, nowMs: number): void;
