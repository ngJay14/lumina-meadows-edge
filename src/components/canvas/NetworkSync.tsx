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
  const v = gameRefs.playerVelocity;
  return {
    position: [
      Number(p.x.toFixed(2)),
      Number(p.y.toFixed(2)),
      Number(p.z.toFixed(2)),
    ] as [number, number, number],
    velocity: [Number(v.x.toFixed(2)), Number(v.z.toFixed(2))] as [number, number],
    yaw: Number(gameRefs.playerYaw.toFixed(3)),
    playerState: store.playerState,
    hp: store.player.currentHp,
    maxHp: store.player.maxHp,
    level: store.player.level,
    isAttacking: gameRefs.isAttackingLocal,
    usingBow: gameRefs.usingBowLocal,
    isDodging: gameRefs.isDodgingLocal,
    comboStep: gameRefs.comboStepLocal,
    hurtFlash: now < gameRefs.playerHurtFlashUntil,
    stealthBroken: now < gameRefs.stealthBrokenUntil,
    inStealth: Boolean(gameRefs.localBushId) && now >= gameRefs.stealthBrokenUntil,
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
  };
}

function buildLocalPlayerMetaPacket() {
  const store = useGameStore.getState();
  return {
    maxHp: store.player.maxHp,
    level: store.player.level,
    meleeColor: store.player.equippedMelee.colorHex,
    meleeType: store.player.equippedMelee.type,
    meleeRarity: store.player.equippedMelee.rarity,
    meleeItemDefId: store.player.equippedMelee.itemDefId,
    meleeModelUrl: store.player.equippedMelee.modelUrl,
    bowColor: store.player.equippedBow.colorHex,
    bowItemDefId: store.player.equippedBow.itemDefId,
    bowModelUrl: store.player.equippedBow.modelUrl,
    damageDealt: gameRefs.matchDamageDealt,
    damageTaken: gameRefs.matchDamageTaken,
    healingDone: gameRefs.matchHealingDone,
    deaths: gameRefs.matchDeaths,
    deathCause: gameRefs.deathCause,
  };
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildHostWorldSnapshot(includeStaticPayload: boolean): WorldNetSnapshot {
  const store = useGameStore.getState();
  const now = performance.now();

  // Compact enemy snapshot (~70% smaller JSON!): relative `isHurt` boolean avoids cross-machine performance.now() mismatch
  const enemies: EnemyNetSnapshot[] = store.enemies.map((e) => {
    const livePos = gameRefs.enemyPositions.get(e.id);
    const liveYaw = gameRefs.enemyYaws.get(e.id) ?? 0;
    const liveState = e.state === 'DEAD' ? 'DEAD' : gameRefs.enemyStates.get(e.id) ?? e.state;
    const item: EnemyNetSnapshot = {
      id: e.id,
      kind: e.kind,
      level: e.level ?? 1,
      position: livePos
        ? [r1(livePos.x), r1(livePos.y), r1(livePos.z)]
        : [r1(e.position[0]), r1(e.position[1]), r1(e.position[2])],
      yaw: r2(liveYaw),
      hp: e.hp,
      maxHp: e.maxHp,
      state: liveState,
      isHurt: now < e.hurtFlashUntil,
    };
    if (includeStaticPayload) {
      item.name = e.name;
      item.spawnPos = e.spawnPos;
      if (e.isMinion) item.isMinion = true;
      if (e.arenaId) item.arenaId = e.arenaId;
    }
    return item;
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
        ? [r1(livePos.x), r1(livePos.y), r1(livePos.z)]
        : [r1(b.position[0]), r1(b.position[1]), r1(b.position[2])],
      yaw: r2(liveYaw),
      state: b.state,
      currentSkill: b.currentSkill,
      telegraphPos: b.telegraphPos,
      telegraphTargets: b.telegraphTargets,
      telegraphRadius: b.telegraphRadius,
      isHurt: now < b.hurtFlashUntil,
    };
  });

  const snapshot: WorldNetSnapshot = {
    enemies,
    bosses,
    shrineLit: store.shrineLit,
    chestOpened: store.chestOpened,
    fog: store.mode === 'PVP' ? store.pvpFog : undefined,
    dayNight: {
      isNight: gameRefs.isNight,
      nightFactor: r2(gameRefs.nightFactor),
      remainingSec: Math.max(0, Math.round(gameRefs.dayNightRemainingSec)),
      isPermanentDay: store.mode !== 'PVP' && store.shrineLit,
    },
  };

  if (includeStaticPayload) {
    snapshot.bossArenas = store.bossArenas;
    snapshot.difficultyConfig = store.difficultyConfig;
    snapshot.droppedItems = store.droppedItems;
    snapshot.explosivePods = store.explosivePods;
    snapshot.windShrines = store.windShrines;
    snapshot.smokeClouds = store.smokeClouds;
    snapshot.bearTraps = store.bearTraps;
    snapshot.airdropChests = store.airdropChests;
  }

  return snapshot;
}

/**
 * Broadcasts local player state (20Hz active / 4Hz idle delta-throttled) and Host world
 * snapshots (~12Hz active / ~6Hz calm) inside useFrame, PLUS a background-tab-safe setInterval
 * fallback so Guests NEVER stall and hundreds of parallel rooms use minimal server bandwidth.
 * Also persists Solo & Co-op match completions to PostgreSQL asynchronously.
 */
export function NetworkSync() {
  const lastPlayerSyncRef = useRef(0);
  const lastMetaSyncRef = useRef(0);
  const lastMetaSigRef = useRef('');
  const lastWorldSyncRef = useRef(0);
  const lastFullSnapshotRef = useRef(0);
  const lastPlayerCountRef = useRef(0);
  const lastPlayerSigRef = useRef('');
  const wasMovingRef = useRef(false);
  const stopRedundancyRef = useRef(0);
  const matchStartedAtRef = useRef(Date.now());
  const soloRecordedResetRef = useRef(-1);
  const coopVictorySentResetRef = useRef(-1);
  const lastResetSeenRef = useRef(-1);
  const lastProgressSyncRef = useRef(0);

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
      multiplayerClient.sendPlayerMeta(buildLocalPlayerMetaPacket());
      multiplayerClient.sendPlayerState(buildLocalPlayerPacket(now), true);
      multiplayerClient.sendCoopVictory();
    }

    // Co-op: periodically sync local player's full gear/inventory/stats/perks snapshot to server
    // so ANY teammate or Host saving Co-op progress captures 100% of every player's latest data!
    if (store.mode === 'COOP' && store.started && !store.gameOver && now - lastProgressSyncRef.current >= 5000) {
      lastProgressSyncRef.current = now;
      multiplayerClient.sendPlayerProgressSnapshot(store.buildLocalPlayerProgressSnapshot());
    }

    // Auto-respawn timer in Co-op when local player falls (never auto-respawn in PvP!)
    if (store.mode === 'COOP' && store.coopRespawnAt && now >= store.coopRespawnAt) {
      store.respawnLocalCoopPlayer();
    }

    // Low-frequency PLAYER_META sync (weapons, modelUrls, match stats): only on change or every 3s!
    if (now - lastMetaSyncRef.current >= 500) {
      const metaPkt = buildLocalPlayerMetaPacket();
      const metaSig = `${metaPkt.level}|${metaPkt.maxHp}|${metaPkt.meleeColor}|${metaPkt.meleeType}|${metaPkt.meleeItemDefId ?? ''}|${metaPkt.meleeModelUrl ?? ''}|${metaPkt.bowColor}|${metaPkt.bowItemDefId ?? ''}|${metaPkt.bowModelUrl ?? ''}|${metaPkt.damageDealt}|${metaPkt.deaths}`;
      if (metaSig !== lastMetaSigRef.current || now - lastMetaSyncRef.current >= 3000) {
        lastMetaSigRef.current = metaSig;
        lastMetaSyncRef.current = now;
        multiplayerClient.sendPlayerMeta(metaPkt);
      }
    }

    // Adaptive Player State Sync: 20Hz (50ms) when moving/fighting (22B binary = 440 B/s!), ~2.5Hz (400ms) when idle
    // + Stop Redundancy: guarantees 2 consecutive zero-velocity packets on sudden stop!
    const elapsedPlayer = now - lastPlayerSyncRef.current;
    if (elapsedPlayer >= 50) {
      const pkt = buildLocalPlayerPacket(now);
      const speedSq = pkt.velocity[0] * pkt.velocity[0] + pkt.velocity[1] * pkt.velocity[1];
      const isMovingNow = speedSq > 0.01;
      if (wasMovingRef.current && !isMovingNow) {
        stopRedundancyRef.current = 2;
      }
      wasMovingRef.current = isMovingNow;

      const sig = `${pkt.position[0]},${pkt.position[2]},${pkt.yaw.toFixed(1)},${pkt.playerState},${pkt.hp},${pkt.level},${pkt.isAttacking ? 1 : 0},${pkt.usingBow ? 1 : 0},${pkt.isDodging ? 1 : 0},${pkt.inStealth ? 1 : 0},${pkt.isDowned ? 1 : 0},${pkt.torchActive ? 1 : 0}`;
      const forceStopPush = stopRedundancyRef.current > 0;
      if (forceStopPush || sig !== lastPlayerSigRef.current || elapsedPlayer >= 400) {
        if (forceStopPush) stopRedundancyRef.current -= 1;
        lastPlayerSigRef.current = sig;
        lastPlayerSyncRef.current = now;
        multiplayerClient.sendPlayerState(pkt, forceStopPush);
      }
    }

    // Compact Host World Snapshot (legacy fallback only — disabled when Server-Authoritative 20Hz Sim is active!)
    const hasGuests = store.roomPlayers.length > 1;
    if (
      !gameRefs.serverAuthoritativeSim &&
      store.isHost &&
      store.started &&
      hasGuests &&
      now - lastWorldSyncRef.current >= 100
    ) {
      lastWorldSyncRef.current = now;
      const rosterChanged = store.roomPlayers.length !== lastPlayerCountRef.current;
      lastPlayerCountRef.current = store.roomPlayers.length;
      const includeStatic = rosterChanged || now - lastFullSnapshotRef.current >= 2500;
      if (includeStatic) lastFullSnapshotRef.current = now;
      multiplayerClient.sendWorldSnapshot(buildHostWorldSnapshot(includeStatic));
    }
  };

  // Fallback heartbeat when tab is in background (where requestAnimationFrame/useFrame pauses):
  // keeps local player state flowing and (only in legacy Host-auth fallback) Host Enemy AI stepping.
  useEffect(() => {
    let lastBgStepAt = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const store = useGameStore.getState();
      const isMultiplayer = store.mode === 'COOP' || store.mode === 'PVP';

      if (
        !gameRefs.serverAuthoritativeSim &&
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

    // Notify server immediately on tab close / pagehide so teammates see disconnect/leave instantly
    const handlePageExit = () => {
      const s = useGameStore.getState();
      if ((s.mode === 'COOP' || s.mode === 'PVP') && s.roomCode) {
        multiplayerClient.leaveRoom();
      }
    };
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);

    return () => {
      clearInterval(id);
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
    };
  }, []);

  useFrame(() => {
    runSyncTick();
  });

  return null;
}
