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
import {
  constrainLiveCreatureToHabitat,
  getCachedWorldBridges,
  sampleLiveWaterAt,
  sampleLiveWaterBodyAt,
} from '../data/worldRegionsStore';
import { isPointOnBridge } from '../../shared/worldRegions.mjs';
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
  provokedUntil: number;
  provokedByPlayerId: string | null;
  isSwimming: boolean;
  elevationY: number;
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
      provokedUntil: 0,
      provokedByPlayerId: null,
      isSwimming: false,
      elevationY: 0,
    };
    gameRefs.enemyAiRuntime.set(enemy.id, rt);
  }
  gameRefs.enemyPositions.set(enemy.id, rt.pos);
  return rt;
}

/**
 * Immediately provokes an enemy (and optionally nearby pack allies within callForHelpRadius)
 * so monsters hit from outside their aggro radius immediately detect and chase the attacker.
 */
export function provokeEnemyRuntime(
  enemy: EnemyEntity,
  now: number,
  attackerId?: string | null,
  allEnemies?: EnemyEntity[]
): void {
  const rt = getOrCreateEnemyRuntime(enemy);
  rt.provokedUntil = Math.max(rt.provokedUntil, now + 12000);
  rt.provokedByPlayerId = attackerId || 'LOCAL';
  if (rt.aiState === 'PATROL') {
    rt.aiState = 'CHASE';
    rt.stateTimer = 0;
  }

  // Optional pack call-for-help propagation from creature definition
  const def = enemy.creatureId ? getLiveCreatureAssetById(enemy.creatureId) : undefined;
  const helpRadius = def?.ai?.callForHelpRadius ?? 0;
  if (helpRadius > 0 && Array.isArray(allEnemies) && allEnemies.length > 1) {
    const rSq = helpRadius * helpRadius;
    for (let i = 0; i < allEnemies.length; i++) {
      const ally = allEnemies[i];
      if (ally.id === enemy.id || ally.state === 'DEAD') continue;
      if (enemy.regionId && ally.regionId && ally.regionId !== enemy.regionId) continue;
      const allyPos = gameRefs.enemyPositions.get(ally.id);
      const ax = allyPos ? allyPos.x : ally.position[0];
      const az = allyPos ? allyPos.z : ally.position[2];
      const dx = ax - rt.pos.x;
      const dz = az - rt.pos.z;
      if (dx * dx + dz * dz <= rSq) {
        const allyRt = getOrCreateEnemyRuntime(ally);
        allyRt.provokedUntil = Math.max(allyRt.provokedUntil, now + 9000);
        allyRt.provokedByPlayerId = attackerId || 'LOCAL';
        if (allyRt.aiState === 'PATROL') {
          allyRt.aiState = 'CHASE';
          allyRt.stateTimer = 0;
        }
      }
    }
  }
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
  const prevX = pos.x;
  const prevZ = pos.z;
  const creatureDef = enemy.creatureId ? getLiveCreatureAssetById(enemy.creatureId) : undefined;
  const habitat = creatureDef?.ai?.habitat ?? enemy.habitat ?? 'LAND';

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

  const isProvoked = now < rt.provokedUntil;

  // Open World Mobile Optimization: hibernate wild mobs ONLY when physically > 54m from ALL players
  // (ignoring bush stealth / smoke clouds so nearby monsters keep patrolling smoothly when you hide!)
  if (!enemy.isMinion && rt.aiState !== 'HURT' && !isProvoked) {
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
  const targetOnBridge =
    hasVisibleTarget && sampleLiveWaterAt(nearest.x, nearest.z).onBridge;
  const bridgeReachBonus =
    targetOnBridge && (habitat === 'WATER' || rt.isSwimming) ? 0.85 : 0;
  const attackRange = (enemy.attackRange ?? tpl.attackRange) + bridgeReachBonus;
  const leashRange = enemy.leashRange ?? aggroRange * 1.9;
  const effectiveLeash = isProvoked ? Math.max(leashRange, 44) : leashRange;
  switch (rt.aiState) {
    case 'PATROL': {
      if (hasVisibleTarget && (distToPlayer < aggroRange || enemy.isMinion || isProvoked)) {
        rt.aiState = 'CHASE';
        rt.stateTimer = 0;
        break;
      }
      const pdx = rt.patrolTarget.x - pos.x;
      const pdz = rt.patrolTarget.z - pos.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist < 0.6 || rt.stateTimer > 4.2) {
        let pickedX = enemy.spawnPos[0];
        let pickedZ = enemy.spawnPos[2];
        for (let attempt = 0; attempt < 6; attempt++) {
          const angle = Math.random() * Math.PI * 2;
          const r = 1.5 + Math.random() * (habitat === 'WATER' ? 4.2 : 2.8);
          const cx = enemy.spawnPos[0] + Math.cos(angle) * r;
          const cz = enemy.spawnPos[2] + Math.sin(angle) * r;
          const wb = sampleLiveWaterBodyAt(cx, cz);
          if (habitat === 'WATER') {
            if (!wb.inWater || isPointOnBridge(cx, cz, getCachedWorldBridges(), 1.25)) continue;
          }
          if (habitat === 'LAND' && wb.inWater) continue;
          pickedX = cx;
          pickedZ = cz;
          break;
        }
        rt.patrolTarget.set(pickedX, 0, pickedZ);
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
      if (!hasVisibleTarget || (!enemy.isMinion && distToPlayer > effectiveLeash)) {
        rt.aiState = 'PATROL';
        rt.stateTimer = 0;
        rt.provokedUntil = 0;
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
      // Direction and position are locked once TELEGRAPH begins so mobs cannot rotate or slide while casting
      accelLambda = 24;
      const telegraphDur = enemy.kind === 'SLIME' ? 0.45 : enemy.kind === 'WISP' ? 0.6 : 0.35;
      if (rt.stateTimer >= telegraphDur) {
        rt.aiState = 'ATTACK';
        rt.stateTimer = 0;
        rt.attackHitDone = false;

        if (enemy.kind === 'WISP') {
          const boltSpeed = creatureDef?.skills?.projectileSpeed ?? 12.5;
          const boltColor = creatureDef?.skills?.projectileColor || '#00d2d3';
          const nightDmgMult = gameRefs.isNight ? 1.25 : 1.0;
          const bolt = {
            owner: 'ENEMY' as const,
            kind: 'WISP_BOLT' as const,
            position: [pos.x, targetOnBridge ? 1.35 : 1.15, pos.z] as [number, number, number],
            velocity: [rt.attackDir.x * boltSpeed, 0, rt.attackDir.z * boltSpeed] as [
              number,
              number,
              number,
            ],
            damage: Math.round(enemy.attack * nightDmgMult),
            radius: 0.45,
            color: boltColor,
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

        // Generous lunge hit check so dashing mobs (and aquatic mobs attacking players on bridges) reliably connect
        const triggerDist = (isSlime ? 1.85 : 2.05) + bridgeReachBonus;
        const aoeRadius = (isSlime ? 2.2 : 2.45) + bridgeReachBonus;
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

  // Smooth damped velocity + soft mob-to-mob separation steering (disabled during TELEGRAPH so casting mobs stay planted)
  const myRadius = getEnemySeparationRadius(enemy);
  let sepSteerX = 0;
  let sepSteerZ = 0;
  const allEnemies = store.enemies;
  if (rt.aiState !== 'TELEGRAPH') {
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
  }

  // Apply skill Slow Zone debuff (clamped 0.2..1.0, zero allocations)
  let slowMult = 1.0;
  const slowEntry = gameRefs.enemySlow.get(enemy.id);
  if (slowEntry) {
    if (now >= slowEntry.until) {
      gameRefs.enemySlow.delete(enemy.id);
    } else {
      slowMult = Math.max(0.2, Math.min(1.0, slowEntry.mult));
    }
  }

  rt.vel.x = THREE.MathUtils.damp(rt.vel.x, targetVx * slowMult + sepSteerX, accelLambda, dt);
  rt.vel.y = THREE.MathUtils.damp(rt.vel.y, targetVz * slowMult + sepSteerZ, accelLambda, dt);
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

  // Enforce creature habitat rules (LAND blocked from water, WATER locked in rivers/lakes & blocked from bridges, AMPHIBIOUS swims in water)
  if (!enemy.isMinion) {
    const habRes = constrainLiveCreatureToHabitat(pos.x, pos.z, prevX, prevZ, habitat);
    pos.x = habRes.x;
    pos.z = habRes.z;
    if (habRes.clamped) {
      const nx = habRes.normalX ?? 0;
      const nz = habRes.normalZ ?? 0;
      const nLenSq = nx * nx + nz * nz;
      if (nLenSq > 0.01) {
        // Cancel ONLY the outward velocity component so aquatic/land mobs slide smoothly along shorelines & bridge edges (zero jitter!)
        const vn = rt.vel.x * nx + rt.vel.y * nz;
        if (vn < 0) {
          rt.vel.x -= vn * nx;
          rt.vel.y -= vn * nz;
        }
        const kbCur = gameRefs.enemyKnockbacks.get(enemy.id);
        if (kbCur) {
          const kbn = kbCur.x * nx + kbCur.z * nz;
          if (kbn < 0) {
            kbCur.x -= kbn * nx;
            kbCur.z -= kbn * nz;
          }
        }
      } else {
        rt.vel.set(0, 0);
      }
      rt.movingSpeed = Math.hypot(rt.vel.x, rt.vel.y);
    }
    rt.isSwimming = habRes.isSwimming;
    rt.elevationY = habRes.elevationY;
  } else {
    rt.isSwimming = false;
    rt.elevationY = 0;
  }

  gameRefs.enemyYaws.set(enemy.id, rt.yaw);
  gameRefs.enemyStates.set(enemy.id, rt.aiState);
  return rt;
}
