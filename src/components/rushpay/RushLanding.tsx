import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  Copy,
  Check,
  Wallet,
  Users,
  CheckCircle2,
  LogIn,
  UserPlus,
  Sparkles
} from 'lucide-react';
import { ExchangeRateConfig, RushPayPlatformConfig } from '../../types/rushpay';
import { isRunningInWebViewOrApp } from '../../utils/device';
import { DmapayLogo } from '../dmapay/DmapayLogo';

const LANDING_BANNERS = [
  {
    src: '/assets/aistudio/3189474982514_02277977.jpg',
    alt: 'DMAPAY Fast, Secure, Simple UPI & IToken Banner'
  },
  {
    src: '/assets/aistudio/4189475002988_2149baed.jpg',
    alt: 'Invite your friends with your DMAPAY referral link'
  },
  {
    src: '/assets/aistudio/1189474550618_9b3d1937.jpg',
    alt: 'DMAPAY India Best Third-Party Payment for Gaming Platforms'
  },
  {
    src: '/assets/aistudio/5189474566309_bdf85b60.jpg',
    alt: 'Start earning fees with DMAPAY Official Telegram @DAM667_BOT'
  }
];

const DEFAULT_APK_DOWNLOAD_LINK =
  'https://github.com/razypay969/RAZYPAY.-/raw/refs/heads/main/app-release.apk';

function getIncomingInviteCode(): { code: string; fromLink: boolean } {
  if (typeof window === 'undefined') return { code: '', fromLink: false };
  try {
    const url = new URL(window.location.href);
    let raw =
      url.searchParams.get('ref') ||
      url.searchParams.get('invite') ||
      url.searchParams.get('join') ||
      url.searchParams.get('code') ||
      url.searchParams.get('r') ||
      '';

    if (!raw && (url.pathname.includes('/join/') || url.pathname.includes('/ref/'))) {
      const parts = url.pathname.split(/\/(?:join|ref)\//i);
      if (parts[1]) raw = parts[1].split('/')[0] || '';
    }

    if (!raw) {
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length === 1) {
        const candidate = segments[0];
        const reserved = new Set([
          'api',
          'welcome',
          'admin',
          'login',
          'register',
          'assets',
          'public',
          'index.html',
          'favicon.ico'
        ]);
        if (!reserved.has(candidate.toLowerCase()) && /^[A-Za-z0-9_-]{4,20}$/.test(candidate)) {
          raw = candidate;
        }
      }
    }

    if (!raw && url.hash) {
      const hashMatch = url.hash.match(/(?:ref|invite|code|r)=([A-Za-z0-9_-]{4,32})/i);
      if (hashMatch?.[1]) raw = hashMatch[1];
    }

    const sanitizedFromUrl = raw
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 32);

    if (sanitizedFromUrl) {
      try {
        localStorage.setItem('rush_pending_ref', sanitizedFromUrl);
      } catch {
        // ignore
      }
      return { code: sanitizedFromUrl, fromLink: true };
    }

    const stored = (localStorage.getItem('rush_pending_ref') || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 32);

    if (stored) {
      return { code: stored, fromLink: true };
    }
    return { code: '', fromLink: false };
  } catch {
    return { code: '', fromLink: false };
  }
}

interface RushLandingProps {
  rates: ExchangeRateConfig;
  config: RushPayPlatformConfig;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onOpenDashboard: () => void;
  isLoggedIn: boolean;
}

export const RushLanding: React.FC<RushLandingProps> = ({
  config,
  onOpenLogin,
  onOpenRegister
}) => {
  const isRunningInApk = useMemo(() => isRunningInWebViewOrApp(), []);
  const [incomingInvite, setIncomingInvite] = useState(() => getIncomingInviteCode());
  const [copiedCode, setCopiedCode] = useState(false);
  const [heroBannerIdx, setHeroBannerIdx] = useState(0);
  const [failedHeroImgs, setFailedHeroImgs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroBannerIdx((prev) => (prev + 1) % LANDING_BANNERS.length);
    }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const syncInviteFromUrl = () => setIncomingInvite(getIncomingInviteCode());
    window.addEventListener('popstate', syncInviteFromUrl);
    window.addEventListener('hashchange', syncInviteFromUrl);
    return () => {
      window.removeEventListener('popstate', syncInviteFromUrl);
      window.removeEventListener('hashchange', syncInviteFromUrl);
    };
  }, []);

  const brandName = 'DMAPAY';
  const apkDownloadUrl =
    (config?.apkDownloadUrl && config.apkDownloadUrl.trim()) || DEFAULT_APK_DOWNLOAD_LINK;
  const buyRewardPercent = Number(config?.buyRewardPercent ?? 5.6);
  const l1 = Number(config?.teamLevel1Percent ?? 0.3);
  const l2 = Number(config?.teamLevel2Percent ?? 0.2);
  const l3 = Number(config?.teamLevel3Percent ?? 0.1);

  const handleCopyReferralCode = async () => {
    if (!incomingInvite.code) return;
    try {
      await navigator.clipboard.writeText(incomingInvite.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  // Dedicated clean Login / Register landing when inside Android APK WebView
  if (isRunningInApk) {
    return (
      <div className="min-h-screen bg-[#F5F6FA] text-[#172033] flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-[#E8ECF2] px-4 h-16 flex items-center justify-center">
          <div className="flex items-center gap-2.5">
            <DmapayLogo src={config?.logoUrl} size="sm" />
            <span className="font-display font-extrabold text-xl tracking-tight text-[#172033]">
              {brandName}
            </span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-sm bg-white rounded-3xl border border-[#E8ECF2] p-6 shadow-sm space-y-6 text-center">
            <DmapayLogo src={config?.logoUrl} size="xl" className="mx-auto" />
            <div className="space-y-1.5">
              <h1 className="font-display font-extrabold text-2xl text-[#172033]">
                Welcome to DMAPAY
              </h1>
              <p className="text-sm text-[#9299A5]">
                Verified IToken Marketplace, UPI Settlements &amp; Team Commissions
              </p>
            </div>
            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={onOpenLogin}
                className="w-full min-h-[48px] py-3.5 px-5 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={onOpenRegister}
                className="w-full min-h-[48px] py-3.5 px-5 rounded-xl bg-white hover:bg-[#F5F6FA] text-[#1689DC] border border-[#1689DC] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Create Account</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F5F6FA] text-[#172033] flex flex-col">
      {/* Sticky White Fintech Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E8ECF2]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <DmapayLogo src={config?.logoUrl} size="sm" />
            <div className="flex flex-col leading-none">
              <span className="font-display font-extrabold text-lg sm:text-xl tracking-tight text-[#172033]">
                {brandName}
              </span>
              <span className="text-[11px] font-semibold text-[#1689DC] mt-0.5">
                IToken &amp; UPI Fintech
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Hero Band */}
        <section className="dma-gradient text-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-5">
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={apkDownloadUrl}
                    download="DMAPAY.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-[#172033]/25 hover:bg-[#172033]/35 text-white border border-white/20 font-semibold text-sm inline-flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download APK</span>
                  </a>
                </div>

                {incomingInvite.fromLink && incomingInvite.code && (
                  <div className="mt-4 max-w-sm rounded-2xl bg-white/15 border border-white/25 px-4 py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-white/80 uppercase tracking-wider">
                        Invitation Code Applied
                      </div>
                      <div className="font-mono-num font-bold text-base text-white mt-0.5">
                        {incomingInvite.code}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyReferralCode}
                      className="min-h-[36px] px-3 rounded-lg bg-white text-[#087ACB] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 space-y-2.5">
                {(() => {
                  const activeHero = LANDING_BANNERS[heroBannerIdx % LANDING_BANNERS.length];
                  return (
                    <>
                      <div className="relative rounded-2xl overflow-hidden bg-white shadow-xl border border-white/25">
                        {failedHeroImgs[activeHero.src] ? (
                          <div className="p-8 bg-gradient-to-br from-[#EBF5FD] to-white text-[#172033] text-center space-y-2">
                            <Wallet className="w-10 h-10 text-[#1689DC] mx-auto" />
                            <div className="font-display font-extrabold text-xl">DMAPAY</div>
                            <p className="text-xs text-[#5B6474]">Fast, Secure &amp; Simple UPI &amp; IToken Settlements</p>
                          </div>
                        ) : (
                          <img
                            src={activeHero.src}
                            alt={activeHero.alt}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedHeroImgs((prev) => ({ ...prev, [activeHero.src]: true }))
                            }
                            className="w-full h-auto block object-cover"
                          />
                        )}
                      </div>

                      <div className="flex items-center justify-center gap-1.5">
                        {LANDING_BANNERS.map((b, idx) => (
                          <button
                            key={b.src}
                            type="button"
                            onClick={() => setHeroBannerIdx(idx)}
                            aria-label={`Banner ${idx + 1}`}
                            className={`h-1.5 rounded-full transition-all cursor-pointer ${
                              idx === heroBannerIdx % LANDING_BANNERS.length
                                ? 'w-5 bg-white'
                                : 'w-1.5 bg-white/45 hover:bg-white/75'
                            }`}
                          />
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </section>

        {/* Core Fintech Highlights */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="dma-card rounded-2xl p-5 space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-[#172033]">
                {buyRewardPercent}% Buy Reward
              </h2>
              <p className="text-sm text-[#9299A5] leading-relaxed">
                Select verified UPI or USDT orders from ₹200 to ₹1,00,000. Rewards credit automatically after verified payment confirmation.
              </p>
            </div>

            <div className="dma-card rounded-2xl p-5 space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-[#172033]">
                Verified UPI Accounts
              </h2>
              <p className="text-sm text-[#9299A5] leading-relaxed">
                Link and manage your private UPI accounts with full Buy &amp; Sell settlement tracking and transaction receipts.
              </p>
            </div>

            <div className="dma-card rounded-2xl p-5 space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-[#EBF5FD] text-[#1689DC] flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-[#172033]">
                3-Level Team Commissions
              </h2>
              <p className="text-sm text-[#9299A5] leading-relaxed">
                Earn {l1}% on Level 1, {l2}% on Level 2, and {l3}% on Level 3 eligible verified purchases across your team.
              </p>
            </div>
          </div>

          {/* Transparent Commission Breakdown Card */}
          <div className="dma-card rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8ECF2]">
              <div>
                <h2 className="font-display font-bold text-lg text-[#172033]">
                  Transparent Referral Commission Structure
                </h2>
                <p className="text-xs sm:text-sm text-[#9299A5] mt-0.5">
                  Calculated strictly from eligible, server-verified Buy transactions.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenRegister}
                className="min-h-[42px] px-4 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>Join DMAPAY</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-4">
              {[
                { label: 'Level 1', rate: `${l1}%`, note: 'Direct Team' },
                { label: 'Level 2', rate: `${l2}%`, note: '2nd Tier' },
                { label: 'Level 3', rate: `${l3}%`, note: '3rd Tier' }
              ].map((tier) => (
                <div
                  key={tier.label}
                  className="rounded-xl bg-[#F5F6FA] border border-[#E8ECF2] p-3.5 text-center"
                >
                  <div className="text-xs font-bold text-[#9299A5]">{tier.label}</div>
                  <div className="font-display font-extrabold font-mono-num text-2xl sm:text-3xl text-[#1689DC] mt-1">
                    {tier.rate}
                  </div>
                  <div className="text-[11px] font-medium text-[#9299A5] mt-0.5">{tier.note}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-[#E8ECF2] py-5 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#9299A5]">
          <div className="flex items-center gap-2 font-semibold text-[#172033]">
            <DmapayLogo src={config?.logoUrl} size="xs" />
            <span>DMAPAY</span>
          </div>
          <div className="flex items-center gap-4">
            <a
              href={apkDownloadUrl}
              download="DMAPAY.apk"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#1689DC] hover:text-[#087ACB] inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Android APK</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
