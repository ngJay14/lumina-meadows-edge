import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { multiplayerClient } from '../../net/multiplayerClient';
import { BossNetSnapshot, EnemyNetSnapshot, WorldNetSnapshot } from '../../types/game';
import { stepHostEnemyAi } from '../../utils/enemyAi';
import { recordSoloMatchResult } from '../../net/dbClient';

function buildLocalPlayerPacket(now: number) {
  const store = useGameStore.getState();
  const p = gameRefs.playerPosition;
  return {
    position: [
      Number(p.x.toFixed(2)),
      Number(p.y.toFixed(2)),
      Number(p.z.toFixed(2)),
    ] as [number, number, number],
    yaw: Number(gameRefs.playerYaw.toFixed(3)),
    playerState: store.playerState,
    hp: store.player.currentHp,
    maxHp: store.player.maxHp,
    level: store.player.level,
    meleeColor: store.player.equippedMelee.colorHex,
    meleeType: store.player.equippedMelee.type,
    meleeRarity: store.player.equippedMelee.rarity,
    bowColor: store.player.equippedBow.colorHex,
    isAttacking: gameRefs.isAttackingLocal,
    usingBow: gameRefs.usingBowLocal,
    isDodging: gameRefs.isInvincible,
    comboStep: store.comboStep,
    hurtFlash: now < gameRefs.playerHurtFlashUntil,
    stealthBroken: now < gameRefs.stealthBrokenUntil,
    isSpawnProtected: now < gameRefs.spawnProtectionUntil,
    isDowned: store.playerState === 'DOWNED',
    downedRemainingSec:
      store.playerState === 'DOWNED' && gameRefs.downedUntil > now
        ? Number(((gameRefs.downedUntil - now) / 1000).toFixed(1))
        : 0,
    isRooted: now < gameRefs.rootedUntil,
    hasWindBuff: now < gameRefs.windBuffUntil || now < gameRefs.windStepUntil,
    torchActive: now < gameRefs.torchUntil,
    inForge: store.forgeOpen || store.pendingPerkChoices.length > 0,
    damageDealt: gameRefs.matchDamageDealt,
    damageTaken: gameRefs.matchDamageTaken,
    healingDone: gameRefs.matchHealingDone,
    deaths: gameRefs.matchDeaths,
    deathCause: gameRefs.deathCause,
  };
}

function buildHostWorldSnapshot(): WorldNetSnapshot {
  const store = useGameStore.getState();
  const enemies: EnemyNetSnapshot[] = store.enemies.map((e) => {
    const livePos = gameRefs.enemyPositions.get(e.id);
    const liveYaw = gameRefs.enemyYaws.get(e.id) ?? 0;
    const liveState = e.state === 'DEAD' ? 'DEAD' : gameRefs.enemyStates.get(e.id) ?? e.state;
    return {
      id: e.id,
      kind: e.kind,
      name: e.name,
      level: e.level ?? 1,
      spawnPos: e.spawnPos,
      position: livePos
        ? [
            Number(livePos.x.toFixed(2)),
            Number(livePos.y.toFixed(2)),
            Number(livePos.z.toFixed(2)),
          ]
        : e.position,
      yaw: Number(liveYaw.toFixed(3)),
      hp: e.hp,
      maxHp: e.maxHp,
      state: liveState,
      hurtFlashUntil: e.hurtFlashUntil,
      isMinion: e.isMinion,
      arenaId: e.arenaId,
    };
  });

  const bosses: BossNetSnapshot[] = store.bosses.map((b) => {
    const livePos = gameRefs.bossPositions.get(b.id);
    const liveYaw = gameRefs.bossYaws.get(b.id) ?? 0;
    return {
      id: b.id,
      arenaId: b.arenaId,
      arenaIndex: b.arenaIndex,
      arenaCenter: b.arenaCenter,
      name: b.name,
      active: b.active,
      defeated: b.defeated,
      phase: b.phase,
      hp: b.hp,
      maxHp: b.maxHp,
      position: livePos
        ? [
            Number(livePos.x.toFixed(2)),
            Number(livePos.y.toFixed(2)),
            Number(livePos.z.toFixed(2)),
          ]
        : b.position,
      yaw: Number(liveYaw.toFixed(3)),
      state: b.state,
      currentSkill: b.currentSkill,
      telegraphPos: b.telegraphPos,
      telegraphTargets: b.telegraphTargets,
      telegraphRadius: b.telegraphRadius,
      hurtFlashUntil: b.hurtFlashUntil,
    };
  });

  const primaryBoss: BossNetSnapshot = bosses[0] ?? {
    id: store.boss.id,
    arenaId: store.boss.arenaId,
    arenaIndex: store.boss.arenaIndex,
    arenaCenter: store.boss.arenaCenter,
    name: store.boss.name,
    active: store.boss.active,
    defeated: store.boss.defeated,
    phase: store.boss.phase,
    hp: store.boss.hp,
    maxHp: store.boss.maxHp,
    position: [
      Number(gameRefs.bossPosition.x.toFixed(2)),
      Number(gameRefs.bossPosition.y.toFixed(2)),
      Number(gameRefs.bossPosition.z.toFixed(2)),
    ],
    yaw: Number(gameRefs.bossYaw.toFixed(3)),
    state: store.boss.state,
    currentSkill: store.boss.currentSkill,
    telegraphPos: store.boss.telegraphPos,
    telegraphTargets: store.boss.telegraphTargets,
    telegraphRadius: store.boss.telegraphRadius,
    hurtFlashUntil: store.boss.hurtFlashUntil,
  };

  return {
    enemies,
    boss: primaryBoss,
    bosses,
    bossArenas: store.bossArenas,
    difficultyConfig: store.difficultyConfig,
    shrineLit: store.shrineLit,
    chestOpened: store.chestOpened,
    droppedItems: store.droppedItems,
    fog: store.mode === 'PVP' ? store.pvpFog : undefined,
    dayNight: {
      isNight: gameRefs.isNight,
      nightFactor: Number(gameRefs.nightFactor.toFixed(3)),
      remainingSec: Math.max(0, Math.round(gameRefs.dayNightRemainingSec)),
      isPermanentDay: store.mode !== 'PVP' && store.shrineLit,
    },
    explosivePods: store.explosivePods,
    windShrines: store.windShrines,
    smokeClouds: store.smokeClouds,
    bearTraps: store.bearTraps,
    airdropChests: store.airdropChests,
  };
}

/**
 * Broadcasts local player state (20Hz active / 4Hz idle delta-throttled) and Host world
 * snapshots (~12Hz active / ~6Hz calm) inside useFrame, PLUS a background-tab-safe setInterval
 * fallback so Guests NEVER stall and hundreds of parallel rooms use minimal server bandwidth.
 * Also persists Solo & Co-op match completions to PostgreSQL asynchronously.
 */
export function NetworkSync() {
  const lastPlayerSyncRef = useRef(0);
  const lastWorldSyncRef = useRef(0);
  const lastPlayerSigRef = useRef('');
  const matchStartedAtRef = useRef(Date.now());
  const soloRecordedResetRef = useRef(-1);
  const coopVictorySentResetRef = useRef(-1);
  const lastResetSeenRef = useRef(-1);

  const runSyncTick = () => {
    const store = useGameStore.getState();
    const now = performance.now();

    // Track match start time per run
    if (store.started && lastResetSeenRef.current !== store.resetCounter) {
      lastResetSeenRef.current = store.resetCounter;
      matchStartedAtRef.current = Date.now();
    }

    // Persist completed Solo runs (victory or gameOver) once per run to PostgreSQL
    if (
      store.mode === 'SOLO' &&
      !store.tutorialMode &&
      store.started &&
      (store.victory || store.gameOver) &&
      soloRecordedResetRef.current !== store.resetCounter
    ) {
      soloRecordedResetRef.current = store.resetCounter;
      const deadMobs = store.enemies.filter((e) => e.state === 'DEAD').length;
      void recordSoloMatchResult({
        playerName: store.playerName || 'Warden',
        cloakColor: store.cloakColor || '#b83227',
        difficultyPreset: store.difficultyConfig?.preset ?? 'NORMAL',
        victory: store.victory,
        durationSec: Math.max(1, Math.round((Date.now() - matchStartedAtRef.current) / 1000)),
        level: store.player.level,
        deaths: store.localMatchStats.deaths || (store.gameOver ? 1 : 0),
        mobKills: deadMobs,
        damageDealt: store.localMatchStats.damageDealt,
        damageTaken: store.localMatchStats.damageTaken,
        healingDone: store.localMatchStats.healingDone,
        deathCause: store.victory ? null : store.localMatchStats.deathCause,
      });
    }

    const isMultiplayer = store.mode === 'COOP' || store.mode === 'PVP';
    if (!isMultiplayer || !store.roomCode || store.connectionStatus !== 'CONNECTED' || store.pvpMatchEnded) {
      return;
    }

    // Host notifies server on Co-op Victory so Postgres persists match + career stats for all teammates
    if (
      store.mode === 'COOP' &&
      store.isHost &&
      store.started &&
      store.victory &&
      coopVictorySentResetRef.current !== store.resetCounter
    ) {
      coopVictorySentResetRef.current = store.resetCounter;
      // Push latest local stats right before recording victory
      multiplayerClient.sendPlayerState(buildLocalPlayerPacket(now));
      multiplayerClient.sendCoopVictory();
    }

    // Auto-respawn timer in Co-op when local player falls (never auto-respawn in PvP!)
    if (store.mode === 'COOP' && store.coopRespawnAt && now >= store.coopRespawnAt) {
      store.respawnLocalCoopPlayer();
    }

    // Adaptive Player State Sync: 20Hz (50ms) when moving/fighting, 4Hz (250ms) when completely idle
    const elapsedPlayer = now - lastPlayerSyncRef.current;
    if (elapsedPlayer >= 50) {
      const pkt = buildLocalPlayerPacket(now);
      const sig = `${pkt.position[0]},${pkt.position[2]},${pkt.yaw.toFixed(1)},${pkt.playerState},${pkt.hp},${pkt.isAttacking ? 1 : 0},${pkt.usingBow ? 1 : 0},${pkt.isDodging ? 1 : 0},${pkt.isDowned ? 1 : 0},${pkt.torchActive ? 1 : 0},${pkt.damageDealt},${pkt.damageTaken}`;
      if (sig !== lastPlayerSigRef.current || elapsedPlayer >= 250) {
        lastPlayerSigRef.current = sig;
        lastPlayerSyncRef.current = now;
        multiplayerClient.sendPlayerState(pkt);
      }
    }

    // Adaptive Host World Snapshot: ~12Hz (82ms) when players present, ~5Hz (200ms) if solo in room
    const hasGuests = store.roomPlayers.length > 1;
    const worldIntervalMs = hasGuests ? 82 : 220;
    if (store.isHost && store.started && now - lastWorldSyncRef.current >= worldIntervalMs) {
      lastWorldSyncRef.current = now;
      if (hasGuests) {
        multiplayerClient.sendWorldSnapshot(buildHostWorldSnapshot());
      }
    }
  };

  // Fallback heartbeat when tab is in background (where requestAnimationFrame/useFrame pauses):
  // keeps Host Enemy AI running & world snapshots flowing so Guests ALWAYS get chased & attacked!
  useEffect(() => {
    let lastBgStepAt = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const store = useGameStore.getState();
      const isMultiplayer = store.mode === 'COOP' || store.mode === 'PVP';

      if (
        isMultiplayer &&
        store.isHost &&
        store.started &&
        !store.pvpMatchEnded &&
        now - gameRefs.lastHostAiFrameAt >= 180
      ) {
        const dt = Math.min(0.1, Math.max(0.05, (now - lastBgStepAt) / 1000));
        const t = now / 1000;
        for (const enemy of store.enemies) {
          stepHostEnemyAi(enemy, dt, now, t, store);
        }
      }
      lastBgStepAt = now;

      if (now - lastPlayerSyncRef.current >= 100 || now - lastWorldSyncRef.current >= 100) {
        runSyncTick();
      }
    }, 100);
    return () => clearInterval(id);
  }, []);

  useFrame(() => {
    runSyncTick();
  });

  return null;
}
