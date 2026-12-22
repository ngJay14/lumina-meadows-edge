/**
 * Typed Gameplay Event Bus for Lumina — Meadow's Edge.
 * Decouples combat, loot, exploration, and NPC interactions from Quest / Event trackers.
 */

export type GameplayEventMap = {
  MOB_KILLED: {
    mobId: string;
    creatureAssetId?: string;
    kind?: string;
    regionId?: string;
    isBoss?: boolean;
  };
  BOSS_DEFEATED: {
    bossId: string;
    creatureAssetId?: string;
    regionId?: string;
  };
  ITEM_COLLECTED: {
    itemId: string;
    qty: number;
    source: 'LOOT' | 'BUY' | 'BARTER' | 'QUEST' | 'CHEST';
  };
  REGION_ENTERED: {
    regionId: string;
  };
  NPC_INTERACTED: {
    npcId: string;
    instanceId: string;
    service?: string;
  };
  NPC_TRADE_COMPLETED: {
    npcId: string;
    offerId: string;
    mode: 'BUY' | 'BARTER' | 'SELL';
    itemId: string;
    qty: number;
  };
};

export type GameplayEventType = keyof GameplayEventMap;
export type GameplayEventHandler<K extends GameplayEventType> = (payload: GameplayEventMap[K]) => void;

const listeners: { [K in GameplayEventType]?: Set<GameplayEventHandler<K>> } = {};

export function onGameplayEvent<K extends GameplayEventType>(
  type: K,
  handler: GameplayEventHandler<K>
): () => void {
  let set = listeners[type] as Set<GameplayEventHandler<K>> | undefined;
  if (!set) {
    set = new Set();
    (listeners as Record<string, Set<unknown>>)[type] = set as Set<unknown>;
  }
  set.add(handler);
  return () => {
    set?.delete(handler);
  };
}

export function emitGameplayEvent<K extends GameplayEventType>(
  type: K,
  payload: GameplayEventMap[K]
): void {
  const set = listeners[type] as Set<GameplayEventHandler<K>> | undefined;
  if (!set || set.size === 0) return;
  for (const fn of set) {
    try {
      fn(payload);
    } catch (err) {
      console.warn(`[GameplayEventBus] listener error on ${type}:`, err);
    }
  }
}
