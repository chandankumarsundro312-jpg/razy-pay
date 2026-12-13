import React, { useEffect, useState } from 'react';
import {
  Bell,
  RefreshCw,
  ArrowRight,
  TrendingUp,
  Percent,
  History,
  Zap,
  ArrowUpRight,
  Megaphone,
  ChevronRight,
  X,
  ShieldCheck,
  Clock
} from 'lucide-react';
import {
  UserProfile,
  WalletBalances,
  BuyOrder,
  SellWithdrawRequest,
  ExchangeRateConfig,
  RushPayPlatformConfig,
  PromoBannerItem,
  NotificationRecord
} from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';
import { DmapayLogo } from './DmapayLogo';

export type DmapayTab = 'home' | 'buy' | 'upi' | 'team' | 'mine';
export type DmapayMineSubPage =
  | null
  | 'itoken'
  | 'today_profit'
  | 'sell_history'
  | 'sell_create'
  | 'buy_history'
  | 'transfer_history'
  | 'event_center'
  | 'tutorial'
  | 'official_service'
  | 'security';

interface DmapayHomeTabProps {
  profile: UserProfile;
  wallet: WalletBalances;
  recentOrders: BuyOrder[];
  recentWithdrawals: SellWithdrawRequest[];
  rates: ExchangeRateConfig;
  config: RushPayPlatformConfig;
  banners: PromoBannerItem[];
  announcements: NotificationRecord[];
  todayProfitPaise: number;
  rewardPercent: number;
  onNavigateTab: (tab: DmapayTab, mineSubPage?: DmapayMineSubPage) => void;
  onRefreshData: () => Promise<void> | void;
  onShowToast: (msg: string) => void;
}

const formatInr = (paise: number) =>
  (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DmapayHomeTab: React.FC<DmapayHomeTabProps> = ({
  profile,
  wallet,
  recentOrders,
  recentWithdrawals,
  config,
  banners,
  announcements,
  todayProfitPaise,
  rewardPercent,
  onNavigateTab,
  onRefreshData,
  onShowToast
}) => {
  const activeBanners =
    banners && banners.length > 0
      ? banners
      : [
          {
            id: 'fallback_1',
            title: 'DMAPAY IToken Marketplace',
            subtitle: `Buy verified IToken via UPI or USDT and earn ${rewardPercent}% reward upon verified settlement.`,
            badgeText: `${rewardPercent}% REWARD`,
            ctaLabel: 'Buy Now',
            ctaTab: 'buy' as const,
            accentFrom: '#1689DC',
            accentTo: '#087ACB',
            imageUrl: '/assets/aistudio/3189474982514_02277977.jpg',
            isActive: true,
            sortOrder: 1,
            createdAt: ''
          }
        ];

  const [bannerIndex, setBannerIndex] = useState(0);
  const [failedBannerImages, setFailedBannerImages] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [autoSelling, setAutoSelling] = useState(
    Boolean(profile.orderSizePreference?.autoSellingEnabled)
  );
  const [togglingAutoSell, setTogglingAutoSell] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    setAutoSelling(Boolean(profile.orderSizePreference?.autoSellingEnabled));
  }, [profile.orderSizePreference?.autoSellingEnabled]);

  // Auto-slide promotional banners every 10 seconds
  useEffect(() => {
    if (activeBanners.length <= 1) return;
    const timer = window.setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % activeBanners.length);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [activeBanners.length]);

  const currentBanner = activeBanners[bannerIndex % activeBanners.length];

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshData();
      onShowToast('Wallet and dashboard refreshed');
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleAutoSelling = async () => {
    if (togglingAutoSell) return;
    const nextVal = !autoSelling;
    setTogglingAutoSell(true);
    setAutoSelling(nextVal);
    try {
      await rushApi.saveOrderSizePreference({ autoSellingEnabled: nextVal });
      await onRefreshData();
      onShowToast(nextVal ? 'Auto Selling enabled' : 'Auto Selling paused');
    } catch (err: any) {
      setAutoSelling(!nextVal);
      onShowToast(err?.message || 'Could not update Auto Selling');
    } finally {
      setTogglingAutoSell(false);
    }
  };

  const latestAnnouncementText =
    announcements && announcements.length > 0
      ? `${announcements[0].title}: ${announcements[0].message}`
      : 'Welcome to DMAPAY — Keep your linked UPI ID up to date for smooth verified settlements.';

  const pendingBuyCount = recentOrders.filter(
    (o) => o.status === 'pending' || o.status === 'under_review'
  ).length;
  const pendingSellCount = recentWithdrawals.filter(
    (w) => w.status === 'pending' || w.status === 'under_review' || w.status === 'processing'
  ).length;

  return (
    <div className="space-y-4">
      {/* Top DMAPAY Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E8ECF2] px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <DmapayLogo src={config?.logoUrl} size="sm" />
          <div className="leading-none">
            <span className="font-display font-extrabold text-lg tracking-tight text-[#172033]">
              DMAPAY
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="w-9 h-9 rounded-xl bg-[#F5F6FA] hover:bg-[#E8ECF2] text-[#172033] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Refresh dashboard"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#1689DC]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            className="relative w-9 h-9 rounded-xl bg-[#F5F6FA] hover:bg-[#E8ECF2] text-[#172033] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {announcements.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#1689DC]" />
            )}
          </button>
        </div>
      </header>

      <div className="px-4 space-y-4 max-w-2xl mx-auto">
        {/* Promotional Banner Slider */}
        <section aria-label="Promotions" className="space-y-2">
          <div className="relative rounded-2xl overflow-hidden shadow-sm border border-[#1689DC]/15 bg-white">
            {currentBanner.imageUrl && !failedBannerImages[currentBanner.imageUrl] ? (
              <button
                type="button"
                onClick={() =>
                  currentBanner.id === 'banner_dmapay_telegram'
                    ? onNavigateTab('mine', 'official_service')
                    : onNavigateTab(currentBanner.ctaTab || 'buy')
                }
                className="block w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1689DC]"
                aria-label={currentBanner.title || 'Open promotion'}
              >
                <img
                  src={currentBanner.imageUrl}
                  alt={currentBanner.title || 'DMAPAY Promotional Banner'}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedBannerImages((prev) => ({
                      ...prev,
                      [currentBanner.imageUrl as string]: true
                    }))
                  }
                  className="w-full h-auto block object-cover"
                />
              </button>
            ) : (
              <div
                className="p-5 text-white min-h-[146px] flex flex-col justify-between transition-all duration-500"
                style={{
                  background: `linear-gradient(135deg, ${currentBanner.accentFrom || '#1689DC'} 0%, ${
                    currentBanner.accentTo || '#087ACB'
                  } 100%)`
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 max-w-[85%]">
                    {currentBanner.badgeText && (
                      <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-white/20 text-white">
                        {currentBanner.badgeText}
                      </span>
                    )}
                    <h2 className="font-display font-extrabold text-lg sm:text-xl text-white leading-snug">
                      {currentBanner.title}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-white/90 leading-relaxed line-clamp-2">
                      {currentBanner.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3">
                  {currentBanner.ctaLabel ? (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(currentBanner.ctaTab || 'buy')}
                      className="min-h-[34px] px-3.5 rounded-lg bg-white text-[#087ACB] font-bold text-xs inline-flex items-center gap-1 shadow-sm hover:bg-[#F5F6FA] transition-colors cursor-pointer"
                    >
                      <span>{currentBanner.ctaLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <div />
                  )}
                </div>
              </div>
            )}
          </div>

          {activeBanners.length > 1 && (
            <div className="flex items-center justify-center gap-1.5">
              {activeBanners.map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBannerIndex(idx)}
                  aria-label={`Banner ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === bannerIndex % activeBanners.length
                      ? 'w-5 bg-[#1689DC]'
                      : 'w-1.5 bg-[#CBD5E1] hover:bg-[#94A3B8]'
                  }`}
                />
              ))}
            </div>
          )}
        </section>

        {/* MAIN BALANCE CARD — My IToken */}
        <section className="dma-card rounded-2xl p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#9299A5] shrink-0">
                My IToken
              </span>
              <span className="text-[11px] font-semibold text-[#5B6474] font-mono-num">
                1 Rs = 1 IToken, 1 USDT ≈ 109.5 IToken
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="font-display font-extrabold font-mono-num text-3xl sm:text-4xl text-[#172033] tracking-tight">
                {formatInr(wallet.availablePaise)}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-semibold text-[#1689DC] bg-[#EBF5FD] px-2 py-0.5 rounded-md">
                  +{rewardPercent}% Reward
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('mine', 'itoken')}
                  className="text-xs font-bold text-[#1689DC] hover:text-[#087ACB] inline-flex items-center gap-0.5 cursor-pointer py-1"
                >
                  <span>Wallet</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Large Blue BUY Button */}
          <button
            type="button"
            onClick={() => onNavigateTab('buy')}
            className="w-full min-h-[50px] py-3.5 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] active:scale-[0.99] text-white font-display font-extrabold text-base tracking-wide shadow-[0_6px_18px_-4px_rgba(22,137,220,0.45)] flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <span>BUY ITOKEN</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {/* Minimum Order Notice */}
          <div className="flex items-center justify-between text-[11px] text-[#9299A5] pt-0.5">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1689DC]" />
              <span>Minimum order: ₹{Math.max(200, Number(config?.minDepositInr ?? 200)).toLocaleString('en-IN')} • Max: ₹1,00,000</span>
            </span>
            {wallet.inReviewPaise > 0 && (
              <span className="font-mono-num font-semibold text-[#087ACB]">
                In Review: ₹{formatInr(wallet.inReviewPaise)}
              </span>
            )}
          </div>
        </section>

        {/* Dynamic Backend Notification / Announcement Bar */}
        <button
          type="button"
          onClick={() => setNotifOpen(true)}
          className="w-full dma-card rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:border-[#1689DC]/40 transition-colors cursor-pointer"
        >
          <span className="w-7 h-7 rounded-lg bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center shrink-0">
            <Megaphone className="w-3.5 h-3.5" />
          </span>
          <p className="text-xs font-medium text-[#172033] truncate flex-1">
            {latestAnnouncementText}
          </p>
          <ChevronRight className="w-4 h-4 text-[#9299A5] shrink-0" />
        </button>

        {/* STATISTICS & TRADING CONTROLS */}
        <section className="dma-card rounded-2xl p-4 sm:p-5 space-y-4">
          {/* Top Metrics Row */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('mine', 'today_profit')}
              className="rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-transparent hover:border-[#1689DC]/25 p-3.5 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#9299A5]">Today&apos;s Profit</span>
                <TrendingUp className="w-4 h-4 text-[#1689DC]" />
              </div>
              <div className="font-mono-num font-extrabold text-lg text-[#172033] mt-1.5">
                ₹{formatInr(todayProfitPaise)}
              </div>
              <div className="text-[11px] font-medium text-[#9299A5] mt-0.5">
                Verified earnings today
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('buy')}
              className="rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-transparent hover:border-[#1689DC]/25 p-3.5 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#9299A5]">Reward Rate</span>
                <Percent className="w-4 h-4 text-[#1689DC]" />
              </div>
              <div className="font-mono-num font-extrabold text-lg text-[#1689DC] mt-1.5">
                {rewardPercent}%
              </div>
              <div className="text-[11px] font-medium text-[#9299A5] mt-0.5">
                On verified Buy orders
              </div>
            </button>
          </div>

          <div className="h-px bg-[#E8ECF2]" />

          {/* Auto Selling Toggle Row */}
          <div className="flex items-center justify-between gap-3 py-0.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#172033]">Auto Selling</div>
                <div className="text-xs text-[#9299A5] truncate">
                  {autoSelling
                    ? `Active • Range ₹${Math.max(200, profile.orderSizePreference?.minInr ?? 200).toLocaleString('en-IN')}–₹${(profile.orderSizePreference?.maxInr ?? 50000).toLocaleString('en-IN')}`
                    : 'Match outgoing sell orders automatically'}
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoSelling}
              disabled={togglingAutoSell}
              onClick={handleToggleAutoSelling}
              className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                autoSelling ? 'bg-[#1689DC]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  autoSelling ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="h-px bg-[#E8ECF2]" />

          {/* Action Buttons: Buy History, Sell Faster, Sell History */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateTab('mine', 'buy_history')}
              className="min-h-[46px] rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E8ECF2] px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-colors cursor-pointer"
            >
              <History className="w-4 h-4 text-[#1689DC]" />
              <span className="text-[11px] font-bold text-[#172033]">Buy History</span>
              {pendingBuyCount > 0 && (
                <span className="text-[10px] font-bold text-[#1689DC]">{pendingBuyCount} active</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (wallet.availablePaise < 20000) {
                  onShowToast('Low balance — cannot sell fast. Minimum ₹200 required.');
                  return;
                }
                onNavigateTab('mine', 'sell_create');
              }}
              className="min-h-[46px] rounded-xl bg-[#EBF5FD] hover:bg-[#DCEEFB] border border-[#1689DC]/30 px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-colors cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4 text-[#087ACB]" />
              <span className="text-[11px] font-bold text-[#087ACB]">Sell Faster</span>
              <span className="text-[10px] font-semibold text-[#1689DC]">Withdraw UPI</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('mine', 'sell_history')}
              className="min-h-[46px] rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E8ECF2] px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-colors cursor-pointer"
            >
              <Clock className="w-4 h-4 text-[#1689DC]" />
              <span className="text-[11px] font-bold text-[#172033]">Sell History</span>
              {pendingSellCount > 0 && (
                <span className="text-[10px] font-bold text-[#1689DC]">{pendingSellCount} active</span>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* Announcements / Notifications Modal */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-[#172033]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#E8ECF2] max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E8ECF2] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#1689DC]" />
                <h3 className="font-display font-bold text-base text-[#172033]">
                  Announcements &amp; Notices
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#F5F6FA] text-[#9299A5] hover:text-[#172033] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              {announcements.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <p className="text-sm font-bold text-[#172033]">No new announcements</p>
                  <p className="text-xs text-[#9299A5]">
                    Official DMAPAY updates and account notices will appear here.
                  </p>
                </div>
              ) : (
                announcements.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#F5F6FA] border border-[#E8ECF2] p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#172033]">{item.title}</span>
                      <span className="text-[10px] font-medium text-[#9299A5] shrink-0">
                        {new Date(item.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short'
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-[#5B6474] leading-relaxed">{item.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
