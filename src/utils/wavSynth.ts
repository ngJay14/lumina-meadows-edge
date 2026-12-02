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
      addTone(buf, idx * stepDur, 0.9, note, note, 0.16, 'triangle');
      addTone(buf, idx * stepDur, 0.45, note * 2, note * 2, 0.04, 'sine');
    }
  });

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
    addTone(buf, start, 0.22, note, note * 0.99, 0.15, 'saw');
    if (i % 4 === 0 || i % 8 === 6) {
      addTone(buf, start, 0.19, i % 4 === 0 ? 120 : 92, 36, 0.34, 'sine');
    }
    if (i % 2 === 0) {
      const ln = lead[(i / 2) % lead.length];
      if (ln > 0) addTone(buf, start, 0.38, ln, ln, 0.1, 'triangle');
    }
  });

  return encodeWavBlobUrl(buf);
}

function synthVictoryBgm(): string {
  const stepDur = 0.45;
  const chimes = [587.33, 739.99, 880.0, 1174.66, 880.0, 739.99, 659.25, 0];
  const buf = makeSamples(chimes.length * stepDur);
  addTone(buf, 0, chimes.length * stepDur, 146.83, 146.83, 0.12, 'sine');
  addTone(buf, 0, chimes.length * stepDur, 220.0, 220.0, 0.08, 'sine');
  chimes.forEach((n, i) => {
    if (n > 0) addTone(buf, i * stepDur, 1.1, n, n, 0.14, 'sine');
  });
  return encodeWavBlobUrl(buf);
}

export interface SynthBank {
  bgmMeadow: string;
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

  return {
    bgmMeadow: synthMeadowBgm(),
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
  };
}
