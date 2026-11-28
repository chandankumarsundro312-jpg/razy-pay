import React, { useMemo, useState } from 'react';
import {
  Zap,
  ArrowRight,
  Download,
  Copy,
  Check,
  Smartphone,
  ShieldCheck,
  Percent,
  Wallet,
  Gift,
  ExternalLink
} from 'lucide-react';
import { ExchangeRateConfig, RushPayPlatformConfig } from '../../types/rushpay';
import { isRunningInWebViewOrApp } from '../../utils/device';

const APK_DOWNLOAD_LINK =
  'https://github.com/chandankumarsundro312-jpg/RAZY---PAY-/raw/refs/heads/main/app-release%20(1).apk';

const SUPPORT_TELEGRAM_LINK = 'https://t.me/RAZYPAYCUSTOMER';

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

    if (!raw && url.pathname.includes('/join/')) {
      const parts = url.pathname.split('/join/');
      if (parts[1]) raw = parts[1].split('/')[0] || '';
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
        // ignore storage errors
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

const BENEFITS = [
  {
    index: '01',
    title: '9% Instant Cashback',
    description:
      'Receive 9% extra RP credits automatically on every verified order with transparent settlement.',
    icon: Percent
  },
  {
    index: '02',
    title: 'All UPI Apps Supported',
    description:
      'Complete payments directly through PhonePe, Google Pay, Paytm, or BHIM with live order verification.',
    icon: Smartphone
  },
  {
    index: '03',
    title: 'Fast UPI & Bank Payouts',
    description: '',
    icon: Wallet
  },
  {
    index: '04',
    title: 'Referral & Daily Rewards',
    description:
      'Invite friends with your personal code to earn team commissions alongside daily task bonuses.',
    icon: Gift
  }
];

const INSTALL_STEPS = [
  {
    step: '01',
    title: 'Download the APK File',
    description:
      'Tap the yellow Download APK button above to save RAZY-PAY.apk directly to your Android device.'
  },
  {
    step: '02',
    title: 'Allow Browser Installation',
    description:
      'If Android prompts for permission, open Settings and enable "Allow from this source" for your browser.'
  },
  {
    step: '03',
    title: 'Install RAZYPAY',
    description:
      'Open the downloaded RAZY-PAY.apk file from your notification shade or Downloads folder and tap Install.'
  },
  {
    step: '04',
    title: 'Launch & Apply Invite Code',
    description:
      'Open the RAZYPAY app, register with your mobile number, and start earning 9% cashback on your orders.'
  }
];

export const RushLanding: React.FC<RushLandingProps> = ({
  onOpenLogin,
  onOpenRegister
}) => {
  const isRunningInApk = useMemo(() => isRunningInWebViewOrApp(), []);
  const incomingInvite = useMemo(() => getIncomingInviteCode(), []);
  const displayReferralCode = incomingInvite.code || 'RAZYPAY9';

  const [copiedCode, setCopiedCode] = useState(false);
  const [appLaunchNotice, setAppLaunchNotice] = useState<string | null>(null);

  const handleCopyReferralCode = async () => {
    const textToCopy = displayReferralCode;
    if (!textToCopy) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const tempInput = document.createElement('textarea');
        tempInput.value = textToCopy;
        tempInput.setAttribute('readonly', '');
        tempInput.style.position = 'absolute';
        tempInput.style.left = '-9999px';
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleOpenRazypayApp = () => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isAndroid = /Android/i.test(ua);

    if (isAndroid && typeof window !== 'undefined') {
      setAppLaunchNotice(
        'Opening RAZYPAY App... If the app is not installed yet, tap Download APK above.'
      );
      const refParam = incomingInvite.code
        ? `&ref=${encodeURIComponent(incomingInvite.code)}`
        : '';
      const hostAndPath = `${window.location.host}/?isApp=true${refParam}`;
      window.location.href = `intent://${hostAndPath}#Intent;scheme=https;action=android.intent.action.VIEW;end`;
    } else {
      setAppLaunchNotice(
        'Install RAZY-PAY.apk on your Android device first, then tap Open Razypay App to launch directly.'
      );
    }
  };

  // ==========================================================================
  // ANDROID APK VIEW (Clean Login & Register Screen Only — No Website Content)
  // ==========================================================================
  if (isRunningInApk) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-blue-600 selection:text-white">
        <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-600/30">
                <Zap className="w-6 h-6 fill-white" />
              </div>
              <span className="font-['Outfit',sans-serif] font-black text-xl tracking-tight text-white">
                RAZY PAY
              </span>
            </div>
          </div>
        </header>

        <section className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(37,99,235,0.25),rgba(255,255,255,0))]" />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mx-auto text-center space-y-6">
              <div className="flex flex-col items-center justify-center gap-3 pt-2 max-w-sm mx-auto w-full">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-sm uppercase tracking-wider shadow-xl shadow-blue-600/30 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 border border-white/20"
                >
                  <span>LOGIN</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="w-full py-4 px-6 rounded-2xl bg-slate-900/90 hover:bg-slate-800 text-emerald-300 font-black text-sm uppercase tracking-wider shadow-xl shadow-slate-950/50 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 border border-emerald-500/40"
                >
                  <span>REGISTER</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  // ==========================================================================
  // WEBSITE LANDING PAGE (Shown ONLY in Website Browser — Hidden Inside APK)
  // ==========================================================================
  return (
    <div className="min-h-screen bg-[#04140d] text-emerald-50 flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-yellow-400 selection:text-emerald-950">
      {/* Top Bar (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-40 bg-[#051a11]/90 backdrop-blur-md border-b border-emerald-800/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark + Yellow Lightning Logo */}
          <a
            href="#top"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 rounded-lg"
          >
            <span className="w-9 h-9 rounded-xl bg-yellow-400 text-emerald-950 flex items-center justify-center shadow-md shadow-yellow-400/20 shrink-0">
              <Zap className="w-5 h-5 fill-emerald-950 stroke-emerald-950" />
            </span>
            <span className="font-['Outfit',sans-serif] font-black text-xl tracking-tight text-white">
              RAZYPAY
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-emerald-100/80">
            <a
              href="#referral"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Invite Code
            </a>
            <a
              href="#benefits"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Benefits
            </a>
            <a
              href={SUPPORT_TELEGRAM_LINK}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Support
            </a>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <a
              href={APK_DOWNLOAD_LINK}
              download="RAZY-PAY.apk"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-emerald-950 font-extrabold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download APK</span>
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Green Gradient Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-b from-emerald-800 via-emerald-950 to-[#04140d] border-b border-emerald-800/35">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_65%_at_50%_-10%,rgba(52,211,153,0.28),rgba(4,20,13,0))] pointer-events-none" />

          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Column: Yellow Lightning Logo, Bold RAZYPAY Branding & 9% Cashback Headline */}
              <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
                {/* Brand Lockup */}
                <div className="inline-flex items-center gap-3.5 justify-center lg:justify-start">
                  <div className="w-14 h-14 rounded-2xl bg-yellow-400 text-emerald-950 flex items-center justify-center shadow-lg shadow-yellow-400/25 shrink-0">
                    <Zap className="w-8 h-8 fill-emerald-950 stroke-emerald-950" />
                  </div>
                  <div className="text-left">
                    <span className="font-['Outfit',sans-serif] font-black text-3xl sm:text-4xl tracking-tight text-white block leading-none">
                      RAZYPAY
                    </span>
                    {/* Official Android App subtext hidden per user request */}
                  </div>
                </div>

                {/* 9% Cashback Headline */}
                <h1 className="font-['Outfit',sans-serif] font-black text-white tracking-tight leading-[1.08] text-[clamp(2.25rem,4.5vw,3.75rem)] max-w-2xl mx-auto lg:mx-0 [text-wrap:balance]">
                  Earn <span className="text-yellow-400">9% Cashback</span>
                </h1>
                {/* Hero subtext and facts strip hidden per user request */}
              </div>

              {/* Right Column: Dynamic Referral Code Card + Yellow APK Download + Open Razypay App */}
              <div id="referral" className="lg:col-span-5">
                <div className="rounded-3xl bg-[#072318]/90 border border-emerald-700/50 p-6 sm:p-7 space-y-5 shadow-2xl shadow-black/40">
                  {/* Dynamic Referral Code Card */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-emerald-200/80">
                      <span className="font-semibold text-emerald-100">
                        {incomingInvite.fromLink ? 'Your Invite Referral Code' : 'Referral Code'}
                      </span>
                      <span className="text-emerald-300/80">
                        {incomingInvite.fromLink ? 'Detected from link' : 'Apply in app'}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[#041710] border border-emerald-700/60 px-4 py-3.5 flex items-center justify-between gap-3">
                      <span className="font-mono tabular-nums font-bold text-xl sm:text-2xl text-yellow-300 tracking-wider truncate select-all">
                        {displayReferralCode}
                      </span>

                      <button
                        type="button"
                        onClick={handleCopyReferralCode}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400"
                        aria-label="Copy referral code"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-4 h-4 text-yellow-400 shrink-0" />
                            <span className="text-yellow-300">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 shrink-0" />
                            <span>Copy Code</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Referral helper text hidden per user request */}
                  </div>

                  <div className="h-px bg-emerald-800/50" />

                  {/* Primary Yellow APK Download Button */}
                  <div className="space-y-3">
                    <a
                      href={APK_DOWNLOAD_LINK}
                      download="RAZY-PAY.apk"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[52px] py-3.5 px-6 rounded-2xl bg-yellow-400 hover:bg-yellow-300 active:scale-[0.99] text-emerald-950 font-['Outfit',sans-serif] font-black text-base tracking-wide shadow-lg shadow-yellow-400/20 flex items-center justify-center gap-2.5 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <Download className="w-5 h-5 shrink-0 stroke-[2.5]" />
                      <span>Download RAZYPAY APK</span>
                    </a>

                    {/* Secondary Open Razypay App Button */}
                    <button
                      type="button"
                      onClick={handleOpenRazypayApp}
                      className="w-full min-h-[48px] py-3 px-6 rounded-2xl bg-emerald-900/70 hover:bg-emerald-800/90 active:scale-[0.99] text-white font-bold text-sm border border-emerald-600/50 flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400"
                    >
                      <ExternalLink className="w-4 h-4 text-yellow-400 shrink-0" />
                      <span>Open Razypay App</span>
                    </button>

                    {appLaunchNotice && (
                      <p className="text-xs text-emerald-200/90 bg-emerald-950/80 border border-emerald-700/50 rounded-xl px-3.5 py-2.5 leading-relaxed">
                        {appLaunchNotice}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Four Benefits Section */}
        <section id="benefits" className="py-12 sm:py-16 bg-[#04140d]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            {/* Benefits section intro text hidden per user request */}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
              {BENEFITS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.index}
                    className="rounded-2xl bg-[#071f15] border border-emerald-800/45 p-6 sm:p-7 space-y-3.5 transition-colors hover:border-emerald-600/60"
                  >
                    <div className="flex items-center justify-between">
                      <span className="w-11 h-11 rounded-xl bg-emerald-900/90 border border-emerald-700/50 text-yellow-400 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="font-mono tabular-nums text-xs font-bold text-emerald-400/75">
                        {item.index}
                      </span>
                    </div>
                    <h3 className="font-['Outfit',sans-serif] font-bold text-lg sm:text-xl text-white">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-sm text-emerald-100/75 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How to Install section hidden per user request */}
      </main>

      {/* Footer hidden per user request */}
    </div>
  );
};
