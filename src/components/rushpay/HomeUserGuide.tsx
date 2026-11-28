import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  ShoppingBag,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  X
} from 'lucide-react';

type GuideLanguage = 'hi' | 'en';

interface GuideStep {
  id: string;
  number: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  title: Record<GuideLanguage, string>;
  subtitle: Record<GuideLanguage, string>;
  points: Record<GuideLanguage, string[]>;
  note?: Record<GuideLanguage, string>;
  actionLabel: Record<GuideLanguage, string>;
  actionType: 'buy' | 'sell' | 'profile';
}

const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'buy-rp',
    number: '01',
    icon: ShoppingBag,
    iconBg: 'bg-blue-500/15',
    iconColor: 'text-blue-400',
    title: {
      hi: 'Buy RP – 9% Commission User Guide',
      en: 'Buy RP – 9% Commission User Guide'
    },
    subtitle: {
      hi: '',
      en: ''
    },
    points: {
      hi: [
        'Open the Buy RP section in your account.',
        'Select the RP package you want to purchase.',
        'Complete the payment using the available payment method.',
        'Once your payment is successfully verified, RP will be credited to your account.',
        'Earn 9% commission on every successful purchase made by your referred users.',
        'Your commission will automatically be added to your earning balance.',
        'You can check your purchase history, commission and transaction details in your account dashboard.'
      ],
      en: [
        'Open the Buy RP section in your account.',
        'Select the RP package you want to purchase.',
        'Complete the payment using the available payment method.',
        'Once your payment is successfully verified, RP will be credited to your account.',
        'Earn 9% commission on every successful purchase made by your referred users.',
        'Your commission will automatically be added to your earning balance.',
        'You can check your purchase history, commission and transaction details in your account dashboard.'
      ]
    },
    note: {
      hi: 'Note: Commission is calculated on successful and verified purchases only.',
      en: 'Note: Commission is calculated on successful and verified purchases only.'
    },
    actionLabel: {
      hi: 'Buy RP Kholein',
      en: 'Go to Buy RP'
    },
    actionType: 'buy'
  },
  {
    id: 'sell-rp',
    number: '02',
    icon: ArrowUpRight,
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-400',
    title: {
      hi: 'SELL RP – USER GUIDE',
      en: 'SELL RP – USER GUIDE'
    },
    subtitle: {
      hi: '',
      en: ''
    },
    points: {
      hi: [
        'Open the Sell RP section from the bottom navigation bar.',
        'First, click on Add Wallet to link your payment wallet.',
        'Select your preferred payment method and enter your UPI ID.',
        'Once your wallet is linked, it will appear under Wallet Information.',
        'Click the Request button next to your linked wallet to submit your sell request.',
        'Your receipt amount will be displayed under Today’s Overview.',
        'Click Record to check your transaction history.',
        'You can manage or remove your linked wallet anytime.'
      ],
      en: [
        'Open the Sell RP section from the bottom navigation bar.',
        'First, click on Add Wallet to link your payment wallet.',
        'Select your preferred payment method and enter your UPI ID.',
        'Once your wallet is linked, it will appear under Wallet Information.',
        'Click the Request button next to your linked wallet to submit your sell request.',
        'Your receipt amount will be displayed under Today’s Overview.',
        'Click Record to check your transaction history.',
        'You can manage or remove your linked wallet anytime.'
      ]
    },
    note: {
      hi: 'Important: Make sure your UPI ID is correct before submitting a request.',
      en: 'Important: Make sure your UPI ID is correct before submitting a request.'
    },
    actionLabel: {
      hi: 'Sell RP Kholein',
      en: 'Go to Sell RP'
    },
    actionType: 'sell'
  }
];

interface HomeUserGuideProps {
  onNavigateToBuy?: () => void;
  onNavigateToSell?: () => void;
  onNavigateToProfile?: () => void;
}

export const HomeUserGuide: React.FC<HomeUserGuideProps> = () => {
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);
  const lang: GuideLanguage = 'hi';
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'buy-rp': true,
    'sell-rp': true
  });

  useEffect(() => {
    if (!isGuideOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsGuideOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isGuideOpen]);

  const toggleStep = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  return (
    <section aria-label="RAZY PAY User Guide">
      {/* Primary User Guide Trigger Button */}
      <button
        type="button"
        onClick={() => setIsGuideOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={isGuideOpen}
        className="w-full min-h-[64px] px-4 sm:px-5 py-3.5 rounded-2xl border border-slate-800 bg-slate-900/90 hover:border-blue-500/40 hover:bg-slate-900 flex items-center justify-between gap-3.5 text-left transition-all active:scale-[0.99] cursor-pointer shadow-lg shadow-black/20"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-black text-white tracking-tight">
              User Guide
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-blue-400">
          <div className="w-9 h-9 rounded-full bg-slate-800/80 flex items-center justify-center text-slate-300">
            <ChevronRight className="w-4 h-4" />
          </div>
        </div>
      </button>

      {/* Full-Screen User Guide Modal */}
      {isGuideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="User Guide"
          className="fixed inset-0 z-[60] bg-slate-950 text-slate-100 flex flex-col animate-in fade-in duration-200"
        >
          {/* Sticky Top Header */}
          <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between shadow-lg shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="font-black text-base sm:text-lg text-white tracking-tight truncate">
                User Guide
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsGuideOpen(false)}
              aria-label="Close User Guide"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded-2xl transition-all cursor-pointer border border-slate-800 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Full-Screen Scrollable Content */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6 max-w-2xl mx-auto w-full space-y-4">
            {GUIDE_STEPS.map((step) => {
              const Icon = step.icon;
              const isOpen = !!expandedIds[step.id];

              return (
                <div
                  key={step.id}
                  className="rounded-3xl bg-slate-900/90 border border-slate-800 overflow-hidden shadow-lg shadow-black/20"
                >
                  <button
                    type="button"
                    onClick={() => toggleStep(step.id)}
                    aria-expanded={isOpen}
                    className="w-full min-h-[68px] px-4 sm:px-6 py-4 flex items-center gap-3.5 text-left hover:bg-slate-800/40 active:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <div
                      className={`w-10 h-10 rounded-full ${step.iconBg} flex items-center justify-center shrink-0`}
                    >
                      <Icon className={`w-5 h-5 ${step.iconColor}`} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-black text-slate-500 tabular-nums shrink-0">
                          {step.number}
                        </span>
                        <span className="text-sm sm:text-base font-bold text-white leading-snug">
                          {step.title[lang]}
                        </span>
                      </div>
                      {step.subtitle[lang] && (
                        <p className="text-xs text-slate-400 mt-0.5 truncate">
                          {step.subtitle[lang]}
                        </p>
                      )}
                    </div>

                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 shrink-0">
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-white' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-4 sm:px-6 pb-5 pt-2 border-t border-slate-800/80 space-y-4">
                      <ol className="space-y-3">
                        {step.points[lang].map((point, index) => (
                          <li
                            key={index}
                            className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed"
                          >
                            <span className="font-bold text-blue-400 tabular-nums shrink-0 min-w-[1.25rem]">
                              {index + 1}.
                            </span>
                            <span>{point}</span>
                          </li>
                        ))}
                      </ol>

                      {step.note?.[lang] && (
                        <p className="text-xs text-amber-300/90 font-medium leading-relaxed pt-1">
                          {step.note[lang]}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sticky Bottom Close Bar */}
          <div className="p-4 bg-slate-900/95 border-t border-slate-800 shrink-0">
            <div className="max-w-2xl mx-auto">
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="w-full min-h-[48px] py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-600/25 transition-all cursor-pointer active:scale-[0.98]"
              >
                Back to Home
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
