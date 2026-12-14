import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Plus,
  CheckCircle2,
  Pencil,
  Trash2,
  Star,
  X,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Lock
} from 'lucide-react';
import {
  UserProfile,
  BuyOrder,
  SellWithdrawRequest,
  RegisteredSettlementWallet
} from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';
import { LINK_UPI_APPS, LinkNewUpiScreen } from './LinkNewUpiScreen';

interface DmapayUpiTabProps {
  profile: UserProfile;
  recentOrders: BuyOrder[];
  recentWithdrawals: SellWithdrawRequest[];
  onRefreshData: () => Promise<void> | void;
  onShowToast: (msg: string) => void;
}

const PROVIDERS: Array<{ id: RegisteredSettlementWallet['provider']; label: string }> =
  LINK_UPI_APPS.filter((app) => app.status !== 'unavailable').map((app) => ({
    id: app.id,
    label: app.name
  }));

const formatInr = (paise: number) =>
  (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DmapayUpiTab: React.FC<DmapayUpiTabProps> = ({
  profile,
  recentOrders,
  recentWithdrawals,
  onRefreshData,
  onShowToast
}) => {
  const [activeTab, setActiveTab] = useState<'buy' | 'sell'>('buy');
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [linkScreenOpen, setLinkScreenOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<RegisteredSettlementWallet | null>(null);

  const [upiId, setUpiId] = useState('');
  const [holderName, setHolderName] = useState(profile.fullName || '');
  const [provider, setProvider] = useState<RegisteredSettlementWallet['provider']>('phonepe');
  const [transactionPin, setTransactionPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const hasLinkedUpi = upiWallets.length >= 1;

  const openAddModal = () => {
    if (hasLinkedUpi) {
      onShowToast('Only 1 UPI account can be linked. Edit or remove your existing UPI account.');
      return;
    }
    setLinkScreenOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditModal = (wallet: RegisteredSettlementWallet) => {
    setEditingWallet(wallet);
    setUpiId(wallet.accountIdentifier);
    setHolderName(wallet.holderName);
    setProvider(wallet.provider || 'phonepe');
    setTransactionPin('');
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanUpi = upiId.trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,32}$/i.test(cleanUpi)) {
      setFormError('Please enter a valid UPI ID (e.g. yourname@ybl or mobile@okaxis).');
      return;
    }
    const cleanHolder = holderName.trim();
    if (cleanHolder.length < 2) {
      setFormError('Please enter the UPI account holder name.');
      return;
    }
    if (profile.hasPin && transactionPin.trim().length < 6) {
      setFormError('Please enter your 6-digit Transaction Password to save UPI changes.');
      return;
    }

    setSaving(true);
    try {
      const existingAll =
        profile.savedWallets && profile.savedWallets.length > 0 ? profile.savedWallets : upiWallets;
      const providerLabel = PROVIDERS.find((p) => p.id === provider)?.label || 'UPI';

      let nextWallets: RegisteredSettlementWallet[];
      if (editingWallet) {
        const matched = existingAll.some((w) => w.id === editingWallet.id);
        if (matched) {
          nextWallets = existingAll.map((w) =>
            w.id === editingWallet.id
              ? {
                  ...w,
                  accountIdentifier: cleanUpi,
                  holderName: cleanHolder,
                  provider,
                  title: `${providerLabel} UPI`
                }
              : w
          );
        } else {
          nextWallets = [
            ...existingAll,
            {
              ...editingWallet,
              id: `upi_${Date.now()}`,
              accountIdentifier: cleanUpi,
              holderName: cleanHolder,
              provider,
              title: `${providerLabel} UPI`
            }
          ];
        }
      } else {
        if (upiWallets.length >= 1) {
          setFormError('Only 1 UPI account can be linked. Please edit or remove your existing UPI account first.');
          setSaving(false);
          return;
        }
        const duplicate = existingAll.some(
          (w) => w.type === 'upi' && w.accountIdentifier.toLowerCase() === cleanUpi
        );
        if (duplicate) {
          setFormError('This UPI ID is already linked to your account.');
          setSaving(false);
          return;
        }
        const newEntry: RegisteredSettlementWallet = {
          id: `upi_${Date.now()}`,
          type: 'upi',
          title: `${providerLabel} UPI`,
          accountIdentifier: cleanUpi,
          holderName: cleanHolder,
          provider,
          isDefault: upiWallets.length === 0,
          createdAt: new Date().toISOString()
        };
        nextWallets = [...existingAll, newEntry];
      }

      const defaultUpi =
        nextWallets.find((w) => w.type === 'upi' && w.isDefault) ||
        nextWallets.find((w) => w.type === 'upi');

      await rushApi.saveWalletSettings({
        upiId: defaultUpi?.accountIdentifier || cleanUpi,
        upiHolderName: defaultUpi?.holderName || cleanHolder,
        savedWallets: nextWallets,
        transactionPin: profile.hasPin ? transactionPin.trim() : undefined
      });
      await onRefreshData();
      setFormOpen(false);
      onShowToast(editingWallet ? 'UPI account updated' : 'New UPI account linked successfully');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save UPI account.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (walletId: string) => {
    const existingAll =
      profile.savedWallets && profile.savedWallets.length > 0 ? profile.savedWallets : upiWallets;
    const nextWallets = existingAll.map((w) =>
      w.type === 'upi' ? { ...w, isDefault: w.id === walletId } : w
    );
    const chosen = nextWallets.find((w) => w.id === walletId);
    try {
      await rushApi.saveWalletSettings({
        upiId: chosen?.accountIdentifier,
        upiHolderName: chosen?.holderName,
        savedWallets: nextWallets
      });
      await onRefreshData();
      onShowToast('Primary UPI updated');
    } catch (err: any) {
      onShowToast(err?.message || 'Could not update default UPI');
    }
  };

  const handleRemoveUpi = async (walletId: string) => {
    try {
      await rushApi.deleteSavedWallet(walletId);
      await onRefreshData();
      onShowToast('UPI account removed');
    } catch (err: any) {
      onShowToast(err?.message || 'Failed to remove UPI account');
    }
  };

  if (linkScreenOpen) {
    return (
      <LinkNewUpiScreen
        profile={profile}
        existingUpiWallets={upiWallets}
        onBack={() => setLinkScreenOpen(false)}
        onRefreshData={onRefreshData}
        onLinkedSuccess={() => {
          setLinkScreenOpen(false);
          onShowToast('New UPI account linked successfully');
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E8ECF2] px-4 h-14 flex items-center justify-between">
        <h1 className="font-display font-extrabold text-lg text-[#172033]">UPI Management</h1>
        <span className="text-xs font-bold text-[#1689DC] bg-[#EBF5FD] px-2.5 py-1 rounded-lg">
          {upiWallets.length}/1 Linked
        </span>
      </header>

      <div className="max-w-2xl mx-auto px-4 space-y-4">
        {/* Top Warning Banner */}
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-3 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <p className="text-xs font-bold text-amber-900">
            Changed your UPI ID? Please relink right away.
          </p>
        </div>

        {/* Action Buttons: UPI Tutorial & Link New UPI */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTutorialOpen(true)}
            className="min-h-[46px] rounded-xl bg-white hover:bg-[#F5F6FA] border border-[#E8ECF2] text-[#172033] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-[#1689DC]" />
            <span>UPI Tutorial</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            disabled={hasLinkedUpi}
            className={`min-h-[46px] rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors ${
              hasLinkedUpi
                ? 'bg-[#E2E8F0] text-[#64748B] cursor-not-allowed'
                : 'bg-[#1689DC] hover:bg-[#087ACB] text-white cursor-pointer'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>{hasLinkedUpi ? '1 UPI Linked' : 'Add UPI'}</span>
          </button>
        </div>

        {/* Linked UPI Accounts List OR Clean Illustrated Empty State */}
        {upiWallets.length === 0 ? (
          <section className="dma-card rounded-2xl p-8 text-center space-y-3">
            {/* Clean Fintech Empty State SVG Illustration */}
            <div className="w-24 h-24 mx-auto">
              <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
                <rect x="10" y="20" width="76" height="54" rx="14" fill="#EBF5FD" stroke="#1689DC" strokeWidth="2.5" />
                <rect x="20" y="34" width="24" height="16" rx="4" fill="#FFFFFF" stroke="#1689DC" strokeWidth="2" />
                <line x1="52" y1="39" x2="74" y2="39" stroke="#1689DC" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="52" y1="47" x2="68" y2="47" stroke="#9299A5" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="72" cy="68" r="14" fill="#1689DC" />
                <path d="M72 62V74M66 68H78" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>
            <div className="space-y-1">
              <h2 className="font-display font-bold text-base text-[#172033]">No UPI linked yet</h2>
              <p className="text-xs text-[#9299A5]">
                Tap + Add UPI above to add one.
              </p>
            </div>
          </section>
        ) : (
          <section className="space-y-2.5">
            {upiWallets.map((w) => (
              <div key={w.id} className="dma-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-sm text-[#172033] truncate">
                          {w.accountIdentifier}
                        </span>
                        {w.isDefault && (
                          <span className="text-[10px] font-bold uppercase text-[#1689DC] bg-[#EBF5FD] px-2 py-0.5 rounded">
                            Primary
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#9299A5] mt-0.5">
                        {w.holderName} • {w.title || 'Verified UPI'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#F1F4F9] text-xs">
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Private &amp; Verified</span>
                  </span>
                  <div className="flex items-center gap-2">
                    {!w.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(w.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#F5F6FA] hover:bg-[#EBF5FD] text-[#1689DC] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Star className="w-3 h-3" />
                        <span>Primary</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(w)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F5F6FA] hover:bg-[#EBF5FD] text-[#172033] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveUpi(w.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Buy | Sell Transaction History Tabs */}
        <section className="dma-card rounded-2xl overflow-hidden">
          <div className="grid grid-cols-2 border-b border-[#E8ECF2]">
            {(['buy', 'sell'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTab(t)}
                className={`py-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                  activeTab === t
                    ? 'border-[#1689DC] text-[#1689DC] bg-[#F8FBFF]'
                    : 'border-transparent text-[#9299A5] hover:text-[#172033]'
                }`}
              >
                {t === 'buy' ? `Buy (${recentOrders.length})` : `Sell (${recentWithdrawals.length})`}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#F1F4F9]">
            {activeTab === 'buy' ? (
              recentOrders.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#9299A5]">
                  No UPI buy transactions yet.
                </div>
              ) : (
                recentOrders.slice(0, 15).map((order) => (
                  <div key={order.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono-num font-bold text-xs text-[#172033] truncate">
                        {order.id}
                      </div>
                      <div className="text-[11px] text-[#9299A5] mt-0.5">
                        {new Date(order.createdAt).toLocaleString('en-IN')}
                        {order.utrNumber ? ` • UTR ${order.utrNumber}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num font-extrabold text-sm text-[#172033]">
                        ₹{formatInr(order.inrAmountPaise)}
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase ${
                          order.status === 'approved'
                            ? 'text-emerald-600'
                            : order.status === 'failed' || order.status === 'rejected'
                            ? 'text-rose-600'
                            : 'text-[#1689DC]'
                        }`}
                      >
                        {order.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                ))
              )
            ) : recentWithdrawals.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#9299A5]">
                No UPI sell transactions yet.
              </div>
            ) : (
              recentWithdrawals.slice(0, 15).map((wd) => (
                <div key={wd.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono-num font-bold text-xs text-[#172033] truncate">
                      {wd.destinationAccount?.upiId || wd.destinationUpiId || wd.id}
                    </div>
                    <div className="text-[11px] text-[#9299A5] mt-0.5">
                      {new Date(wd.createdAt).toLocaleString('en-IN')} • {wd.id}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-num font-extrabold text-sm text-[#172033]">
                      ₹{formatInr(wd.netAmountPaise)}
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        wd.status === 'completed'
                          ? 'text-emerald-600'
                          : wd.status === 'rejected' || wd.status === 'failed'
                          ? 'text-rose-600'
                          : 'text-[#1689DC]'
                      }`}
                    >
                      {wd.status.replace('_', ' ')}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Link / Edit UPI Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-[#172033]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#E8ECF2] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E8ECF2] flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#172033]">
                {editingWallet ? 'Update UPI Account' : 'Link New UPI ID'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#F5F6FA] text-[#9299A5] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUpi} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">UPI Provider</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto pr-0.5">
                  {PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProvider(p.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer truncate ${
                        provider === p.id
                          ? 'bg-[#EBF5FD] border-[#1689DC] text-[#087ACB]'
                          : 'bg-[#F5F6FA] border-[#E8ECF2] text-[#5B6474]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">UPI ID</label>
                <input
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. username@ybl or 9876543210@paytm"
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] font-mono-num text-sm text-[#172033] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">Account Holder Name</label>
                <input
                  type="text"
                  required
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="Exact name registered with bank/UPI"
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] text-sm text-[#172033] focus:outline-none"
                />
              </div>

              {profile.hasPin && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#172033] flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-[#1689DC]" />
                    <span>6-Digit Transaction Password</span>
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={transactionPin}
                    onChange={(e) => setTransactionPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit PIN"
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] font-mono-num text-sm tracking-widest text-[#172033] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[48px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>{editingWallet ? 'Update UPI Account' : 'Link UPI Account'}</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* UPI Tutorial Modal */}
      {tutorialOpen && (
        <div className="fixed inset-0 z-50 bg-[#172033]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#E8ECF2] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#E8ECF2] flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#172033]">
                UPI Linking Tutorial
              </h3>
              <button
                type="button"
                onClick={() => setTutorialOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#F5F6FA] text-[#9299A5] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#172033]">
              {[
                {
                  step: '1',
                  title: 'Locate Your Active UPI ID',
                  body: 'Open PhonePe, Google Pay, or Paytm and copy your active VPA (e.g. yourname@ybl, name@okaxis, or number@paytm).'
                },
                {
                  step: '2',
                  title: 'Link Only Your Own Account',
                  body: 'Enter the exact bank-registered holder name. Private UPI details are never shared with other users.'
                },
                {
                  step: '3',
                  title: 'Relink Immediately If Changed',
                  body: 'If your bank or UPI app changes your VPA handle, edit or relink it right away before placing Sell orders.'
                }
              ].map((s) => (
                <div key={s.step} className="rounded-xl bg-[#F5F6FA] p-3.5 flex gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#1689DC] text-white font-bold flex items-center justify-center shrink-0">
                    {s.step}
                  </span>
                  <div className="space-y-0.5">
                    <div className="font-bold text-sm">{s.title}</div>
                    <p className="text-[#5B6474] leading-relaxed">{s.body}</p>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  setTutorialOpen(false);
                  if (hasLinkedUpi && upiWallets[0]) {
                    openEditModal(upiWallets[0]);
                  } else {
                    openAddModal();
                  }
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#1689DC] text-white font-bold text-sm cursor-pointer"
              >
                {hasLinkedUpi ? 'Update Linked UPI' : 'Link UPI Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
