export const CHUNK_SIZE: number;
export const FOG_CELL_SIZE: number;
export const CHUNK_TIER_RADIUS: Readonly<{ ECO: 1; BALANCED: 2; HIGH: 3 }>;
export function getChunkTierRadius(tier: 'ECO' | 'BALANCED' | 'HIGH' | string): number;
export function collectChunksForTier(
  cx: number,
  cz: number,
  tier?: 'ECO' | 'BALANCED' | 'HIGH' | string,
  outSet?: Set<string>
): Set<string>;

export interface ChunkCoord {
  cx: number;
  cz: number;
}

export interface SpatialEntityPoint {
  x: number;
  z: number;
  alive?: boolean;
}

export function worldToChunkCoord(x: number, z: number, chunkSize?: number): ChunkCoord;
export function worldToChunkKey(x: number, z: number, chunkSize?: number): string;
export function chunkKey(cx: number, cz: number): string;
export function parseChunkKey(key: string): ChunkCoord | null;
export function collectChunksInRadius(
  cx: number,
  cz: number,
  tierRadius?: number,
  outSet?: Set<string>
): Set<string>;
export function computeUnionAoiChunks(
  players: Iterable<SpatialEntityPoint>,
  tierRadius?: number,
  chunkSize?: number,
  outSet?: Set<string>
): Set<string>;

export class SpatialGridHash {
  readonly cellSize: number;
  readonly size: number;
  constructor(cellSize?: number);
  upsert(id: string, x: number, z: number): void;
  remove(id: string): boolean;
  clear(): void;
  getCell(key: string): Set<string> | undefined;
  getEntry(id: string): { id: string; x: number; z: number; cellKey: string } | null;
  queryInChunks(chunkKeySet: Set<string>, outIds?: string[]): string[];
  queryRadius(x: number, z: number, radius: number, outIds?: string[]): string[];
}
