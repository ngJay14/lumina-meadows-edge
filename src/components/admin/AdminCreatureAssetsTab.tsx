import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Copy,
  Crown,
  Download,
  Flame,
  HardDrive,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Skull,
  Sparkles,
  Sword,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  AssetAmbientVfxPreset,
} from '../../../shared/mapAssetTypes.mjs';
import {
  CREATURE_ARCHETYPE_META,
  CREATURE_ARCHETYPES,
  CREATURE_CATEGORIES,
  CREATURE_CATEGORY_META,
  CREATURE_ELEMENT_META,
  CREATURE_ELEMENTS,
  CREATURE_HABITAT_META,
  CREATURE_HABITATS,
  CREATURE_PROJECTILE_KINDS,
  CREATURE_TIER_META,
  CREATURE_TIERS,
  CreatureArchetype,
  CreatureAssetDefinition,
  CreatureCategory,
  CreatureElement,
  CreatureHabitat,
  CreatureProjectileKind,
  CreatureTier,
  CreatureWeaponRarity,
  FALLBACK_PROCEDURAL_RIGS,
  FallbackProceduralRig,
  MAX_CREATURE_GLB_BYTES,
  WEAPON_RARITY_OPTIONS,
} from '../../../shared/creatureAssetTypes.mjs';
import {
  AdminGltfTemplatePresetMeta,
  AdminMapAssetStorageStats,
  deleteAdminCreatureAsset,
  downloadAdminGltfTemplate,
  fetchAdminCreatureAssets,
  getAdminToken,
  saveAdminCreatureAsset,
  uploadAdminCreatureAssetGlb,
} from '../../net/adminClient';
import { applyLiveCreatureAssets } from '../../store/useCreatureAssetStore';
import { fetchAndApplyLiveItemCatalog, useItemAssetStore } from '../../store/useItemAssetStore';
import { ITEM_TYPE_META } from '../../../shared/itemAssetTypes.mjs';
import { applyLiveSkills, fetchAndApplyLiveSkills, useSkillCatalogStore } from '../../store/useSkillCatalogStore';
import {
  SKILL_DELIVERY_META,
  sanitizeBossPhases,
  sanitizeBossSkillSlots,
  sanitizeSkillDefinition,
  sanitizeSkillSlug,
  type BossPhaseConfig,
  type BossSkillDefinition,
  type BossSkillSlot,
} from '../../../shared/bossSkillTypes.mjs';
import {
  extractBossSkillsFromGltf,
  isEmbeddedSkillId,
  mergeEmbeddedSkills,
  rekeyEmbeddedSkills,
  slotFromEmbedded,
  type EmbeddedBossSkill,
} from '../../../shared/bossSkillFromModel.mjs';
import { AdminNumericInput } from './AdminNumericInput';
import { AdminJsonToolkit } from './AdminJsonToolkit';
import { FieldHelpLabel } from './FieldHelpLabel';
import { GlbInspectStats, GlbPreview3D } from './GlbPreview3D';
import { ModelAnimationListPanel, SelectedModelAnimation } from './ModelAnimationListPanel';
import { getProceduralAnimationsForCreature } from './skinPreviewAnimations';
import { BossSkillPreview3D } from './BossSkillPreview3D';
import { EditEmbeddedSkillModal, QuickCreateSkillModal } from './AdminSkillsTab';

const BUILTIN_CREATURE_MODELS = [
  { path: '/models/enemy_slime.glb', label: 'Shadow Slime (enemy_slime.glb)' },
  { path: '/models/enemy_wisp.glb', label: 'Stone Wisp (enemy_wisp.glb)' },
  { path: '/models/enemy_wolf.glb', label: 'Blight Wolf (enemy_wolf.glb)' },
  { path: '/models/boss_guardian.glb', label: 'Ancient Forest Guardian (boss_guardian.glb)' },
  { path: '/models/player_warden.glb', label: 'Humanoid Warden (player_warden.glb)' },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createBlankCreature(category: CreatureCategory = 'MOB'): CreatureAssetDefinition {
  const isBoss = category === 'BOSS';
  const id = `${isBoss ? 'custom_boss' : 'custom_mob'}_${Date.now().toString(36)}`;
  return {
    id,
    slug: id,
    category,
    tier: isBoss ? 'WORLD_BOSS' : 'NORMAL',
    archetype: isBoss ? 'BOSS_GUARDIAN' : 'MELEE_SWARM',
    element: 'NONE',
    name: isBoss ? { vi: 'Boss Mới', en: 'New Boss' } : { vi: 'Quái Mới', en: 'New Monster' },
    title: isBoss ? { vi: 'Thủ Lĩnh Khu Vực', en: 'Region Sovereign' } : { vi: '', en: '' },
    description: {
      vi: isBoss
        ? 'Boss đấu trường tùy chỉnh từ Kho Quái & Boss.'
        : 'Quái vật tùy chỉnh từ Kho Quái & Boss.',
      en: isBoss ? 'Custom arena boss from the Creature Library.' : 'Custom monster from the Creature Library.',
    },
    lore: { vi: '', en: '' },
    tags: isBoss ? ['boss', 'custom'] : ['mob', 'custom'],
    defaultModelPath: isBoss ? '/models/boss_guardian.glb' : '/models/enemy_slime.glb',
    blobSha256: null,
    modelUrl: isBoss ? '/models/boss_guardian.glb' : '/models/enemy_slime.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: {
      defaultScale: 1.0,
      scaleMin: isBoss ? 1.0 : 0.9,
      scaleMax: isBoss ? 1.0 : 1.15,
      offsetY: 0,
      rotationYDeg: 0,
      colliderRadius: isBoss ? 2.1 : 0.75,
      colliderHeight: isBoss ? 4.2 : 1.4,
      hpBarHeightOffset: isBoss ? 4.5 : 1.7,
      tintHex: '',
      emissiveHex: '',
      castShadow: true,
    },
    animation: {
      idleClip: '',
      walkClip: '',
      swimClip: '',
      chaseClip: '',
      telegraphClip: '',
      attackClip: '',
      skill1Clip: '',
      skill2Clip: '',
      hurtClip: '',
      deathClip: '',
      enrageClip: '',
      animSpeed: 1.0,
      crossfadeSec: 0.15,
      hitTriggerMs: isBoss ? 500 : 240,
      fallbackProceduralRig: 'AUTO',
    },
    combat: {
      maxHp: isBoss ? 650 : 55,
      attack: isBoss ? 26 : 12,
      defense: isBoss ? 6 : 1,
      moveSpeed: isBoss ? 3.5 : 3.2,
      chaseSpeedMult: 1.15,
      attackRange: isBoss ? 4.2 : 2.2,
      attackCooldownSec: isBoss ? 2.3 : 1.6,
      telegraphSec: isBoss ? 1.1 : 0.5,
      critChance: isBoss ? 0.12 : 0.05,
      critMultiplier: 1.5,
      knockbackResist: isBoss ? 0.95 : 0.1,
      hpRegenPerSec: 0,
      hpPerLevelPct: 14,
      atkPerLevelPct: 8,
    },
    ai: {
      habitat: 'LAND',
      aggroRange: isBoss ? 15.0 : 9.0,
      leashRange: 22.0,
      patrolRadius: isBoss ? 0 : 5.0,
      preferredRange: 0,
      callForHelpRadius: isBoss ? 0 : 6.0,
      fleeHpPct: 0,
      nightAggroMult: 1.2,
      nightStatMult: 1.12,
    },
    skills: {
      projectileKind: 'WISP_BOLT',
      projectileSpeed: 13.0,
      projectileColor: '#38bdf8',
      lungeSpeed: 13.5,
      enabledSkills: isBoss
        ? ['GROUND_SLAM', 'BOULDER_THROW', 'RING_OF_BLIGHT', 'MIRE_SPIT', 'SUMMON']
        : [],
      phase2HpThreshold: isBoss ? 0.5 : 0,
      phase2AtkMult: 1.25,
      phase2SpeedMult: 1.2,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 2,
      defaultArenaRadius: 16,
    },
    rewards: {
      expReward: isBoss ? 450 : 30,
      emberMin: isBoss ? 120 : 6,
      emberMax: isBoss ? 200 : 14,
      potionDropChance: isBoss ? 1.0 : 0.2,
      weaponDropChance: isBoss ? 1.0 : 0.08,
      minWeaponRarity: isBoss ? 'EPIC' : 'COMMON',
      respawnSec: isBoss ? 0 : 22,
    },
    vfx: {
      ambientVfx: {
        preset: 'NONE',
        color: '#a855f7',
        intensity: 1.0,
        speed: 1.0,
        radius: isBoss ? 2.2 : 1.1,
      },
      hurtFlashColor: '#ffffff',
      telegraphColor: '#ef4444',
      enrageAuraColor: '#dc2626',
    },
    isBuiltin: false,
  };
}

interface AdminCreatureAssetsTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

type InspectorTab = 'GENERAL_3D' | 'ANIM_VFX' | 'COMBAT_AI' | 'SKILLS_BOSS' | 'REWARDS';

export function AdminCreatureAssetsTab({ pushToast }: AdminCreatureAssetsTabProps) {
  const [creatures, setCreatures] = useState<CreatureAssetDefinition[]>([]);
  const [storage, setStorage] = useState<AdminMapAssetStorageStats>({
    totalBlobs: 0,
    totalBytes: 0,
    orphanBlobs: 0,
    dbConnected: true,
  });
  const [templates, setTemplates] = useState<Record<string, AdminGltfTemplatePresetMeta>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CreatureCategory | 'ALL'>('ALL');
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<CreatureAssetDefinition>(() => createBlankCreature('MOB'));
  const [isNewUnsaved, setIsNewUnsaved] = useState(false);
  const [previewStats, setPreviewStats] = useState<GlbInspectStats | null>(null);
  const [selectedPreviewAnim, setSelectedPreviewAnim] = useState<SelectedModelAnimation>({ source: 'NONE', id: '' });
  const [previewAnimPlaying, setPreviewAnimPlaying] = useState(true);
  const [previewAnimSpeed, setPreviewAnimSpeed] = useState(1.0);
  const [previewRadiusMode, setPreviewRadiusMode] = useState<'NONE' | 'ATTACK' | 'AGGRO'>('ATTACK');
  const [showTemplatesPanel, setShowTemplatesPanel] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('GENERAL_3D');
  const liveItems = useItemAssetStore((s) => s.items);
  useEffect(() => {
    if (liveItems.length === 0) void fetchAndApplyLiveItemCatalog();
  }, [liveItems.length]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadLibrary = useCallback(
    async (keepId?: string) => {
      setLoading(true);
      const res = await fetchAdminCreatureAssets();
      setLoading(false);
      if (res?.ok) {
        setCreatures(res.creatures);
        setStorage(res.storage);
        setTemplates(res.templates || {});
        applyLiveCreatureAssets(res.creatures, res.version);
        const targetId = keepId || selectedId || res.creatures[0]?.id || '';
        const found = res.creatures.find((c) => c.id === targetId) ?? res.creatures[0];
        if (found) {
          setSelectedId(found.id);
          setDraft(structuredClone(found));
          setIsNewUnsaved(false);
        }
      }
    },
    [selectedId]
  );

  useEffect(() => {
    void loadLibrary();
    void fetchAndApplyLiveSkills();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skillCatalog = useSkillCatalogStore((s) => s.skills);
  const skillById = useSkillCatalogStore((s) => s.byId);
  const [addSkillPickerId, setAddSkillPickerId] = useState<string>('');
  const [quickCreateSkillOpen, setQuickCreateSkillOpen] = useState(false);
  const [editingEmbeddedSkill, setEditingEmbeddedSkill] = useState<EmbeddedBossSkill | null>(null);
  const [copyingEmbeddedId, setCopyingEmbeddedId] = useState<string | null>(null);
  const [demoSkillModal, setDemoSkillModal] = useState<{
    skill: BossSkillDefinition;
    animClip: string;
  } | null>(null);

  const embeddedSkills: EmbeddedBossSkill[] = useMemo(
    () => (draft.category === 'BOSS' && Array.isArray(draft.skills.embeddedSkills) ? draft.skills.embeddedSkills : []),
    [draft.category, draft.skills.embeddedSkills]
  );

  const embeddedById = useMemo(() => {
    const map: Record<string, EmbeddedBossSkill> = {};
    for (const s of embeddedSkills) map[s.id] = s;
    return map;
  }, [embeddedSkills]);

  const effectiveSkillSlots: BossSkillSlot[] = useMemo(
    () =>
      draft.category === 'BOSS'
        ? sanitizeBossSkillSlots(draft.skills.skillSlots, draft.skills.enabledSkills)
        : [],
    [draft.category, draft.skills.skillSlots, draft.skills.enabledSkills]
  );

  const effectivePhases: BossPhaseConfig[] = useMemo(
    () =>
      draft.category === 'BOSS'
        ? sanitizeBossPhases(
            draft.skills.phases,
            draft.skills.phase2HpThreshold,
            draft.skills.phase2AtkMult,
            draft.skills.phase2SpeedMult
          )
        : [],
    [
      draft.category,
      draft.skills.phases,
      draft.skills.phase2HpThreshold,
      draft.skills.phase2AtkMult,
      draft.skills.phase2SpeedMult,
    ]
  );

  const updateBossSlots = (nextSlots: BossSkillSlot[]) => {
    setDraft((p) => ({
      ...p,
      skills: {
        ...p.skills,
        skillSlots: nextSlots,
      },
    }));
  };

  const updateBossPhases = (nextPhases: BossPhaseConfig[]) => {
    const p2 = nextPhases[1];
    setDraft((p) => ({
      ...p,
      skills: {
        ...p.skills,
        phases: nextPhases,
        phase2HpThreshold: p2 ? p2.hpThreshold : p.skills.phase2HpThreshold,
        phase2AtkMult: p2 ? p2.atkMult : p.skills.phase2AtkMult,
        phase2SpeedMult: p2 ? p2.speedMult : p.skills.phase2SpeedMult,
      },
    }));
  };

  const filteredCreatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    return creatures.filter((c) => {
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.name.vi.toLowerCase().includes(q) ||
        c.name.en.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [creatures, categoryFilter, search]);

  const availableMobsForSummon = useMemo(
    () => creatures.filter((c) => c.category === 'MOB'),
    [creatures]
  );

  const mergedGlbClips = useMemo(() => {
    const fromPreview = previewStats?.animations ?? [];
    const fromMeta = draft.modelMeta?.animations ?? [];
    const map = new Map<string, { name: string; durationSec: number }>();
    for (const c of fromMeta) map.set(c.name, c);
    for (const c of fromPreview) map.set(c.name, c);
    return Array.from(map.values());
  }, [previewStats, draft.modelMeta]);

  const proceduralAnims = useMemo(
    () =>
      getProceduralAnimationsForCreature(
        draft.category,
        draft.archetype,
        previewStats?.nodeNames ?? draft.modelMeta?.nodeNames ?? []
      ),
    [draft.category, draft.archetype, previewStats, draft.modelMeta]
  );

  // Auto-select first animation when switching creatures
  useEffect(() => {
    if (mergedGlbClips.length > 0) {
      const preferred =
        draft.animation.idleClip && mergedGlbClips.some((c) => c.name === draft.animation.idleClip)
          ? draft.animation.idleClip
          : mergedGlbClips[0].name;
      setSelectedPreviewAnim({ source: 'GLB', id: preferred });
    } else if (proceduralAnims.length > 0) {
      setSelectedPreviewAnim({ source: 'PROCEDURAL', id: proceduralAnims[0].id });
    } else {
      setSelectedPreviewAnim({ source: 'NONE', id: '' });
    }
  }, [draft.id, draft.modelUrl, mergedGlbClips.length]);

  const selectCreature = (creature: CreatureAssetDefinition) => {
    setSelectedId(creature.id);
    setDraft(structuredClone(creature));
    setIsNewUnsaved(false);
    setPreviewStats(null);
  };

  const handleCreateNew = (category: CreatureCategory) => {
    const fresh = createBlankCreature(category);
    setSelectedId(fresh.id);
    setDraft(fresh);
    setIsNewUnsaved(true);
    setPreviewStats(null);
  };

  const handleDuplicate = () => {
    const copy = structuredClone(draft);
    const suffix = Date.now().toString(36).slice(-4);
    copy.id = `${draft.slug.slice(0, 32)}_${suffix}`;
    copy.slug = copy.id;
    copy.isBuiltin = false;
    copy.name = {
      vi: `${draft.name.vi} (Bản sao)`,
      en: `${draft.name.en} (Copy)`,
    };
    setSelectedId(copy.id);
    setDraft(copy);
    setIsNewUnsaved(true);
    pushToast('ok', 'Đã nhân bản Quái/Boss — hãy chỉnh sửa và bấm Lưu.');
  };

  const handleUploadGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_CREATURE_GLB_BYTES) {
      pushToast('err', `File vượt quá giới hạn ${formatBytes(MAX_CREATURE_GLB_BYTES)}.`);
      return;
    }
    setUploading(true);
    const res = await uploadAdminCreatureAssetGlb(file);
    setUploading(false);
    if (!res.ok || !res.sha256 || !res.url) {
      pushToast('err', res.error || 'Tải lên .glb thất bại.');
      return;
    }
    const anims = res.modelMeta?.animations ?? [];
    const ownerId = draft.id || draft.slug || 'boss';
    const rawDetected = Array.isArray(res.modelMeta?.detectedBossSkills)
      ? res.modelMeta.detectedBossSkills
      : [];
    const { skills: rekeyedDetected } = rekeyEmbeddedSkills(rawDetected, ownerId);

    let embeddedToastSuffix = '';
    if (draft.category === 'BOSS') {
      const mergeRes = mergeEmbeddedSkills(draft.skills.embeddedSkills || [], rekeyedDetected);
      const removedSet = new Set(mergeRes.removed);
      const extrasCount = mergeRes.merged.filter((s) => s.source === 'GLB_EXTRAS').length;
      const clipCount = mergeRes.merged.filter((s) => s.source === 'GLB_CLIP').length;

      setDraft((prev) => {
        const nextSlots = Array.isArray(prev.skills.skillSlots)
          ? prev.skills.skillSlots.filter((sl) => !removedSet.has(sl.skillId))
          : prev.skills.skillSlots;
        const nextPhases = Array.isArray(prev.skills.phases)
          ? prev.skills.phases.map((ph) =>
              removedSet.has(ph.onEnterSkillId) ? { ...ph, onEnterSkillId: '' } : ph
            )
          : prev.skills.phases;
        return {
          ...prev,
          blobSha256: res.sha256!,
          modelUrl: res.url!,
          modelMeta: res.modelMeta ?? prev.modelMeta,
          animation: {
            ...prev.animation,
            idleClip: prev.animation.idleClip || anims.find((a) => /idle|breath|stand/i.test(a.name))?.name || anims[0]?.name || '',
            walkClip: prev.animation.walkClip || anims.find((a) => /walk|run|move/i.test(a.name))?.name || '',
          swimClip: prev.animation.swimClip || anims.find((a) => /swim|paddle|float|glide/i.test(a.name))?.name || '',
            attackClip: prev.animation.attackClip || anims.find((a) => /attack|bite|slam|hit|cast/i.test(a.name))?.name || '',
            deathClip: prev.animation.deathClip || anims.find((a) => /death|die/i.test(a.name))?.name || '',
          },
          skills: {
            ...prev.skills,
            embeddedSkills: mergeRes.merged,
            skillSlots: nextSlots,
            phases: nextPhases,
          },
        };
      });

      if (mergeRes.merged.length > 0 || mergeRes.removed.length > 0) {
        embeddedToastSuffix = ` Đã đọc ${mergeRes.merged.length} kỹ năng từ model (Extras: ${extrasCount}, Clip: ${clipCount}), +${mergeRes.added.length} mới, −${mergeRes.removed.length} đã gỡ, ${mergeRes.kept.length} giữ bản chỉnh tay. Bật kỹ năng để Boss sử dụng.`;
      }
    } else {
      setDraft((prev) => ({
        ...prev,
        blobSha256: res.sha256!,
        modelUrl: res.url!,
        modelMeta: res.modelMeta ?? prev.modelMeta,
        animation: {
          ...prev.animation,
          idleClip: prev.animation.idleClip || anims.find((a) => /idle|breath|stand/i.test(a.name))?.name || anims[0]?.name || '',
          walkClip: prev.animation.walkClip || anims.find((a) => /walk|run|move/i.test(a.name))?.name || '',
          swimClip: prev.animation.swimClip || anims.find((a) => /swim|paddle|float|glide/i.test(a.name))?.name || '',
          attackClip: prev.animation.attackClip || anims.find((a) => /attack|bite|slam|hit|cast/i.test(a.name))?.name || '',
          deathClip: prev.animation.deathClip || anims.find((a) => /death|die/i.test(a.name))?.name || '',
        },
      }));
    }

    pushToast(
      'ok',
      `Đã tải "${file.name}" (${formatBytes(res.byteSize || file.size)}) — phát hiện ${anims.length} AnimationClip!${embeddedToastSuffix}`
    );
  };

  const handleSave = async () => {
    setSaving(true);
    const payload = isNewUnsaved ? { ...draft, id: draft.slug || draft.id } : draft;
    const res = await saveAdminCreatureAsset(payload);
    setSaving(false);
    if (!res.ok || !res.creature) {
      pushToast('err', res.error || 'Không thể lưu Quái/Boss.');
      return;
    }
    if (res.creatures) {
      setCreatures(res.creatures);
      applyLiveCreatureAssets(res.creatures, res.version);
    }
    setSelectedId(res.creature.id);
    setDraft(structuredClone(res.creature));
    setIsNewUnsaved(false);
    pushToast('ok', `Đã lưu "${res.creature.name.vi}" và đồng bộ real-time!`);
  };

  const handleDelete = async () => {
    if (isNewUnsaved) {
      const first = creatures[0];
      if (first) selectCreature(first);
      return;
    }
    if (draft.isBuiltin) {
      pushToast('err', 'Không thể xóa Quái/Boss mặc định của hệ thống.');
      return;
    }
    if (!window.confirm(`Xóa vĩnh viễn "${draft.name.vi}" khỏi Kho Quái & Boss?`)) return;
    const res = await deleteAdminCreatureAsset(draft.id);
    if (!res.ok) {
      pushToast('err', res.error || 'Xóa thất bại.');
      return;
    }
    if (res.creatures) {
      setCreatures(res.creatures);
      applyLiveCreatureAssets(res.creatures, res.version);
      if (res.creatures[0]) selectCreature(res.creatures[0]);
    }
    pushToast('ok', `Đã xóa "${draft.name.vi}".`);
  };

  const handleDownloadTemplate = async (key: string) => {
    const filename = templates[key]?.filename || `lumina_${key}_template.gltf`;
    const ok = await downloadAdminGltfTemplate(key, filename);
    if (ok) pushToast('ok', `Đã tải xuống mẫu .gltf "${filename}" cho Blender!`);
    else pushToast('err', 'Không thể tải xuống file mẫu .gltf.');
  };

  const radiusPreviewObj = useMemo(() => {
    if (previewRadiusMode === 'NONE') return null;
    if (previewRadiusMode === 'ATTACK') {
      return { radius: draft.combat.attackRange, color: '#ef4444', label: `Tầm đánh ${draft.combat.attackRange}m` };
    }
    return { radius: draft.ai.aggroRange, color: '#f59e0b', label: `Tầm phát hiện ${draft.ai.aggroRange}m` };
  }, [previewRadiusMode, draft.combat.attackRange, draft.ai.aggroRange]);

  const clipOptions = mergedGlbClips.map((c) => c.name);
  const clipBindingFields: Array<{ key: keyof CreatureAssetDefinition['animation']; label: string }> = [
    { key: 'idleClip', label: 'Đứng yên (Idle)' },
    { key: 'walkClip', label: 'Đi tuần (Walk)' },
    { key: 'swimClip', label: 'Bơi dưới nước (Swim — Lưỡng cư / Nước)' },
    { key: 'chaseClip', label: 'Đuổi theo (Chase)' },
    { key: 'telegraphClip', label: 'Cảnh báo (Telegraph)' },
    { key: 'attackClip', label: 'Tấn công thường (Attack)' },
    { key: 'skill1Clip', label: 'Kỹ năng 1 (Skill 1)' },
    { key: 'skill2Clip', label: 'Kỹ năng 2 (Skill 2)' },
    { key: 'hurtClip', label: 'Trúng đòn (Hurt)' },
    { key: 'deathClip', label: 'Hạ gục (Death)' },
    { key: 'enrageClip', label: 'Cuồng nộ Phase 2 (Enrage)' },
  ];

  const isBoss = draft.category === 'BOSS';

  return (
    <div className="space-y-3">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-800 bg-stone-900/90 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <Skull className="w-5 h-5 text-rose-400" />
            <div>
              <h2 className="font-display font-bold text-sm text-amber-100">
                Kho Quái &amp; Boss 3D (100% Data-Driven)
              </h2>
              <p className="text-[11px] text-stone-400">
                Quản lý 3D Model, AnimationClip, chỉ số chiến đấu, AI, kỹ năng Boss &amp; phần thưởng — gắn trực tiếp vào từng Khu Vực ở Bản Đồ Thế Giới.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-950/80 px-2.5 py-1 text-[11px] font-mono text-stone-300">
            <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
            {storage.totalBlobs} GLB • {formatBytes(storage.totalBytes)}
          </span>
          <button
            type="button"
            onClick={() => setShowTemplatesPanel((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
          >
            <Download className="w-3.5 h-3.5" />
            Mẫu .gltf Blender
          </button>
          <button
            type="button"
            onClick={() => handleCreateNew('MOB')}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
          >
            <Plus className="w-3.5 h-3.5" />
            Tạo Quái
          </button>
          <button
            type="button"
            onClick={() => handleCreateNew('BOSS')}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/30"
          >
            <Crown className="w-3.5 h-3.5" />
            Tạo Boss
          </button>
        </div>
      </div>

      {/* Collapsible Blender .gltf Templates Panel */}
      {showTemplatesPanel && (
        <div className="rounded-2xl border border-sky-500/40 bg-sky-950/25 p-3 space-y-2">
          <div className="text-xs font-bold text-sky-200">
            Tải Mẫu Rig Quái &amp; Boss Chuẩn Blender (.gltf 2.0 — 1 unit = 1m, +Z forward, Y = 0)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {Object.entries(templates).map(([key, meta]) => (
              <div
                key={key}
                className="flex flex-col justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950/80 p-2.5"
              >
                <div>
                  <div className="text-xs font-bold text-amber-200">{meta.label.vi}</div>
                  <p className="text-[11px] text-stone-400 mt-0.5">{meta.desc.vi}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate(key)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/50 bg-sky-500/20 hover:bg-sky-500/30 px-2.5 py-1.5 text-[11px] font-bold text-sky-100"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải {meta.filename}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main 3-Pane Studio Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-[270px_minmax(340px,1fr)_minmax(420px,1.15fr)] gap-3 items-start">
        {/* PANE 1: Creature List */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-3 space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, slug, tag..."
              className="w-full rounded-lg border border-stone-700 bg-stone-950 pl-8 pr-2.5 py-1.5 text-xs text-stone-100 outline-none focus:border-amber-400"
            />
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(['ALL', 'MOB', 'BOSS'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                  categoryFilter === cat
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-stone-800 bg-stone-950/70 text-stone-400 hover:text-stone-200'
                }`}
              >
                {cat === 'ALL' ? `Tất cả (${creatures.length})` : cat === 'MOB' ? 'Quái' : 'Boss'}
              </button>
            ))}
          </div>

          <div className="space-y-1.5 max-h-[68vh] overflow-y-auto pr-0.5">
            {loading ? (
              <div className="py-6 text-center text-xs text-stone-400">Đang tải Kho Quái &amp; Boss...</div>
            ) : filteredCreatures.length === 0 ? (
              <div className="py-6 text-center text-xs text-stone-500">Không tìm thấy sinh vật nào.</div>
            ) : (
              filteredCreatures.map((c) => {
                const active = c.id === selectedId && !isNewUnsaved;
                const elMeta = CREATURE_ELEMENT_META[c.element];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCreature(c)}
                    className={`w-full text-left rounded-xl border p-2.5 transition space-y-1 ${
                      active
                        ? 'border-amber-400 bg-amber-500/15 shadow'
                        : 'border-stone-800 bg-stone-950/70 hover:border-stone-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-xs text-stone-100 truncate">{c.name.vi}</span>
                      <span
                        className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black uppercase"
                        style={{
                          backgroundColor: `${c.category === 'BOSS' ? '#f43f5e' : '#10b981'}26`,
                          color: c.category === 'BOSS' ? '#fda4af' : '#6ee7b7',
                        }}
                      >
                        {c.category}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 text-[10px] text-stone-400">
                      <span className="truncate font-mono">{c.slug}</span>
                      <span style={{ color: elMeta?.color || '#94a3b8' }} className="font-semibold shrink-0">
                        {elMeta?.name.vi}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-stone-300">
                      <span>HP {c.combat.maxHp}</span>
                      <span>ATK {c.combat.attack}</span>
                      <span>SPD {c.combat.moveSpeed}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* PANE 2: Pinned 3D Preview + Animation Studio */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-3 space-y-2.5 xl:sticky xl:top-16">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-bold text-sm text-amber-200 truncate">
                  {draft.name.vi || 'Chưa đặt tên'}
                </span>
                {isNewUnsaved && (
                  <span className="rounded bg-amber-500/25 border border-amber-400/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                    CHƯA LƯU
                  </span>
                )}
              </div>
              <div className="text-[10px] text-stone-400 truncate">
                {CREATURE_ARCHETYPE_META[draft.archetype]?.name.vi} • {draft.modelUrl}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {(['NONE', 'ATTACK', 'AGGRO'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPreviewRadiusMode(mode)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                    previewRadiusMode === mode
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                      : 'border-stone-700 bg-stone-950 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {mode === 'NONE' ? 'Ẩn vòng' : mode === 'ATTACK' ? 'Tầm đánh' : 'Aggro'}
                </button>
              ))}
            </div>
          </div>

          <GlbPreview3D
            url={draft.modelUrl}
            scale={draft.transform.defaultScale}
            offsetY={draft.transform.offsetY}
            rotationYDeg={draft.transform.rotationYDeg}
            label={draft.name.vi}
            preferredClipName={selectedPreviewAnim.source === 'GLB' ? selectedPreviewAnim.id : ''}
            proceduralAnimId={selectedPreviewAnim.source === 'PROCEDURAL' ? selectedPreviewAnim.id : null}
            isPlayingOverride={previewAnimPlaying}
            hideBottomAnimBar
            assetVfx={draft.vfx.ambientVfx}
            radiusPreview={radiusPreviewObj}
            animSpeed={previewAnimSpeed}
            className="h-64 sm:h-72"
            onStats={setPreviewStats}
          />

          <ModelAnimationListPanel
            glbClips={mergedGlbClips}
            proceduralAnims={proceduralAnims}
            selected={selectedPreviewAnim}
            onSelect={(next) => {
              setSelectedPreviewAnim(next);
              if (next.source !== 'NONE') setPreviewAnimPlaying(true);
            }}
            isPlaying={previewAnimPlaying}
            onTogglePlaying={() => setPreviewAnimPlaying((v) => !v)}
            speed={previewAnimSpeed}
            onSpeedChange={setPreviewAnimSpeed}
          />

          {/* Compact Live Summary Telemetry */}
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-lg border border-stone-800 bg-stone-950/75 p-1.5">
              <div className="text-[9px] text-stone-400 uppercase">HP / ATK</div>
              <div className="text-xs font-mono font-bold text-emerald-300">
                {draft.combat.maxHp} / {draft.combat.attack}
              </div>
            </div>
            <div className="rounded-lg border border-stone-800 bg-stone-950/75 p-1.5">
              <div className="text-[9px] text-stone-400 uppercase">Tốc / Tầm</div>
              <div className="text-xs font-mono font-bold text-amber-200">
                {draft.combat.moveSpeed} / {draft.combat.attackRange}m
              </div>
            </div>
            <div className="rounded-lg border border-stone-800 bg-stone-950/75 p-1.5">
              <div className="text-[9px] text-stone-400 uppercase">EXP / Hồi</div>
              <div className="text-xs font-mono font-bold text-cyan-300">
                {draft.rewards.expReward} / {draft.rewards.respawnSec}s
              </div>
            </div>
            <div className="rounded-lg border border-stone-800 bg-stone-950/75 p-1.5">
              <div className="text-[9px] text-stone-400 uppercase">Tam giác</div>
              <div className="text-xs font-mono font-bold text-stone-200">
                {(previewStats?.triangleCount ?? draft.modelMeta.triangleCount ?? 0).toLocaleString()}
              </div>
            </div>
          </div>

          {/* Save / Duplicate / Delete + JSON Import Actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-800">
            <AdminJsonToolkit<typeof draft>
              sectionName={`Quái/Boss: ${draft.name.vi}`}
              filePrefix={`creature_${draft.id}`}
              sampleData={draft}
              currentData={draft}
              compact
              guideText="Import JSON để áp dụng nhanh bộ chỉ số combatStats, aiBehavior, rewards và skills cho Quái/Boss."
              validate={(parsed) => {
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                  return { ok: false, error: 'JSON phải là object CreatureAssetDefinition.' };
                }
                const merged = { ...draft, ...(parsed as Partial<typeof draft>), id: draft.id };
                return { ok: true, data: merged, summary: `Hợp lệ — cập nhật "${merged.name?.vi || merged.id}"` };
              }}
              onApply={(merged) => setDraft(merged)}
            />
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500 hover:brightness-110 px-3 py-2 text-xs font-extrabold text-stone-950 shadow disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Đang lưu...' : 'Lưu & Đồng bộ Live'}
            </button>
            <button
              type="button"
              onClick={handleDuplicate}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-700 bg-stone-800 hover:bg-stone-700 px-3 py-2 text-xs font-bold text-stone-100"
            >
              <Copy className="w-3.5 h-3.5" />
              Nhân bản
            </button>
            {!draft.isBuiltin && (
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/50 bg-rose-950/60 hover:bg-rose-900/70 px-3 py-2 text-xs font-bold text-rose-200"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa
              </button>
            )}
          </div>
        </div>

        {/* PANE 3: Tabbed Parameter Inspector (EVERY field has interactive (?) FieldHelpLabel) */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-3 space-y-3">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-stone-800">
            {(
              [
                { id: 'GENERAL_3D', label: 'Cơ bản & 3D', icon: <Shield className="w-3.5 h-3.5" /> },
                { id: 'ANIM_VFX', label: 'Animation & VFX', icon: <Sparkles className="w-3.5 h-3.5" /> },
                { id: 'COMBAT_AI', label: 'Chỉ số & AI', icon: <Sword className="w-3.5 h-3.5" /> },
                { id: 'SKILLS_BOSS', label: 'Kỹ năng & Boss', icon: <Flame className="w-3.5 h-3.5" /> },
                { id: 'REWARDS', label: 'Thưởng & Loot', icon: <Crown className="w-3.5 h-3.5" /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInspectorTab(tab.id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold shrink-0 transition ${
                  inspectorTab === tab.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-stone-800 bg-stone-950/70 text-stone-400 hover:text-stone-200'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: GENERAL & 3D MODEL */}
          {inspectorTab === 'GENERAL_3D' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <FieldHelpLabel label="Mã định danh (Slug)" helpKey="creatureSlug" />
                  <input
                    type="text"
                    value={draft.slug}
                    disabled={draft.isBuiltin}
                    onChange={(e) => setDraft((p) => ({ ...p, slug: e.target.value }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs font-mono text-stone-100 disabled:opacity-60"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Phân loại (Quái / Boss)" helpKey="creatureCategory" />
                  <select
                    value={draft.category}
                    disabled={draft.isBuiltin}
                    onChange={(e) => {
                      const cat = e.target.value as CreatureCategory;
                      setDraft((p) => ({
                        ...p,
                        category: cat,
                        tier: cat === 'BOSS' ? 'WORLD_BOSS' : 'NORMAL',
                        archetype: cat === 'BOSS' ? 'BOSS_GUARDIAN' : 'MELEE_SWARM',
                        skills: {
                          ...p.skills,
                          enabledSkills:
                            cat === 'BOSS'
                              ? p.skills.enabledSkills.length > 0
                                ? p.skills.enabledSkills
                                : ['GROUND_SLAM', 'BOULDER_THROW']
                              : [],
                          phase2HpThreshold: cat === 'BOSS' ? p.skills.phase2HpThreshold || 0.5 : 0,
                        },
                      }));
                    }}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100 disabled:opacity-60"
                  >
                    {CREATURE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CREATURE_CATEGORY_META[cat].name.vi}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <FieldHelpLabel label="Cấp bậc (Tier)" helpKey="creatureTier" />
                  <select
                    value={draft.tier}
                    onChange={(e) => setDraft((p) => ({ ...p, tier: e.target.value as CreatureTier }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  >
                    {CREATURE_TIERS.map((t) => (
                      <option key={t} value={t}>
                        {CREATURE_TIER_META[t].name.vi}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <FieldHelpLabel label="Hệ Nguyên Tố" helpKey="creatureElement" />
                  <select
                    value={draft.element}
                    onChange={(e) => setDraft((p) => ({ ...p, element: e.target.value as CreatureElement }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  >
                    {CREATURE_ELEMENTS.map((el) => (
                      <option key={el} value={el}>
                        {CREATURE_ELEMENT_META[el].name.vi}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <FieldHelpLabel label="Kiểu hành vi AI (Archetype)" helpKey="creatureArchetype" />
                <select
                  value={draft.archetype}
                  onChange={(e) => setDraft((p) => ({ ...p, archetype: e.target.value as CreatureArchetype }))}
                  className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                >
                  {CREATURE_ARCHETYPES.map((a) => (
                    <option key={a} value={a}>
                      {CREATURE_ARCHETYPE_META[a].name.vi} — {CREATURE_ARCHETYPE_META[a].shortDesc.vi}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <FieldHelpLabel label="Tên hiển thị (Tiếng Việt)" helpKey="creatureName" />
                  <input
                    type="text"
                    value={draft.name.vi}
                    onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, vi: e.target.value } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Display Name (English)" helpKey="creatureName" />
                  <input
                    type="text"
                    value={draft.name.en}
                    onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, en: e.target.value } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Danh hiệu Boss/Tinh Anh (VI)" helpKey="creatureTitle" />
                  <input
                    type="text"
                    value={draft.title.vi}
                    onChange={(e) => setDraft((p) => ({ ...p, title: { ...p.title, vi: e.target.value } }))}
                    placeholder="VD: Kẻ Canh Giữ Cổ Rừng"
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Title / Subtitle (EN)" helpKey="creatureTitle" />
                  <input
                    type="text"
                    value={draft.title.en}
                    onChange={(e) => setDraft((p) => ({ ...p, title: { ...p.title, en: e.target.value } }))}
                    placeholder="e.g. Warden of the Ancient Woods"
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <FieldHelpLabel label="Mô tả (VI)" helpKey="creatureDesc" />
                  <textarea
                    rows={2}
                    value={draft.description.vi}
                    onChange={(e) => setDraft((p) => ({ ...p, description: { ...p.description, vi: e.target.value } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Truyền thuyết / Lore (VI)" helpKey="creatureLore" />
                  <textarea
                    rows={2}
                    value={draft.lore.vi}
                    onChange={(e) => setDraft((p) => ({ ...p, lore: { ...p.lore, vi: e.target.value } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-xs text-stone-100"
                  />
                </div>
              </div>

              {/* 3D Model Upload & Picker */}
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-300">Model 3D (.glb) &amp; Transform</span>
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/60 bg-cyan-500/20 hover:bg-cyan-500/30 px-2.5 py-1 text-[11px] font-bold text-cyan-100 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Đang tải lên...' : 'Tải lên .glb (<=5MB)'}
                    <input type="file" accept=".glb" className="hidden" onChange={handleUploadGlb} disabled={uploading} />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={draft.defaultModelPath}
                    onChange={(e) => {
                      const nextPath = e.target.value;
                      setDraft((p) => ({
                        ...p,
                        defaultModelPath: nextPath,
                        blobSha256: null,
                        modelUrl: nextPath,
                      }));
                    }}
                    className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
                  >
                    {BUILTIN_CREATURE_MODELS.map((m) => (
                      <option key={m.path} value={m.path}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  {draft.blobSha256 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, blobSha256: null, modelUrl: p.defaultModelPath }))
                      }
                      className="rounded-lg border border-stone-700 bg-stone-800 px-2 py-1.5 text-[10px] font-bold text-stone-300 hover:text-white"
                    >
                      Dùng model gốc
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tỉ lệ gốc (Scale)" helpKey="creatureScale" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.2}
                      max={6}
                      step={0.05}
                      value={draft.transform.defaultScale}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, defaultScale: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Scale Min" helpKey="creatureScaleRange" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.2}
                      max={5}
                      step={0.05}
                      value={draft.transform.scaleMin}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, scaleMin: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Scale Max" helpKey="creatureScaleRange" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.2}
                      max={5}
                      step={0.05}
                      value={draft.transform.scaleMax}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, scaleMax: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Độ cao Offset Y (m)" helpKey="creatureOffsetY" />
                    <AdminNumericInput
                      allowDecimal
                      min={-3}
                      max={5}
                      step={0.05}
                      value={draft.transform.offsetY}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, offsetY: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Góc xoay Y (°)" helpKey="creatureRotationY" />
                    <AdminNumericInput
                      allowDecimal
                      min={-180}
                      max={180}
                      step={15}
                      value={draft.transform.rotationYDeg}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, rotationYDeg: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Độ cao thanh HP (m)" helpKey="hpBarHeightOffset" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.4}
                      max={14}
                      step={0.1}
                      value={draft.transform.hpBarHeightOffset}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, hpBarHeightOffset: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính Hitbox (m)" helpKey="creatureCollider" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.2}
                      max={8}
                      step={0.05}
                      value={draft.transform.colliderRadius}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, colliderRadius: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Chiều cao Hitbox (m)" helpKey="creatureCollider" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.3}
                      max={14}
                      step={0.1}
                      value={draft.transform.colliderHeight}
                      onChange={(v) => setDraft((p) => ({ ...p, transform: { ...p.transform, colliderHeight: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div className="space-y-1">
                    <FieldHelpLabel label="Màu nhuộm biến thể (Tint Hex)" helpKey="creatureTintHex" />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.transform.tintHex || '#ffffff'}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, transform: { ...p.transform, tintHex: e.target.value } }))
                        }
                        className="h-7 w-9 rounded border border-stone-700 bg-stone-900 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={draft.transform.tintHex}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, transform: { ...p.transform, tintHex: e.target.value } }))
                        }
                        placeholder="Trống = màu gốc"
                        className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-stone-100"
                      />
                      {draft.transform.tintHex && (
                        <button
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, transform: { ...p.transform, tintHex: '' } }))}
                          className="rounded border border-stone-700 px-1.5 py-1 text-[10px] text-stone-400 hover:text-white"
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Màu phát sáng lõi (Emissive)" helpKey="creatureEmissiveHex" />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.transform.emissiveHex || '#9333ea'}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, transform: { ...p.transform, emissiveHex: e.target.value } }))
                        }
                        className="h-7 w-9 rounded border border-stone-700 bg-stone-900 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={draft.transform.emissiveHex}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, transform: { ...p.transform, emissiveHex: e.target.value } }))
                        }
                        placeholder="Trống = mặc định"
                        className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-stone-100"
                      />
                      {draft.transform.emissiveHex && (
                        <button
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, transform: { ...p.transform, emissiveHex: '' } }))}
                          className="rounded border border-stone-700 px-1.5 py-1 text-[10px] text-stone-400 hover:text-white"
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ANIMATION & VFX */}
          {inspectorTab === 'ANIM_VFX' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 space-y-2.5">
                <FieldHelpLabel
                  label={`Gán AnimationClip theo Trạng thái (${clipOptions.length} clip nhúng trong .glb)`}
                  helpKey="creatureAnimClips"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {clipBindingFields.map((f) => {
                    const val = String(draft.animation[f.key] ?? '');
                    return (
                      <div key={f.key} className="space-y-0.5">
                        <label className="text-[10px] font-semibold text-stone-400">{f.label}</label>
                        {clipOptions.length > 0 ? (
                          <select
                            value={val}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                animation: { ...p.animation, [f.key]: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs text-stone-100"
                          >
                            <option value="">(Tự động / Procedural Fallback)</option>
                            {clipOptions.map((cName) => (
                              <option key={cName} value={cName}>
                                {cName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                animation: { ...p.animation, [f.key]: e.target.value },
                              }))
                            }
                            placeholder="Tên clip (nếu có)"
                            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs text-stone-100"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tốc độ Anim (×)" helpKey="creatureAnimSpeed" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.25}
                      max={3}
                      step={0.05}
                      value={draft.animation.animSpeed}
                      onChange={(v) => setDraft((p) => ({ ...p, animation: { ...p.animation, animSpeed: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Crossfade (s)" helpKey="crossfadeSec" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.05}
                      max={0.6}
                      step={0.05}
                      value={draft.animation.crossfadeSec}
                      onChange={(v) => setDraft((p) => ({ ...p, animation: { ...p.animation, crossfadeSec: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Khớp đòn (ms)" helpKey="hitTriggerMs" />
                    <AdminNumericInput
                      min={50}
                      max={2500}
                      step={20}
                      value={draft.animation.hitTriggerMs}
                      onChange={(v) => setDraft((p) => ({ ...p, animation: { ...p.animation, hitTriggerMs: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Procedural Fallback" helpKey="fallbackProceduralRig" />
                    <select
                      value={draft.animation.fallbackProceduralRig}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          animation: { ...p.animation, fallbackProceduralRig: e.target.value as FallbackProceduralRig },
                        }))
                      }
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs text-stone-100"
                    >
                      {FALLBACK_PROCEDURAL_RIGS.map((rig) => (
                        <option key={rig} value={rig}>
                          {rig}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Ambient VFX & Combat Colors */}
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 space-y-2.5">
                <FieldHelpLabel label="Hào quang / Hiệu ứng hạt 3D quanh thân" helpKey="creatureAmbientVfx" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={draft.vfx.ambientVfx.preset}
                    onChange={(e) => {
                      const preset = e.target.value as AssetAmbientVfxPreset;
                      const meta = ASSET_AMBIENT_VFX_META[preset];
                      setDraft((p) => ({
                        ...p,
                        vfx: {
                          ...p.vfx,
                          ambientVfx: { ...p.vfx.ambientVfx, preset, color: meta?.defaultColor || p.vfx.ambientVfx.color },
                        },
                      }));
                    }}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                  >
                    {ASSET_AMBIENT_VFX_PRESETS.map((pr) => (
                      <option key={pr} value={pr}>
                        {ASSET_AMBIENT_VFX_META[pr].name.vi}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.vfx.ambientVfx.color}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          vfx: { ...p.vfx, ambientVfx: { ...p.vfx.ambientVfx, color: e.target.value } },
                        }))
                      }
                      className="h-7 w-9 rounded border border-stone-700 bg-stone-900 cursor-pointer"
                    />
                    <AdminNumericInput
                      allowDecimal
                      min={0.4}
                      max={5}
                      step={0.1}
                      value={draft.vfx.ambientVfx.radius}
                      onChange={(v) =>
                        setDraft((p) => ({
                          ...p,
                          vfx: { ...p.vfx, ambientVfx: { ...p.vfx.ambientVfx, radius: v } },
                        }))
                      }
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                    <span className="text-[10px] text-stone-400 shrink-0">Bán kính (m)</span>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <FieldHelpLabel label="Màu phản hồi chiến đấu (Trúng đòn / Cảnh báo / Cuồng nộ)" helpKey="creatureVfxColors" />
                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex items-center gap-1.5 text-[10px] text-stone-300">
                      <input
                        type="color"
                        value={draft.vfx.hurtFlashColor}
                        onChange={(e) => setDraft((p) => ({ ...p, vfx: { ...p.vfx, hurtFlashColor: e.target.value } }))}
                        className="h-6 w-7 rounded border border-stone-700 bg-stone-900"
                      />
                      Trúng đòn
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] text-stone-300">
                      <input
                        type="color"
                        value={draft.vfx.telegraphColor}
                        onChange={(e) => setDraft((p) => ({ ...p, vfx: { ...p.vfx, telegraphColor: e.target.value } }))}
                        className="h-6 w-7 rounded border border-stone-700 bg-stone-900"
                      />
                      Cảnh báo
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] text-stone-300">
                      <input
                        type="color"
                        value={draft.vfx.enrageAuraColor}
                        onChange={(e) => setDraft((p) => ({ ...p, vfx: { ...p.vfx, enrageAuraColor: e.target.value } }))}
                        className="h-6 w-7 rounded border border-stone-700 bg-stone-900"
                      />
                      Cuồng nộ
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: COMBAT & AI */}
          {inspectorTab === 'COMBAT_AI' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 space-y-2">
                <div className="text-xs font-bold text-emerald-300">Chỉ số Chiến đấu (Combat Stats)</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <FieldHelpLabel label="Máu gốc (Max HP)" helpKey="creatureMaxHp" />
                    <AdminNumericInput
                      min={5}
                      max={200000}
                      step={5}
                      value={draft.combat.maxHp}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, maxHp: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Sát thương (ATK)" helpKey="creatureAttack" />
                    <AdminNumericInput
                      min={1}
                      max={5000}
                      step={1}
                      value={draft.combat.attack}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, attack: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Phòng thủ (DEF)" helpKey="creatureDefense" />
                    <AdminNumericInput
                      min={0}
                      max={500}
                      step={1}
                      value={draft.combat.defense}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, defense: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tốc độ chạy (m/s)" helpKey="creatureMoveSpeed" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.5}
                      max={16}
                      step={0.1}
                      value={draft.combat.moveSpeed}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, moveSpeed: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Hệ số đuổi (×)" helpKey="chaseSpeedMult" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.5}
                      max={2.5}
                      step={0.05}
                      value={draft.combat.chaseSpeedMult}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, chaseSpeedMult: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tầm đánh (m)" helpKey="creatureAttackRange" />
                    <AdminNumericInput
                      allowDecimal
                      min={1}
                      max={28}
                      step={0.2}
                      value={draft.combat.attackRange}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, attackRange: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Hồi chiêu đánh (s)" helpKey="attackCooldownSec" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.3}
                      max={12}
                      step={0.1}
                      value={draft.combat.attackCooldownSec}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, attackCooldownSec: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Cảnh báo đòn (s)" helpKey="telegraphSec" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.1}
                      max={4}
                      step={0.05}
                      value={draft.combat.telegraphSec}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, telegraphSec: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Kháng đẩy lùi (0–1)" helpKey="knockbackResist" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={1}
                      step={0.05}
                      value={draft.combat.knockbackResist}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, knockbackResist: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Chí mạng (0–0.85)" helpKey="creatureCrit" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={0.85}
                      step={0.01}
                      value={draft.combat.critChance}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, critChance: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Sát thương Crit (×)" helpKey="creatureCrit" />
                    <AdminNumericInput
                      allowDecimal
                      min={1.1}
                      max={3.5}
                      step={0.05}
                      value={draft.combat.critMultiplier}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, critMultiplier: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Hồi máu (HP/s)" helpKey="hpRegenPerSec" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={200}
                      step={0.5}
                      value={draft.combat.hpRegenPerSec}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, hpRegenPerSec: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tăng HP/Cấp (%)" helpKey="levelScaling" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={100}
                      step={1}
                      value={draft.combat.hpPerLevelPct}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, hpPerLevelPct: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tăng ATK/Cấp (%)" helpKey="levelScaling" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={100}
                      step={1}
                      value={draft.combat.atkPerLevelPct}
                      onChange={(v) => setDraft((p) => ({ ...p, combat: { ...p.combat, atkPerLevelPct: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 space-y-2">
                <div className="text-xs font-bold text-cyan-300">Hành vi AI &amp; Môi trường sống (AI &amp; Habitat)</div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Môi trường sống (Habitat)" helpKey="creatureHabitat" />
                  <div className="grid grid-cols-3 gap-1.5">
                    {CREATURE_HABITATS.map((hab) => {
                      const meta = CREATURE_HABITAT_META[hab];
                      const active = (draft.ai.habitat ?? 'LAND') === hab;
                      return (
                        <button
                          key={hab}
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, ai: { ...p.ai, habitat: hab as CreatureHabitat } }))}
                          className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition text-left ${
                            active
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                              : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-stone-500'
                          }`}
                        >
                          <div className="truncate">{meta.name.vi}</div>
                        </button>
                      );
                    })}
                  </div>
                  {((draft.ai.habitat ?? 'LAND') === 'AMPHIBIOUS' || (draft.ai.habitat ?? 'LAND') === 'WATER') && (
                    <div className="text-[10px] text-teal-300/90">
                      {(draft.ai.habitat ?? 'LAND') === 'AMPHIBIOUS'
                        ? '💡 Quái Lưỡng Cư sẽ tự chuyển sang clip "swimClip" khi xuống nước và quay về "walkClip" khi lên bờ.'
                        : '🌊 Quái Dưới Nước chỉ bơi trong sông/hồ, có thể bơi dưới gầm cầu và tấn công người chơi đang đi trên cầu.'}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tầm phát hiện (m)" helpKey="creatureAggroRange" />
                    <AdminNumericInput
                      allowDecimal
                      min={2}
                      max={40}
                      step={0.5}
                      value={draft.ai.aggroRange}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, aggroRange: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tầm đuổi tối đa (m)" helpKey="creatureLeashRange" />
                    <AdminNumericInput
                      allowDecimal
                      min={6}
                      max={80}
                      step={1}
                      value={draft.ai.leashRange}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, leashRange: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính đi tuần (m)" helpKey="patrolRadius" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={30}
                      step={0.5}
                      value={draft.ai.patrolRadius}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, patrolRadius: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Cự ly thả diều (m)" helpKey="preferredRange" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={20}
                      step={0.5}
                      value={draft.ai.preferredRange}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, preferredRange: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Gọi đồng đội (m)" helpKey="callForHelpRadius" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={28}
                      step={0.5}
                      value={draft.ai.callForHelpRadius}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, callForHelpRadius: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Ngưỡng bỏ chạy (0–0.6)" helpKey="fleeHpPct" />
                    <AdminNumericInput
                      allowDecimal
                      min={0}
                      max={0.6}
                      step={0.05}
                      value={draft.ai.fleeHpPct}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, fleeHpPct: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Aggro Ban Đêm (×)" helpKey="nightMultipliers" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.5}
                      max={2.5}
                      step={0.05}
                      value={draft.ai.nightAggroMult}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, nightAggroMult: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Sức mạnh Đêm (×)" helpKey="nightMultipliers" />
                    <AdminNumericInput
                      allowDecimal
                      min={0.5}
                      max={2.5}
                      step={0.05}
                      value={draft.ai.nightStatMult}
                      onChange={(v) => setDraft((p) => ({ ...p, ai: { ...p.ai, nightStatMult: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SKILLS & BOSS PHASES */}
          {inspectorTab === 'SKILLS_BOSS' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 space-y-2.5">
                <div className="text-xs font-bold text-amber-300">Đòn Đánh Đặc Biệt (Đạn / Lao Vồ)</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <FieldHelpLabel label="Loại đạn tầm xa" helpKey="mobProjectile" />
                    <select
                      value={draft.skills.projectileKind}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          skills: { ...p.skills, projectileKind: e.target.value as CreatureProjectileKind },
                        }))
                      }
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                    >
                      {CREATURE_PROJECTILE_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tốc độ đạn (m/s)" helpKey="mobProjectile" />
                    <AdminNumericInput
                      allowDecimal
                      min={4}
                      max={35}
                      step={0.5}
                      value={draft.skills.projectileSpeed}
                      onChange={(v) => setDraft((p) => ({ ...p, skills: { ...p.skills, projectileSpeed: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tốc độ lao vồ (m/s)" helpKey="lungeConfig" />
                    <AdminNumericInput
                      allowDecimal
                      min={5}
                      max={30}
                      step={0.5}
                      value={draft.skills.lungeSpeed}
                      onChange={(v) => setDraft((p) => ({ ...p, skills: { ...p.skills, lungeSpeed: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                    />
                  </div>
                </div>
              </div>

              <div
                className={`rounded-xl border p-2.5 space-y-2.5 ${
                  isBoss
                    ? 'border-rose-500/35 bg-rose-950/15'
                    : 'border-stone-800 bg-stone-950/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-xs font-bold ${
                      isBoss ? 'text-rose-300' : 'text-stone-400'
                    }`}
                  >
                    Kỹ năng &amp; Giai đoạn Boss {!isBoss && '(Chỉ dành cho phân loại BOSS)'}
                  </span>
                  {!isBoss && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-stone-700 bg-stone-900/90 px-2 py-0.5 text-[10px] font-bold text-stone-400">
                      <Lock className="w-3 h-3 text-stone-400" />
                      Đã khóa cho Quái thường
                    </span>
                  )}
                </div>

                {!isBoss && (
                  <div className="rounded-lg border border-stone-800 bg-stone-900/75 px-2.5 py-2 text-[11px] text-stone-400 leading-relaxed">
                    Sinh vật đang thuộc phân loại <strong className="text-emerald-300">Quái thường (MOB)</strong> nên không thể chọn kỹ năng Boss hoặc cấu hình Phase 2. Hãy tạo mới bằng nút <strong className="text-rose-300">Tạo Boss</strong> hoặc chuyển phân loại sang <strong className="text-rose-300">BOSS</strong> ở tab <em>Cơ bản &amp; 3D</em> để mở khóa mục này.
                  </div>
                )}

                {/* === MODEL-EMBEDDED BOSS SKILLS === */}
                <div className={`rounded-xl border border-cyan-500/30 bg-cyan-950/10 p-3 space-y-2.5 ${!isBoss ? 'opacity-45 select-none pointer-events-none' : ''}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Box className="w-3.5 h-3.5 text-cyan-400" />
                      <FieldHelpLabel
                        label={`Kỹ năng từ Model (${embeddedSkills.length})`}
                        helpKey="bossEmbeddedSkills"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!isBoss}
                      onClick={() => {
                        const ownerId = draft.id || draft.slug || 'boss';
                        const fromMeta = Array.isArray(draft.modelMeta?.detectedBossSkills)
                          ? draft.modelMeta.detectedBossSkills
                          : [];
                        const detected =
                          fromMeta.length > 0
                            ? rekeyEmbeddedSkills(fromMeta, ownerId).skills
                            : extractBossSkillsFromGltf(null, mergedGlbClips, ownerId);
                        const mergeRes = mergeEmbeddedSkills(embeddedSkills, detected);
                        const removedSet = new Set(mergeRes.removed);
                        setDraft((prev) => ({
                          ...prev,
                          skills: {
                            ...prev.skills,
                            embeddedSkills: mergeRes.merged,
                            skillSlots: Array.isArray(prev.skills.skillSlots)
                              ? prev.skills.skillSlots.filter((sl) => !removedSet.has(sl.skillId))
                              : prev.skills.skillSlots,
                            phases: Array.isArray(prev.skills.phases)
                              ? prev.skills.phases.map((ph) =>
                                  removedSet.has(ph.onEnterSkillId) ? { ...ph, onEnterSkillId: '' } : ph
                                )
                              : prev.skills.phases,
                          },
                        }));
                        const extrasCount = mergeRes.merged.filter((s) => s.source === 'GLB_EXTRAS').length;
                        const clipCount = mergeRes.merged.filter((s) => s.source === 'GLB_CLIP').length;
                        pushToast(
                          'ok',
                          mergeRes.merged.length > 0
                            ? `Quét lại thành công: ${mergeRes.merged.length} kỹ năng (Extras: ${extrasCount}, Clip: ${clipCount}), +${mergeRes.added.length} mới, −${mergeRes.removed.length} gỡ, ${mergeRes.kept.length} giữ bản chỉnh tay.`
                            : 'Model hiện tại không có extras.luminaBossSkills hoặc clip Skill_* nào.'
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-900/50 px-2 py-1 text-[11px] font-semibold text-cyan-200 transition"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Quét lại từ model
                    </button>
                  </div>

                  {embeddedSkills.length === 0 ? (
                    <p className="text-[11px] text-stone-400">
                      Chưa phát hiện kỹ năng nhúng trong model hiện tại. Upload file <code className="text-cyan-300">.glb</code> có{' '}
                      <code className="text-cyan-300">extras.luminaBossSkills</code> hoặc animation có tiền tố{' '}
                      <code className="text-cyan-300">Skill_</code> (hoặc tải mẫu Boss Titan ở mục Model 3D để thử).
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {embeddedSkills.map((emb) => {
                        const meta = SKILL_DELIVERY_META[emb.deliveryType];
                        const isEnabled = effectiveSkillSlots.some((sl) => sl.skillId === emb.id);
                        return (
                          <div
                            key={emb.id}
                            className={`rounded-xl border p-2.5 space-y-2 transition ${
                              isEnabled
                                ? 'border-cyan-400/60 bg-cyan-950/25'
                                : 'border-stone-800 bg-stone-950/75'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span
                                  className="rounded px-1.5 py-0.5 text-[9px] font-bold text-stone-950 shrink-0"
                                  style={{ backgroundColor: meta?.badgeColor || '#f59e0b' }}
                                >
                                  {meta?.name.vi || emb.deliveryType}
                                </span>
                                <span className="text-xs font-bold text-stone-100 truncate">
                                  {emb.name.vi}
                                </span>
                                <span className="rounded bg-cyan-950/80 border border-cyan-500/35 px-1.5 py-0.5 text-[9px] font-mono text-cyan-200">
                                  {emb.source === 'GLB_EXTRAS' ? 'Extras' : 'Clip'}
                                  {emb.sourceClip ? ` · ${emb.sourceClip}` : ''}
                                </span>
                                {emb.adminEdited && (
                                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                                    Đã chỉnh
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <label className="inline-flex items-center gap-1.5 rounded-md border border-stone-700 bg-stone-900 px-2 py-0.5 text-[10px] font-bold text-stone-200 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={isEnabled}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        if (!effectiveSkillSlots.some((sl) => sl.skillId === emb.id)) {
                                          updateBossSlots([...effectiveSkillSlots, slotFromEmbedded(emb)]);
                                        }
                                      } else {
                                        updateBossSlots(effectiveSkillSlots.filter((sl) => sl.skillId !== emb.id));
                                      }
                                    }}
                                    className="accent-cyan-400"
                                  />
                                  <span className={isEnabled ? 'text-cyan-300' : 'text-stone-400'}>
                                    Bật cho Boss
                                  </span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDemoSkillModal({
                                      skill: emb,
                                      animClip: emb.sourceClip || '',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                                  title="Xem Demo 3D kỹ năng từ model"
                                >
                                  <Play className="w-2.5 h-2.5 fill-current" />
                                  Demo 3D
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingEmbeddedSkill(emb)}
                                  className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-900/50 px-2 py-0.5 text-[10px] font-bold text-cyan-200"
                                  title="Chỉnh thông số riêng trên Boss này"
                                >
                                  <Pencil className="w-2.5 h-2.5" />
                                  Chỉnh
                                </button>
                                <button
                                  type="button"
                                  disabled={copyingEmbeddedId === emb.id}
                                  onClick={async () => {
                                    setCopyingEmbeddedId(emb.id);
                                    try {
                                      const suffix = Date.now().toString(36).slice(-4);
                                      const libCopy = sanitizeSkillDefinition({
                                        ...structuredClone(emb),
                                        id: `skill_${emb.slug}_${suffix}`,
                                        slug: sanitizeSkillSlug(`${emb.slug}_${suffix}`),
                                        isBuiltin: false,
                                      });
                                      const res = await fetch('/api/admin/skills', {
                                        method: 'POST',
                                        headers: {
                                          'Content-Type': 'application/json',
                                          Authorization: `Bearer ${getAdminToken() || ''}`,
                                        },
                                        body: JSON.stringify({ skill: libCopy }),
                                      });
                                      const data = await res.json();
                                      if (!res.ok || !data.ok) {
                                        pushToast('err', data.error || 'Không thể sao chép vào Kho Kỹ Năng.');
                                      } else {
                                        if (Array.isArray(data.skills)) {
                                          applyLiveSkills(data.skills, data.version);
                                        }
                                        pushToast('ok', `Đã sao chép "${emb.name.vi}" vào Kho Kỹ Năng chung!`);
                                      }
                                    } catch {
                                      pushToast('err', 'Lỗi kết nối khi sao chép vào Kho Kỹ Năng.');
                                    } finally {
                                      setCopyingEmbeddedId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-stone-700 bg-stone-900 hover:bg-stone-800 px-2 py-0.5 text-[10px] font-semibold text-stone-300 disabled:opacity-50"
                                  title="Sao chép kỹ năng này vào Kho Kỹ Năng chung để dùng cho Boss khác"
                                >
                                  <Copy className="w-2.5 h-2.5" />
                                  Sao chép vào Kho
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-stone-400">
                              <span>{emb.payload.damageMult}× ATK</span>
                              <span>• CD {emb.timing.cooldownSec}s</span>
                              <span>• Telegraph {emb.timing.telegraphSec}s</span>
                              <span>• Gợi ý: P{emb.suggestedSlot.enabledPhases.join(',')} · W{emb.suggestedSlot.weight} · Prio {emb.suggestedSlot.priority}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* === DYNAMIC BOSS SKILL SLOTS === */}
                <div className={`space-y-2 ${!isBoss ? 'opacity-45 select-none pointer-events-none' : ''}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldHelpLabel
                      label={`Bộ Kỹ Năng Boss Động (${effectiveSkillSlots.length} chiêu)`}
                      helpKey="bossSkillSlots"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={addSkillPickerId}
                        disabled={!isBoss}
                        onChange={(e) => {
                          const id = e.target.value;
                          if (!id) return;
                          if (!effectiveSkillSlots.some((s) => s.skillId === id)) {
                            updateBossSlots([
                              ...effectiveSkillSlots,
                              {
                                skillId: id,
                                enabledPhases: effectivePhases.map((ph) => ph.phase),
                                weight: 100,
                                priority: 1,
                                cooldownOverrideSec: null,
                                damageMultOverride: null,
                                animClipOverride: '',
                              },
                            ]);
                          }
                          setAddSkillPickerId('');
                        }}
                        className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-[11px] text-stone-100"
                      >
                        <option value="">+ Thêm kỹ năng từ Kho...</option>
                        {skillCatalog
                          .filter((sk) => !effectiveSkillSlots.some((sl) => sl.skillId === sk.id))
                          .map((sk) => (
                            <option key={sk.id} value={sk.id}>
                              {sk.name.vi} ({SKILL_DELIVERY_META[sk.deliveryType]?.name.vi || sk.deliveryType})
                            </option>
                          ))}
                      </select>

                      <button
                        type="button"
                        disabled={!isBoss}
                        onClick={() => setQuickCreateSkillOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 px-2.5 py-1 text-[11px] font-bold transition"
                      >
                        <Plus className="w-3 h-3" />
                        Tạo nhanh kỹ năng
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {effectiveSkillSlots.map((slot, idx) => {
                      const def = embeddedById[slot.skillId] || skillById[slot.skillId];
                      const isFromModel = isEmbeddedSkillId(slot.skillId);
                      const meta = def ? SKILL_DELIVERY_META[def.deliveryType] : null;
                      return (
                        <div
                          key={`${slot.skillId}-${idx}`}
                          className={`rounded-xl border bg-stone-950/80 p-2.5 space-y-2 ${
                            isFromModel ? 'border-cyan-500/40' : 'border-rose-500/30'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="rounded px-1.5 py-0.5 text-[9px] font-bold text-stone-950 shrink-0"
                                style={{ backgroundColor: meta?.badgeColor || '#f59e0b' }}
                              >
                                {meta?.name.vi || def?.deliveryType || 'SKILL'}
                              </span>
                              <span className="text-xs font-bold text-stone-100 truncate">
                                {def?.name.vi || slot.skillId}
                              </span>
                              {isFromModel && (
                                <span className="rounded bg-cyan-500/20 border border-cyan-400/40 px-1 py-0.5 text-[9px] font-semibold text-cyan-200 shrink-0">
                                  Từ model
                                </span>
                              )}
                              {def && (
                                <span className="text-[10px] font-mono text-stone-400">
                                  {def.payload.damageMult}× ATK • CD {def.timing.cooldownSec}s
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              {def && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDemoSkillModal({
                                      skill: def,
                                      animClip: slot.animClipOverride || '',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                                  title="Xem Demo 3D chính Boss này thi triển chiêu"
                                >
                                  <Play className="w-2.5 h-2.5 fill-current" />
                                  Demo 3D
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  updateBossSlots(effectiveSkillSlots.filter((_, i) => i !== idx))
                                }
                                className="rounded-md border border-rose-500/35 bg-rose-950/30 p-1 text-rose-300 hover:bg-rose-900/40"
                                title="Gỡ kỹ năng này khỏi Boss"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                            {/* Phase toggles */}
                            <div className="sm:col-span-4 space-y-1">
                              <FieldHelpLabel label="Dùng ở Phase" helpKey="bossSlotPhases" />
                              <div className="flex flex-wrap gap-1">
                                {effectivePhases.map((ph) => {
                                  const active = slot.enabledPhases.includes(ph.phase);
                                  return (
                                    <button
                                      key={ph.phase}
                                      type="button"
                                      onClick={() => {
                                        const next = active
                                          ? slot.enabledPhases.filter((p) => p !== ph.phase)
                                          : [...slot.enabledPhases, ph.phase].sort((a, b) => a - b);
                                        if (next.length === 0) return;
                                        const copy = [...effectiveSkillSlots];
                                        copy[idx] = { ...slot, enabledPhases: next };
                                        updateBossSlots(copy);
                                      }}
                                      className={`rounded border px-2 py-0.5 text-[10px] font-bold transition ${
                                        active
                                          ? 'border-rose-400/70 bg-rose-500/25 text-rose-100'
                                          : 'border-stone-800 bg-stone-900 text-stone-500'
                                      }`}
                                    >
                                      P{ph.phase}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Weight */}
                            <div className="sm:col-span-2 space-y-1">
                              <FieldHelpLabel label="Trọng số" helpKey="bossSlotWeight" />
                              <AdminNumericInput
                                min={10}
                                max={200}
                                step={10}
                                value={slot.weight}
                                onChange={(v) => {
                                  const copy = [...effectiveSkillSlots];
                                  copy[idx] = { ...slot, weight: v };
                                  updateBossSlots(copy);
                                }}
                                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                              />
                            </div>

                            {/* Priority */}
                            <div className="sm:col-span-2 space-y-1">
                              <FieldHelpLabel label="Ưu tiên" helpKey="bossSlotPriority" />
                              <AdminNumericInput
                                min={0}
                                max={10}
                                step={1}
                                value={slot.priority}
                                onChange={(v) => {
                                  const copy = [...effectiveSkillSlots];
                                  copy[idx] = { ...slot, priority: v };
                                  updateBossSlots(copy);
                                }}
                                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                              />
                            </div>

                            {/* Animation Clip Override from Boss .glb */}
                            <div className="sm:col-span-4 space-y-1">
                              <FieldHelpLabel label="Animation Clip (.glb)" helpKey="bossSlotAnimClip" />
                              <select
                                value={slot.animClipOverride || ''}
                                onChange={(e) => {
                                  const copy = [...effectiveSkillSlots];
                                  copy[idx] = { ...slot, animClipOverride: e.target.value };
                                  updateBossSlots(copy);
                                }}
                                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-[11px] text-stone-100"
                              >
                                <option value="">(Tự động theo chiêu)</option>
                                {mergedGlbClips.map((c) => (
                                  <option key={c.name} value={c.name}>
                                    {c.name} ({c.durationSec.toFixed(1)}s)
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* === DYNAMIC MULTI-PHASE (2-4 PHASES) === */}
                <div className={`space-y-2 pt-2 border-t border-stone-800/80 ${!isBoss ? 'opacity-45 select-none pointer-events-none' : ''}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldHelpLabel
                      label={`Cấu hình Đa Giai Đoạn (${effectivePhases.length} Phase)`}
                      helpKey="bossPhasesConfig"
                    />
                    {effectivePhases.length < 4 && (
                      <button
                        type="button"
                        disabled={!isBoss}
                        onClick={() => {
                          const last = effectivePhases[effectivePhases.length - 1];
                          const nextNum = effectivePhases.length + 1;
                          updateBossPhases([
                            ...effectivePhases,
                            {
                              phase: nextNum,
                              hpThreshold: Number(Math.max(0.1, (last?.hpThreshold ?? 0.5) - 0.22).toFixed(2)),
                              atkMult: Number(((last?.atkMult ?? 1.25) + 0.2).toFixed(2)),
                              speedMult: Number(((last?.speedMult ?? 1.2) + 0.15).toFixed(2)),
                              onEnterSkillId: '',
                            },
                          ]);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/50 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1 text-[11px] font-bold text-rose-200"
                      >
                        <Plus className="w-3 h-3" />
                        Thêm Phase {effectivePhases.length + 1}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {effectivePhases.map((ph, pIdx) => (
                      <div
                        key={ph.phase}
                        className="rounded-xl border border-stone-800 bg-stone-950/75 p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-end"
                      >
                        <div className="col-span-2 sm:col-span-2 flex items-center justify-between">
                          <span className="rounded-md bg-rose-500/20 border border-rose-400/40 px-2 py-1 text-[11px] font-bold text-rose-200">
                            Phase {ph.phase}
                          </span>
                          {pIdx >= 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateBossPhases(
                                  effectivePhases
                                    .filter((_, i) => i !== pIdx)
                                    .map((x, i) => ({ ...x, phase: i + 1 }))
                                )
                              }
                              className="text-rose-400 hover:text-rose-200 p-1"
                              title="Xóa Phase này"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <div className="sm:col-span-2 space-y-1">
                          <FieldHelpLabel label="Ngưỡng HP" helpKey="creatureBossPhaseThreshold" />
                          <AdminNumericInput
                            allowDecimal
                            disabled={!isBoss || pIdx === 0}
                            min={0.05}
                            max={1.0}
                            step={0.05}
                            value={ph.hpThreshold}
                            onChange={(v) => {
                              const copy = [...effectivePhases];
                              copy[pIdx] = { ...ph, hpThreshold: v };
                              updateBossPhases(copy);
                            }}
                            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100 disabled:opacity-50"
                          />
                        </div>

                        <div className="sm:col-span-2 space-y-1">
                          <FieldHelpLabel label="ATK (×)" helpKey="creatureBossPhaseAtkMult" />
                          <AdminNumericInput
                            allowDecimal
                            disabled={!isBoss}
                            min={0.5}
                            max={4.0}
                            step={0.05}
                            value={ph.atkMult}
                            onChange={(v) => {
                              const copy = [...effectivePhases];
                              copy[pIdx] = { ...ph, atkMult: v };
                              updateBossPhases(copy);
                            }}
                            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                          />
                        </div>

                        <div className="sm:col-span-2 space-y-1">
                          <FieldHelpLabel label="Tốc độ (×)" helpKey="creatureBossPhaseSpeedMult" />
                          <AdminNumericInput
                            allowDecimal
                            disabled={!isBoss}
                            min={0.5}
                            max={3.0}
                            step={0.05}
                            value={ph.speedMult}
                            onChange={(v) => {
                              const copy = [...effectivePhases];
                              copy[pIdx] = { ...ph, speedMult: v };
                              updateBossPhases(copy);
                            }}
                            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                          />
                        </div>

                        <div className="col-span-2 sm:col-span-4 space-y-1">
                          <FieldHelpLabel label="Chiêu mở màn Phase" helpKey="bossPhaseOnEnterSkill" />
                          <select
                            value={ph.onEnterSkillId || ''}
                            disabled={!isBoss || pIdx === 0}
                            onChange={(e) => {
                              const copy = [...effectivePhases];
                              copy[pIdx] = { ...ph, onEnterSkillId: e.target.value };
                              updateBossPhases(copy);
                            }}
                            className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-[11px] text-stone-100 disabled:opacity-50"
                          >
                            <option value="">(Không có)</option>
                            {embeddedSkills.length > 0 && (
                              <optgroup label="Kỹ năng từ Model">
                                {embeddedSkills.map((sk) => (
                                  <option key={sk.id} value={sk.id}>
                                    [Model] {sk.name.vi}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <optgroup label="Kho Kỹ Năng">
                              {skillCatalog.map((sk) => (
                                <option key={sk.id} value={sk.id}>
                                  {sk.name.vi}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-stone-800/80 ${!isBoss ? 'opacity-45 select-none' : ''}`}>
                  <div className="space-y-1 sm:col-span-2">
                    <FieldHelpLabel label="Quái Triệu Hồi từ Kho" helpKey="bossSummon" />
                    <select
                      value={draft.skills.summonCreatureId}
                      disabled={!isBoss}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, skills: { ...p.skills, summonCreatureId: e.target.value } }))
                      }
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100 disabled:cursor-not-allowed"
                    >
                      {availableMobsForSummon.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name.vi} ({m.slug})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Số lượng triệu hồi" helpKey="bossSummon" />
                    <AdminNumericInput
                      disabled={!isBoss}
                      min={1}
                      max={8}
                      step={1}
                      value={draft.skills.summonCount}
                      onChange={(v) => setDraft((p) => ({ ...p, skills: { ...p.skills, summonCount: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldHelpLabel label="Bán kính Đấu trường (m)" helpKey="defaultArenaRadius" />
                    <AdminNumericInput
                      allowDecimal
                      disabled={!isBoss}
                      min={10}
                      max={34}
                      step={0.5}
                      value={draft.skills.defaultArenaRadius}
                      onChange={(v) => setDraft((p) => ({ ...p, skills: { ...p.skills, defaultArenaRadius: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* Edit Embedded Model Skill Modal */}
                {editingEmbeddedSkill && (
                  <EditEmbeddedSkillModal
                    skill={editingEmbeddedSkill}
                    lockedBoss={draft}
                    creatures={creatures}
                    onClose={() => setEditingEmbeddedSkill(null)}
                    onSave={(updated) => {
                      setDraft((prev) => ({
                        ...prev,
                        skills: {
                          ...prev.skills,
                          embeddedSkills: (prev.skills.embeddedSkills || []).map((s) =>
                            s.id === updated.id ? updated : s
                          ),
                        },
                      }));
                      pushToast(
                        'ok',
                        `Đã cập nhật kỹ năng từ model "${updated.name.vi}" (nhớ bấm Lưu & Đồng bộ Live để áp dụng)!`
                      );
                    }}
                  />
                )}

                {/* Quick Create Skill Modal */}
                {quickCreateSkillOpen && (
                  <QuickCreateSkillModal
                    token={getAdminToken() || ''}
                    lockedBoss={draft}
                    creatures={creatures}
                    onClose={() => setQuickCreateSkillOpen(false)}
                    onCreated={(newSkill) => {
                      updateBossSlots([
                        ...effectiveSkillSlots,
                        {
                          skillId: newSkill.id,
                          enabledPhases: effectivePhases.map((ph) => ph.phase),
                          weight: 100,
                          priority: 1,
                          cooldownOverrideSec: null,
                          damageMultOverride: null,
                          animClipOverride: '',
                        },
                      ]);
                      pushToast('ok', `Đã tạo & gắn kỹ năng "${newSkill.name.vi}" cho Boss!`);
                    }}
                  />
                )}

                {/* 3D Boss Skill Demo Modal for any attached skill */}
                {demoSkillModal && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
                    <div className="w-full max-w-3xl rounded-2xl border border-amber-500/40 bg-stone-950 p-4 shadow-2xl space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-amber-400" />
                          <h3 className="text-sm font-bold text-stone-100">
                            Demo 3D: {draft.name.vi} thi triển &ldquo;{demoSkillModal.skill.name.vi}&rdquo;
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDemoSkillModal(null)}
                          className="rounded-lg p-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <BossSkillPreview3D
                        skill={demoSkillModal.skill}
                        bosses={creatures}
                        lockedBoss={draft}
                        animClipOverride={demoSkillModal.animClip}
                        className="h-96"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: REWARDS & LOOT */}
          {inspectorTab === 'REWARDS' && (
            <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-2.5 space-y-2.5">
              <div className="text-xs font-bold text-amber-300">Phần thưởng, Rơi đồ (Shared FFA) &amp; Hồi sinh</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <FieldHelpLabel label="Kinh nghiệm (EXP)" helpKey="creatureExpReward" />
                  <AdminNumericInput
                    min={0}
                    max={100000}
                    step={5}
                    value={draft.rewards.expReward}
                    onChange={(v) => setDraft((p) => ({ ...p, rewards: { ...p.rewards, expReward: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Vàng/Ember Tối thiểu" helpKey="creatureEmberRange" />
                  <AdminNumericInput
                    min={0}
                    max={50000}
                    step={1}
                    value={draft.rewards.emberMin}
                    onChange={(v) => setDraft((p) => ({ ...p, rewards: { ...p.rewards, emberMin: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Vàng/Ember Tối đa" helpKey="creatureEmberRange" />
                  <AdminNumericInput
                    min={0}
                    max={100000}
                    step={1}
                    value={draft.rewards.emberMax}
                    onChange={(v) => setDraft((p) => ({ ...p, rewards: { ...p.rewards, emberMax: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Tỉ lệ rơi Bình Máu (0–1)" helpKey="creatureDropChances" />
                  <AdminNumericInput
                    allowDecimal
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.rewards.potionDropChance}
                    onChange={(v) => setDraft((p) => ({ ...p, rewards: { ...p.rewards, potionDropChance: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Tỉ lệ rơi Vũ Khí (0–1)" helpKey="creatureDropChances" />
                  <AdminNumericInput
                    allowDecimal
                    min={0}
                    max={1}
                    step={0.02}
                    value={draft.rewards.weaponDropChance}
                    onChange={(v) => setDraft((p) => ({ ...p, rewards: { ...p.rewards, weaponDropChance: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                  />
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Độ hiếm Vũ khí tối thiểu" helpKey="creatureDropChances" />
                  <select
                    value={draft.rewards.minWeaponRarity}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        rewards: { ...p.rewards, minWeaponRarity: e.target.value as CreatureWeaponRarity },
                      }))
                    }
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                  >
                    {WEAPON_RARITY_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <FieldHelpLabel label="Thời gian hồi sinh (giây)" helpKey="creatureRespawnSec" />
                  <AdminNumericInput
                    min={0}
                    max={7200}
                    step={1}
                    value={draft.rewards.respawnSec}
                    onChange={(v) => setDraft((p) => ({ ...p, rewards: { ...p.rewards, respawnSec: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                  />
                </div>
              </div>

              {/* Dynamic Mana Stone & Item Loot Drop Table */}
              <div className="pt-2.5 border-t border-stone-800 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <FieldHelpLabel
                      label="Bảng Ma Thạch & Vật Phẩm Rớt Ra khi bị giết (Set động từng quái)"
                      helpKey="creatureLootDrops"
                      showInlineHint
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const defaultItem = liveItems.find((i) => i.itemType === 'MANA_STONE')?.id || 'mana_stone_fragment';
                      const nextDrops = [
                        ...(draft.rewards.lootDrops ?? []),
                        { itemId: defaultItem, dropChance: 1.0, minQty: 1, maxQty: 2 },
                      ];
                      setDraft((p) => ({ ...p, rewards: { ...p.rewards, lootDrops: nextDrops } }));
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400 text-[11px] font-bold text-purple-100 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm vật phẩm rớt
                  </button>
                </div>

                {(draft.rewards.lootDrops ?? []).length === 0 ? (
                  <div className="text-[11px] text-stone-500 italic py-2">
                    Chưa có dòng rớt đồ riêng — sẽ dùng Ma Thạch mặc định theo loại quái.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {(draft.rewards.lootDrops ?? []).map((entry, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-1.5 items-center p-1.5 rounded-lg bg-stone-900/90 border border-stone-800"
                      >
                        <select
                          value={entry.itemId}
                          onChange={(e) => {
                            const next = [...(draft.rewards.lootDrops ?? [])];
                            next[idx] = { ...next[idx], itemId: e.target.value };
                            setDraft((p) => ({ ...p, rewards: { ...p.rewards, lootDrops: next } }));
                          }}
                          className="col-span-5 rounded bg-stone-950 border border-stone-700 px-2 py-1 text-[11px] text-stone-100"
                        >
                          {liveItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              [{ITEM_TYPE_META[it.itemType]?.label.vi || it.itemType}] {it.name.vi}
                            </option>
                          ))}
                        </select>
                        <div className="col-span-2 flex items-center gap-1">
                          <span className="text-[9px] text-stone-400">%</span>
                          <AdminNumericInput
                            allowDecimal
                            min={0}
                            max={100}
                            step={5}
                            value={Math.round(entry.dropChance * 100)}
                            onChange={(v) => {
                              const next = [...(draft.rewards.lootDrops ?? [])];
                              next[idx] = { ...next[idx], dropChance: Math.max(0, Math.min(1, v / 100)) };
                              setDraft((p) => ({ ...p, rewards: { ...p.rewards, lootDrops: next } }));
                            }}
                            className="w-full rounded bg-stone-950 border border-stone-700 px-1.5 py-1 text-[11px] font-mono text-amber-200"
                          />
                        </div>
                        <div className="col-span-2 flex items-center gap-1">
                          <span className="text-[9px] text-stone-400">Min</span>
                          <AdminNumericInput
                            min={1}
                            max={999}
                            step={1}
                            value={entry.minQty}
                            onChange={(v) => {
                              const next = [...(draft.rewards.lootDrops ?? [])];
                              next[idx] = { ...next[idx], minQty: v, maxQty: Math.max(v, next[idx].maxQty) };
                              setDraft((p) => ({ ...p, rewards: { ...p.rewards, lootDrops: next } }));
                            }}
                            className="w-full rounded bg-stone-950 border border-stone-700 px-1.5 py-1 text-[11px] font-mono text-stone-100"
                          />
                        </div>
                        <div className="col-span-2 flex items-center gap-1">
                          <span className="text-[9px] text-stone-400">Max</span>
                          <AdminNumericInput
                            min={entry.minQty}
                            max={999}
                            step={1}
                            value={entry.maxQty}
                            onChange={(v) => {
                              const next = [...(draft.rewards.lootDrops ?? [])];
                              next[idx] = { ...next[idx], maxQty: Math.max(next[idx].minQty, v) };
                              setDraft((p) => ({ ...p, rewards: { ...p.rewards, lootDrops: next } }));
                            }}
                            className="w-full rounded bg-stone-950 border border-stone-700 px-1.5 py-1 text-[11px] font-mono text-stone-100"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = (draft.rewards.lootDrops ?? []).filter((_, i) => i !== idx);
                            setDraft((p) => ({ ...p, rewards: { ...p.rewards, lootDrops: next } }));
                          }}
                          className="col-span-1 p-1 rounded bg-rose-950/70 hover:bg-rose-900/70 text-rose-300 flex items-center justify-center"
                          title="Xóa dòng"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
