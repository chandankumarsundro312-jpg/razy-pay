import React, { useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  ArrowUpRight,
  History,
  Send,
  Gift,
  BookOpen,
  Headphones,
  ChevronRight,
  ChevronLeft,
  Shield,
  LogOut,
  Copy,
  Check,
  Lock,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  X,
  MessageCircle,
  Receipt,
  ExternalLink
} from 'lucide-react';
import {
  UserProfile,
  WalletBalances,
  BuyOrder,
  SellWithdrawRequest,
  LedgerEntry,
  ITokenTransferRecord,
  OrderRewardsStatus,
  TaskProgressStatus,
  DailyLoginStatus,
  ShareEarnSummary,
  RushPayPlatformConfig
} from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';
import { DmapayMineSubPage, DmapayTab } from './DmapayHomeTab';

interface DmapayMineTabProps {
  profile: UserProfile;
  wallet: WalletBalances;
  recentOrders: BuyOrder[];
  recentWithdrawals: SellWithdrawRequest[];
  recentLedger: LedgerEntry[];
  transfers: ITokenTransferRecord[];
  orderRewards?: OrderRewardsStatus;
  taskProgress?: TaskProgressStatus;
  dailyLogin?: DailyLoginStatus;
  shareEarn?: ShareEarnSummary;
  config: RushPayPlatformConfig;
  todayProfitPaise: number;
  rewardPercent: number;
  subPage: DmapayMineSubPage;
  onChangeSubPage: (page: DmapayMineSubPage) => void;
  onNavigateTab: (tab: DmapayTab, mineSubPage?: DmapayMineSubPage) => void;
  onRefreshData: () => Promise<void> | void;
  onOpenAdmin: () => void;
  onLogout: () => void;
  onShowToast: (msg: string) => void;
}

const formatInr = (paise: number) =>
  (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DmapayMineTab: React.FC<DmapayMineTabProps> = ({
  profile,
  wallet,
  recentOrders,
  recentWithdrawals,
  recentLedger,
  transfers,
  orderRewards,
  taskProgress,
  dailyLogin,
  shareEarn,
  config,
  todayProfitPaise,
  rewardPercent,
  subPage,
  onChangeSubPage,
  onNavigateTab,
  onRefreshData,
  onOpenAdmin,
  onLogout,
  onShowToast
}) => {
  const [copiedUid, setCopiedUid] = useState(false);

  // Sell / Withdrawal Create state
  const upiWallets = useMemo(() => {
    const list = (profile.savedWallets || []).filter((w) => w.type === 'upi');
    if (list.length === 0 && profile.upiId) {
      return [
        {
          id: `primary_${profile.id}`,
          type: 'upi' as const,
          title: 'Primary UPI',
          accountIdentifier: profile.upiId,
          holderName: profile.upiHolderName || profile.fullName,
          isDefault: true,
          createdAt: profile.createdAt
        }
      ];
    }
    return list;
  }, [profile]);

  const [sellAmount, setSellAmount] = useState('');
  const [selectedUpiId, setSelectedUpiId] = useState<string>(
    upiWallets.find((w) => w.isDefault)?.accountIdentifier || upiWallets[0]?.accountIdentifier || ''
  );
  const [sellStep, setSellStep] = useState<'form' | 'confirm'>('form');
  const [sellPin, setSellPin] = useState('');
  const [sellLoading, setSellLoading] = useState(false);
  const [sellError, setSellError] = useState<string | null>(null);

  useEffect(() => {
    if (upiWallets.length > 0 && !upiWallets.some((w) => w.accountIdentifier === selectedUpiId)) {
      setSelectedUpiId(
        upiWallets.find((w) => w.isDefault)?.accountIdentifier || upiWallets[0]?.accountIdentifier || ''
      );
    }
  }, [upiWallets, selectedUpiId]);

  // Buy Receipt Modal state
  const [selectedBuyReceipt, setSelectedBuyReceipt] = useState<BuyOrder | null>(null);

  // Event Center claiming state
  const [claimingId, setClaimingId] = useState<string | null>(null);

  // Security / PIN / Password state
  const [newPin, setNewPin] = useState('');
  const [oldPin, setOldPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [secMsg, setSecMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [avatarImgFailed, setAvatarImgFailed] = useState(false);

  const isAdmin = profile.role === 'admin' || profile.role === 'superadmin';
  const minSellInr = Math.max(200, Number(config?.minWithdrawInr ?? 200));
  const maxSellInr = Number(config?.maxWithdrawInr ?? 100000);

  const copyUid = async () => {
    try {
      await navigator.clipboard.writeText(profile.id);
      setCopiedUid(true);
      onShowToast('User ID copied');
      setTimeout(() => setCopiedUid(false), 1800);
    } catch {
      // ignore
    }
  };

  // --- HANDLERS ---

  const handleConfirmSell = async (e: React.FormEvent) => {
    e.preventDefault();
    setSellError(null);
    const amt = Number(sellAmount);
    const activeUpi =
      upiWallets.find((w) => w.accountIdentifier === selectedUpiId) || upiWallets[0];

    if (!activeUpi) {
      setSellError('Please link a UPI ID in the UPI tab before selling.');
      return;
    }
    if (!Number.isFinite(amt) || amt < minSellInr || amt > maxSellInr) {
      setSellError(`Sell amount must be between ₹${minSellInr} and ₹${maxSellInr.toLocaleString('en-IN')}.`);
      return;
    }
    if (wallet.availablePaise < Math.round(amt * 100)) {
      setSellError('Insufficient available IToken balance.');
      return;
    }

    setSellLoading(true);
    try {
      if (profile.hasPin) {
        if (sellPin.trim().length < 6) {
          setSellError('Please enter your 6-digit Transaction Password.');
          setSellLoading(false);
          return;
        }
        await rushApi.createWithdrawal({
          unitsToSell: amt,
          payoutMethod: 'upi',
          destinationAccount: {
            upiId: activeUpi.accountIdentifier,
            accountHolderName: activeUpi.holderName || profile.fullName
          },
          pin: sellPin.trim()
        });
      } else {
        await rushApi.createQuickWithdrawalRequest({
          amountInr: amt,
          payoutMethod: 'upi',
          destinationAccount: {
            upiId: activeUpi.accountIdentifier,
            accountHolderName: activeUpi.holderName || profile.fullName
          }
        });
      }

      await onRefreshData();
      setSellAmount('');
      setSellPin('');
      setSellStep('form');
      onShowToast('Sell withdrawal request submitted! Status: Pending.');
      onChangeSubPage('sell_history');
    } catch (err: any) {
      setSellError(err?.message || 'Sell request failed.');
    } finally {
      setSellLoading(false);
    }
  };

  const handleClaimEvent = async (
    key: string,
    fn: () => Promise<{ message?: string }>
  ) => {
    setClaimingId(key);
    try {
      const res = await fn();
      await onRefreshData();
      onShowToast(res?.message || 'Reward claimed!');
    } catch (err: any) {
      onShowToast(err?.message || 'Not eligible to claim yet');
    } finally {
      setClaimingId(null);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    if (newPin.length !== 6) {
      setSecMsg({ type: 'err', text: 'Transaction Password must be exactly 6 digits.' });
      return;
    }
    setPinSaving(true);
    try {
      const res = await rushApi.setPin(newPin, profile.hasPin ? oldPin : undefined);
      await onRefreshData();
      setNewPin('');
      setOldPin('');
      setSecMsg({ type: 'ok', text: res.message || 'Transaction Password saved.' });
    } catch (err: any) {
      setSecMsg({ type: 'err', text: err?.message || 'Failed to update PIN.' });
    } finally {
      setPinSaving(false);
    }
  };

  const handleChangePwd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    if (newPwd.length < 4) {
      setSecMsg({ type: 'err', text: 'New password must be at least 4 characters.' });
      return;
    }
    setPwdSaving(true);
    try {
      const res = await rushApi.changePassword(currPwd, newPwd);
      setCurrPwd('');
      setNewPwd('');
      setSecMsg({ type: 'ok', text: res.message || 'Login password updated.' });
    } catch (err: any) {
      setSecMsg({ type: 'err', text: err?.message || 'Failed to update password.' });
    } finally {
      setPwdSaving(false);
    }
  };

  // --- SUB-PAGE HEADER WRAPPER ---
  const SubPageHeader = ({ title, right }: { title: string; right?: React.ReactNode }) => (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E8ECF2] px-4 h-14 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={() => {
            setSellStep('form');
            setSellError(null);
            onChangeSubPage(null);
          }}
          className="w-9 h-9 rounded-xl bg-[#F5F6FA] hover:bg-[#E8ECF2] text-[#172033] flex items-center justify-center cursor-pointer shrink-0"
          aria-label="Back"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="font-display font-extrabold text-base text-[#172033] truncate">{title}</h1>
      </div>
      {right}
    </header>
  );

  // =========================================================================
  // SUB-PAGE 1: ITOKEN WALLET
  // =========================================================================
  if (subPage === 'itoken') {
    return (
      <div className="space-y-4">
        <SubPageHeader title="IToken Wallet" />
        <div className="max-w-2xl mx-auto px-4 space-y-4">
          <div className="dma-gradient rounded-2xl p-5 text-white space-y-4 shadow-sm">
            <div>
              <div className="text-xs font-semibold text-white/80">Available IToken Balance</div>
              <div className="font-display font-extrabold font-mono-num text-3xl mt-1">
                ₹{formatInr(wallet.availablePaise)}
              </div>
              <div className="text-xs text-white/80 mt-0.5">1 IToken = ₹1.00 INR</div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/20 text-xs">
              <div>
                <div className="text-white/75">In Review</div>
                <div className="font-mono-num font-bold mt-0.5">₹{formatInr(wallet.inReviewPaise)}</div>
              </div>
              <div>
                <div className="text-white/75">Deposited</div>
                <div className="font-mono-num font-bold mt-0.5">₹{formatInr(wallet.totalDepositedPaise)}</div>
              </div>
              <div>
                <div className="text-white/75">Withdrawn</div>
                <div className="font-mono-num font-bold mt-0.5">₹{formatInr(wallet.totalWithdrawnPaise)}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateTab('buy')}
              className="min-h-[44px] rounded-xl bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
            >
              Buy IToken
            </button>
            <button
              type="button"
              onClick={() => onChangeSubPage('sell_create')}
              className="min-h-[44px] rounded-xl bg-white border border-[#1689DC] text-[#1689DC] font-bold text-xs cursor-pointer"
            >
              Sell / Withdraw
            </button>
          </div>

          <section className="dma-card rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8ECF2] font-display font-bold text-sm text-[#172033]">
              Ledger History ({recentLedger.length})
            </div>
            <div className="divide-y divide-[#F1F4F9]">
              {recentLedger.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#9299A5]">No ledger entries yet.</div>
              ) : (
                recentLedger.slice(0, 30).map((entry) => (
                  <div key={entry.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#172033] truncate">{entry.description}</div>
                      <div className="text-[11px] text-[#9299A5] font-mono-num mt-0.5">
                        {entry.referenceId} • {new Date(entry.createdAt).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div
                      className={`font-mono-num font-extrabold text-sm shrink-0 ${
                        entry.amountPaise >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {entry.amountPaise >= 0 ? '+' : ''}₹{formatInr(entry.amountPaise)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 2: TODAY PROFIT
  // =========================================================================
  if (subPage === 'today_profit') {
    const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const profitEntries = recentLedger.filter((l) => l.amountPaise > 0 && l.entryType !== 'ITOKEN_TRANSFER_IN');
    const todayEntries = profitEntries.filter(
      (l) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(l.createdAt)) === todayKey
    );

    return (
      <div className="space-y-4">
        <SubPageHeader title="Today Profit" />
        <div className="max-w-2xl mx-auto px-4 space-y-4">
          <div className="dma-card rounded-2xl p-5 grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold text-[#9299A5]">Today&apos;s Verified Profit</div>
              <div className="font-display font-extrabold font-mono-num text-2xl text-[#1689DC] mt-1">
                ₹{formatInr(todayProfitPaise)}
              </div>
            </div>
            <div className="border-l border-[#E8ECF2] pl-4">
              <div className="text-xs font-semibold text-[#9299A5]">Total All-Time Profit</div>
              <div className="font-display font-extrabold font-mono-num text-2xl text-emerald-600 mt-1">
                ₹{formatInr(wallet.totalEarnedPaise)}
              </div>
            </div>
          </div>

          <section className="dma-card rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8ECF2] font-display font-bold text-sm text-[#172033]">
              Today&apos;s Verified Earnings ({todayEntries.length})
            </div>
            <div className="divide-y divide-[#F1F4F9]">
              {todayEntries.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#9299A5]">
                  No verified profit entries recorded today yet. Complete a Buy order or earn Team Commissions.
                </div>
              ) : (
                todayEntries.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#172033] truncate">{item.description}</div>
                      <div className="text-[11px] text-[#9299A5]">
                        {new Date(item.createdAt).toLocaleTimeString('en-IN')}
                      </div>
                    </div>
                    <span className="font-mono-num font-extrabold text-sm text-emerald-600 shrink-0">
                      +₹{formatInr(item.amountPaise)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 4A: SELL / WITHDRAWAL INTERFACE
  // =========================================================================
  if (subPage === 'sell_create') {
    const numAmt = Number(sellAmount) || 0;
    const activeUpi =
      upiWallets.find((w) => w.accountIdentifier === selectedUpiId) || upiWallets[0];

    return (
      <div className="space-y-4">
        <SubPageHeader
          title="Sell IToken / Withdraw"
          right={
            <button
              type="button"
              onClick={() => onChangeSubPage('sell_history')}
              className="text-xs font-bold text-[#1689DC] cursor-pointer"
            >
              History
            </button>
          }
        />

        <div className="max-w-2xl mx-auto px-4 space-y-4">
          <div className="dma-card rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#9299A5]">Available IToken</div>
              <div className="font-mono-num font-extrabold text-2xl text-[#172033] mt-0.5">
                ₹{formatInr(wallet.availablePaise)}
              </div>
            </div>
            <div className="text-right text-[11px] text-[#9299A5]">
              <div>Min: ₹{minSellInr}</div>
              <div>Max: ₹{maxSellInr.toLocaleString('en-IN')}</div>
            </div>
          </div>

          {upiWallets.length === 0 ? (
            <div className="dma-card rounded-2xl p-6 text-center space-y-3">
              <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
              <div className="font-display font-bold text-base text-[#172033]">
                Link a UPI Account First
              </div>
              <p className="text-xs text-[#9299A5]">
                To sell IToken and withdraw INR, please link your active UPI ID in the UPI section.
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('upi')}
                className="min-h-[44px] px-5 rounded-xl bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
              >
                Go to UPI Management
              </button>
            </div>
          ) : sellStep === 'form' ? (
            <div className="dma-card rounded-2xl p-5 space-y-4">
              {sellError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{sellError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">Enter Sell Amount (₹)</label>
                <input
                  type="number"
                  min={minSellInr}
                  max={maxSellInr}
                  value={sellAmount}
                  onChange={(e) => setSellAmount(e.target.value)}
                  placeholder={`₹${minSellInr} – ₹${maxSellInr.toLocaleString('en-IN')}`}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] font-mono-num text-base font-bold text-[#172033] focus:outline-none"
                />
                <div className="flex flex-wrap gap-2 pt-1">
                  {[200, 500, 1000, 5000, 10000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSellAmount(String(preset))}
                      className="px-3 py-1.5 rounded-lg bg-[#F5F6FA] hover:bg-[#EBF5FD] text-xs font-mono-num font-bold text-[#172033] cursor-pointer"
                    >
                      ₹{preset.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">Select Linked UPI Account</label>
                <div className="space-y-2">
                  {upiWallets.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setSelectedUpiId(w.accountIdentifier)}
                      className={`w-full p-3 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                        activeUpi?.accountIdentifier === w.accountIdentifier
                          ? 'bg-[#EBF5FD] border-[#1689DC]'
                          : 'bg-[#F5F6FA] border-[#E8ECF2]'
                      }`}
                    >
                      <div>
                        <div className="font-mono-num font-bold text-xs text-[#172033]">
                          {w.accountIdentifier}
                        </div>
                        <div className="text-[11px] text-[#9299A5]">{w.holderName}</div>
                      </div>
                      {activeUpi?.accountIdentifier === w.accountIdentifier && (
                        <CheckCircle2 className="w-4 h-4 text-[#1689DC]" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {numAmt >= minSellInr && (
                <div className="rounded-xl bg-[#F5F6FA] p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#9299A5]">Sell Amount</span>
                    <span className="font-mono-num font-bold text-[#172033]">
                      ₹{numAmt.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9299A5]">Destination UPI</span>
                    <span className="font-mono-num font-bold text-[#172033]">
                      {activeUpi?.accountIdentifier}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setSellError(null);
                  if (!Number.isFinite(numAmt) || numAmt < minSellInr || numAmt > maxSellInr) {
                    setSellError(
                      `Enter a valid amount between ₹${minSellInr} and ₹${maxSellInr.toLocaleString('en-IN')}.`
                    );
                    return;
                  }
                  if (wallet.availablePaise < Math.round(numAmt * 100)) {
                    setSellError('Insufficient available IToken balance.');
                    return;
                  }
                  setSellStep('confirm');
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm cursor-pointer"
              >
                Review &amp; Confirm Sell
              </button>
            </div>
          ) : (
            <form onSubmit={handleConfirmSell} className="dma-card rounded-2xl p-5 space-y-4">
              <div className="text-sm font-display font-bold text-[#172033]">
                Confirm Withdrawal Summary
              </div>

              {sellError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {sellError}
                </div>
              )}

              <div className="rounded-xl bg-[#F5F6FA] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">IToken to Sell</span>
                  <span className="font-mono-num font-extrabold text-[#172033]">
                    ₹{numAmt.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Payout UPI ID</span>
                  <span className="font-mono-num font-bold text-[#1689DC]">
                    {activeUpi?.accountIdentifier}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Account Holder</span>
                  <span className="font-bold text-[#172033]">{activeUpi?.holderName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Initial Status</span>
                  <span className="font-bold text-[#1689DC]">Pending Server Review</span>
                </div>
              </div>

              {profile.hasPin && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#172033] block">
                    6-Digit Transaction Password
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={sellPin}
                    onChange={(e) => setSellPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit PIN"
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] font-mono-num text-sm tracking-widest focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSellStep('form')}
                  className="min-h-[46px] rounded-xl bg-[#F5F6FA] text-[#172033] font-bold text-xs cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={sellLoading}
                  className="min-h-[46px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {sellLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                  <span>{sellLoading ? 'Submitting...' : 'Confirm Sell'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 4B: UPI SELL HISTORY
  // =========================================================================
  if (subPage === 'sell_history') {
    return (
      <div className="space-y-4">
        <SubPageHeader
          title="UPI Sell History"
          right={
            <button
              type="button"
              onClick={() => onChangeSubPage('sell_create')}
              className="min-h-[34px] px-3 rounded-lg bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
            >
              + Sell Now
            </button>
          }
        />
        <div className="max-w-2xl mx-auto px-4 space-y-3">
          {recentWithdrawals.length === 0 ? (
            <div className="dma-card rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#172033]">No sell / withdrawal requests yet</p>
              <p className="text-xs text-[#9299A5]">
                Tap Sell Now to withdraw your available IToken balance to your linked UPI.
              </p>
            </div>
          ) : (
            recentWithdrawals.map((wd) => {
              const statusLabel =
                wd.status === 'processing'
                  ? 'Approved / Processing'
                  : wd.status === 'completed'
                  ? 'Completed'
                  : wd.status === 'rejected' || wd.status === 'failed'
                  ? 'Rejected'
                  : 'Pending';
              const badgeCls =
                wd.status === 'completed'
                  ? 'bg-emerald-50 text-emerald-700'
                  : wd.status === 'rejected' || wd.status === 'failed'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-[#EBF5FD] text-[#087ACB]';

              return (
                <div key={wd.id} className="dma-card rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num font-bold text-xs text-[#172033]">{wd.id}</span>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${badgeCls}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-[#9299A5]">
                      UPI: <span className="font-mono-num text-[#172033]">{wd.destinationAccount?.upiId || wd.destinationUpiId || 'N/A'}</span>
                    </div>
                    <div className="font-mono-num font-extrabold text-base text-[#172033]">
                      ₹{formatInr(wd.netAmountPaise)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#9299A5]">
                    <span>{new Date(wd.createdAt).toLocaleString('en-IN')}</span>
                    {wd.payoutProviderRef && (
                      <span className="font-mono-num text-[#1689DC]">Ref: {wd.payoutProviderRef}</span>
                    )}
                  </div>
                  {wd.adminReason && (
                    <div className="text-[11px] text-rose-600 bg-rose-50 px-2.5 py-1.5 rounded-lg">
                      Note: {wd.adminReason}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 5: BUY HISTORY (WITH RECEIPT VIEWER)
  // =========================================================================
  if (subPage === 'buy_history') {
    return (
      <div className="space-y-4">
        <SubPageHeader title="Buy History" />
        <div className="max-w-2xl mx-auto px-4 space-y-3">
          {recentOrders.length === 0 ? (
            <div className="dma-card rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#172033]">No Buy orders yet</p>
              <p className="text-xs text-[#9299A5]">
                Explore available UPI &amp; USDT orders in the Buy marketplace.
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('buy')}
                className="mt-2 min-h-[40px] px-4 rounded-xl bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
              >
                Go to Buy Page
              </button>
            </div>
          ) : (
            recentOrders.map((order) => (
              <div key={order.id} className="dma-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num font-bold text-xs text-[#172033]">{order.id}</span>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${
                      order.status === 'approved'
                        ? 'bg-emerald-50 text-emerald-700'
                        : order.status === 'failed' || order.status === 'rejected'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-[#EBF5FD] text-[#087ACB]'
                    }`}
                  >
                    {order.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-[#9299A5]">Price</div>
                    <div className="font-mono-num font-bold text-[#172033]">
                      ₹{formatInr(order.inrAmountPaise)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#9299A5]">Reward</div>
                    <div className="font-mono-num font-bold text-emerald-600">
                      +₹{formatInr(Math.max(0, order.netAmountPaise - order.inrAmountPaise))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#9299A5]">Total IToken</div>
                    <div className="font-mono-num font-extrabold text-[#1689DC]">
                      {formatInr(order.netAmountPaise)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#F1F4F9] text-[11px] text-[#9299A5]">
                  <span>{new Date(order.createdAt).toLocaleString('en-IN')}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedBuyReceipt(order)}
                    className="font-bold text-[#1689DC] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>Receipt</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Receipt Modal */}
        {selectedBuyReceipt && (
          <div className="fixed inset-0 z-50 bg-[#172033]/55 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white rounded-3xl border border-[#E8ECF2] p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-[#172033]">DMAPAY Receipt</h3>
                <button
                  type="button"
                  onClick={() => setSelectedBuyReceipt(null)}
                  className="w-8 h-8 rounded-lg bg-[#F5F6FA] text-[#9299A5] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="rounded-2xl bg-[#F5F6FA] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Order ID</span>
                  <span className="font-mono-num font-bold text-[#172033]">{selectedBuyReceipt.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Date</span>
                  <span className="text-[#172033]">{new Date(selectedBuyReceipt.createdAt).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Price Paid</span>
                  <span className="font-mono-num font-bold text-[#172033]">₹{formatInr(selectedBuyReceipt.inrAmountPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Total IToken</span>
                  <span className="font-mono-num font-extrabold text-[#1689DC]">{formatInr(selectedBuyReceipt.netAmountPaise)}</span>
                </div>
                {selectedBuyReceipt.utrNumber && (
                  <div className="flex justify-between">
                    <span className="text-[#9299A5]">UTR / Ref</span>
                    <span className="font-mono-num font-bold text-[#172033]">{selectedBuyReceipt.utrNumber}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#9299A5]">Status</span>
                  <span className="font-bold uppercase text-[#1689DC]">{selectedBuyReceipt.status.replace('_', ' ')}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBuyReceipt(null)}
                className="w-full min-h-[42px] rounded-xl bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
              >
                Close Receipt
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 6: TRANSFER ITOKEN HISTORY & FORM
  // =========================================================================
  if (subPage === 'transfer_history') {
    return (
      <div className="space-y-4">
        <SubPageHeader title="Transfer IToken History" />
        <div className="max-w-2xl mx-auto px-4 space-y-4">
          <section className="dma-card rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8ECF2] font-display font-bold text-sm text-[#172033]">
              Transfer History ({transfers.length})
            </div>
            <div className="divide-y divide-[#F1F4F9]">
              {transfers.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#9299A5]">
                  No IToken transfers yet.
                </div>
              ) : (
                transfers.map((trf) => {
                  const isSent = trf.senderUserId === profile.id;
                  return (
                    <div key={trf.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#172033] truncate">
                          {isSent ? `To ${trf.recipientName}` : `From ${trf.senderName}`}
                        </div>
                        <div className="text-[11px] text-[#9299A5] font-mono-num mt-0.5">
                          {trf.id} • {new Date(trf.createdAt).toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div
                        className={`font-mono-num font-extrabold text-sm shrink-0 ${
                          isSent ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {isSent ? '-' : '+'}₹{formatInr(trf.amountPaise)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 7: EVENT CENTER
  // =========================================================================
  if (subPage === 'event_center') {
    return (
      <div className="space-y-4">
        <SubPageHeader title="Event Center" />
        <div className="max-w-2xl mx-auto px-4 space-y-3.5">
          {/* Daily Login Check-in */}
          {dailyLogin && (
            <div className="dma-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display font-bold text-sm text-[#172033]">
                    Daily Check-In ({dailyLogin.monthLabel})
                  </h2>
                  <p className="text-xs text-[#9299A5]">
                    Earn ₹{dailyLogin.dailyRewardInr}/day after completing {dailyLogin.requiredOrdersPerDay} verified order today
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!dailyLogin.todayEligible || dailyLogin.todayClaimed || claimingId === 'daily'}
                  onClick={() => handleClaimEvent('daily', () => rushApi.claimDailyLogin())}
                  className="min-h-[38px] px-4 rounded-xl bg-[#1689DC] text-white font-bold text-xs disabled:opacity-45 cursor-pointer shrink-0"
                >
                  {dailyLogin.todayClaimed ? 'Claimed' : 'Claim'}
                </button>
              </div>
              <div className="text-xs text-[#5B6474]">
                Claimed this month: <strong>{dailyLogin.claimedDaysThisMonth} days</strong> • Earned:{' '}
                <strong className="font-mono-num text-[#1689DC]">₹{dailyLogin.totalEarnedThisMonthInr}</strong>
              </div>
            </div>
          )}

          {/* Order Milestones */}
          {orderRewards && (
            <div className="dma-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-sm text-[#172033]">
                  Order Milestones ({orderRewards.completedOrdersCount} verified)
                </h2>
                <span className="font-mono-num text-xs font-bold text-[#1689DC]">
                  Claimed ₹{orderRewards.totalClaimedInr}
                </span>
              </div>
              <div className="space-y-2">
                {orderRewards.milestones.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl bg-[#F5F6FA] px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="text-xs">
                      <div className="font-bold text-[#172033]">
                        Complete {m.targetOrders} Verified Orders
                      </div>
                      <div className="text-[#1689DC] font-mono-num font-bold">
                        Reward: ₹{m.rewardInr}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!m.unlocked || m.claimed || claimingId === m.id}
                      onClick={() =>
                        handleClaimEvent(m.id, () => rushApi.claimOrderMilestoneReward(m.id))
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-[#1689DC] text-white font-bold text-xs disabled:opacity-45 cursor-pointer"
                    >
                      {m.claimed ? 'Claimed' : m.unlocked ? 'Claim' : `${m.progressPercent}%`}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7-Day Task Progress */}
          {taskProgress && (
            <div className="dma-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-sm text-[#172033]">
                  {taskProgress.title}
                </h2>
                <span className="text-xs font-bold text-[#1689DC]">
                  {taskProgress.completedDays}/{taskProgress.requiredDays} days
                </span>
              </div>
              <p className="text-xs text-[#9299A5]">
                Today: {taskProgress.todayOrdersCompleted}/{taskProgress.requiredOrdersPerDay} verified orders • ₹{taskProgress.dailyRewardInr}/day
              </p>
            </div>
          )}

          {/* Share & Earn Overview */}
          {shareEarn && (
            <div className="dma-card rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-sm text-[#172033]">Share &amp; Earn</h2>
                <p className="text-xs text-[#9299A5]">
                  Verified Shares: {shareEarn.totalVerifiedShares} • Earned: ₹{shareEarn.totalEarnedInr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('team')}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#EBF5FD] text-[#087ACB] font-bold text-xs cursor-pointer"
              >
                Invite Link
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 8: TUTORIAL
  // =========================================================================
  if (subPage === 'tutorial') {
    const guides = [
      {
        title: '1. How to Buy IToken',
        body: `Open the Buy tab, choose UPI (INR Payment Gateway) or USDT, pick an order between ₹200 and ₹1,00,000, and complete INR payment inside the official Payment Gateway checkout. Once verified on the server, principal + ${rewardPercent}% commission credits automatically.`
      },
      {
        title: '2. How to Link Your UPI Account',
        body: 'Open the UPI tab, tap Link New UPI, enter your active VPA (e.g. name@ybl) and bank-registered name. If you ever change your UPI ID, update it right away before selling.'
      },
      {
        title: '3. How to Sell & Withdraw INR',
        body: 'Go to Home → Sell Faster or Mine → UPI Sell History → Sell Now. Enter an amount within your available IToken balance, pick your linked UPI ID, and confirm. Track Pending, Approved, and Completed statuses in real time.'
      },
      {
        title: '4. How 3-Level Team Commissions Work',
        body: 'Share your personal invitation link or QR code from the Team tab. Whenever your Level 1 (0.3%), Level 2 (0.2%), or Level 3 (0.1%) members complete verified Buy orders, commission credits directly to your wallet ledger.'
      }
    ];

    return (
      <div className="space-y-4">
        <SubPageHeader title="DMAPAY Tutorial" />
        <div className="max-w-2xl mx-auto px-4 space-y-3">
          {guides.map((g) => (
            <div key={g.title} className="dma-card rounded-2xl p-4 space-y-1.5">
              <h2 className="font-display font-bold text-sm text-[#172033]">{g.title}</h2>
              <p className="text-xs text-[#5B6474] leading-relaxed">{g.body}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE 9: OFFICIAL SERVICE
  // =========================================================================
  if (subPage === 'official_service') {
    return (
      <div className="space-y-4">
        <SubPageHeader title="Official Service" />
        <div className="max-w-2xl mx-auto px-4 space-y-3.5">
          <div className="dma-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center">
                <Headphones className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-[#172033]">
                  DMAPAY Official Support
                </h2>
                <p className="text-xs text-[#9299A5]">
                  Use the floating headset icon on any page for live in-app chat.
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('dmapay:open-support'))}
                className="w-full min-h-[46px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Headphones className="w-4 h-4" />
                <span>Start Live Customer Support Chat</span>
              </button>

              <div className="rounded-xl bg-[#F5F6FA] border border-[#E8ECF2] p-3.5 space-y-2">
                <div className="font-display font-bold text-sm text-[#172033]">
                  DmaPay Online Service
                </div>
                <a
                  href="https://t.me/DAM667_BOT"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#EBF5FD] border border-[#E2E8F0] hover:border-[#1689DC]/40 text-[#1689DC] font-bold text-xs flex items-center justify-between transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <MessageCircle className="w-4 h-4" />
                    <span>TG - Subscription Channel</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="rounded-xl bg-[#F5F6FA] border border-[#E8ECF2] p-3.5 space-y-2">
                <div className="font-display font-bold text-sm text-[#172033]">
                  Personal Customer Service
                </div>
                <a
                  href="https://t.me/DAM667_BOT"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#EBF5FD] border border-[#E2E8F0] hover:border-[#1689DC]/40 text-[#1689DC] font-bold text-xs flex items-center justify-between transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <MessageCircle className="w-4 h-4" />
                    <span>TG - VIP Service</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-PAGE: ACCOUNT SECURITY (TRANSACTION PIN + LOGIN PASSWORD)
  // =========================================================================
  if (subPage === 'security') {
    return (
      <div className="space-y-4">
        <SubPageHeader title="Account Security" />
        <div className="max-w-2xl mx-auto px-4 space-y-4">
          {secMsg && (
            <div
              className={`p-3.5 rounded-xl text-xs font-semibold ${
                secMsg.type === 'ok'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border border-rose-200 text-rose-700'
              }`}
            >
              {secMsg.text}
            </div>
          )}

          <form onSubmit={handleSavePin} className="dma-card rounded-2xl p-5 space-y-3.5">
            <h2 className="font-display font-bold text-sm text-[#172033]">
              {profile.hasPin ? 'Update 6-Digit Transaction Password' : 'Set 6-Digit Transaction Password'}
            </h2>
            {profile.hasPin && (
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={oldPin}
                onChange={(e) => setOldPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Current 6-digit PIN"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] border border-[#E2E8F0] font-mono-num text-sm"
              />
            )}
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="New 6-digit PIN"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] border border-[#E2E8F0] font-mono-num text-sm"
            />
            <button
              type="submit"
              disabled={pinSaving}
              className="w-full min-h-[44px] rounded-xl bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
            >
              {pinSaving ? 'Saving...' : 'Save Transaction Password'}
            </button>
          </form>

          <form onSubmit={handleChangePwd} className="dma-card rounded-2xl p-5 space-y-3.5">
            <h2 className="font-display font-bold text-sm text-[#172033]">Change Login Password</h2>
            <input
              type="password"
              required
              value={currPwd}
              onChange={(e) => setCurrPwd(e.target.value)}
              placeholder="Current Password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] border border-[#E2E8F0] text-sm"
            />
            <input
              type="password"
              required
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="New Password (min 4 chars)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6FA] border border-[#E2E8F0] text-sm"
            />
            <button
              type="submit"
              disabled={pwdSaving}
              className="w-full min-h-[44px] rounded-xl bg-[#172033] text-white font-bold text-xs cursor-pointer"
            >
              {pwdSaving ? 'Updating...' : 'Update Login Password'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MAIN MINE DASHBOARD (PROFILE HEADER + ALL 9 REQUIRED MENU ITEMS)
  // =========================================================================
  const menuItems: Array<{
    id: DmapayMineSubPage;
    label: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
    badge?: string;
  }> = [
    {
      id: 'itoken',
      label: 'IToken',
      subtitle: `Available ₹${formatInr(wallet.availablePaise)}`,
      icon: Wallet
    },
    {
      id: 'today_profit',
      label: 'Today Profit',
      subtitle: `₹${formatInr(todayProfitPaise)} verified today`,
      icon: TrendingUp
    },
    {
      id: 'sell_history',
      label: 'UPI Sell History',
      subtitle: `${recentWithdrawals.length} withdrawal records`,
      icon: ArrowUpRight
    },
    {
      id: 'buy_history',
      label: 'Buy History',
      subtitle: `${recentOrders.length} buy order records`,
      icon: History
    },
    {
      id: 'transfer_history',
      label: 'Transfer IToken History',
      subtitle: `${transfers.length} transfers`,
      icon: Send
    },
    {
      id: 'event_center',
      label: 'Event Center',
      subtitle: 'Daily Login, Milestones & Rewards',
      icon: Gift
    },
    {
      id: 'tutorial',
      label: 'Tutorial',
      subtitle: 'Step-by-step DMAPAY guide',
      icon: BookOpen
    },
    {
      id: 'official_service',
      label: 'Official Service',
      subtitle: 'Customer support & official links',
      icon: Headphones
    }
  ];

  return (
    <div className="space-y-4">
      {/* Blue Profile Header */}
      <section className="dma-gradient text-white px-4 pt-6 pb-7 rounded-b-3xl shadow-sm">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-full bg-white ring-2 ring-white/60 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
              {!avatarImgFailed ? (
                <img
                  src="/assets/aistudio/male_cartoon_avatar.jpg"
                  alt={profile.fullName || 'Profile Avatar'}
                  onError={() => setAvatarImgFailed(true)}
                  className="w-full h-full object-cover scale-115"
                />
              ) : (
                <svg viewBox="0 0 64 64" className="w-full h-full bg-[#EBF5FD]" aria-hidden="true">
                  <circle cx="32" cy="32" r="32" fill="#EBF5FD" />
                  <path d="M16 58c1.5-10.5 7.8-16 16-16s14.5 5.5 16 16" fill="#1689DC" />
                  <path d="M27 42l5 6 5-6" fill="#FFFFFF" />
                  <circle cx="32" cy="27" r="10.5" fill="#F4B886" />
                  <path d="M21 25c0-7.5 4.8-12 11.2-12 6.4 0 10.8 4.4 10.8 11.5-2.6-3.2-6.2-4.5-11-4.5-4.5 0-8.2 1.7-11 5z" fill="#1E293B" />
                  <circle cx="28.3" cy="27" r="1.3" fill="#1E293B" />
                  <circle cx="35.7" cy="27" r="1.3" fill="#1E293B" />
                  <path d="M28.5 31.8c2 1.8 5 1.8 7 0" stroke="#9A4E2C" strokeWidth="1.6" strokeLinecap="round" fill="none" />
                </svg>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display font-extrabold text-lg text-white truncate">
                  {profile.fullName || 'DMAPAY User'}
                </h1>
                <span className="text-[11px] font-extrabold bg-white text-[#087ACB] px-2 py-0.5 rounded-md shrink-0">
                  {rewardPercent}%
                </span>
              </div>
              <button
                type="button"
                onClick={copyUid}
                className="mt-1 inline-flex items-center gap-1.5 text-xs text-white/90 font-mono-num cursor-pointer"
              >
                <span>ID: {profile.id}</span>
                {copiedUid ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChangeSubPage('security')}
            className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Account Security"
          >
            <Lock className="w-4 h-4" />
          </button>
        </div>
      </section>

      <div className="max-w-2xl mx-auto px-4 space-y-4">
        {/* 9 Functional Menu Items */}
        <section className="dma-card rounded-2xl overflow-hidden divide-y divide-[#F1F4F9]">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSubPage(item.id)}
                className="w-full px-4 py-3.5 hover:bg-[#F8FBFF] active:bg-[#EBF5FD]/60 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#172033]">{item.label}</div>
                    <div className="text-[11px] text-[#9299A5] truncate">{item.subtitle}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#9299A5] shrink-0" />
              </button>
            );
          })}
        </section>

        {/* Security, Admin Portal (Admins only), and Logout */}
        <section className="dma-card rounded-2xl overflow-hidden divide-y divide-[#F1F4F9]">
          <button
            type="button"
            onClick={() => onChangeSubPage('security')}
            className="w-full px-4 py-3.5 hover:bg-[#F8FBFF] flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <span className="w-9 h-9 rounded-xl bg-[#F5F6FA] text-[#172033] flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </span>
              <div>
                <div className="text-sm font-bold text-[#172033]">Security &amp; Passwords</div>
                <div className="text-[11px] text-[#9299A5]">
                  {profile.hasPin ? 'Transaction PIN active' : 'Set 6-digit Transaction PIN'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#9299A5]" />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full px-4 py-3.5 hover:bg-[#EBF5FD]/50 flex items-center justify-between text-left cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-xl bg-[#1689DC] text-white flex items-center justify-center">
                  <Shield className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-bold text-[#1689DC]">DMAPAY Admin Console</div>
                  <div className="text-[11px] text-[#9299A5]">Manage users, orders, banners &amp; support</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#1689DC]" />
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="w-full px-4 py-3.5 hover:bg-rose-50/70 flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <LogOut className="w-4 h-4" />
              </span>
              <div>
                <div className="text-sm font-bold text-rose-600">Sign Out</div>
                <div className="text-[11px] text-[#9299A5]">End your current DMAPAY session</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-rose-400" />
          </button>
        </section>
      </div>
    </div>
  );
};
