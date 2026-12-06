export const FOW_CELL_SIZE: 8;
export const DEFAULT_FOW_WORLD_HALF_SIZE: 192;

export interface FogGridMetrics {
  cellSize: number;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  cols: number;
  rows: number;
  totalBits: number;
  byteLength: number;
}

export function getFogGridMetrics(worldHalfSize?: number, cellSize?: number): FogGridMetrics;
export function createFogBitset(worldHalfSize?: number, cellSize?: number): Uint8Array;
export function worldToFogCell(x: number, z: number, metrics: FogGridMetrics): [number, number];
export function isFogCellRevealed(
  bitset: Uint8Array | null | undefined,
  gx: number,
  gz: number,
  metrics: FogGridMetrics
): boolean;
export function isWorldPointRevealed(
  bitset: Uint8Array | null | undefined,
  x: number,
  z: number,
  metrics: FogGridMetrics
): boolean;
export function revealFogRadius(
  bitset: Uint8Array | null | undefined,
  worldX: number,
  worldZ: number,
  radiusM: number,
  metrics: FogGridMetrics
): number;
export function countRevealedFogCells(bitset: Uint8Array | null | undefined): number;
export function mergeFogBitsets(
  a: Uint8Array | null | undefined,
  b: Uint8Array | null | undefined
): Uint8Array;
export function encodeFogBitsetBase64(bitset: Uint8Array | null | undefined): string;
export function decodeFogBitsetBase64(base64: string, expectedByteLength?: number): Uint8Array;
