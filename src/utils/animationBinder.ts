import * as THREE from 'three';
import { AnimProfile, AnimStateName, buildProceduralClips } from './animationMixer';

export interface AnimationSlotBinding {
  clipName: string;
  speed?: number;
  loop?: boolean;
  hitTriggerMs?: number | null;
  vfxId?: string | null;
}

export type AnimationBindingsMap = Record<string, AnimationSlotBinding>;

export interface AnimationBinderOptions {
  root: THREE.Object3D;
  clips: THREE.AnimationClip[];
  bindings?: AnimationBindingsMap;
  fallbackProfile?: AnimProfile;
  fallbackNodeName?: string;
  onHitTrigger?: (slot: string, binding: AnimationSlotBinding) => void;
}

/**
 * Unlimited data-driven AnimationBinder with automatic procedural fallback.
 * - Maps any number of logical slots / custom skills (`idle`, `run`, `custom_spin_slash`, ...)
 *   to embedded GLB `AnimationClip`s on a `SkeletonUtils.clone()`d instance.
 * - If a requested clip is absent, seamlessly plays a procedural fallback clip (never throws).
 * - Fires `onHitTrigger` when playback crosses `hitTriggerMs`.
 */
export class AnimationBinder {
  public readonly mixer: THREE.AnimationMixer;
  private readonly root: THREE.Object3D;
  private readonly clipByName = new Map<string, THREE.AnimationClip>();
  private readonly bindings: AnimationBindingsMap;
  private readonly fallbackClips: Record<AnimStateName, THREE.AnimationClip>;
  private readonly onHitTrigger?: (slot: string, binding: AnimationSlotBinding) => void;

  private activeAction: THREE.AnimationAction | null = null;
  private activeSlot: string | null = null;
  private activeBinding: AnimationSlotBinding | null = null;
  private activeElapsedMs = 0;
  private hitTriggeredForPlay = false;
  private usingProceduralFallback = false;

  constructor(options: AnimationBinderOptions) {
    this.root = options.root;
    this.mixer = new THREE.AnimationMixer(this.root);
    this.bindings = { ...(options.bindings || {}) };
    this.onHitTrigger = options.onHitTrigger;

    for (const clip of options.clips || []) {
      if (clip?.name) {
        this.clipByName.set(clip.name, clip);
        this.clipByName.set(clip.name.toLowerCase(), clip);
      }
    }

    const fallbackTargetName = options.fallbackNodeName || this.root.name || 'Root';
    if (!this.root.name) {
      this.root.name = fallbackTargetName;
    }
    this.fallbackClips = buildProceduralClips(
      fallbackTargetName,
      options.fallbackProfile || 'WARDEN'
    );
  }

  public setBinding(slot: string, binding: AnimationSlotBinding): void {
    this.bindings[slot] = binding;
  }

  public getActiveSlot(): string | null {
    return this.activeSlot;
  }

  public isUsingProceduralFallback(): boolean {
    return this.usingProceduralFallback;
  }

  private resolveProceduralFallback(slot: string): THREE.AnimationClip {
    const lower = slot.toLowerCase();
    if (lower.includes('run') || lower.includes('walk') || lower.includes('move')) {
      return this.fallbackClips.RUN;
    }
    if (lower.includes('dash') || lower.includes('dodge') || lower.includes('roll')) {
      return this.fallbackClips.DODGE;
    }
    if (
      lower.includes('atk') ||
      lower.includes('attack') ||
      lower.includes('skill') ||
      lower.includes('cast') ||
      lower.includes('slash') ||
      lower.includes('shoot')
    ) {
      return this.fallbackClips.ATTACK;
    }
    return this.fallbackClips.IDLE;
  }

  /**
   * Plays any logical slot or direct clip name with smooth crossfade.
   * Never throws if the clip is missing — falls back to procedural motion cleanly.
   */
  public play(
    slot: string,
    { fadeSeconds = 0.15, forceRestart = false }: { fadeSeconds?: number; forceRestart?: boolean } = {}
  ): { ok: true; clipName: string; fallback: boolean } {
    if (!forceRestart && this.activeSlot === slot && this.activeAction) {
      return {
        ok: true,
        clipName: this.activeAction.getClip().name,
        fallback: this.usingProceduralFallback,
      };
    }

    const binding = this.bindings[slot] || { clipName: slot, speed: 1, loop: true };
    const foundClip =
      this.clipByName.get(binding.clipName) ||
      this.clipByName.get(binding.clipName.toLowerCase()) ||
      this.clipByName.get(slot) ||
      this.clipByName.get(slot.toLowerCase()) ||
      null;

    const clip = foundClip || this.resolveProceduralFallback(slot);
    this.usingProceduralFallback = !foundClip;

    const nextAction = this.mixer.clipAction(clip);
    const shouldLoop = binding.loop !== undefined ? binding.loop : true;
    nextAction.setLoop(shouldLoop ? THREE.LoopRepeat : THREE.LoopOnce, shouldLoop ? Infinity : 1);
    nextAction.clampWhenFinished = !shouldLoop;
    nextAction.setEffectiveTimeScale(binding.speed ?? 1.0);
    nextAction.setEffectiveWeight(1);

    if (this.activeAction && this.activeAction !== nextAction) {
      this.activeAction.fadeOut(fadeSeconds);
    }

    nextAction.reset().fadeIn(fadeSeconds).play();
    this.activeAction = nextAction;
    this.activeSlot = slot;
    this.activeBinding = binding;
    this.activeElapsedMs = 0;
    this.hitTriggeredForPlay = false;

    return {
      ok: true,
      clipName: clip.name,
      fallback: this.usingProceduralFallback,
    };
  }

  /**
   * Advances mixer safely with clamped dt (`<= 0.05s`) and fires `hitTriggerMs` callback.
   */
  public update(rawDt: number): void {
    const dt = Math.min(Math.max(0, rawDt), 0.05);
    this.mixer.update(dt);

    if (
      this.activeSlot &&
      this.activeBinding &&
      !this.hitTriggeredForPlay &&
      typeof this.activeBinding.hitTriggerMs === 'number' &&
      this.activeBinding.hitTriggerMs >= 0
    ) {
      const speed = Math.abs(this.activeBinding.speed ?? 1.0) || 1.0;
      this.activeElapsedMs += dt * 1000 * speed;
      if (this.activeElapsedMs >= this.activeBinding.hitTriggerMs) {
        this.hitTriggeredForPlay = true;
        this.onHitTrigger?.(this.activeSlot, this.activeBinding);
      }
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.activeAction = null;
    this.activeSlot = null;
    this.activeBinding = null;
  }
}
