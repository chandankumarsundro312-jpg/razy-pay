import React, { useState, useEffect } from 'react';
import {
  Gift,
  Award,
  CalendarCheck,
  Check,
  CheckCircle2,
  X,
  RefreshCw,
  Lock,
  Sparkles
} from 'lucide-react';
import {
  OrderRewardsStatus,
  TaskProgressStatus,
  DailyLoginStatus,
  UnifiedOrderRecord
} from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';
import {
  syncOrderRewardClaimToFirestore,
  syncTaskClaimToFirestore,
  syncDailyLoginToFirestore
} from '../../lib/firestoreService';

interface HomeFeatureGridProps {
  userId: string;
  taskProgress?: TaskProgressStatus;
  orderRewards?: OrderRewardsStatus;
  dailyLogin?: DailyLoginStatus;
  unifiedOrders?: UnifiedOrderRecord[];
  onRefreshData: () => void;
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
  onNavigateToBuy: () => void;
}

const DEFAULT_TASK_PROGRESS: TaskProgressStatus = {
  taskId: 'seven_day_10orders_streak',
  title: 'Complete 10 Buy RP Orders Daily (7 Days)',
  requiredOrdersPerDay: 10,
  requiredRpPerDay: 10,
  requiredDays: 7,
  dailyRewardInr: 100,
  rewardInr: 700,
  rewardPaise: 70000,
  completedDays: 0,
  consecutiveStreak: 0,
  isCompleted: false,
  isClaimed: false,
  todayCompleted: false,
  todayOrdersCompleted: 0,
  todayRpPurchased: 0,
  days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
    day,
    completed: false,
    ordersCompleted: 0,
    rpPurchased: 0
  }))
};

const DEFAULT_ORDER_REWARDS: OrderRewardsStatus = {
  completedOrdersCount: 0,
  maxOrdersTarget: 50,
  totalClaimedInr: 0,
  claimableCount: 0,
  milestones: [
    { id: 'milestone_10', targetOrders: 10, rewardInr: 10, rewardPaise: 1000, unlocked: false, claimed: false, progressPercent: 0 },
    { id: 'milestone_20', targetOrders: 20, rewardInr: 20, rewardPaise: 2000, unlocked: false, claimed: false, progressPercent: 0 },
    { id: 'milestone_30', targetOrders: 30, rewardInr: 30, rewardPaise: 3000, unlocked: false, claimed: false, progressPercent: 0 },
    { id: 'milestone_40', targetOrders: 40, rewardInr: 40, rewardPaise: 4000, unlocked: false, claimed: false, progressPercent: 0 },
    { id: 'milestone_50', targetOrders: 50, rewardInr: 100, rewardPaise: 10000, unlocked: false, claimed: false, progressPercent: 0 }
  ]
};

function buildDefaultDailyLogin(): DailyLoginStatus {
  const MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ];
  const todayDateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
  const [yStr, mStr, dStr] = todayDateKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const todayDay = Number(dStr);
  const monthKey = `${yStr}-${mStr}`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    return {
      day,
      dateKey: `${monthKey}-${String(day).padStart(2, '0')}`,
      weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
      ordersCompleted: 0,
      isToday: day === todayDay,
      isPast: day < todayDay,
      isFuture: day > todayDay,
      claimed: false,
      canClaim: false,
      rewardInr: 10
    };
  });

  return {
    monthKey,
    monthLabel: `${MONTH_NAMES[Math.max(0, month - 1)]} ${year}`,
    year,
    month,
    daysInMonth,
    firstDayOfWeek,
    todayDateKey,
    todayDay,
    dailyRewardInr: 10,
    requiredOrdersPerDay: 1,
    todayOrdersCompleted: 0,
    todayEligible: false,
    todayClaimed: false,
    claimedDaysThisMonth: 0,
    totalEarnedThisMonthInr: 0,
    totalClaimedAllTimeInr: 0,
    currentStreak: 0,
    days
  };
}

const UsdtIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="16" cy="16" r="15" fill="#26A17B" fillOpacity="0.22" stroke="#34D399" strokeWidth="1.5" />
    <path
      d="M17.92 17.07V17.07C17.81 17.08 17.25 17.11 16.01 17.11C15.02 17.11 14.32 17.08 14.08 17.07V17.07C10.27 16.9 7.42 16.24 7.42 15.44C7.42 14.65 10.27 13.99 14.08 13.82V16.4C14.33 16.42 15.04 16.46 16.02 16.46C17.2 16.46 17.8 16.41 17.92 16.4V13.82C21.72 13.99 24.56 14.65 24.56 15.44C24.56 16.24 21.72 16.9 17.92 17.07ZM17.92 13.55V11.24H23.22V7.72H8.78V11.24H14.08V13.55C9.77 13.75 6.53 14.6 6.53 15.62C6.53 16.64 9.77 17.49 14.08 17.69V25.1H17.92V17.69C22.22 17.49 25.45 16.64 25.45 15.62C25.45 14.6 22.22 13.75 17.92 13.55Z"
      fill="#34D399"
    />
  </svg>
);

export const HomeFeatureGrid: React.FC<HomeFeatureGridProps> = ({
  userId,
  taskProgress: initialTaskProgress,
  orderRewards: initialOrderRewards,
  dailyLogin: initialDailyLogin,
  onRefreshData,
  onSuccessMessage,
  onErrorMessage,
  onNavigateToBuy
}) => {
  const [taskProgress, setTaskProgress] = useState<TaskProgressStatus>(
    initialTaskProgress || DEFAULT_TASK_PROGRESS
  );
  const [orderRewards, setOrderRewards] = useState<OrderRewardsStatus>(
    initialOrderRewards || DEFAULT_ORDER_REWARDS
  );
  const [dailyLogin, setDailyLogin] = useState<DailyLoginStatus>(
    () => initialDailyLogin || buildDefaultDailyLogin()
  );

  const [isClaimingTask, setIsClaimingTask] = useState(false);
  const [claimingMilestoneId, setClaimingMilestoneId] = useState<string | null>(null);
  const [isClaimingDailyLogin, setIsClaimingDailyLogin] = useState(false);
  const [activeModal, setActiveModal] = useState<'usdt' | 'task' | 'rewards' | 'dailyLogin' | null>(null);
  const [isLoadingModalData, setIsLoadingModalData] = useState(false);

  useEffect(() => {
    if (initialTaskProgress) setTaskProgress(initialTaskProgress);
  }, [initialTaskProgress]);

  useEffect(() => {
    if (initialOrderRewards) setOrderRewards(initialOrderRewards);
  }, [initialOrderRewards]);

  useEffect(() => {
    if (initialDailyLogin) setDailyLogin(initialDailyLogin);
  }, [initialDailyLogin]);

  const progressPercent = Math.min(
    100,
    Math.round(((taskProgress.completedDays || 0) / (taskProgress.requiredDays || 7)) * 100)
  );

  const handleOpenTaskModal = async () => {
    setActiveModal('task');
    setIsLoadingModalData(true);
    try {
      const res = await rushApi.getTaskProgress();
      if (res?.taskProgress) setTaskProgress(res.taskProgress);
    } catch {
      // Keep latest prop state
    } finally {
      setIsLoadingModalData(false);
    }
  };

  const handleOpenRewardsModal = async () => {
    setActiveModal('rewards');
    setIsLoadingModalData(true);
    try {
      const res = await rushApi.getOrderRewards();
      if (res?.orderRewards) setOrderRewards(res.orderRewards);
    } catch {
      // Keep latest prop state
    } finally {
      setIsLoadingModalData(false);
    }
  };

  const handleClaimMilestoneReward = async (milestoneId: string) => {
    if (claimingMilestoneId) return;
    setClaimingMilestoneId(milestoneId);
    try {
      const res = await rushApi.claimOrderMilestoneReward(milestoneId);
      if (res.orderRewards) {
        setOrderRewards(res.orderRewards);
        syncOrderRewardClaimToFirestore(userId, res.orderRewards).catch(() => {});
      }
      onSuccessMessage(res.message || `₹${res.rewardInr} Order Completion Reward credited to your wallet!`);
      onRefreshData();
    } catch (err: any) {
      onErrorMessage(err?.message || 'Unable to claim milestone reward right now.');
    } finally {
      setClaimingMilestoneId(null);
    }
  };

  const handleOpenDailyLoginModal = async () => {
    setActiveModal('dailyLogin');
    setIsLoadingModalData(true);
    try {
      const res = await rushApi.getDailyLogin();
      if (res?.dailyLogin) setDailyLogin(res.dailyLogin);
    } catch {
      // Keep latest prop state
    } finally {
      setIsLoadingModalData(false);
    }
  };

  const handleClaimDailyLogin = async () => {
    if (isClaimingDailyLogin || dailyLogin.todayClaimed || !dailyLogin.todayEligible) return;
    setIsClaimingDailyLogin(true);
    try {
      const res = await rushApi.claimDailyLogin();
      if (res.dailyLogin) {
        setDailyLogin(res.dailyLogin);
        syncDailyLoginToFirestore(userId, res.dailyLogin).catch(() => {});
      }
      onSuccessMessage(res.message || '🎉 ₹10 Daily Login Reward credited to your wallet balance!');
      onRefreshData();
    } catch (err: any) {
      onErrorMessage(err?.message || 'Complete at least 1 order today to claim ₹10 Daily Login reward.');
    } finally {
      setIsClaimingDailyLogin(false);
    }
  };

  const handleClaimTaskReward = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isClaimingTask || taskProgress.isClaimed || !taskProgress.isCompleted) return;

    setIsClaimingTask(true);
    try {
      const res = await rushApi.claimTaskReward();
      if (res.taskProgress) {
        setTaskProgress(res.taskProgress);
        syncTaskClaimToFirestore(userId, res.taskProgress).catch(() => {});
      }
      onSuccessMessage(res.message || '₹700 7-Day Task Reward (₹100/day) credited to your wallet balance!');
      onRefreshData();
    } catch (err: any) {
      onErrorMessage(err?.message || 'Unable to claim task reward right now.');
    } finally {
      setIsClaimingTask(false);
    }
  };

  return (
    <>
      {/* 4-Column Equal Square Quick-Action Buttons Directly Below Total Withdrawn & Total Earned */}
      <div className="grid grid-cols-4 gap-2.5 sm:gap-4 w-full">
        {/* 1. USDT Button */}
        <button
          type="button"
          onClick={() => setActiveModal('usdt')}
          className="aspect-square w-full rounded-2xl sm:rounded-3xl bg-slate-900/75 hover:bg-slate-900/95 backdrop-blur-2xl border border-white/15 hover:border-emerald-400/40 shadow-xl p-2 sm:p-4 flex flex-col items-center justify-center gap-1.5 sm:gap-2.5 relative overflow-hidden cursor-pointer transition-all group active:scale-95"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent pointer-events-none" />
          <span className="absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 px-1 sm:px-1.5 py-0.5 rounded-md bg-white/[0.07] border border-white/10 text-[6px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-0.5 leading-none">
            <Lock className="w-2 h-2 sm:w-2.5 sm:h-2.5" />
            <span className="hidden sm:inline">SOON</span>
          </span>
          <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
            <UsdtIcon className="w-5 h-5 sm:w-7 sm:h-7" />
          </div>
          <div className="text-center space-y-0.5 min-w-0 w-full">
            <span className="font-black text-[10px] sm:text-sm text-white tracking-wider block truncate">
              USDT
            </span>
            <span className="text-[6.5px] sm:text-[10px] font-bold uppercase tracking-wider text-emerald-300/90 block truncate leading-tight">
              COMING SOON
            </span>
          </div>
        </button>

        {/* 2. TASK Button */}
        <button
          type="button"
          onClick={handleOpenTaskModal}
          className="aspect-square w-full rounded-2xl sm:rounded-3xl bg-slate-900/80 hover:bg-slate-900/95 backdrop-blur-2xl border border-white/15 hover:border-amber-400/40 shadow-xl p-2 sm:p-4 flex flex-col items-center justify-center gap-1.5 sm:gap-2.5 relative overflow-hidden cursor-pointer transition-all group active:scale-95"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/40 to-transparent pointer-events-none" />
          <span className="absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 px-1 sm:px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-[7px] sm:text-[10px] font-mono font-black text-emerald-300 leading-none">
            ₹{taskProgress.rewardInr || 700}
          </span>
          <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
            <Gift className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
          <div className="text-center space-y-0.5 min-w-0 w-full">
            <span className="font-black text-[10px] sm:text-sm text-white tracking-wider block truncate">
              TASK
            </span>
            {(taskProgress.isClaimed || taskProgress.isCompleted) && (
              <span className="text-[7px] sm:text-[10px] font-mono font-bold text-amber-300 block truncate leading-tight">
                {taskProgress.isClaimed
                  ? 'Claimed'
                  : `Claim ₹${taskProgress.rewardInr || 700}`}
              </span>
            )}
          </div>
        </button>

        {/* 3. ORDER COMPLETION REWARD Button (Replaced NOTICE in exact 3rd slot) */}
        <button
          type="button"
          onClick={handleOpenRewardsModal}
          className="aspect-square w-full rounded-2xl sm:rounded-3xl bg-slate-900/80 hover:bg-slate-900/95 backdrop-blur-2xl border border-white/15 hover:border-blue-400/40 shadow-xl p-2 sm:p-4 flex flex-col items-center justify-center gap-1.5 sm:gap-2.5 relative overflow-hidden cursor-pointer transition-all group active:scale-95"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/40 to-transparent pointer-events-none" />
          <span
            className={`absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 px-1 sm:px-1.5 py-0.5 rounded-md border text-[7px] sm:text-[10px] font-mono font-black leading-none ${
              orderRewards.claimableCount > 0
                ? 'bg-emerald-500/25 border-emerald-400/40 text-emerald-300 animate-pulse'
                : 'bg-blue-500/20 border-blue-400/30 text-blue-200'
            }`}
          >
            {orderRewards.claimableCount > 0 ? `${orderRewards.claimableCount} Ready` : '₹200'}
          </span>
          <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-blue-500/15 border border-blue-400/30 text-blue-300 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
            <Award className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
          <div className="text-center space-y-0.5 min-w-0 w-full">
            <span className="font-black text-[10px] sm:text-sm text-white tracking-wider block truncate">
              REWARD
            </span>
            {orderRewards.claimableCount > 0 && (
              <span className="text-[7px] sm:text-[10px] font-mono font-bold text-blue-300 block truncate leading-tight">
                Claim Now
              </span>
            )}
          </div>
        </button>

        {/* 4. DAILY LOGIN Button (Replaced ORDER in exact 4th slot) */}
        <button
          type="button"
          onClick={handleOpenDailyLoginModal}
          className="aspect-square w-full rounded-2xl sm:rounded-3xl bg-slate-900/80 hover:bg-slate-900/95 backdrop-blur-2xl border border-white/15 hover:border-purple-400/40 shadow-xl p-2 sm:p-4 flex flex-col items-center justify-center gap-1.5 sm:gap-2.5 relative overflow-hidden cursor-pointer transition-all group active:scale-95"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/40 to-transparent pointer-events-none" />
          <span
            className={`absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 px-1 sm:px-1.5 py-0.5 rounded-md border text-[7px] sm:text-[10px] font-mono font-black leading-none ${
              dailyLogin.todayClaimed
                ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300'
                : dailyLogin.todayEligible
                ? 'bg-emerald-500/25 border-emerald-400/40 text-emerald-300 animate-pulse'
                : 'bg-purple-500/25 border-purple-400/30 text-purple-200'
            }`}
          >
            {dailyLogin.todayClaimed ? '✓ ₹10' : dailyLogin.todayEligible ? 'Claim ₹10' : '₹10/Day'}
          </span>
          <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-purple-500/15 border border-purple-400/30 text-purple-300 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
            <CalendarCheck className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
          <div className="text-center space-y-0.5 min-w-0 w-full">
            <span className="font-black text-[9.5px] sm:text-xs text-white tracking-wider block truncate">
              DAILY LOGIN
            </span>
            {(dailyLogin.todayClaimed || dailyLogin.todayEligible) && (
              <span className="text-[7px] sm:text-[10px] font-mono font-bold text-purple-300 block truncate leading-tight">
                {dailyLogin.todayClaimed ? 'Claimed' : 'Claim Now'}
              </span>
            )}
          </div>
        </button>
      </div>

      {/* MODAL 0: USDT COMING SOON INFO MODAL */}
      {activeModal === 'usdt' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-slate-900 border border-white/15 shadow-2xl p-6 text-center space-y-4 relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/40 to-transparent pointer-events-none" />
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="absolute top-4 right-4 p-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-16 h-16 rounded-3xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center mx-auto shadow-inner">
              <UsdtIcon className="w-9 h-9" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-black uppercase tracking-widest">
                <Lock className="w-3 h-3" />
                COMING SOON
              </span>
            </div>

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="w-full py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-95"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* MODAL 1: 7-DAY TASK DETAILS & CLAIM MODAL */}
      {activeModal === 'task' && (
        <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
          <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
                <Gift className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                  TASK — 7-Day Streak Reward
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 max-w-2xl mx-auto w-full space-y-5 text-xs">
            <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-950 border border-amber-500/30 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
                    Reward Amount
                  </span>
                  <div className="text-3xl font-black text-white font-mono mt-0.5">
                    ₹{(taskProgress.rewardInr || 700).toFixed(2)}
                  </div>
                  <span className="text-[10px] text-emerald-300 font-bold block mt-0.5">
                    ₹{taskProgress.dailyRewardInr || 100} / Day × 7 Days
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    Streak Progress
                  </span>
                  <div className="text-2xl font-black text-emerald-400 font-mono mt-0.5">
                    {taskProgress.completedDays} / 7 Days
                  </div>
                  <span className="text-[10px] font-mono text-amber-300 font-bold block mt-0.5">
                    ₹{taskProgress.completedDays * (taskProgress.dailyRewardInr || 100)} / ₹{taskProgress.rewardInr || 700}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>Daily Requirement: Complete {taskProgress.requiredOrdersPerDay || 10} Buy RP Orders (₹{taskProgress.dailyRewardInr || 100}/day)</span>
                  <span className="font-mono font-bold text-amber-300">{progressPercent}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className={`h-full transition-all duration-500 rounded-full ${
                      taskProgress.isCompleted
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-r from-amber-500 to-orange-400'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {isLoadingModalData && (
              <div className="flex items-center justify-center gap-2 text-slate-400 py-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Validating daily orders...</span>
              </div>
            )}

            {/* Day 1 to Day 7 Breakdown */}
            <div className="space-y-2.5">
              <h4 className="font-black text-xs uppercase tracking-wider text-slate-400 px-1">
                Daily Progress (Day 1 – Day 7)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {taskProgress.days.map((d) => {
                  const ordersCount = d.ordersCompleted ?? 0;
                  const targetOrders = taskProgress.requiredOrdersPerDay || 10;
                  return (
                    <div
                      key={d.day}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                        d.completed
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : 'bg-slate-900/80 border-slate-800 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center font-mono font-black text-xs ${
                            d.completed
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {d.completed ? <Check className="w-4 h-4" /> : `D${d.day}`}
                        </div>
                        <div>
                          <span className="font-bold text-white block">Day {d.day}</span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {d.completed ? 'Completed' : 'Complete 10 Buy RP Orders'}
                          </span>
                        </div>
                      </div>
                      <div className="text-right space-y-0.5">
                        <span
                          className={`font-mono font-bold text-xs block ${
                            d.completed ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {ordersCount} / {targetOrders} Orders
                        </span>
                        <span
                          className={`font-mono font-black text-[10px] block ${
                            d.completed ? 'text-emerald-300' : 'text-amber-300/80'
                          }`}
                        >
                          {d.completed ? `+₹${taskProgress.dailyRewardInr || 100}` : `₹${taskProgress.dailyRewardInr || 100}`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={!taskProgress.isCompleted || taskProgress.isClaimed || isClaimingTask}
                onClick={() => handleClaimTaskReward()}
                className={`w-full py-4 rounded-2xl font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 border ${
                  taskProgress.isClaimed
                    ? 'bg-slate-800 border-slate-700 text-emerald-400 cursor-default'
                    : taskProgress.isCompleted
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 border-emerald-300/40 text-slate-950 shadow-xl shadow-emerald-500/25 cursor-pointer active:scale-98'
                    : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                {isClaimingTask ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Validating &amp; Claiming ₹{taskProgress.rewardInr || 700}...</span>
                  </>
                ) : taskProgress.isClaimed ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>₹{taskProgress.rewardInr || 700} Reward Already Claimed</span>
                  </>
                ) : taskProgress.isCompleted ? (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>CLAIM REWARD (₹{taskProgress.rewardInr || 700})</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>CLAIM REWARD (Complete {7 - taskProgress.completedDays} More Days)</span>
                  </>
                )}
              </button>

              {!taskProgress.todayCompleted && !taskProgress.isClaimed && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveModal(null);
                    onNavigateToBuy();
                  }}
                  className="w-full py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-98"
                >
                  Go to Buy RP (Complete 10 Buy RP Orders Today)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: ORDER COMPLETION REWARD SYSTEM (REPLACED NOTICE) */}
      {activeModal === 'rewards' && (
        <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
          <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                  REWARD — Order Completion System
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 max-w-2xl mx-auto w-full space-y-5 text-xs">
            {/* Overall Verified Order Summary */}
            <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-blue-500/15 via-slate-900 to-slate-950 border border-blue-500/30 shadow-xl space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-300 block">
                    Verified Completed Buy RP Orders
                  </span>
                  <div className="text-3xl font-black text-white font-mono mt-0.5">
                    {orderRewards.completedOrdersCount}{' '}
                    <span className="text-base text-slate-400">/ {orderRewards.maxOrdersTarget || 50}</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    Rewards Claimed
                  </span>
                  <div className="text-2xl font-black text-emerald-400 font-mono mt-0.5">
                    ₹{orderRewards.totalClaimedInr} <span className="text-xs text-slate-400">/ ₹200</span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>Overall Milestone Progress (Max 50 Buy RP Orders)</span>
                  <span className="font-mono font-bold text-blue-300">
                    {Math.min(100, Math.round((orderRewards.completedOrdersCount / 50) * 100))}%
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className="h-full transition-all duration-500 rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400"
                    style={{
                      width: `${Math.min(100, Math.round((orderRewards.completedOrdersCount / 50) * 100))}%`
                    }}
                  />
                </div>
              </div>
            </div>

            {isLoadingModalData && (
              <div className="flex items-center justify-center gap-2 text-slate-400 py-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Verifying completed orders...</span>
              </div>
            )}

            {/* 5 Reward Milestones */}
            <div className="space-y-3">
              <h4 className="font-black text-xs uppercase tracking-wider text-slate-400 px-1">
                Order Completion Milestones (5 Tiers)
              </h4>
              {orderRewards.milestones.map((m) => {
                const isClaimingThis = claimingMilestoneId === m.id;
                const currentCount = Math.min(orderRewards.completedOrdersCount, m.targetOrders);
                const remaining = Math.max(0, m.targetOrders - orderRewards.completedOrdersCount);
                return (
                  <div
                    key={m.id}
                    className={`p-4 rounded-3xl border space-y-3 shadow-lg transition-all ${
                      m.claimed
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : m.unlocked
                        ? 'bg-gradient-to-br from-blue-900/35 via-slate-900 to-slate-950 border-blue-400/40'
                        : 'bg-slate-900/85 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-2xl flex items-center justify-center font-mono font-black text-xs shrink-0 border ${
                            m.claimed
                              ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                              : m.unlocked
                              ? 'bg-blue-500/20 text-blue-300 border-blue-400/40'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {m.claimed ? <Check className="w-4 h-4" /> : `${m.targetOrders}`}
                        </div>
                        <div className="min-w-0">
                          <div className="font-black text-sm text-white truncate">
                            Complete {m.targetOrders} Buy RP Orders
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {currentCount} / {m.targetOrders} Verified Buy RP Orders
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Reward
                        </span>
                        <span className="font-mono font-black text-lg text-emerald-400">
                          ₹{m.rewardInr}
                        </span>
                      </div>
                    </div>

                    {/* Milestone Progress Bar */}
                    <div className="space-y-1">
                      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden border border-white/5">
                        <div
                          className={`h-full transition-all duration-500 rounded-full ${
                            m.claimed || m.unlocked
                              ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                              : 'bg-gradient-to-r from-blue-500 to-indigo-400'
                          }`}
                          style={{ width: `${m.progressPercent}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>{m.progressPercent}%</span>
                        <span>
                          {m.claimed
                            ? 'Reward Credited'
                            : m.unlocked
                            ? 'Unlocked — Ready to Claim'
                            : `${remaining} more verified Buy RP order${remaining === 1 ? '' : 's'} needed`}
                        </span>
                      </div>
                    </div>

                    {/* CLAIM REWARD / CLAIMED / LOCKED Action */}
                    <button
                      type="button"
                      disabled={!m.unlocked || m.claimed || Boolean(claimingMilestoneId)}
                      onClick={() => handleClaimMilestoneReward(m.id)}
                      className={`w-full py-2.5 rounded-2xl font-black text-[11px] uppercase tracking-wider border transition-all flex items-center justify-center gap-1.5 ${
                        m.claimed
                          ? 'bg-slate-800/80 border-slate-700 text-emerald-400 cursor-default'
                          : m.unlocked
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 border-emerald-300/40 text-slate-950 shadow-lg shadow-emerald-500/20 cursor-pointer active:scale-98'
                          : 'bg-white/[0.04] border-white/10 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isClaimingThis ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Validating &amp; Crediting ₹{m.rewardInr}...</span>
                        </>
                      ) : m.claimed ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>CLAIMED (₹{m.rewardInr})</span>
                        </>
                      ) : m.unlocked ? (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>CLAIM REWARD (₹{m.rewardInr})</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>CLAIM REWARD (Locked)</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {orderRewards.completedOrdersCount < 50 && (
              <button
                type="button"
                onClick={() => {
                  setActiveModal(null);
                  onNavigateToBuy();
                }}
                className="w-full py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-98"
              >
                Go to Buy RP (Complete More Orders)
              </button>
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: MONTHLY DAILY LOGIN CALENDAR (₹10/DAY IF 1 ORDER COMPLETED DAILY) */}
      {activeModal === 'dailyLogin' && (
        <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
          <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-500/15 border border-purple-500/30 text-purple-400 flex items-center justify-center">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                  DAILY LOGIN — {dailyLogin.monthLabel}
                </h3>
                <p className="text-[11px] text-purple-300 font-medium">
                  ₹{dailyLogin.dailyRewardInr}/Day • Complete 1 Order Daily to Claim
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 max-w-2xl mx-auto w-full space-y-5 text-xs">
            {/* Summary Banner */}
            <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-purple-500/15 via-slate-900 to-slate-950 border border-purple-500/30 shadow-xl space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-300 block">
                    Daily Check-In Reward
                  </span>
                  <div className="text-3xl font-black text-white font-mono mt-0.5">
                    ₹{dailyLogin.dailyRewardInr}.00{' '}
                    <span className="text-sm font-bold text-slate-400">/ Day</span>
                  </div>
                  <span className="text-[10px] text-emerald-300 font-bold block mt-1">
                    Condition: Complete 1 Order Daily
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    {dailyLogin.monthLabel} Earned
                  </span>
                  <div className="text-2xl font-black text-emerald-400 font-mono mt-0.5">
                    ₹{dailyLogin.totalEarnedThisMonthInr}
                  </div>
                </div>
              </div>

              {/* Today's Eligibility Indicator */}
              <div
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                  dailyLogin.todayClaimed
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : dailyLogin.todayEligible
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-slate-900/90 border-slate-800 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {dailyLogin.todayClaimed || dailyLogin.todayEligible ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <span className="font-bold text-[11px] truncate">
                    {dailyLogin.todayClaimed
                      ? `Today's ₹${dailyLogin.dailyRewardInr} Daily Login Claimed!`
                      : dailyLogin.todayEligible
                      ? `${dailyLogin.todayOrdersCompleted} Order Completed Today — ₹${dailyLogin.dailyRewardInr} Ready!`
                      : `Complete 1 order today to unlock ₹${dailyLogin.dailyRewardInr}`}
                  </span>
                </div>
              </div>
            </div>

            {isLoadingModalData && (
              <div className="flex items-center justify-center gap-2 text-slate-400 py-1">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Syncing monthly calendar...</span>
              </div>
            )}

            {/* Monthly Calendar Grid (Dates according to current month) */}
            <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-xl space-y-3">
              <div className="flex items-center justify-between px-1">
                <h4 className="font-black text-xs uppercase tracking-wider text-white">
                  {dailyLogin.monthLabel} ({dailyLogin.daysInMonth} Days)
                </h4>
                <div className="flex items-center gap-3 text-[10px] font-bold">
                  <span className="flex items-center gap-1 text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                    Claimed
                  </span>
                  <span className="flex items-center gap-1 text-purple-300">
                    <span className="w-2 h-2 rounded-full bg-purple-400 inline-block" />
                    Today
                  </span>
                </div>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1.5 text-center">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((wk) => (
                  <div
                    key={wk}
                    className="py-1 text-[10px] font-black uppercase tracking-wider text-slate-500"
                  >
                    {wk}
                  </div>
                ))}
              </div>

              {/* Calendar Days Grid */}
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {/* Leading empty slots matching the 1st weekday of the month */}
                {Array.from({ length: dailyLogin.firstDayOfWeek }, (_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    className="aspect-square rounded-2xl bg-slate-950/30 border border-slate-900/50"
                  />
                ))}

                {/* Actual Dates 1..daysInMonth */}
                {dailyLogin.days.map((d) => {
                  const isInteractiveClaim = d.canClaim && !isClaimingDailyLogin;
                  return (
                    <button
                      key={d.dateKey}
                      type="button"
                      disabled={!isInteractiveClaim}
                      onClick={() => {
                        if (isInteractiveClaim) handleClaimDailyLogin();
                      }}
                      title={
                        d.claimed
                          ? `${d.dateKey}: ₹${d.rewardInr} Claimed`
                          : d.canClaim
                          ? `Tap to claim ₹${d.rewardInr} for ${d.dateKey}`
                          : d.isToday
                          ? `Today (${d.dateKey}): Complete 1 order to unlock ₹${d.rewardInr}`
                          : d.dateKey
                      }
                      className={`aspect-square rounded-2xl border p-1 flex flex-col items-center justify-center gap-0.5 transition-all relative ${
                        d.claimed
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 cursor-default'
                          : d.canClaim
                          ? 'bg-gradient-to-br from-emerald-500/30 to-teal-500/20 border-emerald-400 text-white shadow-lg shadow-emerald-500/25 cursor-pointer hover:scale-105 active:scale-95 ring-2 ring-emerald-400/40'
                          : d.isToday
                          ? 'bg-purple-500/20 border-purple-400/60 text-white ring-1 ring-purple-400/40 cursor-default'
                          : d.isPast
                          ? 'bg-slate-950/60 border-slate-800/60 text-slate-600 cursor-default'
                          : 'bg-slate-950/90 border-slate-800 text-slate-300 cursor-default'
                      }`}
                    >
                      <span className="font-mono font-black text-xs sm:text-sm leading-none">
                        {d.day}
                      </span>
                      {d.claimed ? (
                        <span className="text-[8px] sm:text-[9px] font-black text-emerald-400 flex items-center gap-0.5 leading-none">
                          <Check className="w-2.5 h-2.5" />
                          ₹{d.rewardInr}
                        </span>
                      ) : d.canClaim ? (
                        <span className="text-[8px] sm:text-[9px] font-black text-emerald-300 animate-pulse leading-none">
                          +₹{d.rewardInr}
                        </span>
                      ) : d.isToday ? (
                        <span className="text-[7px] sm:text-[8px] font-black uppercase tracking-wider text-purple-300 leading-none">
                          Today
                        </span>
                      ) : d.isFuture ? (
                        <span className="text-[8px] sm:text-[9px] font-mono font-bold text-slate-500 leading-none">
                          ₹{d.rewardInr}
                        </span>
                      ) : (
                        <span className="text-[8px] font-mono text-slate-700 leading-none">—</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={!dailyLogin.todayEligible || dailyLogin.todayClaimed || isClaimingDailyLogin}
                onClick={handleClaimDailyLogin}
                className={`w-full py-4 rounded-2xl font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 border ${
                  dailyLogin.todayClaimed
                    ? 'bg-slate-800 border-slate-700 text-emerald-400 cursor-default'
                    : dailyLogin.todayEligible
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 border-emerald-300/40 text-slate-950 shadow-xl shadow-emerald-500/25 cursor-pointer active:scale-98'
                    : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                {isClaimingDailyLogin ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Crediting ₹{dailyLogin.dailyRewardInr}...</span>
                  </>
                ) : dailyLogin.todayClaimed ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Today&apos;s ₹{dailyLogin.dailyRewardInr} Reward Claimed</span>
                  </>
                ) : dailyLogin.todayEligible ? (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>CLAIM ₹{dailyLogin.dailyRewardInr} DAILY LOGIN</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Complete 1 Order Today to Claim ₹{dailyLogin.dailyRewardInr}</span>
                  </>
                )}
              </button>

              {!dailyLogin.todayEligible && !dailyLogin.todayClaimed && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveModal(null);
                    onNavigateToBuy();
                  }}
                  className="w-full py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-98"
                >
                  Go to Buy RP (Complete 1 Order Today)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
