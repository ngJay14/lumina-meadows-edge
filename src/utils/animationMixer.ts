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

export type CreatureClipState =
  | 'IDLE'
  | 'WALK'
  | 'SWIM'
  | 'CHASE'
  | 'TELEGRAPH'
  | 'ATTACK'
  | 'SKILL1'
  | 'SKILL2'
  | 'HURT'
  | 'DEATH'
  | 'ENRAGE';

export interface CreatureClipBindings {
  idleClip?: string;
  walkClip?: string;
  swimClip?: string;
  chaseClip?: string;
  telegraphClip?: string;
  attackClip?: string;
  skill1Clip?: string;
  skill2Clip?: string;
  hurtClip?: string;
  deathClip?: string;
  enrageClip?: string;
  animSpeed?: number;
  playbackSpeed?: number;
  crossfadeSec?: number;
}

/**
 * Plays real embedded AnimationClips from custom .glb creatures & bosses using
 * Admin-configured state bindings (idleClip, walkClip, chaseClip, attackClip, etc.),
 * completely bypassing synthetic Slime/Wisp bounce procedural overrides.
 */
export class EmbeddedGlbAnimator {
  public readonly mixer: THREE.AnimationMixer;
  private readonly actionsByName = new Map<string, THREE.AnimationAction>();
  private readonly actionsByLower = new Map<string, THREE.AnimationAction>();
  private readonly stateToClipName: Partial<Record<CreatureClipState, string>> = {};
  private currentClipName = '';
  private readonly playbackSpeed: number;
  private readonly defaultFadeSec: number;
  private readonly root: THREE.Object3D;

  constructor(
    root: THREE.Object3D,
    clips: THREE.AnimationClip[],
    bindings?: CreatureClipBindings | null
  ) {
    this.root = root;
    this.mixer = new THREE.AnimationMixer(root);
    this.playbackSpeed = Math.max(
      0.25,
      Math.min(3.0, Number(bindings?.animSpeed ?? bindings?.playbackSpeed) || 1.0)
    );
    this.defaultFadeSec = Math.max(0.02, Math.min(0.6, Number(bindings?.crossfadeSec) || 0.15));

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      if (!clip || !clip.name) continue;
      const action = this.mixer.clipAction(clip);
      this.actionsByName.set(clip.name, action);
      this.actionsByLower.set(clip.name.toLowerCase(), action);
    }

    const pickByKeywords = (keywords: string[]): string | undefined => {
      for (const kw of keywords) {
        for (const name of this.actionsByName.keys()) {
          if (name.toLowerCase().includes(kw)) return name;
        }
      }
      return undefined;
    };

    const resolve = (explicit?: string, fallbackKeywords?: string[]): string | undefined => {
      if (explicit && this.findAction(explicit)) return this.normalizeClipName(explicit);
      if (fallbackKeywords) return pickByKeywords(fallbackKeywords);
      return undefined;
    };

    const firstClip = clips[0]?.name;
    const idle = resolve(bindings?.idleClip, ['idle', 'stand', 'breath']) || firstClip;
    const walk = resolve(bindings?.walkClip, ['walk', 'move', 'run']) || idle;
    const swim = resolve(bindings?.swimClip, ['swim', 'paddle', 'glide', 'float']) || walk;
    const chase = resolve(bindings?.chaseClip, ['run', 'chase', 'gallop', 'sprint', 'walk']) || walk;
    const attack = resolve(bindings?.attackClip, ['attack', 'bite', 'slash', 'hit', 'strike']) || chase;
    const telegraph = resolve(bindings?.telegraphClip, ['telegraph', 'windup', 'roar', 'howl']) || attack;
    const skill1 = resolve(bindings?.skill1Clip, ['skill1', 'slam', 'heavy', 'attack']) || attack;
    const skill2 = resolve(bindings?.skill2Clip, ['skill2', 'sweep', 'cast', 'howl', 'attack']) || attack;
    const hurt = resolve(bindings?.hurtClip, ['hurt', 'hit', 'damage', 'flinch']);
    const death = resolve(bindings?.deathClip, ['death', 'die']);
    const enrage = resolve(bindings?.enrageClip, ['enrage', 'roar', 'howl']) || attack;

    this.stateToClipName.IDLE = idle;
    this.stateToClipName.WALK = walk;
    this.stateToClipName.SWIM = swim;
    this.stateToClipName.CHASE = chase;
    this.stateToClipName.TELEGRAPH = telegraph;
    this.stateToClipName.ATTACK = attack;
    this.stateToClipName.SKILL1 = skill1;
    this.stateToClipName.SKILL2 = skill2;
    this.stateToClipName.HURT = hurt;
    this.stateToClipName.DEATH = death;
    this.stateToClipName.ENRAGE = enrage;

    if (idle) {
      this.playClipByName(idle, 0);
    }
  }

  private normalizeClipName(name: string): string {
    if (this.actionsByName.has(name)) return name;
    const lower = name.toLowerCase();
    for (const key of this.actionsByName.keys()) {
      if (key.toLowerCase() === lower) return key;
    }
    return name;
  }

  private findAction(name?: string): THREE.AnimationAction | undefined {
    if (!name) return undefined;
    return this.actionsByName.get(name) ?? this.actionsByLower.get(name.toLowerCase());
  }

  public playClipByName(clipName: string, fadeSeconds?: number): boolean {
    const resolved = this.normalizeClipName(clipName);
    const nextAction = this.findAction(resolved);
    if (!nextAction) return false;
    if (this.currentClipName === resolved) return true;

    const fade = fadeSeconds ?? this.defaultFadeSec;
    const prevAction = this.findAction(this.currentClipName);
    if (prevAction && prevAction !== nextAction) {
      prevAction.fadeOut(fade);
    }
    nextAction
      .reset()
      .setEffectiveTimeScale(this.playbackSpeed)
      .setEffectiveWeight(1)
      .fadeIn(fade)
      .play();
    this.currentClipName = resolved;
    return true;
  }

  public transitionTo(state: CreatureClipState, fadeSeconds?: number): void {
    const clipName = this.stateToClipName[state] || this.stateToClipName.IDLE;
    if (clipName) {
      this.playClipByName(clipName, fadeSeconds);
    }
  }

  public update(dt: number): void {
    this.mixer.update(dt);
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}
