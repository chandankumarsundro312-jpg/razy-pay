import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
  RefreshCw,
  ArrowRight,
  ExternalLink,
  Receipt,
  Wrench
} from 'lucide-react';
import {
  BuyOrder,
  MarketplaceOrderOffer,
  RushPayPlatformConfig
} from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';

interface DmapayBuyTabProps {
  config: RushPayPlatformConfig;
  recentOrders: BuyOrder[];
  onRefreshData: () => Promise<void> | void;
  onShowToast: (msg: string) => void;
  onOpenBuyHistory: () => void;
}

type CategoryKey =
  | 'all'
  | '0-999'
  | '1000-2999'
  | '3000-4999'
  | '5000-7999'
  | '8000-9999'
  | '10000+';

const CATEGORIES: Array<{ key: CategoryKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: '0-999', label: '200–999' },
  { key: '1000-2999', label: '1000–2999' },
  { key: '3000-4999', label: '3000–4999' },
  { key: '5000-7999', label: '5000–7999' },
  { key: '8000-9999', label: '8000–9999' },
  { key: '10000+', label: '10000–20000' }
];

const formatInrNum = (n: number) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export const DmapayBuyTab: React.FC<DmapayBuyTabProps> = ({
  config,
  onRefreshData,
  onShowToast,
  onOpenBuyHistory
}) => {
  const [channel, setChannel] = useState<'upi' | 'usdt'>('upi');
  const [offers, setOffers] = useState<MarketplaceOrderOffer[]>([]);
  const [rewardPercent, setRewardPercent] = useState<number>(Number(config?.buyRewardPercent ?? 5.6));
  const [loadingOffers, setLoadingOffers] = useState(true);

  const [category, setCategory] = useState<CategoryKey>('all');

  // Direct Buy Checkout state
  const [selectedOffer, setSelectedOffer] = useState<MarketplaceOrderOffer | null>(null);
  const [flowStep, setFlowStep] = useState<'pay' | 'receipt'>('pay');
  const [gatewayViewMode, setGatewayViewMode] = useState<'cashier' | 'upi_apps'>('cashier');
  const [activeOrder, setActiveOrder] = useState<BuyOrder | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [initiatingOfferId, setInitiatingOfferId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [flowError, setFlowError] = useState<string | null>(null);
  const inFlightPollRef = useRef(false);
  const checkGatewayStatusRef = useRef<(silent?: boolean) => Promise<void>>(async () => {});

  const isSafeHttpUrl = (url?: string): boolean => {
    if (!url) return false;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (channel === 'usdt') {
      setOffers([]);
      setLoadingOffers(false);
      return;
    }
    let cancelled = false;
    setLoadingOffers(true);
    rushApi
      .getMarketplaceOffers(channel)
      .then((res) => {
        if (cancelled) return;
        setOffers(res.offers || []);
        setRewardPercent(res.rewardPercent ?? Number(config?.buyRewardPercent ?? 5.6));
      })
      .catch(() => {
        if (!cancelled) setOffers([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingOffers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [channel, config?.buyRewardPercent]);

  const filteredOffers = useMemo(() => {
    return offers
      .filter((offer) => {
        if (category !== 'all' && offer.category !== category) return false;
        return true;
      })
      .sort((a, b) => a.priceInr - b.priceInr);
  }, [offers, category]);

  const openOrderFlow = async (offer: MarketplaceOrderOffer) => {
    if (offer.channel === 'usdt') {
      onShowToast('USDT channel is currently under maintenance. Please use UPI.');
      return;
    }
    if (initiatingOfferId || submitting) return;

    setInitiatingOfferId(offer.id);
    setSubmitting(true);
    setFlowError(null);
    setUtrInput('');
    const idem = `buy_${offer.channel}_${offer.priceInr}_${Date.now()}`;

    try {
      const res = await rushApi.createBuyOrder({
        amountInr: offer.priceInr,
        paymentMethod: 'gateway',
        channel: offer.channel,
        offerCode: offer.orderNumber,
        idempotencyKey: idem,
        notes: `DMAPAY INR Gateway Buy Order (${offer.orderNumber})`
      });
      const created = res.order;
      setSelectedOffer(offer);
      setActiveOrder(created);
      setFlowStep('pay');
      const hasCashier = isSafeHttpUrl(created.cashierUrl);
      setGatewayViewMode(hasCashier ? 'cashier' : 'upi_apps');
      onRefreshData();

      if (!hasCashier && created.upiIntentUrl && /^upi:\/\//i.test(created.upiIntentUrl)) {
        window.location.href = created.upiIntentUrl;
      }
    } catch (err: any) {
      setSelectedOffer(null);
      setActiveOrder(null);
      onShowToast(err?.message || 'Failed to open payment gateway. Please try again.');
    } finally {
      setSubmitting(false);
      setInitiatingOfferId(null);
    }
  };

  const closeOrderFlow = () => {
    setSelectedOffer(null);
    setActiveOrder(null);
    setFlowStep('pay');
    setGatewayViewMode('cashier');
    setFlowError(null);
    setUtrInput('');
  };

  const activeOrderId = activeOrder?.id || null;

  // Check live gateway status automatically in background without tearing down the iframe
  const checkGatewayStatus = useCallback(
    async (silent = false) => {
      if (!activeOrderId || inFlightPollRef.current) return;
      inFlightPollRef.current = true;
      if (!silent) {
        setFlowError(null);
      }
      try {
        const res = await rushApi.checkOrderGatewayStatus(activeOrderId);
        if (res.order) {
          const updated = res.order;
          setActiveOrder((prev) => {
            if (!prev || prev.id !== updated.id) return updated;
            const changed =
              prev.status !== updated.status ||
              prev.utrNumber !== updated.utrNumber ||
              prev.gatewayOrderId !== updated.gatewayOrderId ||
              prev.adminReason !== updated.adminReason ||
              prev.rejectedReason !== updated.rejectedReason;
            if (!changed) return prev;
            return {
              ...prev,
              ...updated,
              cashierUrl: updated.cashierUrl || prev.cashierUrl,
              upiIntentUrl: updated.upiIntentUrl || prev.upiIntentUrl,
              upiApps: updated.upiApps || prev.upiApps
            };
          });
        }
        if (res.isPaid || res.autoApproved || res.order?.status === 'approved') {
          await onRefreshData();
          setFlowStep('receipt');
          onShowToast('Gateway payment verified and IToken credited!');
        } else if (
          res.order?.status === 'failed' ||
          res.order?.status === 'rejected' ||
          res.order?.status === 'cancelled'
        ) {
          await onRefreshData();
          setFlowStep('receipt');
          onShowToast('Order payment failed or expired.');
        } else if (!silent) {
          onShowToast(res.message || 'Waiting for gateway payment confirmation.');
        }
      } catch (err: any) {
        if (!silent) {
          setFlowError(err?.message || 'Could not verify gateway status right now.');
        }
      } finally {
        inFlightPollRef.current = false;
      }
    },
    [activeOrderId, onRefreshData, onShowToast]
  );

  checkGatewayStatusRef.current = checkGatewayStatus;

  useEffect(() => {
    if (flowStep !== 'pay' || !activeOrderId || selectedOffer?.channel !== 'upi') return;
    const timer = window.setInterval(() => {
      checkGatewayStatusRef.current(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [flowStep, activeOrderId, selectedOffer?.channel]);

  // Step 2 -> Step 3: Submit UTR / Tx Hash for secure server verification
  const handleVerifyPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder || submitting) return;
    const cleanRef = utrInput.trim();
    if (cleanRef.length < 8) {
      setFlowError(
        channel === 'usdt'
          ? 'Please enter a valid USDT transaction hash (at least 8 characters).'
          : 'Please enter the 12-digit UPI UTR / Reference number from your payment app.'
      );
      return;
    }

    setSubmitting(true);
    setFlowError(null);
    try {
      const res = await rushApi.confirmOrderPayment(activeOrder.id, { paymentRef: cleanRef });
      setActiveOrder(res.order);
      await onRefreshData();
      setFlowStep('receipt');
      onShowToast(
        res.autoApproved
          ? 'Payment verified! IToken credited to your wallet.'
          : 'Payment reference submitted for secure verification.'
      );
    } catch (err: any) {
      setFlowError(err?.message || 'Payment verification failed. Please double-check your reference.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sticky Top Header & Channel Tabs */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E8ECF2]">
        <div className="max-w-2xl mx-auto px-4 pt-3 pb-0">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h1 className="font-display font-extrabold text-lg text-[#172033]">Buy IToken</h1>
              <p className="text-[11px] font-medium text-[#9299A5]">
                Verified marketplace • Min ₹200 – Max ₹20,000
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenBuyHistory}
              className="min-h-[36px] px-3 rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] text-[#1689DC] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Orders</span>
            </button>
          </div>

          {/* UPI | USDT Top Tabs */}
          <div className="grid grid-cols-2 gap-1">
            {(['upi', 'usdt'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setChannel(tab);
                  setCategory('all');
                }}
                className={`py-2.5 text-sm font-extrabold uppercase tracking-wide border-b-2 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  channel === tab
                    ? 'border-[#1689DC] text-[#1689DC]'
                    : 'border-transparent text-[#9299A5] hover:text-[#172033]'
                }`}
              >
                <span>{tab === 'upi' ? 'UPI' : 'USDT'}</span>
                {tab === 'usdt' && (
                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 tracking-normal">
                    Maintenance
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 space-y-3.5">
        {channel === 'usdt' ? (
          <section className="dma-card rounded-2xl p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center mx-auto">
              <Wrench className="w-7 h-7" />
            </div>
            <div>
              <div className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800">
                Scheduled Maintenance
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setChannel('upi');
                setCategory('all');
              }}
              className="min-h-[44px] px-6 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <span>Switch to UPI</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </section>
        ) : (
          <>
        {/* Filter Card */}
        <section className="dma-card rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#9299A5]">
            <span>Min: ₹200 • {filteredOffers.length} Orders</span>
            <span className="text-[#1689DC] font-bold">Reward: +{rewardPercent}%</span>
          </div>

          {/* Amount Categories */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setCategory(cat.key)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  category === cat.key
                    ? 'bg-[#1689DC] text-white shadow-xs'
                    : 'bg-[#F5F6FA] text-[#5B6474] hover:bg-[#EBF5FD] hover:text-[#1689DC]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </section>

        {/* Marketplace Order Cards List */}
        {loadingOffers ? (
          <div className="py-12 text-center space-y-2">
            <RefreshCw className="w-6 h-6 text-[#1689DC] animate-spin mx-auto" />
            <p className="text-xs font-semibold text-[#9299A5]">Loading available orders...</p>
          </div>
        ) : filteredOffers.length === 0 ? (
          <div className="dma-card rounded-2xl p-8 text-center space-y-2">
            <p className="text-sm font-bold text-[#172033]">No orders match your filter</p>
            <p className="text-xs text-[#9299A5]">
              Reset the category filter to view all available orders.
            </p>
            <button
              type="button"
              onClick={() => setCategory('all')}
              className="mt-2 min-h-[38px] px-4 rounded-xl bg-[#1689DC] text-white text-xs font-bold cursor-pointer"
            >
              Show All Orders
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOffers.map((offer) => (
              <div
                key={offer.id}
                className="dma-card rounded-2xl p-4 space-y-3 hover:border-[#1689DC]/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#F1F4F9]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-xs font-bold text-[#172033] truncate">
                      {offer.orderNumber}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-[#9299A5] bg-[#F5F6FA] px-2 py-0.5 rounded">
                      {offer.channel}
                    </span>
                  </div>
                  <span className="font-mono-num text-xs font-extrabold text-[#1689DC] bg-[#EBF5FD] px-2.5 py-0.5 rounded-md shrink-0">
                    +{offer.rewardPercent}%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="grid grid-cols-3 gap-3 flex-1">
                    <div>
                      <div className="text-[11px] font-medium text-[#9299A5]">Price</div>
                      <div className="font-mono-num font-extrabold text-sm sm:text-base text-[#172033] mt-0.5">
                        ₹{formatInrNum(offer.priceInr)}
                      </div>
                      {offer.usdtAmount !== undefined && (
                        <div className="font-mono-num text-[10px] font-semibold text-[#9299A5]">
                          ≈ {offer.usdtAmount} USDT
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-[#9299A5]">Reward</div>
                      <div className="font-mono-num font-bold text-sm sm:text-base text-emerald-600 mt-0.5">
                        +₹{formatInrNum(offer.rewardInr)}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-[#9299A5]">Total IToken</div>
                      <div className="font-mono-num font-extrabold text-sm sm:text-base text-[#1689DC] mt-0.5">
                        {formatInrNum(offer.totalItoken)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(initiatingOfferId)}
                    onClick={() => openOrderFlow(offer)}
                    className="min-h-[42px] px-5 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] active:scale-[0.98] disabled:opacity-60 text-white font-display font-bold text-sm shadow-xs inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
                  >
                    {initiatingOfferId === offer.id ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Opening...</span>
                      </>
                    ) : (
                      <span>BUY</span>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
          </>
        )}
      </div>

      {/* DIRECT LIVE PAYMENT GATEWAY FULLSCREEN VIEW */}
      {selectedOffer && activeOrder && flowStep === 'pay' && gatewayViewMode === 'cashier' && isSafeHttpUrl(activeOrder.cashierUrl) ? (
        <div className="fixed inset-0 z-50 bg-white flex flex-col">
          <div className="shrink-0 bg-[#172033] text-white px-4 h-12 flex items-center justify-end gap-2 shadow-sm">
            {(activeOrder.upiApps || activeOrder.upiIntentUrl) && (
              <button
                type="button"
                onClick={() => setGatewayViewMode('upi_apps')}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs cursor-pointer"
              >
                UPI Apps
              </button>
            )}
            <button
              type="button"
              onClick={closeOrderFlow}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              aria-label="Close gateway"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <iframe
            src={activeOrder.cashierUrl}
            title={`Payment Gateway ${activeOrder.id}`}
            className="flex-1 w-full border-0 bg-white"
            allow="payment"
          />
        </div>
      ) : selectedOffer && activeOrder && (
        <div className="fixed inset-0 z-50 bg-[#172033]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#E8ECF2] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[#E8ECF2] flex items-center justify-between">
              <div>
                <h3 className="font-display font-extrabold text-base text-[#172033]">
                  {flowStep === 'pay' ? 'Complete Payment' : 'Transaction Receipt'}
                </h3>
                <p className="text-[11px] font-mono-num text-[#9299A5] mt-0.5">
                  {activeOrder.id}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {flowStep === 'pay' && isSafeHttpUrl(activeOrder.cashierUrl) && (
                  <button
                    type="button"
                    onClick={() => setGatewayViewMode('cashier')}
                    className="px-2.5 py-1.5 rounded-lg bg-[#EBF5FD] text-[#1689DC] font-bold text-xs cursor-pointer"
                  >
                    Gateway
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeOrderFlow}
                  className="w-8 h-8 rounded-lg bg-[#F5F6FA] text-[#9299A5] hover:text-[#172033] flex items-center justify-center cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {flowError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{flowError}</span>
                </div>
              )}

              {/* PAYMENT INSTRUCTIONS & VERIFICATION */}
              {flowStep === 'pay' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#EBF5FD] border border-[#C7E3FA] p-4 flex items-center justify-between">
                    <div>
                      <div className="text-[11px] font-bold uppercase text-[#087ACB]">
                        Amount to Pay
                      </div>
                      <div className="font-mono-num font-extrabold text-2xl text-[#172033]">
                        ₹{formatInrNum(activeOrder.inrAmountPaise / 100)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-semibold text-[#9299A5]">You Receive</div>
                      <div className="font-mono-num font-extrabold text-sm text-[#1689DC]">
                        {formatInrNum(activeOrder.netAmountPaise / 100)} IToken
                      </div>
                    </div>
                  </div>

                  {/* INR Payment Gateway Checkout ONLY (No manual UPI ID or QR) */}
                  {selectedOffer.channel === 'upi' ? (
                    <div className="rounded-2xl bg-white border border-[#E8ECF2] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#172033]">
                          Official INR Payment Gateway
                        </span>
                      </div>

                      {activeOrder.cashierUrl ? (
                        <a
                          href={activeOrder.cashierUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full min-h-[48px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
                        >
                          <span>Pay ₹{formatInrNum(activeOrder.inrAmountPaise / 100)} via Payment Gateway</span>
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      ) : activeOrder.upiIntentUrl ? (
                        <a
                          href={activeOrder.upiIntentUrl}
                          className="w-full min-h-[48px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
                        >
                          <span>Pay via Gateway UPI App</span>
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      ) : (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                          Gateway session is initializing. Please wait a moment or retry creating a fresh order.
                        </div>
                      )}

                      {/* Gateway-issued UPI app deep links (only when provided directly by the gateway) */}
                      {activeOrder.upiApps && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          {activeOrder.upiApps.phonepe && (
                            <a
                              href={activeOrder.upiApps.phonepe}
                              className="min-h-[40px] rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E2E8F0] text-xs font-bold text-[#172033] flex items-center justify-center gap-1.5"
                            >
                              <span>PhonePe (Gateway)</span>
                            </a>
                          )}
                          {activeOrder.upiApps.gpay && (
                            <a
                              href={activeOrder.upiApps.gpay}
                              className="min-h-[40px] rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E2E8F0] text-xs font-bold text-[#172033] flex items-center justify-center gap-1.5"
                            >
                              <span>Google Pay (Gateway)</span>
                            </a>
                          )}
                          {activeOrder.upiApps.paytm && (
                            <a
                              href={activeOrder.upiApps.paytm}
                              className="min-h-[40px] rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E2E8F0] text-xs font-bold text-[#172033] flex items-center justify-center gap-1.5"
                            >
                              <span>Paytm (Gateway)</span>
                            </a>
                          )}
                          {activeOrder.upiApps.bhim && (
                            <a
                              href={activeOrder.upiApps.bhim}
                              className="min-h-[40px] rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E2E8F0] text-xs font-bold text-[#172033] flex items-center justify-center gap-1.5"
                            >
                              <span>BHIM / Other App</span>
                            </a>
                          )}
                        </div>
                      )}

                    </div>
                  ) : (
                    <>
                      <div className="rounded-2xl bg-[#F5F6FA] border border-[#E8ECF2] p-4 space-y-2 text-xs text-[#172033]">
                        <div className="font-bold text-sm">USDT (TRC20) Payment Instructions</div>
                        <p className="text-[#5B6474] leading-relaxed">
                          Send exactly{' '}
                          <span className="font-mono-num font-bold text-[#172033]">
                            {selectedOffer.usdtAmount} USDT
                          </span>{' '}
                          via TRC20 or use our verified merchant settlement desk, then enter your transaction hash (TxID) below for verification.
                        </p>
                      </div>

                      <form onSubmit={handleVerifyPayment} className="space-y-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-[#172033] block">
                            USDT Transaction Hash (TxID)
                          </label>
                          <input
                            type="text"
                            required
                            value={utrInput}
                            onChange={(e) => setUtrInput(e.target.value)}
                            placeholder="Paste TRC20 transaction hash"
                            className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] font-mono-num text-sm text-[#172033] focus:outline-none"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full min-h-[48px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          {submitting ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              <span>Verifying Payment...</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Submit for Verification</span>
                            </>
                          )}
                        </button>
                      </form>
                    </>
                  )}
                </div>
              )}

              {/* STEP 3: TRANSACTION RECEIPT */}
              {flowStep === 'receipt' && activeOrder && (
                <div className="space-y-4">
                  <div className="text-center space-y-2 py-2">
                    <div
                      className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${
                        activeOrder.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-600'
                          : activeOrder.status === 'failed' ||
                            activeOrder.status === 'rejected' ||
                            activeOrder.status === 'cancelled'
                          ? 'bg-rose-50 text-rose-600'
                          : 'bg-[#EBF5FD] text-[#1689DC]'
                      }`}
                    >
                      {activeOrder.status === 'approved' ? (
                        <CheckCircle2 className="w-8 h-8" />
                      ) : activeOrder.status === 'failed' ||
                        activeOrder.status === 'rejected' ||
                        activeOrder.status === 'cancelled' ? (
                        <AlertCircle className="w-8 h-8" />
                      ) : (
                        <Clock className="w-8 h-8" />
                      )}
                    </div>
                    <h4 className="font-display font-extrabold text-lg text-[#172033]">
                      {activeOrder.status === 'approved'
                        ? 'Payment Verified & Credited'
                        : activeOrder.status === 'failed' ||
                          activeOrder.status === 'rejected' ||
                          activeOrder.status === 'cancelled'
                        ? 'Order Not Completed'
                        : 'Payment Under Verification'}
                    </h4>
                    <p className="text-xs text-[#9299A5]">
                      {activeOrder.status === 'approved'
                        ? 'Your IToken wallet has been credited on the ledger.'
                        : activeOrder.status === 'failed' ||
                          activeOrder.status === 'rejected' ||
                          activeOrder.status === 'cancelled'
                        ? activeOrder.adminReason ||
                          activeOrder.rejectedReason ||
                          'This order was cancelled or not completed on the gateway.'
                        : 'Your reference has been logged securely. IToken credits as soon as verification completes.'}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#F5F6FA] border border-[#E8ECF2] p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#9299A5]">Transaction ID</span>
                      <span className="font-mono-num font-bold text-[#172033]">{activeOrder.id}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9299A5]">Date &amp; Time</span>
                      <span className="font-medium text-[#172033]">
                        {new Date(activeOrder.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9299A5]">Order Price</span>
                      <span className="font-mono-num font-bold text-[#172033]">
                        ₹{formatInrNum(activeOrder.inrAmountPaise / 100)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9299A5]">Reward</span>
                      <span className="font-mono-num font-bold text-emerald-600">
                        +₹{formatInrNum((activeOrder.netAmountPaise - activeOrder.inrAmountPaise) / 100)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9299A5]">Total IToken</span>
                      <span className="font-mono-num font-extrabold text-[#1689DC]">
                        {formatInrNum(activeOrder.netAmountPaise / 100)} IToken
                      </span>
                    </div>
                    {activeOrder.utrNumber && (
                      <div className="flex justify-between">
                        <span className="text-[#9299A5]">UTR / Ref</span>
                        <span className="font-mono-num font-bold text-[#172033]">
                          {activeOrder.utrNumber}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-[#9299A5]">Status</span>
                      <span className="font-bold uppercase text-[#1689DC]">
                        {(activeOrder.status || 'pending').replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={closeOrderFlow}
                      className="min-h-[44px] rounded-xl bg-[#F5F6FA] hover:bg-[#E8ECF2] text-[#172033] font-bold text-xs cursor-pointer"
                    >
                      Done
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeOrderFlow();
                        onOpenBuyHistory();
                      }}
                      className="min-h-[44px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-xs cursor-pointer"
                    >
                      View Buy History
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
