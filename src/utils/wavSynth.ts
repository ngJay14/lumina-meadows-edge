import { BUILTIN_BGM_PRESET_MAP, type BgmSynthRecipe } from '../../shared/bgmCatalog.mjs';

// Pure in-memory 16-bit PCM WAV synthesizer -> HTML5 <audio> Blob URLs.
// Works reliably across Safari, Chrome, Brave, Arc, and macOS Bluetooth/virtual audio
// even when Web Audio API AudioContext is suspended or blocked by privacy extensions.

const SAMPLE_RATE = 22050;

function encodeWavBlobUrl(samples: Float32Array): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function makeSamples(durationSec: number): Float32Array {
  return new Float32Array(Math.floor(SAMPLE_RATE * durationSec));
}

function addWarmTone(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  freqStart: number,
  freqEnd: number,
  amp: number,
  wave: 'sine' | 'triangle' | 'saw' = 'sine'
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const count = Math.floor(durSec * SAMPLE_RATE);
  let phase = 0;
  const attackSamples = Math.max(1, Math.floor(SAMPLE_RATE * 0.028));

  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / count;
    const freq = freqStart * Math.pow(freqEnd / freqStart, t);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;

    let sample = 0;
    if (wave === 'sine') {
      sample = Math.sin(phase);
    } else if (wave === 'triangle') {
      // Softened mellow triangle (fundamental + gentle 3rd harmonic)
      sample = Math.sin(phase) * 0.86 - Math.sin(phase * 3) * 0.11;
    } else {
      // Warm band-limited saw (avoids harsh high-frequency aliasing & ear fatigue)
      sample =
        Math.sin(phase) * 0.62 +
        Math.sin(phase * 2) * 0.24 +
        Math.sin(phase * 3) * 0.10 +
        Math.sin(phase * 4) * 0.04;
    }

    const attack = Math.min(1, i / attackSamples);
    const smoothAttack = attack * attack * (3 - 2 * attack);
    const decay = Math.pow(1 - t, 1.65);
    buf[idx] += sample * amp * smoothAttack * decay;
  }
}

/**
 * 2-pole warm low-pass filter + gentle soft-clipping limiter so looping BGM
 * sounds mellow, cozy, and never pierces the ears on headphones or speakers.
 */
function applyWarmLowpassAndLimiter(buf: Float32Array, cutoffHz = 2200, targetPeak = 0.56): void {
  const rc = 1 / (2 * Math.PI * Math.max(400, Math.min(6000, cutoffHz)));
  const dt = 1 / SAMPLE_RATE;
  const alpha = dt / (rc + dt);

  let lp1 = 0;
  let lp2 = 0;
  let maxAbs = 0.001;
  for (let i = 0; i < buf.length; i++) {
    lp1 += alpha * (buf[i] - lp1);
    lp2 += alpha * (lp1 - lp2);
    // Gentle warm saturation
    const warm = Math.tanh(lp2 * 1.15) * 0.92;
    buf[i] = warm;
    const a = Math.abs(warm);
    if (a > maxAbs) maxAbs = a;
  }

  if (maxAbs > targetPeak) {
    const scale = targetPeak / maxAbs;
    for (let i = 0; i < buf.length; i++) {
      buf[i] *= scale;
    }
  }
}

function addTone(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  freqStart: number,
  freqEnd: number,
  amp: number,
  wave: 'sine' | 'triangle' | 'saw' = 'sine'
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const count = Math.floor(durSec * SAMPLE_RATE);
  let phase = 0;

  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / count;
    const freq = freqStart * Math.pow(freqEnd / freqStart, t);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;

    let sample = 0;
    if (wave === 'sine') {
      sample = Math.sin(phase);
    } else if (wave === 'triangle') {
      sample = (2 / Math.PI) * Math.asin(Math.sin(phase));
    } else {
      sample = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
    }

    const attack = Math.min(1, i / (SAMPLE_RATE * 0.012));
    const decay = Math.pow(1 - t, 1.8);
    buf[idx] += sample * amp * attack * decay;
  }
}

function addNoiseWhoosh(buf: Float32Array, durSec: number, amp: number): void {
  const count = Math.min(buf.length, Math.floor(durSec * SAMPLE_RATE));
  let prev = 0;
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const env = Math.sin(t * Math.PI) * (1 - t * 0.4);
    const white = Math.random() * 2 - 1;
    // Simple 1-pole low-pass sweep
    const alpha = 0.35 - t * 0.25;
    prev = prev + alpha * (white - prev);
    buf[i] += prev * amp * env;
  }
}

function synthMeadowBgm(): string {
  // 7.68s seamless warm D-major pentatonic harp + soft pad + meadow breeze
  const stepDur = 0.48;
  const melody = [
    293.66, 369.99, 440.0, 587.33, 493.88, 440.0, 369.99, 0,
    329.63, 440.0, 493.88, 659.25, 587.33, 493.88, 440.0, 0,
  ];
  const bass = [146.83, 110.0, 123.47, 98.0];
  const totalDur = melody.length * stepDur;
  const buf = makeSamples(totalDur);

  // Soft breeze texture
  let b0 = 0;
  let b1 = 0;
  for (let i = 0; i < buf.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.992 * b0 + w * 0.025;
    b1 = 0.97 * b1 + w * 0.02;
    const swell = 0.65 + 0.35 * Math.sin((i / buf.length) * Math.PI * 2);
    buf[i] += (b0 + b1) * 0.14 * swell;
  }

  // Warm bass pads
  bass.forEach((root, idx) => {
    const start = idx * 4 * stepDur;
    addTone(buf, start, stepDur * 3.9, root, root, 0.11, 'sine');
    addTone(buf, start, stepDur * 3.9, root * 1.5, root * 1.5, 0.055, 'sine');
  });

  // Harp/marimba melody
  melody.forEach((note, idx) => {
    if (note > 0) {
      addWarmTone(buf, idx * stepDur, 0.95, note, note, 0.14, 'triangle');
      addWarmTone(buf, idx * stepDur, 0.48, note * 2, note * 2, 0.025, 'sine');
    }
  });

  applyWarmLowpassAndLimiter(buf, 2200, 0.54);
  return encodeWavBlobUrl(buf);
}

function synthBossBgm(): string {
  // 3.68s driving D-minor boss battle loop
  const stepDur = 0.23;
  const ostinato = [
    146.83, 146.83, 174.61, 146.83, 220.0, 196.0, 174.61, 164.81,
    146.83, 146.83, 220.0, 174.61, 233.08, 220.0, 196.0, 174.61,
  ];
  const lead = [0, 0, 587.33, 0, 659.25, 0, 698.46, 587.33];
  const buf = makeSamples(ostinato.length * stepDur);

  ostinato.forEach((note, i) => {
    const start = i * stepDur;
    addWarmTone(buf, start, 0.22, note, note * 0.99, 0.13, 'saw');
    if (i % 4 === 0 || i % 8 === 6) {
      addWarmTone(buf, start, 0.19, i % 4 === 0 ? 120 : 92, 36, 0.28, 'sine');
    }
    if (i % 2 === 0) {
      const ln = lead[(i / 2) % lead.length];
      if (ln > 0) addWarmTone(buf, start, 0.38, ln, ln, 0.08, 'triangle');
    }
  });

  applyWarmLowpassAndLimiter(buf, 2000, 0.55);
  return encodeWavBlobUrl(buf);
}

function synthVictoryBgm(): string {
  const stepDur = 0.45;
  const chimes = [587.33, 739.99, 880.0, 1174.66, 880.0, 739.99, 659.25, 0];
  const buf = makeSamples(chimes.length * stepDur);
  addWarmTone(buf, 0, chimes.length * stepDur, 146.83, 146.83, 0.11, 'sine');
  addWarmTone(buf, 0, chimes.length * stepDur, 220.0, 220.0, 0.07, 'sine');
  chimes.forEach((n, i) => {
    if (n > 0) addWarmTone(buf, i * stepDur, 1.1, n, n, 0.11, 'sine');
  });
  applyWarmLowpassAndLimiter(buf, 2300, 0.54);
  return encodeWavBlobUrl(buf);
}

/**
 * Eerie nocturnal horror-ambient BGM for Nighttime:
 * - Ominous sub-bass dissonant drone (C2 + slight detuned tritone F#2)
 * - Hollow distant wind gusts sweeping through dark forest
 * - Haunting sparse music-box / ghostly tritone bell notes with eerie downward drift
 * - Soft slow hollow heartbeat pulse (lub-dub)
 */
function synthNightBgm(): string {
  const totalSec = 9.6;
  const buf = makeSamples(totalSec);

  // 1. Deep eerie brooding drone with slow eerie volume swell across loop
  const n = buf.length;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const loopEnv = Math.sin((t / totalSec) * Math.PI);
    const swell = 0.55 + 0.45 * Math.sin(t * 0.65);
    const d1 = Math.sin(2 * Math.PI * 65.41 * t) * 0.13; // C2
    const d2 = Math.sin(2 * Math.PI * 66.15 * t) * 0.07; // Subtle creepy beating
    const d3 = Math.sin(2 * Math.PI * 92.5 * t) * 0.055 * swell; // F#2 tritone tension
    const d4 = Math.sin(2 * Math.PI * 155.56 * t + Math.sin(t * 1.4) * 0.4) * 0.032; // Eb3 eerie shimmer
    buf[i] += (d1 + d2 + d3 + d4) * (0.4 + 0.6 * loopEnv);
  }

  // 2. Ghostly howling wind sweeps
  addFilteredNoise(buf, 0.2, 4.0, 0.12, 0.03, 0.09, false);
  addFilteredNoise(buf, 4.6, 4.5, 0.14, 0.08, 0.025, false);

  // 3. Slow distant ominous heartbeat ("lub-dub") every 2.4s
  for (let b = 0; b < 4; b++) {
    const t0 = b * 2.4 + 0.35;
    addTone(buf, t0, 0.24, 58, 28, 0.24, 'sine');
    addTone(buf, t0 + 0.28, 0.20, 50, 26, 0.17, 'sine');
  }

  // 4. Haunting detuned music-box / ghostly chime notes (C minor + tritone F#)
  const spookyNotes: Array<[number, number, number]> = [
    [0.6, 523.25, 1.45], // C5
    [1.8, 622.25, 1.35], // Eb5
    [3.0, 739.99, 1.65], // F#5 (eerie tritone!)
    [4.4, 493.88, 1.50], // B4
    [5.8, 523.25, 1.30], // C5
    [6.7, 554.37, 1.45], // C#5 (dissonant semitone chill)
    [8.0, 392.0, 1.45],  // G4
  ];
  for (const [start, freq, dur] of spookyNotes) {
    // Slight downward pitch drift gives an authentic haunted-music-box feel
    addWarmTone(buf, start, dur, freq, freq * 0.988, 0.08, 'sine');
    addWarmTone(buf, start + 0.02, dur * 0.72, freq * 2.005, freq * 1.985, 0.018, 'triangle');
  }

  applyWarmLowpassAndLimiter(buf, 1900, 0.52);
  return encodeWavBlobUrl(buf);
}

function addFilteredNoise(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  amp: number,
  alphaStart: number,
  alphaEnd: number,
  highPass = false
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const count = Math.floor(durSec * SAMPLE_RATE);
  let prev = 0;
  let hpPrevIn = 0;
  let hpPrevOut = 0;
  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / Math.max(1, count);
    const attack = Math.min(1, i / (SAMPLE_RATE * 0.015));
    const decay = Math.pow(1 - t, 1.55);
    const white = Math.random() * 2 - 1;
    if (highPass) {
      // Crisp 1-pole high-pass + gentle top-end taming for pressurized smoke hiss / metallic snap
      const hp = 0.82 * (hpPrevOut + white - hpPrevIn);
      hpPrevIn = white;
      hpPrevOut = hp;
      const alpha = alphaStart + (alphaEnd - alphaStart) * t;
      prev = prev + alpha * (hp - prev);
      buf[idx] += prev * amp * attack * decay;
    } else {
      const alpha = alphaStart + (alphaEnd - alphaStart) * t;
      prev = prev + alpha * (white - prev);
      buf[idx] += prev * amp * attack * decay;
    }
  }
}

export interface SynthBank {
  bgmMeadow: string;
  bgmNight: string;
  bgmBoss: string;
  bgmVictory: string;
  testChime: string;
  sword1: string;
  sword3: string;
  bow: string;
  hit: string;
  crit: string;
  dodge: string;
  hurt: string;
  potion: string;
  pickup: string;
  pickupWeapon: string;
  levelUp: string;
  bossSlam: string;
  victory: string;
  obstacle: string;
  bombExplode: string;
  smokeBomb: string;
  bearTrapSnap: string;
}

export function createSynthBank(): SynthBank {
  const sword1 = makeSamples(0.16);
  addNoiseWhoosh(sword1, 0.15, 0.72);
  addTone(sword1, 0, 0.12, 340, 150, 0.18, 'triangle');

  const sword3 = makeSamples(0.24);
  addNoiseWhoosh(sword3, 0.23, 0.85);
  addTone(sword3, 0, 0.2, 260, 95, 0.28, 'triangle');

  const bow = makeSamples(0.16);
  addTone(bow, 0, 0.14, 540, 175, 0.42, 'triangle');

  const hit = makeSamples(0.14);
  addTone(hit, 0, 0.12, 170, 42, 0.55, 'sine');
  addNoiseWhoosh(hit, 0.06, 0.35);

  const crit = makeSamples(0.22);
  addTone(crit, 0, 0.13, 230, 46, 0.65, 'sine');
  addTone(crit, 0.01, 0.18, 880, 1320, 0.32, 'triangle');

  const dodge = makeSamples(0.15);
  addTone(dodge, 0, 0.13, 270, 520, 0.26, 'sine');
  addNoiseWhoosh(dodge, 0.12, 0.25);

  const hurt = makeSamples(0.22);
  addTone(hurt, 0, 0.2, 165, 62, 0.4, 'saw');

  const potion = makeSamples(0.38);
  [440, 554.37, 659.25].forEach((f, idx) => addTone(potion, idx * 0.06, 0.2, f, f * 1.03, 0.32, 'sine'));

  const pickup = makeSamples(0.28);
  [698.46, 987.77].forEach((f, idx) => addTone(pickup, idx * 0.055, 0.18, f, f, 0.3, 'sine'));

  const pickupWeapon = makeSamples(0.45);
  [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
    addTone(pickupWeapon, idx * 0.055, 0.22, f, f, 0.3, 'triangle')
  );

  const levelUp = makeSamples(0.95);
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) =>
    addTone(levelUp, idx * 0.085, 0.45, f, f, 0.34, 'triangle')
  );

  const bossSlam = makeSamples(0.52);
  addTone(bossSlam, 0, 0.48, 118, 28, 0.78, 'sine');
  addNoiseWhoosh(bossSlam, 0.35, 0.5);

  const victory = makeSamples(1.4);
  [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, idx) =>
    addTone(victory, idx * 0.1, 0.75, f, f, 0.28, 'triangle')
  );

  const obstacle = makeSamples(0.11);
  addTone(obstacle, 0, 0.09, 250, 78, 0.38, 'triangle');

  const testChime = makeSamples(0.65);
  [523.25, 659.25, 783.99].forEach((f, idx) =>
    addTone(testChime, idx * 0.08, 0.42, f, f, 0.42, 'triangle')
  );

  // Bomb Explosion: sharp detonation crack + deep sub-bass boom + rumbling shockwave debris
  const bombExplode = makeSamples(0.82);
  addTone(bombExplode, 0, 0.065, 560, 72, 0.48, 'saw');
  addTone(bombExplode, 0.008, 0.68, 145, 22, 0.88, 'sine');
  addTone(bombExplode, 0.015, 0.48, 96, 30, 0.32, 'saw');
  addFilteredNoise(bombExplode, 0, 0.14, 0.92, 0.72, 0.25, false);
  addFilteredNoise(bombExplode, 0.03, 0.76, 0.78, 0.24, 0.04, false);

  // Smoke Bomb: hollow canister pop + pressurized billowing gas hiss ("POP-PSSSSSHHH!")
  const smokeBomb = makeSamples(0.68);
  addTone(smokeBomb, 0, 0.085, 520, 145, 0.48, 'triangle');
  addTone(smokeBomb, 0.01, 0.11, 210, 78, 0.34, 'sine');
  addFilteredNoise(smokeBomb, 0.025, 0.62, 0.82, 0.75, 0.22, true);
  addFilteredNoise(smokeBomb, 0.04, 0.48, 0.32, 0.28, 0.09, false);

  // Bear Trap Snap: spring click + heavy iron jaws slamming shut + resonant metallic steel clang
  const bearTrapSnap = makeSamples(0.42);
  addTone(bearTrapSnap, 0, 0.024, 2900, 1150, 0.44, 'triangle');
  addTone(bearTrapSnap, 0.016, 0.11, 225, 48, 0.76, 'sine');
  addTone(bearTrapSnap, 0.016, 0.09, 340, 88, 0.42, 'saw');
  addFilteredNoise(bearTrapSnap, 0.014, 0.075, 0.86, 0.88, 0.35, true);
  // Inharmonic metallic jaw ring partials
  [1185, 1790, 2490, 3260].forEach((freq, idx) => {
    addTone(
      bearTrapSnap,
      0.018,
      0.34 - idx * 0.045,
      freq,
      freq * 0.96,
      0.24 - idx * 0.038,
      idx % 2 === 0 ? 'triangle' : 'sine'
    );
  });

  return {
    bgmMeadow: synthMeadowBgm(),
    bgmNight: synthNightBgm(),
    bgmBoss: synthBossBgm(),
    bgmVictory: synthVictoryBgm(),
    testChime: encodeWavBlobUrl(testChime),
    sword1: encodeWavBlobUrl(sword1),
    sword3: encodeWavBlobUrl(sword3),
    bow: encodeWavBlobUrl(bow),
    hit: encodeWavBlobUrl(hit),
    crit: encodeWavBlobUrl(crit),
    dodge: encodeWavBlobUrl(dodge),
    hurt: encodeWavBlobUrl(hurt),
    potion: encodeWavBlobUrl(potion),
    pickup: encodeWavBlobUrl(pickup),
    pickupWeapon: encodeWavBlobUrl(pickupWeapon),
    levelUp: encodeWavBlobUrl(levelUp),
    bossSlam: encodeWavBlobUrl(bossSlam),
    victory: encodeWavBlobUrl(victory),
    obstacle: encodeWavBlobUrl(obstacle),
    bombExplode: encodeWavBlobUrl(bombExplode),
    smokeBomb: encodeWavBlobUrl(smokeBomb),
    bearTrapSnap: encodeWavBlobUrl(bearTrapSnap),
  };
}

// Lazy on-demand cache for the 50 built-in BGM presets (0ms boot cost!)
const presetBgmBlobCache = new Map<string, string>();

function seededRand(seed: number): () => number {
  let s = (seed | 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function synthParameterizedBgm(recipe: BgmSynthRecipe): string {
  const stepSec = 60 / Math.max(60, Math.min(180, recipe.bpm)) / 2;
  const steps = Math.max(16, Math.min(48, (recipe.bars || 4) * 8));
  const totalSec = steps * stepSec;
  const buf = makeSamples(totalSec);
  const rand = seededRand(recipe.seed * 7919 + 17);
  const scale = recipe.scale.length > 0 ? recipe.scale : [0, 2, 4, 7, 9, 12];
  const noteHz = (degreeIdx: number, octShift = 0) => {
    const semi = scale[((degreeIdx % scale.length) + scale.length) % scale.length] + octShift * 12;
    return recipe.rootHz * Math.pow(2, semi / 12);
  };

  // 1. Atmospheric pad + root/fifth harmonic drone + optional wind
  const rootHalf = recipe.rootHz * 0.5;
  const fifthHalf = recipe.rootHz * 0.5 * Math.pow(2, 7 / 12);
  let windLP = 0;
  for (let i = 0; i < buf.length; i++) {
    const t = i / SAMPLE_RATE;
    const swell = 0.65 + 0.35 * Math.sin((t / totalSec) * Math.PI * 2);
    const pad =
      Math.sin(2 * Math.PI * rootHalf * t) * 0.065 +
      Math.sin(2 * Math.PI * fifthHalf * t) * 0.04;
    buf[i] += pad * swell;
    if (recipe.windAmt > 0.001) {
      const white = rand() * 2 - 1;
      windLP = windLP + 0.015 * (white - windLP);
      buf[i] += windLP * recipe.windAmt * (0.6 + 0.4 * Math.sin(t * 1.1));
    }
  }

  // 2. Melodic / Arpeggio layer tailored to arpStyle
  for (let s = 0; s < steps; s++) {
    const t0 = s * stepSec;
    const barIdx = Math.floor(s / 8);
    const beatInBar = s % 8;
    const chordRootDeg = barIdx === 0 ? 0 : barIdx === 1 ? 3 : barIdx === 2 ? 4 : 2;

    if (recipe.arpStyle === 'DRONE') {
      if (beatInBar === 0 || beatInBar === 5) {
        const deg = chordRootDeg + (beatInBar === 5 ? 2 : 0);
        addWarmTone(buf, t0, stepSec * 3.2, noteHz(deg, 0), noteHz(deg, 0) * 0.996, 0.11, recipe.leadWave);
      }
      if (beatInBar === 3 && rand() > 0.35) {
        const deg = Math.floor(rand() * scale.length);
        addWarmTone(buf, t0, stepSec * 1.8, noteHz(deg, 1), noteHz(deg, 1), 0.06, 'sine');
      }
    } else if (recipe.arpStyle === 'CHIMES') {
      if (beatInBar % 2 === 0 || rand() > 0.55) {
        const deg = (chordRootDeg + Math.floor(rand() * 5)) % scale.length;
        addWarmTone(buf, t0, stepSec * 2.4, noteHz(deg, 1), noteHz(deg, 1), 0.09, 'sine');
        addWarmTone(buf, t0, stepSec * 1.1, noteHz(deg, 1) * 1.5, noteHz(deg, 1) * 1.5, 0.028, 'sine');
      }
    } else if (recipe.arpStyle === 'OSTINATO') {
      const pat = [0, 0, 2, 0, 3, 2, 1, 0];
      const deg = chordRootDeg + pat[beatInBar];
      addWarmTone(buf, t0, stepSec * 0.85, noteHz(deg, 0), noteHz(deg, 0), 0.12, recipe.leadWave);
      if (beatInBar % 2 === 0) {
        addWarmTone(buf, t0, stepSec * 1.3, noteHz(chordRootDeg, -1), noteHz(chordRootDeg, -1), 0.14, recipe.bassWave);
      }
    } else if (recipe.arpStyle === 'STACCATO') {
      if (beatInBar !== 3) {
        const deg = chordRootDeg + ((s * 3 + Math.floor(rand() * 3)) % 5);
        addWarmTone(buf, t0, stepSec * 0.62, noteHz(deg, 0), noteHz(deg, 0), 0.12, recipe.leadWave);
      }
      if (beatInBar === 0 || beatInBar === 4) {
        addWarmTone(buf, t0, stepSec * 0.9, noteHz(chordRootDeg, -1), noteHz(chordRootDeg, -1), 0.13, recipe.bassWave);
      }
    } else if (recipe.arpStyle === 'FLOWING') {
      const deg = chordRootDeg + [0, 2, 4, 2, 3, 4, 2, 1][beatInBar];
      addWarmTone(buf, t0, stepSec * 1.35, noteHz(deg, 0), noteHz(deg, 0), 0.115, recipe.leadWave);
      if (beatInBar === 0) {
        addWarmTone(buf, t0, stepSec * 3.5, noteHz(chordRootDeg, -1), noteHz(chordRootDeg, -1), 0.13, recipe.bassWave);
      }
    } else {
      if (beatInBar !== 7) {
        const deg = chordRootDeg + [0, 2, 4, 5, 4, 2, 1, 0][beatInBar];
        addWarmTone(buf, t0, stepSec * 1.5, noteHz(deg, 0), noteHz(deg, 0), 0.11, recipe.leadWave);
      }
      if (beatInBar === 0 || beatInBar === 4) {
        addWarmTone(buf, t0, stepSec * 2.8, noteHz(chordRootDeg, -1), noteHz(chordRootDeg, -1), 0.11, recipe.bassWave);
      }
    }

    // 3. Percussion layer (softened low-mid punch, zero harsh saw clicks)
    if (recipe.percussion === 'LIGHT') {
      if (beatInBar === 0 || beatInBar === 4) {
        addWarmTone(buf, t0, 0.085, 115, 55, 0.10, 'sine');
      }
    } else if (recipe.percussion === 'DRUMS') {
      if (beatInBar === 0 || beatInBar === 3 || beatInBar === 4) {
        addWarmTone(buf, t0, 0.11, 122, 46, 0.19, 'sine');
      }
      if (beatInBar === 2 || beatInBar === 6) {
        addWarmTone(buf, t0, 0.065, 220, 108, 0.085, 'triangle');
      }
    } else if (recipe.percussion === 'WAR_DRUMS') {
      if (beatInBar % 2 === 0 || beatInBar === 7) {
        addWarmTone(buf, t0, 0.14, 108, 38, 0.24, 'sine');
      }
      if (beatInBar === 2 || beatInBar === 6) {
        addWarmTone(buf, t0, 0.09, 195, 80, 0.10, 'triangle');
      }
    } else if (recipe.percussion === 'HEARTBEAT') {
      if (beatInBar === 0) addWarmTone(buf, t0, 0.14, 68, 36, 0.20, 'sine');
      if (beatInBar === 1) addWarmTone(buf, t0 + stepSec * 0.15, 0.12, 62, 34, 0.14, 'sine');
    } else if (recipe.percussion === 'PULSE') {
      if (beatInBar % 2 === 0) {
        addWarmTone(buf, t0, 0.085, 92, 42, 0.17, 'sine');
      } else {
        addWarmTone(buf, t0, 0.05, 280, 150, 0.06, 'sine');
      }
    }
  }

  // Smooth warm low-pass mastering + gentle peak limiter to prevent ear fatigue
  const cutoffHz =
    recipe.arpStyle === 'DRONE'
      ? 1800
      : recipe.arpStyle === 'OSTINATO' || recipe.arpStyle === 'STACCATO'
        ? 2100
        : 2450;
  applyWarmLowpassAndLimiter(buf, cutoffHz, 0.54);

  // Smooth 18ms loop-seam micro-fade so looping is click-free
  const fadeSamples = Math.min(Math.floor(SAMPLE_RATE * 0.018), Math.floor(buf.length / 8));
  for (let i = 0; i < fadeSamples; i++) {
    const g = i / fadeSamples;
    buf[i] *= g;
    buf[buf.length - 1 - i] *= g;
  }

  return encodeWavBlobUrl(buf);
}

export function synthBgmPreset(presetId: string): string | null {
  const cached = presetBgmBlobCache.get(presetId);
  if (cached) return cached;
  const preset = BUILTIN_BGM_PRESET_MAP.get(presetId);
  if (!preset) return null;
  const url = synthParameterizedBgm(preset.synth);
  presetBgmBlobCache.set(presetId, url);
  return url;
}
