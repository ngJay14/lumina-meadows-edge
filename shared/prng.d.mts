export type SeedPart = string | number | null | undefined;

export interface WeightedEntry {
  weight?: number;
  probability?: number;
}

export function hashSeed(...parts: SeedPart[]): number;
export function mulberry32(seed: number): () => number;
export function createSeededRng(...seedParts: SeedPart[]): () => number;
export function seededRange(rng: () => number, min: number, max: number): number;
export function seededInt(rng: () => number, min: number, max: number): number;
export function seededPickWeighted<T extends WeightedEntry>(
  rng: () => number,
  entries: readonly T[]
): T | null;
