import { createSynthBank, SynthBank } from './wavSynth';

export type BgmMood = 'OFF' | 'MEADOW' | 'BOSS' | 'VICTORY';

/**
 * Ultra-reliable HTML5 <audio> sound engine backed by procedurally generated in-memory WAV Blobs.
 * Avoids macOS/Safari/Brave AudioContext suspension & fingerprint-blocker issues completely,
 * and reliably triggers the browser's native tab speaker icon.
 */
class SoundEngine {
  private bank: SynthBank | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  private currentMood: BgmMood = 'OFF';
  private unlockBound = false;
  private unlocked = false;

  public muted = false;

  private ensureBank(): SynthBank | null {
    if (typeof window === 'undefined') return null;
    if (!this.bank) {
      this.bank = createSynthBank();
    }
    return this.bank;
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

  private playSfxUrl(url: string, volume = 0.7): Promise<boolean> {
    if (this.muted) return Promise.resolve(false);
    try {
      const el = new Audio(url);
      el.volume = Math.max(0, Math.min(1, volume));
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
    const bank = this.ensureBank();
    if (!bank) return { ok: false, reason: 'Trình duyệt không hỗ trợ Audio.' };

    const ok = await this.playSfxUrl(bank.testChime, 0.9);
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
    void this.playSfxUrl(comboStep === 3 ? bank.sword3 : bank.sword1, 0.58);
  }

  public playBowRelease(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.bow, 0.55);
  }

  public playObstacleImpact(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.obstacle, 0.48);
  }

  public playHit(isCrit = false): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(isCrit ? bank.crit : bank.hit, isCrit ? 0.78 : 0.62);
  }

  public playDodge(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.dodge, 0.45);
  }

  public playPlayerHurt(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.hurt, 0.62);
  }

  public playPotion(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.potion, 0.6);
  }

  public playPickup(isWeapon = false): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(isWeapon ? bank.pickupWeapon : bank.pickup, 0.58);
  }

  public playLevelUp(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.levelUp, 0.75);
  }

  public playBossSlam(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.bossSlam, 0.85);
  }

  public playVictory(): void {
    const bank = this.ensureBank();
    if (!bank) return;
    void this.playSfxUrl(bank.victory, 0.8);
  }
}

export const soundEngine = new SoundEngine();
