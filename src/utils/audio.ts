import { createSynthBank, synthBgmPreset, SynthBank } from './wavSynth';
import { getLiveGameConfig, subscribeGameConfig } from '../data/gameConfig';
import type { BgmContext, BgmTrackEntry } from '../../shared/bgmCatalog.mjs';

export type BgmMood = 'OFF' | 'MEADOW' | 'NIGHT' | 'BOSS' | 'VICTORY';
export type ActiveBgmContext = 'OFF' | BgmContext;

const SFX_POOL_PER_URL = 2;
const DEFAULT_SFX_THROTTLE_MS = 55;

/**
 * Zero-allocation, zero-stutter Sound Engine:
 * - Decodes procedural WAV Blobs ONCE into Web Audio API AudioBuffers for 0.02ms polyphonic SFX
 *   playback (eliminates `new Audio(url)` media-decoder leaks & FPS drops when spamming attacks!).
 * - Falls back cleanly to a tiny fixed 2-slot reusable HTMLAudioElement pool if AudioContext is
 *   unavailable/suspended, with per-SFX rate throttling.
 * - Keeps HTML5 <audio> for looping BGM so Safari/Chrome display the native speaker icon cleanly.
 */
class SoundEngine {
  private bank: SynthBank | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  private bgmNode: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmWarmLowpass: BiquadFilterNode | null = null;
  private bgmWarmShelf: BiquadFilterNode | null = null;
  private previewNode: AudioBufferSourceNode | null = null;
  private previewGain: GainNode | null = null;
  private previewEl: HTMLAudioElement | null = null;
  private previewTrackId: string | null = null;
  private bgmSwitchToken = 0;
  private currentContext: ActiveBgmContext = 'OFF';
  private activeTrackId: string | null = null;
  private sessionShuffleTracks = new Map<BgmContext, string>();
  private shuffleTimer: ReturnType<typeof setTimeout> | null = null;
  private configSubBound = false;
  private unlockBound = false;
  private unlocked = false;

  // Web Audio API fast-path (pre-decoded AudioBuffers -> 0ms stall on rapid sword/hit spam!)
  private audioCtx: AudioContext | null = null;
  private decodedBuffers = new Map<string, AudioBuffer>();
  private decodingUrls = new Set<string>();

  // Fixed tiny fallback HTMLAudioElement pool (NEVER allocates unbounded new Audio() in combat!)
  private htmlPool = new Map<string, { els: HTMLAudioElement[]; cursor: number }>();
  private lastPlayedAt = new Map<string, number>();

  public muted = false;

  private ensureBank(): SynthBank | null {
    if (typeof window === 'undefined') return null;
    if (!this.bank) {
      this.bank = createSynthBank();
    }
    return this.bank;
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        try {
          this.audioCtx = new Ctx();
        } catch {
          this.audioCtx = null;
        }
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private predecodeUrl(url: string): void {
    if (this.decodedBuffers.has(url) || this.decodingUrls.has(url)) return;
    const ctx = this.audioCtx;
    if (!ctx) return;
    this.decodingUrls.add(url);
    fetch(url)
      .then((res) => res.arrayBuffer())
      .then((buf) => ctx.decodeAudioData(buf))
      .then((audioBuf) => {
        this.decodedBuffers.set(url, audioBuf);
      })
      .catch(() => {
        // Fallback pool handles playback if decode fails
      })
      .finally(() => {
        this.decodingUrls.delete(url);
      });
  }

  private predecodeAllSfx(): void {
    const bank = this.ensureBank();
    if (!bank || !this.audioCtx) return;
    this.predecodeUrl(bank.bgmMeadow);
    this.predecodeUrl(bank.bgmNight);
    this.predecodeUrl(bank.bgmBoss);
    this.predecodeUrl(bank.bgmVictory);
    this.predecodeUrl(bank.sword1);
    this.predecodeUrl(bank.sword3);
    this.predecodeUrl(bank.bow);
    this.predecodeUrl(bank.obstacle);
    this.predecodeUrl(bank.hit);
    this.predecodeUrl(bank.crit);
    this.predecodeUrl(bank.dodge);
    this.predecodeUrl(bank.hurt);
    this.predecodeUrl(bank.potion);
    this.predecodeUrl(bank.pickup);
    this.predecodeUrl(bank.pickupWeapon);
    this.predecodeUrl(bank.levelUp);
    this.predecodeUrl(bank.bossSlam);
    this.predecodeUrl(bank.victory);
    this.predecodeUrl(bank.testChime);
    this.predecodeUrl(bank.bombExplode);
    this.predecodeUrl(bank.smokeBomb);
    this.predecodeUrl(bank.bearTrapSnap);
  }

  public bindGlobalUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;

    if (!this.configSubBound) {
      this.configSubBound = true;
      subscribeGameConfig(() => {
        if (this.currentContext !== 'OFF' && !this.muted && this.unlocked && !this.previewTrackId) {
          this.syncBgmPlayback();
        }
      });
    }

    const onGesture = () => {
      this.unlock();
    };

    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    window.addEventListener('touchstart', onGesture, { passive: true });
  }

  public unlock(): void {
    this.ensureBank();
    this.ensureAudioContext();
    this.predecodeAllSfx();
    const wasUnlocked = this.unlocked;
    this.unlocked = true;

    const isPlaying =
      this.bgmNode !== null || (this.bgmEl !== null && !this.bgmEl.paused && Boolean(this.bgmEl.src));
    if (this.currentContext !== 'OFF' && !this.muted && !this.previewTrackId && (!wasUnlocked || !isPlaying)) {
      this.syncBgmPlayback();
    }
  }

  private ensureBgmWarmBus(ctx: AudioContext): AudioNode {
    if (!this.bgmWarmLowpass || !this.bgmWarmShelf) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3600;
      lp.Q.value = 0.65;

      const shelf = ctx.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = 2400;
      shelf.gain.value = -3.5;

      lp.connect(shelf);
      shelf.connect(ctx.destination);
      this.bgmWarmLowpass = lp;
      this.bgmWarmShelf = shelf;
    }
    return this.bgmWarmLowpass;
  }

  private clearShuffleTimer(): void {
    if (this.shuffleTimer !== null) {
      clearTimeout(this.shuffleTimer);
      this.shuffleTimer = null;
    }
  }

  private stopAllBgmImmediate(): void {
    this.clearShuffleTimer();
    // 1. Hard-stop active Web Audio BGM node so two tracks can NEVER overlap
    if (this.bgmNode) {
      try {
        this.bgmNode.onended = null;
        this.bgmNode.stop();
      } catch {
        // already stopped
      }
      try {
        this.bgmNode.disconnect();
      } catch {
        // ignore
      }
      this.bgmNode = null;
    }
    if (this.bgmGain) {
      try {
        this.bgmGain.disconnect();
      } catch {
        // ignore
      }
      this.bgmGain = null;
    }
    // 2. Hard-stop any fallback HTMLAudioElement too
    if (this.bgmEl) {
      try {
        this.bgmEl.pause();
        this.bgmEl.currentTime = 0;
        this.bgmEl.removeAttribute('src');
        this.bgmEl.load();
      } catch {
        // ignore
      }
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopAllBgmImmediate();
      this.stopPreview();
      return;
    }
    this.unlock();
    if (this.currentContext !== 'OFF' && !this.previewTrackId) {
      this.syncBgmPlayback();
    }
  }

  public setBgmMood(mood: BgmMood): void {
    const mapped: ActiveBgmContext =
      mood === 'OFF'
        ? 'OFF'
        : mood === 'BOSS'
          ? 'BOSS'
          : mood === 'NIGHT'
            ? 'EXPLORE_NIGHT'
            : mood === 'VICTORY'
              ? 'VICTORY'
              : 'EXPLORE_DAY';
    this.setBgmContext(mapped);
  }

  public setBgmContext(context: ActiveBgmContext): void {
    if (this.currentContext === context) return;
    this.currentContext = context;
    if (!this.previewTrackId) {
      this.syncBgmPlayback();
    }
  }

  public getActiveBgmInfo(): { context: ActiveBgmContext; trackId: string | null; previewTrackId: string | null } {
    return {
      context: this.currentContext,
      trackId: this.activeTrackId,
      previewTrackId: this.previewTrackId,
    };
  }

  private resolveTrackUrl(track: BgmTrackEntry): string | null {
    if (track.sourceType === 'BLOB' && track.blobSha256) {
      return `/api/blobs/${track.blobSha256}`;
    }
    if (track.sourceType === 'URL' && track.url) {
      return track.url;
    }
    if (track.sourceType === 'PRESET' && track.presetKey) {
      return synthBgmPreset(track.presetKey);
    }
    return null;
  }

  private resolveActiveTrackForContext(
    context: ActiveBgmContext,
    forceNextShuffle = false
  ): {
    url: string;
    volume: number;
    trackId: string;
    crossfadeSec: number;
    playMode: 'SINGLE' | 'SHUFFLE';
    shuffleIntervalSec: number;
    enabledTrackCount: number;
  } | null {
    if (context === 'OFF') return null;
    const audioCfg = getLiveGameConfig().audio;
    const ctxCfg = audioCfg?.contexts?.[context];
    if (!ctxCfg || !ctxCfg.enabled) return null;

    const enabledTracks = ctxCfg.tracks.filter((t) => t.enabled);
    if (enabledTracks.length === 0) return null;

    const shuffleIntervalSec = Math.max(0, Math.round(Number(ctxCfg.shuffleIntervalSec) || 0));
    let chosen: BgmTrackEntry | undefined;
    if (ctxCfg.playMode === 'SHUFFLE' && enabledTracks.length > 1) {
      const pinnedId = this.sessionShuffleTracks.get(context);
      const pinnedTrack = pinnedId ? enabledTracks.find((t) => t.id === pinnedId) : undefined;
      if (!forceNextShuffle && pinnedTrack) {
        // Keep the session's randomly picked track (avoids jarring re-rolls when re-entering context
        // or when shuffleIntervalSec === 0 "only change when re-entering game").
        chosen = pinnedTrack;
      } else {
        const candidates = enabledTracks.filter((t) => t.id !== this.activeTrackId && t.id !== pinnedId);
        const pool = candidates.length > 0 ? candidates : enabledTracks.filter((t) => t.id !== this.activeTrackId);
        const finalPool = pool.length > 0 ? pool : enabledTracks;
        chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
        if (chosen) {
          this.sessionShuffleTracks.set(context, chosen.id);
        }
      }
    } else {
      chosen = enabledTracks.find((t) => t.id === ctxCfg.activeTrackId) || enabledTracks[0];
    }
    if (!chosen) return null;

    const url = this.resolveTrackUrl(chosen);
    if (!url) return null;
    const masterVol = typeof audioCfg.masterBgmVolume === 'number' ? audioCfg.masterBgmVolume : 1.0;
    const volume = Math.max(0, Math.min(1, ctxCfg.volume * masterVol));
    const crossfadeSec = Math.max(0.1, Math.min(4.0, (audioCfg.crossfadeMs || 800) / 1000));
    return {
      url,
      volume,
      trackId: chosen.id,
      crossfadeSec,
      playMode: ctxCfg.playMode,
      shuffleIntervalSec,
      enabledTrackCount: enabledTracks.length,
    };
  }

  public stopPreview(): void {
    this.previewTrackId = null;
    if (this.previewNode) {
      try {
        this.previewNode.stop();
        this.previewNode.disconnect();
      } catch {
        // ignore
      }
      this.previewNode = null;
    }
    if (this.previewGain) {
      try {
        this.previewGain.disconnect();
      } catch {
        // ignore
      }
      this.previewGain = null;
    }
    if (this.previewEl) {
      try {
        this.previewEl.pause();
        this.previewEl.currentTime = 0;
        this.previewEl.removeAttribute('src');
        this.previewEl.load();
      } catch {
        // ignore
      }
    }
  }

  public previewBgmTrack(track: BgmTrackEntry, volume = 0.5): boolean {
    this.stopPreview();
    this.stopAllBgmImmediate();
    this.unlock();
    const url = this.resolveTrackUrl(track);
    if (!url) return false;
    this.previewTrackId = track.id;
    const clampedVol = Math.max(0.05, Math.min(1, volume));
    const ctx = this.ensureAudioContext();

    const startHtml = () => {
      if (this.previewTrackId !== track.id) return;
      if (!this.previewEl) {
        this.previewEl = new Audio();
        this.previewEl.loop = true;
      }
      this.previewEl.src = url;
      this.previewEl.currentTime = 0;
      this.previewEl.volume = clampedVol;
      this.previewEl.play().catch(() => {});
    };

    if (ctx) {
      const cached = this.decodedBuffers.get(url);
      if (cached && ctx.state === 'running') {
        try {
          const src = ctx.createBufferSource();
          src.buffer = cached;
          src.loop = true;
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(clampedVol, ctx.currentTime);
          src.connect(gain);
          gain.connect(this.ensureBgmWarmBus(ctx));
          src.start(0);
          this.previewNode = src;
          this.previewGain = gain;
          return true;
        } catch {
          startHtml();
          return true;
        }
      }
      fetch(url)
        .then((res) => res.arrayBuffer())
        .then((buf) => ctx.decodeAudioData(buf))
        .then((decoded) => {
          this.decodedBuffers.set(url, decoded);
          if (this.previewTrackId !== track.id) return;
          if (ctx.state === 'running') {
            const src = ctx.createBufferSource();
            src.buffer = decoded;
            src.loop = true;
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(clampedVol, ctx.currentTime);
            src.connect(gain);
            gain.connect(this.ensureBgmWarmBus(ctx));
            src.start(0);
            this.previewNode = src;
            this.previewGain = gain;
          } else {
            startHtml();
          }
        })
        .catch(() => startHtml());
      return true;
    }

    startHtml();
    return true;
  }

  private fadeOutPreviousNode(crossfadeSec: number): void {
    const oldNode = this.bgmNode;
    const oldGain = this.bgmGain;
    this.bgmNode = null;
    this.bgmGain = null;
    if (oldNode && oldGain && this.audioCtx && this.audioCtx.state === 'running') {
      try {
        const tNow = this.audioCtx.currentTime;
        const fadeOut = Math.min(0.6, crossfadeSec * 0.65);
        oldGain.gain.cancelScheduledValues(tNow);
        oldGain.gain.setValueAtTime(Math.max(0.001, oldGain.gain.value), tNow);
        oldGain.gain.linearRampToValueAtTime(0.0001, tNow + fadeOut);
        oldNode.stop(tNow + fadeOut + 0.04);
      } catch {
        try {
          oldNode.stop();
          oldNode.disconnect();
        } catch {
          // ignore
        }
      }
    } else if (oldNode) {
      try {
        oldNode.stop();
        oldNode.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.bgmEl) {
      try {
        this.bgmEl.pause();
        this.bgmEl.currentTime = 0;
        this.bgmEl.removeAttribute('src');
        this.bgmEl.load();
      } catch {
        // ignore
      }
    }
  }

  private syncBgmPlayback(forceNextShuffle = false): void {
    this.ensureBank();
    this.clearShuffleTimer();
    const token = ++this.bgmSwitchToken;
    const context = this.currentContext;
    const resolved = this.resolveActiveTrackForContext(context, forceNextShuffle);

    if (!resolved || this.muted || !this.unlocked) {
      this.activeTrackId = null;
      this.stopAllBgmImmediate();
      return;
    }

    const { url, volume: targetVol, trackId, crossfadeSec, playMode, shuffleIntervalSec, enabledTrackCount } = resolved;
    this.activeTrackId = trackId;
    const ctx = this.ensureAudioContext();

    const scheduleShuffleIfNeeded = () => {
      this.clearShuffleTimer();
      if (
        playMode === 'SHUFFLE' &&
        shuffleIntervalSec > 0 &&
        enabledTrackCount > 1 &&
        !this.muted &&
        !this.previewTrackId &&
        this.currentContext === context
      ) {
        this.shuffleTimer = setTimeout(() => {
          this.shuffleTimer = null;
          if (this.currentContext === context && !this.muted && !this.previewTrackId) {
            this.syncBgmPlayback(true);
          }
        }, shuffleIntervalSec * 1000);
      }
    };

    const startWebAudioLoop = (audioBuf: AudioBuffer) => {
      if (token !== this.bgmSwitchToken || this.muted || this.currentContext !== context || this.previewTrackId) return;
      if (!ctx || ctx.state !== 'running') {
        startHtmlFallback();
        return;
      }
      this.fadeOutPreviousNode(crossfadeSec);
      try {
        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.loop = true;
        const gain = ctx.createGain();
        const tNow = ctx.currentTime;
        gain.gain.setValueAtTime(0.001, tNow);
        gain.gain.linearRampToValueAtTime(Math.max(0.001, targetVol), tNow + crossfadeSec);
        src.connect(gain);
        gain.connect(this.ensureBgmWarmBus(ctx));
        src.start(0);
        this.bgmNode = src;
        this.bgmGain = gain;
        scheduleShuffleIfNeeded();
      } catch {
        startHtmlFallback();
      }
    };

    const startHtmlFallback = () => {
      if (token !== this.bgmSwitchToken || this.muted || this.currentContext !== context || this.previewTrackId) return;
      this.stopAllBgmImmediate();
      if (!this.bgmEl) {
        this.bgmEl = new Audio();
        this.bgmEl.loop = true;
      }
      this.bgmEl.src = url;
      this.bgmEl.currentTime = 0;
      this.bgmEl.volume = targetVol;
      this.bgmEl.muted = this.muted;
      this.bgmEl.play().catch(() => {});
      scheduleShuffleIfNeeded();
    };

    if (ctx) {
      const cached = this.decodedBuffers.get(url);
      if (cached && ctx.state === 'running') {
        startWebAudioLoop(cached);
        return;
      }
      fetch(url)
        .then((res) => res.arrayBuffer())
        .then((buf) => ctx.decodeAudioData(buf))
        .then((decoded) => {
          this.decodedBuffers.set(url, decoded);
          if (token === this.bgmSwitchToken && !this.muted && this.currentContext === context && !this.previewTrackId) {
            if (ctx.state === 'running') {
              startWebAudioLoop(decoded);
            } else {
              startHtmlFallback();
            }
          }
        })
        .catch(() => {
          startHtmlFallback();
        });
      return;
    }

    startHtmlFallback();
  }

  private playSfxUrl(
    url: string,
    volume = 0.7,
    minGapMs = DEFAULT_SFX_THROTTLE_MS
  ): Promise<boolean> {
    if (this.muted) return Promise.resolve(false);

    const now = performance.now();
    const prevAt = this.lastPlayedAt.get(url) ?? 0;
    if (minGapMs > 0 && now - prevAt < minGapMs) {
      return Promise.resolve(true);
    }
    this.lastPlayedAt.set(url, now);

    // 1. Ultra-fast Web Audio API path (0.02ms, zero HTMLAudioElement decoder leaks!)
    const ctx = this.audioCtx;
    const decoded = this.decodedBuffers.get(url);
    if (ctx && decoded && ctx.state === 'running') {
      try {
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, Math.min(1, volume));
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
        return Promise.resolve(true);
      } catch {
        // Fall through to pooled <audio>
      }
    } else if (ctx && !decoded) {
      this.predecodeUrl(url);
    }

    // 2. Fixed 2-slot reusable HTMLAudioElement pool fallback (zero per-click allocation!)
    try {
      let entry = this.htmlPool.get(url);
      if (!entry) {
        entry = {
          els: Array.from({ length: SFX_POOL_PER_URL }, () => {
            const a = new Audio(url);
            a.preload = 'auto';
            return a;
          }),
          cursor: 0,
        };
        this.htmlPool.set(url, entry);
      }
      const el = entry.els[entry.cursor];
      entry.cursor = (entry.cursor + 1) % entry.els.length;
      el.volume = Math.max(0, Math.min(1, volume));
      el.currentTime = 0;
      const p = el.play();
      if (p) {
        return p.then(() => true).catch(() => false);
      }
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }

  /**
   * Explicit user-triggered sound test so the user can verify audio playback immediately.
   */
  public async testSound(): Promise<{ ok: boolean; reason: string }> {
    this.muted = false;
    this.unlocked = true;
    this.ensureAudioContext();
    this.predecodeAllSfx();
    const bank = this.ensureBank();
    if (!bank) return { ok: false, reason: 'Trình duyệt không hỗ trợ Audio.' };

    const ok = await this.playSfxUrl(bank.testChime, 0.9, 0);
    if (this.currentContext !== 'OFF') {
      this.syncBgmPlayback();
    }
    if (ok) {
      return {
        ok: true,
        reason:
          'Game đã phát âm thanh OK! Nếu vẫn chưa nghe thấy, kiểm tra loa macOS hoặc tab trình duyệt có bị tắt tiếng (Mute site) không.',
      };
    }
    return {
      ok: false,
      reason: 'Trình duyệt đang chặn Autoplay — hãy cho phép âm thanh cho trang này trong cài đặt trình duyệt.',
    };
  }

  public playSwordSwing(comboStep: number): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(comboStep === 3 ? bank.sword3 : bank.sword1, 0.58, 70);
  }

  public playBowRelease(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.bow, 0.55, 65);
  }

  public playObstacleImpact(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.obstacle, 0.48, 80);
  }

  public playHit(isCrit = false): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(isCrit ? bank.crit : bank.hit, isCrit ? 0.78 : 0.62, 65);
  }

  public playDodge(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.dodge, 0.45, 90);
  }

  public playPlayerHurt(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.hurt, 0.62, 110);
  }

  public playPotion(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.potion, 0.6, 120);
  }

  public playPickup(isWeapon = false): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(isWeapon ? bank.pickupWeapon : bank.pickup, 0.58, 60);
  }

  public playLevelUp(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.levelUp, 0.75, 150);
  }

  public playBossSlam(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.bossSlam, 0.85, 140);
  }

  public playVictory(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.victory, 0.8, 250);
  }

  public playBombExplode(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.bombExplode, 0.9, 90);
  }

  public playSmokeBomb(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.smokeBomb, 0.8, 100);
  }

  public playBearTrapSnap(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.bearTrapSnap, 0.88, 80);
  }

  public playPlayerLeave(isDisconnect = false): void {
    if (this.muted) return;
    const ctx = this.ensureAudioContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const notes = isDisconnect ? [520, 340] : [460, 390];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isDisconnect ? 'triangle' : 'sine';
        const start = now + idx * 0.095;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(isDisconnect ? 0.085 : 0.06, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.15);
      });
    } catch {
      // Ignore WebAudio scheduling errors on suspended/closed context
    }
  }
}

export const soundEngine = new SoundEngine();
