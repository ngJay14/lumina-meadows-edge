/**
 * Shared Pure-JS 2D XZ Spatial Collision Engine for Lumina — Meadow's Edge.
 *
 * Replaces @react-three/rapier WASM on the client (saving ~2.5MB WASM + ~50MB RAM +
 * zero chunk-crossing React/WASM mount spikes) while matching the 2.5D flat-ground
 * architecture and server/roomSim.mjs physics.
 *
 * Hot-path `resolveCircleMove` performs ZERO heap allocations per call.
 */

export const DEFAULT_CELL_SIZE = 8;

/**
 * Create a static 2D circle collider on the XZ plane.
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 */
export function makeCircleCollider(x, z, radius) {
  return {
    kind: 0, // 0 = circle
    x,
    z,
    radius,
    minX: x - radius,
    maxX: x + radius,
    minZ: z - radius,
    maxZ: z + radius,
    _stamp: 0,
  };
}

/**
 * Create a static 2D oriented bounding box (OBB) collider on the XZ plane,
 * matching Three.js right-handed Y-axis rotation `rotation={[0, rotationY, 0]}`.
 *
 * @param {number} x Center X
 * @param {number} z Center Z
 * @param {number} halfW Half-extent along local X
 * @param {number} halfD Half-extent along local Z
 * @param {number} [rotationY=0] Three.js Y-axis rotation in radians
 */
export function makeObbCollider(x, z, halfW, halfD, rotationY = 0) {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const absCos = Math.abs(cos);
  const absSin = Math.abs(sin);
  const extX = halfW * absCos + halfD * absSin;
  const extZ = halfW * absSin + halfD * absCos;
  return {
    kind: 1, // 1 = obb
    x,
    z,
    halfW,
    halfD,
    cos,
    sin,
    minX: x - extX,
    maxX: x + extX,
    minZ: z - extZ,
    maxZ: z + extZ,
    _stamp: 0,
  };
}

/**
 * Pack 2 signed cell coordinates (cx, cz) into a single safe integer key.
 * Supports cell coords in [-32768, 32767] (world extent +/-262km at 8m cells).
 */
function cellKey(cx, cz) {
  return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
}

export class SpatialCollisionWorld2D {
  /**
   * @param {number} [cellSize=8]
   */
  constructor(cellSize = DEFAULT_CELL_SIZE) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
    /** @type {Map<string, Array<object>>} */
    this.groups = new Map();
    /** @type {Map<number, Array<object>>} */
    this.grid = new Map();
    this.boundHalfSize = 0; // 0 = unbounded
    this._visitStamp = 1;
    this._dirty = false;
  }

  /**
   * Set outer square world boundary (matches WorldEnvironment perimeter walls at +/- (halfSize - 1)).
   * @param {number} halfSize
   */
  setWorldBounds(halfSize) {
    this.boundHalfSize = Math.max(0, Number(halfSize) || 0);
  }

  /**
   * Replace all colliders belonging to a named group (e.g., 'world-base', 'world-props', 'bridges', 'dynamic-assets').
   * @param {string} groupKey
   * @param {Array<object>} shapes
   */
  setGroup(groupKey, shapes) {
    if (!shapes || shapes.length === 0) {
      if (this.groups.delete(groupKey)) {
        this._dirty = true;
      }
      return;
    }
    this.groups.set(groupKey, shapes);
    this._dirty = true;
  }

  /**
   * Remove a collider group.
   * @param {string} groupKey
   */
  clearGroup(groupKey) {
    if (this.groups.delete(groupKey)) {
      this._dirty = true;
    }
  }

  /**
   * Clear all groups and bounds.
   */
  clearAll() {
    this.groups.clear();
    this.grid.clear();
    this._dirty = false;
  }

  /**
   * Rebuild the flat spatial hash grid from all active groups.
   * Only runs when a group changes (map load / bridge update / dynamic asset update), never per-frame.
   */
  _rebuildGrid() {
    this.grid.clear();
    const inv = this.invCellSize;
    for (const shapes of this.groups.values()) {
      for (let i = 0; i < shapes.length; i++) {
        const s = shapes[i];
        const minCx = Math.floor(s.minX * inv);
        const maxCx = Math.floor(s.maxX * inv);
        const minCz = Math.floor(s.minZ * inv);
        const maxCz = Math.floor(s.maxZ * inv);
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const k = cellKey(cx, cz);
            let bucket = this.grid.get(k);
            if (!bucket) {
              bucket = [];
              this.grid.set(k, bucket);
            }
            bucket.push(s);
          }
        }
      }
    }
    this._dirty = false;
  }

  /**
   * Resolve 2D circle movement from (x, z) with velocity (vx, vz) over dt seconds,
   * sliding smoothly along circles, rotated OBBs, and world boundaries.
   * Writes resulting coordinates into `out` ({ x, z }) and returns `out`.
   * Zero allocations.
   *
   * @param {number} x
   * @param {number} z
   * @param {number} vx
   * @param {number} vz
   * @param {number} dt
   * @param {number} radius
   * @param {{ x: number, z: number }} out
   */
  resolveCircleMove(x, z, vx, vz, dt, radius, out) {
    if (this._dirty) {
      this._rebuildGrid();
    }

    const totalDx = vx * dt;
    const totalDz = vz * dt;
    const dist = Math.hypot(totalDx, totalDz);

    // Sub-step fast movements (e.g., Dash / Bounce Pad) to prevent tunneling through thin fences/guardrails
    const maxStep = Math.max(0.15, radius * 0.72);
    const steps = dist > maxStep ? Math.min(6, Math.ceil(dist / maxStep)) : 1;
    const stepDx = totalDx / steps;
    const stepDz = totalDz / steps;

    let px = x;
    let pz = z;
    const inv = this.invCellSize;
    const boundLimit = this.boundHalfSize > 2 ? this.boundHalfSize - 2.0 - radius : 0;

    for (let st = 0; st < steps; st++) {
      px += stepDx;
      pz += stepDz;

      // 3 relaxation passes resolve corners cleanly without oscillation
      for (let iter = 0; iter < 3; iter++) {
        let moved = false;
        let stamp = this._visitStamp + 1;
        if (stamp > 2000000000) stamp = 1;
        this._visitStamp = stamp;

        const minCx = Math.floor((px - radius) * inv);
        const maxCx = Math.floor((px + radius) * inv);
        const minCz = Math.floor((pz - radius) * inv);
        const maxCz = Math.floor((pz + radius) * inv);

        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const bucket = this.grid.get(cellKey(cx, cz));
            if (!bucket) continue;

            for (let i = 0; i < bucket.length; i++) {
              const s = bucket[i];
              if (s._stamp === stamp) continue;
              s._stamp = stamp;

              if (s.kind === 0) {
                // Circle vs Circle
                const dx = px - s.x;
                const dz = pz - s.z;
                const minDist = radius + s.radius;
                const distSq = dx * dx + dz * dz;
                if (distSq < minDist * minDist) {
                  if (distSq > 1e-10) {
                    const d = Math.sqrt(distSq);
                    const push = minDist - d;
                    px += (dx / d) * push;
                    pz += (dz / d) * push;
                  } else {
                    px += minDist;
                  }
                  moved = true;
                }
              } else {
                // Circle vs Oriented Bounding Box (OBB)
                const dx = px - s.x;
                const dz = pz - s.z;
                // World delta -> OBB local space (inverse Three.js Y-rotation)
                const lx = dx * s.cos - dz * s.sin;
                const lz = dx * s.sin + dz * s.cos;

                const clampedX = lx < -s.halfW ? -s.halfW : lx > s.halfW ? s.halfW : lx;
                const clampedZ = lz < -s.halfD ? -s.halfD : lz > s.halfD ? s.halfD : lz;
                const diffX = lx - clampedX;
                const diffZ = lz - clampedZ;
                const distSq = diffX * diffX + diffZ * diffZ;

                if (distSq < radius * radius) {
                  let pushLx = 0;
                  let pushLz = 0;
                  if (distSq > 1e-10) {
                    const d = Math.sqrt(distSq);
                    const push = radius - d;
                    pushLx = (diffX / d) * push;
                    pushLz = (diffZ / d) * push;
                  } else {
                    // Circle center is inside OBB: push out along shallowest axis
                    const penX = s.halfW - Math.abs(lx) + radius;
                    const penZ = s.halfD - Math.abs(lz) + radius;
                    if (penX < penZ) {
                      pushLx = lx >= 0 ? penX : -penX;
                    } else {
                      pushLz = lz >= 0 ? penZ : -penZ;
                    }
                  }
                  // OBB local push -> World space (Three.js Y-rotation)
                  px += pushLx * s.cos + pushLz * s.sin;
                  pz += -pushLx * s.sin + pushLz * s.cos;
                  moved = true;
                }
              }
            }
          }
        }

        if (boundLimit > 0) {
          if (px < -boundLimit) {
            px = -boundLimit;
            moved = true;
          } else if (px > boundLimit) {
            px = boundLimit;
            moved = true;
          }
          if (pz < -boundLimit) {
            pz = -boundLimit;
            moved = true;
          } else if (pz > boundLimit) {
            pz = boundLimit;
            moved = true;
          }
        }

        if (!moved) break;
      }
    }

    out.x = px;
    out.z = pz;
    return out;
  }
}
