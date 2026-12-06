/**
 * Shared Invulnerable NPC Simulation (`shared/npcSim.mjs`)
 * Used identically on Server (`roomSim.mjs` 20Hz + Active-Chunk Hibernation) and Client (Solo).
 * Zero allocations inside `stepNpcRoam`.
 */

export function isPointInNpcPolygon(px, pz, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = Number(polygon[i].x ?? polygon[i][0] ?? 0);
    const zi = Number(polygon[i].z ?? polygon[i][1] ?? 0);
    const xj = Number(polygon[j].x ?? polygon[j][0] ?? 0);
    const zj = Number(polygon[j].z ?? polygon[j][1] ?? 0);

    // Boundary check
    const cross = (xj - xi) * (pz - zi) - (zj - zi) * (px - xi);
    if (
      Math.abs(cross) <= 1e-6 &&
      px >= Math.min(xi, xj) - 1e-6 &&
      px <= Math.max(xi, xj) + 1e-6 &&
      pz >= Math.min(zi, zj) - 1e-6 &&
      pz <= Math.max(zi, zj) + 1e-6
    ) {
      return true;
    }

    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function computePolygonCentroid(polygon) {
  if (!Array.isArray(polygon) || polygon.length === 0) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < polygon.length; i++) {
    sx += Number(polygon[i].x ?? polygon[i][0] ?? 0);
    sz += Number(polygon[i].z ?? polygon[i][1] ?? 0);
  }
  return { x: sx / polygon.length, z: sz / polygon.length };
}

/**
 * Builds an inset patrol waypoint loop strictly inside `roamPolygon` by blending each vertex
 * 18% toward the polygon centroid (keeps roaming NPCs comfortably inside convex/concave zones).
 */
function buildInsetWaypoints(polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return [];
  const c = computePolygonCentroid(polygon);
  const out = [];
  for (let i = 0; i < polygon.length; i++) {
    const vx = Number(polygon[i].x ?? polygon[i][0] ?? 0);
    const vz = Number(polygon[i].z ?? polygon[i][1] ?? 0);
    const wx = vx + (c.x - vx) * 0.18;
    const wz = vz + (c.z - vz) * 0.18;
    if (isPointInNpcPolygon(wx, wz, polygon)) {
      out.push({ x: wx, z: wz });
    } else {
      out.push({ x: vx, z: vz });
    }
  }
  return out;
}

export function createNpcRuntimeState(placement, npcDef) {
  const roamPolygon = Array.isArray(placement?.roamPolygon) ? placement.roamPolygon : [];
  const movementMode =
    String(placement?.movementMode || 'STATIC').toUpperCase() === 'ROAM_POLYGON' &&
    roamPolygon.length >= 3
      ? 'ROAM_POLYGON'
      : 'STATIC';

  let startX = Number(placement?.posX ?? 0);
  let startZ = Number(placement?.posZ ?? 0);
  if (movementMode === 'ROAM_POLYGON' && !isPointInNpcPolygon(startX, startZ, roamPolygon)) {
    const c = computePolygonCentroid(roamPolygon);
    startX = c.x;
    startZ = c.z;
  }

  const waypoints = movementMode === 'ROAM_POLYGON' ? buildInsetWaypoints(roamPolygon) : [];

  return {
    placementId: String(placement?.id || npcDef?.id || 'npc'),
    npcId: String(placement?.npcId || npcDef?.id || 'npc'),
    zoneId: String(placement?.zoneId || ''),
    name: npcDef?.name || { vi: 'NPC', en: 'NPC' },
    npcRoles: Array.isArray(npcDef?.npcRoles) ? npcDef.npcRoles : ['LORE_GUIDE'],
    storeId: npcDef?.storeId || null,
    skinId: npcDef?.skinId || null,
    invulnerable: true,
    safeAuraRadiusM: Math.max(0, Number(npcDef?.safeAuraRadiusM ?? 6)),
    movementMode,
    x: startX,
    z: startZ,
    vx: 0,
    vz: 0,
    facingY: Number(placement?.facingY ?? 0),
    roamPolygon,
    waypoints,
    waypointIdx: 0,
    roamSpeed: Math.max(0, Number(placement?.roamSpeed ?? 1.8)),
    waitUntilMs: 0,
    interactingPlayerId: null,
    interactTargetX: startX,
    interactTargetZ: startZ,
    isMoving: false,
  };
}

/**
 * Guarantees ANY attack or skill against an NPC deals strictly `0` damage.
 */
export function applyDamageToNpc(npcState, _rawDamage) {
  if (!npcState) return { appliedDamage: 0, invulnerable: true };
  npcState.invulnerable = true;
  return {
    appliedDamage: 0,
    invulnerable: true,
    npcId: npcState.npcId,
    placementId: npcState.placementId,
  };
}

export function isPlayerInNpcSafeAura(playerX, playerZ, npcState) {
  if (!npcState || !(npcState.safeAuraRadiusM > 0)) return false;
  const dx = playerX - npcState.x;
  const dz = playerZ - npcState.z;
  return dx * dx + dz * dz <= npcState.safeAuraRadiusM * npcState.safeAuraRadiusM;
}

export function startNpcInteraction(npcState, playerId, playerX, playerZ) {
  if (!npcState) return false;
  npcState.interactingPlayerId = String(playerId || 'local');
  npcState.interactTargetX = Number(playerX ?? npcState.x);
  npcState.interactTargetZ = Number(playerZ ?? npcState.z);
  npcState.vx = 0;
  npcState.vz = 0;
  npcState.isMoving = false;
  const dx = npcState.interactTargetX - npcState.x;
  const dz = npcState.interactTargetZ - npcState.z;
  if (dx * dx + dz * dz > 1e-6) {
    npcState.facingY = Math.atan2(dx, dz);
  }
  return true;
}

export function endNpcInteraction(npcState, playerId = null) {
  if (!npcState) return false;
  if (playerId == null || npcState.interactingPlayerId === String(playerId)) {
    npcState.interactingPlayerId = null;
    return true;
  }
  return false;
}

/**
 * Steps a single NPC for `dt` seconds (clamped <= 0.05s). Zero heap allocations.
 */
export function stepNpcRoam(npcState, rawDt, nowMs) {
  if (!npcState) return;
  const dt = Math.min(Math.max(0, Number(rawDt || 0)), 0.05);

  // Paused while interacting: face the interacting player
  if (npcState.interactingPlayerId) {
    npcState.vx = 0;
    npcState.vz = 0;
    npcState.isMoving = false;
    const dx = npcState.interactTargetX - npcState.x;
    const dz = npcState.interactTargetZ - npcState.z;
    if (dx * dx + dz * dz > 1e-6) {
      npcState.facingY = Math.atan2(dx, dz);
    }
    return;
  }

  if (
    npcState.movementMode !== 'ROAM_POLYGON' ||
    npcState.roamSpeed <= 0 ||
    !Array.isArray(npcState.waypoints) ||
    npcState.waypoints.length < 3
  ) {
    npcState.vx = 0;
    npcState.vz = 0;
    npcState.isMoving = false;
    return;
  }

  if (nowMs < npcState.waitUntilMs) {
    npcState.vx = 0;
    npcState.vz = 0;
    npcState.isMoving = false;
    return;
  }

  const target = npcState.waypoints[npcState.waypointIdx % npcState.waypoints.length];
  const dx = target.x - npcState.x;
  const dz = target.z - npcState.z;
  const distSq = dx * dx + dz * dz;

  if (distSq <= 0.25) {
    npcState.waypointIdx = (npcState.waypointIdx + 1) % npcState.waypoints.length;
    npcState.waitUntilMs = nowMs + 1200;
    npcState.vx = 0;
    npcState.vz = 0;
    npcState.isMoving = false;
    return;
  }

  const dist = Math.sqrt(distSq);
  const step = Math.min(dist, npcState.roamSpeed * dt);
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const nextX = npcState.x + dirX * step;
  const nextZ = npcState.z + dirZ * step;

  // Enforce strict polygon containment
  if (isPointInNpcPolygon(nextX, nextZ, npcState.roamPolygon)) {
    npcState.x = nextX;
    npcState.z = nextZ;
    npcState.vx = dirX * npcState.roamSpeed;
    npcState.vz = dirZ * npcState.roamSpeed;
    npcState.facingY = Math.atan2(dirX, dirZ);
    npcState.isMoving = true;
  } else {
    // Advance to next waypoint inside polygon
    npcState.waypointIdx = (npcState.waypointIdx + 1) % npcState.waypoints.length;
    npcState.vx = 0;
    npcState.vz = 0;
    npcState.isMoving = false;
  }
}
