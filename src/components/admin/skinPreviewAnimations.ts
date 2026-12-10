import * as THREE from 'three';
import type { AssetBehaviorType } from '../../../shared/mapAssetTypes.mjs';
import type { CreatureArchetype, CreatureCategory } from '../../../shared/creatureAssetTypes.mjs';

export interface ProceduralPreviewAnimDef {
  id: string;
  label: string;
  desc: string;
}

export interface NodePoseSnapshot {
  obj: THREE.Object3D;
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface ScenePoseSnapshot {
  root: NodePoseSnapshot;
  nodes: NodePoseSnapshot[];
  byName: Map<string, NodePoseSnapshot>;
}

const PLAYER_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'PLAYER_IDLE', label: 'Đứng yên / Thở nhẹ', desc: 'Tư thế chờ & đung đưa nhẹ' },
  { id: 'PLAYER_STEALTH_CROUCH', label: 'Ẩn thân (Cúi rình)', desc: 'Dáng cúi thấp & lén di chuyển trong bụi rậm' },
  { id: 'PLAYER_RUN', label: 'Chạy bộ', desc: 'Vung tay chân nhịp chạy chuẩn' },
  { id: 'PLAYER_ATTACK_1', label: 'Chém Combo 1', desc: 'Nhát chém ngang phải → trái' },
  { id: 'PLAYER_ATTACK_2', label: 'Chém Combo 2', desc: 'Nhát chém ngược trái → phải' },
  { id: 'PLAYER_ATTACK_3', label: 'Chém Kết Liễu (Combo 3)', desc: 'Đòn chém bổ mạnh toàn thân' },
  { id: 'PLAYER_BOW_AIM', label: 'Giương Cung', desc: 'Nâng tay ngắm bắn cung' },
  { id: 'PLAYER_DODGE', label: 'Lộn Nhào Né Đòn', desc: 'Lộn 360° về phía trước' },
  { id: 'PLAYER_SWIM', label: 'Bơi Dưới Nước', desc: 'Quạt tay chân khi bơi hồ/sông' },
  { id: 'PLAYER_CHEER_LIFT', label: 'Dang / Nâng Tay (Hồi máu)', desc: 'Tư thế đón năng lượng hồi phục' },
  { id: 'PLAYER_LEAP', label: 'Bật Nhảy (Bệ Lò Xo)', desc: 'Bật vọt lên không + vung 2 tay' },
  { id: 'PLAYER_HARVEST_SWING', label: 'Vung Tay Thu Hoạch', desc: 'Động tác thu hoạch mỏ tài nguyên' },
  { id: 'PLAYER_FLINCH', label: 'Giật Mình / Trúng Bẫy', desc: 'Phản ứng giật lùi khi trúng sát thương' },
  { id: 'PLAYER_DEAD', label: 'Ngã Gục / Gục Ngã', desc: 'Tư thế nằm gục chờ hồi sinh' },
];

const WOLF_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'WOLF_IDLE', label: 'Đứng Canh / Vẫy Đuôi', desc: 'Thở nhẹ và vẫy đuôi' },
  { id: 'WOLF_RUN', label: 'Chạy Đuổi Mồi', desc: 'Nhịp 4 chân chạy tốc độ cao' },
  { id: 'WOLF_WINDUP', label: 'Thu Mình Chuẩn Bị Vồ', desc: 'Hạ thân lấy đà tấn công' },
  { id: 'WOLF_LUNGE', label: 'Vồ Tấn Công', desc: 'Phóng người vồ về trước' },
];

const SLIME_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'SLIME_IDLE', label: 'Nhún Nhẩy Tại Chỗ', desc: 'Nén dãn nhịp thở Slime' },
  { id: 'SLIME_HOP', label: 'Nhảy Bật Đuổi Theo', desc: 'Bật nhảy liên tiếp' },
  { id: 'SLIME_SQUASH', label: 'Đập Nén Tấn Công', desc: 'Nén mạnh rồi bung lên' },
];

const WISP_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'WISP_FLOAT', label: 'Bay Lơ Lửng + Xoay Đá', desc: 'Lơ lửng và xoay vòng đá Wisp_Rocks' },
  { id: 'WISP_CHARGE', label: 'Tích Năng Lượng Bắn', desc: 'Xoay nhanh và rung nhẹ' },
];

const BOSS_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'BOSS_IDLE', label: 'Thở Nặng / Uy Nghi', desc: 'Hô hấp và đung đưa 2 cánh tay' },
  { id: 'BOSS_WALK', label: 'Bước Nặng Nề', desc: 'Dáng đi nặng của Cổ Thụ Vương' },
  { id: 'BOSS_SLAM', label: 'Đập Đất Song Thủ', desc: 'Giơ cao 2 tay Boss_Arm_L/R đập xuống' },
  { id: 'BOSS_SWEEP', label: 'Vung Tay Quét Ngang', desc: 'Xoay thân quét diện rộng' },
];

const TORCH_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'TORCH_FLICKER', label: 'Ngọn Lửa Lập Lòe', desc: 'Co giãn và xoay node Flame' },
];

const PORTAL_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'PORTAL_SPIN', label: 'Xoáy Cổng Dịch Chuyển', desc: 'Xoay Portal_Ring & Portal_Vortex' },
];

const WIND_SHRINE_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'WIND_IDLE', label: 'Xoay Vòng Gió', desc: 'Xoay Wind_Ring_1/2 & Wind_FootRings' },
  { id: 'WIND_BURST', label: 'Kích Hoạt Tăng Tốc', desc: 'Tăng tốc xoay + bung nhịp gió' },
];

const TRAP_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'TRAP_OPEN', label: 'Mở Chờ Sập', desc: 'Trạng thái bẫy đang mở' },
  { id: 'TRAP_SNAP', label: 'Đập Sập Hàm Bẫy', desc: 'Đóng mở hàm Jaw_L / Jaw_R' },
];

const FOLIAGE_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'FOLIAGE_SWAY', label: 'Đung Đưa Theo Gió', desc: 'Hiệu ứng gió nhẹ cho cây & bụi rậm' },
];

const GENERIC_PROP_ANIMS: ProceduralPreviewAnimDef[] = [
  { id: 'PROP_BREATHE', label: 'Thở Nhẹ / Phát Sáng', desc: 'Co giãn nhẹ tạo sức sống cho công trình' },
  { id: 'PROP_HOVER', label: 'Lơ Lửng Nhẹ', desc: 'Nhấp nhô theo trục Y' },
  { id: 'PROP_TRIGGER_BOUNCE', label: 'Nảy Kích Hoạt (Bounce)', desc: 'Squash & Stretch khi tương tác' },
  { id: 'PROP_HARVEST_SHAKE', label: 'Rung Lắc Thu Hoạch', desc: 'Rung ngang khi bấm [E] thu hoạch' },
];

export function getProceduralAnimationsForSkin(
  assetKey: string,
  nodeNames: string[] = []
): ProceduralPreviewAnimDef[] {
  const hasNode = (name: string) => nodeNames.includes(name);

  if (assetKey === 'player') return PLAYER_ANIMS;
  if (assetKey === 'enemy_wolf') return WOLF_ANIMS;
  if (assetKey === 'enemy_slime') return SLIME_ANIMS;
  if (assetKey === 'enemy_wisp') return WISP_ANIMS;
  if (assetKey === 'boss_guardian') return BOSS_ANIMS;
  if (assetKey === 'torch' || hasNode('Flame')) return [...TORCH_ANIMS, ...GENERIC_PROP_ANIMS.slice(0, 2)];
  if (assetKey === 'teleport_portal' || hasNode('Portal_Ring')) return [...PORTAL_ANIMS, ...GENERIC_PROP_ANIMS.slice(0, 2)];
  if (assetKey === 'wind_shrine' || hasNode('Wind_Ring_1')) return [...WIND_SHRINE_ANIMS, ...GENERIC_PROP_ANIMS.slice(2)];
  if (assetKey === 'bear_trap' || hasNode('Jaw_L')) return TRAP_ANIMS;
  if (
    assetKey === 'prop_pine_tree' ||
    assetKey === 'prop_oak_tree' ||
    assetKey === 'prop_flower_bush' ||
    assetKey === 'stealth_bush'
  ) {
    return [...FOLIAGE_ANIMS, GENERIC_PROP_ANIMS[2]];
  }
  return GENERIC_PROP_ANIMS;
}

export function getProceduralAnimationsForMapAsset(
  behaviorType: AssetBehaviorType,
  nodeNames: string[] = []
): ProceduralPreviewAnimDef[] {
  const hasNode = (name: string) => nodeNames.includes(name);
  const out: ProceduralPreviewAnimDef[] = [];
  const pushUnique = (list: ProceduralPreviewAnimDef[]) => {
    for (const item of list) {
      if (!out.some((x) => x.id === item.id)) out.push(item);
    }
  };

  if (hasNode('Flame') || behaviorType === 'LIGHT_BEACON') pushUnique(TORCH_ANIMS);
  if (hasNode('Portal_Ring') || behaviorType === 'PORTAL_WAYPOINT') pushUnique(PORTAL_ANIMS);
  if (hasNode('Wind_Ring_1') || behaviorType === 'SPEED_BOOST') pushUnique(WIND_SHRINE_ANIMS);
  if (hasNode('Jaw_L')) pushUnique(TRAP_ANIMS);
  if (behaviorType === 'DECORATIVE_SOLID' || behaviorType === 'STEALTH_HIDE') pushUnique(FOLIAGE_ANIMS);

  if (behaviorType === 'HEAL_REST' || behaviorType === 'SHOP_FORGE') {
    pushUnique([GENERIC_PROP_ANIMS[0], GENERIC_PROP_ANIMS[1], GENERIC_PROP_ANIMS[2]]);
  } else if (behaviorType === 'RESOURCE_NODE') {
    pushUnique([GENERIC_PROP_ANIMS[3], GENERIC_PROP_ANIMS[2], GENERIC_PROP_ANIMS[0]]);
  } else if (behaviorType === 'BOUNCE_PAD' || behaviorType === 'DAMAGE_HAZARD' || behaviorType === 'EXPLOSIVE_BARREL') {
    pushUnique([GENERIC_PROP_ANIMS[2], GENERIC_PROP_ANIMS[3], GENERIC_PROP_ANIMS[1]]);
  } else {
    pushUnique(GENERIC_PROP_ANIMS);
  }
  return out;
}

export function getProceduralAnimationsForCreature(
  category: CreatureCategory,
  archetype: CreatureArchetype,
  nodeNames: string[] = []
): ProceduralPreviewAnimDef[] {
  const hasNode = (name: string) => nodeNames.includes(name);
  const out: ProceduralPreviewAnimDef[] = [];
  const pushUnique = (list: ProceduralPreviewAnimDef[]) => {
    for (const item of list) {
      if (!out.some((x) => x.id === item.id)) out.push(item);
    }
  };

  if (category === 'BOSS' || hasNode('Boss_Arm_L') || hasNode('Boss_Arm_R')) {
    pushUnique(BOSS_ANIMS);
  }
  if (archetype === 'ASSASSIN_LUNGER' || hasNode('Wolf_Body') || hasNode('Wolf_Leg_FL')) {
    pushUnique(WOLF_ANIMS);
  }
  if (archetype === 'RANGED_CASTER' || archetype === 'BOSS_CASTER' || hasNode('Wisp_Rocks')) {
    pushUnique(WISP_ANIMS);
  }
  if (archetype === 'MELEE_SWARM' || archetype === 'MELEE_BRUISER' || archetype === 'BOSS_SUMMONER') {
    pushUnique(SLIME_ANIMS);
  }
  if (out.length === 0) {
    pushUnique(SLIME_ANIMS);
  }
  pushUnique([GENERIC_PROP_ANIMS[0], GENERIC_PROP_ANIMS[1]]);
  return out;
}

export function snapshotInitialPose(scene: THREE.Object3D): ScenePoseSnapshot {
  const nodes: NodePoseSnapshot[] = [];
  const byName = new Map<string, NodePoseSnapshot>();
  const makeSnap = (obj: THREE.Object3D): NodePoseSnapshot => ({
    obj,
    px: obj.position.x,
    py: obj.position.y,
    pz: obj.position.z,
    rx: obj.rotation.x,
    ry: obj.rotation.y,
    rz: obj.rotation.z,
    sx: obj.scale.x,
    sy: obj.scale.y,
    sz: obj.scale.z,
  });

  const root = makeSnap(scene);
  scene.traverse((obj) => {
    if (obj === scene) return;
    const snap = makeSnap(obj);
    nodes.push(snap);
    if (obj.name && !byName.has(obj.name)) {
      byName.set(obj.name, snap);
    }
  });
  return { root, nodes, byName };
}

export function restoreInitialPose(snapshot: ScenePoseSnapshot | null): void {
  if (!snapshot) return;
  const r = snapshot.root;
  r.obj.position.set(r.px, r.py, r.pz);
  r.obj.rotation.set(r.rx, r.ry, r.rz);
  r.obj.scale.set(r.sx, r.sy, r.sz);
  for (let i = 0; i < snapshot.nodes.length; i++) {
    const n = snapshot.nodes[i];
    n.obj.position.set(n.px, n.py, n.pz);
    n.obj.rotation.set(n.rx, n.ry, n.rz);
    n.obj.scale.set(n.sx, n.sy, n.sz);
  }
}

/**
 * Zero-allocation procedural preview animator for Admin 3D model inspection.
 */
export function applyProceduralSkinPreview(
  snapshot: ScenePoseSnapshot,
  animId: string,
  t: number,
  _dt: number
): void {
  const root = snapshot.root;
  const get = (name: string) => snapshot.byName.get(name) ?? null;

  // Player animations
  if (animId.startsWith('PLAYER_')) {
    const body = get('Body');
    const head = get('Head');
    const armL = get('Arm_L');
    const armR = get('Arm_R');
    const legL = get('Leg_L');
    const legR = get('Leg_R');

    if (animId === 'PLAYER_IDLE') {
      const sway = Math.sin(t * 2.4) * 0.05;
      if (body) body.obj.position.y = body.py + Math.sin(t * 2.4) * 0.025;
      if (armL) armL.obj.rotation.z = armL.rz + 0.06 + sway;
      if (armR) armR.obj.rotation.z = armR.rz - 0.06 - sway;
      if (head) head.obj.rotation.x = head.rx + Math.sin(t * 1.5) * 0.03;
    } else if (animId === 'PLAYER_STEALTH_CROUCH') {
      const sway = Math.sin(t * 2.4);
      if (body) {
        body.obj.position.y = body.py - 0.08 + Math.sin(t * 2.8) * 0.015;
        body.obj.rotation.x = body.rx + 0.16;
        body.obj.rotation.y = body.ry + sway * 0.05;
      }
      if (head) {
        head.obj.rotation.x = head.rx - 0.1;
        head.obj.rotation.y = head.ry + Math.sin(t * 1.4) * 0.14;
      }
      if (armL) {
        armL.obj.rotation.x = armL.rx - 0.2 + sway * 0.06;
        armL.obj.rotation.z = armL.rz - 0.06;
      }
      if (armR) {
        armR.obj.rotation.x = armR.rx - 0.2 - sway * 0.06;
        armR.obj.rotation.z = armR.rz + 0.06;
      }
      if (legL) legL.obj.rotation.x = legL.rx - 0.22;
      if (legR) legR.obj.rotation.x = legR.rx + 0.16;
    } else if (animId === 'PLAYER_RUN') {
      const ph = t * 11.0;
      const swing = Math.sin(ph);
      if (body) {
        body.obj.position.y = body.py + Math.abs(Math.sin(ph)) * 0.075;
        body.obj.rotation.x = body.rx + 0.14;
        body.obj.rotation.y = body.ry + swing * 0.08;
      }
      if (legL) legL.obj.rotation.x = legL.rx + swing * 0.72;
      if (legR) legR.obj.rotation.x = legR.rx - swing * 0.72;
      if (armL) armL.obj.rotation.x = armL.rx - swing * 0.65;
      if (armR) armR.obj.rotation.x = armR.rx + swing * 0.65;
    } else if (animId === 'PLAYER_ATTACK_1' || animId === 'PLAYER_ATTACK_2' || animId === 'PLAYER_ATTACK_3') {
      const p = (t * 1.65) % 1;
      const swing = Math.sin(p * Math.PI);
      const dir = animId === 'PLAYER_ATTACK_2' ? -1 : 1;
      const isFin = animId === 'PLAYER_ATTACK_3';
      if (body) {
        body.obj.rotation.y = body.ry + (isFin ? Math.sin(p * Math.PI * 2) * 0.35 : (p - 0.5) * 0.85 * dir);
        body.obj.rotation.x = body.rx + (isFin ? swing * 0.32 : swing * 0.14);
      }
      if (armR) {
        armR.obj.rotation.x = armR.rx - (isFin ? 2.1 * swing : 1.35 * swing);
        armR.obj.rotation.y = armR.ry + (p - 0.5) * 1.6 * dir;
        armR.obj.rotation.z = armR.rz - 0.35 * swing;
      }
      if (armL) {
        armL.obj.rotation.x = armL.rx + 0.35 * swing;
        armL.obj.rotation.z = armL.rz + 0.3 * swing;
      }
      if (legL) legL.obj.rotation.x = legL.rx - 0.26 * swing;
      if (legR) legR.obj.rotation.x = legR.rx + 0.28 * swing;
    } else if (animId === 'PLAYER_BOW_AIM') {
      const draw = 0.5 + 0.5 * Math.sin(t * 2.5);
      if (body) body.obj.rotation.y = body.ry - 0.38;
      if (armR) {
        armR.obj.rotation.x = armR.rx - 1.48;
        armR.obj.rotation.y = armR.ry + 0.25;
      }
      if (armL) {
        armL.obj.rotation.x = armL.rx - 1.25;
        armL.obj.rotation.z = armL.rz + 0.15 + draw * 0.25;
      }
      if (head) head.obj.rotation.y = head.ry + 0.32;
      if (legL) legL.obj.rotation.x = legL.rx - 0.22;
      if (legR) legR.obj.rotation.x = legR.rx + 0.24;
    } else if (animId === 'PLAYER_DODGE') {
      const p = (t * 1.55) % 1;
      if (body) {
        body.obj.rotation.x = body.rx + p * Math.PI * 2;
        body.obj.position.y = body.py + Math.sin(p * Math.PI) * 0.28;
      }
      if (armL) armL.obj.rotation.x = armL.rx - 0.85;
      if (armR) armR.obj.rotation.x = armR.rx - 0.85;
      if (legL) legL.obj.rotation.x = legL.rx - 0.58;
      if (legR) legR.obj.rotation.x = legR.rx - 0.42;
    } else if (animId === 'PLAYER_SWIM') {
      const ph = t * 7.5;
      if (body) {
        body.obj.rotation.x = body.rx + 0.55;
        body.obj.position.y = body.py - 0.15 + Math.sin(t * 3.2) * 0.06;
      }
      if (armL) {
        armL.obj.rotation.x = armL.rx - 1.2 + Math.sin(ph) * 0.65;
        armL.obj.rotation.z = armL.rz + 0.35 + Math.cos(ph) * 0.35;
      }
      if (armR) {
        armR.obj.rotation.x = armR.rx - 1.2 - Math.sin(ph) * 0.65;
        armR.obj.rotation.z = armR.rz - 0.35 - Math.cos(ph) * 0.35;
      }
      if (legL) legL.obj.rotation.x = legL.rx + Math.sin(ph * 1.4) * 0.45;
      if (legR) legR.obj.rotation.x = legR.rx - Math.sin(ph * 1.4) * 0.45;
    } else if (animId === 'PLAYER_CHEER_LIFT') {
      const env = 0.5 + 0.5 * Math.sin(t * 2.8);
      if (body) body.obj.position.y = body.py + env * 0.14;
      if (armL) {
        armL.obj.rotation.z = armL.rz + 0.25 + env * 0.65;
        armL.obj.rotation.x = armL.rx - env * 0.35;
      }
      if (armR) {
        armR.obj.rotation.z = armR.rz - 0.25 - env * 0.65;
        armR.obj.rotation.x = armR.rx - env * 0.35;
      }
      if (head) head.obj.rotation.x = head.rx - env * 0.12;
      if (legL) legL.obj.rotation.x = legL.rx - env * 0.2;
      if (legR) legR.obj.rotation.x = legR.rx + env * 0.16;
    } else if (animId === 'PLAYER_LEAP') {
      const p = (t * 1.25) % 1;
      const env = Math.sin(p * Math.PI);
      if (body) {
        body.obj.position.y = body.py + env * 0.52;
        body.obj.rotation.x = body.rx - env * 0.22;
      }
      if (armL) armL.obj.rotation.x = armL.rx - env * 1.35;
      if (armR) armR.obj.rotation.x = armR.rx - env * 1.35;
      if (legL) legL.obj.rotation.x = legL.rx - env * 0.55;
      if (legR) legR.obj.rotation.x = legR.rx + env * 0.35;
    } else if (animId === 'PLAYER_HARVEST_SWING') {
      const p = (t * 1.4) % 1;
      const swing = Math.sin(Math.min(1, p * 1.6) * Math.PI);
      if (armR) {
        armR.obj.rotation.x = armR.rx - swing * 1.25;
        armR.obj.rotation.z = armR.rz - swing * 0.38;
      }
      if (body) body.obj.rotation.y = body.ry + swing * 0.26;
      if (legL) legL.obj.rotation.x = legL.rx - swing * 0.22;
      if (legR) legR.obj.rotation.x = legR.rx + swing * 0.22;
    } else if (animId === 'PLAYER_FLINCH') {
      const p = (t * 1.8) % 1;
      const flinch = Math.sin(Math.min(1, p * 2.0) * Math.PI);
      if (body) {
        body.obj.rotation.x = body.rx - flinch * 0.28;
        body.obj.rotation.z = body.rz + flinch * 0.16;
      }
      if (armL) armL.obj.rotation.z = armL.rz + flinch * 0.35;
      if (armR) armR.obj.rotation.z = armR.rz - flinch * 0.35;
      if (legL) legL.obj.rotation.x = legL.rx - flinch * 0.32;
      if (legR) legR.obj.rotation.x = legR.rx + flinch * 0.18;
    } else if (animId === 'PLAYER_DEAD') {
      if (body) {
        body.obj.position.y = 0.22;
        body.obj.rotation.z = Math.PI / 2;
      }
      if (armL) armL.obj.rotation.z = armL.rz + 0.35;
      if (armR) armR.obj.rotation.z = armR.rz - 0.35;
      if (legL) legL.obj.rotation.x = legL.rx + 0.12;
      if (legR) legR.obj.rotation.x = legR.rx - 0.18;
    }
    return;
  }

  // Wolf animations
  if (animId.startsWith('WOLF_')) {
    const body = get('Wolf_Body');
    const head = get('Wolf_Head');
    const tail = get('Wolf_Tail');
    const legFL = get('Wolf_Leg_FL');
    const legFR = get('Wolf_Leg_FR');
    const legBL = get('Wolf_Leg_BL');
    const legBR = get('Wolf_Leg_BR');

    if (animId === 'WOLF_IDLE') {
      if (body) body.obj.position.y = body.py + Math.sin(t * 2.4) * 0.02;
      if (head) head.obj.rotation.x = head.rx + Math.sin(t * 1.9) * 0.05;
      if (tail) tail.obj.rotation.y = tail.ry + Math.sin(t * 5.2) * 0.28;
    } else if (animId === 'WOLF_RUN') {
      const ph = t * 12.0;
      const frontA = Math.sin(ph) * 0.65;
      const frontB = Math.sin(ph + 0.55) * 0.65;
      const backA = Math.sin(ph + Math.PI) * 0.65;
      const backB = Math.sin(ph + Math.PI + 0.55) * 0.65;
      if (legFL) legFL.obj.rotation.x = legFL.rx + frontA;
      if (legFR) legFR.obj.rotation.x = legFR.rx + frontB;
      if (legBL) legBL.obj.rotation.x = legBL.rx + backB;
      if (legBR) legBR.obj.rotation.x = legBR.rx + backA;
      if (body) {
        body.obj.position.y = body.py + Math.abs(Math.sin(ph)) * 0.09;
        body.obj.rotation.x = body.rx + Math.cos(ph) * 0.09;
      }
      if (tail) tail.obj.rotation.y = tail.ry + Math.sin(ph) * 0.25;
    } else if (animId === 'WOLF_WINDUP') {
      if (body) {
        body.obj.position.y = body.py - 0.12;
        body.obj.rotation.x = body.rx - 0.24;
      }
      if (head) head.obj.rotation.x = head.rx + 0.28;
      if (tail) tail.obj.rotation.x = tail.rx + 0.35;
      if (legFL) legFL.obj.rotation.x = legFL.rx - 0.45;
      if (legFR) legFR.obj.rotation.x = legFR.rx - 0.45;
      if (legBL) legBL.obj.rotation.x = legBL.rx + 0.55;
      if (legBR) legBR.obj.rotation.x = legBR.rx + 0.55;
    } else if (animId === 'WOLF_LUNGE') {
      const p = (t * 1.5) % 1;
      const env = Math.sin(p * Math.PI);
      if (body) {
        body.obj.position.y = body.py + env * 0.22;
        body.obj.rotation.x = body.rx + env * 0.28;
      }
      if (head) head.obj.rotation.x = head.rx - env * 0.22;
      if (legFL) legFL.obj.rotation.x = legFL.rx - env * 1.05;
      if (legFR) legFR.obj.rotation.x = legFR.rx - env * 0.95;
      if (legBL) legBL.obj.rotation.x = legBL.rx + env * 0.92;
      if (legBR) legBR.obj.rotation.x = legBR.rx + env * 0.85;
    }
    return;
  }

  // Slime animations
  if (animId === 'SLIME_IDLE') {
    const s = Math.sin(t * 3.8) * 0.09;
    root.obj.scale.set(root.sx * (1 + s), root.sy * (1 - s), root.sz * (1 + s));
    return;
  }
  if (animId === 'SLIME_HOP') {
    const p = (t * 2.0) % 1;
    const h = Math.sin(p * Math.PI);
    root.obj.position.y = root.py + h * 0.55;
    root.obj.scale.set(root.sx * (1 - h * 0.14), root.sy * (1 + h * 0.24), root.sz * (1 - h * 0.14));
    return;
  }
  if (animId === 'SLIME_SQUASH') {
    const p = (t * 1.8) % 1;
    const sq = Math.sin(p * Math.PI * 2);
    root.obj.scale.set(root.sx * (1 + sq * 0.26), root.sy * (1 - sq * 0.32), root.sz * (1 + sq * 0.26));
    return;
  }

  // Wisp animations
  if (animId === 'WISP_FLOAT' || animId === 'WISP_CHARGE') {
    const fast = animId === 'WISP_CHARGE';
    root.obj.position.y = root.py + 0.15 + Math.sin(t * (fast ? 9 : 3.2)) * (fast ? 0.08 : 0.14);
    const rocks = get('Wisp_Rocks');
    if (rocks) {
      rocks.obj.rotation.y = rocks.ry + t * (fast ? 6.5 : 2.0);
      rocks.obj.rotation.x = rocks.rx + Math.sin(t * 2.2) * 0.2;
    }
    return;
  }

  // Boss Guardian animations
  if (animId.startsWith('BOSS_')) {
    const armL = get('Boss_Arm_L');
    const armR = get('Boss_Arm_R');
    if (animId === 'BOSS_IDLE') {
      const b = Math.sin(t * 2.0) * 0.04;
      root.obj.scale.set(root.sx * (1 + b * 0.4), root.sy * (1 + b), root.sz * (1 + b * 0.4));
      if (armL) armL.obj.rotation.z = armL.rz + Math.sin(t * 2.0) * 0.12;
      if (armR) armR.obj.rotation.z = armR.rz - Math.sin(t * 2.0) * 0.12;
    } else if (animId === 'BOSS_WALK') {
      const ph = t * 4.2;
      root.obj.position.y = root.py + Math.abs(Math.sin(ph)) * 0.12;
      root.obj.rotation.z = root.rz + Math.sin(ph) * 0.06;
      if (armL) armL.obj.rotation.x = armL.rx + Math.sin(ph) * 0.45;
      if (armR) armR.obj.rotation.x = armR.rx - Math.sin(ph) * 0.45;
    } else if (animId === 'BOSS_SLAM') {
      const p = (t * 0.9) % 1;
      const raise = p < 0.6 ? p / 0.6 : Math.max(0, 1 - (p - 0.6) / 0.18);
      const slam = p >= 0.6 && p < 0.82 ? Math.sin(((p - 0.6) / 0.22) * Math.PI) : 0;
      if (armL) armL.obj.rotation.x = armL.rx - raise * 2.2 + slam * 0.85;
      if (armR) armR.obj.rotation.x = armR.rx - raise * 2.2 + slam * 0.85;
      root.obj.rotation.x = root.rx - raise * 0.18 + slam * 0.26;
    } else if (animId === 'BOSS_SWEEP') {
      const sw = Math.sin(t * 3.0);
      root.obj.rotation.y = root.ry + sw * 0.65;
      if (armL) armL.obj.rotation.z = armL.rz + 0.55 + sw * 0.4;
      if (armR) armR.obj.rotation.z = armR.rz - 0.55 + sw * 0.4;
    }
    return;
  }

  // Torch / Flame
  if (animId === 'TORCH_FLICKER') {
    const flame = get('Flame');
    if (flame) {
      const fy = 1 + Math.sin(t * 16.5) * 0.18 + Math.cos(t * 24) * 0.08;
      const fxz = 1 + Math.cos(t * 14) * 0.11;
      flame.obj.scale.set(flame.sx * fxz, flame.sy * fy, flame.sz * fxz);
      flame.obj.rotation.y = flame.ry + t * 2.6;
    } else {
      const fy = 1 + Math.sin(t * 10) * 0.05;
      root.obj.scale.set(root.sx, root.sy * fy, root.sz);
    }
    return;
  }

  // Teleport Portal
  if (animId === 'PORTAL_SPIN') {
    const ring = get('Portal_Ring');
    const vortex = get('Portal_Vortex');
    if (ring) ring.obj.rotation.z = ring.rz + t * 1.4;
    if (vortex) {
      vortex.obj.rotation.z = vortex.rz - t * 2.8;
      const s = 1 + Math.sin(t * 4) * 0.08;
      vortex.obj.scale.set(vortex.sx * s, vortex.sy * s, vortex.sz);
    }
    if (!ring && !vortex) root.obj.rotation.y = root.ry + t * 1.2;
    return;
  }

  // Wind Shrine
  if (animId === 'WIND_IDLE' || animId === 'WIND_BURST') {
    const mul = animId === 'WIND_BURST' ? 3.2 : 1.0;
    const r1 = get('Wind_Ring_1');
    const r2 = get('Wind_Ring_2');
    const foot = get('Wind_FootRings');
    if (r1) r1.obj.rotation.y = r1.ry + t * 1.8 * mul;
    if (r2) r2.obj.rotation.y = r2.ry - t * 2.4 * mul;
    if (foot) foot.obj.rotation.y = foot.ry + t * 1.2 * mul;
    if (!r1 && !r2) {
      const pulse = 1 + Math.sin(t * 3.5 * mul) * 0.06;
      root.obj.scale.set(root.sx * pulse, root.sy * pulse, root.sz * pulse);
    }
    return;
  }

  // Bear Trap
  if (animId === 'TRAP_OPEN' || animId === 'TRAP_SNAP') {
    const jawL = get('Jaw_L');
    const jawR = get('Jaw_R');
    const snap = animId === 'TRAP_SNAP' ? 0.5 + 0.5 * Math.sin(t * 4.5) : 0;
    if (jawL) jawL.obj.rotation.z = jawL.rz + snap * 1.15;
    if (jawR) jawR.obj.rotation.z = jawR.rz - snap * 1.15;
    return;
  }

  // Foliage Sway
  if (animId === 'FOLIAGE_SWAY') {
    root.obj.rotation.z = root.rz + Math.sin(t * 2.2) * 0.065;
    root.obj.rotation.x = root.rx + Math.cos(t * 1.7) * 0.04;
    return;
  }

  // Generic Props
  if (animId === 'PROP_BREATHE') {
    const s = Math.sin(t * 2.6);
    root.obj.scale.set(root.sx * (1 + s * 0.03), root.sy * (1 + s * 0.05), root.sz * (1 + s * 0.03));
  } else if (animId === 'PROP_HOVER') {
    root.obj.position.y = root.py + Math.sin(t * 2.6) * 0.14;
  } else if (animId === 'PROP_TRIGGER_BOUNCE') {
    const p = (t * 1.35) % 1;
    const damp = Math.exp(-p * 3.4);
    const wave = Math.sin(p * Math.PI * 3.0) * damp;
    root.obj.scale.set(root.sx * (1 + wave * 0.2), root.sy * (1 - wave * 0.18), root.sz * (1 + wave * 0.2));
  } else if (animId === 'PROP_HARVEST_SHAKE') {
    const p = (t * 1.6) % 1;
    const damp = Math.exp(-p * 3.5);
    root.obj.rotation.z = root.rz + Math.sin(p * Math.PI * 6.0) * damp * 0.18;
  }
}
