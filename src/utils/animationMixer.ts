import * as THREE from 'three';

export type AnimStateName = 'IDLE' | 'RUN' | 'ATTACK' | 'DODGE';
export type AnimProfile = 'WARDEN' | 'SLIME' | 'WISP' | 'WOLF' | 'BOSS';

// Pre-allocated module-level scratch objects (zero GC allocations during slerp/clip creation)
const _yAxis = new THREE.Vector3(0, 1, 0);
const _xAxis = new THREE.Vector3(1, 0, 0);
const _targetQuat = new THREE.Quaternion();
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qC = new THREE.Quaternion();

/**
 * Frame-rate independent Quaternion slerp toward a target Y-axis yaw angle.
 * Uses pre-allocated scratch Quaternion/Vector3 for zero GC pressure at 60-120 FPS.
 */
export function slerpYaw(
  currentQuat: THREE.Quaternion,
  targetYaw: number,
  lambda: number,
  dt: number
): void {
  _targetQuat.setFromAxisAngle(_yAxis, targetYaw);
  const t = 1 - Math.exp(-lambda * dt);
  currentQuat.slerp(_targetQuat, t);
}

function quatTrackX(nodeName: string, times: number[], anglesRad: number[]): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  for (let i = 0; i < anglesRad.length; i++) {
    _qA.setFromAxisAngle(_xAxis, anglesRad[i]);
    values.push(_qA.x, _qA.y, _qA.z, _qA.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

/**
 * Builds smooth procedural THREE.AnimationClips for a named Three.js group node so
 * THREE.AnimationMixer can crossfade cleanly between IDLE / RUN / ATTACK / DODGE.
 */
export function buildProceduralClips(
  nodeName: string,
  profile: AnimProfile
): Record<AnimStateName, THREE.AnimationClip> {
  if (profile === 'SLIME') {
    const idle = new THREE.AnimationClip('IDLE', 1.2, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.6, 1.2], [0, 0, 0, 0, 0.08, 0, 0, 0, 0]),
      new THREE.VectorKeyframeTrack(
        `${nodeName}.scale`,
        [0, 0.6, 1.2],
        [1.04, 0.94, 1.04, 0.96, 1.06, 0.96, 1.04, 0.94, 1.04]
      ),
    ]);
    const run = new THREE.AnimationClip('RUN', 0.56, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.28, 0.56], [0, 0, 0, 0, 0.42, 0, 0, 0, 0]),
      new THREE.VectorKeyframeTrack(
        `${nodeName}.scale`,
        [0, 0.14, 0.28, 0.42, 0.56],
        [1.16, 0.84, 1.16, 0.9, 1.14, 0.9, 0.94, 1.1, 0.94, 1.12, 0.88, 1.12, 1.16, 0.84, 1.16]
      ),
    ]);
    const attack = new THREE.AnimationClip('ATTACK', 0.45, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.25, 0.45], [0, 0, 0, 0, 0, 0, 0, 0.16, 0]),
      new THREE.VectorKeyframeTrack(
        `${nodeName}.scale`,
        [0, 0.25, 0.45],
        [1.1, 0.82, 1.1, 1.34, 0.48, 1.34, 0.92, 1.18, 0.92]
      ),
    ]);
    return { IDLE: idle, RUN: run, ATTACK: attack, DODGE: run };
  }

  if (profile === 'WISP') {
    const idle = new THREE.AnimationClip('IDLE', 2.0, [
      new THREE.VectorKeyframeTrack(
        `${nodeName}.position`,
        [0, 1.0, 2.0],
        [0, -0.1, 0, 0, 0.16, 0, 0, -0.1, 0]
      ),
      new THREE.VectorKeyframeTrack(`${nodeName}.scale`, [0, 2.0], [1, 1, 1, 1, 1, 1]),
    ]);
    const run = new THREE.AnimationClip('RUN', 1.2, [
      new THREE.VectorKeyframeTrack(
        `${nodeName}.position`,
        [0, 0.6, 1.2],
        [0, -0.06, 0, 0, 0.18, 0, 0, -0.06, 0]
      ),
      quatTrackX(nodeName, [0, 0.6, 1.2], [0.1, 0.14, 0.1]),
    ]);
    const attack = new THREE.AnimationClip('ATTACK', 0.6, [
      new THREE.VectorKeyframeTrack(
        `${nodeName}.scale`,
        [0, 0.3, 0.6],
        [1, 1, 1, 1.14, 1.14, 1.14, 1, 1, 1]
      ),
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.3, 0.6], [0, 0.1, 0, 0, 0.24, 0, 0, 0.1, 0]),
    ]);
    return { IDLE: idle, RUN: run, ATTACK: attack, DODGE: run };
  }

  if (profile === 'WOLF') {
    const idle = new THREE.AnimationClip('IDLE', 1.4, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.7, 1.4], [0, 0, 0, 0, 0.03, 0, 0, 0, 0]),
      new THREE.VectorKeyframeTrack(`${nodeName}.scale`, [0, 0.7, 1.4], [1, 1, 1, 1.02, 0.98, 1.02, 1, 1, 1]),
    ]);
    const run = new THREE.AnimationClip('RUN', 0.42, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.21, 0.42], [0, 0, 0, 0, 0.15, 0, 0, 0, 0]),
      quatTrackX(nodeName, [0, 0.21, 0.42], [-0.08, 0.1, -0.08]),
    ]);
    const attack = new THREE.AnimationClip('ATTACK', 0.36, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.2, 0.36], [0, 0, 0, 0, 0, 0, 0, 0.08, 0]),
      new THREE.VectorKeyframeTrack(`${nodeName}.scale`, [0, 0.2, 0.36], [1, 1, 1, 1.06, 0.78, 1.18, 0.96, 1.05, 1.08]),
    ]);
    return { IDLE: idle, RUN: run, ATTACK: attack, DODGE: run };
  }

  if (profile === 'BOSS') {
    const idle = new THREE.AnimationClip('IDLE', 2.4, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 1.2, 2.4], [0, 0, 0, 0, 0.08, 0, 0, 0, 0]),
      quatTrackX(nodeName, [0, 1.2, 2.4], [0, 0.025, 0]),
    ]);
    const run = new THREE.AnimationClip('RUN', 0.9, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.45, 0.9], [0, 0, 0, 0, 0.14, 0, 0, 0, 0]),
      quatTrackX(nodeName, [0, 0.45, 0.9], [0.05, 0.09, 0.05]),
    ]);
    const attack = new THREE.AnimationClip('ATTACK', 0.8, [
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.4, 0.8], [0, 0, 0, 0, 0.2, 0, 0, 0, 0]),
      quatTrackX(nodeName, [0, 0.4, 0.8], [0, -0.1, 0.12]),
    ]);
    return { IDLE: idle, RUN: run, ATTACK: attack, DODGE: run };
  }

  // WARDEN profile (Idle <-> Run <-> Attack <-> Dodge)
  const idle = new THREE.AnimationClip('IDLE', 1.6, [
    new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.8, 1.6], [0, 0, 0, 0, 0.035, 0, 0, 0, 0]),
    quatTrackX(nodeName, [0, 0.8, 1.6], [0, 0.015, 0]),
  ]);

  const run = new THREE.AnimationClip('RUN', 0.48, [
    new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.24, 0.48], [0, 0, 0, 0, 0.12, 0, 0, 0, 0]),
    quatTrackX(nodeName, [0, 0.24, 0.48], [0.11, 0.16, 0.11]),
  ]);

  const attack = new THREE.AnimationClip('ATTACK', 0.32, [
    new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.14, 0.32], [0, 0, 0, 0, 0.04, 0.06, 0, 0, 0]),
    quatTrackX(nodeName, [0, 0.14, 0.32], [0.06, 0.2, 0.08]),
  ]);

  // Smooth full forward somersault quaternion track for Dodge Roll
  _qA.setFromAxisAngle(_xAxis, 0);
  _qB.setFromAxisAngle(_xAxis, Math.PI);
  _qC.setFromAxisAngle(_xAxis, Math.PI * 2);
  const dodge = new THREE.AnimationClip('DODGE', 0.25, [
    new THREE.VectorKeyframeTrack(`${nodeName}.position`, [0, 0.125, 0.25], [0, 0, 0, 0, 0.42, 0, 0, 0, 0]),
    new THREE.QuaternionKeyframeTrack(
      `${nodeName}.quaternion`,
      [0, 0.125, 0.25],
      [_qA.x, _qA.y, _qA.z, _qA.w, _qB.x, _qB.y, _qB.z, _qB.w, _qC.x, _qC.y, _qC.z, _qC.w]
    ),
  ]);

  return { IDLE: idle, RUN: run, ATTACK: attack, DODGE: dodge };
}

/**
 * Manages THREE.AnimationMixer with smooth 0.15s crossfades (fadeOut -> reset.fadeIn.play)
 * between character/enemy/boss states without abrupt frame snaps.
 */
export class CrossfadeAnimator {
  public readonly mixer: THREE.AnimationMixer;
  private readonly actions: Record<AnimStateName, THREE.AnimationAction>;
  private currentState: AnimStateName = 'IDLE';

  constructor(root: THREE.Object3D, nodeName: string, profile: AnimProfile) {
    this.mixer = new THREE.AnimationMixer(root);
    const clips = buildProceduralClips(nodeName, profile);
    this.actions = {
      IDLE: this.mixer.clipAction(clips.IDLE),
      RUN: this.mixer.clipAction(clips.RUN),
      ATTACK: this.mixer.clipAction(clips.ATTACK),
      DODGE: this.mixer.clipAction(clips.DODGE),
    };
    this.actions.IDLE.play();
  }

  public transitionTo(nextState: AnimStateName, fadeSeconds = 0.15): void {
    if (this.currentState === nextState) return;
    const prevAction = this.actions[this.currentState];
    const nextAction = this.actions[nextState];
    if (prevAction && prevAction !== nextAction) {
      prevAction.fadeOut(fadeSeconds);
    }
    if (nextAction) {
      nextAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fadeSeconds).play();
    }
    this.currentState = nextState;
  }

  public update(dt: number): void {
    this.mixer.update(dt);
  }

  public dispose(root: THREE.Object3D): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(root);
  }
}
