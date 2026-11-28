import React, { useMemo } from 'react';
import {
  Zap,
  ArrowRight,
  ArrowDownLeft,
  Home,
  User,
  ArrowUpRight,
  Download
} from 'lucide-react';
import { ExchangeRateConfig, RushPayPlatformConfig } from '../../types/rushpay';
import { isRunningInWebViewOrApp } from '../../utils/device';

const APK_DOWNLOAD_LINK =
  'https://github.com/chandankumarsundro312-jpg/RAZY---PAY-/raw/refs/heads/main/app-release%20(1).apk';

interface RushLandingProps {
  rates: ExchangeRateConfig;
  config: RushPayPlatformConfig;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onOpenDashboard: () => void;
  isLoggedIn: boolean;
}

export const RushLanding: React.FC<RushLandingProps> = ({
  onOpenLogin,
  onOpenRegister,
  onOpenDashboard,
  isLoggedIn
}) => {
  const isRunningInApk = useMemo(() => isRunningInWebViewOrApp(), []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Main Header / Nav */}
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between">
          {/* Brand Logo */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-600/30">
              <Zap className="w-6 h-6 fill-white" />
            </div>
            <div>
              <span className="font-black text-xl tracking-tight text-white flex items-center gap-1.5">
                RAZY PAY
              </span>
            </div>
          </div>

          {/* Action CTAs (Top header) - 'Go to Dashboard' hidden per request */}
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(37,99,235,0.25),rgba(255,255,255,0))]"></div>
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
              {!isRunningInApk && (
                <a
                  href={APK_DOWNLOAD_LINK}
                  download="RAZY-PAY.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/15 to-amber-500/15 hover:from-amber-500/25 hover:to-orange-500/25 text-amber-300 font-black text-sm uppercase tracking-wider shadow-lg shadow-amber-950/30 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 border border-amber-400/40"
                >
                  <Download className="w-4 h-4" />
                  <span>DOWNLOAD</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Navigation Bar (HOME, BUY RP, SELL RP, PROFILE) hidden on Login/Register screen per user request */}
    </div>
  );
};
