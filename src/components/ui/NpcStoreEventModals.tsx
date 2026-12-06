import { useMemo, useState } from 'react';
import { localizeText } from '../../../shared/index.mjs';
import {
  getManifestCurrencies,
  getManifestEvents,
  getManifestItems,
  getManifestNpcs,
  getManifestRepairRules,
  getManifestStores,
} from '../../data/worldManifest';
import { useGameStore } from '../../store/useGameStore';
import { usePhase3Store } from '../../store/usePhase3Store';
import { usePhase6Store } from '../../store/usePhase6Store';

export function NpcStoreEventModals() {
  const started = useGameStore((s) => s.started);
  const language = useGameStore((s) => s.language);
  const player = useGameStore((s) => s.player);

  const nearbyTarget = usePhase6Store((s) => s.nearbyTarget);
  const modalOpen = usePhase6Store((s) => s.modalOpen);
  const modalTab = usePhase6Store((s) => s.modalTab);
  const activeNpcId = usePhase6Store((s) => s.activeNpcId);
  const activeStoreId = usePhase6Store((s) => s.activeStoreId);
  const dialogueLoading = usePhase6Store((s) => s.dialogueLoading);
  const activeDialogue = usePhase6Store((s) => s.activeDialogue);
  const currentDialogueNodeId = usePhase6Store((s) => s.currentDialogueNodeId);
  const storeBusyOfferId = usePhase6Store((s) => s.storeBusyOfferId);
  const eventsModalOpen = usePhase6Store((s) => s.eventsModalOpen);
  const eventsLoading = usePhase6Store((s) => s.eventsLoading);
  const eventProgressById = usePhase6Store((s) => s.eventProgressById);
  const claimingEventId = usePhase6Store((s) => s.claimingEventId);

  const openNpcInteraction = usePhase6Store((s) => s.openNpcInteraction);
  const openWorldStore = usePhase6Store((s) => s.openWorldStore);
  const setModalTab = usePhase6Store((s) => s.setModalTab);
  const setDialogueNode = usePhase6Store((s) => s.setDialogueNode);
  const closeNpcOrStoreModal = usePhase6Store((s) => s.closeNpcOrStoreModal);
  const buyOffer = usePhase6Store((s) => s.buyOffer);
  const setEventsModalOpen = usePhase6Store((s) => s.setEventsModalOpen);
  const claimEvent = usePhase6Store((s) => s.claimEvent);

  const repairDurableWeapon = usePhase3Store((s) => s.repairDurableWeapon);
  const [repairBusyId, setRepairBusyId] = useState<string | null>(null);

  const lang: 'vi' | 'en' = language === 'en' ? 'en' : 'vi';

  const npcDef = useMemo(
    () => (activeNpcId ? getManifestNpcs().find((n) => n.id === activeNpcId) ?? null : null),
    [activeNpcId]
  );
  const storeDef = useMemo(
    () => (activeStoreId ? getManifestStores().find((s) => s.id === activeStoreId) ?? null : null),
    [activeStoreId]
  );
  const itemsById = useMemo(
    () => new Map(getManifestItems().map((it) => [it.id, it])),
    [modalOpen, eventsModalOpen]
  );
  const currenciesById = useMemo(
    () => new Map(getManifestCurrencies().map((c) => [c.id, c])),
    [modalOpen, eventsModalOpen]
  );
  const repairRules = useMemo(() => getManifestRepairRules(), [modalOpen]);
  const eventsList = useMemo(() => getManifestEvents().filter((e) => e.isActive), [eventsModalOpen, started]);

  if (!started) return null;

  const hasBlacksmithRole = Boolean(
    npcDef?.npcRoles.includes('BLACKSMITH_REPAIR') || activeStoreId === 'store_sanctuary_merchant'
  );
  const currentNode =
    activeDialogue?.dialogueTree?.nodes && currentDialogueNodeId
      ? activeDialogue.dialogueTree.nodes[currentDialogueNodeId] ?? null
      : null;

  const durableWeapons = [
    ...(player.equippedMelee && !player.equippedMelee.isUnarmed ? [player.equippedMelee] : []),
    ...(player.equippedBow ? [player.equippedBow] : []),
    ...player.inventory.filter(
      (w) =>
        w &&
        !w.isUnarmed &&
        w.id !== player.equippedMelee?.id &&
        w.id !== player.equippedBow?.id
    ),
  ].filter((w) => Number(w.maxDurability || 0) > 0);

  const getItemLabel = (refId: string) => {
    const it = itemsById.get(refId);
    if (it) return localizeText(it.name, lang);
    const cur = currenciesById.get(refId);
    if (cur) return localizeText(cur.name, lang);
    return refId;
  };

  const luminaBal = Number(player.currencies?.lumina_shard ?? player.embers ?? 0);

  return (
    <>
      {/* Events HUD Trigger Button (Responsive Desktop + Mobile Landscape, >= 44px touch target) */}
      <button
        type="button"
        onClick={() => setEventsModalOpen(true)}
        className="fixed right-3 top-16 sm:right-4 sm:top-20 z-30 min-h-[44px] px-3 py-2 rounded-xl bg-amber-950/85 hover:bg-amber-900/95 border border-amber-400/60 text-amber-100 text-xs font-bold shadow-lg backdrop-blur-sm flex items-center gap-1.5 select-none"
      >
        <span>🏆</span>
        <span>{lang === 'vi' ? 'Sự Kiện' : 'Events'}</span>
        {eventsList.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-stone-950 text-[10px] font-extrabold">
            {eventsList.length}
          </span>
        )}
      </button>

      {/* [F] Proximity Interact Prompt (Clickable for Mobile Landscape touch!) */}
      {nearbyTarget && !modalOpen && !eventsModalOpen && (
        <button
          type="button"
          onClick={() => {
            if (nearbyTarget.kind === 'NPC' && nearbyTarget.placementId) {
              void openNpcInteraction(nearbyTarget.placementId, nearbyTarget.id, nearbyTarget.storeId ?? null);
            } else if (nearbyTarget.kind === 'WORLD_STORE') {
              openWorldStore(nearbyTarget.id);
            }
          }}
          className="fixed left-1/2 -translate-x-1/2 bottom-20 sm:bottom-24 z-30 min-h-[44px] px-4 py-2 rounded-full bg-stone-950/90 hover:bg-amber-950/95 border border-amber-400 text-amber-100 text-xs sm:text-sm font-bold shadow-xl backdrop-blur-sm flex items-center gap-2 select-none"
        >
          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 font-mono text-xs font-extrabold">
            F
          </span>
          <span>
            {nearbyTarget.kind === 'NPC'
              ? lang === 'vi'
                ? `Nói chuyện: ${localizeText(nearbyTarget.name, lang)}`
                : `Talk to: ${localizeText(nearbyTarget.name, lang)}`
              : lang === 'vi'
              ? `Mở Cửa Hàng: ${localizeText(nearbyTarget.name, lang)}`
              : `Open Store: ${localizeText(nearbyTarget.name, lang)}`}
          </span>
        </button>
      )}

      {/* NPC Dialogue / Store Barter / Blacksmith Repair Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-stone-950 border border-amber-500/50 text-stone-100 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-stone-800 bg-stone-900/80">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-amber-300 truncate">
                  {npcDef
                    ? localizeText(npcDef.name, lang)
                    : storeDef
                    ? localizeText(storeDef.name, lang)
                    : lang === 'vi'
                    ? 'Tương Tác'
                    : 'Interaction'}
                </h2>
                <p className="text-[11px] text-stone-400 truncate">
                  {lang === 'vi' ? `Quang Thạch: ${luminaBal}` : `Lumina Shards: ${luminaBal}`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeNpcOrStoreModal}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            {/* Tabs */}
            <div className="flex gap-1.5 px-4 pt-2.5 pb-2 border-b border-stone-800 bg-stone-900/40 overflow-x-auto">
              {npcDef && (
                <button
                  type="button"
                  onClick={() => setModalTab('DIALOGUE')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                    modalTab === 'DIALOGUE'
                      ? 'bg-amber-500 text-stone-950'
                      : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                  }`}
                >
                  💬 {lang === 'vi' ? 'Hội Thoại' : 'Dialogue'}
                </button>
              )}
              {storeDef && (
                <button
                  type="button"
                  onClick={() => setModalTab('STORE')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                    modalTab === 'STORE'
                      ? 'bg-amber-500 text-stone-950'
                      : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                  }`}
                >
                  🛒 {lang === 'vi' ? 'Cửa Hàng & Trao Đổi' : 'Store & Barter'}
                </button>
              )}
              {hasBlacksmithRole && (
                <button
                  type="button"
                  onClick={() => setModalTab('REPAIR')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                    modalTab === 'REPAIR'
                      ? 'bg-amber-500 text-stone-950'
                      : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                  }`}
                >
                  ⚒️ {lang === 'vi' ? 'Thợ Rèn Sửa Đồ' : 'Blacksmith Repair'}
                </button>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* TAB 1: LAZY-FETCHED DIALOGUE */}
              {modalTab === 'DIALOGUE' && (
                <div className="space-y-3">
                  {dialogueLoading ? (
                    <div className="text-xs text-stone-400 py-6 text-center">
                      {lang === 'vi' ? 'Đang tải hội thoại...' : 'Loading dialogue...'}
                    </div>
                  ) : currentNode ? (
                    <>
                      <div className="rounded-xl bg-stone-900 border border-amber-500/30 p-3.5 space-y-1.5">
                        <div className="text-xs font-bold text-amber-300">
                          {localizeText(currentNode.speaker, lang)}
                        </div>
                        <p className="text-xs sm:text-sm text-stone-100 leading-relaxed">
                          {localizeText(currentNode.text, lang)}
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(currentNode.choices || []).map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              if (ch.action === 'OPEN_STORE') setModalTab('STORE');
                              else if (ch.action === 'OPEN_REPAIR') setModalTab('REPAIR');
                              else if (ch.action === 'OPEN_EVENTS') {
                                closeNpcOrStoreModal();
                                setEventsModalOpen(true);
                              } else if (ch.action === 'CLOSE') closeNpcOrStoreModal();
                              else if (ch.nextNodeId) setDialogueNode(ch.nextNodeId);
                            }}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-amber-500/20 border border-stone-700 hover:border-amber-400 text-left text-xs font-semibold text-stone-100"
                          >
                            ▸ {localizeText(ch.label, lang)}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-stone-400">
                      {lang === 'vi' ? 'Không có nội dung hội thoại.' : 'No dialogue available.'}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: STORE BARTER */}
              {modalTab === 'STORE' && storeDef && (
                <div className="space-y-2.5">
                  <p className="text-xs text-stone-400">{localizeText(storeDef.description, lang)}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {storeDef.offers.map((offer) => (
                      <div
                        key={offer.offerId}
                        className="rounded-xl bg-stone-900 border border-stone-700/80 p-3 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-amber-200">
                              {getItemLabel(offer.outputRefId)} ×{offer.outputQty}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-stone-300">
                              {offer.outputType}
                            </span>
                          </div>
                          <div className="mt-1.5 text-[11px] text-stone-300 space-y-0.5">
                            <div className="text-stone-400 font-semibold">
                              {lang === 'vi' ? 'Cần:' : 'Cost:'}
                            </div>
                            {offer.costs.map((c, idx) => (
                              <div key={`${offer.offerId}_c_${idx}`}>
                                • {getItemLabel(c.refId)} ×{c.qty}
                              </div>
                            ))}
                          </div>
                          {offer.stockLimitPerPlayer != null && (
                            <div className="mt-1 text-[10px] text-amber-400">
                              {lang === 'vi'
                                ? `Giới hạn: ${offer.stockLimitPerPlayer} lần/người`
                                : `Limit: ${offer.stockLimitPerPlayer} per player`}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={storeBusyOfferId === offer.offerId}
                          onClick={() => void buyOffer(storeDef.id, offer.offerId)}
                          className="min-h-[40px] w-full rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-bold text-xs"
                        >
                          {storeBusyOfferId === offer.offerId
                            ? '...'
                            : lang === 'vi'
                            ? 'Đổi / Mua'
                            : 'Trade / Buy'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: BLACKSMITH REPAIR (`requiresStoreOrNpc = true` rules like Lumina Repair Dust) */}
              {modalTab === 'REPAIR' && hasBlacksmithRole && (
                <div className="space-y-3">
                  <p className="text-xs text-stone-400">
                    {lang === 'vi'
                      ? 'Sử dụng vật phẩm sửa chữa tại Thợ Rèn (ví dụ Bột Quang Thạch hồi 100% độ bền).'
                      : 'Apply Blacksmith repair supplies here (e.g. Lumina Repair Dust restores 100% durability).'}
                  </p>
                  {durableWeapons.length === 0 ? (
                    <div className="text-xs text-stone-400 py-4 text-center">
                      {lang === 'vi' ? 'Không có vũ khí có độ bền để sửa.' : 'No durable weapons to repair.'}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {durableWeapons.map((w) => {
                        const instId = w.instanceId || w.id;
                        const curDur = Number(w.currentDurability ?? w.maxDurability ?? 100);
                        const maxDur = Math.max(1, Number(w.maxDurability ?? 100));
                        return (
                          <div
                            key={instId}
                            className="rounded-xl bg-stone-900 border border-stone-700 p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span>{w.name}</span>
                              <span className="font-mono text-amber-300">
                                {curDur}/{maxDur}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {repairRules.map((rule) => {
                                const haveQty = (player.bagItems || [])
                                  .filter((b) => b.itemId === rule.repairItemId)
                                  .reduce((acc, b) => acc + Number(b.qty || 0), 0);
                                const key = `${instId}:${rule.id}`;
                                return (
                                  <button
                                    key={rule.id}
                                    type="button"
                                    disabled={haveQty <= 0 || repairBusyId === key}
                                    onClick={async () => {
                                      setRepairBusyId(key);
                                      try {
                                        await repairDurableWeapon(instId, rule.repairItemId, true);
                                      } finally {
                                        setRepairBusyId(null);
                                      }
                                    }}
                                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-stone-800 disabled:text-stone-500 text-white text-xs font-bold"
                                  >
                                    {getItemLabel(rule.repairItemId)} ({haveQty})
                                    {rule.durabilityRestorePct > 0
                                      ? ` +${rule.durabilityRestorePct}%`
                                      : ` +${rule.durabilityRestoreFlat}`}
                                    {rule.currencyFeeAmount > 0 ? ` • ${rule.currencyFeeAmount} 💎` : ''}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Events & Achievements Modal */}
      {eventsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-stone-950 border border-amber-500/50 text-stone-100 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-800 bg-stone-900/80">
              <h2 className="text-sm sm:text-base font-bold text-amber-300">
                🏆 {lang === 'vi' ? 'Sự Kiện & Thành Tựu' : 'Dynamic Events & Achievements'}
              </h2>
              <button
                type="button"
                onClick={() => setEventsModalOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-sm"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {eventsLoading ? (
                <div className="text-xs text-stone-400 text-center py-6">
                  {lang === 'vi' ? 'Đang tải tiến độ sự kiện...' : 'Loading event progress...'}
                </div>
              ) : eventsList.length === 0 ? (
                <div className="text-xs text-stone-400 text-center py-6">
                  {lang === 'vi' ? 'Hiện chưa có sự kiện nào đang diễn ra.' : 'No active events right now.'}
                </div>
              ) : (
                eventsList.map((ev) => {
                  const progRow = eventProgressById[ev.id];
                  const progMap = progRow?.progress || {};
                  const claimed = Boolean(progRow?.claimedAt);
                  const allDone = ev.objectives.every(
                    (obj) => Number(progMap[obj.objectiveId] || 0) >= obj.targetCount
                  );

                  return (
                    <div
                      key={ev.id}
                      className="rounded-xl bg-stone-900 border border-stone-700/80 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-amber-200">
                            {localizeText(ev.name, lang)}
                          </div>
                          <p className="text-xs text-stone-400 mt-0.5">
                            {localizeText(ev.description, lang)}
                          </p>
                        </div>
                        {claimed && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-900/80 border border-emerald-500/50 text-emerald-200 text-[10px] font-bold whitespace-nowrap">
                            ✓ {lang === 'vi' ? 'Đã nhận' : 'Claimed'}
                          </span>
                        )}
                      </div>

                      {/* Objectives */}
                      <div className="space-y-1.5">
                        {ev.objectives.map((obj) => {
                          const cur = Math.min(obj.targetCount, Number(progMap[obj.objectiveId] || 0));
                          const pct = Math.round((cur / Math.max(1, obj.targetCount)) * 100);
                          return (
                            <div key={obj.objectiveId} className="space-y-0.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-stone-200">{localizeText(obj.label, lang)}</span>
                                <span className="font-mono text-amber-300">
                                  {cur}/{obj.targetCount}
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-stone-800 overflow-hidden">
                                <div
                                  className="h-full bg-amber-400 transition-[width]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Rewards + Claim Button */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-800">
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {ev.rewards.map((rew, idx) => (
                            <span
                              key={`${ev.id}_r_${idx}`}
                              className="px-2 py-0.5 rounded-lg bg-stone-800 border border-amber-500/30 text-amber-200 font-semibold"
                            >
                              🎁 {getItemLabel(rew.refId)} ×{rew.qty}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={claimed || !allDone || claimingEventId === ev.id}
                          onClick={() => void claimEvent(ev.id)}
                          className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-bold text-xs"
                        >
                          {claimed
                            ? lang === 'vi'
                              ? 'Đã Nhận'
                              : 'Claimed'
                            : claimingEventId === ev.id
                            ? '...'
                            : lang === 'vi'
                            ? 'Nhận Thưởng'
                            : 'Claim Reward'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
