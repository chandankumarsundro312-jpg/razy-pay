import React, { useEffect, useMemo, useState } from 'react';
import {
  Zap,
  ArrowRight,
  Download,
  Copy,
  Check,
  MessageSquareText,
  UserPlus,
  ShieldCheck,
  Gauge,
  Layers
} from 'lucide-react';
import { ExchangeRateConfig, RushPayPlatformConfig } from '../../types/rushpay';
import { isRunningInWebViewOrApp } from '../../utils/device';
import heroTasksIllustration from '../../assets/images/hero_tasks_earning_3d_1796524967445.jpg';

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
        if (
          !reserved.has(candidate.toLowerCase()) &&
          /^[A-Za-z0-9_-]{4,20}$/.test(candidate)
        ) {
          raw = candidate;
        }
      }
    }

    if (!raw && url.hash) {
      const hashMatch = url.hash.match(/(?:ref|invite|code|r)=([A-Za-z0-9_-]{4,32})/i);
      if (hashMatch?.[1]) {
        raw = hashMatch[1];
      }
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

function formatRebatePercent(value: number): string {
  const safe = Number.isFinite(value) && value >= 0 ? value : 0;
  return `${Number(safe.toFixed(2))}%`;
}

interface RushLandingProps {
  rates: ExchangeRateConfig;
  config: RushPayPlatformConfig;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onOpenDashboard: () => void;
  isLoggedIn: boolean;
}

const FEATURE_COLUMNS = [
  {
    id: 'easy-task',
    title: 'Easy Task',
    subtitle: 'To get Rupee',
    icon: MessageSquareText
  },
  {
    id: 'super-fast',
    title: 'Super-fast',
    subtitle: 'Withdrawal',
    icon: Zap
  },
  {
    id: 'refer',
    title: 'Refer',
    subtitle: 'And Earn',
    icon: UserPlus
  }
] as const;

const WHY_CHOOSE_ITEMS = [
  {
    id: 'trusted-protection',
    title: 'Trusted Protection',
    description:
      'Backed by industry-recognized partners, delivering a stable and reliable platform.',
    icon: ShieldCheck
  },
  {
    id: 'quick-experience',
    title: 'Quick Experience',
    description: 'Smooth task flow and easy-to-use interface.',
    icon: Gauge
  },
  {
    id: 'massive-orders',
    title: 'Massive Orders',
    description: 'Diverse tasks suitable for different users.',
    icon: Layers
  }
] as const;

export const RushLanding: React.FC<RushLandingProps> = ({
  config,
  onOpenLogin,
  onOpenRegister
}) => {
  const isRunningInApk = useMemo(() => isRunningInWebViewOrApp(), []);
  const [incomingInvite, setIncomingInvite] = useState(() =>
    getIncomingInviteCode()
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    const syncInviteFromUrl = () => {
      setIncomingInvite(getIncomingInviteCode());
    };
    window.addEventListener('popstate', syncInviteFromUrl);
    window.addEventListener('hashchange', syncInviteFromUrl);
    return () => {
      window.removeEventListener('popstate', syncInviteFromUrl);
      window.removeEventListener('hashchange', syncInviteFromUrl);
    };
  }, []);

  const displayReferralCode = incomingInvite.code || 'RAZY99';

  const brandName = (config?.brandName || 'RAZY PAY').trim();
  const frontPageBrandName =
    brandName.replace(/\s*network\b/gi, '').trim() || 'RAZY PAY';
  const apkDownloadUrl =
    (config?.apkDownloadUrl && config.apkDownloadUrl.trim()) ||
    DEFAULT_APK_DOWNLOAD_LINK;

  // Read actual configured rebate rates from website configuration
  const rebateCards = useMemo(() => {
    const levelARate =
      typeof config?.rebateLevelAPercent === 'number'
        ? config.rebateLevelAPercent
        : typeof config?.referralDepositBonusPercent === 'number'
          ? config.referralDepositBonusPercent
          : 4;
    const levelBRate =
      typeof config?.rebateLevelBPercent === 'number'
        ? config.rebateLevelBPercent
        : 0.5;
    const levelCRate =
      typeof config?.rebateLevelCPercent === 'number'
        ? config.rebateLevelCPercent
        : 0.1;

    return [
      {
        id: 'level-a',
        level: 'Level A',
        rateText: formatRebatePercent(levelARate),
        cardGradient:
          'from-[#3B8BFF] via-[#2163EC] to-[#1245C4] shadow-[#0A2575]/45',
        pillTextColor: 'text-[#164ED4]'
      },
      {
        id: 'level-b',
        level: 'Level B',
        rateText: formatRebatePercent(levelBRate),
        cardGradient:
          'from-[#FF6961] via-[#ED3B3B] to-[#C41D2A] shadow-[#6E0D17]/40',
        pillTextColor: 'text-[#D6242C]'
      },
      {
        id: 'level-c',
        level: 'Level C',
        rateText: formatRebatePercent(levelCRate),
        cardGradient:
          'from-[#2CD982] via-[#12B767] to-[#0B8A4C] shadow-[#084D2B]/40',
        pillTextColor: 'text-[#0B9350]'
      }
    ];
  }, [
    config?.rebateLevelAPercent,
    config?.rebateLevelBPercent,
    config?.rebateLevelCPercent,
    config?.referralDepositBonusPercent
  ]);

  const handleCopyReferralCode = async () => {
    const textToCopy = displayReferralCode;
    if (!textToCopy) return;
    try {
      if (
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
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

  // ==========================================================================
  // ANDROID APK VIEW (Clean Login & Register Screen Only — Unchanged)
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
              <div className="flex flex-col">
                <span className="font-['Outfit',sans-serif] font-black text-xl tracking-tight text-white leading-none">
                  {brandName}
                </span>
                <span className="text-[11px] font-semibold text-emerald-300/90 leading-tight mt-0.5">
                  Earn Money Online
                </span>
              </div>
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
  // PUBLIC WEBSITE LANDING PAGE (Royal Blue & Orange Mobile-First Design)
  // ==========================================================================
  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-gradient-to-b from-[#1746BA] via-[#2047AE] to-[#163895] text-white flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-[#FF941C] selection:text-white">
      {/* 1. STICKY DEEP ROYAL BLUE HEADER */}
      <header className="sticky top-0 z-40 bg-[#153794]/95 backdrop-blur-md border-b border-white/15 shadow-[0_6px_24px_-8px_rgba(6,19,64,0.6)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: App Logo + Name + Subtitle */}
          <a
            href="#top"
            className="flex items-center gap-2.5 min-w-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF941C] rounded-xl"
          >
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#3B82F6] via-[#2563EB] to-[#1338A0] border border-white/30 shadow-[0_4px_14px_rgba(7,22,74,0.45)] flex items-center justify-center shrink-0">
              {config?.logoUrl ? (
                <img
                  src={config.logoUrl}
                  alt={frontPageBrandName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 object-contain rounded-lg"
                />
              ) : (
                <Zap className="w-5 h-5 text-[#FFB03B] fill-[#FFB03B]" />
              )}
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-['Outfit',sans-serif] font-black text-lg sm:text-xl tracking-tight text-white whitespace-nowrap">
                {frontPageBrandName}
              </span>
              <span className="text-[11px] sm:text-xs font-semibold text-[#CBE0FF] tracking-wide mt-0.5 whitespace-nowrap">
                Earn Money Online
              </span>
            </span>
          </a>

          {/* Desktop Navigation Links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-[#D6E6FF]"
          >
            <a
              href="#features"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#why-choose"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Why Us
            </a>
            <a
              href="#recharge-rebate"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Rebate
            </a>
          </nav>

          {/* Right: Orange Download Button */}
          <a
            href={apkDownloadUrl}
            download="RAZY-PAY.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 sm:px-5 rounded-full bg-gradient-to-b from-[#FF9F29] via-[#FF8C14] to-[#EE6E00] hover:from-[#FFAB42] hover:to-[#F77A08] active:scale-[0.97] text-white font-['Outfit',sans-serif] font-extrabold text-sm tracking-wide shadow-[0_6px_18px_-3px_rgba(244,119,0,0.6),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Download className="w-4 h-4 stroke-[2.5] shrink-0" />
            <span>Download</span>
          </a>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main id="top" className="flex-1 w-full">
        {/* 2. HERO SECTION */}
        <section className="relative overflow-hidden pt-7 pb-8 sm:pt-12 sm:pb-12">
          {/* Ambient Royal Blue Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_75%_65%_at_50%_20%,rgba(96,165,250,0.32),rgba(32,71,174,0))]"
          />

          <div className="relative max-w-4xl mx-auto px-4 sm:px-6 flex flex-col items-center text-center">
            {/* Large Centered Uppercase Heading */}
            <h1 className="font-['Outfit',sans-serif] font-black uppercase text-white tracking-tight leading-[1.08] text-[30px] sm:text-[42px] lg:text-[52px] max-w-[340px] sm:max-w-2xl [text-wrap:balance] drop-shadow-[0_4px_14px_rgba(8,24,84,0.42)]">
              TO GET RUPEE BY EASY TASK
            </h1>

            {/* Centered Large 3D Blue Illustration */}
            <div className="relative w-full max-w-[340px] sm:max-w-[440px] lg:max-w-[490px] mt-4 mb-5 sm:mt-6 sm:mb-7 flex items-center justify-center">
              {!heroImgFailed ? (
                <img
                  src={heroTasksIllustration}
                  alt="3D blue illustration of online tasks, verified documents, and Indian Rupee earnings"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-auto aspect-[4/3] object-contain select-none transition-transform duration-300 hover:scale-[1.02] [mask-image:radial-gradient(ellipse_80%_78%_at_50%_50%,black_58%,transparent_98%)]"
                />
              ) : (
                <div className="w-full aspect-[4/3] rounded-[28px] bg-gradient-to-br from-[#2B62E6]/80 via-[#1E4BC7]/90 to-[#14379A] border border-white/20 shadow-2xl flex flex-col items-center justify-center gap-4 p-6">
                  <div className="w-20 h-20 rounded-3xl bg-white/15 border border-white/25 flex items-center justify-center shadow-lg">
                    <ShieldCheck className="w-11 h-11 text-[#FFB247]" />
                  </div>
                  <p className="font-['Outfit',sans-serif] font-bold text-lg text-white">
                    Simple Online Tasks &amp; Fast Settlement
                  </p>
                </div>
              )}
            </div>

            {/* Large Orange Gradient Download CTA */}
            <div className="w-full max-w-[310px] sm:max-w-[340px] flex flex-col items-center gap-3">
              <a
                href={apkDownloadUrl}
                download="RAZY-PAY.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[54px] py-3.5 px-7 rounded-full bg-gradient-to-b from-[#FFA02E] via-[#FF8B12] to-[#EC6C00] hover:from-[#FFAD4A] hover:to-[#F7790A] active:scale-[0.98] text-white font-['Outfit',sans-serif] font-black text-lg sm:text-xl tracking-wide shadow-[0_12px_30px_-4px_rgba(244,119,0,0.62),0_4px_12px_rgba(8,22,74,0.35),inset_0_1.5px_0_rgba(255,255,255,0.45)] flex items-center justify-center gap-2.5 transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Download className="w-5 h-5 stroke-[2.75] shrink-0" />
                <span>Download</span>
              </a>

              {/* Auto-sensed Refer Code card directly below Download button */}
              <div className="w-full rounded-2xl bg-[#13328A]/90 border border-white/25 px-4 py-3 flex items-center justify-between gap-3 shadow-[0_10px_24px_-8px_rgba(7,19,64,0.5)]">
                <div className="text-left min-w-0">
                  <span className="block text-[10px] font-bold text-[#BFD7FF] uppercase tracking-wider">
                    Refer Code
                  </span>
                  <span className="font-mono tabular-nums font-black text-lg sm:text-xl text-[#FFB84D] tracking-wider truncate block select-all leading-tight mt-0.5">
                    {displayReferralCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyReferralCode}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-[#EAF2FF] active:scale-[0.97] text-[#133288] font-['Outfit',sans-serif] font-extrabold text-xs shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF941C]"
                  aria-label="Copy refer code"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0B9350] stroke-[2.75]" />
                      <span className="text-[#0B9350]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 stroke-[2.4]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* STACKED ROUNDED DARK-BLUE CONTENT SECTIONS */}
        <div className="max-w-4xl mx-auto px-3.5 sm:px-6 pb-10 sm:pb-14 space-y-5 sm:space-y-7">
          {/* 3. FEATURES SECTION */}
          <section
            id="features"
            className="rounded-[28px] bg-gradient-to-b from-[#15358F] to-[#102974] border border-white/15 p-4 sm:p-6 shadow-[0_18px_40px_-14px_rgba(7,18,62,0.55)]"
          >
            <h2 className="font-['Outfit',sans-serif] font-extrabold text-xl sm:text-2xl text-white text-center tracking-tight mb-4 sm:mb-5">
              Earn Money Online
            </h2>

            {/* Light-Blue Rounded Inner Card with 3 Equal Columns */}
            <div className="rounded-[22px] bg-gradient-to-b from-[#E8F2FF] to-[#D4E6FF] p-3.5 sm:p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <div className="grid grid-cols-3 gap-2 sm:gap-5">
                {FEATURE_COLUMNS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col items-center text-center px-1 py-1 sm:py-2"
                    >
                      <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-white shadow-[0_8px_20px_-6px_rgba(32,71,174,0.28)] flex items-center justify-center text-[#1F51D6] mb-2.5 sm:mb-3 transition-transform duration-200 hover:-translate-y-0.5">
                        <Icon className="w-6 h-6 sm:w-8 sm:h-8 stroke-[2.2]" />
                      </div>
                      <h3 className="font-['Outfit',sans-serif] font-extrabold text-[13px] sm:text-base text-[#102970] leading-tight">
                        {item.title}
                      </h3>
                      <p className="text-[11px] sm:text-xs font-semibold text-[#3B5C9F] leading-snug mt-1">
                        {item.subtitle}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4. WHY CHOOSE OUR PLATFORM SECTION */}
          <section
            id="why-choose"
            className="rounded-[28px] bg-gradient-to-b from-[#15358F] to-[#0E266E] border border-white/15 p-4 sm:p-6 shadow-[0_18px_40px_-14px_rgba(7,18,62,0.55)] space-y-4 sm:space-y-5"
          >
            {/* White Rounded Rectangle Heading */}
            <div className="rounded-2xl bg-white py-3 px-4 sm:py-3.5 sm:px-6 shadow-[0_10px_24px_-8px_rgba(8,22,74,0.5)] text-center">
              <h2 className="font-['Outfit',sans-serif] font-extrabold text-lg sm:text-2xl text-[#133288] tracking-tight">
                Why choose our platform?
              </h2>
            </div>

            {/* Three Information Blocks */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
              {WHY_CHOOSE_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-[#1D46B3]/65 border border-white/15 p-4 sm:p-5 flex flex-col gap-2 shadow-[0_8px_20px_-10px_rgba(7,19,64,0.45)]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-xl bg-white text-[#1E4FD6] flex items-center justify-center shadow-sm shrink-0">
                        <Icon className="w-5 h-5 stroke-[2.2]" />
                      </span>
                      <h3 className="font-['Outfit',sans-serif] font-extrabold text-base sm:text-lg text-white leading-snug">
                        {item.title}
                      </h3>
                    </div>
                    <p className="text-[13px] sm:text-sm text-[#DDEAFF] leading-relaxed font-medium">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Bottom White Rounded Banner */}
            <div className="rounded-2xl bg-white py-3.5 px-4 sm:py-4 sm:px-6 shadow-[0_10px_24px_-8px_rgba(8,22,74,0.5)] text-center">
              <p className="font-['Outfit',sans-serif] font-bold text-[13px] sm:text-base text-[#133288] leading-snug">
                Join us and enjoy a simple, smooth and reliable experience!
              </p>
            </div>
          </section>

          {/* 5. RECHARGE REBATE SECTION */}
          <section
            id="recharge-rebate"
            className="rounded-[28px] bg-gradient-to-b from-[#15358F] to-[#0E266E] border border-white/15 p-4 sm:p-6 shadow-[0_18px_40px_-14px_rgba(7,18,62,0.55)] space-y-4 sm:space-y-5"
          >
            <h2 className="font-['Outfit',sans-serif] font-extrabold text-xl sm:text-2xl text-white text-center tracking-tight">
              Recharge rebate
            </h2>

            {/* Three Colorful Gradient Cards in One Horizontal Row */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
              {rebateCards.map((card) => (
                <div
                  key={card.id}
                  className={`rounded-2xl sm:rounded-3xl bg-gradient-to-b ${card.cardGradient} border border-white/25 p-3 sm:p-5 flex flex-col items-center justify-between text-center shadow-xl transition-transform duration-200 hover:-translate-y-0.5`}
                >
                  <span className="font-['Outfit',sans-serif] font-extrabold text-xs sm:text-base text-white tracking-wide whitespace-nowrap">
                    {card.level}
                  </span>

                  {/* White Pill-Shaped Percentage Box */}
                  <div className="my-2.5 sm:my-4 w-full max-w-[120px] rounded-full bg-white py-1.5 sm:py-2 px-2 sm:px-4 shadow-[0_6px_14px_-4px_rgba(0,0,0,0.28)] flex items-center justify-center">
                    <span
                      className={`font-['Outfit',sans-serif] font-black tabular-nums text-lg sm:text-3xl leading-none ${card.pillTextColor}`}
                    >
                      {card.rateText}
                    </span>
                  </div>

                  <span className="text-[10px] sm:text-xs font-bold text-white/95 leading-tight">
                    Profit Ratio
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      {/* CLEAN FOOTER WITH DOWNLOAD CTA (Front page shows Download; Login is inside APK) */}
      <footer className="bg-[#112B78] border-t border-white/15 py-5 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto flex items-center justify-center text-xs text-[#C5DCFF]">
          <a
            href={apkDownloadUrl}
            download="RAZY-PAY.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-4 rounded-full bg-white/10 hover:bg-white/20 text-white font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF941C]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download App</span>
          </a>
        </div>
      </footer>
    </div>
  );
};
