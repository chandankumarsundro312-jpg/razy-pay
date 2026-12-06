import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarCheck,
  Users,
  Percent,
  ArrowRight
} from 'lucide-react';

interface HomePromoBannersProps {
  dailyLoginRewardInr?: number;
  referralBonusPercent?: number;
  onOpenDailyLogin: () => void;
  onNavigateToReferrals: () => void;
  onNavigateToBuy: () => void;
}

interface PromoSlide {
  id: string;
  eyebrow: string;
  headline: string;
  highlight: string;
  description: string;
  ctaLabel: string;
  gradientClass: string;
  borderClass: string;
  iconBgClass: string;
  iconColorClass: string;
  ctaClass: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
}

export const HomePromoBanners: React.FC<HomePromoBannersProps> = ({
  dailyLoginRewardInr = 5,
  referralBonusPercent = 3,
  onOpenDailyLogin,
  onNavigateToReferrals,
  onNavigateToBuy
}) => {
  // Infinite forward loop track: [slide0, slide1, slide2, clone(slide0)]
  const [trackIndex, setTrackIndex] = useState(0);
  const [isTransitionEnabled, setIsTransitionEnabled] = useState(true);
  const [sweepCounter, setSweepCounter] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const isResettingRef = useRef(false);

  const slides: PromoSlide[] = [
    {
      id: 'daily-login',
      eyebrow: 'Daily Check-In',
      headline: 'Daily Login',
      highlight: `₹${dailyLoginRewardInr}`,
      description: `Open the app every day and claim ₹${dailyLoginRewardInr} directly to your wallet.`,
      ctaLabel: 'Claim Now',
      gradientClass:
        'bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-900',
      borderClass: 'border-emerald-400/35',
      iconBgClass: 'bg-white/15 border-white/25',
      iconColorClass: 'text-emerald-200',
      ctaClass: 'bg-white text-emerald-950 hover:bg-emerald-50',
      icon: CalendarCheck,
      onClick: onOpenDailyLogin
    },
    {
      id: 'refer-bonus',
      eyebrow: 'Referral Reward',
      headline: 'Refer & Earn',
      highlight: `${referralBonusPercent}%`,
      description: `Invite friends with your referral link and earn ${referralBonusPercent}% on every verified deposit.`,
      ctaLabel: 'Refer Now',
      gradientClass:
        'bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-900',
      borderClass: 'border-blue-400/35',
      iconBgClass: 'bg-white/15 border-white/25',
      iconColorClass: 'text-blue-100',
      ctaClass: 'bg-white text-blue-950 hover:bg-blue-50',
      icon: Users,
      onClick: onNavigateToReferrals
    },
    {
      id: 'earn-commission',
      eyebrow: 'Buy RP Orders',
      headline: 'Earn Commission',
      highlight: '9%',
      description:
        'Complete Buy RP orders and receive 9% instant commission directly in your wallet.',
      ctaLabel: 'Start Now',
      gradientClass:
        'bg-gradient-to-br from-amber-500 via-orange-600 to-rose-800',
      borderClass: 'border-amber-300/40',
      iconBgClass: 'bg-white/15 border-white/25',
      iconColorClass: 'text-amber-100',
      ctaClass: 'bg-white text-orange-950 hover:bg-amber-50',
      icon: Percent,
      onClick: onNavigateToBuy
    }
  ];

  const slideCount = slides.length;
  const extendedSlides = [...slides, slides[0]];
  const logicalActiveIndex = trackIndex % slideCount;

  const snapCloneBackToStart = useCallback(() => {
    if (isResettingRef.current) return;
    isResettingRef.current = true;
    setIsTransitionEnabled(false);
    setTrackIndex(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setIsTransitionEnabled(true);
        isResettingRef.current = false;
      });
    });
  }, []);

  const advanceForward = useCallback(() => {
    if (isResettingRef.current) return;
    setIsTransitionEnabled(true);
    setSweepCounter((c) => c + 1);
    setTrackIndex((prev) => {
      if (prev >= slideCount) {
        return 1;
      }
      return prev + 1;
    });
  }, [slideCount]);

  // Auto-advance strictly forward every 5 seconds
  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      advanceForward();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isPaused, advanceForward]);

  // Safety fallback in case tab was backgrounded or reduced-motion skipped transitionend
  useEffect(() => {
    if (trackIndex !== slideCount) return;
    const fallback = window.setTimeout(() => {
      snapCloneBackToStart();
    }, 800);
    return () => window.clearTimeout(fallback);
  }, [trackIndex, slideCount, snapCloneBackToStart]);

  const handleTrackTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.propertyName !== 'transform') return;
    if (trackIndex === slideCount) {
      snapCloneBackToStart();
    }
  };

  const handleSelectDot = (idx: number) => {
    if (idx === logicalActiveIndex) return;
    setIsTransitionEnabled(true);
    setSweepCounter((c) => c + 1);
    // When currently on the last slide and tapping dot 0, slide forward into clone for seamless loop
    if (logicalActiveIndex === slideCount - 1 && idx === 0) {
      setTrackIndex(slideCount);
    } else {
      setTrackIndex(idx);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsPaused(true);
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    if (startX !== null && endX !== null) {
      const delta = startX - endX;
      if (Math.abs(delta) > 40) {
        if (delta > 0) {
          advanceForward();
        } else {
          // Swipe right: move smoothly to previous slide without rewinding across the whole strip
          if (trackIndex === 0) {
            setIsTransitionEnabled(false);
            setTrackIndex(slideCount);
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                setIsTransitionEnabled(true);
                setSweepCounter((c) => c + 1);
                setTrackIndex(slideCount - 1);
              });
            });
          } else {
            setIsTransitionEnabled(true);
            setSweepCounter((c) => c + 1);
            setTrackIndex((prev) => Math.max(0, prev - 1));
          }
        }
      }
    }
    touchStartXRef.current = null;
    setIsPaused(false);
  };

  const renderBannerCard = (
    slide: PromoSlide,
    isActiveSlide = true,
    animateGlass = true
  ) => {
    const Icon = slide.icon;
    return (
      <button
        type="button"
        onClick={slide.onClick}
        className={`relative w-full text-left overflow-hidden rounded-2xl ${slide.gradientClass} backdrop-blur-md border ${slide.borderClass} px-4 py-3.5 sm:px-4 sm:py-4 shadow-[0_12px_28px_-10px_rgba(2,6,23,0.7),inset_0_1px_0_rgba(255,255,255,0.42)] ${
          animateGlass
            ? 'transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]'
            : 'transition-none'
        } hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
          isActiveSlide
            ? 'opacity-100 scale-100 blur-0'
            : 'opacity-55 scale-[0.95] blur-[1.5px]'
        }`}
      >
        {/* Frosted Glass Top Edge Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/20 via-white/[0.04] to-black/15"
        />

        {/* Animated Diagonal Glass Screen Reflection Sweep on Active Slide */}
        {isActiveSlide && animateGlass && (
          <div
            key={`${slide.id}-sweep-${sweepCounter}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent banner-glass-sweep"
          />
        )}

        {/* Subtle Decorative Ambient Orb */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-6 -top-6 w-24 h-24 rounded-full bg-white/15 blur-2xl"
        />

        <div className="relative flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-white/85">
              {slide.eyebrow}
            </span>

            <div className="flex items-baseline gap-1.5 flex-wrap">
              <h2 className="font-['Outfit',sans-serif] font-black text-base sm:text-lg text-white tracking-tight leading-none">
                {slide.headline}
              </h2>
              <span className="font-['Outfit',sans-serif] font-black tabular-nums text-lg sm:text-xl text-yellow-200 leading-none drop-shadow-sm">
                {slide.highlight}
              </span>
            </div>

            <p className="text-[11px] sm:text-xs text-white/90 font-medium leading-snug line-clamp-1">
              {slide.description}
            </p>

            <div className="pt-0.5">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-['Outfit',sans-serif] font-extrabold text-[11px] shadow-sm transition-colors ${slide.ctaClass}`}
              >
                <span>{slide.ctaLabel}</span>
                <ArrowRight className="w-3 h-3 stroke-[2.5]" />
              </span>
            </div>
          </div>

          <div
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl border ${slide.iconBgClass} backdrop-blur-sm flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]`}
          >
            <Icon className={`w-5 h-5 sm:w-6 sm:h-6 ${slide.iconColorClass}`} />
          </div>
        </div>
      </button>
    );
  };

  return (
    <section aria-label="Featured offers" className="w-full">
      {/* Mobile & Tablet: Seamless Infinite Forward Loop Glass-Screen Carousel (5s interval) */}
      <div
        className="lg:hidden space-y-2"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="relative overflow-hidden rounded-2xl">
          <div
            onTransitionEnd={handleTrackTransitionEnd}
            className={`flex will-change-transform ${
              isTransitionEnabled
                ? 'transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]'
                : 'transition-none'
            }`}
            style={{ transform: `translateX(-${trackIndex * 100}%)` }}
          >
            {extendedSlides.map((slide, idx) => (
              <div key={`${slide.id}-${idx}`} className="w-full shrink-0">
                {renderBannerCard(
                  slide,
                  idx === trackIndex,
                  isTransitionEnabled
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Slide Indicators */}
        <div className="flex items-center justify-center gap-1.5 px-1">
          {slides.map((slide, idx) => {
            const isActive = idx === logicalActiveIndex;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => handleSelectDot(idx)}
                aria-label={`Show banner ${idx + 1}: ${slide.headline} ${slide.highlight}`}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  isActive
                    ? 'w-5 bg-blue-400'
                    : 'w-1.5 bg-slate-700 hover:bg-slate-500'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Desktop: All 3 Banners Visible Side-by-Side */}
      <div className="hidden lg:grid lg:grid-cols-3 lg:gap-3">
        {slides.map((slide) => (
          <div key={slide.id}>{renderBannerCard(slide, true, true)}</div>
        ))}
      </div>
    </section>
  );
};
