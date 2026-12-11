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
  CheckCircle2,
  User,
  UserPlus,
  LogIn,
  Gift,
  ArrowLeft,
  Zap,
  MessageCircle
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
  mode = 'login',
  onClose,
  onSuccess,
  onSwitchMode
}) => {
  const [activeMode, setActiveMode] = useState<'login' | 'register'>(mode);

  useEffect(() => {
    setActiveMode(mode);
  }, [mode]);

  const isSignUp = activeMode === 'register';

  // Form Fields
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState(() => {
    try {
      return (localStorage.getItem('rush_pending_ref') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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

  const authSubmitRef = useRef<(tokenOverride?: string) => Promise<void>>(async () => {});
  const hasAutoSubmittedRef = useRef(false);

  const switchPage = (nextMode: 'login' | 'register') => {
    setActiveMode(nextMode);
    if (onSwitchMode) {
      onSwitchMode(nextMode);
    }
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setServerCodeStatus('idle');
    setServerCode('');
    setChallengeId(null);
    setVerificationToken(null);
    setCodeSecondsLeft(5);
    setPendingSubmit(false);
    hasAutoSubmittedRef.current = false;
  };

  const resetServerCodeState = () => {
    setServerCodeStatus('idle');
    setServerCode('');
    setChallengeId(null);
    setVerificationToken(null);
    setCodeSecondsLeft(5);
    setPendingSubmit(false);
    hasAutoSubmittedRef.current = false;
  };

  const executeAuth = async (tokenOverride?: string) => {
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

    if (isSignUp && password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    const activeToken = tokenOverride || verificationToken;
    if (!activeToken) {
      setError('Please verify your Server Code first.');
      return;
    }

    setIsLoading(true);
    try {
      // Check Cloud Firestore backup if server doesn't have this mobile in memory yet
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
        // Proceed with server auth normally if Firestore lookup fails
      }

      if (isSignUp) {
        let effectiveRef = referralCode.trim().toUpperCase() || undefined;
        if (!effectiveRef) {
          try {
            const stored = localStorage.getItem('rush_pending_ref');
            if (stored) effectiveRef = stored.trim().toUpperCase();
          } catch {
            // ignore
          }
        }

        const res = await rushApi.register({
          mobile: cleanMob,
          fullName: fullName.trim() || undefined,
          password,
          referralCode: effectiveRef,
          verificationToken: activeToken,
          firestoreBackup
        });

        try {
          localStorage.removeItem('rush_pending_ref');
        } catch {
          // ignore
        }

        onSuccess(res.user, {
          syncVerifier: res.syncVerifier,
          dashboardData: res.dashboardData
        });
      } else {
        const res = await rushApi.login(cleanMob, password, undefined, activeToken, firestoreBackup);
        onSuccess(res.user, {
          syncVerifier: res.syncVerifier,
          dashboardData: res.dashboardData
        });
      }
    } catch (err: any) {
      const msg =
        err?.message ||
        (isSignUp
          ? 'Registration failed. Please check your details.'
          : 'Login failed. Please check your mobile number and password.');
      setError(msg);
      setPendingSubmit(false);
      // One-time verification token is consumed on server attempt — reset cleanly for retry
      resetServerCodeState();
    } finally {
      setIsLoading(false);
    }
  };

  authSubmitRef.current = executeAuth;

  // Reset Server Code verification when mobile number changes
  useEffect(() => {
    resetServerCodeState();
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
          resetServerCodeState();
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

  // Automatically complete Sign In / Sign Up once Server Code finishes verifying if form is ready
  useEffect(() => {
    if (serverCodeStatus !== 'verified' || !verificationToken || hasAutoSubmittedRef.current) return;

    const passwordsReady = isSignUp
      ? password.length >= 4 && confirmPassword.length >= 4 && password === confirmPassword
      : password.length >= 4;

    if (cleanMobile.length === 10 && passwordsReady) {
      const timer = setTimeout(() => {
        if (hasAutoSubmittedRef.current) return;
        hasAutoSubmittedRef.current = true;
        setPendingSubmit(false);
        authSubmitRef.current(verificationToken);
      }, 350);

      return () => clearTimeout(timer);
    } else if (pendingSubmit) {
      setPendingSubmit(false);
      authSubmitRef.current(verificationToken);
    }
  }, [serverCodeStatus, verificationToken, pendingSubmit, cleanMobile, password, confirmPassword, isSignUp]);

  const handleGetServerCode = async () => {
    setError(null);
    if (cleanMobile.length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (serverCodeStatus !== 'idle') return;

    hasAutoSubmittedRef.current = false;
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
    if (isSignUp && password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    if (serverCodeStatus === 'verified' && verificationToken) {
      await executeAuth(verificationToken);
      return;
    }

    if (serverCodeStatus === 'idle') {
      setError('Please tap Get Server Code to verify first.');
      return;
    }

    setPendingSubmit(true);
  };

  const suggestSignUp = !isSignUp && Boolean(error && error.toLowerCase().includes('no account found'));
  const suggestSignIn = isSignUp && Boolean(error && error.toLowerCase().includes('already exists'));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col overflow-y-auto animate-in fade-in duration-200">
      {/* Ambient Background Glow */}
      <div
        className={`fixed top-0 left-1/2 -translate-x-1/2 w-[520px] h-[320px] rounded-full blur-[120px] pointer-events-none ${
          isSignUp ? 'bg-emerald-600/15' : 'bg-blue-600/20'
        }`}
      />

      {/* Dedicated Full-Screen Top Navigation Bar */}
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/80 px-4 sm:px-6 py-3.5">
        <div className="max-w-md mx-auto flex items-center justify-between">
          {/* Back button hidden per user request */}

          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-600/30">
              <Zap className="w-4 h-4 fill-white" />
            </div>
            <span className="font-black text-sm tracking-tight text-white">RAZY PAY</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-all cursor-pointer active:scale-95"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Centered Page Body */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-md space-y-5">
          {/* Page Header Identity (Distinct for Sign In vs Sign Up) */}
          <div className="text-center space-y-2">
            <div
              className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center border shadow-xl ${
                isSignUp
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-400 shadow-emerald-500/10'
                  : 'bg-blue-500/15 border-blue-400/35 text-blue-400 shadow-blue-500/10'
              }`}
            >
              {isSignUp ? <UserPlus className="w-7 h-7" /> : <LogIn className="w-7 h-7" />}
            </div>
            <h1 className="font-black text-2xl sm:text-3xl text-white tracking-tight">
              {isSignUp ? 'Register' : 'Login'}
            </h1>
            {/* Subtitle text hidden per user request */}
          </div>

          {/* Dedicated Form Card */}
          <div className="relative rounded-3xl bg-slate-900/85 backdrop-blur-2xl border border-white/15 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)] overflow-hidden">
            <div
              className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent pointer-events-none ${
                isSignUp ? 'via-emerald-400/60' : 'via-blue-400/60'
              }`}
            />

            <div className="p-5 sm:p-6 space-y-4">
              {/* Prominent Register & Login Page Switcher Tabs */}
              <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-950/90 border border-slate-800">
                <button
                  type="button"
                  onClick={() => switchPage('register')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    isSignUp
                      ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Register</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchPage('login')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    !isSignUp
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/25'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Login</span>
                </button>
              </div>

              {error && (
                <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                    <span className="font-medium leading-relaxed">{error}</span>
                  </div>
                  {suggestSignUp && (
                    <button
                      type="button"
                      onClick={() => switchPage('register')}
                      className="w-full py-2 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Go to Register Page</span>
                    </button>
                  )}
                  {suggestSignIn && (
                    <button
                      type="button"
                      onClick={() => switchPage('login')}
                      className="w-full py-2 px-3 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/40 text-blue-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Go to Login Page</span>
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                {/* Sign Up Only: Full Name */}
                {isSignUp && (
                  <div className="space-y-1.5">
                    <label className="text-slate-300 font-bold block tracking-wide">
                      Full Name
                    </label>
                    <div className="relative flex items-center">
                      <div className="absolute left-3.5 pointer-events-none">
                        <User className="w-4 h-4 text-emerald-400" />
                      </div>
                      <input
                        type="text"
                        maxLength={60}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Enter your name"
                        className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.08] focus:bg-white/[0.1] border border-white/15 focus:border-emerald-400 text-white placeholder-slate-500 focus:outline-none transition-all text-sm"
                      />
                    </div>
                  </div>
                )}

                {/* Mobile Number Field */}
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-bold block tracking-wide">
                    Mobile Number
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 flex items-center gap-1.5 pointer-events-none">
                      <Phone className={`w-4 h-4 ${isSignUp ? 'text-emerald-400' : 'text-blue-400'}`} />
                      <span className="text-xs font-bold text-slate-400 border-r border-white/15 pr-2">
                        +91
                      </span>
                    </div>
                    <input
                      type="tel"
                      required
                      autoFocus={!isSignUp}
                      maxLength={10}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="Enter 10-digit number"
                      className={`w-full pl-20 pr-4 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.08] focus:bg-white/[0.1] border border-white/15 text-white placeholder-slate-500 focus:outline-none transition-all font-mono text-sm tracking-wider ${
                        isSignUp ? 'focus:border-emerald-400' : 'focus:border-blue-400'
                      }`}
                    />
                  </div>
                </div>

                {/* Password Field */}
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-bold block tracking-wide">
                    {isSignUp ? 'Create Password' : 'Password'}
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 pointer-events-none">
                      <Key className={`w-4 h-4 ${isSignUp ? 'text-emerald-400' : 'text-blue-400'}`} />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isSignUp ? 'Create password (min 4 chars)' : 'Enter your password'}
                      className={`w-full pl-10 pr-11 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.08] focus:bg-white/[0.1] border border-white/15 text-white placeholder-slate-500 focus:outline-none transition-all text-sm ${
                        isSignUp ? 'focus:border-emerald-400' : 'focus:border-blue-400'
                      }`}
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

                  {/* Login Only: Forgot Password -> Redirects to Telegram Live Agent Chat */}
                  {!isSignUp && (
                    <div className="flex justify-end pt-1">
                      <a
                        href="https://t.me/RAZYPAYCUSTOMER"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-400 hover:text-blue-300 transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Forgot Password?</span>
                      </a>
                    </div>
                  )}
                </div>

                {/* Sign Up Only: Confirm Password */}
                {isSignUp && (
                  <div className="space-y-1.5">
                    <label className="text-slate-300 font-bold block tracking-wide">
                      Confirm Password
                    </label>
                    <div className="relative flex items-center">
                      <div className="absolute left-3.5 pointer-events-none">
                        <Lock className="w-4 h-4 text-emerald-400" />
                      </div>
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className={`w-full pl-10 pr-11 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.08] focus:bg-white/[0.1] border text-white placeholder-slate-500 focus:outline-none transition-all text-sm ${
                          confirmPassword && confirmPassword !== password
                            ? 'border-rose-500/60 focus:border-rose-400'
                            : 'border-white/15 focus:border-emerald-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3.5 p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                        title={showConfirmPassword ? 'Hide password' : 'Show password'}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {confirmPassword && confirmPassword !== password && (
                      <p className="text-[11px] text-rose-400 font-medium pl-1">
                        Passwords do not match
                      </p>
                    )}
                  </div>
                )}

                {/* Referral Code (Optional) field hidden per user request */}

                {/* Secure Server Code Field (5-second server verification) */}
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
                        <ShieldCheck className={`w-4 h-4 ${isSignUp ? 'text-emerald-400' : 'text-blue-400'}`} />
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
                      placeholder="Tap Get Server Code"
                      className={`w-full pl-10 pr-32 py-3.5 rounded-2xl border focus:outline-none transition-all font-mono text-sm cursor-default select-none ${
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
                          : isSignUp
                          ? 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/40 text-emerald-200 hover:text-white cursor-pointer active:scale-95'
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

                {/* Primary Submit Action Button */}
                <button
                  type="submit"
                  disabled={
                    isLoading ||
                    pendingSubmit ||
                    !mobile ||
                    !password ||
                    (isSignUp && (!confirmPassword || confirmPassword !== password))
                  }
                  className={`w-full mt-2 py-3.5 rounded-2xl text-white font-black text-xs uppercase tracking-wider shadow-xl border border-white/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed ${
                    isSignUp
                      ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-blue-600 hover:from-emerald-500 hover:to-blue-500 shadow-emerald-600/25'
                      : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 shadow-blue-600/30'
                  }`}
                >
                  {isLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-white" />
                      <span>{isSignUp ? 'Registering...' : 'Logging In...'}</span>
                    </>
                  ) : pendingSubmit && (serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting') ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-white" />
                      <span>Verifying Server Code...</span>
                    </>
                  ) : isSignUp ? (
                    <>
                      <UserPlus className="w-4 h-4 text-emerald-100" />
                      <span>Register</span>
                      <ArrowRight className="w-4 h-4 ml-0.5" />
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4 text-blue-200" />
                      <span>Login</span>
                      <ArrowRight className="w-4 h-4 ml-0.5" />
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Clean Page Switch Footer */}
          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-400 font-medium">
              {isSignUp ? 'Already have an account?' : "Don't have an account?"}
            </span>
            <button
              type="button"
              onClick={() => switchPage(isSignUp ? 'login' : 'register')}
              className={`px-4 py-2 rounded-xl font-bold transition-all cursor-pointer active:scale-95 border ${
                isSignUp
                  ? 'bg-blue-500/15 hover:bg-blue-500/25 border-blue-400/35 text-blue-300'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/35 text-emerald-300'
              }`}
            >
              {isSignUp ? 'Login' : 'Register'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
