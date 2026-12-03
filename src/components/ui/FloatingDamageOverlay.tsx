import { memo, useEffect } from 'react';
import { DAMAGE_TEXT_POOL_SIZE, vfxPool } from '../../store/vfxPool';

const SLOT_INDICES = Array.from({ length: DAMAGE_TEXT_POOL_SIZE }, (_, i) => i);

/**
 * Fixed 24-node DOM Pool for floating combat numbers (damage, crits, heals, LEVEL UP).
 * Mounted ONCE at app startup — VfxLayer projects 3D world coords to screen space inside
 * useFrame and mutates transform/opacity directly via refs (ZERO React re-renders & ZERO
 * @react-three/drei <Html> portal mounts during intense combat!).
 */
export const FloatingDamageOverlay = memo(function FloatingDamageOverlay() {
  useEffect(() => {
    return () => {
      for (let i = 0; i < DAMAGE_TEXT_POOL_SIZE; i++) {
        vfxPool.damageDomNodes[i] = null;
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden select-none z-20"
    >
      {SLOT_INDICES.map((idx) => (
        <div
          key={idx}
          ref={(el) => {
            vfxPool.damageDomNodes[idx] = el;
          }}
          style={{
            display: 'none',
            position: 'absolute',
            left: 0,
            top: 0,
            willChange: 'transform, opacity',
            fontWeight: 800,
            whiteSpace: 'nowrap',
            textShadow: '0 2px 4px rgba(0,0,0,0.95)',
          }}
        />
      ))}
    </div>
  );
});
