export const OP_PLAYER_STATE_C2S: 0x01;
export const OP_PLAYER_STATE_S2C: 0x02;
export const OP_SIM_TICK_S2C: 0x03;

export const PLAYER_STATES_BIN: readonly string[];
export const PLAYER_STATE_C2S_BYTES: number;
export const PLAYER_STATE_S2C_BYTES: number;

export interface BinaryPlayerStateDecoded {
  shortId?: number;
  position: [number, number, number];
  velocity: [number, number];
  yaw: number;
  hp: number;
  maxHp: number;
  level: number;
  playerState: string;
  comboStep: number;
  downedRemainingSec: number;
  isAttacking: boolean;
  usingBow: boolean;
  isDodging: boolean;
  hurtFlash: boolean;
  stealthBroken: boolean;
  inStealth: boolean;
  isSpawnProtected: boolean;
  isDowned: boolean;
  isRooted: boolean;
  hasWindBuff: boolean;
  torchActive: boolean;
  inForge: boolean;
  alive: boolean;
}

export function encodePlayerStateC2S(pkt: Record<string, unknown>): Uint8Array;
export function decodePlayerStateC2S(
  buf: ArrayBuffer,
  byteOffset?: number,
  byteLength?: number,
  out?: Partial<BinaryPlayerStateDecoded>
): BinaryPlayerStateDecoded | null;

export function encodePlayerStateS2C(
  shortId: number,
  pkt: Record<string, unknown>
): Uint8Array;
export function decodePlayerStateS2C(
  buf: ArrayBuffer,
  byteOffset?: number,
  byteLength?: number,
  out?: Partial<BinaryPlayerStateDecoded>
): BinaryPlayerStateDecoded | null;

export function encodeSimTickS2C(params: {
  t: number;
  kf: boolean | number;
  e: unknown[][];
  b: unknown[][];
  dn?: number[] | null;
  fog?: number[] | null;
}): Uint8Array;

export function decodeSimTickS2C(
  buf: ArrayBuffer,
  enemyIdByShortIdx: Map<number, string> | null,
  bossIdByIdx: string[] | null,
  byteOffset?: number,
  byteLength?: number
): Record<string, unknown> | null;
