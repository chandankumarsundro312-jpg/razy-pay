import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  CreditCard,
  Lock,
  Users,
  Search,
  ExternalLink,
  ShieldCheck,
  Send,
  FileText,
  Home,
  User,
  Plus,
  Building2,
  Inbox,
  ChevronRight,
  X,
  Eye,
  EyeOff,
  HelpCircle,
  Headphones,
  Gift,
  LogOut,
  MessageCircle,
  Sparkles,
  Coins,
  Banknote,
  UserPlus,
  Share2,
  History,
  Flame,
  Pencil,
  Zap,
  KeyRound
} from 'lucide-react';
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
  RegisteredSettlementWallet,
  ShareEarnSummary
} from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';
import { api } from '../../utils/api';
import { HomeFeatureGrid } from './HomeFeatureGrid';
import { HomePromoBanners } from './HomePromoBanners';
import { HomeUserGuide } from './HomeUserGuide';
import { HomeShareEarnCard } from './HomeShareEarnCard';
import { UpiWithdrawalSection } from './UpiWithdrawalSection';
import {
  syncOrderToFirestore,
  syncWithdrawalToFirestore,
  syncUserToFirestore
} from '../../lib/firestoreService';

interface RushDashboardProps {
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
  rates: ExchangeRateConfig;
  config: RushPayPlatformConfig;
  onRefreshData: () => void;
  onLogout: () => void;
  onOpenAdmin?: () => void;
}

// Mask 5 characters/digits of the UPI ID / account number for display in Sell RP
const maskSellUpiIdentifier = (value?: string): string => {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';

  const atIndex = trimmed.indexOf('@');
  const localPart = atIndex >= 0 ? trimmed.slice(0, atIndex) : trimmed;
  const domainPart = atIndex >= 0 ? trimmed.slice(atIndex) : '';

  const maskCount = Math.min(5, localPart.length);
  const visibleCount = localPart.length - maskCount;
  const startVisible = Math.ceil(visibleCount / 2);
  const endVisible = visibleCount - startVisible;

  const maskedLocal =
    localPart.slice(0, startVisible) +
    '*'.repeat(maskCount) +
    (endVisible > 0 ? localPart.slice(localPart.length - endVisible) : '');

  return `${maskedLocal}${domainPart}`;
};

const toIstDateKey = (input?: string | Date): string => {
  const dateObj = input ? (typeof input === 'string' ? new Date(input) : input) : new Date();
  const safeDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(safeDate);
  } catch {
    return new Date(safeDate.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  }
};

const getCurrentIstDateKey = (): string => toIstDateKey(new Date());

const getMsUntilNextIstMidnight = (): number => {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const elapsedTodayIstMs = (Date.now() + IST_OFFSET_MS) % DAY_MS;
  return Math.max(1000, DAY_MS - elapsedTodayIstMs + 500);
};

const formatTxDateTime = (input?: string | Date): string => {
  if (!input) return '—';
  const dateObj = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(dateObj.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(dateObj);
  } catch {
    return dateObj.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }
};

export const RushDashboard: React.FC<RushDashboardProps> = ({
  profile,
  wallet,
  recentOrders,
  recentWithdrawals,
  recentLedger,
  orderRewards,
  taskProgress,
  dailyLogin,
  shareEarn,
  unifiedOrders = [],
  teamStats,
  rates,
  config,
  onRefreshData,
  onLogout,
  onOpenAdmin
}) => {
  const [activeTab, setActiveTab] = useState<'home' | 'buy' | 'sell' | 'profile' | 'overview' | 'withdraw' | 'history' | 'security' | 'referrals'>('home');

  // Buy State & L1 Random Plan Generation
  const [buyAmountInr, setBuyAmountInr] = useState<number | ''>('');
  const [buyMethod, setBuyMethod] = useState<'upi_qr' | 'razorpay'>('upi_qr');
  const [activePaymentChannel, setActivePaymentChannel] = useState<'qr' | 'upi_id'>('qr');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [buySelectedLevel, setBuySelectedLevel] = useState<string>('L1');
  const [buySearchOpen, setBuySearchOpen] = useState<boolean>(false);
  const [buySearchQuery, setBuySearchQuery] = useState<string>('');
  const [isSubmittingBuy, setIsSubmittingBuy] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<BuyOrder | null>(null);
  const [paymentViewMode, setPaymentViewMode] = useState<'cashier' | 'qr'>('cashier');
  const [utrInput, setUtrInput] = useState('');
  const [isConfirmingUtr, setIsConfirmingUtr] = useState(false);
  const [isCheckingGateway, setIsCheckingGateway] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [dailyLoginOpenTrigger, setDailyLoginOpenTrigger] = useState<number>(0);

  // Editable Profile Username state (auto-persisted to backend server & Cloud Firestore)
  const [displayedFullName, setDisplayedFullName] = useState<string>(profile.fullName || '');
  const [isEditingUsername, setIsEditingUsername] = useState<boolean>(false);
  const [usernameDraft, setUsernameDraft] = useState<string>(profile.fullName || '');
  const [isSavingUsername, setIsSavingUsername] = useState<boolean>(false);
  const cancelUsernameEditRef = useRef<boolean>(false);

  useEffect(() => {
    setDisplayedFullName(profile.fullName || '');
    if (!isEditingUsername) {
      setUsernameDraft(profile.fullName || '');
    }
  }, [profile.fullName, isEditingUsername]);

  const handleSaveUsername = async (overrideName?: string) => {
    const raw = overrideName !== undefined ? overrideName : usernameDraft;
    const cleaned = raw.replace(/\s+/g, ' ').trim();

    if (!cleaned || cleaned.length < 2) {
      setActionError('Username must be at least 2 characters long.');
      setUsernameDraft(displayedFullName);
      setIsEditingUsername(false);
      return;
    }

    if (cleaned === displayedFullName.trim()) {
      setIsEditingUsername(false);
      return;
    }

    setIsSavingUsername(true);
    setActionError(null);
    try {
      const res = await rushApi.updateProfile({ fullName: cleaned });
      const updatedProfile = res?.profile || { ...profile, fullName: cleaned };
      setDisplayedFullName(updatedProfile.fullName);
      setUsernameDraft(updatedProfile.fullName);
      setIsEditingUsername(false);
      syncUserToFirestore({ profile: updatedProfile, wallet }).catch(() => {});
      onRefreshData();
      setActionSuccess('Username updated & saved to server!');
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update username');
    } finally {
      setIsSavingUsername(false);
    }
  };
  const [actionError, setActionError] = useState<string | null>(null);
  const [isPayingRazorpay, setIsPayingRazorpay] = useState(false);

  // One-time Referral Code entry inside My Team (hides permanently once applied)
  const [referralCodeInput, setReferralCodeInput] = useState<string>('');
  const [isApplyingReferral, setIsApplyingReferral] = useState<boolean>(false);
  const [referralApplyError, setReferralApplyError] = useState<string | null>(null);
  const [hasAppliedReferralCode, setHasAppliedReferralCode] = useState<boolean>(
    Boolean(profile.referredBy)
  );

  useEffect(() => {
    if (profile.referredBy) {
      setHasAppliedReferralCode(true);
    }
  }, [profile.referredBy]);

  const handleApplyReferralCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = referralCodeInput.trim().toUpperCase();
    if (!cleaned) {
      setReferralApplyError('Please enter a referral code.');
      return;
    }

    setIsApplyingReferral(true);
    setReferralApplyError(null);
    setActionError(null);
    try {
      const res = await rushApi.applyReferralCode(cleaned);
      const updatedProfile = res?.profile || { ...profile, referredBy: cleaned };
      setHasAppliedReferralCode(true);
      setReferralCodeInput('');
      syncUserToFirestore({ profile: updatedProfile, wallet }).catch(() => {});
      onRefreshData();
      setActionSuccess(res?.message || 'Referral code applied successfully!');
    } catch (err: any) {
      setReferralApplyError(err?.message || 'Failed to apply referral code.');
    } finally {
      setIsApplyingReferral(false);
    }
  };

  // Auto-hide success notice after exactly 5 seconds
  useEffect(() => {
    if (!actionSuccess) return;
    const timer = setTimeout(() => {
      setActionSuccess(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [actionSuccess]);

  // Auto-hide error notice after exactly 5 seconds
  useEffect(() => {
    if (!actionError) return;
    const timer = setTimeout(() => {
      setActionError(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [actionError]);

  // Plan Data Model (L1: ₹200–₹499, L2: ₹501–₹999)
  interface PlanTier {
    id: string;
    level: string;
    amount: number;
    baseCommission: number; // 9% of amount
    additionalCommission: number; // configured ₹2
    totalCommission: number; // 9% + ₹2
    finalRp: number; // Order Amount + 9% + ₹2
  }

  // Configured additional commission: ₹2
  const ADDITIONAL_COMMISSION_INR = 2;

  // Generator for non-duplicate random plans based on selected Level
  const generateLevelPlans = useCallback((level: string, count = 6): PlanTier[] => {
    const chosenAmounts = new Set<number>();
    let minAmount = 200;
    let maxAmount = 499;

    if (level === 'L2') {
      // L2 MEIN 500 SE UPER OR 1000 SE NICHE (501 to 999)
      minAmount = 501;
      maxAmount = 999;
    } else if (level === 'L3') {
      minAmount = 1001;
      maxAmount = 2499;
    } else if (level === 'L4') {
      minAmount = 2501;
      maxAmount = 4999;
    } else if (level === 'L5') {
      minAmount = 5001;
      maxAmount = 9999;
    } else if (level === 'L6') {
      minAmount = 10001;
      maxAmount = 24999;
    } else if (level === 'L7') {
      minAmount = 25001;
      maxAmount = 50000;
    }

    while (chosenAmounts.size < count) {
      const randAmt = Math.floor(Math.random() * (maxAmount - minAmount + 1)) + minAmount;
      chosenAmounts.add(randAmt);
    }

    const plans: PlanTier[] = Array.from(chosenAmounts).map((amt, idx) => {
      // 9% commission automatically calculate ho
      const baseCommission = Number((amt * 0.09).toFixed(2));
      // Additional Commission L3 tak hi rakho (L1, L2, L3 get ₹2, L4+ get ₹0)
      const isEligibleForAdditionalCommission = ['L1', 'L2', 'L3'].includes(level);
      const additionalCommission = isEligibleForAdditionalCommission ? ADDITIONAL_COMMISSION_INR : 0;
      const totalCommission = Number((baseCommission + additionalCommission).toFixed(2));
      // Final RP = Order Amount + 9% Commission + Additional Commission
      const finalRp = Number((amt + totalCommission).toFixed(2));

      return {
        id: `${level}-PLAN-${idx + 1}-${amt}`,
        level,
        amount: amt,
        baseCommission,
        additionalCommission,
        totalCommission,
        finalRp
      };
    });

    return plans;
  }, []);

  // State to hold persistent plans for EACH level (L1, L2, L3, etc.)
  // Taaki L1 se L2 jaane par aur wapas L1 aane par wahi amounts rahein,
  // aur amounts sirf Refresh button dabane par hi change hon.
  const [levelPlansMap, setLevelPlansMap] = useState<Record<string, PlanTier[]>>(() => {
    return {
      L1: generateLevelPlans('L1', 6),
      L2: generateLevelPlans('L2', 6),
      L3: generateLevelPlans('L3', 6),
      L4: generateLevelPlans('L4', 6),
      L5: generateLevelPlans('L5', 6),
      L6: generateLevelPlans('L6', 6),
      L7: generateLevelPlans('L7', 6)
    };
  });

  const [isRefreshingPlans, setIsRefreshingPlans] = useState<boolean>(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  // Active plans for current level (from persistent map or generated if missing)
  const currentLevelPlans = useMemo(() => {
    return levelPlansMap[buySelectedLevel] || generateLevelPlans(buySelectedLevel, 6);
  }, [levelPlansMap, buySelectedLevel, generateLevelPlans]);

  // Refresh plans with 0.5-second snappy loading animation and money icon
  const handleRefreshPlans = useCallback(() => {
    if (isRefreshingPlans) return;
    setIsRefreshingPlans(true);

    setTimeout(() => {
      const freshPlans = generateLevelPlans(buySelectedLevel, 6);
      setLevelPlansMap((prev) => ({
        ...prev,
        [buySelectedLevel]: freshPlans
      }));
      setSelectedPlanId(null);
      setIsRefreshingPlans(false);
    }, 500);
  }, [generateLevelPlans, buySelectedLevel, isRefreshingPlans]);

  // Auto-refresh plan amounts whenever user returns (goes back) after tapping Receive
  const wasOrderModalOpenRef = useRef(false);
  useEffect(() => {
    if (createdOrder) {
      wasOrderModalOpenRef.current = true;
    } else if (wasOrderModalOpenRef.current) {
      wasOrderModalOpenRef.current = false;
      const freshPlans = generateLevelPlans(buySelectedLevel, 6);
      setLevelPlansMap((prev) => ({
        ...prev,
        [buySelectedLevel]: freshPlans
      }));
      setSelectedPlanId(null);
      setBuyAmountInr('');
      onRefreshData();
    }
  }, [createdOrder, buySelectedLevel, generateLevelPlans, onRefreshData]);

  // Withdraw / Sell State & Saved Wallets
  const [withdrawUnits, setWithdrawUnits] = useState<number | ''>('');
  const [withdrawMethod, setWithdrawMethod] = useState<'upi' | 'bank_neft'>('upi');
  const [upiId, setUpiId] = useState('');
  const [accHolderName, setAccHolderName] = useState(profile.fullName);
  const [accNumber, setAccNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [withdrawPin, setWithdrawPin] = useState('');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);

  // Registered Wallets & Modals state (persisted on server profile + localStorage mirror)
  type RegisteredWallet = RegisteredSettlementWallet;

  const [savedWallets, setSavedWallets] = useState<RegisteredWallet[]>(() => {
    if (Array.isArray(profile.savedWallets) && profile.savedWallets.length > 0) {
      return profile.savedWallets;
    }

    try {
      const stored = localStorage.getItem(`rush_wallets_${profile.id}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback to profile
    }

    // Initialize from permanently stored profile UPI ID / Bank Account
    const initialList: RegisteredWallet[] = [];
    if (profile.upiId) {
      initialList.push({
        id: `wallet_upi_${profile.id}`,
        type: 'upi',
        title: 'Primary UPI Wallet',
        accountIdentifier: profile.upiId,
        holderName: profile.upiHolderName || profile.fullName,
        isDefault: true,
        createdAt: profile.createdAt || new Date().toISOString()
      });
    }
    if (profile.bankAccount?.accountNumber) {
      initialList.push({
        id: `wallet_bank_${profile.id}`,
        type: 'bank',
        title: profile.bankAccount.bankName || 'Primary Bank Account',
        accountIdentifier: profile.bankAccount.accountNumber,
        holderName: profile.bankAccount.holderName || profile.fullName,
        bankName: profile.bankAccount.bankName,
        ifsc: profile.bankAccount.ifscCode,
        isDefault: initialList.length === 0,
        createdAt: profile.createdAt || new Date().toISOString()
      });
    }
    return initialList;
  });

  const migratedLocalWalletsRef = useRef<boolean>(false);
  useEffect(() => {
    if (Array.isArray(profile.savedWallets)) {
      setSavedWallets(profile.savedWallets);
      try {
        localStorage.setItem(`rush_wallets_${profile.id}`, JSON.stringify(profile.savedWallets));
      } catch {
        // ignore storage quota errors
      }
      return;
    }

    // One-time migration: if user has locally saved wallets not yet pushed to server profile, save them on server
    if (!migratedLocalWalletsRef.current && savedWallets.length > 0) {
      migratedLocalWalletsRef.current = true;
      rushApi
        .saveWalletSettings({ savedWallets })
        .then((res) => {
          if (res?.profile) {
            syncUserToFirestore({ profile: res.profile, wallet }).catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, [profile.id, profile.savedWallets]);

  const [selectedUpiProvider, setSelectedUpiProvider] = useState<'phonepe' | 'paytm' | 'navi' | 'gpay'>('phonepe');
  const [isAddWalletOpen, setIsAddWalletOpen] = useState(false);
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [recordHistoryTab, setRecordHistoryTab] = useState<'Ongoing' | 'Successful' | 'Pending' | 'Failed'>('Ongoing');
  const [isBuyHistoryOpen, setIsBuyHistoryOpen] = useState(false);
  const [buyHistoryFilter, setBuyHistoryFilter] = useState<'All' | 'Pending' | 'Completed' | 'Failed'>('All');
  const [newWalletType, setNewWalletType] = useState<'upi' | 'bank'>('upi');
  const [newWalletUpi, setNewWalletUpi] = useState('');
  const [newWalletHolder, setNewWalletHolder] = useState(profile.fullName || '');
  const [newWalletAcc, setNewWalletAcc] = useState('');
  const [newWalletIfsc, setNewWalletIfsc] = useState('');
  const [newWalletBankName, setNewWalletBankName] = useState('');

  // Admin Portal Trigger State
  const [isAdminPromptOpen, setIsAdminPromptOpen] = useState(false);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [isVerifyingAdmin, setIsVerifyingAdmin] = useState(false);

  // Profile / Mine state
  const [showMobile, setShowMobile] = useState<boolean>(true);
  const [activeProfileModal, setActiveProfileModal] = useState<'newbie' | 'faq' | 'service' | 'transactions' | 'changePassword' | 'transactionPassword' | null>(null);

  // Self-Service Transaction Password (6-Digit Numeric) State (Mine Tab)
  const [hasTransactionPin, setHasTransactionPin] = useState<boolean>(Boolean(profile.hasPin));
  const [oldTxPinInput, setOldTxPinInput] = useState('');
  const [txPinInput, setTxPinInput] = useState('');
  const [confirmTxPinInput, setConfirmTxPinInput] = useState('');
  const [showOldTxPin, setShowOldTxPin] = useState(false);
  const [showTxPin, setShowTxPin] = useState(false);
  const [showConfirmTxPin, setShowConfirmTxPin] = useState(false);
  const [isSavingTxPin, setIsSavingTxPin] = useState(false);
  const [txPinError, setTxPinError] = useState<string | null>(null);
  const [txPinSuccess, setTxPinSuccess] = useState<string | null>(null);

  useEffect(() => {
    setHasTransactionPin(Boolean(profile.hasPin));
  }, [profile.hasPin]);

  const handleOpenTransactionPasswordModal = () => {
    setOldTxPinInput('');
    setTxPinInput('');
    setConfirmTxPinInput('');
    setShowOldTxPin(false);
    setShowTxPin(false);
    setShowConfirmTxPin(false);
    setTxPinError(null);
    setTxPinSuccess(null);
    setActiveProfileModal('transactionPassword');
  };

  const handleSaveTransactionPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxPinError(null);
    setTxPinSuccess(null);

    const cleanedOldPin = oldTxPinInput.replace(/\D/g, '');
    const cleanedPin = txPinInput.replace(/\D/g, '');
    const cleanedConfirm = confirmTxPinInput.replace(/\D/g, '');

    if (hasTransactionPin) {
      if (!/^\d{6}$/.test(cleanedOldPin)) {
        setTxPinError('Please enter your 6-digit Old Transaction Password.');
        return;
      }
    }

    if (!/^\d{6}$/.test(cleanedPin)) {
      setTxPinError('Transaction Password must be exactly 6 numeric digits.');
      return;
    }

    if (cleanedPin !== cleanedConfirm) {
      setTxPinError('New Transaction Password and Confirm Password do not match.');
      return;
    }

    if (hasTransactionPin && cleanedOldPin === cleanedPin) {
      setTxPinError('New Transaction Password must be different from Old Transaction Password.');
      return;
    }

    setIsSavingTxPin(true);
    try {
      const wasAlreadySet = hasTransactionPin;
      const res = await rushApi.setPin(
        cleanedPin,
        wasAlreadySet ? cleanedOldPin : undefined
      );
      setHasTransactionPin(true);
      syncUserToFirestore({ profile: { ...profile, hasPin: true }, wallet }).catch(() => {});
      setTxPinSuccess(
        res?.message ||
          (wasAlreadySet
            ? 'Transaction Password updated successfully!'
            : '6-digit Transaction Password set successfully!')
      );
      setOldTxPinInput('');
      setTxPinInput('');
      setConfirmTxPinInput('');
      setActionSuccess(
        wasAlreadySet
          ? 'Transaction Password updated securely.'
          : '6-digit Transaction Password set securely.'
      );
      onRefreshData();
    } catch (err: any) {
      setTxPinError(err?.message || 'Failed to save Transaction Password.');
    } finally {
      setIsSavingTxPin(false);
    }
  };

  // Self-Service Change Password State (Mine Tab)
  const [currentPwdInput, setCurrentPwdInput] = useState('');
  const [newPwdInput, setNewPwdInput] = useState('');
  const [confirmNewPwdInput, setConfirmNewPwdInput] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmNewPwd, setShowConfirmNewPwd] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [changePwdError, setChangePwdError] = useState<string | null>(null);
  const [changePwdSuccess, setChangePwdSuccess] = useState<string | null>(null);

  const handleOpenChangePasswordModal = () => {
    setCurrentPwdInput('');
    setNewPwdInput('');
    setConfirmNewPwdInput('');
    setShowCurrentPwd(false);
    setShowNewPwd(false);
    setShowConfirmNewPwd(false);
    setChangePwdError(null);
    setChangePwdSuccess(null);
    setActiveProfileModal('changePassword');
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangePwdError(null);
    setChangePwdSuccess(null);

    if (!currentPwdInput) {
      setChangePwdError('Please enter your current password.');
      return;
    }
    if (newPwdInput.length < 4 || newPwdInput.length > 128) {
      setChangePwdError('New password must be between 4 and 128 characters.');
      return;
    }
    if (newPwdInput !== confirmNewPwdInput) {
      setChangePwdError('New password and Confirm password do not match.');
      return;
    }
    if (newPwdInput === currentPwdInput) {
      setChangePwdError('New password must be different from your current password.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await rushApi.changePassword(currentPwdInput, newPwdInput);
      if (res.syncVerifier) {
        syncUserToFirestore({ profile, wallet }, res.syncVerifier).catch(() => {});
      }
      setChangePwdSuccess(res.message || 'Password changed successfully!');
      setCurrentPwdInput('');
      setNewPwdInput('');
      setConfirmNewPwdInput('');
      setActionSuccess('Your login password has been updated successfully.');
    } catch (err: any) {
      setChangePwdError(err?.message || 'Failed to change password.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Security / PIN Setup
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isSettingPin, setIsSettingPin] = useState(false);

  // Copy referral code & unique referral link
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedRefLink, setCopiedRefLink] = useState(false);

  // Generate real clickable referral link using official Vercel front-page URL + referral code
  const REFERRAL_BASE_URL = 'https://razy-pay-liard.vercel.app/';
  const liveReferralLink = `${REFERRAL_BASE_URL}?ref=${profile.referralCode}`;

  const handleCopyRefLink = () => {
    navigator.clipboard.writeText(liveReferralLink);
    setCopiedRefLink(true);
    setTimeout(() => setCopiedRefLink(false), 2000);
  };

  // Direct UPI Intent & Live SilkPay UPI App Targets (No QR Payment)
  const TARGET_UPI_ID = config.depositUpiId || 'razypy@ptyes';
  const TARGET_MERCHANT_NAME = config.merchantName || 'Razy Pay Official';

  const isSafePaymentHref = (url?: string): boolean => {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (/^(upi|phonepe|tez|gpay|paytmmp|bhim):\/\//i.test(trimmed)) return true;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const orderUpiQuery = useMemo(() => {
    if (!createdOrder) return '';
    const exactAmount = (createdOrder.inrAmountPaise / 100).toFixed(2);
    return `pa=${encodeURIComponent(TARGET_UPI_ID)}&pn=${encodeURIComponent(
      TARGET_MERCHANT_NAME
    )}&am=${exactAmount}&cu=INR&tn=${encodeURIComponent(`Order ${createdOrder.id}`)}`;
  }, [createdOrder, TARGET_UPI_ID, TARGET_MERCHANT_NAME]);

  const orderUpiApps = useMemo(() => {
    if (!createdOrder) {
      return { phonepe: '', gpay: '', paytm: '', bhim: '', anyUpi: '', isLiveSilkPay: false };
    }
    const fallbackAny = orderUpiQuery ? `upi://pay?${orderUpiQuery}` : '';
    const fallbackPhonePe = orderUpiQuery ? `phonepe://pay?${orderUpiQuery}` : '';
    const fallbackGpay = orderUpiQuery ? `tez://upi/pay?${orderUpiQuery}` : '';
    const fallbackPaytm = orderUpiQuery ? `paytmmp://pay?${orderUpiQuery}` : '';

    const liveCashier = isSafePaymentHref(createdOrder.cashierUrl) ? createdOrder.cashierUrl! : '';
    const liveIntent = isSafePaymentHref(createdOrder.upiIntentUrl) ? createdOrder.upiIntentUrl! : '';
    const isLiveSilkPay = Boolean(liveCashier || liveIntent);

    const pick = (preferred?: string, fallback?: string) => {
      if (isSafePaymentHref(preferred)) return preferred!;
      if (liveIntent) return liveIntent;
      if (liveCashier) return liveCashier;
      return isSafePaymentHref(fallback) ? fallback! : '';
    };

    return {
      phonepe: pick(createdOrder.upiApps?.phonepe, fallbackPhonePe),
      gpay: pick(createdOrder.upiApps?.gpay, fallbackGpay),
      paytm: pick(createdOrder.upiApps?.paytm, fallbackPaytm),
      bhim: pick(createdOrder.upiApps?.bhim, fallbackAny),
      anyUpi: pick(createdOrder.upiApps?.generic || liveIntent || liveCashier, fallbackAny),
      isLiveSilkPay
    };
  }, [createdOrder, orderUpiQuery]);

  // Fixed 5-Minute Countdown Timer for Dynamic UPI QR Code (300 seconds from order creation)
  const QR_EXPIRY_SECONDS = 300;
  const [orderClockOffsetMs, setOrderClockOffsetMs] = useState<number>(0);
  const [qrSecondsLeft, setQrSecondsLeft] = useState<number>(QR_EXPIRY_SECONDS);
  const expiredOrderTriggeredRef = useRef<string | null>(null);
  const isOrderFailed = createdOrder?.status === 'failed' || createdOrder?.status === 'rejected' || createdOrder?.status === 'cancelled';
  const isQrExpired = qrSecondsLeft <= 0 || isOrderFailed;

  useEffect(() => {
    if (!createdOrder) {
      setQrSecondsLeft(QR_EXPIRY_SECONDS);
      expiredOrderTriggeredRef.current = null;
      return;
    }

    const getRemainingSeconds = () => {
      if (
        createdOrder.status === 'failed' ||
        createdOrder.status === 'rejected' ||
        createdOrder.status === 'cancelled'
      ) {
        return 0;
      }
      const endMs = createdOrder.expiresAt
        ? new Date(createdOrder.expiresAt).getTime()
        : new Date(createdOrder.createdAt).getTime() + QR_EXPIRY_SECONDS * 1000;
      const adjustedNowMs = Date.now() - orderClockOffsetMs;
      return Math.max(0, Math.ceil((endMs - adjustedNowMs) / 1000));
    };

    const triggerAutoFail = () => {
      if (
        createdOrder.status === 'pending' &&
        !createdOrder.utrNumber &&
        !createdOrder.paymentReference &&
        expiredOrderTriggeredRef.current !== createdOrder.id
      ) {
        expiredOrderTriggeredRef.current = createdOrder.id;
        rushApi
          .expireBuyOrder(createdOrder.id)
          .then((res) => {
            if (res?.order) {
              setCreatedOrder(res.order);
              syncOrderToFirestore(res.order).catch(() => {});
            }
            onRefreshData();
          })
          .catch(() => {
            onRefreshData();
          });
      }
    };

    const initialLeft = getRemainingSeconds();
    setQrSecondsLeft(initialLeft);
    if (initialLeft <= 0) {
      triggerAutoFail();
      return;
    }

    const intervalId = setInterval(() => {
      const left = getRemainingSeconds();
      setQrSecondsLeft(left);
      if (left <= 0) {
        clearInterval(intervalId);
        triggerAutoFail();
      }
    }, 1000);

    return () => clearInterval(intervalId);
  }, [createdOrder?.id, createdOrder?.status, createdOrder?.expiresAt, createdOrder?.createdAt, orderClockOffsetMs]);

  const handleOpenFailHistory = () => {
    setCreatedOrder(null);
    setBuyHistoryFilter('Failed');
    setIsBuyHistoryOpen(true);
    onRefreshData();
  };

  const formatQrTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 1st Deposit Reward Claim State (₹150 Bonus) - backed by server ledger
  const hasServerFirstDepositClaim = useMemo(
    () => recentLedger.some((l) => l.entryType === 'FIRST_DEPOSIT_REWARD'),
    [recentLedger]
  );

  const [firstDepositClaimed, setFirstDepositClaimed] = useState<boolean>(() => {
    if (recentLedger.some((l) => l.entryType === 'FIRST_DEPOSIT_REWARD')) return true;
    try {
      return localStorage.getItem(`rush_claim_first_deposit_${profile.id}`) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (hasServerFirstDepositClaim) {
      setFirstDepositClaimed(true);
      try {
        localStorage.setItem(`rush_claim_first_deposit_${profile.id}`, 'true');
      } catch {
        // ignore
      }
    }
  }, [hasServerFirstDepositClaim, profile.id]);

  const [isClaimingDeposit, setIsClaimingDeposit] = useState(false);

  // Check if user has made at least one deposit/buy
  const hasDeposited = (wallet.totalDepositedPaise && wallet.totalDepositedPaise > 0) ||
    recentOrders.some((o) => o.status === 'approved');

  const handleClaimFirstDeposit = async () => {
    if (firstDepositClaimed) return;

    if (!hasDeposited) {
      setActionError('⚠️ 1st Deposit Bonus unlock nahi hua hai! Pehle apna 1st deposit ya buy order complete karein, uske baad turant ₹150 claim karein.');
      return;
    }

    setIsClaimingDeposit(true);
    setActionError(null);

    try {
      const res = await rushApi.claimFirstDepositReward();
      setFirstDepositClaimed(true);
      try {
        localStorage.setItem(`rush_claim_first_deposit_${profile.id}`, 'true');
      } catch (e) {
        console.error(e);
      }
      setActionSuccess(res.message || '🎉 Congratulations! ₹150 1st Deposit Bonus has been successfully credited to your wallet balance.');
      onRefreshData();
    } catch (err: any) {
      setActionError(err.message || 'Failed to claim 1st deposit bonus');
    } finally {
      setIsClaimingDeposit(false);
    }
  };

  // Track current IST date and auto-refresh Total Deposited / Total Withdrawn / Total Earned at 12:00 AM IST midnight
  const [istDateKey, setIstDateKey] = useState<string>(() => getCurrentIstDateKey());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const scheduleNextMidnightRefresh = () => {
      const ms = getMsUntilNextIstMidnight();
      timer = setTimeout(() => {
        setIstDateKey(getCurrentIstDateKey());
        onRefreshData();
        scheduleNextMidnightRefresh();
      }, ms);
    };
    scheduleNextMidnightRefresh();
    return () => clearTimeout(timer);
  }, [onRefreshData]);

  const isDailyStatsForToday = !wallet.dailyStatsDateKey || wallet.dailyStatsDateKey === istDateKey;
  const effectiveDailyDepositedPaise = isDailyStatsForToday
    ? (wallet.dailyDepositedPaise ?? 0)
    : 0;
  const effectiveDailyWithdrawnPaise = isDailyStatsForToday
    ? (wallet.dailyWithdrawnPaise ?? 0)
    : 0;
  const effectiveDailyEarnedPaise = isDailyStatsForToday
    ? (wallet.dailyEarnedPaise ?? 0)
    : 0;

  const availableInr = (wallet.availablePaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  const inReviewInr = (wallet.inReviewPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  const totalDepositedInr = (effectiveDailyDepositedPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  const totalWithdrawnInr = (effectiveDailyWithdrawnPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  const totalEarnedInr = (effectiveDailyEarnedPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });

  // Handle Buy & Open Dynamic QR Directly
  const triggerBuyOrder = async (targetAmount?: number, planLevel?: string) => {
    setActionError(null);
    setActionSuccess(null);
    setIsSubmittingBuy(true);

    try {
      const numAmount = targetAmount !== undefined ? targetAmount : (Number(buyAmountInr) || 0);
      if (numAmount <= 0) {
        setActionError('Please select a plan or enter a valid amount');
        setIsSubmittingBuy(false);
        return;
      }

      // 1. Create order record on server
      const res = await rushApi.createBuyOrder({
        amountInr: numAmount,
        paymentMethod: 'upi_qr',
        planLevel: planLevel || buySelectedLevel
      });
      if (res.serverNow) {
        setOrderClockOffsetMs(Date.now() - new Date(res.serverNow).getTime());
      } else {
        setOrderClockOffsetMs(0);
      }
      expiredOrderTriggeredRef.current = null;
      const hasCashier = isSafeGatewayUrl(res.order.cashierUrl);
      setPaymentViewMode(hasCashier ? 'cashier' : 'qr');
      setCreatedOrder(res.order);
      syncOrderToFirestore(res.order).catch(() => {});
      onRefreshData();
      setActionSuccess(
        hasCashier
          ? `Order ${res.order.id} for ₹${numAmount} opened! Complete your payment via SilkPay UPI Apps.`
          : `Order ${res.order.id} for ₹${numAmount} initiated! Select any UPI App to complete payment.`
      );
    } catch (err: any) {
      setActionError(err.message || 'Failed to place buy order');
    } finally {
      setIsSubmittingBuy(false);
    }
  };

  const isSafeGatewayUrl = (url?: string): boolean => {
    if (!url) return false;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const handleCheckGatewayStatus = async (silent = false) => {
    if (!createdOrder || isCheckingGateway) return;
    if (!silent) {
      setIsCheckingGateway(true);
      setActionError(null);
    }
    try {
      const res = await rushApi.checkOrderGatewayStatus(createdOrder.id);
      if (res?.order) {
        syncOrderToFirestore(res.order).catch(() => {});
      }
      if (res?.isPaid || res?.order?.status === 'approved') {
        setActionSuccess(
          res.message || `🎉 Payment confirmed for Order ${createdOrder.id}! Balance credited to your wallet.`
        );
        setCreatedOrder(null);
        setUtrInput('');
        onRefreshData();
      } else if (!silent) {
        setActionError(res.message || 'Payment not confirmed yet. Please complete payment on the cashier page.');
      }
    } catch (err: any) {
      if (!silent) {
        setActionError(err.message || 'Unable to verify payment status right now.');
      }
    } finally {
      if (!silent) {
        setIsCheckingGateway(false);
      }
    }
  };

  // Automatic background status recovery polling when a live Gateway cashierUrl is active
  useEffect(() => {
    if (!createdOrder || !createdOrder.cashierUrl || createdOrder.status === 'approved' || isQrExpired) {
      return;
    }
    const interval = setInterval(() => {
      handleCheckGatewayStatus(true);
    }, 6000);
    return () => clearInterval(interval);
  }, [createdOrder?.id, createdOrder?.cashierUrl, createdOrder?.status, isQrExpired]);

  const handleConfirmUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createdOrder) return;
    if (isQrExpired || createdOrder.status === 'failed') {
      setActionError('5-minute timer expired. Order failed and moved to Fail History.');
      return;
    }
    setIsConfirmingUtr(true);
    setActionError(null);

    try {
      const res = await rushApi.confirmOrderPayment(createdOrder.id, {
        paymentRef: utrInput.trim()
      });
      if (res?.order) {
        syncOrderToFirestore(res.order).catch(() => {});
      }
      setActionSuccess(
        res?.autoApproved
          ? res.message || `🎉 Payment verified automatically for Order ${createdOrder.id}! Balance credited.`
          : `UTR submitted successfully for Order ${createdOrder.id}! Your payment is under verification.`
      );
      setCreatedOrder(null);
      setUtrInput('');
      onRefreshData();
    } catch (err: any) {
      setActionError(err.message || 'Payment confirmation failed');
    } finally {
      setIsConfirmingUtr(false);
    }
  };

  // Handle Withdraw
  const handleCreateWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);
    setIsSubmittingWithdraw(true);

    try {
      const numUnits = Number(withdrawUnits) || 0;
      if (numUnits <= 0) {
        setActionError('Please enter valid units');
        setIsSubmittingWithdraw(false);
        return;
      }
      const res = await rushApi.createWithdrawal({
        unitsToSell: numUnits,
        payoutMethod: withdrawMethod,
        destinationAccount: {
          upiId: withdrawMethod === 'upi' ? upiId : undefined,
          accountHolderName: accHolderName,
          accountNumber: withdrawMethod === 'bank_neft' ? accNumber : undefined,
          ifscCode: withdrawMethod === 'bank_neft' ? ifscCode : undefined
        },
        pin: withdrawPin
      });
      if (res?.withdrawal) {
        syncWithdrawalToFirestore(res.withdrawal).catch(() => {});
      }
      setActionSuccess(`Withdrawal request submitted! Funds have been atomically reserved in review escrow.`);
      setWithdrawPin('');
      onRefreshData();
      setActiveTab('home');
    } catch (err: any) {
      setActionError(err.message || 'Withdrawal request failed');
    } finally {
      setIsSubmittingWithdraw(false);
    }
  };

  // Withdrawal State (User enters own UPI ID or Bank details & Amount directly)
  const [manualWithdrawMethod, setManualWithdrawMethod] = useState<'upi' | 'bank'>('upi');
  const [manualWithdrawUid, setManualWithdrawUid] = useState<string>(() => {
    return (profile.upiId || savedWallets[0]?.accountIdentifier || '').trim();
  });
  const [manualBankHolder, setManualBankHolder] = useState<string>(() => {
    return (profile.bankAccount?.holderName || profile.fullName || '').trim();
  });
  const [manualBankAccount, setManualBankAccount] = useState<string>(() => {
    return (profile.bankAccount?.accountNumber || '').trim();
  });
  const [manualBankIfsc, setManualBankIfsc] = useState<string>(() => {
    return (profile.bankAccount?.ifscCode || '').trim().toUpperCase();
  });
  const [manualWithdrawAmount, setManualWithdrawAmount] = useState<string>('');
  const [isSubmittingManualWithdraw, setIsSubmittingManualWithdraw] = useState<boolean>(false);

  useEffect(() => {
    if (!manualWithdrawUid && profile.upiId) {
      setManualWithdrawUid(profile.upiId);
    }
    if (!manualBankAccount && profile.bankAccount?.accountNumber) {
      setManualBankAccount(profile.bankAccount.accountNumber);
    }
    if (!manualBankIfsc && profile.bankAccount?.ifscCode) {
      setManualBankIfsc(profile.bankAccount.ifscCode.toUpperCase());
    }
    if (!manualBankHolder && (profile.bankAccount?.holderName || profile.fullName)) {
      setManualBankHolder(profile.bankAccount?.holderName || profile.fullName);
    }
  }, [profile.upiId, profile.bankAccount?.accountNumber, profile.bankAccount?.ifscCode, profile.bankAccount?.holderName, profile.fullName]);

  const [withdrawalClockOffsetMs, setWithdrawalClockOffsetMs] = useState<number>(0);
  const [withdrawalNowMs, setWithdrawalNowMs] = useState<number>(() => Date.now());
  const expiredWithdrawalsTriggeredRef = useRef<Set<string>>(new Set());

  const isRecordModalOpenRef = useRef(false);
  const recordHistoryTabRef = useRef(recordHistoryTab);
  useEffect(() => {
    isRecordModalOpenRef.current = isRecordModalOpen;
  }, [isRecordModalOpen]);
  useEffect(() => {
    recordHistoryTabRef.current = recordHistoryTab;
  }, [recordHistoryTab]);

  useEffect(() => {
    const activeTimedWithdrawals = recentWithdrawals.filter(
      (w) =>
        !w.isManualWithdrawal &&
        Boolean(w.expiresAt) &&
        (w.status === 'pending' || w.status === 'under_review' || w.status === 'processing')
    );

    if (activeTimedWithdrawals.length === 0) return;

    const checkAndTick = () => {
      const adjustedNow = Date.now() - withdrawalClockOffsetMs;
      setWithdrawalNowMs(adjustedNow);

      for (const w of activeTimedWithdrawals) {
        const expiresAtMs = w.expiresAt ? new Date(w.expiresAt).getTime() : NaN;
        if (
          Number.isFinite(expiresAtMs) &&
          adjustedNow >= expiresAtMs &&
          !expiredWithdrawalsTriggeredRef.current.has(w.id)
        ) {
          expiredWithdrawalsTriggeredRef.current.add(w.id);
          rushApi
            .expireWithdrawal(w.id)
            .then((res) => {
              if (!res?.failed) {
                expiredWithdrawalsTriggeredRef.current.delete(w.id);
                return;
              }
              if (res?.withdrawal) {
                syncWithdrawalToFirestore(res.withdrawal).catch(() => {});
              }
              if (
                isRecordModalOpenRef.current &&
                (recordHistoryTabRef.current === 'Ongoing' || recordHistoryTabRef.current === 'Pending')
              ) {
                setRecordHistoryTab('Failed');
              }
              setActionError(`Withdrawal ${w.id} was not approved within 7 minutes and moved to Failed.`);
              onRefreshData();
            })
            .catch(() => {
              expiredWithdrawalsTriggeredRef.current.delete(w.id);
              onRefreshData();
            });
        }
      }
    };

    checkAndTick();
    const timer = setInterval(checkAndTick, 1000);
    return () => clearInterval(timer);
  }, [recentWithdrawals, withdrawalClockOffsetMs]);

  // Keep Ongoing withdrawals synced with Admin Approve/Fail actions while Record is open
  useEffect(() => {
    if (!isRecordModalOpen) return;
    const hasOngoing = recentWithdrawals.some(
      (w) => w.status === 'pending' || w.status === 'under_review' || w.status === 'processing'
    );
    if (!hasOngoing) return;
    const syncTimer = setInterval(() => {
      onRefreshData();
    }, 5000);
    return () => clearInterval(syncTimer);
  }, [isRecordModalOpen, recentWithdrawals]);

  const handleManualWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const isBank = manualWithdrawMethod === 'bank';
    const cleanUid = manualWithdrawUid.trim();
    const cleanHolder = manualBankHolder.trim();
    const cleanAccount = manualBankAccount.replace(/\s+/g, '').trim();
    const cleanIfsc = manualBankIfsc.replace(/\s+/g, '').toUpperCase().trim();

    if (isBank) {
      if (cleanHolder.length < 2) {
        setActionError('Please enter a valid Account Holder Name.');
        return;
      }
      if (!/^[A-Za-z0-9]{6,24}$/.test(cleanAccount)) {
        setActionError('Please enter a valid Bank Account Number (6–24 digits).');
        return;
      }
      if (!/^[A-Z0-9]{6,15}$/.test(cleanIfsc)) {
        setActionError('Please enter a valid IFSC Code (e.g. SBIN0001234).');
        return;
      }
    } else if (cleanUid.length < 3) {
      setActionError('Please enter a valid UPI ID (e.g. 9876543210@ybl).');
      return;
    }

    const parsedAmount = Number(manualWithdrawAmount);
    const availableInr = wallet.availablePaise / 100;

    if (!Number.isFinite(parsedAmount) || parsedAmount < 200) {
      setActionError('Minimum withdrawal amount is ₹200.');
      return;
    }

    if (Math.round(parsedAmount * 100) > wallet.availablePaise) {
      setActionError(
        `Insufficient balance! Available balance is ₹${availableInr.toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })}.`
      );
      return;
    }

    setIsSubmittingManualWithdraw(true);
    try {
      const res = await rushApi.createManualWithdrawal(
        isBank
          ? {
              amountInr: parsedAmount,
              payoutMethod: 'bank',
              accountHolderName: cleanHolder,
              accountNumber: cleanAccount,
              ifscCode: cleanIfsc
            }
          : {
              amountInr: parsedAmount,
              payoutMethod: 'upi',
              uidOrUpiId: cleanUid,
              accountHolderName: profile.fullName
            }
      );

      if (res.serverNow) {
        setWithdrawalClockOffsetMs(Date.now() - new Date(res.serverNow).getTime());
      } else {
        setWithdrawalClockOffsetMs(0);
      }
      setWithdrawalNowMs(Date.now());
      syncWithdrawalToFirestore(res.withdrawal).catch(() => {});
      setManualWithdrawAmount('');
      onRefreshData();
      setRecordHistoryTab('Pending');
      setIsRecordModalOpen(true);
      setActionSuccess(
        `Withdrawal request for ₹${parsedAmount.toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })} to ${isBank ? `Bank A/C ${cleanAccount}` : cleanUid} submitted!`
      );
    } catch (err: any) {
      setActionError(err.message || 'Failed to submit withdrawal request');
    } finally {
      setIsSubmittingManualWithdraw(false);
    }
  };

  // Handle Add Wallet Registration (Permanently saved to Database & Firestore — max 1 wallet in Sell RP)
  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    if (savedWallets.length >= 1) {
      setActionError('Only 1 wallet can be added in Sell RP. Please remove your existing wallet first.');
      setIsAddWalletOpen(false);
      return;
    }

    if (newWalletType === 'upi') {
      if (!newWalletUpi.trim()) {
        setActionError('Please enter a valid UPI ID');
        return;
      }
      const providerNameMap = {
        phonepe: 'PhonePe',
        paytm: 'Paytm',
        navi: 'Navi',
        gpay: 'Google Pay'
      };

      const newWallet: RegisteredWallet = {
        id: `wallet_${Date.now()}`,
        type: 'upi',
        title: `${providerNameMap[selectedUpiProvider]} UPI`,
        accountIdentifier: newWalletUpi.trim(),
        holderName: newWalletHolder.trim() || profile.fullName,
        provider: selectedUpiProvider,
        isDefault: true,
        createdAt: new Date().toISOString()
      };
      const updated = [newWallet];
      setSavedWallets(updated);
      try {
        localStorage.setItem(`rush_wallets_${profile.id}`, JSON.stringify(updated));
      } catch (err) {
        console.error(err);
      }
      setUpiId(newWallet.accountIdentifier);
      setWithdrawMethod('upi');

      // Permanently store in backend database & Firestore
      try {
        const res = await rushApi.saveWalletSettings({
          upiId: newWallet.accountIdentifier,
          upiHolderName: newWallet.holderName,
          savedWallets: updated
        });
        if (res?.profile) {
          syncUserToFirestore({ profile: res.profile, wallet }).catch(() => {});
        }
        onRefreshData();
      } catch (saveErr) {
        console.warn('API save note:', saveErr);
      }
    } else {
      if (!newWalletAcc.trim() || !newWalletIfsc.trim()) {
        setActionError('Please enter Account Number and IFSC Code');
        return;
      }
      const newWallet: RegisteredWallet = {
        id: `wallet_${Date.now()}`,
        type: 'bank',
        title: newWalletBankName.trim() || 'Bank Account',
        accountIdentifier: newWalletAcc.trim(),
        holderName: newWalletHolder.trim() || profile.fullName,
        bankName: newWalletBankName.trim() || 'Indian Bank',
        ifsc: newWalletIfsc.trim().toUpperCase(),
        isDefault: true,
        createdAt: new Date().toISOString()
      };
      const updated = [newWallet];
      setSavedWallets(updated);
      try {
        localStorage.setItem(`rush_wallets_${profile.id}`, JSON.stringify(updated));
      } catch (err) {
        console.error(err);
      }
      setAccNumber(newWallet.accountIdentifier);
      setIfscCode(newWallet.ifsc || '');
      setWithdrawMethod('bank_neft');

      // Permanently store in backend database & Firestore
      try {
        const res = await rushApi.saveWalletSettings({
          bankAccount: {
            accountNumber: newWallet.accountIdentifier,
            ifscCode: newWallet.ifsc || '',
            bankName: newWallet.bankName,
            holderName: newWallet.holderName
          },
          savedWallets: updated
        });
        if (res?.profile) {
          syncUserToFirestore({ profile: res.profile, wallet }).catch(() => {});
        }
        onRefreshData();
      } catch (saveErr) {
        console.warn('API save note:', saveErr);
      }
    }

    setIsAddWalletOpen(false);
    setNewWalletUpi('');
    setNewWalletAcc('');
    setNewWalletIfsc('');
    setNewWalletBankName('');
    setActionSuccess('Wallet & UPI ID permanently saved successfully!');
  };

  const handleDeleteWallet = async (walletId: string) => {
    const updated = savedWallets.filter((w) => w.id !== walletId);
    setSavedWallets(updated);
    try {
      localStorage.setItem(`rush_wallets_${profile.id}`, JSON.stringify(updated));
    } catch (err) {
      console.error(err);
    }
    try {
      const res = await rushApi.saveWalletSettings({
        savedWallets: updated,
        deleteWalletId: walletId
      });
      if (res?.profile) {
        syncUserToFirestore({ profile: res.profile, wallet }).catch(() => {});
      }
      onRefreshData();
    } catch (err) {
      console.warn('Delete wallet server sync note:', err);
    }
  };

  // Handle Set PIN
  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(newPin)) {
      setActionError('Transaction Password must be exactly 6 numeric digits');
      return;
    }
    if (newPin !== confirmPin) {
      setActionError('PIN confirmation does not match');
      return;
    }
    if (hasTransactionPin && !/^\d{6}$/.test(oldTxPinInput)) {
      setActionError('Please enter your 6-digit Old Transaction Password');
      return;
    }
    setIsSettingPin(true);
    setActionError(null);

    try {
      await rushApi.setPin(newPin, hasTransactionPin ? oldTxPinInput : undefined);
      setHasTransactionPin(true);
      setActionSuccess('6-digit Transaction Password saved securely.');
      setOldTxPinInput('');
      setNewPin('');
      setConfirmPin('');
      onRefreshData();
    } catch (err: any) {
      setActionError(err.message || 'Failed to save Transaction Password');
    } finally {
      setIsSettingPin(false);
    }
  };

  const handleCopyRef = () => {
    navigator.clipboard.writeText(profile.referralCode);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setIsVerifyingAdmin(true);

    try {
      if (adminPasswordInput !== 'razypay@admin' && adminPasswordInput !== 'vipbhiya01') {
        throw new Error('Incorrect Admin Password!');
      }

      await api.adminLogin('admin', adminPasswordInput.trim());
      setIsAdminPromptOpen(false);
      setAdminPasswordInput('');
      if (onOpenAdmin) {
        onOpenAdmin();
      } else {
        setActionSuccess('Admin Portal unlocked!');
      }
    } catch (err: any) {
      setAdminError(err.message || 'Admin authentication failed');
    } finally {
      setIsVerifyingAdmin(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsAdminPromptOpen(true)}
            title="RAZY PAY"
            className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 via-orange-600 to-rose-600 hover:from-amber-400 hover:via-orange-500 hover:to-rose-500 active:scale-95 flex items-center justify-center text-white shadow-lg shadow-orange-600/35 cursor-pointer transition-all border border-amber-300/40"
          >
            <Flame className="w-5 h-5 text-yellow-200 fill-yellow-300 shrink-0 drop-shadow-[0_0_6px_rgba(253,224,71,0.75)]" />
          </button>
          <div>
            <h1 className="font-black text-base text-white tracking-tight leading-tight">
              RAZY PAY
            </h1>
          </div>
        </div>

      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 w-full space-y-6 flex-1 text-left">
        {/* Alerts */}
        {actionSuccess && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{actionSuccess}</span>
            </div>
            <button type="button" onClick={() => setActionSuccess(null)} className="text-emerald-400 hover:text-white">
              ✕
            </button>
          </div>
        )}

        {actionError && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{actionError}</span>
            </div>
            <button type="button" onClick={() => setActionError(null)} className="text-rose-400 hover:text-white">
              ✕
            </button>
          </div>
        )}

        {/* Financial Stat Cards & 2x2 Home Feature Grid - Only displayed in HOME tab */}
        {activeTab === 'home' && (
          <div className="space-y-4">
            {/* 3 Promo Banners after login: 1. Daily Login ₹5, 2. Refer 3%, 3. Earn 9% Commission */}
            <HomePromoBanners
              dailyLoginRewardInr={dailyLogin?.dailyRewardInr ?? 5}
              referralBonusPercent={config.referralDepositBonusPercent ?? 3}
              onOpenDailyLogin={() => setDailyLoginOpenTrigger((n) => n + 1)}
              onNavigateToReferrals={() => setActiveTab('referrals')}
              onNavigateToBuy={() => setActiveTab('buy')}
            />

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
              {/* Card 1: Available Balance */}
              <div className="col-span-2 sm:col-span-1 p-5 rounded-3xl bg-gradient-to-br from-blue-900/60 to-slate-900 border border-blue-500/30 shadow-xl space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-300 block">Available Balance</span>
                <div className="text-2xl sm:text-3xl font-black text-white font-mono">₹{availableInr}</div>
              </div>

              {/* Card 2: In Review / Escrow */}
              <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">In Review / Escrow</span>
                <div className="text-xl sm:text-2xl font-black text-amber-300 font-mono">₹{inReviewInr}</div>
              </div>

              {/* Card 3: Total Deposits */}
              <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Total Deposited</span>
                <div className="text-xl sm:text-2xl font-black text-emerald-400 font-mono">₹{totalDepositedInr}</div>
              </div>

              {/* Card 4: Total Withdrawals */}
              <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Total Withdrawn</span>
                <div className="text-xl sm:text-2xl font-black text-slate-300 font-mono">₹{totalWithdrawnInr}</div>
              </div>

              {/* Card 5: Referral Earnings */}
              <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-purple-400 block">Total Earned</span>
                <div className="text-xl sm:text-2xl font-black text-purple-300 font-mono">₹{totalEarnedInr}</div>
              </div>
            </div>

            <HomeFeatureGrid
              userId={profile.id}
              taskProgress={taskProgress}
              orderRewards={orderRewards}
              dailyLogin={dailyLogin}
              unifiedOrders={unifiedOrders}
              onRefreshData={onRefreshData}
              onSuccessMessage={(msg) => setActionSuccess(msg)}
              onErrorMessage={(msg) => setActionError(msg)}
              onNavigateToBuy={() => setActiveTab('buy')}
              onNavigateToInvite={() => setActiveTab('referrals')}
              referralBonusPercent={config.referralDepositBonusPercent ?? 3}
              openDailyLoginTrigger={dailyLoginOpenTrigger}
            />

            <HomeShareEarnCard
              profile={profile}
              initialShareEarn={shareEarn}
              onRefreshData={onRefreshData}
              onSuccessMessage={(msg) => setActionSuccess(msg)}
              formatTxDateTime={formatTxDateTime}
            />

            <HomeUserGuide
              onNavigateToBuy={() => setActiveTab('buy')}
              onNavigateToSell={() => setActiveTab('sell')}
              onNavigateToProfile={() => setActiveTab('profile')}
            />
          </div>
        )}

        {/* TAB 2: BUY ORDERS (With Horizontal Level Tabs Header) */}
        {activeTab === 'buy' && (
          <div className="max-w-xl mx-auto space-y-4">
            {/* Horizontal Level Tabs Header: L1, L2, L3, L4, L5 + Search Icon on Right */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2 shadow-lg flex items-center justify-between gap-3">
              {/* Scrollable Level Tabs Container */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth py-1 flex-1 min-w-0 pr-1">
                {['L1', 'L2', 'L3', 'L4', 'L5'].map((level) => {
                  const isSelected = buySelectedLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setBuySelectedLevel(level)}
                      className={`px-4 sm:px-5 py-2 rounded-xl text-xs font-black tracking-wider transition-all shrink-0 cursor-pointer shadow-sm active:scale-95 ${
                        isSelected
                          ? 'bg-white text-blue-600 shadow-md shadow-white/10'
                          : 'bg-blue-600 text-white hover:bg-blue-500'
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>

              {/* Search Icon on Right Side */}
              <div className="shrink-0 flex items-center pl-1 border-l border-slate-800">
                <button
                  type="button"
                  onClick={() => setBuySearchOpen(!buySearchOpen)}
                  title="Search Levels"
                  className={`p-2.5 rounded-xl transition-all cursor-pointer ${
                    buySearchOpen
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Optional Collapsible Search Bar */}
            {buySearchOpen && (
              <div className="p-3 bg-slate-900 border border-slate-800 rounded-2xl animate-in fade-in duration-150">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={buySearchQuery}
                    onChange={(e) => setBuySearchQuery(e.target.value)}
                    placeholder="Search buy packages, rates or tags..."
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-blue-500"
                    autoFocus
                  />
                </div>
              </div>
            )}

            {/* Dynamic Level Random Plans Generator Section (L1: ₹200-₹499, L2: ₹501-₹999) */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
                {/* History Button on Left Side */}
                <button
                  type="button"
                  onClick={() => {
                    onRefreshData();
                    setBuyHistoryFilter('All');
                    setIsBuyHistoryOpen(true);
                  }}
                  title="View Buy Order History"
                  className="px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer active:scale-95 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700/70"
                >
                  <History className="w-3.5 h-3.5 text-blue-400" />
                  <span>History</span>
                  {recentOrders.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-blue-500/20 text-blue-300 font-mono text-[10px] leading-none">
                      {recentOrders.length}
                    </span>
                  )}
                </button>

                {/* Refresh Button: 2 sec loading with money icon */}
                <button
                  type="button"
                  onClick={handleRefreshPlans}
                  disabled={isRefreshingPlans}
                  title={`Generate New Random ${buySelectedLevel} Plans`}
                  className={`px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all shadow-sm cursor-pointer active:scale-95 ${
                    isRefreshingPlans
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 cursor-wait'
                      : 'bg-slate-800 hover:bg-slate-700 text-blue-400 hover:text-white'
                  }`}
                >
                  {isRefreshingPlans ? (
                    <>
                      <Coins className="w-4 h-4 text-amber-400 animate-spin" />
                      <span className="font-mono text-amber-300">Refreshing...</span>
                    </>
                  ) : (
                    <>
                      <Banknote className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Refresh</span>
                    </>
                  )}
                </button>
              </div>

              {/* Plan Cards Grid or 2-sec Money Loading State */}
              {isRefreshingPlans ? (
                <div className="py-14 sm:py-20 rounded-2xl bg-slate-950/70 border border-slate-800/80 flex flex-col items-center justify-center text-center space-y-3 animate-in fade-in duration-150">
                  <div className="relative flex items-center justify-center">
                    <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-amber-500/20 via-emerald-500/20 to-blue-500/20 border border-amber-500/40 flex items-center justify-center shadow-lg shadow-amber-500/10 animate-pulse">
                      <Coins className="w-8 h-8 text-amber-400 animate-bounce" />
                    </div>
                    <div className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow-md animate-spin">
                      <RefreshCw className="w-3 h-3 text-slate-950" />
                    </div>
                  </div>
                  <div>
                    <span className="font-mono font-black text-sm text-amber-300 block">
                      Fetching Fresh {buySelectedLevel} Money Plans...
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono mt-0.5 block">
                      Generating high-commission rate brackets & packages
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {currentLevelPlans
                  .filter((p) => {
                    if (!buySearchQuery.trim()) return true;
                    return (
                      p.amount.toString().includes(buySearchQuery) ||
                      p.finalRp.toString().includes(buySearchQuery)
                    );
                  })
                  .map((plan) => {
                    const isSelected = buyAmountInr === plan.amount;
                    return (
                      <div
                        key={plan.id}
                        onClick={() => {
                          setBuyAmountInr(plan.amount);
                          setSelectedPlanId(plan.id);
                        }}
                        className={`p-4 rounded-3xl border transition-all cursor-pointer relative text-left backdrop-blur-2xl shadow-2xl overflow-hidden group ${
                          isSelected
                            ? 'bg-gradient-to-br from-blue-600/30 via-indigo-600/25 to-purple-600/30 border-blue-400/60 shadow-blue-500/25 ring-2 ring-blue-400/50'
                            : 'bg-white/[0.04] hover:bg-white/[0.07] border-white/15 hover:border-white/25 shadow-black/50'
                        }`}
                      >
                        {/* 1. Glass Top Edge Reflection Light Bar */}
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent pointer-events-none" />

                        {/* 2. Top Row: Order Amount + Received Button (Frosted Glass Container) */}
                        <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
                          {/* Order Amount Glass Badge */}
                          <div className="px-3 py-1.5 rounded-2xl bg-white/[0.08] backdrop-blur-md border border-white/15 shadow-inner">
                            <span className="text-[9px] text-blue-300 uppercase font-black tracking-widest block">
                              Order Amount
                            </span>
                            <span className="font-mono text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-blue-100 to-indigo-200 drop-shadow-sm">
                              ₹{plan.amount}
                            </span>
                          </div>

                          {/* Received Button with Glass Tint */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBuyAmountInr(plan.amount);
                              setSelectedPlanId(plan.id);
                              triggerBuyOrder(plan.amount, plan.level);
                            }}
                            disabled={isSubmittingBuy}
                            className={`px-4 py-2 rounded-2xl text-xs font-black transition-all cursor-pointer shadow-lg backdrop-blur-md active:scale-95 flex items-center gap-1.5 border ${
                              isSelected
                                ? 'bg-emerald-500/90 hover:bg-emerald-500 text-white border-emerald-400/50 shadow-emerald-500/30'
                                : 'bg-gradient-to-r from-blue-600/90 to-indigo-600/90 hover:from-blue-500 hover:to-indigo-500 text-white border-blue-400/30 shadow-blue-600/30'
                            }`}
                          >
                            {isSubmittingBuy && isSelected ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <>
                                <Zap className="w-3.5 h-3.5" />
                                <span>Buy</span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* 3. Middle & Bottom: 9% Commission down to Final RP in Frosted Glass Panel */}
                        <div className="p-3 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 space-y-2 shadow-inner">
                          {/* 9% Commission Row */}
                          <div className="flex items-center justify-between text-[11px] text-slate-300 font-medium">
                            <span className="flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              <span>9% Commission</span>
                            </span>
                            <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                              +₹{plan.baseCommission.toFixed(2)}
                            </span>
                          </div>

                          {/* Final RP Row (Extended Glass Capsule) */}
                          <div className="flex items-center justify-between pt-2 border-t border-white/10 font-bold text-xs">
                            <span className="text-slate-200 flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                              <span>Final RP</span>
                            </span>
                            <span className="font-mono font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-300 via-indigo-200 to-white text-sm bg-blue-500/15 px-2.5 py-0.5 rounded-xl border border-blue-400/30">
                              {plan.finalRp.toFixed(2)} RP
                            </span>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Dedicated Full-Screen Order Page Modal (Opens SilkPay Cashier immediately on 'Buy' tap) */}
            {createdOrder && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-200">
                {paymentViewMode === 'cashier' && isSafeGatewayUrl(createdOrder.cashierUrl) && !isQrExpired ? (
                  <>
                    {/* Compact Top Bar for Instant Full-Screen SilkPay Cashier */}
                    <div className="shrink-0 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
                          <Zap className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-sm sm:text-base text-white">
                              ₹{(createdOrder.inrAmountPaise / 100).toLocaleString('en-IN')}
                            </span>
                            {/* 5-minute countdown timer hidden per user request */}
                          </div>
                          {/* Order ID text hidden per user request */}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isCheckingGateway}
                          onClick={() => handleCheckGatewayStatus(false)}
                          className="px-2.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] uppercase tracking-wider flex items-center gap-1 cursor-pointer active:scale-95 disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isCheckingGateway ? 'animate-spin' : ''}`} />
                          <span>{isCheckingGateway ? 'Checking' : 'Verify'}</span>
                        </button>
                        {/* ExternalLink arrow button hidden per user request */}
                        <button
                          type="button"
                          onClick={() => setCreatedOrder(null)}
                          className="p-2 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition-all cursor-pointer border border-slate-800"
                          title="Close Cashier"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Full-Screen Live SilkPay Cashier Iframe */}
                    <div className="flex-1 w-full bg-white relative overflow-hidden">
                      <iframe
                        src={createdOrder.cashierUrl}
                        title={`Payment Cashier ${createdOrder.id}`}
                        className="w-full h-full border-0"
                        allow="payment"
                      />
                    </div>

                    {/* Compact Bottom Switch Bar for All UPI Apps / UTR */}
                    <div className="shrink-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400 font-medium truncate">
                        SilkPay Live UPI • Auto-verifying payment
                      </span>
                      <button
                        type="button"
                        onClick={() => setPaymentViewMode('qr')}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-[11px] shrink-0 cursor-pointer transition-colors"
                      >
                        All UPI Apps / UTR
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                {/* Full Screen Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-md shadow-blue-500/10">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Order Payment
                      </h3>
                      {/* Order ID text hidden per user request */}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {isSafeGatewayUrl(createdOrder.cashierUrl) && !isQrExpired && (
                      <button
                        type="button"
                        onClick={() => setPaymentViewMode('cashier')}
                        className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-xs cursor-pointer transition-all"
                      >
                        Open Cashier
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCreatedOrder(null)}
                      className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                      title="Close Order Page"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Full Screen Scrollable Order Page Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-lg mx-auto w-full space-y-5 text-xs">
                  {/* Order Summary Header Card with Glass View Effect */}
                  <div className="p-6 rounded-3xl bg-slate-900/40 backdrop-blur-2xl border border-white/10 shadow-2xl flex justify-between items-center relative overflow-hidden">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none" />
                    <div className="px-3.5 py-2 rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/10 shadow-inner">
                      <span className="text-[9px] text-blue-300 uppercase font-black tracking-widest block">Order Payable Amount</span>
                      <span className="font-mono font-black text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 via-teal-200 to-emerald-400 text-3xl drop-shadow-md">
                        ₹{(createdOrder.inrAmountPaise / 100).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="text-right px-3.5 py-2 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10">
                      <span className="text-[9px] text-slate-300 uppercase font-black tracking-widest block">Wallet Credits (+9%)</span>
                      <span className="font-mono font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-300 to-indigo-200 text-base">
                        {(createdOrder.unitsEstimated || (createdOrder.netAmountPaise || Math.round(createdOrder.inrAmountPaise * 1.09)) / 100).toFixed(2)} RP
                      </span>
                    </div>
                  </div>

                  {/* 5-Minute Countdown Timer hidden per user request */}

                  {/* 1. Pay via All UPI Apps Card (Live SilkPay / Direct UPI Apps — No QR Payment) */}
                  <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl space-y-4 relative overflow-hidden">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent pointer-events-none" />

                    <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                          <Zap className="w-4 h-4" />
                        </div>
                        <div className="text-left">
                          <h4 className="font-black text-xs sm:text-sm text-white tracking-tight">
                            Pay via Any UPI App
                          </h4>
                          <span className="text-[10px] text-emerald-300/90 font-semibold block">
                            {orderUpiApps.isLiveSilkPay ? 'SilkPay Live Gateway Active' : 'PhonePe • Google Pay • Paytm • BHIM'}
                          </span>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono text-xs font-black">
                        ₹{(createdOrder.inrAmountPaise / 100).toLocaleString('en-IN')}
                      </span>
                    </div>

                    {isQrExpired ? (
                      <div className="py-6 px-4 rounded-2xl bg-rose-950/30 border border-rose-500/30 text-center space-y-3">
                        <div className="w-11 h-11 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto">
                          <AlertCircle className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="text-rose-400 font-black text-xs uppercase tracking-wider block">
                            Order Failed
                          </span>
                          <span className="text-slate-300 text-[11px] mt-1 block">
                            Payment window expired after 5 minutes.
                          </span>
                        </div>
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={handleOpenFailHistory}
                            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>Fail History</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreatedOrder(null)}
                            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer active:scale-95 transition-all border border-slate-700"
                          >
                            New Order
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {/* 4 Direct UPI App Launchers */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <a
                            href={orderUpiApps.phonepe}
                            target={orderUpiApps.phonepe.startsWith('http') ? '_blank' : undefined}
                            rel={orderUpiApps.phonepe.startsWith('http') ? 'noopener noreferrer' : undefined}
                            className="p-3.5 rounded-2xl bg-purple-600/15 hover:bg-purple-600/25 border border-purple-400/35 flex items-center justify-between gap-2 transition-all active:scale-95 group"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-purple-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-md">
                                Pe
                              </span>
                              <span className="font-bold text-xs text-white truncate">PhonePe</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-purple-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
                          </a>

                          <a
                            href={orderUpiApps.gpay}
                            target={orderUpiApps.gpay.startsWith('http') ? '_blank' : undefined}
                            rel={orderUpiApps.gpay.startsWith('http') ? 'noopener noreferrer' : undefined}
                            className="p-3.5 rounded-2xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-400/35 flex items-center justify-between gap-2 transition-all active:scale-95 group"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-md">
                                G
                              </span>
                              <span className="font-bold text-xs text-white truncate">Google Pay</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-blue-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
                          </a>

                          <a
                            href={orderUpiApps.paytm}
                            target={orderUpiApps.paytm.startsWith('http') ? '_blank' : undefined}
                            rel={orderUpiApps.paytm.startsWith('http') ? 'noopener noreferrer' : undefined}
                            className="p-3.5 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 flex items-center justify-between gap-2 transition-all active:scale-95 group"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-sky-500 text-slate-950 font-black text-[10px] flex items-center justify-center shrink-0 shadow-md">
                                Paytm
                              </span>
                              <span className="font-bold text-xs text-white truncate">Paytm</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-sky-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
                          </a>

                          <a
                            href={orderUpiApps.bhim}
                            target={orderUpiApps.bhim.startsWith('http') ? '_blank' : undefined}
                            rel={orderUpiApps.bhim.startsWith('http') ? 'noopener noreferrer' : undefined}
                            className="p-3.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 flex items-center justify-between gap-2 transition-all active:scale-95 group"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-emerald-500 text-slate-950 font-black text-[10px] flex items-center justify-center shrink-0 shadow-md">
                                UPI
                              </span>
                              <span className="font-bold text-xs text-white truncate">BHIM / Other</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-emerald-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
                          </a>
                        </div>

                        {/* Primary All UPI Apps Instant Pay CTA */}
                        <a
                          href={orderUpiApps.anyUpi}
                          target={orderUpiApps.anyUpi.startsWith('http') ? '_blank' : undefined}
                          rel={orderUpiApps.anyUpi.startsWith('http') ? 'noopener noreferrer' : undefined}
                          className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-xl shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all active:scale-98"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>Pay ₹{(createdOrder.inrAmountPaise / 100).toLocaleString('en-IN')} via All UPI Apps</span>
                        </a>

                        {orderUpiApps.isLiveSilkPay && (
                          <button
                            type="button"
                            disabled={isCheckingGateway}
                            onClick={() => handleCheckGatewayStatus(false)}
                            className="w-full py-3 px-4 rounded-2xl bg-slate-800/90 hover:bg-slate-800 border border-slate-700 text-emerald-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 disabled:opacity-60"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingGateway ? 'animate-spin' : ''}`} />
                            <span>{isCheckingGateway ? 'Checking SilkPay Status...' : 'Verify SilkPay Payment Status'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Submit 12-digit UPI UTR Form */}
                  <form onSubmit={handleConfirmUtr} className="p-5 rounded-3xl bg-slate-900 border border-slate-800 space-y-3.5 shadow-xl">
                    <div className="flex items-center justify-between">
                      <label className="text-slate-200 font-bold block text-xs">Submit 12-Digit Transaction UTR</label>
                      {/* Admin Verification text hidden per user request */}
                    </div>
                    <input
                      type="text"
                      required
                      disabled={isQrExpired}
                      maxLength={16}
                      value={utrInput}
                      onChange={(e) => setUtrInput(e.target.value)}
                      placeholder={isQrExpired ? 'Order failed — 5 min window ended' : 'Enter 12-digit UPI UTR number'}
                      className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    />

                    {isQrExpired ? (
                      <button
                        type="button"
                        onClick={handleOpenFailHistory}
                        className="w-full py-4 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-rose-600/25 cursor-pointer flex items-center justify-center gap-2 transition-all active:scale-98"
                      >
                        <History className="w-4 h-4" />
                        <span>Order Failed — Open Fail History</span>
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={isConfirmingUtr}
                        className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/25 cursor-pointer flex items-center justify-center gap-2 transition-all active:scale-98"
                      >
                        {isConfirmingUtr ? <RefreshCw className="w-4 h-4 animate-spin" /> : <span>Verify UTR & Complete Order</span>}
                      </button>
                    )}
                    {/* UTR submission note hidden per user request */}
                  </form>

                  {/* Customer Service & Telegram Support Section */}
                  <div className="p-4 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-3 shadow-xl backdrop-blur-md">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shadow-inner">
                          <Headphones className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-black text-white block tracking-wide">Customer Service</span>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Online 24/7
                      </span>
                    </div>

                    {/* Direct Telegram Customer Support Action Button */}
                    <a
                      href={config.telegramSupportUrl || 'https://t.me/RAZYPAYCUSTOMER'}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-sky-500 via-sky-600 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs flex items-center justify-between shadow-lg shadow-sky-500/25 transition-all group cursor-pointer active:scale-98 border border-sky-400/30"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-white shadow-inner">
                          <Send className="w-5 h-5 fill-white" />
                        </div>
                        <div className="text-left">
                          <span className="block font-black text-xs text-white uppercase tracking-wider">
                            Telegram Customer Support
                          </span>
                          <span className="text-[10px] text-sky-100 font-normal">
                            Live Agent Desk
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-white/90 group-hover:translate-x-1 transition-transform">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-md">
                          Open Chat
                        </span>
                        <ExternalLink className="w-4 h-4" />
                      </div>
                    </a>

                    {/* Quick Guidance Link */}
                    <div className="flex items-center justify-end pt-1 px-1 text-[10px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => setActiveProfileModal('service')}
                        className="text-blue-400 hover:text-blue-300 hover:underline font-semibold cursor-pointer"
                      >
                        Help Desk & Tickets
                      </button>
                    </div>
                  </div>
                </div>
                  </>
                )}
              </div>
            )}

            {/* Buy RP Order History Modal */}
            {isBuyHistoryOpen && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                {/* Full Screen Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-md shadow-blue-500/10">
                      <History className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Buy History
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsBuyHistoryOpen(false)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Full Screen Scrollable Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-2xl mx-auto w-full space-y-4 text-xs">
                  {/* Status Filter Tabs (Includes Fail History) */}
                  {(() => {
                    const normalized = recentOrders.map((o) => {
                      const expiresAtMs = o.expiresAt
                        ? new Date(o.expiresAt).getTime()
                        : new Date(o.createdAt).getTime() + 5 * 60 * 1000;
                      const isTimedOutPending =
                        o.status === 'pending' &&
                        !o.utrNumber &&
                        !o.paymentReference &&
                        Date.now() >= expiresAtMs;
                      const effectiveStatus = isTimedOutPending ? 'failed' : o.status;
                      return { order: o, effectiveStatus, isTimedOutPending };
                    });
                    const counts = {
                      All: normalized.length,
                      Pending: normalized.filter((x) => x.effectiveStatus === 'pending' || x.effectiveStatus === 'under_review').length,
                      Completed: normalized.filter((x) => x.effectiveStatus === 'approved').length,
                      Failed: normalized.filter((x) => x.effectiveStatus === 'failed' || x.effectiveStatus === 'rejected' || x.effectiveStatus === 'cancelled').length
                    };
                    const visible = normalized.filter((x) => {
                      if (buyHistoryFilter === 'All') return true;
                      if (buyHistoryFilter === 'Pending') return x.effectiveStatus === 'pending' || x.effectiveStatus === 'under_review';
                      if (buyHistoryFilter === 'Completed') return x.effectiveStatus === 'approved';
                      return x.effectiveStatus === 'failed' || x.effectiveStatus === 'rejected' || x.effectiveStatus === 'cancelled';
                    });

                    return (
                      <>
                        <div className="grid grid-cols-4 gap-2 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
                          {(['All', 'Pending', 'Completed', 'Failed'] as const).map((tab) => {
                            const active = buyHistoryFilter === tab;
                            return (
                              <button
                                key={tab}
                                type="button"
                                onClick={() => setBuyHistoryFilter(tab)}
                                className={`py-2 px-2 rounded-xl font-bold text-[11px] transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                  active
                                    ? tab === 'Failed'
                                      ? 'bg-rose-600 text-white shadow-md'
                                      : 'bg-blue-600 text-white shadow-md'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                <span>{tab}</span>
                                <span className="text-[9px] font-mono opacity-80">({counts[tab]})</span>
                              </button>
                            );
                          })}
                        </div>

                        {visible.length === 0 ? (
                          <div className="py-24 text-center text-slate-500 space-y-3">
                            <div className="w-16 h-16 rounded-3xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-600 shadow-inner">
                              <Inbox className="w-8 h-8" />
                            </div>
                            <p className="font-bold text-sm text-slate-400">
                              No {buyHistoryFilter === 'All' ? '' : `${buyHistoryFilter} `}Buy History Yet
                            </p>
                            {buyHistoryFilter === 'Failed' && (
                              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                                Orders where UTR is not submitted within the 5-minute window appear here.
                              </p>
                            )}
                          </div>
                        ) : (
                          [...visible]
                            .sort((a, b) => new Date(b.order.createdAt).getTime() - new Date(a.order.createdAt).getTime())
                            .map(({ order: o, effectiveStatus }) => {
                              const units = o.unitsEstimated || o.payUnits || Number(((o.netAmountPaise || o.inrAmountPaise) / 100).toFixed(2));
                              const utr = o.utrNumber || o.paymentReference;
                              const failReason = o.rejectedReason;
                              return (
                                <div
                                  key={o.id}
                                  className="p-4 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-700 transition-colors"
                                >
                                  <div className="space-y-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-mono font-black text-white text-xs block">
                                        {o.id}
                                      </span>
                                      {/* UPI QR badge text hidden per user request */}
                                    </div>
                                    {utr && (
                                      <span className="text-[11px] text-slate-300 font-medium block truncate">
                                        UTR: <strong className="text-amber-300 font-mono">{utr}</strong>
                                      </span>
                                    )}
                                    <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                                      <span>{formatTxDateTime(o.createdAt)}</span>
                                    </span>
                                    {effectiveStatus === 'rejected' && failReason && failReason !== 'UTR not submitted within 5 minutes' && (
                                      <span className="text-[10px] text-rose-400 block">
                                        Reason: {failReason}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                                    <div className="text-left sm:text-right">
                                      <span className="font-mono font-black text-white block text-base">
                                        ₹{(o.inrAmountPaise / 100).toLocaleString('en-IN')}
                                      </span>
                                      <span className="font-mono font-bold text-emerald-400 text-[11px] block">
                                        +{units} RP
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                                          effectiveStatus === 'approved'
                                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                            : effectiveStatus === 'failed' || effectiveStatus === 'rejected' || effectiveStatus === 'cancelled'
                                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                            : effectiveStatus === 'under_review'
                                            ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                                            : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                                        }`}
                                      >
                                        {effectiveStatus === 'under_review'
                                          ? 'Under Review'
                                          : effectiveStatus === 'failed'
                                          ? 'Failed'
                                          : effectiveStatus}
                                      </span>
                                      {effectiveStatus === 'pending' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setIsBuyHistoryOpen(false);
                                            setOrderClockOffsetMs(0);
                                            setCreatedOrder(o);
                                          }}
                                          className="px-2.5 py-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] uppercase tracking-wider transition-all cursor-pointer active:scale-95"
                                        >
                                          Pay Now
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* Footer Return Button */}
                <div className="p-4 bg-slate-900 border-t border-slate-800 shrink-0">
                  <div className="max-w-2xl mx-auto">
                    <button
                      type="button"
                      onClick={() => setIsBuyHistoryOpen(false)}
                      className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-blue-600/30 transition-all cursor-pointer active:scale-98"
                    >
                      Back To Buy
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MANUAL WITHDRAWAL SECTION (Mobile-First Responsive Layout) */}
        {(activeTab === 'sell' || activeTab === 'withdraw') && (
          <div className="max-w-xl mx-auto space-y-4">
            {/* 1. Today's Overview Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Today's Overview
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRecordHistoryTab('Ongoing');
                    setIsRecordModalOpen(true);
                  }}
                  className="px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-all shadow-md shadow-blue-600/30 cursor-pointer flex items-center gap-1.5 active:scale-95"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Record</span>
                </button>
              </div>

              <div className="pt-4 flex items-end justify-between gap-4">
                <div>
                  <span className="text-xs text-slate-400 font-medium block">Amount of receipt</span>
                  <div className="text-2xl sm:text-3xl font-black text-white font-mono mt-0.5">
                    ₹
                    {(
                      recentWithdrawals
                        .filter(
                          (r) =>
                            r.status === 'completed' &&
                            toIstDateKey(r.updatedAt || r.createdAt) === istDateKey
                        )
                        .reduce((sum, r) => sum + (r.netAmountPaise || 0), 0) / 100
                    ).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 font-medium block">Available Balance</span>
                  <div className="text-base sm:text-lg font-black text-emerald-400 font-mono mt-0.5">
                    ₹{(wallet.availablePaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. UPI App Selection, Withdrawal Details Form, Process & History */}
            <UpiWithdrawalSection
              profile={profile}
              wallet={wallet}
              config={config}
              recentWithdrawals={recentWithdrawals}
              hasTransactionPin={hasTransactionPin}
              onOpenTransactionPassword={() => {
                setActiveTab('profile');
                handleOpenTransactionPasswordModal();
              }}
              onRefreshData={onRefreshData}
              onSuccessMessage={(msg) => {
                setActionError(null);
                setActionSuccess(msg);
              }}
              onErrorMessage={(msg) => {
                setActionSuccess(null);
                setActionError(msg);
              }}
              formatTxDateTime={formatTxDateTime}
            />

            {/* Add Wallet Registration Modal (Full Screen) */}
            {isAddWalletOpen && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                {/* Full Screen Top Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-md shadow-blue-500/10">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Add UPI ID Wallet
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddWalletOpen(false)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Full Screen Scrollable Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-lg mx-auto w-full space-y-5 text-xs">
                  {/* Wallet Registration Form (UPI ID Exclusively) */}
                  <form onSubmit={handleSaveWallet} className="p-6 rounded-3xl bg-slate-900 border border-slate-800 space-y-5 shadow-xl">

                    {/* 2x2 Square Shape UPI Provider Selector */}
                    <div>
                      <label className="font-bold text-slate-300 block mb-2 text-xs">
                        Select UPI Provider:
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {/* 1. PhonePe (Square Shape Card) */}
                        <div
                          onClick={() => {
                            setSelectedUpiProvider('phonepe');
                            if (!newWalletUpi || newWalletUpi.includes('@')) {
                              const prefix = newWalletUpi.split('@')[0] || profile.mobile || '';
                              setNewWalletUpi(prefix ? `${prefix}@ybl` : '');
                            }
                          }}
                          className={`aspect-square p-3.5 rounded-3xl border-2 flex flex-col items-center justify-center text-center cursor-pointer transition-all active:scale-95 relative overflow-hidden backdrop-blur-xl ${
                            selectedUpiProvider === 'phonepe'
                              ? 'bg-purple-600/20 border-purple-500 shadow-lg shadow-purple-600/20 ring-2 ring-purple-500/30'
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-700 to-indigo-600 text-white flex items-center justify-center font-black text-xl shadow-md mb-2">
                            पे
                          </div>
                          <span className="font-bold text-white text-xs block">PhonePe</span>
                          <span className="text-[10px] text-purple-300 font-mono mt-0.5">@ybl / @ibl</span>
                          {selectedUpiProvider === 'phonepe' && (
                            <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-purple-500 text-white flex items-center justify-center shadow-xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          )}
                        </div>

                        {/* 2. Paytm (Square Shape Card) */}
                        <div
                          onClick={() => {
                            setSelectedUpiProvider('paytm');
                            if (!newWalletUpi || newWalletUpi.includes('@')) {
                              const prefix = newWalletUpi.split('@')[0] || profile.mobile || '';
                              setNewWalletUpi(prefix ? `${prefix}@paytm` : '');
                            }
                          }}
                          className={`aspect-square p-3.5 rounded-3xl border-2 flex flex-col items-center justify-center text-center cursor-pointer transition-all active:scale-95 relative overflow-hidden backdrop-blur-xl ${
                            selectedUpiProvider === 'paytm'
                              ? 'bg-sky-500/20 border-sky-400 shadow-lg shadow-sky-500/20 ring-2 ring-sky-400/30'
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-600 to-blue-500 text-white flex items-center justify-center font-black text-xs shadow-md mb-2 tracking-tighter">
                            Paytm
                          </div>
                          <span className="font-bold text-white text-xs block">Paytm</span>
                          <span className="text-[10px] text-sky-300 font-mono mt-0.5">@paytm / @ptyes</span>
                          {selectedUpiProvider === 'paytm' && (
                            <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-sky-400 text-slate-950 flex items-center justify-center shadow-xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          )}
                        </div>

                        {/* 3. Navi (Square Shape Card) */}
                        <div
                          onClick={() => {
                            setSelectedUpiProvider('navi');
                            if (!newWalletUpi || newWalletUpi.includes('@')) {
                              const prefix = newWalletUpi.split('@')[0] || profile.mobile || '';
                              setNewWalletUpi(prefix ? `${prefix}@naviaxis` : '');
                            }
                          }}
                          className={`aspect-square p-3.5 rounded-3xl border-2 flex flex-col items-center justify-center text-center cursor-pointer transition-all active:scale-95 relative overflow-hidden backdrop-blur-xl ${
                            selectedUpiProvider === 'navi'
                              ? 'bg-emerald-500/20 border-emerald-400 shadow-lg shadow-emerald-500/20 ring-2 ring-emerald-400/30'
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-black text-xs shadow-md mb-2 tracking-wider uppercase">
                            Navi
                          </div>
                          <span className="font-bold text-white text-xs block">Navi</span>
                          <span className="text-[10px] text-emerald-300 font-mono mt-0.5">@naviaxis</span>
                          {selectedUpiProvider === 'navi' && (
                            <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow-xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          )}
                        </div>

                        {/* 4. Google Pay (Square Shape Card) */}
                        <div
                          onClick={() => {
                            setSelectedUpiProvider('gpay');
                            if (!newWalletUpi || newWalletUpi.includes('@')) {
                              const prefix = newWalletUpi.split('@')[0] || profile.mobile || '';
                              setNewWalletUpi(prefix ? `${prefix}@okaxis` : '');
                            }
                          }}
                          className={`aspect-square p-3.5 rounded-3xl border-2 flex flex-col items-center justify-center text-center cursor-pointer transition-all active:scale-95 relative overflow-hidden backdrop-blur-xl ${
                            selectedUpiProvider === 'gpay'
                              ? 'bg-blue-500/20 border-blue-400 shadow-lg shadow-blue-500/20 ring-2 ring-blue-400/30'
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-red-500 text-white flex items-center justify-center font-black text-sm shadow-md mb-2">
                            GPay
                          </div>
                          <span className="font-bold text-white text-xs block">Google Pay</span>
                          <span className="text-[10px] text-blue-300 font-mono mt-0.5">@okaxis / @okhdfc</span>
                          {selectedUpiProvider === 'gpay' && (
                            <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-blue-400 text-white flex items-center justify-center shadow-xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Account Holder Legal Name field hidden as requested */}

                    <div>
                      <label className="font-bold text-slate-300 block mb-1.5">UPI ID (VPA)</label>
                      <input
                        type="text"
                        required
                        value={newWalletUpi}
                        onChange={(e) => setNewWalletUpi(e.target.value)}
                        placeholder="e.g. mobile@upi or yourname@okaxis"
                        className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="pt-3 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setIsAddWalletOpen(false)}
                        className="flex-1 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="flex-1 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold transition-all shadow-lg shadow-blue-600/30 cursor-pointer"
                      >
                        Save Wallet
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* Record Page: Full Screen Receipts & Sell Records */}
            {isRecordModalOpen && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                {/* Full Screen Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-md shadow-blue-500/10">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Receipt Records
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsRecordModalOpen(false)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Full Screen Scrollable Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-2xl mx-auto w-full space-y-4 text-xs">
                  {(() => {
                    const normalizedWithdrawals = recentWithdrawals.map((r) => {
                      const hasExpiry = !r.isManualWithdrawal && Boolean(r.expiresAt);
                      const expiresAtMs = hasExpiry && r.expiresAt ? new Date(r.expiresAt).getTime() : null;
                      const secsLeft =
                        expiresAtMs !== null && Number.isFinite(expiresAtMs)
                          ? Math.max(0, Math.ceil((expiresAtMs - withdrawalNowMs) / 1000))
                          : null;
                      const isTimedOutPending =
                        hasExpiry &&
                        secsLeft === 0 &&
                        (r.status === 'pending' || r.status === 'under_review' || r.status === 'processing');
                      const effectiveStatus = isTimedOutPending ? 'failed' : r.status;
                      const showCountdown =
                        hasExpiry &&
                        secsLeft !== null &&
                        secsLeft > 0 &&
                        (effectiveStatus === 'pending' ||
                          effectiveStatus === 'under_review' ||
                          effectiveStatus === 'processing');

                      const bucket: 'Ongoing' | 'Successful' | 'Pending' | 'Failed' =
                        effectiveStatus === 'completed'
                          ? 'Successful'
                          : effectiveStatus === 'failed' ||
                            effectiveStatus === 'rejected' ||
                            effectiveStatus === 'cancelled'
                          ? 'Failed'
                          : effectiveStatus === 'pending' || effectiveStatus === 'under_review'
                          ? 'Pending'
                          : 'Ongoing';

                      return {
                        record: r,
                        secsLeft,
                        effectiveStatus,
                        showCountdown,
                        bucket
                      };
                    });

                    const counts = {
                      Ongoing: normalizedWithdrawals.filter((x) => x.bucket === 'Ongoing').length,
                      Successful: normalizedWithdrawals.filter((x) => x.bucket === 'Successful').length,
                      Pending: normalizedWithdrawals.filter((x) => x.bucket === 'Pending').length,
                      Failed: normalizedWithdrawals.filter((x) => x.bucket === 'Failed').length
                    };

                    const visibleWithdrawals = normalizedWithdrawals.filter(
                      (x) => x.bucket === recordHistoryTab
                    );

                    return (
                      <>
                        {/* 4 History Tabs: 1. Ongoing, 2. Successful, 3. Pending, 4. Failed */}
                        <div className="grid grid-cols-4 gap-1.5 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
                          {(['Ongoing', 'Successful', 'Pending', 'Failed'] as const).map((tab) => {
                            const active = recordHistoryTab === tab;
                            return (
                              <button
                                key={tab}
                                type="button"
                                onClick={() => setRecordHistoryTab(tab)}
                                className={`py-2.5 px-1 rounded-xl font-bold text-[10px] sm:text-[11px] transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                  active
                                    ? tab === 'Successful'
                                      ? 'bg-emerald-600 text-white shadow-md'
                                      : tab === 'Pending'
                                      ? 'bg-amber-600 text-white shadow-md'
                                      : tab === 'Failed'
                                      ? 'bg-rose-600 text-white shadow-md'
                                      : 'bg-blue-600 text-white shadow-md'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                <span className="truncate">{tab}</span>
                                <span className="text-[9px] font-mono opacity-85">({counts[tab]})</span>
                              </button>
                            );
                          })}
                        </div>

                        {visibleWithdrawals.length === 0 ? (
                          <div className="py-20 text-center text-slate-500 space-y-3">
                            <div className="w-16 h-16 rounded-3xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-600 shadow-inner">
                              <Inbox className="w-8 h-8" />
                            </div>
                            <p className="font-bold text-sm text-slate-400">
                              No {recordHistoryTab} Records Found
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {visibleWithdrawals.map(({ record: r, secsLeft, effectiveStatus, showCountdown }) => (
                              <div
                                key={r.id}
                                className="p-4 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-xl flex items-center justify-between gap-3 hover:border-slate-700 transition-colors"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono font-black text-white text-xs block">
                                      ID: {r.id}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-slate-800 text-slate-300 border border-slate-700">
                                      {r.payoutMethod.toUpperCase()}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-300 font-medium block truncate">
                                    {r.payoutType === 'bank' ||
                                    (!r.destinationAccount?.upiId &&
                                      !r.destinationUpiId &&
                                      (r.destinationAccount?.accountNumber || r.bankAccountNumber)) ? (
                                      <>
                                        Bank A/C:{' '}
                                        <strong className="text-white font-mono">
                                          {r.destinationAccount?.accountNumber || r.bankAccountNumber}
                                          {(r.destinationAccount?.ifscCode || r.bankIfsc)
                                            ? ` (${r.destinationAccount?.ifscCode || r.bankIfsc})`
                                            : ''}
                                        </strong>
                                      </>
                                    ) : (
                                      <>
                                        UPI ID:{' '}
                                        <strong className="text-white font-mono">
                                          {r.isManualWithdrawal
                                            ? r.destinationAccount?.upiId ||
                                              r.destinationUpiId ||
                                              r.destinationAccount?.accountNumber
                                            : maskSellUpiIdentifier(
                                                r.destinationAccount?.upiId ||
                                                  r.destinationAccount?.accountNumber
                                              )}
                                        </strong>
                                      </>
                                    )}
                                  </span>
                                  <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                                    <span>{formatTxDateTime(r.createdAt)}</span>
                                  </span>
                                  {showCountdown && secsLeft !== null && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 font-mono text-[11px] font-bold">
                                      <Clock className="w-3 h-3 text-blue-400" />
                                      <span>{formatQrTimer(secsLeft)}</span>
                                    </span>
                                  )}
                                  {(effectiveStatus === 'rejected' || effectiveStatus === 'failed') && r.adminReason && (
                                    <span className="text-[10px] text-rose-300 font-semibold block mt-1">
                                      Admin Remarks: {r.adminReason}
                                    </span>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="font-mono font-black text-emerald-400 block text-base sm:text-lg">
                                    ₹{(r.netAmountPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </span>
                                  <span
                                    className={`inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full mt-1 border ${
                                      effectiveStatus === 'completed'
                                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                        : effectiveStatus === 'failed' || effectiveStatus === 'rejected' || effectiveStatus === 'cancelled'
                                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                        : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                                    }`}
                                  >
                                    {effectiveStatus}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* Footer Return Button */}
                <div className="p-4 bg-slate-900 border-t border-slate-800 shrink-0">
                  <div className="max-w-2xl mx-auto">
                    <button
                      type="button"
                      onClick={() => setIsRecordModalOpen(false)}
                      className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-blue-600/30 transition-all cursor-pointer active:scale-98"
                    >
                      Back To Withdrawal
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: LEDGER HISTORY */}
        {activeTab === 'history' && (
          <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
            <h3 className="font-black text-xl text-white">Immutable Ledger History</h3>
            <p className="text-xs text-slate-400">All transactional credits, debits, and balance states</p>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 border-b border-slate-800 uppercase font-black text-[10px]">
                  <tr>
                    <th className="p-3">Reference / ID</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Description</th>
                    <th className="p-3">Date &amp; Time</th>
                    <th className="p-3 text-right">Amount (₹)</th>
                    <th className="p-3 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {recentLedger.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="p-3 font-mono text-slate-300">{l.referenceId || l.id}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-slate-300">
                          {l.entryType}
                        </span>
                      </td>
                      <td className="p-3 text-slate-200">
                        {l.description || l.entryType}
                      </td>
                      <td className="p-3 text-slate-400 font-mono text-[10px] whitespace-nowrap">
                        {formatTxDateTime(l.createdAt)}
                      </td>
                      <td className={`p-3 font-mono font-bold text-right ${l.amountPaise >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {l.amountPaise >= 0 ? '+' : ''}₹{(l.amountPaise / 100).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3 font-mono text-right text-slate-300">
                        ₹{(l.balanceAfterPaise / 100).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: SECURITY & PIN */}
        {activeTab === 'security' && (
          <div className="max-w-md mx-auto p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-6">
            <div>
              <h3 className="font-black text-xl text-white">
                {hasTransactionPin ? 'Forget / Change Transaction Password' : 'Set Transaction Password'}
              </h3>
            </div>

            <form onSubmit={handleSetPin} className="space-y-4 text-xs">
              {hasTransactionPin && (
                <div>
                  <label className="text-slate-300 font-bold block mb-1">Old Password (6 Digits)</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    minLength={6}
                    maxLength={6}
                    value={oldTxPinInput}
                    onChange={(e) => setOldTxPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit old password"
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="text-slate-300 font-bold block mb-1">
                  {hasTransactionPin ? 'New Password (6 Digits)' : 'Set Password (6 Digits)'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  minLength={6}
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit numeric password"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-slate-300 font-bold block mb-1">Confirm Password (6 Digits)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  minLength={6}
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Re-enter 6-digit password"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={isSettingPin}
                className="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSettingPin ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <span>{hasTransactionPin ? 'Update Transaction Password' : 'Set Password'}</span>
                )}
              </button>
            </form>
          </div>
        )}

        {/* TAB 6: REFERRALS / MY TEAM */}
        {activeTab === 'referrals' && (
          <div className="max-w-2xl mx-auto p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-black text-xl text-white">My Team & Referral Network</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs"
              >
                Back to Mine
              </button>
            </div>

            {/* My Team Summary Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {/* Total Invites */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-950/60 to-slate-900 border border-indigo-500/30 space-y-1">
                <span className="text-[10px] uppercase font-black tracking-wider text-indigo-300 block">
                  Total Invites
                </span>
                <div className="text-2xl font-black text-white font-mono flex items-center gap-1.5">
                  <UserPlus className="w-5 h-5 text-indigo-400" />
                  <span>{teamStats?.totalInvites || 0}</span>
                </div>
              </div>

              {/* Total Earn (Strictly Referral-Only Earnings) */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/60 to-slate-900 border border-emerald-500/30 space-y-1">
                <span className="text-[10px] uppercase font-black tracking-wider text-emerald-300 block">
                  Total Earn
                </span>
                <div className="text-2xl font-black text-emerald-400 font-mono flex items-center gap-1">
                  <span>₹</span>
                  <span>{((teamStats?.totalEarnedPaise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              {/* Referral Deposit Bonus (3%) */}
              <div className="col-span-2 sm:col-span-1 p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
                <span className="text-[10px] uppercase font-black tracking-wider text-purple-300 block">
                  Referral Bonus
                </span>
                <div className="text-2xl font-black text-purple-400 font-mono">
                  {config.referralDepositBonusPercent ?? 3}%
                </div>
                <span className="text-[10px] text-slate-400 block">Of Friend&apos;s Deposit</span>
              </div>
            </div>

            {/* Unique Referral Link Box */}
            <div className="p-5 rounded-3xl bg-slate-950 border border-blue-500/30 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-blue-400">
                  <Share2 className="w-4 h-4" />
                  <span className="text-xs font-black uppercase tracking-wider">Your Unique Referral Link</span>
                </div>
              </div>

              {/* Live Working Link with Auto-Register Detection */}
              <div className="space-y-1.5">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="flex-1 px-4 py-3 rounded-2xl bg-slate-900 border border-slate-800 text-blue-300 font-mono text-xs truncate select-all">
                    {liveReferralLink}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyRefLink}
                    className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-600/30 transition-all cursor-pointer active:scale-95 shrink-0"
                  >
                    {copiedRefLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedRefLink ? 'Link Copied!' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>

            </div>

            {/* Invite Code Box */}
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-500 block uppercase font-bold">Invite Referral Code</span>
                <span className="font-mono text-lg font-black text-white">{profile.referralCode}</span>
              </div>
              <button
                type="button"
                onClick={handleCopyRef}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {copiedRef ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedRef ? 'Code Copied' : 'Copy Code'}</span>
              </button>
            </div>

            {/* Enter Referral Code Box (One-Time Only — Hides Permanently After Use) */}
            {!profile.referredBy && !hasAppliedReferralCode && (
              <form
                onSubmit={handleApplyReferralCode}
                className="p-4 sm:p-5 rounded-2xl bg-slate-950/80 border border-indigo-500/30 space-y-3"
              >
                <div className="space-y-0.5">
                  <span className="text-xs font-black uppercase tracking-wider text-indigo-300 block">
                    Enter Referral Code
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={referralCodeInput}
                    onChange={(e) => {
                      setReferralCodeInput(e.target.value.toUpperCase());
                      if (referralApplyError) setReferralApplyError(null);
                    }}
                    placeholder="Enter Invite Code (e.g. A7K9M2)"
                    maxLength={24}
                    disabled={isApplyingReferral}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white font-mono text-xs sm:text-sm uppercase tracking-wider placeholder:normal-case placeholder:font-sans placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={isApplyingReferral || !referralCodeInput.trim()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm transition-all cursor-pointer active:scale-95 shrink-0"
                  >
                    {isApplyingReferral ? 'Applying...' : 'Apply Code'}
                  </button>
                </div>

                {referralApplyError && (
                  <p className="text-xs text-rose-400 font-medium flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{referralApplyError}</span>
                  </p>
                )}
              </form>
            )}

            {/* Referred Friends History */}
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-slate-300">
                  Referral History ({teamStats?.referrals?.length || 0})
                </span>
              </div>
              {!teamStats?.referrals || teamStats.referrals.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No referrals yet. Share your link or invite code to earn {config.referralDepositBonusPercent ?? 3}% bonus on every friend&apos;s deposit.
                </p>
              ) : (
                <div className="space-y-2">
                  {teamStats.referrals.map((r: any) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white block truncate">
                          {r.referredUserName || `Invitee ${(r.referredUserMobile || '').slice(-4)}`}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono block">
                          {r.referredUserMobile ? `+91 ******${String(r.referredUserMobile).slice(-4)}` : r.referredUserId}
                          {r.createdAt ? ` • ${formatTxDateTime(r.createdAt)}` : ''}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        {(r.rewardPaise || 0) > 0 ? (
                          <>
                            <span className="font-mono text-xs font-black text-emerald-400 block">
                              +₹{((r.rewardPaise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                            <span className="text-[9px] uppercase font-bold text-emerald-300/80">
                              {r.status || 'credited'}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="font-mono text-xs font-black text-purple-300 block">
                              {config.referralDepositBonusPercent ?? 3}% on deposit
                            </span>
                            <span className="text-[9px] uppercase font-bold text-amber-300/80">
                              awaiting deposit
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: MINE / PROFILE SECTION (Mobile-First Layout) */}
        {activeTab === 'profile' && (
          <div className="max-w-xl mx-auto space-y-4">
            {/* 1. Profile Header with Light Purple Background Card */}
            <div className="rounded-3xl p-6 bg-gradient-to-br from-indigo-900/60 via-purple-900/40 to-slate-900 border border-purple-500/25 shadow-xl space-y-4">
              <div className="flex items-center gap-4">
                {/* Circular Profile Avatar */}
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-purple-500 via-indigo-500 to-blue-500 text-white font-black text-2xl flex items-center justify-center shadow-lg shadow-purple-500/30 ring-4 ring-purple-500/20 shrink-0">
                  {displayedFullName ? displayedFullName.charAt(0).toUpperCase() : 'U'}
                </div>

                <div className="min-w-0 flex-1">
                  {isEditingUsername ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveUsername();
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={usernameDraft}
                        onChange={(e) => setUsernameDraft(e.target.value)}
                        onBlur={() => {
                          if (cancelUsernameEditRef.current) {
                            cancelUsernameEditRef.current = false;
                            return;
                          }
                          handleSaveUsername();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            cancelUsernameEditRef.current = true;
                            setUsernameDraft(displayedFullName);
                            setIsEditingUsername(false);
                          }
                        }}
                        maxLength={50}
                        autoFocus
                        disabled={isSavingUsername}
                        placeholder="Enter username"
                        className="min-w-0 flex-1 px-3 py-1.5 rounded-xl bg-slate-950/90 border border-purple-400/50 text-white font-bold text-sm focus:outline-none focus:border-purple-300"
                      />
                      <button
                        type="submit"
                        disabled={isSavingUsername}
                        onMouseDown={(e) => e.preventDefault()}
                        title="Save username"
                        className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-all cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {isSavingUsername ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onMouseDown={() => {
                          cancelUsernameEditRef.current = true;
                        }}
                        onClick={() => {
                          setUsernameDraft(displayedFullName);
                          setIsEditingUsername(false);
                        }}
                        title="Cancel"
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <h3 className="font-black text-lg text-white truncate">{displayedFullName}</h3>
                      <button
                        type="button"
                        onClick={() => {
                          setUsernameDraft(displayedFullName);
                          setIsEditingUsername(true);
                        }}
                        title="Edit username"
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-purple-200 hover:text-white transition-all cursor-pointer shrink-0 active:scale-95"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {/* Registered mobile number with show/hide icon */}
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono text-sm text-purple-200 tracking-wider">
                      {(() => {
                        const rawDigits = (profile.mobile || '').replace(/\D/g, '');
                        const tenDigits =
                          rawDigits.length > 10 && rawDigits.startsWith('91')
                            ? rawDigits.slice(2)
                            : rawDigits;
                        return showMobile
                          ? `+91 ${tenDigits}`
                          : `+91 ${tenDigits.slice(0, 2)}******${tenDigits.slice(-2)}`;
                      })()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMobile(!showMobile)}
                      title={showMobile ? 'Hide mobile' : 'Show mobile'}
                      className="p-1 rounded-lg hover:bg-white/10 text-purple-300 transition-colors cursor-pointer"
                    >
                      {showMobile ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Invite Code with Copy Button */}
              <div className="p-3 rounded-2xl bg-slate-950/70 border border-purple-500/20 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-purple-300 font-bold block uppercase tracking-wider">Invite Code</span>
                  <span className="font-mono text-sm font-black text-white select-all">{profile.referralCode}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyRef}
                  className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-purple-600/30 transition-all cursor-pointer active:scale-95"
                >
                  {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedRef ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* 2. Current Balance: Dark Slate Rounded Card (Tapping shows all transactions history) */}
            <div
              onClick={() => setActiveProfileModal('transactions')}
              className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl text-white flex items-center justify-between cursor-pointer transition-all hover:border-blue-500/40 hover:bg-slate-900 active:scale-98"
              title="View all transactions history"
            >
              <div>
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                  Current Balance
                </span>
                <div className="text-2xl sm:text-3xl font-black text-white font-mono mt-0.5">
                  ₹{availableInr}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-blue-400 hidden sm:inline">Transaction History</span>
                <div className="w-10 h-10 rounded-2xl bg-slate-800/80 hover:bg-blue-500/15 text-slate-300 hover:text-blue-400 flex items-center justify-center transition-colors">
                  <ChevronRight className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* 3. Team Banner: Promotional Banner with Total Invites and Total Earn */}
            <div className="rounded-3xl p-5 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-xl space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-purple-200" />
                    <span className="font-black text-sm uppercase tracking-wider">My team</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('referrals')}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 backdrop-blur-md text-white font-bold text-xs shadow-md transition-all shrink-0 cursor-pointer active:scale-95"
                >
                  View Details &gt;
                </button>
              </div>

              {/* Total Invites & Total Earn Stats Grid */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                {/* Total Invites */}
                <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 space-y-1">
                  <span className="text-[10px] uppercase font-black tracking-wider text-purple-200 block">
                    Total Invites
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-white font-mono flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-purple-300" />
                    <span>{teamStats?.totalInvites || 0}</span>
                  </div>
                </div>

                {/* Total Earn (Strictly Referral-Only Earnings) */}
                <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 space-y-1">
                  <span className="text-[10px] uppercase font-black tracking-wider text-emerald-200 block">
                    Total Earn
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-emerald-300 font-mono flex items-center gap-1">
                    <span>₹</span>
                    <span>{((teamStats?.totalEarnedPaise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Profile Menu: Dark Slate Rounded Card */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-2 shadow-xl divide-y divide-slate-800/80 text-slate-100">
              {/* Newbie Rewards hidden per user request */}

              {/* Common problem hidden per user request */}

              {/* Customer Support */}
              <button
                type="button"
                onClick={() => setActiveProfileModal('service')}
                className="w-full p-4 flex items-center justify-between hover:bg-slate-800/60 rounded-2xl transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
                    <Headphones className="w-5 h-5" />
                  </div>
                  <span className="font-bold text-sm text-slate-100">Customer Support</span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-500" />
              </button>

              {/* Change Password */}
              <button
                type="button"
                onClick={handleOpenChangePasswordModal}
                className="w-full p-4 flex items-center justify-between hover:bg-slate-800/60 rounded-2xl transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-400 flex items-center justify-center">
                    <Lock className="w-5 h-5" />
                  </div>
                  <span className="font-bold text-sm text-slate-100">Change Password</span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-500" />
              </button>

              {/* Transaction Password */}
              <button
                type="button"
                onClick={handleOpenTransactionPasswordModal}
                className="w-full p-4 flex items-center justify-between hover:bg-slate-800/60 rounded-2xl transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400 flex items-center justify-center">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="font-bold text-sm text-slate-100 block leading-tight">
                      Transaction Password
                    </span>
                    {!hasTransactionPin && (
                      <span className="text-[11px] font-semibold text-amber-400">
                        Set 6-digit password
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-500" />
              </button>

              {/* Account security hidden per user request */}

              {/* Telegram Channel hidden per user request */}
            </div>

            {/* 6. Logout Button: Full-width Outlined Red Button */}
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-4 rounded-2xl bg-transparent border-2 border-rose-500 text-rose-500 hover:bg-rose-500/10 font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>

            {/* Profile Modal: Change Password (Full Screen) */}
            {activeProfileModal === 'changePassword' && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-md shadow-blue-500/10">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Change Password
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProfileModal(null)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 max-w-md mx-auto w-full">
                  <form
                    onSubmit={handleChangePasswordSubmit}
                    className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl space-y-4"
                  >
                    {changePwdError && (
                      <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                        <span className="font-medium leading-relaxed">{changePwdError}</span>
                      </div>
                    )}

                    {changePwdSuccess && (
                      <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-xs flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                        <span className="font-medium leading-relaxed">{changePwdSuccess}</span>
                      </div>
                    )}

                    {/* Current Password */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-300 block">
                        Current Password
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showCurrentPwd ? 'text' : 'password'}
                          required
                          value={currentPwdInput}
                          onChange={(e) => setCurrentPwdInput(e.target.value)}
                          placeholder="Enter current password"
                          className="w-full pl-4 pr-11 py-3.5 rounded-2xl bg-slate-950 border border-slate-700 text-white text-sm placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPwd(!showCurrentPwd)}
                          className="absolute right-3.5 p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* New Password */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-300 block">
                        New Password
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showNewPwd ? 'text' : 'password'}
                          required
                          minLength={4}
                          maxLength={128}
                          value={newPwdInput}
                          onChange={(e) => setNewPwdInput(e.target.value)}
                          placeholder="Enter new password (min 4 chars)"
                          className="w-full pl-4 pr-11 py-3.5 rounded-2xl bg-slate-950 border border-slate-700 text-white text-sm placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPwd(!showNewPwd)}
                          className="absolute right-3.5 p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Confirm New Password */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-300 block">
                        Confirm New Password
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showConfirmNewPwd ? 'text' : 'password'}
                          required
                          minLength={4}
                          maxLength={128}
                          value={confirmNewPwdInput}
                          onChange={(e) => setConfirmNewPwdInput(e.target.value)}
                          placeholder="Re-enter new password"
                          className={`w-full pl-4 pr-11 py-3.5 rounded-2xl bg-slate-950 border text-white text-sm placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                            confirmNewPwdInput && confirmNewPwdInput !== newPwdInput
                              ? 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-500/20'
                              : 'border-slate-700 focus:border-blue-500 focus:ring-blue-500/20'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmNewPwd(!showConfirmNewPwd)}
                          className="absolute right-3.5 p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showConfirmNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {confirmNewPwdInput && confirmNewPwdInput !== newPwdInput && (
                        <p className="text-[11px] text-rose-400 font-medium pl-1">
                          Passwords do not match
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={isChangingPassword}
                      className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-blue-600/30 transition-all cursor-pointer active:scale-[0.98] flex items-center justify-center gap-2"
                    >
                      {isChangingPassword ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Updating Password...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Update Password</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Profile Modal: Transaction Password (Full Screen) */}
            {activeProfileModal === 'transactionPassword' && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-md shadow-amber-500/10">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        {hasTransactionPin ? 'Forget / Change Transaction Password' : 'Set Transaction Password'}
                      </h3>
                      {!hasTransactionPin && (
                        <p className="text-[11px] text-slate-400 font-medium">
                          Set your 6-digit numeric transaction password
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProfileModal(null)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 max-w-md mx-auto w-full">
                  <form
                    onSubmit={handleSaveTransactionPasswordSubmit}
                    className="p-5 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl space-y-4"
                  >
                    <div className="flex items-center justify-between text-xs pb-3 border-b border-slate-800">
                      <span className="font-bold text-slate-400">Current Status</span>
                      <span
                        className={`font-bold ${
                          hasTransactionPin ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {hasTransactionPin ? 'Set (6-Digit)' : 'Not Set Yet'}
                      </span>
                    </div>

                    {txPinError && (
                      <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                        <span className="font-medium leading-relaxed">{txPinError}</span>
                      </div>
                    )}

                    {txPinSuccess && (
                      <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-xs flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                        <span className="font-medium leading-relaxed">{txPinSuccess}</span>
                      </div>
                    )}

                    {/* Old Transaction Password (Shown ONLY after first-time password is already set) */}
                    {hasTransactionPin && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-300 block">
                          Old Password (6 Digits)
                        </label>
                        <div className="relative flex items-center">
                          <input
                            type={showOldTxPin ? 'text' : 'password'}
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            required
                            minLength={6}
                            maxLength={6}
                            value={oldTxPinInput}
                            onChange={(e) =>
                              setOldTxPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder="Enter 6-digit old password"
                            className="w-full pl-4 pr-11 py-3.5 rounded-2xl bg-slate-950 border border-slate-700 text-white font-mono tracking-[0.25em] text-sm placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                          />
                          <button
                            type="button"
                            onClick={() => setShowOldTxPin(!showOldTxPin)}
                            className="absolute right-3.5 p-1 text-slate-400 hover:text-white cursor-pointer"
                          >
                            {showOldTxPin ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Set / New 6-Digit Transaction Password */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-300 block">
                        {hasTransactionPin ? 'New Password (6 Digits)' : 'Set Password (6 Digits)'}
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showTxPin ? 'text' : 'password'}
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          required
                          minLength={6}
                          maxLength={6}
                          value={txPinInput}
                          onChange={(e) => setTxPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder={
                            hasTransactionPin
                              ? 'Enter 6-digit new password'
                              : 'Enter 6-digit numeric password'
                          }
                          className="w-full pl-4 pr-11 py-3.5 rounded-2xl bg-slate-950 border border-slate-700 text-white font-mono tracking-[0.25em] text-sm placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowTxPin(!showTxPin)}
                          className="absolute right-3.5 p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showTxPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Confirm 6-Digit Transaction Password */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-300 block">
                        {hasTransactionPin ? 'Confirm New Password (6 Digits)' : 'Confirm Password (6 Digits)'}
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showConfirmTxPin ? 'text' : 'password'}
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          required
                          minLength={6}
                          maxLength={6}
                          value={confirmTxPinInput}
                          onChange={(e) => setConfirmTxPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Re-enter 6-digit password"
                          className={`w-full pl-4 pr-11 py-3.5 rounded-2xl bg-slate-950 border text-white font-mono tracking-[0.25em] text-sm placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                            confirmTxPinInput && confirmTxPinInput !== txPinInput
                              ? 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-500/20'
                              : 'border-slate-700 focus:border-amber-500 focus:ring-amber-500/20'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmTxPin(!showConfirmTxPin)}
                          className="absolute right-3.5 p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showConfirmTxPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {confirmTxPinInput && confirmTxPinInput !== txPinInput && (
                        <p className="text-[11px] text-rose-400 font-medium pl-1">
                          Passwords do not match
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingTxPin}
                      className="w-full py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-black text-xs uppercase tracking-wider shadow-xl shadow-amber-500/25 transition-all cursor-pointer active:scale-[0.98] flex items-center justify-center gap-2"
                    >
                      {isSavingTxPin ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>{hasTransactionPin ? 'Update Transaction Password' : 'Set Password'}</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Profile Modal: Newbie Rewards (Full Screen) */}
            {activeProfileModal === 'newbie' && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                {/* Full Screen Top Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-md shadow-amber-500/10">
                      <Gift className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Newbie Rewards
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProfileModal(null)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Full Screen Scrollable Content Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-2xl mx-auto w-full space-y-5">
                  {/* Reward Task: 1st Deposit Bonus ₹150 with Claim Button */}
                  <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 border border-emerald-500/30 shadow-lg space-y-4 transition-all hover:border-emerald-500/50">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center font-black text-base shadow-md shadow-emerald-500/10">
                          ₹150
                        </div>
                        <div>
                          <span className="font-black text-base sm:text-lg text-white block">
                            1st Deposit Reward
                          </span>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 text-[10px] font-black uppercase tracking-wider border border-emerald-500/20">
                        Exclusive
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      Make your 1st deposit or buy order on the platform and get <strong className="text-emerald-400 font-black">₹150 instant reward</strong> added to your wallet account.
                    </p>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            firstDepositClaimed
                              ? 'bg-blue-400'
                              : hasDeposited
                              ? 'bg-emerald-400 animate-pulse'
                              : 'bg-amber-400'
                          }`}
                        ></span>
                        <span>
                          {firstDepositClaimed
                            ? 'Bonus Credited'
                            : hasDeposited
                            ? 'Ready to Claim!'
                            : 'Locked (Requires 1st Deposit)'}
                        </span>
                      </div>

                      {firstDepositClaimed ? (
                        <div className="px-4 py-2 rounded-xl bg-slate-800 text-slate-400 border border-slate-700 font-bold text-xs flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Claimed</span>
                        </div>
                      ) : hasDeposited ? (
                        <button
                          type="button"
                          onClick={handleClaimFirstDeposit}
                          disabled={isClaimingDeposit}
                          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg shadow-emerald-600/30 active:scale-95 flex items-center gap-1.5"
                        >
                          {isClaimingDeposit ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Claiming...</span>
                            </>
                          ) : (
                            <>
                              <Gift className="w-3.5 h-3.5" />
                              <span>Claim ₹150</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProfileModal(null);
                            setActiveTab('buy');
                          }}
                          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md active:scale-95 flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Deposit First</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Full Screen Bottom Sticky Bar */}
                <div className="sticky bottom-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 p-4 sm:p-6">
                  <div className="max-w-2xl mx-auto w-full flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveProfileModal(null)}
                      className="flex-1 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-blue-600/30 transition-all cursor-pointer active:scale-98"
                    >
                      Got It, Return To App
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Profile Modal: Common Problem (FAQ - Full Screen) */}
            {activeProfileModal === 'faq' && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                {/* Full Screen Top Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-md shadow-blue-500/10">
                      <HelpCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Common problem
                      </h3>
                      <span className="text-[11px] text-blue-400 font-medium">Frequently Asked Questions & Help</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProfileModal(null)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Full Screen Scrollable Content Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-2xl mx-auto w-full space-y-4">
                  {/* Category Banner */}
                  <div className="p-6 rounded-3xl bg-gradient-to-br from-blue-900/40 via-slate-900 to-slate-950 border border-blue-500/30 shadow-xl space-y-2">
                    <span className="text-[10px] font-mono font-black text-blue-400 uppercase tracking-wider block">
                      Knowledge Base
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black text-white">
                      Instant Answers & Guidelines
                    </h2>
                    <p className="text-xs text-slate-300">
                      Everything you need to know about payments, level settlements, commissions, and account security.
                    </p>
                  </div>

                  {/* FAQ Card 1 */}
                  <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-md space-y-2 transition-all hover:border-slate-700">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-blue-500/20 text-blue-400 text-xs font-black flex items-center justify-center shrink-0">
                        1
                      </span>
                      <h4 className="font-bold text-sm sm:text-base text-white">
                        How long does receipt settlement take?
                      </h4>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed pl-8">
                      Payout receipts are processed instantly to verified UPI VPAs and within 15–30 minutes for IMPS bank accounts. You can track status in real-time under the SELL RP section.
                    </p>
                  </div>

                  {/* FAQ Card 2 */}
                  <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-md space-y-2 transition-all hover:border-slate-700">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-black flex items-center justify-center shrink-0">
                        2
                      </span>
                      <h4 className="font-bold text-sm sm:text-base text-white">
                        How does the 3-level rebate work?
                      </h4>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed pl-8">
                      Earn automatic commission on Level 1 direct invites, Level 2 sub-team orders, and Level 3 platform activities. Commissions are automatically credited to your Available Balance.
                    </p>
                  </div>

                  {/* FAQ Card 3 */}
                  <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-md space-y-2 transition-all hover:border-slate-700">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-purple-500/20 text-purple-400 text-xs font-black flex items-center justify-center shrink-0">
                        3
                      </span>
                      <h4 className="font-bold text-sm sm:text-base text-white">
                        How are L1 & L2 buy plans calculated?
                      </h4>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed pl-8">
                      Every plan has an automatic 9% commission plus configured bonuses included. When you click <strong className="text-white">Buy</strong>, the full Final RP is credited to your wallet ledger upon verified settlement.
                    </p>
                  </div>

                  {/* FAQ Card 4 */}
                  <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-md space-y-2 transition-all hover:border-slate-700">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-400 text-xs font-black flex items-center justify-center shrink-0">
                        4
                      </span>
                      <h4 className="font-bold text-sm sm:text-base text-white">
                        Forgot transaction PIN?
                      </h4>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed pl-8">
                      Navigate to the <strong className="text-white">Account security</strong> menu in your MINE tab to configure or update your 4-to-6 digit security PIN. Keep this PIN confidential.
                    </p>
                  </div>

                  {/* FAQ Card 5 */}
                  <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-md space-y-2 transition-all hover:border-slate-700">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-sky-500/20 text-sky-400 text-xs font-black flex items-center justify-center shrink-0">
                        5
                      </span>
                      <h4 className="font-bold text-sm sm:text-base text-white">
                        Need live agent assistance?
                      </h4>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed pl-8">
                      Tap <strong className="text-white">Customer Support</strong> to connect directly with our 24/7 official support team.
                    </p>
                  </div>
                </div>

                {/* Full Screen Bottom Sticky Bar */}
                <div className="sticky bottom-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 p-4 sm:p-6">
                  <div className="max-w-2xl mx-auto w-full flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveProfileModal(null)}
                      className="flex-1 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-blue-600/30 transition-all cursor-pointer active:scale-98"
                    >
                      Got It, Return To App
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Profile Modal: Customer Support (Full Screen) */}
            {activeProfileModal === 'service' && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                {/* Full Screen Top Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shadow-md shadow-emerald-500/10">
                      <Headphones className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Customer Support
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProfileModal(null)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Full Screen Scrollable Content Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-2xl mx-auto w-full space-y-4">
                  {/* Telegram Option 1: Live Support Agent */}
                  <a
                    href={config.telegramSupportUrl || 'https://t.me/RAZYPAYCUSTOMER'}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center justify-between shadow-lg shadow-blue-600/25 transition-all group"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center text-white shrink-0">
                        <Send className="w-5 h-5 fill-white" />
                      </div>
                      <div className="text-left">
                        <span className="block font-black text-sm sm:text-base text-white">24/7 Telegram Support</span>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-white/80 group-hover:translate-x-1 transition-transform shrink-0" />
                  </a>

                  {/* Official Telegram Channel hidden per user request */}
                </div>

                {/* Sticky Bottom Action Bar */}
                <div className="sticky bottom-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 p-4">
                  <div className="max-w-2xl mx-auto w-full flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveProfileModal(null)}
                      className="flex-1 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-98"
                    >
                      Back to Profile
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Profile Modal: Transactions History (Full Screen, triggered by tapping Current Balance) */}
            {activeProfileModal === 'transactions' && (
              <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200">
                {/* Full Screen Top Header */}
                <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shadow-md shadow-blue-500/10">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base sm:text-lg text-white tracking-tight">
                        Transaction History
                      </h3>
                      <span className="text-[11px] text-blue-400 font-medium">
                        Current Balance: ₹{availableInr}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProfileModal(null)}
                    className="p-2.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Content Body */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 max-w-2xl mx-auto w-full space-y-4">
                  {recentLedger.length === 0 ? (
                    /* No Transaction History Empty State */
                    <div className="py-20 px-6 text-center space-y-4 rounded-3xl bg-slate-900/60 border border-slate-800/80">
                      <div className="w-16 h-16 rounded-3xl bg-slate-800 text-slate-500 flex items-center justify-center mx-auto shadow-inner">
                        <Inbox className="w-8 h-8 text-slate-400" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-lg font-black text-white">No History</h4>
                        <p className="text-xs text-slate-400 max-w-xs mx-auto">
                          Abhi tak koi transaction record nahi hua hai. Deposit ya withdrawal execute hone par aapka complete ledger yahan show hoga.
                        </p>
                      </div>
                    </div>
                  ) : (
                    /* List of Transactions */
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                        <span>All Transactions ({recentLedger.length})</span>
                        <span className="font-mono">Real-time Ledger</span>
                      </div>
                      {recentLedger.map((l) => (
                        <div
                          key={l.id}
                          className="p-3 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all flex items-center justify-between gap-2.5 shadow-sm overflow-hidden"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-[11px] shrink-0 ${
                                l.amountPaise >= 0
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                              }`}
                            >
                              {l.amountPaise >= 0 ? '+' : '-'}
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold text-[11px] leading-snug text-white block truncate">
                                {l.description || l.entryType}
                              </span>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span className="text-[8px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                  {l.entryType}
                                </span>
                                {l.createdAt && (
                                  <span className="text-[9px] text-slate-400 font-mono">
                                    {formatTxDateTime(l.createdAt)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span
                              className={`font-mono text-xs font-bold block ${
                                l.amountPaise >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {l.amountPaise >= 0 ? '+' : ''}₹{(l.amountPaise / 100).toLocaleString('en-IN')}
                            </span>
                            <span className="text-[9px] text-slate-400 font-mono">
                              Bal: ₹{(l.balanceAfterPaise / 100).toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* 7. Bottom Navigation Bar: Home, Buy RP, Sell RP, and Mine */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 bg-slate-900/95 backdrop-blur-lg border-t border-slate-800 px-4 py-2 shadow-2xl">
        <div className="max-w-md mx-auto grid grid-cols-4 gap-1">
          {/* 1. HOME */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all cursor-pointer ${
              activeTab === 'home'
                ? 'text-blue-400 bg-blue-500/10 font-black'
                : 'text-slate-400 hover:text-slate-200 font-semibold'
            }`}
          >
            <Home className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">HOME</span>
          </button>

          {/* 2. BUY */}
          <button
            type="button"
            onClick={() => setActiveTab('buy')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all cursor-pointer ${
              activeTab === 'buy'
                ? 'text-blue-400 bg-blue-500/10 font-black'
                : 'text-slate-400 hover:text-slate-200 font-semibold'
            }`}
          >
            <ArrowUpRight className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">BUY</span>
          </button>

          {/* 3. WITHDRAW (Manual Withdrawal) */}
          <button
            type="button"
            onClick={() => setActiveTab('sell')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all cursor-pointer ${
              activeTab === 'sell' || activeTab === 'withdraw'
                ? 'text-blue-400 bg-blue-500/10 font-black'
                : 'text-slate-400 hover:text-slate-200 font-semibold'
            }`}
          >
            <ArrowDownLeft className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">WITHDRAW</span>
          </button>

          {/* 4. MINE (Highlighted when activeTab === 'profile') */}
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all cursor-pointer ${
              activeTab === 'profile'
                ? 'text-blue-400 bg-blue-500/10 font-black'
                : 'text-slate-400 hover:text-slate-200 font-semibold'
            }`}
          >
            <User className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">MINE</span>
          </button>
        </div>
      </nav>

      {/* Admin Security Password Prompt Modal */}
      {isAdminPromptOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl text-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/25 via-orange-600/25 to-rose-600/25 text-amber-300 border border-orange-500/40 flex items-center justify-center">
                  <Flame className="w-5 h-5 text-amber-300 fill-orange-400 shrink-0" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">Admin Portal</h3>
                  <p className="text-[10px] text-slate-400">Security Verification Required</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAdminPromptOpen(false);
                  setAdminPasswordInput('');
                  setAdminError(null);
                }}
                className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {adminError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{adminError}</span>
              </div>
            )}

            <form onSubmit={handleAdminAuthSubmit} className="space-y-4 text-xs">
              <div>
                <label className="text-slate-300 font-bold block mb-1.5">Admin Security Password</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
                  <input
                    type="password"
                    required
                    autoFocus
                    value={adminPasswordInput}
                    onChange={(e) => setAdminPasswordInput(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAdminPromptOpen(false);
                    setAdminPasswordInput('');
                    setAdminError(null);
                  }}
                  className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isVerifyingAdmin}
                  className="flex-1 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black uppercase tracking-wider shadow-lg shadow-blue-600/30 transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                >
                  {isVerifyingAdmin ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>Unlock Portal</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
