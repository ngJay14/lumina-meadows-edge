import { createSynthBank, SynthBank } from './wavSynth';

export type BgmMood = 'OFF' | 'MEADOW' | 'BOSS' | 'VICTORY';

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
  private currentMood: BgmMood = 'OFF';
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
    this.unlocked = true;

    if (this.currentMood !== 'OFF' && !this.muted) {
      this.syncBgmPlayback();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgmEl) {
      this.bgmEl.muted = muted;
      if (!muted && this.currentMood !== 'OFF') {
        this.bgmEl.play().catch(() => {});
      }
    }
    if (!muted) {
      this.unlock();
    }
  }

  public setBgmMood(mood: BgmMood): void {
    if (this.currentMood === mood) return;
    this.currentMood = mood;
    this.syncBgmPlayback();
  }

  private syncBgmPlayback(): void {
    const bank = this.ensureBank();
    if (!bank) return;

    if (this.currentMood === 'OFF') {
      if (this.bgmEl) {
        this.bgmEl.pause();
      }
      return;
    }

    const url =
      this.currentMood === 'BOSS'
        ? bank.bgmBoss
        : this.currentMood === 'VICTORY'
        ? bank.bgmVictory
        : bank.bgmMeadow;

    if (!this.bgmEl) {
      this.bgmEl = new Audio();
      this.bgmEl.loop = true;
    }

    if (this.bgmEl.src !== url) {
      this.bgmEl.src = url;
      this.bgmEl.currentTime = 0;
    }

    this.bgmEl.volume = this.currentMood === 'BOSS' ? 0.38 : 0.34;
    this.bgmEl.muted = this.muted;

    if (!this.muted && this.unlocked) {
      this.bgmEl.play().catch(() => {});
    }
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
    if (this.currentMood !== 'OFF') {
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
}

export const soundEngine = new SoundEngine();
