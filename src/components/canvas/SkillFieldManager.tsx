import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { computeDamageZoneWorldCenter, testTargetInDamageZone } from '../../../shared/characterSkillEngine.mjs';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';
import { useCharacterStore } from '../../store/useCharacterStore';
import { getBossArenaAtPoint } from '../../data/worldLayout';
import { SkillFieldVfx3D } from '../shared/CharacterSkillVfx3D';

const _zoneCenter = { x: 0, z: 0 };

/**
 * Zero-allocation 60Hz Persistent Skill Field Simulator & 3D Renderer.
 * Handles Heal Zones, Ally Buff Zones, Slow Zones, Persistent DoT (Poison/Burn/Frost),
 * Root/Stun Zones, Vulnerability Zones, and Vortex Pull / Knockback fields for Solo, Co-op, and PvP.
 */
export function SkillFieldManager() {
  // Subscribe only when fields are added/expired so React never re-renders per frame
  useCharacterStore((s) => s.skillFieldVersion);
  const lastPruneRef = useRef(0);

  useFrame((_, rawDt) => {
    void Math.min(rawDt, 0.05);
    const fields = gameRefs.activeSkillFields;
    if (fields.length === 0) return;

    const nowWall = Date.now();
    const store = useGameStore.getState();
    if (store.gameOver || store.pvpMatchEnded) {
      if (fields.length > 0) {
        fields.length = 0;
        useCharacterStore.getState().bumpSkillFieldVersion();
      }
      return;
    }

    let pruned = false;
    for (let i = fields.length - 1; i >= 0; i--) {
      const f = fields[i];
      if (nowWall >= f.expiresAt) {
        fields.splice(i, 1);
        pruned = true;
        continue;
      }

      // Update anchor if followCaster is enabled
      if (f.effect.followCaster) {
        if (f.isLocalCaster) {
          f.casterX = gameRefs.playerPosition.x;
          f.casterZ = gameRefs.playerPosition.z;
          f.casterYaw = gameRefs.playerYaw;
        } else {
          const rp = gameRefs.remotePlayers.get(f.casterId);
          if (rp) {
            f.casterX = rp.currentPos.x;
            f.casterZ = rp.currentPos.z;
            f.casterYaw = rp.currentYaw;
          }
        }
      }

      const tickMs = Math.max(200, Math.round((f.effect.tickIntervalSec || 0.75) * 1000));
      if (nowWall - f.lastTickAt < tickMs) continue;
      f.lastTickAt = nowWall;

      const eff = f.effect;
      const team = eff.targetTeam;
      const canAffectAllies = team === 'ALLY' || team === 'ALL' || (team === 'SELF' && f.isLocalCaster);
      const canAffectEnemies = team === 'ENEMY' || team === 'ALL';
      const statusMs = Math.max(400, Math.round((eff.statusDurationSec || 2.0) * 1000));

      computeDamageZoneWorldCenter(f.casterX, f.casterZ, f.casterYaw, eff, _zoneCenter);

      // 1) ALLY / SELF EFFECTS (Local player receives Heal / Buff if standing inside an allied field!)
      const localIsAlly = f.isLocalCaster || (store.mode === 'COOP' && f.isFromAlly);
      if (canAffectAllies && localIsAlly) {
        const px = gameRefs.playerPosition.x;
        const pz = gameRefs.playerPosition.z;
        const inside =
          team === 'SELF'
            ? f.isLocalCaster
            : testTargetInDamageZone(f.casterX, f.casterZ, f.casterYaw, eff, px, pz, 0.55);

        if (inside) {
          if (eff.effectType === 'HEAL_ZONE' && eff.healPct > 0) {
            store.applyLocalAllyHeal(eff.healPct, [px, gameRefs.playerPosition.y + 1.85, pz]);
          }
          if (eff.effectType === 'BUFF_ZONE') {
            store.applyLocalAllyBuff({
              durationMs: Math.max(tickMs + 450, statusMs),
              buffStats: eff.buffStats,
              speedMult: eff.speedMult,
              atkMult: eff.atkMult,
              damageReductionPct: eff.damageReductionPct,
              staminaRegenMult: eff.staminaRegenMult,
            });
          }
        }
      }

      // 2) PVP ENEMY FIELD HITTING LOCAL PLAYER (when a PvP rival cast an enemy field)
      if (canAffectEnemies && !f.isLocalCaster && store.mode === 'PVP' && !f.isFromAlly) {
        const px = gameRefs.playerPosition.x;
        const pz = gameRefs.playerPosition.z;
        if (testTargetInDamageZone(f.casterX, f.casterZ, f.casterYaw, eff, px, pz, 0.55)) {
          if (eff.effectType === 'SLOW_ZONE' && eff.slowPct > 0) {
            store.applyLocalSkillSlow(Math.max(tickMs + 400, statusMs), eff.slowPct);
          }
          if (eff.effectType === 'STUN_ROOT') {
            gameRefs.rootedUntil = Math.max(gameRefs.rootedUntil, performance.now() + Math.min(1800, statusMs));
          }
        }
      }

      // 3) ENEMY EFFECTS (Caster client resolves damage/debuffs on mobs, bosses, and PvP rivals)
      if (!canAffectEnemies || !f.isLocalCaster) continue;

      const weapon = store.player.equippedMelee;
      const localArena = getBossArenaAtPoint(_zoneCenter.x, _zoneCenter.z);
      const localBoss = localArena
        ? store.bosses.find((b) => b.id === localArena.arenaId && b.active && !b.defeated)
        : null;
      const localDomain = localBoss ? localArena!.arenaId : null;
      const dmgMult = Math.max(0, eff.damageMult || 0) * f.atkBuffAtCast;

      // Mobs
      for (let ei = 0; ei < store.enemies.length; ei++) {
        const enemy = store.enemies[ei];
        if (enemy.state === 'DEAD' || enemy.hp <= 0) continue;
        const ePos = gameRefs.enemyPositions.get(enemy.id);
        const ex = ePos ? ePos.x : enemy.position[0];
        const ez = ePos ? ePos.z : enemy.position[2];

        const eArena = getBossArenaAtPoint(ex, ez);
        const eBoss = eArena ? store.bosses.find((b) => b.id === eArena.arenaId && b.active && !b.defeated) : null;
        if ((eBoss ? eArena!.arenaId : null) !== localDomain) continue;

        if (!testTargetInDamageZone(f.casterX, f.casterZ, f.casterYaw, eff, ex, ez, 0.85)) continue;

        // Knockback or Vortex Pull direction
        let kbDir: [number, number] | undefined;
        if (Math.abs(eff.knockback) > 0.05) {
          const dx = ex - _zoneCenter.x;
          const dz = ez - _zoneCenter.z;
          const len = Math.hypot(dx, dz) || 1;
          const sign = eff.knockback >= 0 ? 1 : -1;
          const scale = Math.min(2.0, Math.abs(eff.knockback) * 0.35);
          kbDir = [(dx / len) * sign * scale, (dz / len) * sign * scale];
        }

        if (dmgMult > 0.01) {
          store.damageEnemy(enemy.id, weapon, dmgMult, kbDir);
        } else if (kbDir) {
          const kb = gameRefs.enemyKnockbacks.get(enemy.id);
          if (kb) {
            kb.x += kbDir[0] * 4.5;
            kb.z += kbDir[1] * 4.5;
          }
        }

        if (eff.effectType === 'SLOW_ZONE' && eff.slowPct > 0) {
          store.applyEnemySlow(enemy.id, Math.max(tickMs + 450, statusMs), eff.slowPct);
        }
        if (eff.effectType === 'STUN_ROOT') {
          store.applyEnemyRoot(enemy.id, Math.min(2500, statusMs));
        }
        if (eff.effectType === 'DEBUFF_VULNERABLE' && eff.vulnerablePct > 0) {
          store.applyEnemyVulnerable(enemy.id, Math.max(tickMs + 600, statusMs), eff.vulnerablePct);
        }
      }

      // Bosses
      for (let bi = 0; bi < store.bosses.length; bi++) {
        const b = store.bosses[bi];
        if (!b.active || b.defeated || localDomain !== b.id) continue;
        const bp = gameRefs.bossPositions.get(b.id);
        const bx = bp ? bp.x : b.position[0];
        const bz = bp ? bp.z : b.position[2];
        if (!testTargetInDamageZone(f.casterX, f.casterZ, f.casterYaw, eff, bx, bz, 1.9)) continue;

        if (dmgMult > 0.01) {
          store.damageBoss(weapon, dmgMult, undefined, b.id);
        }
        if (eff.effectType === 'SLOW_ZONE' && eff.slowPct > 0) {
          store.applyBossSlow(Math.max(tickMs + 450, statusMs), eff.slowPct, b.id);
        }
        if (eff.effectType === 'DEBUFF_VULNERABLE' && eff.vulnerablePct > 0) {
          store.applyBossVulnerable(Math.max(tickMs + 600, statusMs), eff.vulnerablePct, b.id);
        }
      }

      // PvP Rival Players
      if (store.mode === 'PVP' && dmgMult > 0.01) {
        for (const rp of gameRefs.remotePlayers.values()) {
          if (!rp.alive || rp.hp <= 0 || rp.playerState === 'DEAD') continue;
          if (!testTargetInDamageZone(f.casterX, f.casterZ, f.casterYaw, eff, rp.currentPos.x, rp.currentPos.z, 0.85)) {
            continue;
          }
          const dx = rp.currentPos.x - _zoneCenter.x;
          const dz = rp.currentPos.z - _zoneCenter.z;
          const len = Math.hypot(dx, dz) || 1;
          store.damageRemotePlayer(rp.id, weapon, dmgMult, [dx / len, dz / len]);
        }
      }
    }

    if (pruned && nowWall - lastPruneRef.current > 80) {
      lastPruneRef.current = nowWall;
      useCharacterStore.getState().bumpSkillFieldVersion();
    }
  });

  const fields = gameRefs.activeSkillFields;
  if (fields.length === 0) return null;

  return (
    <group>
      {fields.map((f) => {
        if (f.effect.vfxEnabled === false) return null;
        const sinY = Math.sin(f.casterYaw);
        const cosY = Math.cos(f.casterYaw);
        const ox = f.effect.offsetX || 0;
        const oz = f.effect.offsetZ || 0;
        const cx = f.casterX + ox * cosY + oz * sinY;
        const cz = f.casterZ - ox * sinY + oz * cosY;
        return (
          <group key={f.id} position={[cx, 0.03, cz]} rotation={[0, f.casterYaw, 0]}>
            <SkillFieldVfx3D
              style={f.vfxStyle}
              colorHex={f.vfxColorHex}
              radius={f.effect.radius}
              createdAt={f.createdAt}
              expiresAt={f.expiresAt}
            />
          </group>
        );
      })}
    </group>
  );
}
