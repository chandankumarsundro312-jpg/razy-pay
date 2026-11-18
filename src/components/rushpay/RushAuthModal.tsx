import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Lock,
  Phone,
  Key,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  CheckCircle2
} from 'lucide-react';
import { rushApi } from '../../utils/rushApi';
import { fetchFullUserBackupFromFirestoreByMobile } from '../../lib/firestoreService';
import { UserProfile } from '../../types/rushpay';

interface RushAuthModalProps {
  mode?: 'login' | 'register';
  onClose: () => void;
  onSuccess: (
    user: UserProfile,
    loginRes?: {
      syncVerifier?: { verifierSalt: string; verifierHash: string };
      dashboardData?: any;
    }
  ) => void;
  onSwitchMode?: (mode: 'login' | 'register') => void;
}

export const RushAuthModal: React.FC<RushAuthModalProps> = ({
  onClose,
  onSuccess
}) => {
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Secure Server Code challenge & 5-second verification flow
  const [serverCodeStatus, setServerCodeStatus] = useState<'idle' | 'requesting' | 'verifying' | 'verified'>('idle');
  const [serverCode, setServerCode] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [codeSecondsLeft, setCodeSecondsLeft] = useState(5);
  const [pendingSubmit, setPendingSubmit] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanMobile = mobile.replace(/\D/g, '');

  // Keep latest credentials in ref for auto-submit when 5s verification finishes
  const loginRef = useRef<(tokenOverride?: string) => Promise<void>>(async () => {});
  const hasAutoLoggedInRef = useRef(false);

  const executeLogin = async (tokenOverride?: string) => {
    setError(null);
    const cleanMob = mobile.replace(/\D/g, '');
    if (!cleanMob || cleanMob.length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    if (!password || password.length < 4) {
      setError('Please enter a password (at least 4 characters).');
      return;
    }

    const activeToken = tokenOverride || verificationToken;
    if (!activeToken) {
      setError('Please verify your Server Code first.');
      return;
    }

    setIsLoading(true);
    try {
      let pendingRef: string | undefined = undefined;
      try {
        const stored = localStorage.getItem('rush_pending_ref');
        if (stored) pendingRef = stored.trim().toUpperCase();
      } catch {
        // ignore
      }

      // If user isn't on local server yet (e.g. cold restart), check Cloud Firestore backup first
      let firestoreBackup: any = undefined;
      try {
        const existsOnServer = await rushApi.checkMobileExists(cleanMob);
        if (!existsOnServer) {
          const backup = await fetchFullUserBackupFromFirestoreByMobile(cleanMob);
          if (backup) {
            firestoreBackup = backup;
          }
        }
      } catch {
        // Proceed with server login normally if Firestore lookup fails
      }

      const res = await rushApi.login(cleanMob, password, pendingRef, activeToken, firestoreBackup);
      onSuccess(res.user, {
        syncVerifier: res.syncVerifier,
        dashboardData: res.dashboardData
      });
    } catch (err: any) {
      const msg = err?.message || 'Authentication failed. Please check your credentials.';
      setError(msg);
      setPendingSubmit(false);
      if (msg.toLowerCase().includes('server code')) {
        setServerCodeStatus('idle');
        setServerCode('');
        setChallengeId(null);
        setVerificationToken(null);
        setCodeSecondsLeft(5);
        hasAutoLoggedInRef.current = false;
      }
    } finally {
      setIsLoading(false);
    }
  };

  loginRef.current = executeLogin;

  // Reset Server Code verification when mobile number changes
  useEffect(() => {
    setServerCodeStatus('idle');
    setServerCode('');
    setChallengeId(null);
    setVerificationToken(null);
    setCodeSecondsLeft(5);
    setPendingSubmit(false);
    hasAutoLoggedInRef.current = false;
  }, [cleanMobile]);

  // 5-second countdown followed by backend Secure Server Code verification
  useEffect(() => {
    if (serverCodeStatus !== 'verifying') return;

    if (codeSecondsLeft <= 0) {
      if (!challengeId || !serverCode) return;
      let cancelled = false;
      rushApi
        .verifyServerCode(cleanMobile, challengeId, serverCode)
        .then((verifyRes) => {
          if (cancelled) return;
          setVerificationToken(verifyRes.verificationToken);
          setServerCodeStatus('verified');
        })
        .catch((err: any) => {
          if (cancelled) return;
          setServerCodeStatus('idle');
          setChallengeId(null);
          setVerificationToken(null);
          setCodeSecondsLeft(5);
          setPendingSubmit(false);
          setError(err?.message || 'Server Code verification failed. Please retry.');
        });
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(() => {
      setCodeSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearTimeout(timer);
  }, [serverCodeStatus, codeSecondsLeft, challengeId, serverCode, cleanMobile]);

  // Automatically complete Sign In / Up once Server Code finishes verifying
  useEffect(() => {
    if (serverCodeStatus !== 'verified' || !verificationToken || hasAutoLoggedInRef.current) return;

    if (cleanMobile.length === 10 && password.length >= 4) {
      const timer = setTimeout(() => {
        if (hasAutoLoggedInRef.current) return;
        hasAutoLoggedInRef.current = true;
        setPendingSubmit(false);
        loginRef.current(verificationToken);
      }, 350);

      return () => clearTimeout(timer);
    } else if (pendingSubmit) {
      setPendingSubmit(false);
      loginRef.current(verificationToken);
    }
  }, [serverCodeStatus, verificationToken, pendingSubmit, cleanMobile, password]);

  const handleGetServerCode = async () => {
    setError(null);
    if (cleanMobile.length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (serverCodeStatus !== 'idle') return;

    hasAutoLoggedInRef.current = false;
    setVerificationToken(null);
    setServerCodeStatus('requesting');

    try {
      const res = await rushApi.requestServerCode(cleanMobile);
      setChallengeId(res.challengeId);
      setServerCode(res.serverCode);
      setCodeSecondsLeft(5);
      setServerCodeStatus('verifying');
    } catch (err: any) {
      setServerCodeStatus('idle');
      setError(err?.message || 'Unable to generate Server Code right now.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (cleanMobile.length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (password.length < 4) {
      setError('Please enter a password (at least 4 characters).');
      return;
    }

    // If Server Code is already verified, sign in immediately
    if (serverCodeStatus === 'verified' && verificationToken) {
      await executeLogin(verificationToken);
      return;
    }

    // Require user to tap Get Server Code first if verification hasn't started
    if (serverCodeStatus === 'idle') {
      setError('Please tap Get Server Code to verify first.');
      return;
    }

    // If countdown is already running, wait for it to finish and auto-login
    setPendingSubmit(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-2xl animate-in fade-in duration-300">
      {/* Background Decorative Ambient Glows */}
      <div className="absolute top-1/4 left-1/3 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-blue-600/20 blur-[100px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/3 translate-x-1/2 translate-y-1/2 w-80 h-80 rounded-full bg-indigo-600/20 blur-[100px] pointer-events-none" />

      {/* Floating Glass Screen Card */}
      <div className="relative w-full max-w-md rounded-3xl bg-slate-900/80 backdrop-blur-3xl border border-white/20 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8),0_0_40px_rgba(59,130,246,0.15)] text-slate-100 overflow-hidden flex flex-col">
        {/* Top Edge Reflection Highlight */}
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent pointer-events-none" />

        {/* Modal Top Glass Header */}
        <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between shrink-0 bg-white/[0.03]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-500/25 to-indigo-500/25 border border-blue-400/40 text-blue-300 flex items-center justify-center shadow-lg shadow-blue-500/10">
              <ShieldCheck className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h3 className="font-black text-base sm:text-lg text-white tracking-wide">
                SIGN IN / UP
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.12] text-slate-400 hover:text-white transition-all cursor-pointer border border-white/10 active:scale-95"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Content */}
        <div className="p-6 space-y-4">
          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 backdrop-blur-md text-rose-200 text-xs flex items-center gap-2.5 animate-in shake">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Phone Number Field */}
            <div className="space-y-1.5">
              <label className="text-slate-300 font-bold block tracking-wide">
                Mobile Number
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 flex items-center gap-1.5 pointer-events-none">
                  <Phone className="w-4 h-4 text-blue-400" />
                  <span className="text-xs font-bold text-slate-400 border-r border-white/15 pr-2">
                    +91
                  </span>
                </div>
                <input
                  type="tel"
                  required
                  autoFocus
                  maxLength={10}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="Enter 10-digit number"
                  className="w-full pl-20 pr-4 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.08] focus:bg-white/[0.1] border border-white/15 focus:border-blue-400 text-white placeholder-slate-500 focus:outline-none transition-all font-mono text-sm tracking-wider backdrop-blur-md shadow-inner"
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-1.5">
              <label className="text-slate-300 font-bold block tracking-wide">
                Password
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3.5 pointer-events-none">
                  <Key className="w-4 h-4 text-blue-400" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.08] focus:bg-white/[0.1] border border-white/15 focus:border-blue-400 text-white placeholder-slate-500 focus:outline-none transition-all backdrop-blur-md shadow-inner text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Secure Server Code Field Below Password (5-second server verification) */}
            <div className="space-y-1.5">
              <label className="text-slate-300 font-bold block tracking-wide">
                Server Code
              </label>

              <div className="relative flex items-center">
                <div className="absolute left-3.5 pointer-events-none">
                  {serverCodeStatus === 'verified' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting' ? (
                    <RefreshCw className="w-4 h-4 text-blue-400 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-blue-400" />
                  )}
                </div>
                <input
                  type="text"
                  readOnly
                  value={
                    serverCodeStatus === 'verified'
                      ? '✓ Server Code Verified'
                      : serverCodeStatus === 'verifying' && codeSecondsLeft <= 2
                      ? serverCode
                      : ''
                  }
                  placeholder=""
                  className={`w-full pl-10 pr-32 py-3.5 rounded-2xl border focus:outline-none transition-all font-mono text-sm backdrop-blur-md shadow-inner cursor-default select-none ${
                    serverCodeStatus === 'verified'
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300 font-bold tracking-wider'
                      : serverCodeStatus === 'verifying' && codeSecondsLeft <= 2
                      ? 'bg-blue-500/10 border-blue-500/40 text-blue-200 font-bold tracking-[0.25em]'
                      : serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting'
                      ? 'bg-blue-500/10 border-blue-500/40 text-blue-200 placeholder-slate-400 tracking-wider'
                      : 'bg-white/[0.05] border-white/15 text-white placeholder-slate-500 tracking-wider'
                  }`}
                />
                <button
                  type="button"
                  onClick={handleGetServerCode}
                  disabled={serverCodeStatus !== 'idle' || isLoading}
                  className={`absolute right-2 px-3 py-1.5 rounded-xl text-[11px] font-bold tracking-wide transition-all border ${
                    serverCodeStatus === 'verified'
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 cursor-default'
                      : serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting'
                      ? 'bg-blue-500/15 border-blue-400/30 text-blue-300 opacity-80 cursor-wait'
                      : 'bg-blue-500/20 hover:bg-blue-500/35 border-blue-400/40 text-blue-200 hover:text-white cursor-pointer active:scale-95'
                  }`}
                >
                  {serverCodeStatus === 'verified'
                    ? 'Verified'
                    : serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting'
                    ? 'Verifying...'
                    : 'Get Server Code'}
                </button>
              </div>
            </div>

            {/* Submit Action Button */}
            <button
              type="submit"
              disabled={isLoading || pendingSubmit || !mobile || !password}
              className="w-full mt-4 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-blue-600/30 border border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-white" />
                  <span>Signing In...</span>
                </>
              ) : pendingSubmit && (serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting') ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-white" />
                  <span>Verifying Server Code...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-blue-200" />
                  <span>Sign In / Up</span>
                  <ArrowRight className="w-4 h-4 ml-0.5" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
