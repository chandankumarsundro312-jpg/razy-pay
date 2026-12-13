import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Copy,
  Check,
  QrCode,
  Eye,
  EyeOff,
  Users,
  TrendingUp,
  Coins,
  ArrowDownToLine,
  Download,
  UserPlus,
  Award,
  X
} from 'lucide-react';
import {
  UserProfile,
  TeamDashboardSummary,
  RushPayPlatformConfig
} from '../../types/rushpay';

interface DmapayTeamTabProps {
  profile: UserProfile;
  teamSummary: TeamDashboardSummary;
  config: RushPayPlatformConfig;
  rewardPercent: number;
  onShowToast: (msg: string) => void;
}

const formatInr = (paise: number) =>
  (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DmapayTeamTab: React.FC<DmapayTeamTabProps> = ({
  profile,
  teamSummary,
  rewardPercent,
  onShowToast
}) => {
  const [hideLink, setHideLink] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<'l1' | 'l2' | 'l3' | 'commissions' | 'activity'>('l1');

  const inviteLink = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://dmapay.in';
    return `${origin}/?ref=${encodeURIComponent(profile.referralCode)}`;
  }, [profile.referralCode]);

  useEffect(() => {
    QRCode.toDataURL(inviteLink, {
      width: 260,
      margin: 2,
      color: { dark: '#172033', light: '#FFFFFF' }
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [inviteLink]);

  const copyValue = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      onShowToast(`${label} copied`);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      onShowToast('Unable to copy');
    }
  };

  const [avatarImgFailed, setAvatarImgFailed] = useState(false);

  const currentMembers =
    activeSubTab === 'l1'
      ? teamSummary.level1
      : activeSubTab === 'l2'
      ? teamSummary.level2
      : teamSummary.level3;

  return (
    <div className="space-y-4">
      {/* Blue Profile Header */}
      <section className="dma-gradient text-white px-4 pt-5 pb-6 rounded-b-3xl shadow-sm">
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
                  {profile.fullName || 'DMAPAY Member'}
                </h1>
                <span className="text-[11px] font-extrabold bg-white text-[#087ACB] px-2 py-0.5 rounded-md shrink-0">
                  {rewardPercent}%
                </span>
              </div>
              <button
                type="button"
                onClick={() => copyValue('uid', profile.id, 'User ID')}
                className="mt-1 inline-flex items-center gap-1.5 text-xs text-white/90 font-mono-num hover:text-white cursor-pointer"
              >
                <span>ID: {profile.id}</span>
                {copied === 'uid' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-2xl mx-auto px-4 space-y-4">
        {/* 5 Team Statistics Cards */}
        <section className="dma-card rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl bg-[#F5F6FA] p-3">
              <div className="text-[11px] font-semibold text-[#9299A5]">Team Count</div>
              <div className="font-display font-extrabold font-mono-num text-xl text-[#172033] mt-1">
                {teamSummary.teamCount}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F6FA] p-3">
              <div className="text-[11px] font-semibold text-[#9299A5]">Total Commission</div>
              <div className="font-display font-extrabold font-mono-num text-base sm:text-lg text-[#1689DC] mt-1">
                ₹{formatInr(teamSummary.totalCommissionPaise)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F6FA] p-3">
              <div className="text-[11px] font-semibold text-[#9299A5]">My Total Profit</div>
              <div className="font-display font-extrabold font-mono-num text-base sm:text-lg text-emerald-600 mt-1">
                ₹{formatInr(teamSummary.myTotalProfitPaise)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#EBF5FD] border border-[#C7E3FA] p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#087ACB]">Today&apos;s Team Top-ups</div>
                <div className="font-mono-num font-extrabold text-base text-[#172033] mt-0.5">
                  ₹{formatInr(teamSummary.todayTeamTopupsPaise)}
                </div>
              </div>
              <TrendingUp className="w-5 h-5 text-[#1689DC] shrink-0" />
            </div>

            <div className="rounded-xl bg-[#F5F6FA] border border-[#E8ECF2] p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#9299A5]">Today Direct USDT</div>
                <div className="font-mono-num font-extrabold text-base text-[#172033] mt-0.5">
                  ₹{formatInr(teamSummary.todayDirectUsdtPaise)}
                </div>
              </div>
              <Coins className="w-5 h-5 text-[#1689DC] shrink-0" />
            </div>
          </div>
        </section>

        {/* Invitation Link & QR Generator */}
        <section className="dma-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-[#172033]">Personal Invitation Link</h2>
            <button
              type="button"
              onClick={() => setHideLink((v) => !v)}
              className="text-xs font-bold text-[#1689DC] inline-flex items-center gap-1 cursor-pointer"
            >
              {hideLink ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{hideLink ? 'Show Link' : 'Hide Link'}</span>
            </button>
          </div>

          <div className="rounded-xl bg-[#F5F6FA] border border-[#E8ECF2] px-3.5 py-2.5 font-mono-num text-xs text-[#172033] break-all select-all">
            {hideLink ? 'https://dmapay.in/?ref=••••••••' : inviteLink}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => copyValue('link', inviteLink, 'Invitation link')}
              className="min-h-[42px] rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              {copied === 'link' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied === 'link' ? 'Copied Link' : 'Copy Invite Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="min-h-[42px] rounded-xl bg-[#EBF5FD] hover:bg-[#DCEEFB] text-[#087ACB] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span>Show QR Code</span>
            </button>
          </div>

          <div className="flex items-center justify-between pt-1 text-xs text-[#9299A5]">
            <span>
              Invite Code:{' '}
              <strong className="font-mono-num text-[#172033]">{profile.referralCode}</strong>
            </span>
            <button
              type="button"
              onClick={() => copyValue('code', profile.referralCode, 'Referral code')}
              className="font-bold text-[#1689DC] hover:underline cursor-pointer"
            >
              Copy Code
            </button>
          </div>
        </section>

        {/* 3-Level Commission Structure */}
        <section className="dma-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-[#172033]">
              Commission Structure
            </h2>
            <span className="text-[11px] font-semibold text-[#9299A5]">Verified Buys Only</span>
          </div>

          <div className="space-y-2">
            {[
              {
                lvl: 'Level 1 Commission',
                formula: `Eligible Buy × ${teamSummary.rates.level1Percent}%`,
                count: teamSummary.level1.length
              },
              {
                lvl: 'Level 2 Commission',
                formula: `Eligible Buy × ${teamSummary.rates.level2Percent}%`,
                count: teamSummary.level2.length
              },
              {
                lvl: 'Level 3 Commission',
                formula: `Eligible Buy × ${teamSummary.rates.level3Percent}%`,
                count: teamSummary.level3.length
              }
            ].map((row) => (
              <div
                key={row.lvl}
                className="rounded-xl bg-[#F5F6FA] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-bold text-[#172033]">{row.lvl}</div>
                  <div className="text-[11px] text-[#9299A5] mt-0.5">{row.formula}</div>
                </div>
                <span className="font-mono-num font-bold text-[#1689DC] bg-white border border-[#E8ECF2] px-2.5 py-1 rounded-lg">
                  {row.count} members
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Team Members / Commission History / Referral Activity Tabs */}
        <section className="dma-card rounded-2xl overflow-hidden">
          <div className="flex items-center overflow-x-auto no-scrollbar border-b border-[#E8ECF2] bg-white">
            {[
              { id: 'l1' as const, label: `Level 1 (${teamSummary.level1.length})` },
              { id: 'l2' as const, label: `Level 2 (${teamSummary.level2.length})` },
              { id: 'l3' as const, label: `Level 3 (${teamSummary.level3.length})` },
              { id: 'commissions' as const, label: 'Commissions' },
              { id: 'activity' as const, label: 'Activity' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveSubTab(t.id)}
                className={`px-3.5 py-3 text-xs font-bold whitespace-nowrap border-b-2 transition-colors cursor-pointer shrink-0 ${
                  activeSubTab === t.id
                    ? 'border-[#1689DC] text-[#1689DC]'
                    : 'border-transparent text-[#9299A5] hover:text-[#172033]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#F1F4F9]">
            {(activeSubTab === 'l1' || activeSubTab === 'l2' || activeSubTab === 'l3') &&
              (currentMembers.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <Users className="w-8 h-8 text-[#CBD5E1] mx-auto" />
                  <p className="text-sm font-bold text-[#172033]">No members at this level yet</p>
                  <p className="text-xs text-[#9299A5]">
                    Share your personal invitation link or QR code to grow your team.
                  </p>
                </div>
              ) : (
                currentMembers.map((member) => (
                  <div key={member.userId} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#172033] truncate">
                        {member.fullName}
                      </div>
                      <div className="text-[11px] text-[#9299A5] font-mono-num">
                        {member.maskedMobile} • Joined{' '}
                        {new Date(member.joinedAt).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num font-bold text-xs text-[#172033]">
                        Buy: ₹{formatInr(member.totalBuyPaise)}
                      </div>
                      <div className="font-mono-num font-bold text-[11px] text-[#1689DC] mt-0.5">
                        Comm: ₹{formatInr(member.commissionGeneratedPaise)}
                      </div>
                    </div>
                  </div>
                ))
              ))}

            {activeSubTab === 'commissions' &&
              (teamSummary.commissionHistory.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <Award className="w-8 h-8 text-[#CBD5E1] mx-auto" />
                  <p className="text-sm font-bold text-[#172033]">No commission history yet</p>
                  <p className="text-xs text-[#9299A5]">
                    Commissions appear here automatically when your Level 1–3 members complete verified Buy orders.
                  </p>
                </div>
              ) : (
                teamSummary.commissionHistory.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#172033]">
                        Level {item.level} ({item.ratePercent}%) • {item.fromUserName}
                      </div>
                      <div className="text-[11px] text-[#9299A5] font-mono-num mt-0.5">
                        {item.orderId} • {new Date(item.createdAt).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="font-mono-num font-extrabold text-sm text-emerald-600 shrink-0">
                      +₹{formatInr(item.commissionPaise)}
                    </div>
                  </div>
                ))
              ))}

            {activeSubTab === 'activity' &&
              (teamSummary.referralActivity.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <UserPlus className="w-8 h-8 text-[#CBD5E1] mx-auto" />
                  <p className="text-sm font-bold text-[#172033]">No referral activity yet</p>
                  <p className="text-xs text-[#9299A5]">
                    New signups and verified commission credits will appear here in real time.
                  </p>
                </div>
              ) : (
                teamSummary.referralActivity.map((act) => (
                  <div key={act.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center shrink-0">
                        {act.type === 'commission' ? (
                          <ArrowDownToLine className="w-4 h-4" />
                        ) : (
                          <UserPlus className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#172033] truncate">
                          {act.memberName}
                        </div>
                        <div className="text-[11px] text-[#9299A5] truncate">{act.detail}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {act.amountPaise ? (
                        <div className="font-mono-num font-bold text-xs text-emerald-600">
                          +₹{formatInr(act.amountPaise)}
                        </div>
                      ) : (
                        <span className="text-[10px] font-bold text-[#1689DC] bg-[#EBF5FD] px-2 py-0.5 rounded">
                          L{act.level}
                        </span>
                      )}
                      <div className="text-[10px] text-[#9299A5] mt-0.5">
                        {new Date(act.createdAt).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                  </div>
                ))
              ))}
          </div>
        </section>
      </div>

      {/* QR Code Generator Modal */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#172033]/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl border border-[#E8ECF2] p-5 space-y-4 text-center shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#172033]">
                DMAPAY Invitation QR
              </h3>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#F5F6FA] text-[#9299A5] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {qrDataUrl && (
              <div className="p-4 rounded-2xl bg-[#F5F6FA] inline-block mx-auto">
                <img
                  src={qrDataUrl}
                  alt="DMAPAY Invitation QR Code"
                  className="w-52 h-52 rounded-xl bg-white p-2"
                />
              </div>
            )}

            <div className="space-y-1">
              <div className="text-xs text-[#9299A5]">Invite Code</div>
              <div className="font-mono-num font-extrabold text-lg text-[#1689DC]">
                {profile.referralCode}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => copyValue('qr_link', inviteLink, 'Invitation link')}
                className="min-h-[42px] rounded-xl bg-[#F5F6FA] text-[#172033] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Link</span>
              </button>
              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download={`DMAPAY-Invite-${profile.referralCode}.png`}
                  className="min-h-[42px] rounded-xl bg-[#1689DC] text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save QR</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
