import React, { useState, useEffect, useCallback } from 'react';
import {
  Share2,
  Copy,
  Check,
  RefreshCw,
  History,
  CheckCircle2,
  XCircle,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Gift
} from 'lucide-react';
import { UserProfile, ShareEarnSummary, ShareEventRecord } from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';

export const VISITOR_DEVICE_STORAGE_KEY = 'razypay_visitor_vid';

export function getOrCreateVisitorDeviceId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_DEVICE_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const generated = `vid_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    localStorage.setItem(VISITOR_DEVICE_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `vid_fallback_${Date.now().toString(36)}`;
  }
}

interface HomeShareEarnCardProps {
  profile: UserProfile;
  initialShareEarn?: ShareEarnSummary;
  onRefreshData: () => void;
  onSuccessMessage: (msg: string) => void;
  formatTxDateTime: (input?: string | Date) => string;
}

const DEFAULT_MILESTONES = [
  { target: 1, rewardInr: 1 },
  { target: 10, rewardInr: 10 },
  { target: 50, rewardInr: 50 },
  { target: 100, rewardInr: 100 }
];

const SHARE_BASE_URL = 'https://razy-pay-liard.vercel.app/';

const formatChannelLabel = (channel: ShareEventRecord['channel']): string => {
  switch (channel) {
    case 'whatsapp':
      return 'WhatsApp';
    case 'copy_link':
      return 'Copy Link';
    case 'signup_referral':
      return 'Verified Signup';
    default:
      return 'Direct Link';
  }
};

export const HomeShareEarnCard: React.FC<HomeShareEarnCardProps> = ({
  profile,
  initialShareEarn,
  onRefreshData,
  onSuccessMessage,
  formatTxDateTime
}) => {
  const [summary, setSummary] = useState<ShareEarnSummary | null>(initialShareEarn || null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(true);

  useEffect(() => {
    if (initialShareEarn) {
      setSummary(initialShareEarn);
    }
  }, [initialShareEarn]);

  const fetchLatestStats = useCallback(
    async (alsoRefreshWallet = false) => {
      setIsRefreshing(true);
      try {
        const deviceId = getOrCreateVisitorDeviceId();
        const res = await rushApi.getShareEarnStats(deviceId);
        if (res?.shareEarn) {
          setSummary(res.shareEarn);
        }
        if (alsoRefreshWallet) {
          onRefreshData();
        }
      } catch {
        // Keep last loaded server state
      } finally {
        setIsRefreshing(false);
      }
    },
    [onRefreshData]
  );

  useEffect(() => {
    fetchLatestStats(false);
  }, [fetchLatestStats]);

  const shareCode = summary?.shareCode || profile.referralCode || '';
  const uniqueShareUrl = `${SHARE_BASE_URL}?ref=${encodeURIComponent(shareCode)}&src=share`;
  const whatsappShareUrl = `${SHARE_BASE_URL}?ref=${encodeURIComponent(shareCode)}&src=wa`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    `Join Razy Pay using my verified invite link: ${whatsappShareUrl}`
  )}`;

  const totalVerifiedShares = summary?.totalVerifiedShares ?? 0;
  const totalEarnedInr = summary?.totalEarnedInr ?? 0;
  const history = summary?.history ?? [];
  const milestones =
    summary?.milestones && summary.milestones.length > 0
      ? summary.milestones
      : DEFAULT_MILESTONES.map((m) => ({
          ...m,
          reached: totalVerifiedShares >= m.target
        }));

  const handleCopyShareLink = async () => {
    const deviceId = getOrCreateVisitorDeviceId();
    // Register sharer device/IP fingerprint on server (never credits money on click)
    rushApi.prepareShareLink(deviceId).catch(() => {});

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(uniqueShareUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = uniqueShareUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedLink(true);
      onSuccessMessage('Share link copied! ₹1 credits automatically once a genuine visitor verifies.');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onSuccessMessage('Copy your unique share link above to invite friends.');
    }
  };

  const handleWhatsAppShareClick = () => {
    const deviceId = getOrCreateVisitorDeviceId();
    // Register sharer device/IP fingerprint on server (never credits money on click)
    rushApi.prepareShareLink(deviceId).catch(() => {});
  };

  const handleToggleExpand = () => {
    setIsExpanded((prev) => {
      const next = !prev;
      if (next) {
        fetchLatestStats(false);
      }
      return next;
    });
  };

  return (
    <section
      aria-label="Share and Earn"
      className="rounded-2xl sm:rounded-3xl bg-slate-900/90 border border-slate-800 shadow-lg shadow-black/20 overflow-hidden transition-all"
    >
      {/* Compact Header Trigger Row with Arrow */}
      <button
        type="button"
        onClick={handleToggleExpand}
        aria-expanded={isExpanded}
        className="w-full min-h-[64px] px-4 sm:px-5 py-3.5 hover:bg-slate-900 flex items-center justify-between gap-3.5 text-left transition-all active:scale-[0.99] cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-blue-600/25 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Share2 className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-white tracking-tight">
                Share &amp; Earn
              </h3>
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                ₹1 / Verified Share
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {totalVerifiedShares > 0
                ? `${totalVerifiedShares} Verified • ₹${totalEarnedInr} Earned`
                : 'Share your unique link and earn ₹1 per verified share'}
            </p>
          </div>
        </div>

        <div className="w-9 h-9 rounded-full bg-slate-800/80 flex items-center justify-center text-slate-300 shrink-0 transition-transform duration-200">
          <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-90 text-emerald-400' : ''}`} />
        </div>
      </button>

      {/* Full Share & Earn Panel (Opens on Tap) */}
      {isExpanded && (
        <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-800/80 space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Your Share Dashboard
            </span>
            <button
              type="button"
              onClick={() => fetchLatestStats(true)}
              disabled={isRefreshing}
              aria-label="Refresh Share & Earn stats"
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-400' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

      {/* KPI Metrics: Total Verified Shares + Total Earned Rewards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
            Total Verified Shares
          </span>
          <div className="text-2xl font-black text-white font-mono tabular-nums">
            {totalVerifiedShares}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-950/80 border border-emerald-500/25 space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block">
            Total Earned Rewards
          </span>
          <div className="text-2xl font-black text-emerald-400 font-mono tabular-nums">
            ₹{totalEarnedInr}
          </div>
        </div>
      </div>

      {/* Reward Tiers (1 = ₹1, 10 = ₹10, 50 = ₹50, 100 = ₹100) */}
      <div className="grid grid-cols-4 gap-2">
        {milestones.map((m) => (
          <div
            key={m.target}
            className={`px-2 py-2.5 rounded-2xl border text-center transition-colors ${
              m.reached
                ? 'bg-emerald-500/15 border-emerald-500/40'
                : 'bg-slate-950/60 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-center gap-1">
              {m.reached ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
              ) : (
                <Gift className="w-3 h-3 text-slate-500 shrink-0" />
              )}
              <span
                className={`text-[11px] font-black font-mono ${
                  m.reached ? 'text-emerald-300' : 'text-slate-300'
                }`}
              >
                {m.target}
              </span>
            </div>
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">
              ₹{m.rewardInr}
            </div>
          </div>
        ))}
      </div>

      {/* Unique Share Link + Actions */}
      <div className="space-y-2.5">
        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
          Your Unique Share Link
        </label>
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
          <span className="text-xs font-mono text-cyan-300 truncate select-all">
            {uniqueShareUrl}
          </span>
          <span className="text-[10px] font-mono font-bold text-slate-400 bg-slate-900 border border-slate-800 px-2 py-1 rounded-lg shrink-0">
            {shareCode}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleWhatsAppShareClick}
            className="py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>WhatsApp Share</span>
          </a>

          <button
            type="button"
            onClick={handleCopyShareLink}
            className={`py-3 px-4 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 border transition-all active:scale-[0.98] cursor-pointer ${
              copiedLink
                ? 'bg-blue-600/25 border-blue-400/50 text-blue-200'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
            }`}
          >
            {copiedLink ? (
              <>
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" />
                <span>Copy Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Share History Section */}
      <div className="pt-1 border-t border-slate-800/80 space-y-2.5">
        <button
          type="button"
          onClick={() => setHistoryExpanded((prev) => !prev)}
          className="w-full flex items-center justify-between text-left py-1 cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-400 group-hover:text-white transition-colors" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-200">
              Share History
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700">
              {history.length}
            </span>
          </div>
          {historyExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {historyExpanded && (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {history.length === 0 ? (
              <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 text-center">
                <p className="text-xs text-slate-400">
                  No verified shares recorded yet. Share your link on WhatsApp or copy it to earn ₹1
                  per verified share.
                </p>
              </div>
            ) : (
              history.map((item) => {
                const isVerified = item.status === 'verified';
                const rewardInr = Math.round((item.rewardPaise || 0) / 100);
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          isVerified
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {isVerified ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">
                            {item.visitorLabel || 'Visitor'}
                          </span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {formatChannelLabel(item.channel)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {item.verificationReason}
                        </p>
                        <span className="text-[10px] font-mono text-slate-500 block mt-0.5">
                          {formatTxDateTime(item.verifiedAt || item.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-black font-mono ${
                          isVerified ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {isVerified ? `+₹${rewardInr}` : '₹0'}
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase ${
                          isVerified ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isVerified ? 'Verified' : 'Rejected'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
        </div>
      )}
    </section>
  );
};
