import { SpatialCollisionWorld2D } from '../../shared/collision2d.mjs';

/**
 * Global pure-JS 2D XZ collision world shared by Player movement and static scene layers
 * (WorldEnvironment, WorldBiomeTerrainAndWater, DynamicMapAssetsRenderer).
 * Zero React overhead, zero WASM memory.
 */
export const clientCollisionWorld = new SpatialCollisionWorld2D(8);
