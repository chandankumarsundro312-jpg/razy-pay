import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Home, Ticket, CheckCircle2, Users, User } from 'lucide-react';
import {
  UserProfile,
  WalletBalances,
  BuyOrder,
  SellWithdrawRequest,
  LedgerEntry,
  ExchangeRateConfig,
  RushPayPlatformConfig,
  OrderRewardsStatus,
  TaskProgressStatus,
  DailyLoginStatus,
  UnifiedOrderRecord,
  ShareEarnSummary,
  PromoBannerItem,
  NotificationRecord,
  ITokenTransferRecord,
  TeamDashboardSummary
} from '../../types/rushpay';
import { DmapayHomeTab, DmapayTab, DmapayMineSubPage } from './DmapayHomeTab';
import { DmapayBuyTab } from './DmapayBuyTab';
import { DmapayUpiTab } from './DmapayUpiTab';
import { DmapayTeamTab } from './DmapayTeamTab';
import { DmapayMineTab } from './DmapayMineTab';
import { DmapayLogo } from './DmapayLogo';

interface DmapayDashboardProps {
  profile: UserProfile;
  wallet: WalletBalances;
  recentOrders: BuyOrder[];
  recentWithdrawals: SellWithdrawRequest[];
  recentLedger: LedgerEntry[];
  orderRewards?: OrderRewardsStatus;
  taskProgress?: TaskProgressStatus;
  dailyLogin?: DailyLoginStatus;
  shareEarn?: ShareEarnSummary;
  unifiedOrders?: UnifiedOrderRecord[];
  teamStats?: {
    totalInvites: number;
    totalEarnedPaise: number;
    referrals: any[];
  };
  teamSummary?: TeamDashboardSummary;
  transfers?: ITokenTransferRecord[];
  announcements?: NotificationRecord[];
  banners?: PromoBannerItem[];
  todayProfitPaise?: number;
  rewardPercent?: number;
  rates: ExchangeRateConfig;
  config: RushPayPlatformConfig;
  onRefreshData: () => Promise<void> | void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{
  id: DmapayTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'buy', label: 'Buy', icon: Ticket },
  { id: 'upi', label: 'UPI', icon: CheckCircle2 },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'mine', label: 'Mine', icon: User }
];

export const DmapayDashboard: React.FC<DmapayDashboardProps> = ({
  profile,
  wallet,
  recentOrders = [],
  recentWithdrawals = [],
  recentLedger = [],
  orderRewards,
  taskProgress,
  dailyLogin,
  shareEarn,
  teamSummary,
  transfers = [],
  announcements = [],
  banners = [],
  todayProfitPaise,
  rewardPercent,
  rates,
  config,
  onRefreshData,
  onOpenAdmin,
  onLogout
}) => {
  const [activeTab, setActiveTab] = useState<DmapayTab>('home');
  const [mineSubPage, setMineSubPage] = useState<DmapayMineSubPage>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleNavigateTab = (tab: DmapayTab, subPage?: DmapayMineSubPage) => {
    setActiveTab(tab);
    if (tab === 'mine') {
      setMineSubPage(subPage ?? null);
    } else {
      setMineSubPage(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const effectiveRewardPercent =
    typeof rewardPercent === 'number'
      ? rewardPercent
      : Number(config?.buyRewardPercent ?? 5.6);

  const effectiveTodayProfitPaise =
    typeof todayProfitPaise === 'number'
      ? todayProfitPaise
      : Number(wallet.dailyEarnedPaise ?? 0);

  const effectiveTeamSummary: TeamDashboardSummary = useMemo(
    () =>
      teamSummary || {
        teamCount: 0,
        totalCommissionPaise: 0,
        myTotalProfitPaise: wallet.totalEarnedPaise || 0,
        todayTeamTopupsPaise: 0,
        todayDirectUsdtPaise: 0,
        rates: {
          level1Percent: Number(config?.teamLevel1Percent ?? 0.3),
          level2Percent: Number(config?.teamLevel2Percent ?? 0.2),
          level3Percent: Number(config?.teamLevel3Percent ?? 0.1)
        },
        level1: [],
        level2: [],
        level3: [],
        commissionHistory: [],
        referralActivity: []
      },
    [teamSummary, wallet.totalEarnedPaise, config]
  );

  const isAdmin = profile.role === 'admin' || profile.role === 'superadmin';
  if (config?.isMaintenanceMode && !isAdmin) {
    return (
      <div className="min-h-screen w-full bg-[#F5F6FA] text-[#172033] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#E8ECF2] p-7 text-center space-y-4 shadow-sm">
          <DmapayLogo src={config?.logoUrl} size="lg" className="mx-auto" />
          <h1 className="font-display font-extrabold text-xl text-[#172033]">
            Scheduled Maintenance
          </h1>
          <p className="text-sm text-[#5B6474] leading-relaxed">
            DMAPAY is performing a scheduled upgrade to improve payment processing and wallet security. Your IToken balance and records remain completely safe.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onRefreshData()}
              className="min-h-[42px] px-5 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-xs cursor-pointer"
            >
              Check Again
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[42px] px-5 rounded-xl bg-[#F5F6FA] hover:bg-[#E8ECF2] text-[#172033] font-bold text-xs cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F5F6FA] text-[#172033] pb-24">
      {/* Subtle Top Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#172033] text-white text-xs font-bold shadow-xl flex items-center gap-2 max-w-[90vw]">
          <CheckCircle2 className="w-4 h-4 text-[#1689DC] shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}

      {/* Active Section Content */}
      <main>
        {activeTab === 'home' && (
          <DmapayHomeTab
            profile={profile}
            wallet={wallet}
            recentOrders={recentOrders}
            recentWithdrawals={recentWithdrawals}
            rates={rates}
            config={config}
            banners={banners.length > 0 ? banners : config?.banners || []}
            announcements={announcements}
            todayProfitPaise={effectiveTodayProfitPaise}
            rewardPercent={effectiveRewardPercent}
            onNavigateTab={handleNavigateTab}
            onRefreshData={onRefreshData}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'buy' && (
          <DmapayBuyTab
            config={config}
            recentOrders={recentOrders}
            onRefreshData={onRefreshData}
            onShowToast={showToast}
            onOpenBuyHistory={() => handleNavigateTab('mine', 'buy_history')}
          />
        )}

        {activeTab === 'upi' && (
          <DmapayUpiTab
            profile={profile}
            recentOrders={recentOrders}
            recentWithdrawals={recentWithdrawals}
            onRefreshData={onRefreshData}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'team' && (
          <DmapayTeamTab
            profile={profile}
            teamSummary={effectiveTeamSummary}
            config={config}
            rewardPercent={effectiveRewardPercent}
            onShowToast={showToast}
          />
        )}

        {activeTab === 'mine' && (
          <DmapayMineTab
            profile={profile}
            wallet={wallet}
            recentOrders={recentOrders}
            recentWithdrawals={recentWithdrawals}
            recentLedger={recentLedger}
            transfers={transfers}
            orderRewards={orderRewards}
            taskProgress={taskProgress}
            dailyLogin={dailyLogin}
            shareEarn={shareEarn}
            config={config}
            todayProfitPaise={effectiveTodayProfitPaise}
            rewardPercent={effectiveRewardPercent}
            subPage={mineSubPage}
            onChangeSubPage={(p) => {
              setMineSubPage(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onNavigateTab={handleNavigateTab}
            onRefreshData={onRefreshData}
            onOpenAdmin={onOpenAdmin}
            onLogout={onLogout}
            onShowToast={showToast}
          />
        )}
      </main>

      {/* FIXED FIVE-TAB BOTTOM NAVIGATION BAR (HOME | BUY | UPI | TEAM | MINE) */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E8ECF2] shadow-[0_-4px_20px_-4px_rgba(23,32,51,0.06)]"
      >
        <div className="max-w-2xl mx-auto grid grid-cols-5 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  isActive ? 'text-[#1689DC]' : 'text-[#9299A5] hover:text-[#172033]'
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span className={`text-[11px] leading-none ${isActive ? 'font-extrabold' : 'font-semibold'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
