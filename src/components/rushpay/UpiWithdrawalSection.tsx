import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  XCircle
} from 'lucide-react';
import {
  RegisteredSettlementWallet,
  RushPayPlatformConfig,
  SellWithdrawRequest,
  UserProfile,
  WalletBalances
} from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';
import { syncWithdrawalToFirestore } from '../../lib/firestoreService';

export type UpiAppId = 'paytm' | 'phonepe' | 'mobikwik' | 'freecharge';

interface UpiAppOption {
  id: UpiAppId;
  name: string;
  handle: string;
  iconBg: string;
  iconShadow: string;
  badgeText: string;
  accentText: string;
}

const UPI_APP_OPTIONS: UpiAppOption[] = [
  {
    id: 'paytm',
    name: 'Paytm',
    handle: '@paytm',
    iconBg: 'from-sky-500 to-blue-600',
    iconShadow: 'shadow-blue-500/30',
    badgeText: 'Paytm',
    accentText: 'text-sky-400'
  },
  {
    id: 'phonepe',
    name: 'PhonePe',
    handle: '@ybl',
    iconBg: 'from-purple-600 to-violet-700',
    iconShadow: 'shadow-purple-500/30',
    badgeText: 'पे',
    accentText: 'text-purple-400'
  },
  {
    id: 'mobikwik',
    name: 'MobiKwik',
    handle: '@ikwik',
    iconBg: 'from-rose-500 to-red-600',
    iconShadow: 'shadow-red-500/30',
    badgeText: 'M',
    accentText: 'text-rose-400'
  },
  {
    id: 'freecharge',
    name: 'Freecharge',
    handle: '@freecharge',
    iconBg: 'from-orange-400 to-orange-600',
    iconShadow: 'shadow-orange-500/30',
    badgeText: 'F',
    accentText: 'text-orange-400'
  }
];

interface SavedUpiDetails {
  appId: UpiAppId;
  appName: string;
  handle: string;
  mobileNumber: string;
  upiId: string;
  savedAt: string;
}

interface UpiWithdrawalSectionProps {
  profile: UserProfile;
  wallet: WalletBalances;
  config: RushPayPlatformConfig;
  recentWithdrawals: SellWithdrawRequest[];
  hasTransactionPin?: boolean;
  onOpenTransactionPassword?: () => void;
  onRefreshData: () => void;
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
  formatTxDateTime: (iso?: string) => string;
}

const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;

function inferAppFromUpiId(upiId?: string): UpiAppId {
  const lower = String(upiId || '').toLowerCase();
  if (lower.endsWith('@ybl') || lower.endsWith('@ibl') || lower.endsWith('@axl')) return 'phonepe';
  if (lower.endsWith('@ikwik')) return 'mobikwik';
  if (lower.endsWith('@freecharge')) return 'freecharge';
  return 'paytm';
}

function renderAppLogo(app: UpiAppOption) {
  if (app.id === 'paytm') {
    return (
      <div
        className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${app.iconBg} text-white flex items-center justify-center shadow-lg ${app.iconShadow} shrink-0`}
      >
        <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
          <rect x="4" y="9" width="28" height="18" rx="5" fill="white" fillOpacity="0.18" />
          <text
            x="18"
            y="22"
            textAnchor="middle"
            fill="white"
            fontSize="9.5"
            fontWeight="900"
            fontFamily="Inter, system-ui, sans-serif"
            letterSpacing="-0.4"
          >
            Paytm
          </text>
        </svg>
      </div>
    );
  }
  if (app.id === 'phonepe') {
    return (
      <div
        className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${app.iconBg} text-white flex items-center justify-center shadow-lg ${app.iconShadow} shrink-0`}
      >
        <span className="font-black text-2xl leading-none select-none">पे</span>
      </div>
    );
  }
  if (app.id === 'mobikwik') {
    return (
      <div
        className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${app.iconBg} text-white flex items-center justify-center shadow-lg ${app.iconShadow} shrink-0`}
      >
        <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
          <path
            d="M8 26V10L18 19.5L28 10V26"
            stroke="white"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }
  return (
    <div
      className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${app.iconBg} text-white flex items-center justify-center shadow-lg ${app.iconShadow} shrink-0`}
    >
      <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
        <path
          d="M21 7L11 20H18L15 29L25 16H18L21 7Z"
          fill="white"
          stroke="white"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

type DisplayStatus = 'Pending' | 'Processing' | 'Completed' | 'Rejected';

function normalizeDisplayStatus(status: SellWithdrawRequest['status']): DisplayStatus {
  if (status === 'completed') return 'Completed';
  if (status === 'processing') return 'Processing';
  if (status === 'rejected' || status === 'failed' || status === 'cancelled') return 'Rejected';
  return 'Pending';
}

export const UpiWithdrawalSection: React.FC<UpiWithdrawalSectionProps> = ({
  profile,
  wallet,
  config,
  recentWithdrawals,
  hasTransactionPin,
  onOpenTransactionPassword,
  onRefreshData,
  onSuccessMessage,
  onErrorMessage,
  formatTxDateTime
}) => {
  const isPinConfigured = Boolean(hasTransactionPin ?? profile.hasPin);
  const storageKey = `razypay_saved_upi_v2_${profile.id}`;
  const minWithdrawInr = 200;
  const availableInr = wallet.availablePaise / 100;

  const loadInitialSavedUpi = (): SavedUpiDetails | null => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.upiId && parsed?.mobileNumber) {
          const appId: UpiAppId =
            UPI_APP_OPTIONS.some((a) => a.id === parsed.appId)
              ? parsed.appId
              : inferAppFromUpiId(parsed.upiId);
          const opt = UPI_APP_OPTIONS.find((a) => a.id === appId) || UPI_APP_OPTIONS[0];
          return {
            appId: opt.id,
            appName: opt.name,
            handle: opt.handle,
            mobileNumber: String(parsed.mobileNumber).replace(/\D/g, '').slice(0, 10),
            upiId: String(parsed.upiId).trim(),
            savedAt: parsed.savedAt || new Date().toISOString()
          };
        }
      }
    } catch {
      // ignore storage errors
    }

    const serverUpiWallet = (profile.savedWallets || []).find((w) => w.type === 'upi' && w.accountIdentifier);
    const fallbackUpi = (serverUpiWallet?.accountIdentifier || profile.upiId || '').trim();
    const fallbackMobile = String(serverUpiWallet?.mobileNumber || profile.mobile || '')
      .replace(/\D/g, '')
      .slice(-10);

    if (fallbackUpi && UPI_ID_REGEX.test(fallbackUpi) && INDIAN_MOBILE_REGEX.test(fallbackMobile)) {
      const appId =
        serverUpiWallet?.provider &&
        UPI_APP_OPTIONS.some((a) => a.id === serverUpiWallet.provider)
          ? (serverUpiWallet.provider as UpiAppId)
          : inferAppFromUpiId(fallbackUpi);
      const opt = UPI_APP_OPTIONS.find((a) => a.id === appId) || UPI_APP_OPTIONS[0];
      return {
        appId: opt.id,
        appName: opt.name,
        handle: opt.handle,
        mobileNumber: fallbackMobile,
        upiId: fallbackUpi,
        savedAt: serverUpiWallet?.createdAt || new Date().toISOString()
      };
    }
    return null;
  };

  const [savedUpi, setSavedUpi] = useState<SavedUpiDetails | null>(() => loadInitialSavedUpi());
  const [selectedAppId, setSelectedAppId] = useState<UpiAppId>(() => {
    const initial = loadInitialSavedUpi();
    return initial?.appId || 'paytm';
  });
  const [mobileNumber, setMobileNumber] = useState<string>(() => {
    const initial = loadInitialSavedUpi();
    return initial?.mobileNumber || String(profile.mobile || '').replace(/\D/g, '').slice(-10);
  });
  const [upiId, setUpiId] = useState<string>(() => {
    const initial = loadInitialSavedUpi();
    if (initial?.upiId) return initial.upiId;
    const cleanMob = String(profile.mobile || '').replace(/\D/g, '').slice(-10);
    return cleanMob.length === 10 ? `${cleanMob}@paytm` : '';
  });
  const [withdrawAmount, setWithdrawAmount] = useState<string>('');
  const [isEditingUpi, setIsEditingUpi] = useState<boolean>(() => !loadInitialSavedUpi());
  const [isSavingUpi, setIsSavingUpi] = useState<boolean>(false);
  const [transactionPassword, setTransactionPassword] = useState<string>('');
  const [showTxPassword, setShowTxPassword] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Confirmation Popup & Submission state
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false);
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState<boolean>(false);
  const [latestRequest, setLatestRequest] = useState<SellWithdrawRequest | null>(null);

  // Copy feedback
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);

  // Sync if user switches account
  useEffect(() => {
    const loaded = loadInitialSavedUpi();
    if (loaded) {
      setSavedUpi(loaded);
      setSelectedAppId(loaded.appId);
      setMobileNumber(loaded.mobileNumber);
      setUpiId(loaded.upiId);
      setIsEditingUpi(false);
    } else {
      setSavedUpi(null);
      setIsEditingUpi(true);
    }
  }, [profile.id]);

  // Keep latestRequest synced with live polling updates from recentWithdrawals
  const liveLatestRequest = useMemo(() => {
    if (!latestRequest) return null;
    return recentWithdrawals.find((w) => w.id === latestRequest.id) || latestRequest;
  }, [latestRequest, recentWithdrawals]);

  const selectedApp = useMemo(
    () => UPI_APP_OPTIONS.find((a) => a.id === selectedAppId) || UPI_APP_OPTIONS[0],
    [selectedAppId]
  );

  const handleSelectUpiApp = (app: UpiAppOption) => {
    setSelectedAppId(app.id);
    setFormError(null);
    setFormSuccess(null);

    const trimmedUpi = upiId.trim();
    const cleanMob = mobileNumber.replace(/\D/g, '').slice(0, 10);
    if (!trimmedUpi) {
      if (cleanMob) {
        setUpiId(`${cleanMob}${app.handle}`);
      }
    } else if (trimmedUpi.includes('@')) {
      const prefix = trimmedUpi.split('@')[0];
      if (prefix) {
        setUpiId(`${prefix}${app.handle}`);
      }
    } else {
      setUpiId(`${trimmedUpi}${app.handle}`);
    }
    setIsEditingUpi(true);
  };

  const handleMobileChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 10);
    setMobileNumber(digits);
    setFormError(null);
    // Keep UPI ID synced if it was empty or matched the previous mobile prefix + handle
    const currentPrefix = upiId.split('@')[0];
    if (!upiId || currentPrefix === mobileNumber) {
      setUpiId(digits ? `${digits}${selectedApp.handle}` : '');
    }
  };

  const handleSaveUpiDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanMobile = mobileNumber.replace(/\D/g, '').trim();
    const cleanUpi = upiId.trim().toLowerCase();

    if (!INDIAN_MOBILE_REGEX.test(cleanMobile)) {
      const msg = 'Please enter a valid 10-digit Indian mobile number (starting with 6–9).';
      setFormError(msg);
      onErrorMessage(msg);
      return;
    }

    if (!UPI_ID_REGEX.test(cleanUpi)) {
      const msg = `Please enter a valid UPI ID (example: username${selectedApp.handle}).`;
      setFormError(msg);
      onErrorMessage(msg);
      return;
    }

    if (!isPinConfigured) {
      const msg = 'Please set your 6-digit Transaction Password in Mine first.';
      setFormError(msg);
      onErrorMessage(msg);
      return;
    }

    const cleanedTxPin = transactionPassword.replace(/\D/g, '').trim();
    if (!/^\d{6}$/.test(cleanedTxPin)) {
      const msg = 'Please enter your 6-digit Transaction Password to save UPI details.';
      setFormError(msg);
      onErrorMessage(msg);
      return;
    }

    setIsSavingUpi(true);
    try {
      const nextSaved: SavedUpiDetails = {
        appId: selectedApp.id,
        appName: selectedApp.name,
        handle: selectedApp.handle,
        mobileNumber: cleanMobile,
        upiId: cleanUpi,
        savedAt: new Date().toISOString()
      };

      const walletEntry: RegisteredSettlementWallet = {
        id: `wal_upi_primary_${profile.id.slice(-6)}`,
        type: 'upi',
        title: `${selectedApp.name} UPI`,
        accountIdentifier: cleanUpi,
        holderName: profile.fullName || 'RAZY PAY User',
        mobileNumber: cleanMobile,
        provider: selectedApp.id,
        isDefault: true,
        createdAt: nextSaved.savedAt
      };

      await rushApi.saveWalletSettings({
        upiId: cleanUpi,
        upiHolderName: profile.fullName || 'RAZY PAY User',
        savedWallets: [walletEntry],
        transactionPin: cleanedTxPin
      });

      try {
        localStorage.setItem(storageKey, JSON.stringify(nextSaved));
      } catch {
        // ignore storage quota errors
      }

      setSavedUpi(nextSaved);
      setUpiId(cleanUpi);
      setMobileNumber(cleanMobile);
      setTransactionPassword('');
      setShowTxPassword(false);
      setIsEditingUpi(false);
      const msg = `${selectedApp.name} UPI details (${cleanUpi}) saved successfully!`;
      setFormSuccess(msg);
      onSuccessMessage(msg);
      onRefreshData();
    } catch (err: any) {
      const msg = err?.message || 'Failed to save UPI details. Please verify your Transaction Password.';
      setFormError(msg);
      onErrorMessage(msg);
    } finally {
      setIsSavingUpi(false);
    }
  };

  const handleConfirmWithdrawal = async () => {
    if (!savedUpi || isSubmittingWithdraw) return;
    const numericAmount = Number(withdrawAmount);
    if (!Number.isFinite(numericAmount) || numericAmount < minWithdrawInr) {
      setIsConfirmModalOpen(false);
      return;
    }

    setIsSubmittingWithdraw(true);
    setFormError(null);
    try {
      const res = await rushApi.createManualWithdrawal({
        amountInr: numericAmount,
        payoutMethod: 'upi',
        uidOrUpiId: savedUpi.upiId,
        accountHolderName: profile.fullName || 'RAZY PAY User'
      });

      if (res?.withdrawal) {
        setLatestRequest(res.withdrawal);
        syncWithdrawalToFirestore(res.withdrawal).catch(() => {});
      }

      setIsConfirmModalOpen(false);
      setWithdrawAmount('');
      const reqId = res?.withdrawal?.id || '';
      const successMsg = `Withdrawal request ${reqId} for ₹${numericAmount.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })} submitted to ${savedUpi.upiId}!`;
      setFormSuccess(successMsg);
      onSuccessMessage(successMsg);
      onRefreshData();
    } catch (err: any) {
      const errMsg = err?.message || 'Withdrawal request failed. Please try again.';
      setIsConfirmModalOpen(false);
      setFormError(errMsg);
      onErrorMessage(errMsg);
    } finally {
      setIsSubmittingWithdraw(false);
    }
  };

  const handleCopyId = (id: string) => {
    navigator.clipboard?.writeText(id).catch(() => {});
    setCopiedTxId(id);
    setTimeout(() => setCopiedTxId((prev) => (prev === id ? null : prev)), 1800);
  };

  const statusBadgeClasses = (status: DisplayStatus) => {
    switch (status) {
      case 'Completed':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'Processing':
        return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      case 'Rejected':
        return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
      default:
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    }
  };

  const renderStatusIcon = (status: DisplayStatus) => {
    switch (status) {
      case 'Completed':
        return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
      case 'Processing':
        return <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin" />;
      case 'Rejected':
        return <XCircle className="w-3.5 h-3.5 text-rose-400" />;
      default:
        return <Clock className="w-3.5 h-3.5 text-amber-400" />;
    }
  };

  const savedAppOption = useMemo(() => {
    if (!savedUpi) return null;
    return UPI_APP_OPTIONS.find((a) => a.id === savedUpi.appId) || UPI_APP_OPTIONS[0];
  }, [savedUpi]);

  const parsedWithdrawAmount = Number(withdrawAmount) || 0;

  return (
    <div className="space-y-4">
      {/* 1. FOUR SELECTABLE UPI APP CARDS IN A 2-COLUMN GRID */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
            1. Select UPI App
          </h4>
          <span className="text-[11px] font-semibold text-emerald-400">
            Selected: {selectedApp.name} ({selectedApp.handle})
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {UPI_APP_OPTIONS.map((app) => {
            const isSelected = selectedAppId === app.id;
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => handleSelectUpiApp(app)}
                className={`group relative bg-slate-900 rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer flex items-center gap-3 active:scale-[0.98] ${
                  isSelected
                    ? 'border-2 border-emerald-500 ring-2 ring-emerald-500/25 shadow-xl shadow-emerald-500/15 -translate-y-0.5'
                    : 'border border-slate-800 hover:border-emerald-500/50 shadow-lg hover:-translate-y-0.5'
                }`}
              >
                {/* Green Selection Checkmark Badge */}
                <span
                  className={`absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center transition-all duration-200 ${
                    isSelected
                      ? 'bg-emerald-500 text-slate-950 scale-100 opacity-100 shadow-sm shadow-emerald-500/40'
                      : 'bg-slate-800 text-transparent scale-75 opacity-0'
                  }`}
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>

                {renderAppLogo(app)}

                <div className="min-w-0 flex-1 pr-3">
                  <span className="font-black text-white text-sm block truncate leading-tight">
                    {app.name}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold block truncate mt-0.5 ${
                      isSelected ? 'text-emerald-400' : app.accentText
                    }`}
                  >
                    {app.handle}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. WITHDRAWAL DETAILS — DARK SLATE CARD MATCHING APP THEME */}
      <div className="bg-slate-900 text-slate-100 rounded-3xl p-5 sm:p-6 shadow-xl border border-slate-800 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-black text-base text-white tracking-tight">
                Withdrawal Details
              </h4>
              <p className="text-[11px] font-medium text-slate-400">
                Save verified UPI details &amp; withdraw instantly
              </p>
            </div>
          </div>

          {/* Available Balance strip hidden per user request */}
        </div>

        {/* Inline Validation Error / Success Alert */}
        {formError && (
          <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {formSuccess && !formError && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{formSuccess}</span>
          </div>
        )}

        {/* Saved UPI Account Details Summary Card (Visible after saving UPI details) */}
        {savedUpi && !isEditingUpi && savedAppOption && (
          <div className="p-4 rounded-2xl bg-slate-950/90 border border-emerald-500/40 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-black uppercase tracking-wider">
                  Saved UPI Account Details
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedAppId(savedUpi.appId);
                  setMobileNumber(savedUpi.mobileNumber);
                  setUpiId(savedUpi.upiId);
                  setTransactionPassword('');
                  setShowTxPassword(false);
                  setIsEditingUpi(true);
                  setFormError(null);
                  setFormSuccess(null);
                }}
                className="px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer active:scale-95"
              >
                <Edit3 className="w-3 h-3" />
                <span>Edit UPI</span>
              </button>
            </div>

            <div className="flex items-center gap-3 bg-slate-900 rounded-2xl p-3 border border-slate-800">
              {renderAppLogo(savedAppOption)}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-black text-white text-sm">{savedUpi.appName}</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-black uppercase tracking-wider">
                    Verified
                  </span>
                </div>
                <p className="font-mono text-xs font-bold text-slate-200 truncate">
                  UPI ID: {savedUpi.upiId}
                </p>
                <p className="font-mono text-[11px] font-semibold text-slate-400">
                  Mobile: +91 {savedUpi.mobileNumber}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* UPI Account Input Form (Visible initially or when Edit UPI is clicked) */}
        {(!savedUpi || isEditingUpi) && (
          <form onSubmit={handleSaveUpiDetails} className="space-y-4">
            {/* Mobile Number (10-digit Indian mobile number) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>Mobile Number</span>
                </label>
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 px-2 py-1 rounded-lg bg-slate-900 text-slate-300 font-mono font-bold text-xs border border-slate-700 pointer-events-none">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  value={mobileNumber}
                  onChange={(e) => handleMobileChange(e.target.value)}
                  placeholder="9876543210"
                  className="w-full pl-16 pr-10 py-3 rounded-2xl bg-slate-950 border border-slate-700/90 text-white font-mono font-semibold text-sm placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                />
                {INDIAN_MOBILE_REGEX.test(mobileNumber) && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 absolute right-3.5" />
                )}
              </div>
            </div>

            {/* UPI ID (example: username@upi) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                  <span>UPI ID</span>
                </label>
              </div>
              <div className="relative flex items-center">
                <input
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => {
                    setUpiId(e.target.value.replace(/\s+/g, ''));
                    setFormError(null);
                  }}
                  placeholder={`username${selectedApp.handle}`}
                  className="w-full pl-4 pr-10 py-3 rounded-2xl bg-slate-950 border border-slate-700/90 text-white font-mono font-semibold text-sm placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                />
                {UPI_ID_REGEX.test(upiId.trim()) ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 absolute right-3.5" />
                ) : upiId ? (
                  <button
                    type="button"
                    onClick={() => setUpiId('')}
                    className="absolute right-3 p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    title="Clear UPI ID"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : null}
              </div>
              {upiId && !upiId.includes('@') && (
                <button
                  type="button"
                  onClick={() => setUpiId(`${upiId.trim()}${selectedApp.handle}`)}
                  className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  Tap to append {selectedApp.handle} → {upiId.trim()}
                  {selectedApp.handle}
                </button>
              )}
            </div>

            {/* 6-Digit Transaction Password Verification */}
            {isPinConfigured ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    <span>Transaction Password</span>
                  </label>
                </div>
                <div className="relative flex items-center">
                  <input
                    type={showTxPassword ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    required
                    autoComplete="off"
                    value={transactionPassword}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setTransactionPassword(digits);
                      setFormError(null);
                    }}
                    placeholder="Enter 6-digit Transaction Password"
                    className="w-full pl-4 pr-11 py-3 rounded-2xl bg-slate-950 border border-slate-700/90 text-white font-mono font-semibold text-sm tracking-widest placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTxPassword((prev) => !prev)}
                    aria-label={showTxPassword ? 'Hide transaction password' : 'Show transaction password'}
                    className="absolute right-3 p-1 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    {showTxPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-200 leading-relaxed">
                    <span className="font-bold text-amber-300 block">Transaction Password Required</span>
                    Set your 6-digit Transaction Password in Mine before saving or changing UPI details.
                  </div>
                </div>
                {onOpenTransactionPassword && (
                  <button
                    type="button"
                    onClick={onOpenTransactionPassword}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs tracking-wide transition-all cursor-pointer active:scale-[0.98]"
                  >
                    Set Transaction Password
                  </button>
                )}
              </div>
            )}

            {/* Save UPI Details Button */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isSavingUpi || !isPinConfigured}
                className="flex-1 py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-xs sm:text-sm tracking-wide shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
              >
                {isSavingUpi ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving UPI Details...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-300" />
                    <span>Save UPI Details</span>
                  </>
                )}
              </button>

              {savedUpi && isEditingUpi && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAppId(savedUpi.appId);
                    setMobileNumber(savedUpi.mobileNumber);
                    setUpiId(savedUpi.upiId);
                    setTransactionPassword('');
                    setShowTxPassword(false);
                    setIsEditingUpi(false);
                    setFormError(null);
                  }}
                  className="py-3.5 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer transition-all"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}

        {/* Withdrawal Amount, Limits, Processing Fee & Withdraw Now section hidden per user request */}
      </div>

      {/* LATEST WITHDRAWAL REQUEST RECEIPT BANNER */}
      {liveLatestRequest && (
        <div className="bg-slate-900 text-slate-100 rounded-3xl p-5 shadow-xl border border-emerald-500/40 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              <h5 className="font-black text-sm text-white">
                Withdrawal Request Created
              </h5>
            </div>
            {(() => {
              const st = normalizeDisplayStatus(liveLatestRequest.status);
              return (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border ${statusBadgeClasses(
                    st
                  )}`}
                >
                  {renderStatusIcon(st)}
                  <span>{st}</span>
                </span>
              );
            })()}
          </div>

          <div className="grid grid-cols-2 gap-2.5 p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Request ID
              </span>
              <button
                type="button"
                onClick={() => handleCopyId(liveLatestRequest.id)}
                className="font-mono font-black text-white flex items-center gap-1 hover:text-emerald-400 cursor-pointer mt-0.5"
              >
                <span>{liveLatestRequest.id}</span>
                {copiedTxId === liveLatestRequest.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Amount
              </span>
              <span className="font-mono font-black text-emerald-400 text-sm block mt-0.5">
                ₹{(liveLatestRequest.netAmountPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="col-span-2 pt-1 border-t border-slate-800 flex items-center justify-between gap-2">
              <span className="text-slate-400 font-medium">UPI ID:</span>
              <span className="font-mono font-bold text-slate-200 truncate">
                {liveLatestRequest.destinationAccount?.upiId || liveLatestRequest.destinationUpiId}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Withdrawal History section hidden per user request */}

      {/* CONFIRMATION POPUP BEFORE WITHDRAWAL */}
      {isConfirmModalOpen && savedUpi && savedAppOption && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-slate-900 text-slate-100 rounded-3xl shadow-2xl border border-slate-800 overflow-hidden">
            <div className="px-5 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-black text-base text-white">
                    Confirm Withdrawal
                  </h4>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Please verify your UPI payout details
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingWithdraw}
                onClick={() => setIsConfirmModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Amount Highlight */}
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 block">
                  Withdrawal Amount
                </span>
                <span className="font-mono font-black text-3xl text-emerald-400 block mt-1">
                  ₹{parsedWithdrawAmount.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                  })}
                </span>
              </div>

              {/* Detail Rows */}
              <div className="rounded-2xl bg-slate-950 border border-slate-800 divide-y divide-slate-800/80 text-xs">
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium">UPI App</span>
                  <span className="font-bold text-white">{savedUpi.appName}</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium">Mobile Number</span>
                  <span className="font-mono font-bold text-white">+91 {savedUpi.mobileNumber}</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium">UPI ID</span>
                  <span className="font-mono font-bold text-emerald-400 truncate">{savedUpi.upiId}</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium">Fee</span>
                  <span className="font-mono font-bold text-emerald-400">₹0.00 (Free)</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium">Balance After Request</span>
                  <span className="font-mono font-bold text-white">
                    ₹{Math.max(0, availableInr - parsedWithdrawAmount).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                    })}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmittingWithdraw}
                  onClick={() => setIsConfirmModalOpen(false)}
                  className="py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmittingWithdraw}
                  onClick={handleConfirmWithdrawal}
                  className="py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-800 disabled:text-slate-400 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
                >
                  {isSubmittingWithdraw ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>Confirm Withdraw</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
