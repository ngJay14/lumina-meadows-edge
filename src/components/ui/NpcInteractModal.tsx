import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Compass,
  Coins,
  Hammer,
  Heart,
  Info,
  ScrollText,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  NPC_ROLE_META,
  NPC_SERVICE_META,
  type NpcBountyQuest,
  type NpcServiceKind,
  type NpcShopOffer,
} from '../../../shared/npcTypes.mjs';
import { useNpcStore } from '../../store/useNpcStore';
import { useGameStore } from '../../store/useGameStore';
import { useItemAssetStore } from '../../store/useItemAssetStore';
import { computeWeaponSellPrice, RARITY_COLORS } from '../../data/weapons';
import { getWeaponDisplayName } from '../../data/perks';
import { emitGameplayEvent } from '../../systems/gameplayEventBus';
import { tr } from '../../i18n/translations';
import { useMobileEnv } from '../../utils/mobile';

export function NpcInteractModal() {
  const { isCompactLandscape } = useMobileEnv();
  const activeModal = useNpcStore((s) => s.activeModal);
  const closeNpcModal = useNpcStore((s) => s.closeNpcModal);
  const npcById = useNpcStore((s) => s.byId);
  const healCooldownByNpcId = useNpcStore((s) => s.healCooldownByNpcId);
  const recordNpcHealUsed = useNpcStore((s) => s.recordNpcHealUsed);
  const sessionOfferStockUsed = useNpcStore((s) => s.sessionOfferStockUsed);
  const recordOfferPurchase = useNpcStore((s) => s.recordOfferPurchase);
  const activeQuests = useNpcStore((s) => s.activeQuests);
  const completedQuestIds = useNpcStore((s) => s.completedQuestIds);
  const acceptQuest = useNpcStore((s) => s.acceptQuest);
  const abandonQuest = useNpcStore((s) => s.abandonQuest);
  const markQuestClaimed = useNpcStore((s) => s.markQuestClaimed);

  const language = useGameStore((s) => s.language);
  const player = useGameStore((s) => s.player);
  const buyNpcOffer = useGameStore((s) => s.buyNpcOffer);
  const barterNpcOffer = useGameStore((s) => s.barterNpcOffer);
  const sellWeaponFromInventory = useGameStore((s) => s.sellWeaponFromInventory);
  const exchangeAllManaStones = useGameStore((s) => s.exchangeAllManaStones);
  const applyNpcHealAndBlessing = useGameStore((s) => s.applyNpcHealAndBlessing);
  const repairWeaponWithItem = useGameStore((s) => s.repairWeaponWithItem);
  const claimNpcQuestRewards = useGameStore((s) => s.claimNpcQuestRewards);
  const toggleForge = useGameStore((s) => s.toggleForge);
  const togglePortalModal = useGameStore((s) => s.togglePortalModal);

  const itemById = useItemAssetStore((s) => s.byId);
  const primaryCurrency = useItemAssetStore((s) => s.primaryCurrency);
  const manaStones = useItemAssetStore((s) => s.manaStones);
  const repairItems = useItemAssetStore((s) => s.repairItems);
  const openInspectItem = useItemAssetStore((s) => s.openInspectItem);

  const npc = activeModal ? npcById[activeModal.npcId] : null;
  const enabledServices = useMemo<NpcServiceKind[]>(
    () => (npc?.services?.enabledServices?.length ? npc.services.enabledServices : ['DIALOGUE_LORE']),
    [npc]
  );

  const [activeTab, setActiveTab] = useState<NpcServiceKind>('DIALOGUE_LORE');
  const [dialogueNodeId, setDialogueNodeId] = useState<string>('root');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!activeModal || !npc) return;
    const init = activeModal.initialTab && enabledServices.includes(activeModal.initialTab)
      ? activeModal.initialTab
      : enabledServices[0];
    setActiveTab(init);
    setDialogueNodeId(npc.dialogue.rootNodeId || npc.dialogue.nodes[0]?.id || 'root');
    setFeedback(null);
    emitGameplayEvent('NPC_INTERACTED', {
      npcId: npc.id,
      instanceId: activeModal.instanceId,
      service: init,
    });
  }, [activeModal, npc, enabledServices]);

  // 1s ticker for live Heal/Blessing cooldown display
  useEffect(() => {
    if (!activeModal) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [activeModal]);

  // Close on Escape
  useEffect(() => {
    if (!activeModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeNpcModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeModal, closeNpcModal]);

  if (!activeModal || !npc) return null;

  const isEn = language === 'en';
  const roleMeta = NPC_ROLE_META[npc.role] || NPC_ROLE_META.CUSTOM;
  const accent = npc.interaction.markerColorHex || roleMeta.colorHex;
  const curSymbol = primaryCurrency.symbol || '✦';
  const curName = isEn ? primaryCurrency.name.en : primaryCurrency.name.vi;
  const itemBag = player.itemBag ?? {};

  const buyOffers = npc.shopOffers.filter((o) => o.enabled && o.mode === 'BUY');
  const barterOffers = npc.shopOffers.filter((o) => o.enabled && o.mode === 'BARTER');

  const currentNode =
    npc.dialogue.nodes.find((n) => n.id === dialogueNodeId) || npc.dialogue.nodes[0];

  const healReadyAt = healCooldownByNpcId[npc.id] || 0;
  const healRemSec = Math.max(0, Math.ceil((healReadyAt - nowTick) / 1000));

  const ownedManaStones = manaStones
    .map((ms) => ({ item: ms, qty: itemBag[ms.id] ?? 0 }))
    .filter((x) => x.qty > 0);
  const manaStoneBonusMult = 1 + (npc.services.manaStoneExchangeBonusPct || 0) / 100;
  const totalManaStoneVal = Math.round(
    ownedManaStones.reduce(
      (sum, entry) =>
        sum + entry.qty * Math.max(1, entry.item.stats.exchangeValue ?? entry.item.sellPrice ?? 10),
      0
    ) * manaStoneBonusMult
  );

  const computeOfferPrice = (offer: NpcShopOffer): number => {
    const def = itemById[offer.itemId];
    const base =
      offer.priceOverride !== null && offer.priceOverride !== undefined
        ? offer.priceOverride
        : Math.max(1, def?.buyPrice ?? 25);
    const mult = (npc.services.shopPriceMult || 1.0) * (1 - (offer.discountPct || 0) / 100);
    return Math.max(0, Math.round(base * offer.qty * mult));
  };

  const handleBuyOffer = (offer: NpcShopOffer) => {
    const used = sessionOfferStockUsed[`${npc.id}:${offer.id}`] || 0;
    if (offer.maxStockPerSession > 0 && used >= offer.maxStockPerSession) {
      setFeedback({ ok: false, msg: tr(language, 'Mặt hàng này đã hết hàng trong phiên.', 'Out of stock this session.') });
      return;
    }
    if (player.level < offer.minLevel) {
      setFeedback({
        ok: false,
        msg: tr(language, `Cần cấp ${offer.minLevel} để mua.`, `Requires Level ${offer.minLevel}.`),
      });
      return;
    }
    const price = computeOfferPrice(offer);
    const res = buyNpcOffer(offer.itemId, offer.qty, price);
    if (res.ok) {
      recordOfferPurchase(npc.id, offer.id, 1);
      emitGameplayEvent('NPC_TRADE_COMPLETED', {
        npcId: npc.id,
        offerId: offer.id,
        mode: 'BUY',
        itemId: offer.itemId,
        qty: offer.qty,
      });
    }
    setFeedback({ ok: res.ok, msg: res.message });
  };

  const handleBarterOffer = (offer: NpcShopOffer) => {
    const used = sessionOfferStockUsed[`${npc.id}:${offer.id}`] || 0;
    if (offer.maxStockPerSession > 0 && used >= offer.maxStockPerSession) {
      setFeedback({ ok: false, msg: tr(language, 'Đã đạt giới hạn trao đổi phiên này.', 'Session trade limit reached.') });
      return;
    }
    if (player.level < offer.minLevel) {
      setFeedback({
        ok: false,
        msg: tr(language, `Cần cấp ${offer.minLevel} để trao đổi.`, `Requires Level ${offer.minLevel}.`),
      });
      return;
    }
    const res = barterNpcOffer(offer.itemId, offer.qty, offer.barterCosts);
    if (res.ok) {
      recordOfferPurchase(npc.id, offer.id, 1);
      emitGameplayEvent('NPC_TRADE_COMPLETED', {
        npcId: npc.id,
        offerId: offer.id,
        mode: 'BARTER',
        itemId: offer.itemId,
        qty: offer.qty,
      });
    }
    setFeedback({ ok: res.ok, msg: res.message });
  };

  const handleHealBlessing = () => {
    if (healRemSec > 0) {
      setFeedback({
        ok: false,
        msg: tr(
          language,
          `Chờ ${healRemSec}s nữa mới có thể nhận hồi phục lại.`,
          `Please wait ${healRemSec}s before healing again.`
        ),
      });
      return;
    }
    const res = applyNpcHealAndBlessing({
      fee: npc.services.healFee,
      hpPct: npc.services.healHpPct,
      staminaPct: npc.services.healStaminaPct,
      blessing: npc.services.blessingBuff,
    });
    if (res.ok) {
      recordNpcHealUsed(npc.id, npc.services.healCooldownSec);
    }
    setFeedback({ ok: res.ok, msg: res.message });
  };

  const handleClaimQuest = (quest: NpcBountyQuest) => {
    const res = claimNpcQuestRewards(quest);
    if (res.ok) {
      markQuestClaimed(quest.id, quest.repeatable);
    }
    setFeedback({ ok: res.ok, msg: res.message });
  };

  const tabIcon = (svc: NpcServiceKind) => {
    switch (svc) {
      case 'DIALOGUE_LORE': return <BookOpen className="w-3.5 h-3.5" />;
      case 'SHOP_BUY': return <ShoppingBag className="w-3.5 h-3.5" />;
      case 'TRADE_EXCHANGE': return <ArrowLeftRight className="w-3.5 h-3.5" />;
      case 'SHOP_SELL': return <Coins className="w-3.5 h-3.5" />;
      case 'HEAL_BLESSING': return <Heart className="w-3.5 h-3.5" />;
      case 'FORGE_REPAIR': return <Hammer className="w-3.5 h-3.5" />;
      case 'BOUNTY_QUEST': return <ScrollText className="w-3.5 h-3.5" />;
      case 'WAYPOINT_GUIDE': return <Compass className="w-3.5 h-3.5" />;
    }
  };

  const sellableWeapons = player.inventory.filter(
    (w) => w.id !== player.equippedMelee.id && w.id !== player.equippedBow.id && !w.isUnarmed
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeNpcModal();
      }}
    >
      <div
        className={`relative w-full max-w-3xl rounded-2xl bg-stone-950/95 border shadow-2xl flex flex-col overflow-hidden ${
          isCompactLandscape ? 'max-h-[92dvh]' : 'max-h-[86dvh]'
        }`}
        style={{ borderColor: `${accent}88` }}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-stone-800 flex items-center justify-between gap-3 bg-stone-900/80">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center text-xl border shrink-0 shadow-inner"
              style={{ borderColor: `${accent}99`, backgroundColor: `${accent}22` }}
            >
              {roleMeta.badge}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-amber-100 truncate">
                  {isEn ? npc.name.en : npc.name.vi}
                </h2>
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                  style={{ color: accent, borderColor: `${accent}66`, backgroundColor: `${accent}18` }}
                >
                  {isEn ? roleMeta.label.en : roleMeta.label.vi}
                </span>
              </div>
              <p className="text-xs text-stone-400 truncate">
                {isEn ? npc.title.en : npc.title.vi}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="px-2.5 py-1 rounded-xl bg-stone-950 border border-amber-500/40 text-xs font-mono font-bold text-amber-300 flex items-center gap-1">
              <span>{curSymbol}</span>
              <span>{player.embers}</span>
            </div>
            <button
              type="button"
              onClick={closeNpcModal}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center justify-center transition"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Service Tabs */}
        <div className="px-3 py-2 border-b border-stone-800/80 bg-stone-900/50 flex items-center gap-1.5 overflow-x-auto">
          {enabledServices.map((svc) => {
            const meta = NPC_SERVICE_META[svc];
            const active = activeTab === svc;
            return (
              <button
                key={svc}
                type="button"
                onClick={() => {
                  setActiveTab(svc);
                  setFeedback(null);
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 border transition ${
                  active
                    ? 'bg-amber-500/20 border-amber-400 text-amber-100 shadow'
                    : 'bg-stone-900/80 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-600'
                }`}
              >
                {tabIcon(svc)}
                <span>{isEn ? meta.shortLabel.en : meta.shortLabel.vi}</span>
              </button>
            );
          })}
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`mx-4 mt-3 px-3 py-2 rounded-xl border text-xs font-semibold ${
              feedback.ok
                ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {/* 1. DIALOGUE & LORE */}
          {activeTab === 'DIALOGUE_LORE' && currentNode && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-700/80 space-y-2">
                {currentNode.loreTag && (
                  <span className="inline-block text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-sky-300">
                    {currentNode.loreTag}
                  </span>
                )}
                <p className="text-sm leading-relaxed text-stone-100">
                  “{isEn ? currentNode.text.en : currentNode.text.vi}”
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {currentNode.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (opt.triggerService && enabledServices.includes(opt.triggerService)) {
                        setActiveTab(opt.triggerService);
                        setFeedback(null);
                      } else if (opt.nextNodeId) {
                        setDialogueNodeId(opt.nextNodeId);
                      }
                    }}
                    className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-900 hover:bg-amber-500/15 border border-stone-700 hover:border-amber-400/70 text-left text-xs font-bold text-amber-100 flex items-center justify-between gap-2 transition"
                  >
                    <span>{isEn ? opt.label.en : opt.label.vi}</span>
                    <span className="text-amber-400">→</span>
                  </button>
                ))}
              </div>

              {(npc.lore.vi || npc.lore.en) && (
                <div className="p-3 rounded-xl bg-stone-900/50 border border-stone-800 text-[11px] text-stone-400 leading-relaxed">
                  <span className="font-bold text-stone-300">
                    {isEn ? 'Chronicle: ' : 'Tiểu sử: '}
                  </span>
                  {isEn ? npc.lore.en : npc.lore.vi}
                </div>
              )}
            </div>
          )}

          {/* 2. SHOP BUY */}
          {activeTab === 'SHOP_BUY' && (
            <div className="space-y-2.5">
              {buyOffers.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-400">
                  {tr(language, 'NPC này hiện chưa bày bán vật phẩm nào.', 'This NPC currently has no items for sale.')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {buyOffers.map((offer) => {
                    const def = itemById[offer.itemId];
                    const price = computeOfferPrice(offer);
                    const used = sessionOfferStockUsed[`${npc.id}:${offer.id}`] || 0;
                    const remStock = offer.maxStockPerSession > 0 ? Math.max(0, offer.maxStockPerSession - used) : null;
                    const color = def?.colorHex || RARITY_COLORS[def?.rarity || 'COMMON'] || '#facc15';
                    return (
                      <div
                        key={offer.id}
                        className="p-3 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-extrabold truncate" style={{ color }}>
                              {def ? (isEn ? def.name.en : def.name.vi) : offer.itemId}
                            </span>
                            {offer.qty > 1 && (
                              <span className="text-[10px] font-mono text-stone-300">×{offer.qty}</span>
                            )}
                            {offer.discountPct > 0 && (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                                -{offer.discountPct}%
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-stone-400 flex items-center gap-2 mt-0.5">
                            <span>Lv.{offer.minLevel}+</span>
                            {remStock !== null && (
                              <span>{isEn ? `Stock: ${remStock}` : `Còn: ${remStock}`}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {def && (
                            <button
                              type="button"
                              onClick={() => openInspectItem(def.id)}
                              className="w-8 h-8 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 flex items-center justify-center"
                              title={isEn ? 'Inspect' : 'Xem chi tiết'}
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleBuyOffer(offer)}
                            disabled={player.embers < price || (remStock !== null && remStock <= 0)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-extrabold text-xs font-mono transition"
                          >
                            {curSymbol} {price}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. BARTER / TRADE EXCHANGE */}
          {activeTab === 'TRADE_EXCHANGE' && (
            <div className="space-y-2.5">
              {barterOffers.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-400">
                  {tr(language, 'NPC này chưa có công thức trao đổi vật phẩm.', 'No barter recipes configured for this NPC.')}
                </div>
              ) : (
                barterOffers.map((offer) => {
                  const def = itemById[offer.itemId];
                  const used = sessionOfferStockUsed[`${npc.id}:${offer.id}`] || 0;
                  const remStock = offer.maxStockPerSession > 0 ? Math.max(0, offer.maxStockPerSession - used) : null;
                  const canAfford = offer.barterCosts.every((c) => (itemBag[c.itemId] ?? 0) >= c.qty);
                  return (
                    <div
                      key={offer.id}
                      className="p-3 rounded-xl bg-stone-900/90 border border-purple-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-extrabold text-purple-200">
                          {isEn ? 'Receive: ' : 'Nhận: '}
                          <span className="text-amber-200">
                            {def ? (isEn ? def.name.en : def.name.vi) : offer.itemId} ×{offer.qty}
                          </span>
                          {remStock !== null && (
                            <span className="ml-2 text-[10px] text-stone-400">
                              ({isEn ? `Left: ${remStock}` : `Còn: ${remStock}`})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {offer.barterCosts.map((c, idx) => {
                            const cDef = itemById[c.itemId];
                            const owned = itemBag[c.itemId] ?? 0;
                            const ok = owned >= c.qty;
                            return (
                              <span
                                key={`${c.itemId}-${idx}`}
                                className={`px-2 py-0.5 rounded-lg border font-mono ${
                                  ok
                                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                                    : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                                }`}
                              >
                                {cDef ? (isEn ? cDef.name.en : cDef.name.vi) : c.itemId}: {owned}/{c.qty}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBarterOffer(offer)}
                        disabled={!canAfford || (remStock !== null && remStock <= 0)}
                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-purple-500 hover:bg-purple-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-extrabold text-xs transition shrink-0"
                      >
                        {isEn ? 'Exchange' : 'Trao Đổi'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* 4. SELL & MANA STONE EXCHANGE */}
          {activeTab === 'SHOP_SELL' && (
            <div className="space-y-3">
              {/* Quick Mana Stone Exchange */}
              <div className="p-3.5 rounded-xl bg-purple-950/35 border border-purple-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-extrabold text-purple-200 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-purple-300" />
                    {isEn ? 'Exchange All Mana Stones' : 'Đổi Nhanh Toàn Bộ Ma Thạch'}
                    {npc.services.manaStoneExchangeBonusPct > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
                        +{npc.services.manaStoneExchangeBonusPct}% Bonus
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">
                    {ownedManaStones.length > 0
                      ? isEn
                        ? `${ownedManaStones.reduce((a, b) => a + b.qty, 0)} stones → ${curSymbol}${totalManaStoneVal} ${curName}`
                        : `${ownedManaStones.reduce((a, b) => a + b.qty, 0)} viên Ma Thạch → ${curSymbol}${totalManaStoneVal} ${curName}`
                      : isEn
                        ? 'You have no Mana Stones in your bag.'
                        : 'Bạn hiện không có Ma Thạch nào trong túi.'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={ownedManaStones.length === 0}
                  onClick={() => {
                    exchangeAllManaStones();
                    setFeedback({
                      ok: true,
                      msg: tr(language, 'Đã quy đổi toàn bộ Ma Thạch!', 'Exchanged all Mana Stones!'),
                    });
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-extrabold text-xs transition shrink-0"
                >
                  {isEn ? `Exchange (${curSymbol}${totalManaStoneVal})` : `Đổi (${curSymbol}${totalManaStoneVal})`}
                </button>
              </div>

              {/* Sell Spare Weapons */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-stone-300">
                  {isEn
                    ? `Sell Spare Weapons (Rate ×${npc.services.sellBuybackMult.toFixed(2)})`
                    : `Bán Vũ Khí Dự Phòng (Tỷ giá ×${npc.services.sellBuybackMult.toFixed(2)})`}
                </div>
                {sellableWeapons.length === 0 ? (
                  <div className="p-4 rounded-xl bg-stone-900/60 border border-stone-800 text-xs text-stone-400 text-center">
                    {isEn ? 'No unequipped weapons in inventory.' : 'Không có vũ khí dự phòng nào để bán.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {sellableWeapons.map((w) => {
                      const baseSell = computeWeaponSellPrice(w).price;
                      const price = Math.max(1, Math.round(baseSell * (npc.services.sellBuybackMult || 1)));
                      return (
                        <div
                          key={w.id}
                          className="p-2.5 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div
                              className="text-xs font-bold truncate"
                              style={{ color: RARITY_COLORS[w.rarity] || '#e5e7eb' }}
                            >
                              {getWeaponDisplayName(w, language)}
                            </div>
                            <div className="text-[10px] text-stone-400">
                              +{w.upgradeLevel || 0} · {w.type}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const res = sellWeaponFromInventory(w.id);
                              setFeedback({
                                ok: Boolean(res?.ok),
                                msg: res?.ok
                                  ? tr(language, `Đã bán lấy ${curSymbol}${res.earned || price}!`, `Sold for ${curSymbol}${res.earned || price}!`)
                                  : tr(language, res?.error || 'Không thể bán vũ khí này.', res?.error || 'Could not sell this weapon.'),
                              });
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 font-mono font-bold text-xs"
                          >
                            +{curSymbol}{price}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. HEAL & BLESSING (WITH COOLDOWN) */}
          {activeTab === 'HEAL_BLESSING' && (
            <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/40 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-extrabold text-emerald-200 flex items-center gap-1.5">
                    <Heart className="w-4 h-4 text-emerald-400" />
                    {isEn ? 'Restorative Healing & Blessing' : 'Hồi Phục & Ban Phước Lành'}
                  </h3>
                  <p className="text-xs text-stone-300">
                    {isEn
                      ? `Restores ${Math.round(npc.services.healHpPct * 100)}% HP & ${Math.round(npc.services.healStaminaPct * 100)}% Stamina.`
                      : `Hồi ${Math.round(npc.services.healHpPct * 100)}% Máu và ${Math.round(npc.services.healStaminaPct * 100)}% Thể Lực.`}
                  </p>
                  {npc.services.blessingBuff.stat !== 'NONE' && (
                    <p className="text-xs font-semibold text-amber-200">
                      ✨ {isEn ? 'Blessing Buff:' : 'Hiệu ứng Ban Phước:'}{' '}
                      {npc.services.blessingBuff.stat} ×{npc.services.blessingBuff.mult.toFixed(2)} (
                      {npc.services.blessingBuff.durationSec}s)
                    </p>
                  )}
                  <p className="text-[11px] text-stone-400">
                    ⏱ {isEn ? `Cooldown: ${npc.services.healCooldownSec}s` : `Thời gian hồi giữa mỗi lần: ${npc.services.healCooldownSec}s`}
                  </p>
                </div>
                <div className="text-right font-mono text-xs font-bold text-amber-300 shrink-0">
                  {npc.services.healFee > 0 ? `${curSymbol} ${npc.services.healFee}` : isEn ? 'FREE' : 'MIỄN PHÍ'}
                </div>
              </div>

              <button
                type="button"
                onClick={handleHealBlessing}
                disabled={healRemSec > 0 || player.embers < npc.services.healFee}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-stone-800 disabled:text-stone-400 text-stone-950 font-extrabold text-xs transition"
              >
                {healRemSec > 0
                  ? isEn
                    ? `Recharging... (${healRemSec}s remaining)`
                    : `Đang hồi chiêu... (còn ${healRemSec}s)`
                  : isEn
                    ? 'Receive Healing & Blessing'
                    : 'Nhận Hồi Phục & Ban Phước'}
              </button>
            </div>
          )}

          {/* 6. FORGE & REPAIR */}
          {activeTab === 'FORGE_REPAIR' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-orange-950/30 border border-orange-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-extrabold text-orange-200">
                    {isEn ? 'Ancient Forge Enhancement' : 'Cường Hóa Vũ Khí Tại Lò Rèn'}
                  </div>
                  <div className="text-[11px] text-stone-400">
                    {isEn
                      ? 'Open the full Forge modal to upgrade weapons with Enhancement Stones.'
                      : 'Mở giao diện Lò Rèn để cường hóa cấp độ vũ khí bằng Đá Cường Hóa.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    closeNpcModal();
                    toggleForge(true, {
                      instanceId: activeModal.instanceId,
                      nameVi: npc.name.vi,
                      nameEn: npc.name.en,
                      services: ['FORGE', 'SHOP'],
                    });
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-stone-950 font-extrabold text-xs shrink-0"
                >
                  {isEn ? 'Open Forge' : 'Mở Lò Rèn'}
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-stone-300 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-emerald-400" />
                  {isEn ? 'Quick Repair Equipped Weapons' : 'Sửa Nhanh Vũ Khí Đang Trang Bị'}
                </div>
                {repairItems.length === 0 ? (
                  <div className="text-xs text-stone-400">
                    {isEn ? 'No repair items configured.' : 'Chưa có vật phẩm sửa đồ trong danh mục.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {repairItems.map((ri) => {
                      const owned = itemBag[ri.id] ?? 0;
                      return (
                        <div
                          key={ri.id}
                          className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-emerald-200 truncate">
                              {isEn ? ri.name.en : ri.name.vi}
                            </div>
                            <div className="text-[10px] text-stone-400">
                              {isEn ? `Owned: ${owned}` : `Đang có: ${owned}`}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={owned <= 0}
                            onClick={() => {
                              const ok = repairWeaponWithItem(player.equippedMelee.id, ri.id);
                              setFeedback({
                                ok,
                                msg: ok
                                  ? tr(language, 'Đã sửa vũ khí chính!', 'Repaired primary weapon!')
                                  : tr(language, 'Vũ khí chính không cần sửa hoặc không đủ vật phẩm.', 'Primary weapon is already full or missing repair item.'),
                              });
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-bold text-xs"
                          >
                            {isEn ? 'Repair' : 'Sửa'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. BOUNTY QUESTS (DRIVEN BY GAMEPLAY EVENT BUS) */}
          {activeTab === 'BOUNTY_QUEST' && (
            <div className="space-y-2.5">
              {npc.quests.filter((q) => q.enabled).length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-400">
                  {isEn ? 'No bounties available right now.' : 'Hiện chưa có nhiệm vụ nào.'}
                </div>
              ) : (
                npc.quests
                  .filter((q) => q.enabled)
                  .map((q) => {
                    const active = activeQuests[q.id];
                    const alreadyDone = !q.repeatable && completedQuestIds.includes(q.id);
                    const pct = active ? Math.min(100, Math.round((active.progress / active.targetCount) * 100)) : 0;
                    return (
                      <div
                        key={q.id}
                        className="p-3.5 rounded-xl bg-stone-900/90 border border-rose-500/35 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                              <span>{isEn ? q.title.en : q.title.vi}</span>
                              {q.repeatable && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                                  {isEn ? 'Repeatable' : 'Lặp lại'}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-stone-400 mt-0.5">
                              {isEn ? q.description.en : q.description.vi}
                            </p>
                          </div>
                          <div className="text-right text-[11px] font-mono text-amber-300 shrink-0">
                            {q.rewardCurrency > 0 && <div>+{curSymbol}{q.rewardCurrency}</div>}
                            {q.rewardExp > 0 && <div className="text-emerald-300">+{q.rewardExp} EXP</div>}
                          </div>
                        </div>

                        {active && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-mono">
                              <span className="text-stone-300">
                                {isEn ? q.targetLabel.en : q.targetLabel.vi}
                              </span>
                              <span className={active.completed ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                                {active.progress}/{active.targetCount}
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-stone-800 overflow-hidden">
                              <div
                                className={`h-full transition-all ${active.completed ? 'bg-emerald-400' : 'bg-amber-400'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                          {alreadyDone ? (
                            <span className="text-xs font-bold text-emerald-400">
                              ✓ {isEn ? 'Completed' : 'Đã hoàn thành'}
                            </span>
                          ) : active?.completed ? (
                            <button
                              type="button"
                              onClick={() => handleClaimQuest(q)}
                              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-xs"
                            >
                              {isEn ? 'Claim Reward' : 'Nhận Thưởng'}
                            </button>
                          ) : active ? (
                            <button
                              type="button"
                              onClick={() => abandonQuest(q.id)}
                              className="min-h-[36px] px-3 py-1 rounded-xl bg-stone-800 hover:bg-rose-950/70 border border-stone-700 text-stone-300 text-xs font-semibold"
                            >
                              {isEn ? 'Abandon' : 'Hủy nhiệm vụ'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                acceptQuest(npc.id, q);
                                setFeedback({
                                  ok: true,
                                  msg: tr(language, 'Đã nhận nhiệm vụ!', 'Bounty accepted!'),
                                });
                              }}
                              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs"
                            >
                              {isEn ? 'Accept Quest' : 'Nhận Nhiệm Vụ'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          )}

          {/* 8. WAYPOINT GUIDE */}
          {activeTab === 'WAYPOINT_GUIDE' && (
            <div className="p-4 rounded-2xl bg-lime-950/25 border border-lime-500/40 space-y-3">
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-lime-200 flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-lime-400" />
                  {isEn ? 'Frontier Waypoint & Fast Travel' : 'Dẫn Đường & Dịch Chuyển Nhanh'}
                </h3>
                <p className="text-xs text-stone-300">
                  {isEn
                    ? 'Open the Portal Travel network directly to jump between unlocked regions.'
                    : 'Mở nhanh mạng lưới Cổng Dịch Chuyển để di chuyển giữa các vùng đất đã mở khóa.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  closeNpcModal();
                  togglePortalModal(true);
                }}
                className="w-full min-h-[44px] rounded-xl bg-lime-500 hover:bg-lime-400 text-stone-950 font-extrabold text-xs transition"
              >
                {isEn ? 'Open Fast Travel Map' : 'Mở Bản Đồ Dịch Chuyển'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
