import * as THREE from 'three';

/**
 * Shared Startup-Baked Procedural VFX Texture Suite & NaN-Safe Stylized GLSL Shaders.
 * Baked once lazily on first VFX mount (zero external network fetches, zero per-frame allocations).
 */

export interface VfxTextureSuite {
  noise: THREE.DataTexture;
  flow: THREE.DataTexture;
  glint: THREE.DataTexture;
}

let cachedSuite: VfxTextureSuite | null = null;

function hash2(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function periodicNoise(x: number, y: number, px: number, py: number, seed: number): number {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const tx = x - fx;
  const ty = y - fy;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);
  const x0 = ((fx % px) + px) % px;
  const x1 = (x0 + 1) % px;
  const y0 = ((fy % py) + py) % py;
  const y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function periodicFbm(u: number, v: number, basePx: number, basePy: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePx;
  let py = basePy;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicNoise(u * px, v * py, px, py, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

function periodicVoronoiEdge(u: number, v: number, px: number, py: number, seed: number): number {
  const x = u * px;
  const y = v * py;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let d1 = 10;
  let d2 = 10;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = (((ix + ox) % px) + px) % px;
      const cy = (((iy + oy) % py) + py) % py;
      const rx = hash2(cx, cy, seed);
      const ry = hash2(cx, cy, seed + 17);
      const dx = ix + ox + rx - x;
      const dy = iy + oy + ry - y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return Math.max(0, Math.min(1, 1.0 - (d2 - d1) * 2.5));
}

function makeDataTex(data: Uint8Array<ArrayBuffer>, size: number, wrap: THREE.Wrapping): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Returns the shared singleton procedural VFX texture suite (256px desktop/mobile friendly).
 */
export function getSharedVfxTextures(): VfxTextureSuite {
  if (cachedSuite) return cachedSuite;
  const size = 256;

  // 1) 4-channel stylized noise atlas (R=FBM, G=4:1 brushstroke, B=8:1 slash calligraphy, A=Voronoi ridge)
  const noiseData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const wx = periodicFbm(u, v, 4, 4, 3, 11) - 0.5;
      const wy = periodicFbm(u, v, 4, 4, 3, 29) - 0.5;
      const rVal = periodicFbm(u + wx * 0.25, v + wy * 0.25, 5, 5, 3, 47);
      const gWarp = (periodicFbm(u, v, 3, 8, 2, 71) - 0.5) * 0.14;
      const gVal = periodicFbm(u + gWarp, v, 3, 12, 3, 89);
      const bVal = periodicFbm(u, v, 2, 16, 3, 131);
      const aVal = periodicVoronoiEdge(u, v, 6, 6, 173);
      const idx = (y * size + x) * 4;
      noiseData[idx] = Math.round(Math.max(0, Math.min(1, rVal)) * 255);
      noiseData[idx + 1] = Math.round(Math.max(0, Math.min(1, gVal)) * 255);
      noiseData[idx + 2] = Math.round(Math.max(0, Math.min(1, bVal)) * 255);
      noiseData[idx + 3] = Math.round(Math.max(0, Math.min(1, aVal)) * 255);
    }
  }

  // 2) Seamless 2D Curl Flowmap
  const flowSize = 128;
  const flowData = new Uint8Array(flowSize * flowSize * 4);
  const eps = 1 / flowSize;
  for (let y = 0; y < flowSize; y++) {
    const v = y / flowSize;
    for (let x = 0; x < flowSize; x++) {
      const u = x / flowSize;
      const nX1 = periodicFbm(u + eps, v, 4, 4, 3, 211);
      const nX0 = periodicFbm(u - eps, v, 4, 4, 3, 211);
      const nY1 = periodicFbm(u, v + eps, 4, 4, 3, 211);
      const nY0 = periodicFbm(u, v - eps, 4, 4, 3, 211);
      const curlX = (nY1 - nY0) / (2 * eps);
      const curlY = -(nX1 - nX0) / (2 * eps);
      const mag = Math.sqrt(curlX * curlX + curlY * curlY) + 1e-5;
      const nx = (curlX / mag) * 0.5 + 0.5;
      const ny = (curlY / mag) * 0.5 + 0.5;
      const idx = (y * flowSize + x) * 4;
      flowData[idx] = Math.round(Math.max(0, Math.min(1, nx)) * 255);
      flowData[idx + 1] = Math.round(Math.max(0, Math.min(1, ny)) * 255);
      flowData[idx + 2] = 128;
      flowData[idx + 3] = 255;
    }
  }

  // 3) Crisp 4-point Star Glint Flare
  const glintSize = 128;
  const glintData = new Uint8Array(glintSize * glintSize * 4);
  for (let y = 0; y < glintSize; y++) {
    const py = (y / (glintSize - 1)) * 2 - 1;
    for (let x = 0; x < glintSize; x++) {
      const px = (x / (glintSize - 1)) * 2 - 1;
      const r = Math.sqrt(px * px + py * py);
      const core = Math.exp(-r * r * 14.0);
      const spikeX = Math.exp(-Math.abs(py) * 20.0) * Math.exp(-Math.abs(px) * 2.2);
      const spikeY = Math.exp(-Math.abs(px) * 20.0) * Math.exp(-Math.abs(py) * 2.2);
      const diag =
        Math.exp(-Math.abs(px + py) * 18.0) * Math.exp(-Math.abs(px - py) * 4.5) * 0.45 +
        Math.exp(-Math.abs(px - py) * 18.0) * Math.exp(-Math.abs(px + py) * 4.5) * 0.45;
      const val = Math.max(0, Math.min(1, core + (spikeX + spikeY) * 0.8 + diag));
      const c = Math.round(val * 255);
      const idx = (y * glintSize + x) * 4;
      glintData[idx] = c;
      glintData[idx + 1] = c;
      glintData[idx + 2] = c;
      glintData[idx + 3] = c;
    }
  }

  cachedSuite = {
    noise: makeDataTex(noiseData, size, THREE.RepeatWrapping),
    flow: makeDataTex(flowData, flowSize, THREE.RepeatWrapping),
    glint: makeDataTex(glintData, glintSize, THREE.ClampToEdgeWrapping),
  };
  return cachedSuite;
}

/**
 * Derives a 3-value palette (dark rim, vibrant mid body, bright hot core) from a single hex color.
 */
export function deriveVfxPalette(hex: string): { dark: THREE.Color; mid: THREE.Color; hot: THREE.Color } {
  const mid = new THREE.Color(hex || '#38bdf8');
  const dark = mid.clone().multiplyScalar(0.32);
  const hot = mid.clone().lerp(new THREE.Color('#ffffff'), 0.68);
  return { dark, mid, hot };
}

/**
 * Builds a tapered curved energy slash ribbon geometry (arc centered on XZ plane, UV.x = along arc, UV.y = width).
 */
export function createSlashRibbonGeometry(
  radius = 1.0,
  arcAngle = Math.PI * 0.82,
  ribbonWidth = 0.42,
  segments = 28
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const startA = -arcAngle * 0.5;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = startA + u * arcAngle;
    // Taper width sharply at leading and trailing tips for authentic anime/ARPG calligraphy curve
    const taper = Math.sin(u * Math.PI);
    const w = ribbonWidth * (0.14 + 0.86 * Math.pow(Math.max(0.0001, taper), 0.72));
    const rOut = radius + w * 0.42;
    const rIn = Math.max(0.08, radius - w * 0.58);
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    const lift = Math.sin(u * Math.PI) * 0.08;

    positions.push(sx * rIn, -lift, cz * rIn);
    positions.push(sx * rOut, lift, cz * rOut);
    uvs.push(u, 0);
    uvs.push(u, 1);

    if (i < segments) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2);
      indices.push(b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a flat polar disc/ring with UV.x = angle (0..1), UV.y = radial (0..1) for swirling ground vortexes.
 */
export function createPolarVortexDiscGeometry(innerR = 0.08, outerR = 1.0, segs = 40): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = u * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    positions.push(ca * innerR, 0, sa * innerR);
    positions.push(ca * outerR, 0, sa * outerR);
    uvs.push(u, 0);
    uvs.push(u, 1);
    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1);
      indices.push(b + 1, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * NaN-safe calligraphy slash ribbon shader with flowmap distortion + 3-value dark-to-hot ramp + erosion dissolve.
 */
export function createSlashRibbonMaterial(
  colorHex: string,
  opts?: { additive?: boolean; streakScale?: number }
): THREE.ShaderMaterial {
  const suite = getSharedVfxTextures();
  const pal = deriveVfxPalette(colorHex);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: opts?.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: {
      uNoise: { value: suite.noise },
      uFlow: { value: suite.flow },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uStreakScale: { value: opts?.streakScale ?? 2.4 },
      uDark: { value: pal.dark },
      uMid: { value: pal.mid },
      uHot: { value: pal.hot },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform sampler2D uFlow;
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uStreakScale;
      uniform vec3 uDark;
      uniform vec3 uMid;
      uniform vec3 uHot;
      varying vec2 vUv;

      void main() {
        vec2 flow = (texture2D(uFlow, vUv * vec2(1.5, 1.0) - vec2(uTime * 0.9, 0.0)).rg - 0.5) * 0.16;
        vec2 uvScroll = vec2(vUv.x * uStreakScale - uTime * 2.4, vUv.y * 1.2) + flow;
        vec4 n = texture2D(uNoise, uvScroll);

        // Sharp hot outer blade edge + softer feathered trailing edge
        float edgeMask = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float tipMask = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float coreBlade = pow(max(0.0001, smoothstep(0.45, 0.92, vUv.y)), 1.6);

        float body = mix(n.g, n.b, 0.55) * 0.75 + coreBlade * 0.65;
        float erode = smoothstep(uProgress * 0.82, uProgress * 0.82 + 0.28, body);
        float alpha = edgeMask * tipMask * erode * uOpacity;
        if (alpha < 0.01) discard;

        vec3 col = mix(uDark, uMid, smoothstep(0.15, 0.62, body));
        col = mix(col, uHot, smoothstep(0.62, 0.95, body + coreBlade * 0.35));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Swirling polar ground vortex / shockwave / field shader with curl flow advection and serrated outer rim.
 */
export function createVortexGroundMaterial(
  colorHex: string,
  opts?: { swirl?: number; spin?: number; additive?: boolean; ringMode?: boolean }
): THREE.ShaderMaterial {
  const suite = getSharedVfxTextures();
  const pal = deriveVfxPalette(colorHex);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: opts?.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: {
      uNoise: { value: suite.noise },
      uFlow: { value: suite.flow },
      uTime: { value: 0 },
      uOpacity: { value: 0.9 },
      uDissolve: { value: 0 },
      uSwirl: { value: opts?.swirl ?? 2.4 },
      uSpin: { value: opts?.spin ?? 1.4 },
      uRingMode: { value: opts?.ringMode ? 1.0 : 0.0 },
      uDark: { value: pal.dark },
      uMid: { value: pal.mid },
      uHot: { value: pal.hot },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform sampler2D uFlow;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uDissolve;
      uniform float uSwirl;
      uniform float uSpin;
      uniform float uRingMode;
      uniform vec3 uDark;
      uniform vec3 uMid;
      uniform vec3 uHot;
      varying vec2 vUv;

      void main() {
        float r = vUv.y;
        float ang = vUv.x + r * uSwirl * 0.25 - uTime * uSpin * 0.22;
        vec2 polarUv = vec2(ang * 3.0, r * 1.8 - uTime * 0.45);
        vec2 f = (texture2D(uFlow, polarUv * 0.7).rg - 0.5) * 0.14;
        vec4 n = texture2D(uNoise, polarUv + f);

        float outerSoft = 1.0 - smoothstep(0.76 - n.r * 0.14, 0.99, r);
        float innerSoft = uRingMode > 0.5 ? smoothstep(0.48, 0.74, r) : smoothstep(0.02, 0.22, r);
        float rimGlow = smoothstep(0.70, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));

        float energy = n.r * 0.55 + n.a * 0.35 + rimGlow * 0.85;
        float mask = smoothstep(uDissolve, uDissolve + 0.26, energy) * outerSoft * innerSoft;
        float alpha = clamp(mask * uOpacity, 0.0, 1.0);
        if (alpha < 0.01) discard;

        vec3 col = mix(uDark, uMid, smoothstep(0.18, 0.62, energy));
        col = mix(col, uHot, smoothstep(0.68, 0.98, energy + rimGlow * 0.5));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Refractive Fresnel energy dome / shell with scrolling Voronoi crystal-arcane lattice.
 */
export function createFresnelDomeMaterial(colorHex: string): THREE.ShaderMaterial {
  const suite = getSharedVfxTextures();
  const pal = deriveVfxPalette(colorHex);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uNoise: { value: suite.noise },
      uTime: { value: 0 },
      uOpacity: { value: 0.9 },
      uDark: { value: pal.dark },
      uMid: { value: pal.mid },
      uHot: { value: pal.hot },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal + vec3(1e-5));
        vViewDir = normalize(cameraPosition - wp.xyz + vec3(1e-5));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uDark;
      uniform vec3 uMid;
      uniform vec3 uHot;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      void main() {
        float ndv = abs(dot(normalize(vNormalW + vec3(1e-5)), normalize(vViewDir + vec3(1e-5))));
        float fresnel = pow(max(0.0001, 1.0 - ndv), 2.1);
        vec4 n = texture2D(uNoise, vUv * vec2(3.5, 2.5) + vec2(uTime * 0.35, -uTime * 0.55));
        float lattice = smoothstep(0.45, 0.88, n.a);
        float intensity = fresnel * 0.95 + lattice * 0.52;
        float alpha = clamp(intensity * uOpacity, 0.0, 1.0);
        if (alpha < 0.01) discard;

        vec3 col = mix(uDark, uMid, smoothstep(0.15, 0.65, intensity));
        col = mix(col, uHot, smoothstep(0.7, 1.15, intensity));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Crisp geometric SDF Arcane / Holy / Constellation Sigil shader (zero texture aliasing).
 */
export function createRuneSigilMaterial(colorHex: string, sides = 6): THREE.ShaderMaterial {
  const pal = deriveVfxPalette(colorHex);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.9 },
      uSides: { value: Math.max(3, Math.min(8, sides)) },
      uDark: { value: pal.dark },
      uMid: { value: pal.mid },
      uHot: { value: pal.hot },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uSides;
      uniform vec3 uDark;
      uniform vec3 uMid;
      uniform vec3 uHot;
      varying vec2 vUv;

      float sdPolygon(vec2 p, float r, float n) {
        float a = atan(p.x, p.y) + 3.14159265;
        float seg = 6.2831853 / n;
        float d = cos(floor(0.5 + a / seg) * seg - a) * length(p) - r;
        return d;
      }

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float c1 = cos(uTime * 0.8);
        float s1 = sin(uTime * 0.8);
        vec2 p1 = mat2(c1, -s1, s1, c1) * vUv;
        vec2 p2 = mat2(c1, s1, -s1, c1) * vUv;

        float outerRing = 1.0 - smoothstep(0.015, 0.055, abs(r - 0.90));
        float midRing = 1.0 - smoothstep(0.012, 0.045, abs(r - 0.62));
        float poly1 = 1.0 - smoothstep(0.012, 0.042, abs(sdPolygon(p1, 0.68, uSides)));
        float poly2 = 1.0 - smoothstep(0.012, 0.042, abs(sdPolygon(p2, 0.44, uSides)));
        float spokes = (1.0 - smoothstep(0.018, 0.05, abs(sin(atan(p1.y, p1.x) * uSides * 0.5)))) * step(0.62, r) * step(r, 0.90);

        float lines = max(max(outerRing, midRing * 0.8), max(max(poly1, poly2 * 0.85), spokes * 0.75));
        float coreFill = (1.0 - smoothstep(0.0, 0.92, r)) * 0.16;
        float val = lines + coreFill;
        float alpha = clamp(val * uOpacity, 0.0, 1.0);
        if (alpha < 0.01) discard;

        vec3 col = mix(uMid, uHot, smoothstep(0.45, 0.95, lines));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Vertical celestial/rift energy beam column with scrolling plasma streaks and soft vertical feathering.
 */
export function createEnergyBeamMaterial(colorHex: string): THREE.ShaderMaterial {
  const suite = getSharedVfxTextures();
  const pal = deriveVfxPalette(colorHex);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uNoise: { value: suite.noise },
      uTime: { value: 0 },
      uOpacity: { value: 0.9 },
      uDark: { value: pal.dark },
      uMid: { value: pal.mid },
      uHot: { value: pal.hot },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uDark;
      uniform vec3 uMid;
      uniform vec3 uHot;
      varying vec2 vUv;

      void main() {
        vec4 n = texture2D(uNoise, vec2(vUv.x * 3.0 + uTime * 0.3, vUv.y * 2.0 - uTime * 2.4));
        float vFade = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float streak = n.b * 0.75 + n.r * 0.35 + 0.25;
        float alpha = clamp(streak * vFade * uOpacity, 0.0, 1.0);
        if (alpha < 0.01) discard;

        vec3 col = mix(uMid, uHot, smoothstep(0.55, 1.05, streak));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
