import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  BookOpen,
  ChevronRight,
  X
} from 'lucide-react';

interface HomeUserGuideProps {
  onNavigateToBuy?: () => void;
  onNavigateToSell?: () => void;
  onNavigateToProfile?: () => void;
}

export const HomeUserGuide: React.FC<HomeUserGuideProps> = () => {
  const [isErrorOpen, setIsErrorOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isErrorOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsErrorOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isErrorOpen]);

  return (
    <section aria-label="RAZY PAY User Guide">
      {/* Primary User Guide Trigger Button */}
      <button
        type="button"
        onClick={() => setIsErrorOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={isErrorOpen}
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

      {/* Error Dialog Shown On User Guide Tap */}
      {isErrorOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="user-guide-error-title"
          className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setIsErrorOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-slate-900 border border-rose-500/30 shadow-2xl shadow-black/50 p-6 text-center space-y-4 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsErrorOpen(false)}
              aria-label="Close error dialog"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
              <AlertCircle className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3
                id="user-guide-error-title"
                className="text-lg font-black text-white tracking-tight"
              >
                Error
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Unable to load User Guide right now. Please try again later.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsErrorOpen(false)}
              className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-rose-600/25 transition-all cursor-pointer active:scale-[0.98]"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
