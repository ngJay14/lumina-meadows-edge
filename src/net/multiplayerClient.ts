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
import { useCharacterStore } from '../store/useCharacterStore';
import { sanitizeSkillEffect, resolveFieldVfxStyle } from '../../shared/characterTypes.mjs';
import { isPointInBossArena, isPointInSpecificBossArena, PLAYER_SPAWN } from '../data/worldLayout';
import {
  clearLocalAuthSession,
  getOrCreateProfileId,
  getStoredAuthToken,
  OpenWorldSaveData,
  SavedPlayerProgress,
} from './dbClient';
import { applyLiveGameConfig } from '../data/gameConfig';
import { applyLiveWorldRegions } from '../data/worldRegionsStore';
import { applyAssetManifest } from '../store/useAssetStore';
import { applyLiveMapAssets } from '../store/useMapAssetStore';
import { applyLiveCreatureAssets } from '../store/useCreatureAssetStore';
import { applyLiveSkills } from '../store/useSkillCatalogStore';
import { useNpcStore } from '../store/useNpcStore';
import { applyLiveItemCatalog } from '../store/useItemAssetStore';
import type { CurrencyDefinition, ItemAssetDefinition } from '../../shared/itemAssetTypes.mjs';
import type { BossSkillDefinition } from '../../shared/bossSkillTypes.mjs';
import type { BossTelegraphPlan } from '../../shared/bossSkillEngine.mjs';
import { MapAssetDefinition } from '../../shared/mapAssetTypes.mjs';
import { CreatureAssetDefinition } from '../../shared/creatureAssetTypes.mjs';
import { AssetOverrideEntry } from '../data/assetCatalog';
import { soundEngine } from '../utils/audio';
import {
  OP_PLAYER_STATE_S2C,
  OP_SIM_TICK_S2C,
  decodePlayerStateS2C,
  decodeSimTickS2C,
  encodePlayerStateC2S,
  type BinaryPlayerStateDecoded,
} from '../../shared/netBinaryCodec.mjs';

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
  meleeColor?: string;
  meleeType?: WeaponType;
  meleeRarity?: Rarity;
  meleeItemDefId?: string;
  meleeModelUrl?: string;
  bowColor?: string;
  bowItemDefId?: string;
  bowModelUrl?: string;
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

export interface PlayerMetaPacket {
  maxHp: number;
  level: number;
  meleeColor: string;
  meleeType: WeaponType;
  meleeRarity: Rarity;
  meleeItemDefId?: string;
  meleeModelUrl?: string;
  bowColor: string;
  bowItemDefId?: string;
  bowModelUrl?: string;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  deaths: number;
  deathCause: string | null;
}

type EventTarget = 'HOST' | 'OTHERS' | 'ALL' | 'PLAYER';

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private pendingQueue: string[] = [];
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private playerIdByShortId = new Map<number, string>();
  private enemyIdByShortIdx = new Map<number, string>();
  private bossIdByIdx: string[] = [];
  private binPlayerScratch: Partial<BinaryPlayerStateDecoded> = {
    position: [0, 0, 0],
    velocity: [0, 0],
  };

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
    ws.binaryType = 'arraybuffer';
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
      if (evt.data instanceof ArrayBuffer) {
        this.handleBinaryMessage(evt.data);
        return;
      }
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
    this.playerIdByShortId.clear();
    this.enemyIdByShortIdx.clear();
    this.bossIdByIdx = [];
        const lang = s.language;
        const disconnectMsg =
          lang === 'en'
            ? 'Disconnected from the room server!'
            : 'Mất kết nối tới máy chủ phòng chơi!';
        const disconnectSub =
          lang === 'en'
            ? `Room ${s.roomCode} • Please check your network and rejoin.`
            : `Phòng ${s.roomCode} • Vui lòng kiểm tra mạng và vào lại.`;
        s.setMultiplayerPatch({
          connectionStatus: 'DISCONNECTED',
          roomError: disconnectMsg,
          roomNotice: `📡 ${disconnectMsg}`,
        });
        s.pushRoomToast({
          kind: 'SELF_DISCONNECT',
          title: disconnectMsg,
          subtitle: disconnectSub,
          durationMs: 7500,
        });
        if (s.started) {
          s.showEventBanner(`📡 ${disconnectMsg}`, 5500);
        }
        soundEngine.playPlayerLeave(true);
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
    this.playerIdByShortId.clear();
    this.enemyIdByShortIdx.clear();
    this.bossIdByIdx = [];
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
    this.playerIdByShortId.clear();
    this.enemyIdByShortIdx.clear();
    this.bossIdByIdx = [];
    useGameStore.getState().leaveCoopRoom();
  }

  public startRoomGame(resumeSave?: OpenWorldSaveData | null): void {
    this.sendRaw(resumeSave ? { type: 'START_GAME', resumeSave } : { type: 'START_GAME' });
  }

  public sendPlayerProgressSnapshot(snapshot: SavedPlayerProgress): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 48 * 1024) return;
    this.ws.send(JSON.stringify({ type: 'PLAYER_PROGRESS_SNAPSHOT', snapshot }));
  }

  public requestCoopSave(payload: {
    snapshot: SavedPlayerProgress;
    unlockedPortals: string[];
    chestOpened: boolean;
    silent?: boolean;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'REQUEST_COOP_SAVE', ...payload }));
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
    // Tight 16KB client backpressure guard: never let queued movement frames delay PING or combat GAME_EVENTs!
    if (!urgent && this.ws.bufferedAmount > 16 * 1024) return;
    const hasExtraMeta =
      pkt.meleeColor !== undefined ||
      pkt.meleeType !== undefined ||
      pkt.meleeRarity !== undefined ||
      pkt.meleeItemDefId !== undefined ||
      pkt.meleeModelUrl !== undefined ||
      pkt.bowColor !== undefined ||
      pkt.bowItemDefId !== undefined ||
      pkt.bowModelUrl !== undefined ||
      pkt.damageDealt !== undefined ||
      pkt.damageTaken !== undefined ||
      pkt.healingDone !== undefined ||
      pkt.deaths !== undefined ||
      pkt.deathCause !== undefined;
    if (!hasExtraMeta) {
      // Ultra-compact 22-byte binary WebSocket frame (~95% smaller than JSON, zero GC)
      this.ws.send(encodePlayerStateC2S(pkt as unknown as Record<string, unknown>));
      return;
    }
    this.ws.send(JSON.stringify({ type: 'PLAYER_STATE', ...pkt }));
  }

  public sendPlayerMeta(pkt: PlayerMetaPacket): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 24 * 1024) return;
    this.ws.send(JSON.stringify({ type: 'PLAYER_META', ...pkt }));
  }

  public sendWorldSnapshot(snapshot: WorldNetSnapshot): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 16 * 1024) return;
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
    this.playerIdByShortId.clear();
    for (let i = 0; i < room.players.length; i++) {
      const rpMeta = room.players[i];
      if (typeof rpMeta.shortId === 'number' && rpMeta.shortId > 0) {
        this.playerIdByShortId.set(rpMeta.shortId, rpMeta.id);
      }
    }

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
        // Preserve fresher live level if a recent binary/meta packet already updated it within 2s
        const recentlyUpdatedLive =
          existing.lastUpdated > 0 && performance.now() - existing.lastUpdated < 2000;
        if (!recentlyUpdatedLive || p.level > existing.level) {
          existing.level = p.level;
        }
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
        if (msg.worldRegions) {
          applyLiveWorldRegions(
            msg.worldRegions,
            typeof msg.worldRegionsVersion === 'number' ? msg.worldRegionsVersion : undefined
          );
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

      case 'WORLD_REGIONS_UPDATED': {
        if (msg.config) {
          applyLiveWorldRegions(
            msg.config,
            typeof msg.version === 'number' ? msg.version : undefined
          );
        }
        break;
      }

      case 'ASSET_MANIFEST_UPDATED': {
        if (msg.overrides && typeof msg.overrides === 'object') {
          applyAssetManifest(msg.overrides as Record<string, AssetOverrideEntry>);
        }
        break;
      }

      case 'MAP_ASSETS_UPDATED': {
        if (Array.isArray(msg.assets)) {
          applyLiveMapAssets(
            msg.assets as MapAssetDefinition[],
            typeof msg.version === 'number' ? msg.version : undefined
          );
        }
        break;
      }

      case 'CREATURE_ASSETS_UPDATED': {
        if (Array.isArray(msg.creatures)) {
          applyLiveCreatureAssets(
            msg.creatures as CreatureAssetDefinition[],
            typeof msg.version === 'number' ? msg.version : undefined
          );
        }
        break;
      }

      case 'SKILLS_CATALOG_UPDATED': {
        if (Array.isArray(msg.skills)) {
          applyLiveSkills(
            msg.skills as BossSkillDefinition[],
            typeof msg.version === 'number' ? msg.version : undefined
          );
        }
        break;
      }

      case 'NPCS_UPDATED': {
        if (Array.isArray(msg.npcs)) {
          useNpcStore
            .getState()
            .applyNpcList(msg.npcs, typeof msg.version === 'number' ? msg.version : undefined);
        }
        break;
      }

      case 'ITEM_ASSETS_UPDATED': {
        applyLiveItemCatalog(
          msg.currencies as CurrencyDefinition[] | undefined,
          msg.items as ItemAssetDefinition[] | undefined,
          typeof msg.version === 'number' ? msg.version : undefined
        );
        break;
      }

      case 'FORCE_LOGOUT': {
        const reason = String(
          msg.reason ?? 'Phiên đăng nhập của bạn đã bị Quản trị viên kết thúc.'
        );
        clearLocalAuthSession();
        gameRefs.remotePlayers.clear();
    this.playerIdByShortId.clear();
    this.enemyIdByShortIdx.clear();
    this.bossIdByIdx = [];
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
          this.indexInitialSimLookup(initialSim);
          const resumedPlayer = (msg.resumedPlayer as SavedPlayerProgress | null | undefined) ?? null;
          const resumedWorld =
            (msg.resumedWorld as {
              defeatedBossIds?: string[];
              unlockedPortals?: string[];
              chestOpened?: boolean;
              shrineLit?: boolean;
            } | null | undefined) ?? null;
          const mySpawn =
            resumedPlayer?.playerPos && resumedPlayer.playerPos.length >= 3
              ? resumedPlayer.playerPos
              : myId
              ? room.spawns?.[myId]
              : undefined;
          gameRefs.serverAuthoritativeSim = Boolean(msg.serverAuthoritative || initialSim);
          void store
            .launchWithGeneratedMap(
              'COOP',
              room.mapSeed,
              mySpawn,
              undefined,
              room.players.length,
              undefined,
              roomDiff
            )
            .then(() => {
              if (initialSim) {
                useGameStore.getState().applyInitialServerSim(initialSim);
              }
              if (resumedPlayer || resumedWorld) {
                useGameStore.getState().applyCoopResumedState(resumedPlayer, resumedWorld);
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
        const lang = store.language;
        const joinedName = String(msg.playerName ?? 'Warden');
        const joinedMember = room.players.find((p) => p.id === String(msg.playerId ?? ''));
        this.syncRoomPlayers(room, store.myPlayerId);
        const joinNotice =
          lang === 'en'
            ? `✨ ${joinedName} joined the room (${room.players.length}/${room.maxPlayers})`
            : `✨ ${joinedName} đã vào phòng (${room.players.length}/${room.maxPlayers})`;
        store.setMultiplayerPatch({
          roomPlayers: room.players,
          isHost: room.hostId === store.myPlayerId,
          roomNotice: joinNotice,
        });
        store.pushRoomToast({
          kind: 'JOIN',
          title:
            lang === 'en'
              ? `${joinedName} joined the room`
              : `${joinedName} đã vào phòng`,
          subtitle: `${room.players.length}/${room.maxPlayers}`,
          cloakColor: joinedMember?.cloakColor ?? '#10b981',
          durationMs: 4000,
        });
        if (store.started) {
          store.showEventBanner(joinNotice, 3400);
        }
        if (room.hostId === store.myPlayerId && store.started) {
          useGameStore.getState().syncEnemiesToTotalPlayerLevel();
        }
        break;
      }

      case 'PLAYER_LEFT': {
        const room = msg.room as RoomSnapshot;
        const lang = store.language;
        const leftId = String(msg.playerId ?? '');
        const leftName = String(msg.playerName ?? 'Warden');
        const leftCloak = String(msg.cloakColor ?? '#fb7185');
        const reason = String(msg.reason ?? 'LEAVE');
        const isDisconnect = reason === 'DISCONNECT';
        const isPvpRoom = (msg.roomMode ?? room.roomMode) === 'PVP';
        const wasInMatch = Boolean(msg.wasInMatch ?? store.started);
        const aliveCount =
          typeof msg.aliveCount === 'number'
            ? msg.aliveCount
            : room.players.filter((p) => p.alive).length;
        const newHostName = String(msg.newHostName ?? 'Warden');

        gameRefs.remotePlayers.delete(leftId);
        this.syncRoomPlayers(room, store.myPlayerId);
        const nowHost = room.hostId === store.myPlayerId;
        const icon = isDisconnect ? '📡' : '🚪';

        const actionLabel =
          lang === 'en'
            ? isDisconnect
              ? 'disconnected and left the room'
              : isPvpRoom && wasInMatch
              ? 'left the PvP match'
              : 'left the room'
            : isDisconnect
            ? 'đã mất kết nối và rời khỏi phòng'
            : isPvpRoom && wasInMatch
            ? 'đã rời trận PvP'
            : 'đã rời khỏi phòng';

        const countSuffix =
          isPvpRoom && wasInMatch
            ? lang === 'en'
              ? `${aliveCount} alive`
              : `Còn ${aliveCount} người sống sót`
            : `${room.players.length}/${room.maxPlayers}`;

        const hostSubtitle = msg.hostChanged
          ? lang === 'en'
            ? nowHost
              ? '👑 You are now the Host!'
              : `👑 ${newHostName} is now Host`
            : nowHost
            ? '👑 Bạn trở thành Chủ phòng mới!'
            : `👑 ${newHostName} trở thành Chủ phòng mới`
          : '';

        const hostSuffix = hostSubtitle ? ` • ${hostSubtitle}` : '';
        const notice = `${icon} ${leftName} ${actionLabel} (${countSuffix})${hostSuffix}`;

        store.setMultiplayerPatch({
          roomPlayers: room.players,
          isHost: nowHost,
          roomNotice: notice,
        });
        store.pushRoomToast({
          kind: isDisconnect ? 'DISCONNECT' : 'LEAVE',
          title: `${leftName} ${actionLabel}`,
          subtitle: hostSubtitle ? `${countSuffix} • ${hostSubtitle}` : countSuffix,
          cloakColor: leftCloak,
          durationMs: 6000,
        });
        store.addChatMessage({
          id: `sys-left-${leftId}-${Number(msg.timestamp ?? Date.now())}`,
          senderId: 'SYSTEM',
          senderName: lang === 'en' ? 'System' : 'Hệ thống',
          cloakColor: isDisconnect ? '#fb7185' : '#fbbf24',
          text: notice,
          createdAt: Number(msg.timestamp ?? Date.now()),
        });
        soundEngine.playPlayerLeave(isDisconnect);
        if (store.started) {
          store.showEventBanner(notice, 5000);
          if (isPvpRoom) {
            useGameStore.setState((s) => ({
              killFeed: [
                {
                  id: `left-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  text: notice,
                  createdAt: performance.now(),
                },
                ...s.killFeed,
              ].slice(0, 6),
            }));
          }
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
        this.indexInitialSimLookup(initialSim);
        const resumedPlayersMap =
          (msg.resumedPlayers as Record<string, SavedPlayerProgress> | null | undefined) ?? null;
        const resumedWorld =
          (msg.resumedWorld as {
            defeatedBossIds?: string[];
            unlockedPortals?: string[];
            chestOpened?: boolean;
            shrineLit?: boolean;
          } | null | undefined) ?? null;

        // Pre-position remote teammates to their exact saved positions/stats when resuming Co-op
        if (resumedPlayersMap) {
          for (const [pid, sp] of Object.entries(resumedPlayersMap)) {
            if (pid === store.myPlayerId) continue;
            const rp = gameRefs.remotePlayers.get(pid);
            if (rp && Array.isArray(sp.playerPos) && sp.playerPos.length >= 3) {
              rp.currentPos.set(sp.playerPos[0], 0, sp.playerPos[2]);
              rp.targetPos.set(sp.playerPos[0], 0, sp.playerPos[2]);
              rp.currentYaw = Number(sp.yaw) || 0;
              rp.targetYaw = Number(sp.yaw) || 0;
              rp.hp = Number(sp.currentHp) || rp.hp;
              rp.maxHp = Number(sp.maxHp) || rp.maxHp;
              rp.level = Number(sp.level) || rp.level;
              rp.cloakColor = sp.cloakColor || rp.cloakColor;
            }
          }
        }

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
            const mySaved =
              resumedPlayersMap && store.myPlayerId
                ? resumedPlayersMap[store.myPlayerId] ?? null
                : null;
            if (mySaved || resumedWorld) {
              useGameStore.getState().applyCoopResumedState(mySaved, resumedWorld);
            }
          });
        break;
      }

      case 'COOP_PROGRESS_SAVED': {
        const ok = Boolean(msg.ok);
        const silent = Boolean(msg.silent);
        const savedAt = msg.savedAt ? String(msg.savedAt) : new Date().toISOString();
        const savedBy = String(msg.savedBy ?? 'Host');
        const playerCount = Number(msg.playerCount ?? 1);
        useGameStore.setState({
          isSavingProgress: false,
          ...(ok ? { lastSavedAt: savedAt } : {}),
        });
        if (!silent) {
          const lang = useGameStore.getState().language;
          if (ok) {
            useGameStore.getState().showEventBanner(
              lang === 'en'
                ? `💾 Co-op progress saved by ${savedBy} (${playerCount} players)!`
                : `💾 ${savedBy} đã lưu tiến trình Co-op (toàn bộ ${playerCount} người chơi)!`,
              3200
            );
          } else {
            useGameStore.getState().showEventBanner(
              String(
                msg.error ||
                  (lang === 'en'
                    ? '⚠️ Failed to save Co-op progress'
                    : '⚠️ Không thể lưu tiến trình Co-op')
              ),
              3200
            );
          }
        }
        break;
      }

      case 'SIM_TICK': {
        if (Array.isArray(msg.roster)) {
          for (let i = 0; i < msg.roster.length; i++) {
            const row = msg.roster[i] as { id?: string; shortIdx?: number };
            if (row && typeof row.id === 'string' && typeof row.shortIdx === 'number') {
              this.enemyIdByShortIdx.set(row.shortIdx, row.id);
            }
          }
        }
        if (Array.isArray(msg.bossIds)) {
          this.bossIdByIdx = (msg.bossIds as unknown[]).map((v) => String(v));
        }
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

      case 'PLAYER_META': {
        const pid = String(msg.playerId ?? '');
        if (!pid || pid === store.myPlayerId) break;
        const rp = gameRefs.remotePlayers.get(pid);
        if (!rp) break;
        if (typeof msg.name === 'string') rp.name = msg.name;
        if (typeof msg.cloakColor === 'string') rp.cloakColor = msg.cloakColor;
        if (typeof msg.maxHp === 'number') rp.maxHp = msg.maxHp;
        if (typeof msg.level === 'number' && msg.level !== rp.level) {
          rp.level = msg.level;
          rp.lastUpdated = performance.now();
          const curPlayers = store.roomPlayers;
          if (curPlayers.some((m) => m.id === pid && m.level !== rp.level)) {
            store.setMultiplayerPatch({
              roomPlayers: curPlayers.map((m) => (m.id === pid ? { ...m, level: rp.level } : m)),
            });
          }
        }
        if (typeof msg.meleeColor === 'string') rp.meleeColor = msg.meleeColor;
        if (typeof msg.meleeType === 'string') rp.meleeType = msg.meleeType as WeaponType;
        if (typeof msg.meleeRarity === 'string') rp.meleeRarity = msg.meleeRarity as Rarity;
        if (typeof msg.meleeItemDefId === 'string') rp.meleeItemDefId = msg.meleeItemDefId;
        if (typeof msg.meleeModelUrl === 'string') rp.meleeModelUrl = msg.meleeModelUrl;
        if (typeof msg.bowColor === 'string') rp.bowColor = msg.bowColor;
        if (typeof msg.bowItemDefId === 'string') rp.bowItemDefId = msg.bowItemDefId;
        if (typeof msg.bowModelUrl === 'string') rp.bowModelUrl = msg.bowModelUrl;
        if (typeof msg.damageDealt === 'number') rp.damageDealt = msg.damageDealt;
        if (typeof msg.damageTaken === 'number') rp.damageTaken = msg.damageTaken;
        if (typeof msg.healingDone === 'number') rp.healingDone = msg.healingDone;
        if (typeof msg.deaths === 'number') rp.deaths = msg.deaths;
        if (typeof msg.deathCause === 'string' && msg.deathCause) rp.deathCause = msg.deathCause;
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
            meleeItemDefId: typeof msg.meleeItemDefId === 'string' ? msg.meleeItemDefId : undefined,
            meleeModelUrl: typeof msg.meleeModelUrl === 'string' ? msg.meleeModelUrl : undefined,
            bowColor: String(msg.bowColor ?? '#a0522d'),
            bowItemDefId: typeof msg.bowItemDefId === 'string' ? msg.bowItemDefId : undefined,
            bowModelUrl: typeof msg.bowModelUrl === 'string' ? msg.bowModelUrl : undefined,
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
          if (typeof msg.meleeItemDefId === 'string') rp.meleeItemDefId = msg.meleeItemDefId;
          if (typeof msg.meleeModelUrl === 'string') rp.meleeModelUrl = msg.meleeModelUrl;
          rp.bowColor = String(msg.bowColor ?? rp.bowColor);
          if (typeof msg.bowItemDefId === 'string') rp.bowItemDefId = msg.bowItemDefId;
          if (typeof msg.bowModelUrl === 'string') rp.bowModelUrl = msg.bowModelUrl;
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

      case 'BOSS_MUD_CLEAR': {
        const center = Array.isArray(payload.arenaCenter)
          ? (payload.arenaCenter as [number, number])
          : null;
        const radius = Number(payload.arenaRadius ?? 28);
        store.clearBossMudInArena(center, radius);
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
          payload.bossId ? String(payload.bossId) : 'boss-1',
          Boolean(payload.reset)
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

      case 'CHAR_SKILL_FIELD': {
        const rawEff = payload.effect;
        if (!rawEff || typeof rawEff !== 'object') break;
        const eff = sanitizeSkillEffect(rawEff, 0);
        const nowWall = Date.now();
        const isCoop = store.mode === 'COOP';
        const isInstantPulse = Boolean(payload.instantPulse);
        const cx = Number(payload.casterX ?? 0);
        const cz = Number(payload.casterZ ?? 0);
        const cyaw = Number(payload.casterYaw ?? 0);

        if (isInstantPulse) {
          if (isCoop && (eff.targetTeam === 'ALLY' || eff.targetTeam === 'ALL')) {
            const px = gameRefs.playerPosition.x;
            const pz = gameRefs.playerPosition.z;
            const dx = px - cx;
            const dz = pz - cz;
            const r = Math.max(0.5, eff.radius) + 0.6;
            if (dx * dx + dz * dz <= r * r) {
              if (eff.effectType === 'HEAL_ZONE' && eff.healPct > 0) {
                store.applyLocalAllyHeal(eff.healPct);
              }
              if (eff.effectType === 'BUFF_ZONE') {
                store.applyLocalAllyBuff({
                  durationMs: Math.max(500, Math.round((eff.statusDurationSec || 3.5) * 1000)),
                  buffStats: eff.buffStats,
                  speedMult: eff.speedMult,
                  atkMult: eff.atkMult,
                  damageReductionPct: eff.damageReductionPct,
                  staminaRegenMult: eff.staminaRegenMult,
                });
              }
            }
          }
          break;
        }

        const durMs = Math.max(400, Math.round((eff.durationSec || 3.5) * 1000));
        if (gameRefs.activeSkillFields.length >= 24) {
          gameRefs.activeSkillFields.shift();
        }
        gameRefs.activeSkillFields.push({
          id: String(payload.id || `rfield_${senderId}_${nowWall}`),
          casterId: senderId,
          isLocalCaster: false,
          isFromAlly: isCoop,
          casterX: cx,
          casterZ: cz,
          casterYaw: cyaw,
          vfxColorHex: String(payload.vfxColorHex || eff.vfxColorHex || '#38bdf8'),
          vfxStyle: resolveFieldVfxStyle(eff),
          effect: eff,
          createdAt: nowWall,
          expiresAt: nowWall + durMs,
          lastTickAt: 0,
          atkBuffAtCast: 1.0,
        });
        useCharacterStore.getState().bumpSkillFieldVersion();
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

      case 'BOSS_TELEGRAPH': {
        const bId = typeof payload.bossId === 'string' ? payload.bossId : undefined;
        const plan = (payload.plan as BossTelegraphPlan) ?? null;
        store.updateBossTelemetry(
          {
            activeTelegraph: plan,
            activeTelegraphStartedAt: Date.now(),
          },
          bId
        );
        break;
      }

      case 'BOSS_TELEGRAPH_CLEAR': {
        const bId = typeof payload.bossId === 'string' ? payload.bossId : undefined;
        store.updateBossTelemetry(
          {
            activeTelegraph: null,
            activeTelegraphStartedAt: 0,
          },
          bId
        );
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

  private indexInitialSimLookup(initialSim: Record<string, unknown> | null): void {
    if (!initialSim) return;
    if (Array.isArray(initialSim.enemies)) {
      this.enemyIdByShortIdx.clear();
      for (let i = 0; i < initialSim.enemies.length; i++) {
        const row = initialSim.enemies[i] as { id?: string; shortIdx?: number };
        if (row && typeof row.id === 'string' && typeof row.shortIdx === 'number') {
          this.enemyIdByShortIdx.set(row.shortIdx, row.id);
        }
      }
    }
    if (Array.isArray(initialSim.bossIds)) {
      this.bossIdByIdx = (initialSim.bossIds as unknown[]).map((v) => String(v));
    } else if (Array.isArray(initialSim.bosses)) {
      this.bossIdByIdx = (initialSim.bosses as Array<{ id?: string }>).map((b) =>
        String(b?.id ?? '')
      );
    }
  }

  private handleBinaryMessage(buf: ArrayBuffer): void {
    if (buf.byteLength < 1) return;
    const op = new Uint8Array(buf, 0, 1)[0];
    const store = useGameStore.getState();

    if (op === OP_PLAYER_STATE_S2C) {
      const decoded = decodePlayerStateS2C(buf, 0, buf.byteLength, this.binPlayerScratch);
      if (!decoded || typeof decoded.shortId !== 'number') return;
      const pid = this.playerIdByShortId.get(decoded.shortId);
      if (!pid || pid === store.myPlayerId) return;
      const rp = gameRefs.remotePlayers.get(pid);
      if (!rp) return;

      const nowRecv = performance.now();
      const pos = decoded.position;
      const vel = decoded.velocity;
      rp.targetPos.set(pos[0], pos[1], pos[2]);
      rp.velX = vel[0];
      rp.velZ = vel[1];
      rp.receivedAt = nowRecv;
      rp.targetYaw = decoded.yaw;

      const nextHead = (rp.snapHead + 1) % rp.snapshots.length;
      const snapSlot = rp.snapshots[nextHead];
      snapSlot.x = pos[0];
      snapSlot.y = pos[1];
      snapSlot.z = pos[2];
      snapSlot.yaw = decoded.yaw;
      snapSlot.t = nowRecv;
      rp.snapHead = nextHead;
      if (rp.snapCount < rp.snapshots.length) rp.snapCount += 1;

      rp.playerState = decoded.playerState as PlayerState;
      if (
        !rp.optimisticHpUntil ||
        nowRecv >= rp.optimisticHpUntil ||
        decoded.hp <= rp.hp ||
        !decoded.alive
      ) {
        rp.hp = decoded.hp;
      }
      rp.maxHp = decoded.maxHp;
      const prevLevel = rp.level;
      rp.level = decoded.level;
      if (rp.level !== prevLevel) {
        const curPlayers = store.roomPlayers;
        if (curPlayers.some((m) => m.id === pid && m.level !== rp.level)) {
          store.setMultiplayerPatch({
            roomPlayers: curPlayers.map((m) => (m.id === pid ? { ...m, level: rp.level } : m)),
          });
        }
        if (store.isHost && store.started) {
          store.syncEnemiesToTotalPlayerLevel();
        }
      }
      rp.alive = decoded.alive;
      if (rp.hp > 0 && rp.alive && rp.playerState === 'DEAD') {
        rp.playerState = 'IDLE';
      }
      rp.isAttacking = decoded.isAttacking;
      rp.usingBow = decoded.usingBow;
      rp.isDodging = decoded.isDodging;
      rp.comboStep = decoded.comboStep;
      rp.hurtFlash = decoded.hurtFlash;
      rp.stealthBroken = decoded.stealthBroken;
      rp.inStealth = decoded.inStealth;
      rp.isSpawnProtected = decoded.isSpawnProtected;
      rp.isDowned = decoded.isDowned;
      rp.downedRemainingSec = decoded.downedRemainingSec;
      rp.isRooted = decoded.isRooted;
      rp.hasWindBuff = decoded.hasWindBuff;
      rp.torchActive = decoded.torchActive;
      rp.inForge = decoded.inForge;
      rp.lastUpdated = nowRecv;
      return;
    }

    if (op === OP_SIM_TICK_S2C) {
      // Fallback: populate bossIdByIdx from store.bosses if binary tick arrived before roster
      if (this.bossIdByIdx.length === 0 && store.bosses.length > 0) {
        this.bossIdByIdx = store.bosses.map((b) => b.id);
      }
      const pkt = decodeSimTickS2C(
        buf,
        this.enemyIdByShortIdx,
        this.bossIdByIdx,
        0,
        buf.byteLength
      );
      if (pkt) {
        store.applyServerSimTick(pkt);
      }
    }
  }
}

export const multiplayerClient = new MultiplayerClient();
