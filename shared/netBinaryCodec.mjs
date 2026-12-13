/**
 * Ultra-Compact Binary WebSocket Codec for Lumina — Meadow's Edge (20Hz Hot Paths).
 *
 * Encodes/decodes high-frequency PLAYER_STATE and SIM_TICK frames into fixed/packed
 * ArrayBuffers using DataView, cutting 20Hz bandwidth by 75-95% and eliminating
 * per-tick JSON.stringify / JSON.parse GC churn on both Node.js (Render 512MB) and mobile browsers.
 *
 * Control/event messages (CHAT, LOOT, ROOM_STATE, GAME_EVENT, ADMIN) remain JSON for clarity.
 */

export const OP_PLAYER_STATE_C2S = 0x01;
export const OP_PLAYER_STATE_S2C = 0x02;
export const OP_SIM_TICK_S2C = 0x03;

export const PLAYER_STATES_BIN = [
  'IDLE',
  'MOVE',
  'ATTACK_MELEE',
  'ATTACK_BOW',
  'DODGE',
  'HURT',
  'DOWNED',
  'DEAD',
];

const PLAYER_STATE_TO_IDX = new Map(PLAYER_STATES_BIN.map((s, i) => [s, i]));

export const PLAYER_STATE_C2S_BYTES = 22;
export const PLAYER_STATE_S2C_BYTES = 24;

function clampI16(v) {
  const n = Math.round(v);
  return n < -32768 ? -32768 : n > 32767 ? 32767 : n;
}

function clampU16(v) {
  const n = Math.round(v);
  return n < 0 ? 0 : n > 65535 ? 65535 : n;
}

function clampU8(v) {
  const n = Math.round(v);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function packPlayerFlags(pkt) {
  let f = 0;
  if (pkt.isAttacking) f |= 1 << 0;
  if (pkt.usingBow) f |= 1 << 1;
  if (pkt.isDodging) f |= 1 << 2;
  if (pkt.hurtFlash) f |= 1 << 3;
  if (pkt.stealthBroken) f |= 1 << 4;
  if (pkt.inStealth) f |= 1 << 5;
  if (pkt.isSpawnProtected) f |= 1 << 6;
  if (pkt.isDowned) f |= 1 << 7;
  if (pkt.isRooted) f |= 1 << 8;
  if (pkt.hasWindBuff) f |= 1 << 9;
  if (pkt.torchActive) f |= 1 << 10;
  if (pkt.inForge) f |= 1 << 11;
  if (pkt.alive !== false) f |= 1 << 12;
  return f;
}

// XZ world coordinates use 1/50m (2cm) fixed-point so Int16 covers ±655.34m (full 600m halfSize Open World!)
const POS_XZ_SCALE = 50;

function writePlayerBody(dv, offset, pkt) {
  const pos = pkt.position || [0, 0, 0];
  const vel = pkt.velocity || [0, 0];
  dv.setInt16(offset + 0, clampI16((pos[0] || 0) * POS_XZ_SCALE), true);
  dv.setInt16(offset + 2, clampI16((pos[1] || 0) * 100), true);
  dv.setInt16(offset + 4, clampI16((pos[2] || 0) * POS_XZ_SCALE), true);
  dv.setInt16(offset + 6, clampI16((vel[0] || 0) * 100), true);
  dv.setInt16(offset + 8, clampI16((vel[1] || 0) * 100), true);
  dv.setInt16(offset + 10, clampI16((pkt.yaw || 0) * 1000), true);
  dv.setUint16(offset + 12, clampU16(pkt.hp ?? 100), true);
  dv.setUint16(offset + 14, clampU16(pkt.maxHp ?? 100), true);
  dv.setUint8(offset + 16, clampU8(pkt.level ?? 1));
  dv.setUint16(offset + 17, packPlayerFlags(pkt), true);
  const stIdx = PLAYER_STATE_TO_IDX.get(pkt.playerState) ?? 0;
  const combo = clampU8(pkt.comboStep ?? 1) & 0x0f;
  dv.setUint8(offset + 19, ((stIdx & 0x0f) << 4) | combo);
  dv.setUint8(offset + 20, clampU8((pkt.downedRemainingSec || 0) * 10));
}

function readPlayerBody(dv, offset, out) {
  const x = dv.getInt16(offset + 0, true) / POS_XZ_SCALE;
  const y = dv.getInt16(offset + 2, true) / 100;
  const z = dv.getInt16(offset + 4, true) / POS_XZ_SCALE;
  const vx = dv.getInt16(offset + 6, true) / 100;
  const vz = dv.getInt16(offset + 8, true) / 100;
  const yaw = dv.getInt16(offset + 10, true) / 1000;
  const hp = dv.getUint16(offset + 12, true);
  const maxHp = dv.getUint16(offset + 14, true);
  const level = dv.getUint8(offset + 16);
  const flags = dv.getUint16(offset + 17, true);
  const stCombo = dv.getUint8(offset + 19);
  const stIdx = (stCombo >> 4) & 0x0f;
  const comboStep = stCombo & 0x0f;
  const downedRemainingSec = dv.getUint8(offset + 20) / 10;

  if (!out.position) out.position = [x, y, z];
  else {
    out.position[0] = x;
    out.position[1] = y;
    out.position[2] = z;
  }
  if (!out.velocity) out.velocity = [vx, vz];
  else {
    out.velocity[0] = vx;
    out.velocity[1] = vz;
  }
  out.yaw = yaw;
  out.hp = hp;
  out.maxHp = maxHp;
  out.level = level;
  out.playerState = PLAYER_STATES_BIN[stIdx] || 'IDLE';
  out.comboStep = comboStep;
  out.downedRemainingSec = downedRemainingSec;
  out.isAttacking = (flags & (1 << 0)) !== 0;
  out.usingBow = (flags & (1 << 1)) !== 0;
  out.isDodging = (flags & (1 << 2)) !== 0;
  out.hurtFlash = (flags & (1 << 3)) !== 0;
  out.stealthBroken = (flags & (1 << 4)) !== 0;
  out.inStealth = (flags & (1 << 5)) !== 0;
  out.isSpawnProtected = (flags & (1 << 6)) !== 0;
  out.isDowned = (flags & (1 << 7)) !== 0;
  out.isRooted = (flags & (1 << 8)) !== 0;
  out.hasWindBuff = (flags & (1 << 9)) !== 0;
  out.torchActive = (flags & (1 << 10)) !== 0;
  out.inForge = (flags & (1 << 11)) !== 0;
  out.alive = (flags & (1 << 12)) !== 0;
  return out;
}

// Reusable client-side 22-byte send buffer (zero GC per 20Hz send!)
const _c2sBuf = new ArrayBuffer(PLAYER_STATE_C2S_BYTES);
const _c2sDv = new DataView(_c2sBuf);
const _c2sView = new Uint8Array(_c2sBuf);

/**
 * Encode Client -> Server PLAYER_STATE into a 22-byte Uint8Array.
 * Note: Returns a shared view; pass directly to ws.send() synchronously.
 */
export function encodePlayerStateC2S(pkt) {
  _c2sDv.setUint8(0, OP_PLAYER_STATE_C2S);
  writePlayerBody(_c2sDv, 1, pkt);
  return _c2sView;
}

/**
 * Decode Client -> Server 22-byte PLAYER_STATE into `out` object.
 */
export function decodePlayerStateC2S(buf, byteOffset = 0, byteLength = buf.byteLength, out = {}) {
  if (byteLength < PLAYER_STATE_C2S_BYTES) return null;
  const dv = new DataView(buf, byteOffset, byteLength);
  if (dv.getUint8(0) !== OP_PLAYER_STATE_C2S) return null;
  return readPlayerBody(dv, 1, out);
}

// Reusable server-side 24-byte broadcast buffer
const _s2cBuf = new ArrayBuffer(PLAYER_STATE_S2C_BYTES);
const _s2cDv = new DataView(_s2cBuf);
const _s2cView = new Uint8Array(_s2cBuf);

/**
 * Encode Server -> Client PLAYER_STATE into a 24-byte Uint8Array.
 */
export function encodePlayerStateS2C(shortId, pkt) {
  _s2cDv.setUint8(0, OP_PLAYER_STATE_S2C);
  _s2cDv.setUint16(1, clampU16(shortId), true);
  writePlayerBody(_s2cDv, 3, pkt);
  return _s2cView;
}

/**
 * Decode Server -> Client 24-byte PLAYER_STATE into `out` object (adds `shortId`).
 */
export function decodePlayerStateS2C(buf, byteOffset = 0, byteLength = buf.byteLength, out = {}) {
  if (byteLength < PLAYER_STATE_S2C_BYTES) return null;
  const dv = new DataView(buf, byteOffset, byteLength);
  if (dv.getUint8(0) !== OP_PLAYER_STATE_S2C) return null;
  out.shortId = dv.getUint16(1, true);
  return readPlayerBody(dv, 3, out);
}

// Pre-allocated server scratch buffer for SIM_TICK (32KB — fits >1500 entities without realloc)
let _simBuf = new ArrayBuffer(32 * 1024);
let _simDv = new DataView(_simBuf);
let _simU8 = new Uint8Array(_simBuf);

function ensureSimBuf(neededBytes) {
  if (neededBytes <= _simBuf.byteLength) return;
  let nextCap = _simBuf.byteLength;
  while (nextCap < neededBytes) nextCap *= 2;
  _simBuf = new ArrayBuffer(nextCap);
  _simDv = new DataView(_simBuf);
  _simU8 = new Uint8Array(_simBuf);
}

/**
 * Encode Server -> Client SIM_TICK into a compact Uint8Array slice.
 *
 * @param {object} params
 * @param {number} params.t Server timestamp (ms)
 * @param {boolean|number} params.kf Is keyframe
 * @param {Array<Array<any>>} params.e Enemy tuples: [shortIdx, x, z, vx, vz, yaw, stIdx, hp, maxHp, level, hurt]
 * @param {Array<Array<any>>} params.b Boss tuples: [bossIdx, x, z, vx, vz, yaw, hp, maxHp, act, def, phase, skillIdx, slamX, slamZ, rad, hurt, mireTargets]
 * @param {Array<number>|null} [params.dn] Optional dayNight tuple [isNight, nightFactor, remainingSec, isPermanentDay]
 * @param {Array<number>|null} [params.fog] Optional fog tuple [radius, nextRadius, phase, shrinking, phaseRemainingSec, elapsedSec]
 */
export function encodeSimTickS2C({ t, kf, e, b, dn, fog }) {
  const eLen = e ? e.length : 0;
  const bLen = b ? b.length : 0;
  let mireTotal = 0;
  for (let i = 0; i < bLen; i++) {
    const mt = b[i][16];
    if (Array.isArray(mt)) mireTotal += Math.min(32, mt.length);
  }
  const hasDn = Array.isArray(dn) && dn.length >= 4;
  const hasFog = Array.isArray(fog) && fog.length >= 6;
  const needed =
    10 +
    eLen * 18 +
    bLen * 24 +
    mireTotal * 4 +
    (hasDn ? 5 : 0) +
    (hasFog ? 9 : 0);

  ensureSimBuf(needed);
  const dv = _simDv;

  let hFlags = 0;
  if (kf) hFlags |= 1 << 0;
  if (hasDn) hFlags |= 1 << 1;
  if (hasFog) hFlags |= 1 << 2;

  dv.setUint8(0, OP_SIM_TICK_S2C);
  dv.setUint8(1, hFlags);
  dv.setUint32(2, t >>> 0, true);
  dv.setUint16(6, clampU16(eLen), true);
  dv.setUint8(8, clampU8(bLen));
  dv.setUint8(9, 0);

  let off = 10;
  for (let i = 0; i < eLen; i++) {
    const row = e[i];
    dv.setUint16(off + 0, clampU16(row[0]), true);
    dv.setInt16(off + 2, clampI16(row[1] * POS_XZ_SCALE), true);
    dv.setInt16(off + 4, clampI16(row[2] * POS_XZ_SCALE), true);
    dv.setInt16(off + 6, clampI16(row[3] * 100), true);
    dv.setInt16(off + 8, clampI16(row[4] * 100), true);
    dv.setInt16(off + 10, clampI16(row[5] * 1000), true);
    dv.setUint16(off + 12, clampU16(row[7]), true);
    dv.setUint16(off + 14, clampU16(row[8]), true);
    dv.setUint8(off + 16, clampU8(row[9]));
    dv.setUint8(off + 17, (clampU8(row[6]) & 0x0f) | (row[10] ? 0x10 : 0));
    off += 18;
  }

  for (let i = 0; i < bLen; i++) {
    const row = b[i];
    dv.setUint8(off + 0, clampU8(row[0]));
    dv.setInt16(off + 1, clampI16(row[1] * POS_XZ_SCALE), true);
    dv.setInt16(off + 3, clampI16(row[2] * POS_XZ_SCALE), true);
    dv.setInt16(off + 5, clampI16(row[3] * 100), true);
    dv.setInt16(off + 7, clampI16(row[4] * 100), true);
    dv.setInt16(off + 9, clampI16(row[5] * 1000), true);
    dv.setUint16(off + 11, clampU16(row[6]), true);
    dv.setUint16(off + 13, clampU16(row[7]), true);
    const bFlags =
      (row[8] ? 1 : 0) |
      (row[9] ? 2 : 0) |
      (row[15] ? 4 : 0) |
      ((clampU8(row[10]) & 0x0f) << 4);
    dv.setUint8(off + 15, bFlags);
    dv.setUint8(off + 16, clampU8(row[11]));
    dv.setInt16(off + 17, clampI16(row[12] * POS_XZ_SCALE), true);
    dv.setInt16(off + 19, clampI16(row[13] * POS_XZ_SCALE), true);
    dv.setUint16(off + 21, clampU16(row[14] * 100), true);
    const mt = Array.isArray(row[16]) ? row[16] : null;
    const mc = mt ? Math.min(32, mt.length) : 0;
    dv.setUint8(off + 23, mc);
    off += 24;
    for (let m = 0; m < mc; m++) {
      const pt = mt[m];
      const mz = pt.length >= 3 ? pt[2] : pt[1];
      dv.setInt16(off + 0, clampI16((pt[0] || 0) * POS_XZ_SCALE), true);
      dv.setInt16(off + 2, clampI16((mz || 0) * POS_XZ_SCALE), true);
      off += 4;
    }
  }

  if (hasDn) {
    dv.setUint8(off + 0, (dn[0] ? 1 : 0) | (dn[3] ? 2 : 0));
    dv.setUint16(off + 1, clampU16(dn[1] * 1000), true);
    dv.setUint16(off + 3, clampU16(dn[2]), true);
    off += 5;
  }

  if (hasFog) {
    dv.setUint16(off + 0, clampU16(fog[0] * 100), true);
    dv.setUint16(off + 2, clampU16(fog[1] * 100), true);
    dv.setUint8(off + 4, (clampU8(fog[2]) & 0x0f) | (fog[3] ? 0x10 : 0));
    dv.setUint16(off + 5, clampU16(fog[4]), true);
    dv.setUint16(off + 7, clampU16(fog[5]), true);
    off += 9;
  }

  return _simU8.subarray(0, off);
}

/**
 * Decode Server -> Client binary SIM_TICK into the exact tuple structure expected by
 * `useGameStore.getState().applyServerSimTick(pkt)`, resolving `enemyShortIdx -> enemyId`
 * and `bossIdx -> bossId` via caller-supplied lookup tables.
 */
export function decodeSimTickS2C(
  buf,
  enemyIdByShortIdx,
  bossIdByIdx,
  byteOffset = 0,
  byteLength = buf.byteLength
) {
  if (byteLength < 10) return null;
  const dv = new DataView(buf, byteOffset, byteLength);
  if (dv.getUint8(0) !== OP_SIM_TICK_S2C) return null;

  const hFlags = dv.getUint8(1);
  const kf = (hFlags & 1) !== 0 ? 1 : 0;
  const hasDn = (hFlags & 2) !== 0;
  const hasFog = (hFlags & 4) !== 0;
  const t = dv.getUint32(2, true);
  const eLen = dv.getUint16(6, true);
  const bLen = dv.getUint8(8);

  let off = 10;
  const e = [];
  for (let i = 0; i < eLen; i++) {
    if (off + 18 > byteLength) break;
    const shortIdx = dv.getUint16(off + 0, true);
    const id = enemyIdByShortIdx ? enemyIdByShortIdx.get(shortIdx) : undefined;
    const x = dv.getInt16(off + 2, true) / POS_XZ_SCALE;
    const z = dv.getInt16(off + 4, true) / POS_XZ_SCALE;
    const vx = dv.getInt16(off + 6, true) / 100;
    const vz = dv.getInt16(off + 8, true) / 100;
    const yaw = dv.getInt16(off + 10, true) / 1000;
    const hp = dv.getUint16(off + 12, true);
    const maxHp = dv.getUint16(off + 14, true);
    const level = dv.getUint8(off + 16);
    const stHurt = dv.getUint8(off + 17);
    const stIdx = stHurt & 0x0f;
    const hurt = (stHurt & 0x10) !== 0 ? 1 : 0;
    off += 18;
    if (id !== undefined) {
      e.push([id, x, z, vx, vz, yaw, stIdx, hp, maxHp, level, hurt]);
    }
  }

  const b = [];
  for (let i = 0; i < bLen; i++) {
    if (off + 24 > byteLength) break;
    const bossIdx = dv.getUint8(off + 0);
    const id = bossIdByIdx ? bossIdByIdx[bossIdx] : undefined;
    const x = dv.getInt16(off + 1, true) / POS_XZ_SCALE;
    const z = dv.getInt16(off + 3, true) / POS_XZ_SCALE;
    const vx = dv.getInt16(off + 5, true) / 100;
    const vz = dv.getInt16(off + 7, true) / 100;
    const yaw = dv.getInt16(off + 9, true) / 1000;
    const hp = dv.getUint16(off + 11, true);
    const maxHp = dv.getUint16(off + 13, true);
    const bFlags = dv.getUint8(off + 15);
    const act = (bFlags & 1) !== 0 ? 1 : 0;
    const def = (bFlags & 2) !== 0 ? 1 : 0;
    const hurt = (bFlags & 4) !== 0 ? 1 : 0;
    const phase = (bFlags >> 4) & 0x0f;
    const skillIdx = dv.getUint8(off + 16);
    const slamX = dv.getInt16(off + 17, true) / POS_XZ_SCALE;
    const slamZ = dv.getInt16(off + 19, true) / POS_XZ_SCALE;
    const rad = dv.getUint16(off + 21, true) / 100;
    const mc = dv.getUint8(off + 23);
    off += 24;
    let mireTargets = null;
    if (mc > 0) {
      mireTargets = [];
      for (let m = 0; m < mc; m++) {
        if (off + 4 > byteLength) break;
        mireTargets.push([
          dv.getInt16(off + 0, true) / POS_XZ_SCALE,
          0.14,
          dv.getInt16(off + 2, true) / POS_XZ_SCALE,
        ]);
        off += 4;
      }
    }
    if (id !== undefined) {
      b.push([
        id,
        x,
        z,
        vx,
        vz,
        yaw,
        hp,
        maxHp,
        act,
        def,
        phase,
        skillIdx,
        slamX,
        slamZ,
        rad,
        hurt,
        mireTargets,
      ]);
    }
  }

  const pkt = { type: 'SIM_TICK', t, kf, e, b };

  if (hasDn && off + 5 <= byteLength) {
    const df = dv.getUint8(off + 0);
    pkt.dn = [
      (df & 1) !== 0 ? 1 : 0,
      dv.getUint16(off + 1, true) / 1000,
      dv.getUint16(off + 3, true),
      (df & 2) !== 0 ? 1 : 0,
    ];
    off += 5;
  }

  if (hasFog && off + 9 <= byteLength) {
    const ff = dv.getUint8(off + 4);
    pkt.fog = [
      dv.getUint16(off + 0, true) / 100,
      dv.getUint16(off + 2, true) / 100,
      ff & 0x0f,
      (ff & 0x10) !== 0 ? 1 : 0,
      dv.getUint16(off + 5, true),
      dv.getUint16(off + 7, true),
    ];
    off += 9;
  }

  return pkt;
}
