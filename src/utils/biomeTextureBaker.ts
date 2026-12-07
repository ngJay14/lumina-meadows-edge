import * as THREE from 'three';
import {
  computeWorldBridges,
  distanceToRoadNetwork,
  getWorldRoadSegments,
  sampleBiomeAt,
  sampleRiverPolyline,
  WorldRegionsConfig,
} from '../../shared/worldRegions.mjs';
import { getLiveWorldRegions, getLiveWorldRegionsVersion } from '../data/worldRegionsStore';

export interface BakedWorldBiomeAssets {
  /** 512x512 RGBA DataTexture: R=regionA, G=regionB, B=blendWeight(0..255), A=road+accent */
  indexWeightTexture: THREE.DataTexture;
  /** 64x2 RGBA DataTexture: row 0 = groundColor, row 1 = groundAccentColor */
  paletteTexture: THREE.DataTexture;
  /** 512x512 painted top-down map canvas for HUD Minimap & World Map overlay */
  paintedMapCanvas: HTMLCanvasElement;
  /** World half-span covered by the textures ([-span, +span]) */
  worldSpanHalf: number;
  dispose: () => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [90, 140, 80];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpByte(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/**
 * Pre-bakes:
 * 1) Index + Weight lookup DataTexture (R=regionA, G=regionB, B=blend, A=road/accent)
 * 2) Palette DataTexture (64x2) for single-sample terrain fragment shader
 * 3) Painted parchment-style top-down World Map canvas (regions, rivers, lakes, trails, bridges)
 */
export function bakeWorldBiomeAssets(
  config: WorldRegionsConfig,
  halfSize: number,
  resolution = 384
): BakedWorldBiomeAssets {
  const spanHalf = Math.max(halfSize + 60, 160);
  const fullSpan = spanHalf * 2;
  const regions = config.regions;
  const roads = getWorldRoadSegments(config);
  const bridges = computeWorldBridges(config);

  // 1. Build 64x2 palette texture (row 0: groundColor, row 1: groundAccentColor)
  const PALETTE_W = 64;
  const paletteData = new Uint8Array(PALETTE_W * 2 * 4);
  const regionMapRgb: [number, number, number][] = [];
  const regionAccentRgb: [number, number, number][] = [];

  for (let i = 0; i < PALETTE_W; i++) {
    const r = regions[i] || regions[0];
    const [gr, gg, gb] = hexToRgb(r?.theme?.groundColor || '#4c7a44');
    const [ar, ag, ab] = hexToRgb(r?.theme?.groundAccentColor || '#3a6235');
    const [mr, mg, mb] = hexToRgb(r?.theme?.mapColor || r?.theme?.groundColor || '#4c7a44');

    regionMapRgb.push([mr, mg, mb]);
    regionAccentRgb.push([ar, ag, ab]);

    const idx0 = i * 4;
    paletteData[idx0] = gr;
    paletteData[idx0 + 1] = gg;
    paletteData[idx0 + 2] = gb;
    paletteData[idx0 + 3] = 255;

    const idx1 = (PALETTE_W + i) * 4;
    paletteData[idx1] = ar;
    paletteData[idx1 + 1] = ag;
    paletteData[idx1 + 2] = ab;
    paletteData[idx1 + 3] = 255;
  }

  const paletteTexture = new THREE.DataTexture(paletteData, PALETTE_W, 2, THREE.RGBAFormat);
  paletteTexture.minFilter = THREE.NearestFilter;
  paletteTexture.magFilter = THREE.NearestFilter;
  paletteTexture.wrapS = THREE.ClampToEdgeWrapping;
  paletteTexture.wrapT = THREE.ClampToEdgeWrapping;
  paletteTexture.needsUpdate = true;

  // 2. Build Index+Weight DataTexture AND base painted map ImageData in one pass
  const indexData = new Uint8Array(resolution * resolution * 4);
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = resolution;
  mapCanvas.height = resolution;
  const ctx = mapCanvas.getContext('2d');
  const mapImg = ctx ? ctx.createImageData(resolution, resolution) : null;
  const mapPixels = mapImg ? mapImg.data : null;

  const roadHalfWidth = 3.6;

  for (let py = 0; py < resolution; py++) {
    const v = py / (resolution - 1);
    const wz = -spanHalf + v * fullSpan;

    for (let px = 0; px < resolution; px++) {
      const u = px / (resolution - 1);
      const wx = -spanHalf + u * fullSpan;

      const sample = sampleBiomeAt(wx, wz, config);
      const pIdx = Math.min(PALETTE_W - 1, sample.primaryIndex);
      const sIdx = Math.min(PALETTE_W - 1, sample.secondaryIndex);
      const blendByte = Math.round(Math.max(0, Math.min(1, sample.blendWeight)) * 255);

      const dRoad = distanceToRoadNetwork(wx, wz, roads);
      const roadFactor =
        dRoad < roadHalfWidth
          ? 1.0 - Math.max(0, (dRoad - roadHalfWidth * 0.45) / (roadHalfWidth * 0.55))
          : 0;
      // Pack accent (low 4 bits) and road mask (high 4 bits) or simple road/accent byte:
      // 0..199 = accent noise, 200..255 = road factor
      const alphaByte =
        roadFactor > 0.02
          ? Math.min(255, 200 + Math.round(roadFactor * 55))
          : Math.round(sample.accentNoise * 199);

      // DataTexture flipY=false -> row 0 is -Z (top), matching our UV mapping
      const texIdx = (py * resolution + px) * 4;
      indexData[texIdx] = pIdx;
      indexData[texIdx + 1] = sIdx;
      indexData[texIdx + 2] = blendByte;
      indexData[texIdx + 3] = alphaByte;

      if (mapPixels) {
        const cA = regionMapRgb[pIdx];
        const cB = regionMapRgb[sIdx];
        const aA = regionAccentRgb[pIdx];
        const bw = sample.blendWeight;
        const acc = (sample.accentNoise - 0.5) * 0.28;

        let rr = lerpByte(cA[0], cB[0], bw);
        let gg = lerpByte(cA[1], cB[1], bw);
        let bb = lerpByte(cA[2], cB[2], bw);

        if (acc > 0) {
          rr = lerpByte(rr, aA[0], acc);
          gg = lerpByte(gg, aA[1], acc);
          bb = lerpByte(bb, aA[2], acc);
        }

        // Subtle stipple/foliage dots for hand-painted map feel
        const stipple = Math.sin(wx * 0.65) * Math.cos(wz * 0.65);
        if (stipple > 0.78) {
          rr = Math.max(0, rr - 14);
          gg = Math.max(0, gg - 12);
          bb = Math.max(0, bb - 10);
        }

        mapPixels[texIdx] = rr;
        mapPixels[texIdx + 1] = gg;
        mapPixels[texIdx + 2] = bb;
        mapPixels[texIdx + 3] = 255;
      }
    }
  }

  // 3. Draw waterways, trails & bridges onto paintedMapCanvas
  if (ctx && mapImg) {
    ctx.putImageData(mapImg, 0, 0);

    const toPx = (wx: number, wz: number): [number, number] => [
      ((wx + spanHalf) / fullSpan) * resolution,
      ((wz + spanHalf) / fullSpan) * resolution,
    ];
    const mToPx = resolution / fullSpan;

    // Lakes & Sea Bay
    for (const lk of config.waterways.lakes) {
      const [lx, lz] = toPx(lk.x, lk.z);
      ctx.save();
      ctx.translate(lx, lz);
      ctx.rotate(((lk.rotationDeg || 0) * Math.PI) / 180);
      ctx.beginPath();
      ctx.ellipse(0, 0, lk.radiusX * mToPx, lk.radiusZ * mToPx, 0, 0, Math.PI * 2);
      ctx.fillStyle = lk.color || '#2563eb';
      ctx.fill();
      ctx.strokeStyle = 'rgba(219, 234, 254, 0.35)';
      ctx.lineWidth = Math.max(1, 1.5 * mToPx);
      ctx.stroke();
      ctx.restore();
    }

    // Rivers
    for (const rv of config.waterways.rivers) {
      const poly = sampleRiverPolyline(rv.points, 10);
      if (poly.length < 2) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Soft shoreline halo
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.32)';
      ctx.lineWidth = Math.max(2.5, (rv.width + 3.5) * mToPx);
      ctx.beginPath();
      poly.forEach(([px, pz], idx) => {
        const [sx, sz] = toPx(px, pz);
        if (idx === 0) ctx.moveTo(sx, sz);
        else ctx.lineTo(sx, sz);
      });
      ctx.stroke();

      // River core
      ctx.strokeStyle = rv.color || '#2b6cb0';
      ctx.lineWidth = Math.max(1.8, rv.width * mToPx);
      ctx.stroke();
      ctx.restore();
    }

    // Dirt trails connecting waypoints
    ctx.save();
    ctx.strokeStyle = 'rgba(230, 207, 165, 0.68)';
    ctx.lineWidth = Math.max(1.3, 3.2 * mToPx);
    ctx.lineCap = 'round';
    ctx.setLineDash([4, 3]);
    for (const seg of roads) {
      const [ax, az] = toPx(seg.ax, seg.az);
      const [bx, bz] = toPx(seg.bx, seg.bz);
      ctx.beginPath();
      ctx.moveTo(ax, az);
      ctx.lineTo(bx, bz);
      ctx.stroke();
    }
    ctx.restore();

    // Bridges on deep rivers
    for (const br of bridges) {
      const [bx, bz] = toPx(br.x, br.z);
      ctx.save();
      ctx.translate(bx, bz);
      ctx.rotate(br.angle);
      ctx.fillStyle = '#a16207';
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 0.8;
      const bw = Math.max(5, br.length * mToPx);
      const bh = Math.max(3, br.width * mToPx);
      ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
      ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
      ctx.restore();
    }
  }

  const indexWeightTexture = new THREE.DataTexture(
    indexData,
    resolution,
    resolution,
    THREE.RGBAFormat
  );
  indexWeightTexture.minFilter = THREE.NearestFilter;
  indexWeightTexture.magFilter = THREE.NearestFilter;
  indexWeightTexture.wrapS = THREE.ClampToEdgeWrapping;
  indexWeightTexture.wrapT = THREE.ClampToEdgeWrapping;
  indexWeightTexture.flipY = false;
  indexWeightTexture.needsUpdate = true;

  return {
    indexWeightTexture,
    paletteTexture,
    paintedMapCanvas: mapCanvas,
    worldSpanHalf: spanHalf,
    dispose: () => {
      indexWeightTexture.dispose();
      paletteTexture.dispose();
    },
  };
}

let cachedBakedAssets: BakedWorldBiomeAssets | null = null;
let cachedBakedVersion = -1;
let cachedBakedHalfSize = -1;

export function getOrBakeWorldBiomeAssets(halfSize: number): BakedWorldBiomeAssets {
  const ver = getLiveWorldRegionsVersion();
  const roundedHalf = Math.round(halfSize);
  if (
    cachedBakedAssets &&
    cachedBakedVersion === ver &&
    Math.abs(cachedBakedHalfSize - roundedHalf) < 4
  ) {
    return cachedBakedAssets;
  }
  if (cachedBakedAssets) {
    cachedBakedAssets.dispose();
  }
  cachedBakedAssets = bakeWorldBiomeAssets(getLiveWorldRegions(), roundedHalf, 384);
  cachedBakedVersion = ver;
  cachedBakedHalfSize = roundedHalf;
  return cachedBakedAssets;
}
