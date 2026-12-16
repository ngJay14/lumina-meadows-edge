import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';
import { PLAYER_SPAWN } from '../../data/worldLayout';
import { detectTouchDevice } from '../../utils/mobile';

// Module-level pre-allocated scratch objects (zero per-frame GC allocations)
// Mobile uses a ~24% closer isometric offset so player, mobs & props read larger on phone screens.
const DESKTOP_CAMERA_OFFSET = new THREE.Vector3(14.5, 17.5, 14.5);
const MOBILE_CAMERA_OFFSET = new THREE.Vector3(11.0, 13.3, 11.0);
const CAMERA_OFFSET = detectTouchDevice() ? MOBILE_CAMERA_OFFSET : DESKTOP_CAMERA_OFFSET;
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _pointerNdc = new THREE.Vector2(0, 0);
const _raycaster = new THREE.Raycaster();
const _hitPoint = new THREE.Vector3();
const _smoothCamPos = new THREE.Vector3(
  PLAYER_SPAWN[0] + CAMERA_OFFSET.x,
  CAMERA_OFFSET.y,
  PLAYER_SPAWN[2] + CAMERA_OFFSET.z
);
const _smoothLookAt = new THREE.Vector3(PLAYER_SPAWN[0], 0.85, PLAYER_SPAWN[2]);

export function CameraRig() {
  const { camera, gl } = useThree();

  useEffect(() => {
    const dom = gl.domElement;
    const onPointerMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [gl]);

  useFrame((_, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.05);

    let targetCamX: number;
    let targetCamY: number;
    let targetCamZ: number;
    let lookX: number;
    let lookY: number;
    let lookZ: number;

    // Spectator Camera Support: follow chosen living player in Isometric or Over-Shoulder POV mode
    const specTarget =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId
        ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
        : undefined;

    if (specTarget && specTarget.alive) {
      const sp = specTarget.currentPos;
      if (gameRefs.spectatorCameraMode === 'POV') {
        const fwdX = Math.sin(specTarget.currentYaw);
        const fwdZ = Math.cos(specTarget.currentYaw);
        targetCamX = sp.x - fwdX * 6.4;
        targetCamY = 3.85;
        targetCamZ = sp.z - fwdZ * 6.4;
        lookX = sp.x + fwdX * 4.8;
        lookY = 1.25;
        lookZ = sp.z + fwdZ * 4.8;
      } else {
        targetCamX = sp.x + CAMERA_OFFSET.x;
        targetCamY = CAMERA_OFFSET.y;
        targetCamZ = sp.z + CAMERA_OFFSET.z;
        lookX = sp.x;
        lookY = 0.85;
        lookZ = sp.z;
      }
    } else {
      // Track the already-damped visual player position (blended softly toward Tutorial Landmark when guided!)
      const p = gameRefs.playerVisualPosition;
      const tutFocus = gameRefs.tutorialCameraFocusPos;
      if (tutFocus && useGameStore.getState().tutorialMode) {
        const distToFocus = Math.hypot(tutFocus[0] - p.x, tutFocus[2] - p.z);
        // When panning to far landmark (like Boss Shrine), frame it cleanly; for nearby landmarks blend 65%
        const weight = distToFocus > 20 ? 0.96 : 0.68;
        const fx = THREE.MathUtils.lerp(p.x, tutFocus[0], weight);
        const fz = THREE.MathUtils.lerp(p.z, tutFocus[2], weight);
        targetCamX = fx + CAMERA_OFFSET.x;
        targetCamY = CAMERA_OFFSET.y;
        targetCamZ = fz + CAMERA_OFFSET.z;
        lookX = fx;
        lookY = 0.85;
        lookZ = fz;
      } else {
        targetCamX = p.x + CAMERA_OFFSET.x;
        targetCamY = CAMERA_OFFSET.y;
        targetCamZ = p.z + CAMERA_OFFSET.z;
        lookX = p.x;
        lookY = 0.85;
        lookZ = p.z;
      }
    }

    // Frame-rate independent smooth follow (lambda = 6.5)
    _smoothCamPos.x = THREE.MathUtils.damp(_smoothCamPos.x, targetCamX, 6.5, dt);
    _smoothCamPos.y = THREE.MathUtils.damp(_smoothCamPos.y, targetCamY, 6.5, dt);
    _smoothCamPos.z = THREE.MathUtils.damp(_smoothCamPos.z, targetCamZ, 6.5, dt);

    // Smooth lookAt target (lambda = 8.0) so camera pan never snaps abruptly
    _smoothLookAt.x = THREE.MathUtils.damp(_smoothLookAt.x, lookX, 8.0, dt);
    _smoothLookAt.y = THREE.MathUtils.damp(_smoothLookAt.y, lookY, 8.0, dt);
    _smoothLookAt.z = THREE.MathUtils.damp(_smoothLookAt.z, lookZ, 8.0, dt);

    // Apply damped camera shake as an additive offset without polluting _smoothCamPos
    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    const now = performance.now();
    if (now < gameRefs.cameraShakeUntil && gameRefs.cameraShakeIntensity > 0) {
      const remaining = (gameRefs.cameraShakeUntil - now) / 250;
      const amp = gameRefs.cameraShakeIntensity * Math.min(1, remaining);
      shakeX = (Math.random() - 0.5) * amp;
      shakeY = (Math.random() - 0.5) * amp * 0.6;
      shakeZ = (Math.random() - 0.5) * amp;
    } else {
      gameRefs.cameraShakeIntensity = 0;
    }

    camera.position.set(
      _smoothCamPos.x + shakeX,
      _smoothCamPos.y + shakeY,
      _smoothCamPos.z + shakeZ
    );
    camera.lookAt(_smoothLookAt);

    // Raycast mouse onto y = 0 ground plane for crisp isometric aiming (zero allocations)
    _raycaster.setFromCamera(_pointerNdc, camera);
    if (_raycaster.ray.intersectPlane(GROUND_PLANE, _hitPoint)) {
      gameRefs.mouseWorldPos.copy(_hitPoint);
    }
  });

  return null;
}
