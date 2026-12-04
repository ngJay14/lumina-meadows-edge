import * as THREE from 'three';
import {
  DifficultyConfig,
  DroppedItem,
  PlayerKdaEntry,
  PlayerState,
  ProjectileEntity,
  Rarity,
  RoomMode,
  RoomSnapshot,
  WeaponType,
  WorldNetSnapshot,
} from '../types/game';
import { sanitizeDifficultyConfig } from '../data/difficulty';
import { gameRefs } from '../store/gameRefs';
import { useGameStore } from '../store/useGameStore';
import { isPointInBossArena, isPointInSpecificBossArena, PLAYER_SPAWN } from '../data/worldLayout';
import { clearLocalAuthSession, getOrCreateProfileId, getStoredAuthToken } from './dbClient';
import { applyLiveGameConfig } from '../data/gameConfig';
import { applyAssetManifest } from '../store/useAssetStore';
import { AssetOverrideEntry } from '../data/assetCatalog';
import { soundEngine } from '../utils/audio';

export const CLOAK_PRESETS = [
  { name: 'Crimson', hex: '#b83227' },
  { name: 'Cobalt', hex: '#2563eb' },
  { name: 'Emerald', hex: '#16a34a' },
  { name: 'Violet', hex: '#9333ea' },
  { name: 'Sunburst', hex: '#d97706' },
] as const;

export interface PlayerStatePacket {
  position: [number, number, number];
  velocity?: [number, number];
  yaw: number;
  playerState: PlayerState;
  hp: number;
  maxHp: number;
  level: number;
  meleeColor: string;
  meleeType: WeaponType;
  meleeRarity: Rarity;
  bowColor: string;
  isAttacking: boolean;
  usingBow: boolean;
  isDodging: boolean;
  comboStep: number;
  hurtFlash: boolean;
  stealthBroken: boolean;
  inStealth?: boolean;
  isSpawnProtected?: boolean;
  isDowned?: boolean;
  downedRemainingSec?: number;
  isRooted?: boolean;
  hasWindBuff?: boolean;
  torchActive?: boolean;
  inForge?: boolean;
  damageDealt?: number;
  damageTaken?: number;
  healingDone?: number;
  deaths?: number;
  deathCause?: string | null;
}

type EventTarget = 'HOST' | 'OTHERS' | 'ALL' | 'PLAYER';

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private pendingQueue: string[] = [];
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  private stopPingLoop(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    gameRefs.networkPingMs = null;
  }

  private startPingLoop(ws: WebSocket): void {
    this.stopPingLoop();
    const sendPing = () => {
      if (this.ws === ws && ws.readyState === WebSocket.OPEN) {
        // Avoid queuing stale pings while browser tab is backgrounded/throttled
        if (typeof document !== 'undefined' && document.hidden) return;
        ws.send(JSON.stringify({ type: 'PING', clientTime: performance.now() }));
      }
    };
    sendPing();
    this.pingTimer = setInterval(sendPing, 2500);
  }

  private getWsUrl(): string {
    if (typeof window === 'undefined') return 'ws://127.0.0.1:3001/ws';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  public connect(): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const store = useGameStore.getState();
    store.setMultiplayerPatch({ connectionStatus: 'CONNECTING', roomError: null });

    const url = this.getWsUrl();
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      useGameStore.getState().setMultiplayerPatch({
        connectionStatus: 'CONNECTED',
        roomError: null,
      });
      this.startPingLoop(ws);
      while (this.pendingQueue.length > 0) {
        const msg = this.pendingQueue.shift();
        if (msg && ws.readyState === WebSocket.OPEN) {
          ws.send(msg);
        }
      }
    };

    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(String(evt.data));
        this.handleMessage(data);
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onerror = () => {
      useGameStore.getState().setMultiplayerPatch({
        connectionStatus: 'ERROR',
        roomError: 'Không kết nối được máy chủ phòng chơi. Hãy chạy bằng lệnh "npm run dev".',
      });
    };

    ws.onclose = () => {
      const s = useGameStore.getState();
      if (this.ws === ws) {
        this.ws = null;
        this.stopPingLoop();
      }
      if ((s.mode === 'COOP' || s.mode === 'PVP') && s.roomCode) {
        gameRefs.remotePlayers.clear();
        s.setMultiplayerPatch({
          connectionStatus: 'DISCONNECTED',
          roomError: 'Mất kết nối tới phòng chơi.',
        });
      } else {
        s.setMultiplayerPatch({ connectionStatus: 'DISCONNECTED' });
      }
    };
  }

  public disconnect(): void {
    this.pendingQueue = [];
    this.stopPingLoop();
    if (this.ws) {
      const ref = this.ws;
      this.ws = null;
      ref.close();
    }
    gameRefs.remotePlayers.clear();
    useGameStore.getState().setMultiplayerPatch({
      connectionStatus: 'DISCONNECTED',
      roomCode: null,
      isHost: false,
      roomPlayers: [],
      roomError: null,
    });
  }

  private sendRaw(payload: Record<string, unknown>): void {
    const str = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(str);
    } else {
      this.pendingQueue.push(str);
      this.connect();
    }
  }

  public requestRoomList(): void {
    this.sendRaw({ type: 'LIST_ROOMS' });
  }

  public createRoom(
    name: string,
    cloakColor: string,
    roomMode: RoomMode = 'COOP',
    difficultyConfig?: DifficultyConfig
  ): void {
    const cfg = sanitizeDifficultyConfig(
      difficultyConfig ?? useGameStore.getState().difficultyConfig
    );
    useGameStore.getState().setMultiplayerPatch({
      roomError: null,
      mode: roomMode,
      roomMode,
      difficultyConfig: cfg,
    });
    this.sendRaw({
      type: 'CREATE_ROOM',
      name,
      cloakColor,
      roomMode,
      difficultyConfig: cfg,
      profileId: getOrCreateProfileId(),
      authToken: getStoredAuthToken(),
    });
  }

  public setRoomDifficulty(difficultyConfig: DifficultyConfig): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const cfg = sanitizeDifficultyConfig(difficultyConfig);
    this.ws.send(JSON.stringify({ type: 'SET_DIFFICULTY', difficultyConfig: cfg }));
  }

  public joinRoom(roomCode: string, name: string, cloakColor: string): void {
    useGameStore.getState().setMultiplayerPatch({ roomError: null });
    this.sendRaw({
      type: 'JOIN_ROOM',
      roomCode: roomCode.trim().toUpperCase(),
      name,
      cloakColor,
      profileId: getOrCreateProfileId(),
      authToken: getStoredAuthToken(),
    });
  }

  public leaveRoom(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    }
    gameRefs.remotePlayers.clear();
    useGameStore.getState().leaveCoopRoom();
  }

  public startRoomGame(): void {
    this.sendRaw({ type: 'START_GAME' });
  }

  public sendPvpEliminated(
    killerId: string | null,
    cause: 'COMBAT' | 'FOG' | 'MOB',
    deathCause?: string | null
  ): void {
    this.sendRaw({ type: 'PVP_ELIMINATED', killerId, cause, deathCause: deathCause ?? null });
  }

  public sendPvpMobKill(killerId?: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'PVP_MOB_KILL', killerId }));
  }

  public sendPlayerState(pkt: PlayerStatePacket, urgent = false): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    // Client-side backpressure guard: skip droppable state frame if TCP buffer is backed up (> 48KB)
    // so PING & combat GAME_EVENT packets NEVER get trapped behind queued movement/world frames!
    if (!urgent && this.ws.bufferedAmount > 48 * 1024) return;
    this.ws.send(JSON.stringify({ type: 'PLAYER_STATE', ...pkt }));
  }

  public sendWorldSnapshot(snapshot: WorldNetSnapshot): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 48 * 1024) return;
    this.ws.send(JSON.stringify({ type: 'WORLD_SNAPSHOT', snapshot }));
  }

  public sendGameEvent(
    event: string,
    payload: Record<string, unknown>,
    target: EventTarget = 'OTHERS',
    targetId?: string
  ): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'GAME_EVENT', event, payload, target, targetId }));
  }

  public sendChatMessage(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!clean) return;
    this.ws.send(JSON.stringify({ type: 'CHAT_MESSAGE', text: clean }));
  }

  public sendCoopVictory(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'COOP_VICTORY' }));
  }

  private syncRoomPlayers(room: RoomSnapshot, myId: string | null): void {
    const activeIds = new Set(room.players.map((p) => p.id));

    for (const id of Array.from(gameRefs.remotePlayers.keys())) {
      if (!activeIds.has(id)) {
        gameRefs.remotePlayers.delete(id);
      }
    }

    room.players.forEach((p, idx) => {
      if (p.id === myId) return;
      const spawnFromRoom = room.spawns?.[p.id];
      const existing = gameRefs.remotePlayers.get(p.id);
      if (existing) {
        existing.name = p.name;
        existing.cloakColor = p.cloakColor;
        existing.level = p.level;
        existing.hp = p.hp;
        existing.maxHp = p.maxHp;
        if (typeof p.damageDealt === 'number') existing.damageDealt = p.damageDealt;
        if (typeof p.damageTaken === 'number') existing.damageTaken = p.damageTaken;
        if (typeof p.healingDone === 'number') existing.healingDone = p.healingDone;
        if (typeof p.deaths === 'number') existing.deaths = p.deaths;
        if (p.deathCause !== undefined) existing.deathCause = p.deathCause;
        if (typeof p.alive === 'boolean') {
          existing.alive = p.alive;
          if (p.alive && existing.playerState === 'DEAD') {
            existing.playerState = 'IDLE';
          }
        }
        if (spawnFromRoom && room.roomMode === 'PVP' && !existing.isAttacking && p.level === 1 && p.hp === p.maxHp) {
          existing.targetPos.set(...spawnFromRoom);
          existing.currentPos.set(...spawnFromRoom);
        }
      } else {
        const offsetX = ((idx % 5) - 2) * 1.4;
        const spawn = spawnFromRoom
          ? new THREE.Vector3(...spawnFromRoom)
          : new THREE.Vector3(PLAYER_SPAWN[0] + offsetX, PLAYER_SPAWN[1], PLAYER_SPAWN[2] + 1.2);
        const initTs = performance.now();
        gameRefs.remotePlayers.set(p.id, {
          id: p.id,
          name: p.name,
          cloakColor: p.cloakColor,
          targetPos: spawn.clone(),
          currentPos: spawn.clone(),
          velX: 0,
          velZ: 0,
          receivedAt: initTs,
          snapshots: Array.from({ length: 6 }, () => ({
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            yaw: Math.PI,
            t: initTs,
          })),
          snapHead: 0,
          snapCount: 1,
          targetYaw: Math.PI,
          currentYaw: Math.PI,
          playerState: 'IDLE',
          hp: p.hp,
          maxHp: p.maxHp,
          level: p.level,
          alive: p.alive ?? true,
          meleeColor: '#bdc3c7',
          meleeType: 'SWORD',
          meleeRarity: 'COMMON',
          bowColor: '#a0522d',
          isAttacking: false,
          usingBow: false,
          isDodging: false,
          comboStep: 1,
          hurtFlash: false,
          stealthBroken: false,
          inStealth: false,
          isSpawnProtected: false,
          isDowned: false,
          downedRemainingSec: 0,
          isRooted: false,
          hasWindBuff: false,
          torchActive: false,
          inForge: false,
          damageDealt: p.damageDealt ?? 0,
          damageTaken: p.damageTaken ?? 0,
          healingDone: p.healingDone ?? 0,
          deaths: p.deaths ?? 0,
          deathCause: p.deathCause ?? null,
          lastUpdated: performance.now(),
        });
      }
    });
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const store = useGameStore.getState();

    switch (msg.type) {
      case 'PONG': {
        const sent = Number(msg.clientTime ?? 0);
        if (sent > 0) {
          const rtt = Math.max(1, Math.round(performance.now() - sent));
          // Discard anomalous RTT spikes caused by Chrome freezing background tabs
          if (rtt <= 10000) {
            const prev = gameRefs.networkPingMs;
            gameRefs.networkPingMs =
              prev !== null && prev <= 5000 ? Math.round(prev * 0.4 + rtt * 0.6) : rtt;
            gameRefs.lastPongAt = performance.now();
          }
        }
        break;
      }

      case 'CHAT_MESSAGE': {
        const text = String(msg.text ?? '').trim();
        if (!text) break;
        store.addChatMessage({
          id: String(msg.id ?? `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
          senderId: String(msg.senderId ?? ''),
          senderName: String(msg.senderName ?? 'Warden'),
          cloakColor: String(msg.cloakColor ?? '#f59e0b'),
          text,
          createdAt: Number(msg.createdAt ?? Date.now()),
        });
        break;
      }

      case 'WELCOME': {
        if (msg.gameConfig) {
          applyLiveGameConfig(msg.gameConfig);
        }
        if (msg.assetManifest && typeof msg.assetManifest === 'object') {
          applyAssetManifest(msg.assetManifest as Record<string, AssetOverrideEntry>);
        }
        store.setMultiplayerPatch({
          myPlayerId: String(msg.playerId ?? ''),
          publicRooms: (msg.rooms as typeof store.publicRooms) ?? [],
        });
        // Bind our authenticated profileId immediately so Admin Force-Logout / Lock reaches us in real time
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(
            JSON.stringify({
              type: 'AUTH_BIND',
              profileId: getOrCreateProfileId(),
              authToken: getStoredAuthToken(),
            })
          );
        }
        break;
      }

      case 'GAME_CONFIG_UPDATED': {
        if (msg.config) {
          applyLiveGameConfig(msg.config);
        }
        break;
      }

      case 'ASSET_MANIFEST_UPDATED': {
        if (msg.overrides && typeof msg.overrides === 'object') {
          applyAssetManifest(msg.overrides as Record<string, AssetOverrideEntry>);
        }
        break;
      }

      case 'FORCE_LOGOUT': {
        const reason = String(
          msg.reason ?? 'Phiên đăng nhập của bạn đã bị Quản trị viên kết thúc.'
        );
        clearLocalAuthSession();
        gameRefs.remotePlayers.clear();
        store.leaveCoopRoom();
        store.setMultiplayerPatch({
          roomError: reason,
          roomNotice: reason,
        });
        try {
          window.alert(reason);
        } catch {
          // ignore if blocked
        }
        break;
      }

      case 'ROOM_LIST': {
        store.setMultiplayerPatch({
          publicRooms: (msg.rooms as typeof store.publicRooms) ?? [],
        });
        break;
      }

      case 'ERROR': {
        store.setMultiplayerPatch({
          roomError: String(msg.message ?? 'Đã xảy ra lỗi phòng chơi.'),
        });
        break;
      }

      case 'ROOM_JOINED': {
        const room = msg.room as RoomSnapshot;
        const myId = String(msg.playerId ?? store.myPlayerId ?? '');
        const roomMode: RoomMode = room.roomMode === 'PVP' ? 'PVP' : 'COOP';
        const roomDiff = room.difficultyConfig
          ? sanitizeDifficultyConfig(room.difficultyConfig)
          : store.difficultyConfig;
        this.syncRoomPlayers(room, myId);
        store.setMultiplayerPatch({
          mode: roomMode,
          roomMode,
          myPlayerId: myId,
          roomCode: room.code,
          isHost: room.hostId === myId,
          roomPlayers: room.players,
          difficultyConfig: roomDiff,
          roomError: null,
          roomNotice: `Đã vào phòng ${room.code} (${roomMode === 'PVP' ? 'Đối kháng' : 'Co-op'} • ${room.players.length}/${room.maxPlayers})`,
        });

        // Co-op drop-in join if already started
        if (room.started && roomMode === 'COOP' && !store.started) {
          const initialSim = (msg.initialSim as Record<string, unknown> | undefined) ?? null;
          gameRefs.serverAuthoritativeSim = Boolean(msg.serverAuthoritative || initialSim);
          void store
            .launchWithGeneratedMap(
              'COOP',
              room.mapSeed,
              undefined,
              undefined,
              room.players.length,
              undefined,
              roomDiff
            )
            .then(() => {
              if (initialSim) {
                useGameStore.getState().applyInitialServerSim(initialSim);
              }
            });
        }
        break;
      }

      case 'ROOM_UPDATED': {
        const room = msg.room as RoomSnapshot;
        const roomDiff = room.difficultyConfig
          ? sanitizeDifficultyConfig(room.difficultyConfig)
          : store.difficultyConfig;
        this.syncRoomPlayers(room, store.myPlayerId);
        store.setMultiplayerPatch({
          roomPlayers: room.players,
          isHost: room.hostId === store.myPlayerId,
          difficultyConfig: roomDiff,
        });
        break;
      }

      case 'PLAYER_JOINED': {
        const room = msg.room as RoomSnapshot;
        this.syncRoomPlayers(room, store.myPlayerId);
        store.setMultiplayerPatch({
          roomPlayers: room.players,
          isHost: room.hostId === store.myPlayerId,
          roomNotice: `${String(msg.playerName ?? 'Warden')} đã vào phòng (${room.players.length}/${room.maxPlayers})`,
        });
        if (room.hostId === store.myPlayerId && store.started) {
          useGameStore.getState().syncEnemiesToTotalPlayerLevel();
        }
        break;
      }

      case 'PLAYER_LEFT': {
        const room = msg.room as RoomSnapshot;
        const leftId = String(msg.playerId ?? '');
        const leftName = String(msg.playerName ?? 'Warden');
        const reason = String(msg.reason ?? 'LEAVE');
        gameRefs.remotePlayers.delete(leftId);
        this.syncRoomPlayers(room, store.myPlayerId);
        const nowHost = room.hostId === store.myPlayerId;
        const actionLabel = reason === 'DISCONNECT' ? 'đã mất kết nối' : 'đã rời phòng';
        const notice = msg.hostChanged
          ? `${leftName} ${actionLabel} • ${nowHost ? 'Bạn trở thành Chủ phòng!' : 'Đã chuyển Chủ phòng'}`
          : `${leftName} ${actionLabel} (${room.players.length}/${room.maxPlayers})`;
        store.setMultiplayerPatch({
          roomPlayers: room.players,
          isHost: nowHost,
          roomNotice: notice,
        });
        if (store.started) {
          store.showEventBanner(
            reason === 'DISCONNECT' ? `⚠️ ${notice}` : `🚪 ${notice}`,
            4200
          );
        }
        if (nowHost && store.started) {
          useGameStore.getState().syncEnemiesToTotalPlayerLevel();
        }
        if (store.spectatingPlayerId === leftId) {
          store.cycleSpectator(1);
        }
        break;
      }

      case 'GAME_STARTED': {
        const room = msg.room as RoomSnapshot;
        const roomMode: RoomMode = room.roomMode === 'PVP' ? 'PVP' : 'COOP';
        const roomDiff = room.difficultyConfig
          ? sanitizeDifficultyConfig(room.difficultyConfig)
          : store.difficultyConfig;
        const leaderboard = (msg.leaderboard as PlayerKdaEntry[]) ?? [];
        gameRefs.enemyAiRuntime.clear();
        this.syncRoomPlayers(room, store.myPlayerId);
        // Reset every remote player's alive/state cleanly on fresh match start
        for (const rp of gameRefs.remotePlayers.values()) {
          rp.alive = true;
          rp.playerState = 'IDLE';
          rp.isSpawnProtected = true;
          rp.damageDealt = 0;
          rp.damageTaken = 0;
          rp.healingDone = 0;
          rp.deaths = 0;
          rp.deathCause = null;
        }
        store.setMultiplayerPatch({
          mode: roomMode,
          roomMode,
          roomPlayers: room.players,
          isHost: room.hostId === store.myPlayerId,
          difficultyConfig: roomDiff,
          pvpLeaderboard: leaderboard,
          pvpMatchEnded: false,
          pvpWinnerName: null,
          roomNotice: `Phòng ${room.code} đang tạo bản đồ ngẫu nhiên...`,
        });

        const mySpawn = store.myPlayerId ? room.spawns?.[store.myPlayerId] : undefined;
        const allSpawns = room.spawns ? Object.values(room.spawns) : [];
        const initialSim = (msg.initialSim as Record<string, unknown> | undefined) ?? null;
        gameRefs.serverAuthoritativeSim = Boolean(msg.serverAuthoritative || initialSim);
        void store
          .launchWithGeneratedMap(
            roomMode,
            room.mapSeed,
            mySpawn,
            room.fogCenter,
            room.players.length,
            allSpawns,
            roomDiff
          )
          .then(() => {
            if (initialSim) {
              useGameStore.getState().applyInitialServerSim(initialSim);
            }
          });
        break;
      }

      case 'SIM_TICK': {
        store.applyServerSimTick(msg);
        break;
      }

      case 'PVP_STATS_UPDATE': {
        const room = msg.room as RoomSnapshot;
        const leaderboard = (msg.leaderboard as PlayerKdaEntry[]) ?? [];
        store.setMultiplayerPatch({
          roomPlayers: room.players,
          pvpLeaderboard: leaderboard,
        });
        break;
      }

      case 'PVP_KILL_EVENT': {
        const room = msg.room as RoomSnapshot;
        const leaderboard = (msg.leaderboard as PlayerKdaEntry[]) ?? [];
        const victimId = String(msg.victimId ?? '');
        const killerId = msg.killerId ? String(msg.killerId) : null;
        const victimLevel = Number(msg.victimLevel ?? 1);
        const killText = String(msg.killText ?? '');

        this.syncRoomPlayers(room, store.myPlayerId);
        const rp = gameRefs.remotePlayers.get(victimId);
        if (rp) {
          rp.alive = false;
          rp.hp = 0;
          rp.playerState = 'DEAD';
        }

        store.handlePvpKillEvent(killText, leaderboard, room.players, killerId, victimLevel, victimId);
        break;
      }

      case 'PVP_MATCH_ENDED': {
        const room = msg.room as RoomSnapshot;
        const leaderboard = (msg.leaderboard as PlayerKdaEntry[]) ?? [];
        const winnerName = String(msg.winnerName ?? 'Warden');
        store.handlePvpMatchEnded(winnerName, leaderboard, room.players);
        break;
      }

      case 'PLAYER_STATE': {
        const pid = String(msg.playerId ?? '');
        if (!pid || pid === store.myPlayerId) break;
        const pos = msg.position as [number, number, number] | undefined;
        if (!pos) break;
        const vel = Array.isArray(msg.velocity) ? (msg.velocity as [number, number]) : null;
        const nowRecv = performance.now();

        let rp = gameRefs.remotePlayers.get(pid);
        if (!rp) {
          const initYaw = Number(msg.yaw ?? Math.PI);
          rp = {
            id: pid,
            name: String(msg.name ?? 'Warden'),
            cloakColor: String(msg.cloakColor ?? '#2563eb'),
            targetPos: new THREE.Vector3(...pos),
            currentPos: new THREE.Vector3(...pos),
            velX: vel ? Number(vel[0] ?? 0) : 0,
            velZ: vel ? Number(vel[1] ?? 0) : 0,
            receivedAt: nowRecv,
            snapshots: Array.from({ length: 6 }, () => ({
              x: pos[0],
              y: pos[1],
              z: pos[2],
              yaw: initYaw,
              t: nowRecv,
            })),
            snapHead: 0,
            snapCount: 1,
            targetYaw: initYaw,
            currentYaw: Number(msg.yaw ?? Math.PI),
            playerState: (msg.playerState as PlayerState) ?? 'IDLE',
            hp: Number(msg.hp ?? 100),
            maxHp: Number(msg.maxHp ?? 100),
            level: Number(msg.level ?? 1),
            alive: msg.alive !== false,
            meleeColor: String(msg.meleeColor ?? '#bdc3c7'),
            meleeType: (msg.meleeType as WeaponType) ?? 'SWORD',
            meleeRarity: (msg.meleeRarity as Rarity) ?? 'COMMON',
            bowColor: String(msg.bowColor ?? '#a0522d'),
            isAttacking: Boolean(msg.isAttacking),
            usingBow: Boolean(msg.usingBow),
            isDodging: Boolean(msg.isDodging),
            comboStep: Number(msg.comboStep ?? 1),
            hurtFlash: Boolean(msg.hurtFlash),
            stealthBroken: Boolean(msg.stealthBroken),
            inStealth: Boolean(msg.inStealth),
            isSpawnProtected: Boolean(msg.isSpawnProtected),
            isDowned: Boolean(msg.isDowned),
            downedRemainingSec: Number(msg.downedRemainingSec ?? 0),
            isRooted: Boolean(msg.isRooted),
            hasWindBuff: Boolean(msg.hasWindBuff),
            torchActive: Boolean(msg.torchActive),
            inForge: Boolean(msg.inForge),
            damageDealt: Number(msg.damageDealt ?? 0),
            damageTaken: Number(msg.damageTaken ?? 0),
            healingDone: Number(msg.healingDone ?? 0),
            deaths: Number(msg.deaths ?? 0),
            deathCause: typeof msg.deathCause === 'string' ? msg.deathCause : null,
            lastUpdated: performance.now(),
          };
          gameRefs.remotePlayers.set(pid, rp);
        } else {
          rp.targetPos.set(pos[0], pos[1], pos[2]);
          rp.velX = vel ? Number(vel[0] ?? 0) : 0;
          rp.velZ = vel ? Number(vel[1] ?? 0) : 0;
          rp.receivedAt = nowRecv;
          rp.targetYaw = Number(msg.yaw ?? rp.targetYaw);
          // Push into pre-allocated 6-slot snapshot ring buffer (zero GC allocations!)
          const nextHead = (rp.snapHead + 1) % rp.snapshots.length;
          const snapSlot = rp.snapshots[nextHead];
          snapSlot.x = pos[0];
          snapSlot.y = pos[1];
          snapSlot.z = pos[2];
          snapSlot.yaw = rp.targetYaw;
          snapSlot.t = nowRecv;
          rp.snapHead = nextHead;
          if (rp.snapCount < rp.snapshots.length) rp.snapCount += 1;
          rp.playerState = (msg.playerState as PlayerState) ?? rp.playerState;
          const nowTs = performance.now();
          const incomingHp = Number(msg.hp ?? rp.hp);
          const incomingAlive = typeof msg.alive === 'boolean' ? msg.alive : rp.alive;
          // Respect short 380ms optimistic PvP hit grace window so an in-flight older packet
          // never reverts an opponent's HP bar back up right after we land a hit!
          if (
            !rp.optimisticHpUntil ||
            nowTs >= rp.optimisticHpUntil ||
            incomingHp <= rp.hp ||
            !incomingAlive
          ) {
            rp.hp = incomingHp;
          }
          rp.maxHp = Number(msg.maxHp ?? rp.maxHp);
          const prevLevel = rp.level;
          rp.level = Number(msg.level ?? rp.level);
          if (rp.level !== prevLevel && store.isHost && store.started) {
            store.syncEnemiesToTotalPlayerLevel();
          }
          if (typeof msg.alive === 'boolean') rp.alive = msg.alive;
          if (rp.hp > 0 && rp.alive && rp.playerState === 'DEAD') {
            rp.playerState = 'IDLE';
          }
          rp.meleeColor = String(msg.meleeColor ?? rp.meleeColor);
          rp.meleeType = (msg.meleeType as WeaponType) ?? rp.meleeType;
          rp.meleeRarity = (msg.meleeRarity as Rarity) ?? rp.meleeRarity;
          rp.bowColor = String(msg.bowColor ?? rp.bowColor);
          rp.isAttacking = Boolean(msg.isAttacking);
          rp.usingBow = Boolean(msg.usingBow);
          rp.isDodging = Boolean(msg.isDodging);
          rp.comboStep = Number(msg.comboStep ?? 1);
          rp.hurtFlash = Boolean(msg.hurtFlash);
          rp.stealthBroken = Boolean(msg.stealthBroken);
          rp.inStealth = Boolean(msg.inStealth);
          rp.isSpawnProtected = Boolean(msg.isSpawnProtected);
          rp.isDowned = Boolean(msg.isDowned);
          rp.downedRemainingSec = Number(msg.downedRemainingSec ?? 0);
          rp.isRooted = Boolean(msg.isRooted);
          rp.hasWindBuff = Boolean(msg.hasWindBuff);
          rp.torchActive = Boolean(msg.torchActive);
          rp.inForge = Boolean(msg.inForge);
          if (typeof msg.damageDealt === 'number') rp.damageDealt = msg.damageDealt;
          if (typeof msg.damageTaken === 'number') rp.damageTaken = msg.damageTaken;
          if (typeof msg.healingDone === 'number') rp.healingDone = msg.healingDone;
          if (typeof msg.deaths === 'number') rp.deaths = msg.deaths;
          if (typeof msg.deathCause === 'string' && msg.deathCause) rp.deathCause = msg.deathCause;
          rp.lastUpdated = performance.now();
        }
        break;
      }

      case 'WORLD_SNAPSHOT': {
        if (store.isHost) break;
        const snapshot = msg.snapshot as WorldNetSnapshot;
        if (snapshot) {
          store.applyWorldSnapshot(snapshot);
        }
        break;
      }

      case 'GAME_EVENT': {
        const ev = String(msg.event ?? '');
        const payload = (msg.payload as Record<string, unknown>) ?? {};
        const senderId = String(msg.senderId ?? '');
        this.handleGameEvent(ev, payload, senderId);
        break;
      }

      default:
        break;
    }
  }

  private handleGameEvent(
    ev: string,
    payload: Record<string, unknown>,
    senderId: string
  ): void {
    const store = useGameStore.getState();

    switch (ev) {
      case 'HIT_ENEMY': {
        if (!store.isHost || gameRefs.serverAuthoritativeSim) break;
        store.applyAuthoritativeEnemyDamage(
          String(payload.enemyId),
          Number(payload.damage ?? 10),
          Boolean(payload.isCrit),
          payload.knockbackDir as [number, number] | undefined,
          Number(payload.knockbackStrength ?? 6.2),
          senderId
        );
        break;
      }

      case 'HIT_BOSS': {
        if (!store.isHost || gameRefs.serverAuthoritativeSim) break;
        store.applyAuthoritativeBossDamage(
          Number(payload.damage ?? 10),
          Boolean(payload.isCrit),
          payload.knockbackDir as [number, number] | undefined,
          senderId,
          payload.bossId ? String(payload.bossId) : 'boss-1'
        );
        break;
      }

      case 'ENEMY_HP_SYNC': {
        if (store.isHost && !gameRefs.serverAuthoritativeSim) break;
        const localHurtUntil =
          Boolean(payload.isHurt) || Number(payload.hurtFlashUntil ?? 0) > 0
            ? performance.now() + 150
            : 0;
        store.applyRemoteEnemySync(
          String(payload.enemyId ?? ''),
          Number(payload.hp ?? 0),
          Number(payload.maxHp ?? 50),
          String(payload.state ?? 'PATROL') as import('../types/game').EnemyState,
          localHurtUntil
        );
        break;
      }

      case 'BOSS_HP_SYNC': {
        if (store.isHost && !gameRefs.serverAuthoritativeSim) break;
        const localBossHurtUntil =
          Boolean(payload.isHurt) || Number(payload.hurtFlashUntil ?? 0) > 0
            ? performance.now() + 150
            : 0;
        store.applyRemoteBossSync(
          Number(payload.hp ?? 0),
          Number(payload.maxHp ?? 900),
          Boolean(payload.active),
          Boolean(payload.defeated),
          (Number(payload.phase ?? 1) === 2 ? 2 : 1) as 1 | 2,
          localBossHurtUntil,
          Boolean(payload.shrineLit),
          payload.bossId ? String(payload.bossId) : 'boss-1'
        );
        break;
      }

      case 'PVP_HIT_PLAYER': {
        store.applyIncomingPvpDamage(
          Number(payload.damage ?? 10),
          Boolean(payload.isCrit),
          senderId
        );
        break;
      }

      case 'PLAYER_SLASH': {
        store.addSlashVfx({
          position: payload.position as [number, number, number],
          yaw: Number(payload.yaw ?? 0),
          range: Number(payload.range ?? 2),
          color: String(payload.color ?? '#ffffff'),
          comboStep: Number(payload.comboStep ?? 1),
        });
        break;
      }

      case 'SPAWN_PROJECTILE': {
        const proj = payload.projectile as Omit<ProjectileEntity, 'id' | 'createdAt'> & {
          cosmeticOnly?: boolean;
        };
        if (proj) {
          store.spawnProjectile(proj);
        }
        break;
      }

      case 'FLOATING_TEXT': {
        store.addFloatingDamage({
          text: String(payload.text ?? ''),
          position: payload.position as [number, number, number],
          color: String(payload.color ?? '#ffffff'),
          isCrit: Boolean(payload.isCrit),
          isLevelUp: Boolean(payload.isLevelUp),
          isHeal: Boolean(payload.isHeal),
        });
        break;
      }

      case 'RING_VFX': {
        store.addRingVfx({
          position: payload.position as [number, number, number],
          maxRadius: Number(payload.maxRadius ?? 2),
          color: String(payload.color ?? '#ffffff'),
          durationMs: Number(payload.durationMs ?? 450),
        });
        break;
      }

      case 'SPAWN_BOSS_MUD': {
        store.spawnBossMudPuddle({
          id: payload.id ? String(payload.id) : undefined,
          x: Number(payload.x ?? 0),
          y: Number(payload.y ?? 0.132),
          z: Number(payload.z ?? 0),
          scale: Number(payload.scale ?? 1.0),
          rotationY: Number(payload.rotationY ?? 0),
          radius: Number(payload.radius ?? 1.3),
          durationMs: Number(payload.durationMs ?? 6000),
        });
        break;
      }

      case 'MESH_VFX': {
        const vfxKind = payload.kind as import('../types/game').MeshVfxKind;
        const pos = payload.position as [number, number, number];
        store.addMeshVfx({
          kind: vfxKind,
          position: pos,
          yaw: Number(payload.yaw ?? 0),
          scale: Number(payload.scale ?? 1),
          durationMs: Number(payload.durationMs ?? 600),
        });
        if (vfxKind === 'BLIGHT_EXPLOSION' && Array.isArray(pos)) {
          const lp = gameRefs.playerPosition;
          if (Math.hypot(lp.x - Number(pos[0] ?? 0), lp.z - Number(pos[2] ?? 0)) <= 32) {
            soundEngine.playBombExplode();
          }
        }
        break;
      }

      case 'USE_SMOKE_BOMB': {
        const sx = Number(payload.x ?? 0);
        const sz = Number(payload.z ?? 0);
        store.spawnSmokeCloud({
          id: payload.id ? String(payload.id) : undefined,
          x: sx,
          z: sz,
          radius: Number(payload.radius ?? 3.2),
          durationMs: Number(payload.durationMs ?? 5000),
        });
        const lp = gameRefs.playerPosition;
        if (Math.hypot(lp.x - sx, lp.z - sz) <= 26) {
          soundEngine.playSmokeBomb();
        }
        break;
      }

      case 'PLACE_BEAR_TRAP': {
        store.placeBearTrap({
          id: payload.id ? String(payload.id) : undefined,
          ownerId: String(payload.ownerId ?? senderId),
          x: Number(payload.x ?? 0),
          z: Number(payload.z ?? 0),
          triggered: false,
          triggeredAt: null,
          inBush: Boolean(payload.inBush),
        });
        break;
      }

      case 'TRIGGER_BEAR_TRAP': {
        const trapId = String(payload.trapId ?? '');
        const victimKind = String(payload.victimKind ?? 'REMOTE') as 'LOCAL' | 'ENEMY' | 'REMOTE';
        const victimId = String(payload.victimId ?? '');
        if (trapId) {
          store.triggerBearTrap(trapId, victimKind, victimId);
        }
        break;
      }

      case 'DETONATE_POD': {
        if (store.isHost && payload.podId) {
          store.triggerExplosivePod(String(payload.podId));
        }
        break;
      }

      case 'USE_WIND_SHRINE': {
        const shrineId = String(payload.shrineId ?? '');
        if (shrineId) {
          const until = performance.now() + 25000;
          useGameStore.setState((s) => ({
            windShrines: s.windShrines.map((w) =>
              w.id === shrineId ? { ...w, cooldownUntil: until } : w
            ),
          }));
        }
        break;
      }

      case 'SPAWN_AIRDROP': {
        store.spawnAirdropChest(
          Number(payload.x ?? 0),
          Number(payload.z ?? 0),
          payload.id ? String(payload.id) : undefined
        );
        break;
      }

      case 'OPEN_AIRDROP': {
        if (store.isHost && payload.airdropId) {
          store.openAirdropChest(String(payload.airdropId));
        }
        break;
      }

      case 'WEAPON_ART_BURN': {
        const kind = String(payload.targetKind ?? '');
        const dur = Number(payload.durationMs ?? 3000);
        const dps = Number(payload.dps ?? 6);
        if (kind === 'PLAYER') {
          store.applyLocalBurn(dur);
        } else if (kind === 'ENEMY' && store.isHost && !gameRefs.serverAuthoritativeSim && payload.targetId) {
          store.applyEnemyBurn(String(payload.targetId), dur, dps);
        } else if (kind === 'BOSS' && store.isHost && !gameRefs.serverAuthoritativeSim) {
          store.applyBossBurn(dur, dps, payload.bossId ? String(payload.bossId) : 'boss-1');
        }
        break;
      }

      case 'COMPLETE_REVIVE': {
        store.reviveLocalPlayer(payload.reviverName ? String(payload.reviverName) : undefined);
        break;
      }

      case 'PARTY_EXP': {
        const amt = Number(payload.amount ?? 0);
        if (amt > 0) {
          store.gainExp(amt);
        }
        break;
      }

      case 'BOSS_ACTIVATE': {
        if (store.isHost && !gameRefs.serverAuthoritativeSim) {
          store.activateBoss(payload.bossId ? String(payload.bossId) : 'boss-1');
        }
        break;
      }

      case 'BOSS_VICTORY': {
        store.handleRemoteBossVictory(
          Number(payload.embers ?? 100),
          payload.bossId ? String(payload.bossId) : 'boss-1',
          typeof payload.allCleared === 'boolean' ? payload.allCleared : undefined
        );
        break;
      }

      case 'DAMAGE_PLAYER_AOE': {
        const cx = Number(payload.x ?? 0);
        const cz = Number(payload.z ?? 0);
        const radius = Number(payload.radius ?? 3.5);
        const dmg = Number(payload.damage ?? 20);
        const targetPlayerId = payload.targetPlayerId ? String(payload.targetPlayerId) : null;
        const p = gameRefs.playerPosition;
        const arenaId = payload.arenaId ? String(payload.arenaId) : null;
        if (arenaId) {
          const bossEntry = store.bosses.find((b) => b.id === arenaId);
          if (bossEntry && !isPointInSpecificBossArena(p.x, p.z, bossEntry.arenaCenter)) {
            break;
          }
        } else if (typeof payload.fromBossArena === 'boolean') {
          const anyActive = store.bosses.some((b) => b.active && !b.defeated);
          if (anyActive && isPointInBossArena(p.x, p.z) !== payload.fromBossArena) break;
        }
        const sourceLabel =
          typeof payload.sourceLabel === 'string' && payload.sourceLabel
            ? payload.sourceLabel
            : payload.fromBossArena
            ? 'Boss (Ancient Forest Guardian)'
            : 'Quái vật';
        // If local player is already hidden in a stealth bush/smoke cloud, ignore late in-flight regular monster melee hits!
        const localHiddenInStealth =
          Boolean(gameRefs.localBushId) && performance.now() >= gameRefs.stealthBrokenUntil;
        if (!payload.fromBossArena && localHiddenInStealth) {
          break;
        }
        // Latency compensation: if Server/Host mob explicitly locked onto us, add +1.0m tolerance for Internet RTT
        const effectiveRadius =
          targetPlayerId && targetPlayerId === store.myPlayerId ? radius + 1.0 : radius;
        if (Math.hypot(p.x - cx, p.z - cz) <= effectiveRadius) {
          store.damagePlayer(dmg, undefined, sourceLabel);
        }
        break;
      }

      case 'OPEN_CHEST': {
        if (store.isHost) {
          store.openStarterChest();
        }
        break;
      }

      case 'LOOT_SPAWN': {
        const items = payload.items as DroppedItem[];
        if (Array.isArray(items) && (gameRefs.serverAuthoritativeSim || !store.isHost)) {
          store.mergeRemoteDroppedItems(items);
        }
        break;
      }

      case 'LOOT_PICKUP':
      case 'LOOT_REMOVED': {
        const itemId = String(payload.itemId ?? '');
        if (itemId) {
          store.removeDroppedItemById(itemId);
        }
        break;
      }

      case 'RESET_COOP': {
        store.resetGameLocalOnly();
        break;
      }

      default:
        break;
    }
  }
}

export const multiplayerClient = new MultiplayerClient();
