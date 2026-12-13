export const DEFAULT_CELL_SIZE: number;

export interface CircleCollider2D {
  kind: 0;
  x: number;
  z: number;
  radius: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  _stamp: number;
}

export interface ObbCollider2D {
  kind: 1;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  _stamp: number;
}

export type Collider2D = CircleCollider2D | ObbCollider2D;

export function makeCircleCollider(x: number, z: number, radius: number): CircleCollider2D;

export function makeObbCollider(
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  rotationY?: number
): ObbCollider2D;

export class SpatialCollisionWorld2D {
  cellSize: number;
  invCellSize: number;
  boundHalfSize: number;

  constructor(cellSize?: number);
  setWorldBounds(halfSize: number): void;
  setGroup(groupKey: string, shapes: Collider2D[]): void;
  clearGroup(groupKey: string): void;
  clearAll(): void;
  resolveCircleMove(
    x: number,
    z: number,
    vx: number,
    vz: number,
    dt: number,
    radius: number,
    out: { x: number; z: number }
  ): { x: number; z: number };
}
