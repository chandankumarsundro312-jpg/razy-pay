import React, { useState, useEffect } from 'react';
import {
  Zap,
  ArrowRight,
  ArrowDownLeft,
  Home,
  User,
  ArrowUpRight,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { ExchangeRateConfig, RushPayPlatformConfig } from '../../types/rushpay';

interface RushLandingProps {
  rates: ExchangeRateConfig;
  config: RushPayPlatformConfig;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onOpenDashboard: () => void;
  isLoggedIn: boolean;
}

export const RushLanding: React.FC<RushLandingProps> = ({
  rates,
  config,
  onOpenLogin,
  onOpenRegister,
  onOpenDashboard,
  isLoggedIn
}) => {
  const [apkAvailable, setApkAvailable] = useState<boolean | null>(null);
  const [apkDownloading, setApkDownloading] = useState<boolean>(false);
  const [apkNotice, setApkNotice] = useState<{ type: 'success' | 'info'; text: string } | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/app/apk-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setApkAvailable(Boolean(data?.available));
      })
      .catch(() => {
        if (active) setApkAvailable(false);
      });

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleDownloadApk = async () => {
    setApkNotice(null);
    setApkDownloading(true);
    try {
      let isAvailable = apkAvailable;
      if (isAvailable === null) {
        const res = await fetch('/api/app/apk-info');
        const data = res.ok ? await res.json() : null;
        isAvailable = Boolean(data?.available);
        setApkAvailable(isAvailable);
      }

      if (isAvailable) {
        const link = document.createElement('a');
        link.href = '/api/download-apk';
        link.setAttribute('download', 'RAZY-PAY.apk');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setApkNotice({ type: 'success', text: 'RAZY-PAY.apk download started!' });
        return;
      }

      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        setDeferredInstallPrompt(null);
        setApkNotice({ type: 'success', text: 'App installation started on your device.' });
        return;
      }

      setApkNotice({
        type: 'info',
        text: 'APK file abhi upload nahi hui hai. Apni signed .apk file ya direct APK link add karein.'
      });
    } catch {
      setApkNotice({
        type: 'info',
        text: 'APK download abhi available nahi hai. Kripya thodi der baad try karein.'
      });
    } finally {
      setApkDownloading(false);
    }
  };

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
              <button
                type="button"
                onClick={handleDownloadApk}
                disabled={apkDownloading}
                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/15 to-amber-500/15 hover:from-amber-500/25 hover:to-orange-500/25 text-amber-300 font-black text-sm uppercase tracking-wider shadow-lg shadow-amber-950/30 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 border border-amber-400/40 disabled:opacity-60"
              >
                {apkDownloading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>DOWNLOADING APK...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>DOWNLOAD APK</span>
                  </>
                )}
              </button>
              {apkNotice && (
                <div
                  className={`w-full p-3 rounded-2xl border text-xs font-medium flex items-start gap-2 text-left ${
                    apkNotice.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  }`}
                >
                  {apkNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  )}
                  <span>{apkNotice.text}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Navigation Bar (Navigation Niche) */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 bg-slate-900/95 backdrop-blur-lg border-t border-slate-800 px-4 py-2 shadow-2xl">
        <div className="max-w-md mx-auto grid grid-cols-4 gap-1">
          {/* 1. HOME */}
          <button
            type="button"
            onClick={isLoggedIn ? onOpenDashboard : () => {}}
            className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-blue-400 bg-blue-500/10 font-black transition-all cursor-pointer"
          >
            <Home className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">HOME</span>
          </button>

          {/* 2. BUY RP */}
          <button
            type="button"
            onClick={isLoggedIn ? onOpenDashboard : onOpenLogin}
            className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-slate-400 hover:text-slate-200 font-semibold transition-all cursor-pointer"
          >
            <ArrowUpRight className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">BUY RP</span>
          </button>

          {/* 3. SELL RP */}
          <button
            type="button"
            onClick={isLoggedIn ? onOpenDashboard : onOpenLogin}
            className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-slate-400 hover:text-slate-200 font-semibold transition-all cursor-pointer"
          >
            <ArrowDownLeft className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">SELL RP</span>
          </button>

          {/* 4. PROFILE */}
          <button
            type="button"
            onClick={isLoggedIn ? onOpenDashboard : onOpenLogin}
            className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-slate-400 hover:text-slate-200 font-semibold transition-all cursor-pointer"
          >
            <User className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-wider uppercase">PROFILE</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
