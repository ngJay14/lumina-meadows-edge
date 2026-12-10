import * as THREE from 'three';
import { EnemyEntity, EnemyState } from '../types/game';
import {
  ENEMY_TEMPLATES,
  getPvpFogZeroMobRadius,
  getPvpMobCapForFog,
  START_CLEARING_SAFE_CENTER,
  START_CLEARING_SAFE_RADIUS,
} from '../data/enemies';
import {
  getActiveBossArenas,
  getActiveWorldHalfSize,
  isPointInSpecificBossArena,
  SHRINE_CENTER,
  SHRINE_WALL_RADIUS,
} from '../data/worldLayout';
import { gameRefs, getNearestLivingPlayer } from '../store/gameRefs';
import { getLiveCreatureAssetById } from '../store/useCreatureAssetStore';
import { GameStoreState } from '../store/useGameStore';
import { multiplayerClient } from '../net/multiplayerClient';

function getEnemySeparationRadius(enemy: EnemyEntity): number {
  const def = enemy.creatureId ? getLiveCreatureAssetById(enemy.creatureId) : undefined;
  const baseR =
    def?.transform?.colliderRadius && def.transform.colliderRadius > 0
      ? def.transform.colliderRadius
      : enemy.kind === 'WOLF'
        ? 0.92
        : enemy.kind === 'WISP'
          ? 0.78
          : 0.72;
  const scale = enemy.scale ?? def?.transform?.defaultScale ?? 1.0;
  return Math.max(0.55, Math.min(2.6, baseR * scale));
}

function hashIdToAngle(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 360) * (Math.PI / 180);
}

export interface EnemyAiRuntime {
  pos: THREE.Vector3;
  vel: THREE.Vector2;
  yaw: number;
  aiState: EnemyState;
  stateTimer: number;
  patrolTarget: THREE.Vector3;
  attackDir: THREE.Vector3;
  attackHitDone: boolean;
  movingSpeed: number;
  fogOutsideSec: number;
}

export function getOrCreateEnemyRuntime(enemy: EnemyEntity): EnemyAiRuntime {
  let rt = gameRefs.enemyAiRuntime.get(enemy.id);
  if (!rt) {
    rt = {
      pos: new THREE.Vector3(...enemy.position),
      vel: new THREE.Vector2(0, 0),
      yaw: 0,
      aiState: enemy.state,
      stateTimer: 0,
      patrolTarget: new THREE.Vector3(...enemy.spawnPos),
      attackDir: new THREE.Vector3(0, 0, 1),
      attackHitDone: false,
      movingSpeed: 0,
      fogOutsideSec: 0,
    };
    gameRefs.enemyAiRuntime.set(enemy.id, rt);
  }
  gameRefs.enemyPositions.set(enemy.id, rt.pos);
  return rt;
}

/**
 * Authoritative Host AI step for a single enemy.
 * Runs at 60-120 FPS inside SingleEnemy's useFrame when Host tab is active,
 * AND seamlessly continues at 10Hz via NetworkSync's background interval when
 * Host's browser tab is minimized/throttled so Guests are ALWAYS attacked reliably.
 */
export function stepHostEnemyAi(
  enemy: EnemyEntity,
  dt: number,
  now: number,
  t: number,
  store: GameStoreState
): EnemyAiRuntime {
  const rt = getOrCreateEnemyRuntime(enemy);
  const tpl = ENEMY_TEMPLATES[enemy.kind];
  const pos = rt.pos;

  if (enemy.state === 'DEAD') {
    if (enemy.respawnAt && now >= enemy.respawnAt) {
      if (store.mode === 'PVP') {
        if (store.pvpMatchEnded) return rt;
        const maxFogR = Math.round(getActiveWorldHalfSize() * 1.32);
        const mobCap = getPvpMobCapForFog(
          store.pvpFog.radius,
          maxFogR,
          Math.max(1, store.roomPlayers.length)
        );
        if (mobCap <= 0) return rt;
        const livingCount = store.enemies.reduce(
          (acc, item) => acc + (item.state !== 'DEAD' && !item.isMinion ? 1 : 0),
          0
        );
        const distFromFogCenter = Math.hypot(
          enemy.spawnPos[0] - store.pvpFog.centerX,
          enemy.spawnPos[2] - store.pvpFog.centerZ
        );
        if (livingCount >= mobCap || distFromFogCenter > Math.max(0, store.pvpFog.radius - 3)) {
          return rt;
        }
        const nearest = getNearestLivingPlayer(
          enemy.spawnPos[0],
          enemy.spawnPos[2],
          store.gameOver || store.isSpectating
        );
        if (nearest.dist > 14) {
          rt.pos.set(...enemy.spawnPos);
          rt.vel.set(0, 0);
          rt.aiState = 'PATROL';
          rt.stateTimer = 0;
          store.respawnEnemy(enemy.id);
        }
      } else {
        const nearest = getNearestLivingPlayer(enemy.spawnPos[0], enemy.spawnPos[2], store.gameOver);
        if (nearest.dist > 16) {
          rt.pos.set(...enemy.spawnPos);
          rt.vel.set(0, 0);
          rt.aiState = 'PATROL';
          rt.stateTimer = 0;
          store.respawnEnemy(enemy.id);
        }
      }
    }
    return rt;
  }

  // Auto-despawn wild mobs inside the shrinking Toxic Fog after 2.0s (or at <= configured endgame radius) — NO loot, NO EXP!
  if (store.mode === 'PVP' && !enemy.isMinion) {
    const fog = store.pvpFog;
    const fogDist = Math.hypot(pos.x - fog.centerX, pos.z - fog.centerZ);
    const zeroR = getPvpFogZeroMobRadius();
    if (fog.radius <= zeroR || fogDist > fog.radius) {
      rt.fogOutsideSec += dt;
      if (fog.radius <= zeroR || rt.fogOutsideSec >= 2.0) {
        rt.fogOutsideSec = 0;
        store.killEnemyByFog(enemy.id);
        return rt;
      }
    } else {
      rt.fogOutsideSec = 0;
    }
  }

  // Solar Whirlwind Burn DoT tick (6 HP/s for 3s)
  const burn = gameRefs.enemyBurn.get(enemy.id);
  if (burn) {
    if (now >= burn.until) {
      gameRefs.enemyBurn.delete(enemy.id);
    } else if (now - burn.lastTickAt >= 1000) {
      burn.lastTickAt = now;
      store.applyAuthoritativeEnemyDamage(enemy.id, burn.dps, false);
    }
  }

  // Bear Trap Root (2.0s immobilization)
  const rootUntil = gameRefs.enemyRootUntil.get(enemy.id) ?? 0;
  if (now < rootUntil) {
    rt.vel.set(0, 0);
    rt.movingSpeed = 0;
    gameRefs.enemyPositions.set(enemy.id, pos);
    gameRefs.enemyYaws.set(enemy.id, rt.yaw);
    gameRefs.enemyStates.set(enemy.id, 'HURT');
    return rt;
  }

  const anyBossActive = store.bosses.some((b) => b.active && !b.defeated);
  const minionBoss = enemy.isMinion
    ? store.bosses.find((b) => b.id === (enemy.arenaId ?? 'boss-1')) ?? store.bosses[0]
    : undefined;
  const minionArenaCenter = minionBoss?.arenaCenter ?? SHRINE_CENTER;

  const nearest = getNearestLivingPlayer(
    pos.x,
    pos.z,
    store.gameOver || store.isSpectating,
    {
      enforceArenaIsolation: enemy.isMinion ? true : anyBossActive,
      observerInBossArena: Boolean(enemy.isMinion),
      arenaCenter: enemy.isMinion ? minionArenaCenter : undefined,
      respectBushStealth: true,
    }
  );
  const hasVisibleTarget = nearest.playerId !== null;
  const toPlayerX = nearest.x - pos.x;
  const toPlayerZ = nearest.z - pos.z;
  const distToPlayer = hasVisibleTarget ? Math.max(0.001, nearest.dist) : 999;

  // Open World Mobile Optimization: hibernate wild mobs ONLY when physically > 54m from ALL players
  // (ignoring bush stealth / smoke clouds so nearby monsters keep patrolling smoothly when you hide!)
  if (!enemy.isMinion && rt.aiState !== 'HURT') {
    const rawNearest = hasVisibleTarget
      ? nearest
      : getNearestLivingPlayer(pos.x, pos.z, store.gameOver || store.isSpectating, {
          respectBushStealth: false,
          ignoreShoppingPlayers: false,
        });
    if (rawNearest.playerId === null || rawNearest.dist > 54) {
      rt.vel.set(0, 0);
      rt.movingSpeed = 0;
      return rt;
    }
  }
  const dirToPlayerX = hasVisibleTarget ? toPlayerX / distToPlayer : 0;
  const dirToPlayerZ = hasVisibleTarget ? toPlayerZ / distToPlayer : 1;

  rt.stateTimer += dt;

  let targetVx = 0;
  let targetVz = 0;
  let accelLambda = 11;

  const aggroRange = enemy.aggroRange ?? tpl.aggroRange;
  const attackRange = enemy.attackRange ?? tpl.attackRange;
  const leashRange = enemy.leashRange ?? aggroRange * 1.9;
  switch (rt.aiState) {
    case 'PATROL': {
      if (hasVisibleTarget && (distToPlayer < aggroRange || enemy.isMinion)) {
        rt.aiState = 'CHASE';
        rt.stateTimer = 0;
        break;
      }
      const pdx = rt.patrolTarget.x - pos.x;
      const pdz = rt.patrolTarget.z - pos.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist < 0.6 || rt.stateTimer > 4.2) {
        const angle = Math.random() * Math.PI * 2;
        const r = 1.5 + Math.random() * 2.8;
        rt.patrolTarget.set(
          enemy.spawnPos[0] + Math.cos(angle) * r,
          0,
          enemy.spawnPos[2] + Math.sin(angle) * r
        );
        rt.stateTimer = 0;
      } else {
        const moveSpeed = tpl.speed * 0.45;
        targetVx = (pdx / pDist) * moveSpeed;
        targetVz = (pdz / pDist) * moveSpeed;
        rt.yaw = Math.atan2(pdx, pdz);
      }
      break;
    }

    case 'CHASE': {
      if (!hasVisibleTarget || (!enemy.isMinion && distToPlayer > leashRange)) {
        rt.aiState = 'PATROL';
        rt.stateTimer = 0;
        const angle = Math.random() * Math.PI * 2;
        const r = 1.8 + Math.random() * 2.8;
        rt.patrolTarget.set(
          enemy.spawnPos[0] + Math.cos(angle) * r,
          0,
          enemy.spawnPos[2] + Math.sin(angle) * r
        );
        break;
      }
      rt.yaw = Math.atan2(dirToPlayerX, dirToPlayerZ);

      if (enemy.kind === 'WISP') {
        if (distToPlayer < 4.8) {
          targetVx = -dirToPlayerX * tpl.speed * 0.85;
          targetVz = -dirToPlayerZ * tpl.speed * 0.85;
        } else if (distToPlayer > 8.6) {
          targetVx = dirToPlayerX * tpl.speed;
          targetVz = dirToPlayerZ * tpl.speed;
        } else if (rt.stateTimer >= 0.45) {
          rt.aiState = 'TELEGRAPH';
          rt.stateTimer = 0;
          rt.attackDir.set(dirToPlayerX, 0, dirToPlayerZ);
        }
      } else if (enemy.kind === 'WOLF') {
        if (distToPlayer <= attackRange) {
          rt.aiState = 'TELEGRAPH';
          rt.stateTimer = 0;
          rt.attackDir.set(dirToPlayerX, 0, dirToPlayerZ);
          rt.attackHitDone = false;
        } else {
          const strafe = Math.sin(t * 2.4 + pos.x) * 0.28;
          const mx = dirToPlayerX - dirToPlayerZ * strafe;
          const mz = dirToPlayerZ + dirToPlayerX * strafe;
          const mLen = Math.hypot(mx, mz) || 1;
          targetVx = (mx / mLen) * tpl.speed;
          targetVz = (mz / mLen) * tpl.speed;
        }
      } else {
        if (distToPlayer <= attackRange) {
          rt.aiState = 'TELEGRAPH';
          rt.stateTimer = 0;
          rt.attackDir.set(dirToPlayerX, 0, dirToPlayerZ);
          rt.attackHitDone = false;
        } else {
          targetVx = dirToPlayerX * tpl.speed;
          targetVz = dirToPlayerZ * tpl.speed;
        }
      }
      break;
    }

    case 'TELEGRAPH': {
      // Cancel wind-up immediately if player stepped into a stealth bush or smoke cloud!
      if (!hasVisibleTarget) {
        rt.aiState = 'PATROL';
        rt.stateTimer = 0;
        const angle = Math.random() * Math.PI * 2;
        const r = 1.8 + Math.random() * 2.8;
        rt.patrolTarget.set(
          enemy.spawnPos[0] + Math.cos(angle) * r,
          0,
          enemy.spawnPos[2] + Math.sin(angle) * r
        );
        break;
      }
      rt.yaw = Math.atan2(dirToPlayerX, dirToPlayerZ);
      rt.attackDir.set(dirToPlayerX, 0, dirToPlayerZ);

      const telegraphDur = enemy.kind === 'SLIME' ? 0.45 : enemy.kind === 'WISP' ? 0.6 : 0.35;
      if (rt.stateTimer >= telegraphDur) {
        rt.aiState = 'ATTACK';
        rt.stateTimer = 0;
        rt.attackHitDone = false;

        if (enemy.kind === 'WISP') {
          const boltSpeed = 12.5;
          const nightDmgMult = gameRefs.isNight ? 1.25 : 1.0;
          const bolt = {
            owner: 'ENEMY' as const,
            kind: 'WISP_BOLT' as const,
            position: [pos.x, 1.15, pos.z] as [number, number, number],
            velocity: [rt.attackDir.x * boltSpeed, 0, rt.attackDir.z * boltSpeed] as [
              number,
              number,
              number,
            ],
            damage: Math.round(enemy.attack * nightDmgMult),
            radius: 0.45,
            color: '#00d2d3',
            maxLifeMs: 2200,
          };
          store.spawnProjectile(bolt);
          if (store.mode === 'COOP' || store.mode === 'PVP') {
            multiplayerClient.sendGameEvent('SPAWN_PROJECTILE', { projectile: bolt }, 'OTHERS');
          }
          rt.aiState = 'COOLDOWN';
          rt.stateTimer = 0;
        }
      }
      break;
    }

    case 'ATTACK': {
      // Abort lunge cleanly if target vanished into a stealth bush or smoke cloud!
      if (!hasVisibleTarget) {
        rt.attackHitDone = true;
        rt.aiState = 'PATROL';
        rt.stateTimer = 0;
        break;
      }
      accelLambda = 24;
      const isSlime = enemy.kind === 'SLIME';
      const isWolf = enemy.kind === 'WOLF';
      if (isSlime || isWolf) {
        const lungeMult = isSlime ? 3.1 : 2.9;
        const lungeSpeed = tpl.speed * lungeMult;
        targetVx = rt.attackDir.x * lungeSpeed;
        targetVz = rt.attackDir.z * lungeSpeed;

        // Generous lunge hit check so dashing mobs reliably connect with both Host & Guests
        const triggerDist = isSlime ? 1.85 : 2.05;
        const aoeRadius = isSlime ? 2.2 : 2.45;
        const attackDur = isSlime ? 0.28 : 0.32;

        if (!rt.attackHitDone && distToPlayer < triggerDist) {
          rt.attackHitDone = true;
          const nightDmgMult = gameRefs.isNight ? 1.25 : 1.0;
          const effectiveDamage = Math.round(enemy.attack * nightDmgMult);
          const lp = gameRefs.playerPosition;
          const localStealthed = Boolean(gameRefs.localBushId) && now >= gameRefs.stealthBrokenUntil;
          const arenaOk = enemy.isMinion
            ? isPointInSpecificBossArena(lp.x, lp.z, minionArenaCenter)
            : !anyBossActive ||
              !store.bosses.some(
                (b) => b.active && !b.defeated && isPointInSpecificBossArena(lp.x, lp.z, b.arenaCenter)
              );
          if (
            arenaOk &&
            !localStealthed &&
            !store.isSpectating &&
            Math.hypot(lp.x - pos.x, lp.z - pos.z) < triggerDist
          ) {
            store.damagePlayer(effectiveDamage, undefined, enemy.name);
          }
          if (store.mode === 'COOP' || store.mode === 'PVP') {
            multiplayerClient.sendGameEvent(
              'DAMAGE_PLAYER_AOE',
              {
                x: pos.x,
                z: pos.z,
                radius: aoeRadius + 0.75,
                damage: effectiveDamage,
                targetPlayerId: nearest.playerId !== 'LOCAL' ? nearest.playerId : undefined,
                fromBossArena: Boolean(enemy.isMinion),
                arenaId: enemy.isMinion ? enemy.arenaId ?? 'boss-1' : undefined,
                sourceLabel: enemy.name,
              },
              'OTHERS'
            );
          }
        }
        if (rt.stateTimer >= attackDur) {
          rt.aiState = 'COOLDOWN';
          rt.stateTimer = 0;
        }
      }
      break;
    }

    case 'COOLDOWN': {
      const cd = enemy.kind === 'WISP' ? 1.35 : enemy.kind === 'WOLF' ? 0.9 : 1.05;
      if (rt.stateTimer >= cd) {
        rt.aiState = 'CHASE';
        rt.stateTimer = 0;
      }
      break;
    }

    default:
      rt.aiState = 'PATROL';
  }

  // Smooth damped velocity + soft mob-to-mob separation steering so packs fan out instead of stacking
  const myRadius = getEnemySeparationRadius(enemy);
  let sepSteerX = 0;
  let sepSteerZ = 0;
  const allEnemies = store.enemies;
  for (let i = 0; i < allEnemies.length; i++) {
    const other = allEnemies[i];
    if (other.id === enemy.id || other.state === 'DEAD') continue;
    const otherPos = gameRefs.enemyPositions.get(other.id);
    if (!otherPos) continue;
    const dx = pos.x - otherPos.x;
    const dz = pos.z - otherPos.z;
    const minDist = myRadius + getEnemySeparationRadius(other) + 0.18;
    const softDist = minDist * 1.35;
    const distSq = dx * dx + dz * dz;
    if (distSq < softDist * softDist) {
      if (distSq > 0.0001) {
        const d = Math.sqrt(distSq);
        const weight = (softDist - d) / softDist;
        sepSteerX += (dx / d) * weight * 3.8;
        sepSteerZ += (dz / d) * weight * 3.8;
      } else {
        const ang = hashIdToAngle(enemy.id);
        sepSteerX += Math.cos(ang) * 2.5;
        sepSteerZ += Math.sin(ang) * 2.5;
      }
    }
  }

  rt.vel.x = THREE.MathUtils.damp(rt.vel.x, targetVx + sepSteerX, accelLambda, dt);
  rt.vel.y = THREE.MathUtils.damp(rt.vel.y, targetVz + sepSteerZ, accelLambda, dt);
  pos.x += rt.vel.x * dt;
  pos.z += rt.vel.y * dt;
  rt.movingSpeed = Math.hypot(rt.vel.x, rt.vel.y);

  // Knockback impulse
  const kb = gameRefs.enemyKnockbacks.get(enemy.id);
  if (kb && kb.lengthSq() > 0.01) {
    pos.x += kb.x * dt;
    pos.z += kb.z * dt;
    kb.x = THREE.MathUtils.damp(kb.x, 0, 10, dt);
    kb.z = THREE.MathUtils.damp(kb.z, 0, 10, dt);
  }

  // Hard pairwise penetration resolution: guarantee mobs never overlap or obscure each other
  for (let i = 0; i < allEnemies.length; i++) {
    const other = allEnemies[i];
    if (other.id === enemy.id || other.state === 'DEAD') continue;
    const otherPos = gameRefs.enemyPositions.get(other.id);
    if (!otherPos) continue;
    const dx = pos.x - otherPos.x;
    const dz = pos.z - otherPos.z;
    const minDist = myRadius + getEnemySeparationRadius(other) + 0.16;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      let nx: number;
      let nz: number;
      let overlap: number;
      if (distSq > 0.0001) {
        const d = Math.sqrt(distSq);
        nx = dx / d;
        nz = dz / d;
        overlap = minDist - d;
      } else {
        const ang = hashIdToAngle(enemy.id);
        nx = Math.cos(ang);
        nz = Math.sin(ang);
        overlap = minDist * 0.5;
      }
      const push = overlap * 0.55;
      pos.x += nx * push;
      pos.z += nz * push;
      otherPos.x -= nx * (overlap * 0.45);
      otherPos.z -= nz * (overlap * 0.45);
    }
  }

  // Also prevent minions from overlapping inside a living Boss's body
  if (enemy.isMinion) {
    for (let i = 0; i < store.bosses.length; i++) {
      const b = store.bosses[i];
      if (!b.active || b.defeated) continue;
      const bPos = gameRefs.bossPositions.get(b.id);
      if (!bPos) continue;
      const dx = pos.x - bPos.x;
      const dz = pos.z - bPos.z;
      const minBossDist = myRadius + 2.1;
      const dSq = dx * dx + dz * dz;
      if (dSq < minBossDist * minBossDist && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        pos.x = bPos.x + (dx / d) * minBossDist;
        pos.z = bPos.z + (dz / d) * minBossDist;
      }
    }
  }

  // Arena & dynamic world bounds
  const halfSize = getActiveWorldHalfSize();
  pos.x = THREE.MathUtils.clamp(pos.x, -halfSize + 2.5, halfSize - 2.5);
  pos.z = THREE.MathUtils.clamp(pos.z, -halfSize + 2.5, halfSize - 2.5);
  if (!enemy.isMinion) {
    // Keep Start Clearing sanctuary circle safe in Solo & Co-op without cutting off SW/SE forest flanks!
    if (store.mode !== 'PVP') {
      const scx = pos.x - START_CLEARING_SAFE_CENTER[0];
      const scz = pos.z - START_CLEARING_SAFE_CENTER[1];
      const scDist = Math.hypot(scx, scz);
      const minStartR = START_CLEARING_SAFE_RADIUS - 0.8;
      if (scDist < minStartR && scDist > 0.01) {
        pos.x = START_CLEARING_SAFE_CENTER[0] + (scx / scDist) * minStartR;
        pos.z = START_CLEARING_SAFE_CENTER[1] + (scz / scDist) * minStartR;
      }
    }
    const minOutR = SHRINE_WALL_RADIUS + 1.4;
    const arenas = getActiveBossArenas();
    for (let i = 0; i < arenas.length; i++) {
      const ac = arenas[i].center;
      const sdx = pos.x - ac[0];
      const sdz = pos.z - ac[1];
      const sDist = Math.hypot(sdx, sdz);
      if (sDist < minOutR && sDist > 0.01) {
        pos.x = ac[0] + (sdx / sDist) * minOutR;
        pos.z = ac[1] + (sdz / sDist) * minOutR;
      }
    }
  } else {
    const sdx = pos.x - minionArenaCenter[0];
    const sdz = pos.z - minionArenaCenter[1];
    const sDist = Math.hypot(sdx, sdz);
    const maxInR = SHRINE_WALL_RADIUS - 1.3;
    if (sDist > maxInR && sDist > 0.01) {
      pos.x = minionArenaCenter[0] + (sdx / sDist) * maxInR;
      pos.z = minionArenaCenter[1] + (sdz / sDist) * maxInR;
    }
  }

  gameRefs.enemyYaws.set(enemy.id, rt.yaw);
  gameRefs.enemyStates.set(enemy.id, rt.aiState);
  return rt;
}
