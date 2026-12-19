/**
 * Zero-allocation mutable input bus for Mobile Virtual Joystick & Action Buttons.
 * Read directly inside Player.tsx useFrame (zero React re-renders per frame).
 */
export const mobileInput = {
  /** Horizontal joystick axis: -1 (left) .. +1 (right) */
  moveX: 0,
  /** Vertical joystick axis: +1 (up) .. -1 (down), matching KEYS.up/down */
  moveY: 0,
  /** Whether the joystick is currently being held */
  joystickActive: false,
  /** Whether the Mobile Hold-to-Interact/Revive/Open Airdrop button is currently held */
  holdingInteract: false,
  /** Whether the Mobile Sprint button is active */
  sprinting: false,

  /** Hold-to-Aim state from Mobile Attack / Bow / Skill buttons */
  aimActive: false,
  aimKind: 'MELEE' as 'MELEE' | 'BOW' | 'ART' | 'SKILL',
  aimSkillSlot: 0,
  aimHasDir: false,
  aimYaw: Math.PI,

  // Action handlers registered by Player.tsx on mount (accept optional aimed yaw on release!)
  triggerMelee: null as ((overrideYaw?: number) => void) | null,
  triggerBow: null as ((overrideYaw?: number) => void) | null,
  triggerDodge: null as (() => void) | null,
  triggerInteract: null as (() => void) | null,
  triggerWeaponArt: null as ((overrideYaw?: number) => void) | null,
  triggerCharacterSkill: null as ((slotIndex: number, overrideYaw?: number) => void) | null,
  triggerTactical: null as (() => void) | null,
  triggerTorch: null as (() => void) | null,
  triggerStaminaItem: null as (() => void) | null,
};

export function resetMobileJoystick(): void {
  mobileInput.moveX = 0;
  mobileInput.moveY = 0;
  mobileInput.joystickActive = false;
  mobileInput.holdingInteract = false;
  mobileInput.sprinting = false;
  mobileInput.aimActive = false;
  mobileInput.aimHasDir = false;
}
