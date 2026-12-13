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
  MessageCircle
} from 'lucide-react';
import { rushApi } from '../../utils/rushApi';
import { fetchFullUserBackupFromFirestoreByMobile } from '../../lib/firestoreService';
import { UserProfile } from '../../types/rushpay';
import { DmapayLogo } from '../dmapay/DmapayLogo';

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
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  useEffect(() => {
    setActiveMode(mode);
  }, [mode]);

  const isSignUp = activeMode === 'register';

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
    setShowForgotHelp(false);
    if (onSwitchMode) onSwitchMode(nextMode);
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
      setError('Please tap Get Code to verify before continuing.');
      return;
    }

    setIsLoading(true);
    try {
      let firestoreBackup: any = undefined;
      try {
        const existsOnServer = await rushApi.checkMobileExists(cleanMob);
        if (!existsOnServer) {
          const backup = await fetchFullUserBackupFromFirestoreByMobile(cleanMob);
          if (backup) firestoreBackup = backup;
        }
      } catch {
        // Proceed with server auth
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
      setError(
        err?.message ||
          (isSignUp
            ? 'Registration failed. Please check your details.'
            : 'Login failed. Please check your mobile number and password.')
      );
      setPendingSubmit(false);
      resetServerCodeState();
    } finally {
      setIsLoading(false);
    }
  };

  authSubmitRef.current = executeAuth;

  useEffect(() => {
    resetServerCodeState();
  }, [cleanMobile]);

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
          setError(err?.message || 'Verification failed. Please retry.');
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
      setError(err?.message || 'Unable to generate verification code right now.');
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
      setError('Please tap Get Code to verify your session first.');
      return;
    }
    setPendingSubmit(true);
  };

  const suggestSignUp = !isSignUp && Boolean(error && error.toLowerCase().includes('no account found'));
  const suggestSignIn = isSignUp && Boolean(error && error.toLowerCase().includes('already exists'));

  return (
    <div className="fixed inset-0 z-50 bg-[#F5F6FA] text-[#172033] flex flex-col overflow-y-auto">
      {/* Top DMAPAY Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#E8ECF2] px-4 h-16 flex items-center">
        <div className="max-w-md w-full mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <DmapayLogo size="sm" />
            <span className="font-display font-extrabold text-lg tracking-tight text-[#172033]">
              DMAPAY
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-[#F5F6FA] hover:bg-[#E8ECF2] text-[#9299A5] hover:text-[#172033] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-md space-y-5">
          {/* Heading */}
          <div className="text-center space-y-1.5">
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#172033]">
              {isSignUp ? 'Create DMAPAY Account' : 'Sign In to DMAPAY'}
            </h1>
            <p className="text-sm text-[#9299A5]">
              {isSignUp
                ? 'Start trading IToken via verified UPI & USDT rails'
                : 'Access your IToken wallet, orders, and team earnings'}
            </p>
          </div>

          {/* Auth Card */}
          <div className="bg-white rounded-3xl border border-[#E8ECF2] shadow-[0_8px_30px_-8px_rgba(23,32,51,0.08)] p-5 sm:p-6 space-y-4">
            {/* Segmented Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F5F6FA] border border-[#E8ECF2]">
              <button
                type="button"
                onClick={() => switchPage('login')}
                className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  !isSignUp
                    ? 'bg-[#1689DC] text-white shadow-sm'
                    : 'text-[#9299A5] hover:text-[#172033]'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>
              <button
                type="button"
                onClick={() => switchPage('register')}
                className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  isSignUp
                    ? 'bg-[#1689DC] text-white shadow-sm'
                    : 'text-[#9299A5] hover:text-[#172033]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Register</span>
              </button>
            </div>

            {error && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                  <span className="font-medium leading-relaxed">{error}</span>
                </div>
                {suggestSignUp && (
                  <button
                    type="button"
                    onClick={() => switchPage('register')}
                    className="w-full py-2 rounded-xl bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
                  >
                    Create New Account
                  </button>
                )}
                {suggestSignIn && (
                  <button
                    type="button"
                    onClick={() => switchPage('login')}
                    className="w-full py-2 rounded-xl bg-[#1689DC] text-white font-bold text-xs cursor-pointer"
                  >
                    Switch to Login
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignUp && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#172033] block">Full Name</label>
                  <div className="relative flex items-center">
                    <User className="w-4 h-4 text-[#9299A5] absolute left-3.5 pointer-events-none" />
                    <input
                      type="text"
                      maxLength={60}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] text-[#172033] placeholder-[#9299A5] text-sm focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">Mobile Number</label>
                <div className="relative flex items-center">
                  <div className="absolute left-3.5 flex items-center gap-1.5 pointer-events-none">
                    <Phone className="w-4 h-4 text-[#1689DC]" />
                    <span className="text-xs font-bold text-[#9299A5] border-r border-[#DDE3EC] pr-2">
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
                    placeholder="Enter 10-digit mobile"
                    className="w-full pl-20 pr-4 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] text-[#172033] placeholder-[#9299A5] font-mono-num text-sm focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">
                  {isSignUp ? 'Create Password' : 'Password'}
                </label>
                <div className="relative flex items-center">
                  <Key className="w-4 h-4 text-[#1689DC] absolute left-3.5 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSignUp ? 'Minimum 4 characters' : 'Enter your password'}
                    className="w-full pl-10 pr-11 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] text-[#172033] placeholder-[#9299A5] text-sm focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 p-1 text-[#9299A5] hover:text-[#172033] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {!isSignUp && (
                  <div className="flex justify-end pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowForgotHelp((v) => !v)}
                      className="text-xs font-bold text-[#1689DC] hover:text-[#087ACB] cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                )}

                {showForgotHelp && !isSignUp && (
                  <div className="p-3 rounded-xl bg-[#EBF5FD] border border-[#C7E3FA] text-xs text-[#172033] space-y-2">
                    <p className="leading-relaxed">
                      For account security, password resets are verified by our official support desk using your registered mobile number.
                    </p>
                    <a
                      href="https://t.me/DMAPAYSUPPORT"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-bold text-[#087ACB] hover:underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Contact DMAPAY Official Support</span>
                    </a>
                  </div>
                )}
              </div>

              {isSignUp && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#172033] block">Confirm Password</label>
                    <div className="relative flex items-center">
                      <Lock className="w-4 h-4 text-[#1689DC] absolute left-3.5 pointer-events-none" />
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className={`w-full pl-10 pr-11 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border text-[#172033] placeholder-[#9299A5] text-sm focus:outline-none transition-colors ${
                          confirmPassword && confirmPassword !== password
                            ? 'border-rose-400 focus:border-rose-500'
                            : 'border-[#E2E8F0] focus:border-[#1689DC]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3 p-1 text-[#9299A5] hover:text-[#172033] cursor-pointer"
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {confirmPassword && confirmPassword !== password && (
                      <p className="text-xs text-rose-600 font-medium">Passwords do not match</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#172033] block">
                      Invitation Code <span className="text-[#9299A5] font-normal">(Optional)</span>
                    </label>
                    <div className="relative flex items-center">
                      <Gift className="w-4 h-4 text-[#9299A5] absolute left-3.5 pointer-events-none" />
                      <input
                        type="text"
                        maxLength={24}
                        value={referralCode}
                        onChange={(e) =>
                          setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                        }
                        placeholder="Enter team invite code"
                        className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] text-[#172033] placeholder-[#9299A5] font-mono-num text-sm focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Server Verification Code */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#172033] block">Security Verification</label>
                <div className="relative flex items-center">
                  <div className="absolute left-3.5 pointer-events-none">
                    {serverCodeStatus === 'verified' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting' ? (
                      <RefreshCw className="w-4 h-4 text-[#1689DC] animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-[#1689DC]" />
                    )}
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={
                      serverCodeStatus === 'verified'
                        ? 'Verified'
                        : serverCodeStatus === 'verifying' && codeSecondsLeft <= 2
                        ? serverCode
                        : ''
                    }
                    placeholder="Tap Get Code to verify"
                    className={`w-full pl-10 pr-28 py-3 rounded-xl border text-sm font-mono-num focus:outline-none cursor-default select-none ${
                      serverCodeStatus === 'verified'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700 font-bold'
                        : 'bg-[#F5F6FA] border-[#E2E8F0] text-[#172033] placeholder-[#9299A5]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleGetServerCode}
                    disabled={serverCodeStatus !== 'idle' || isLoading}
                    className={`absolute right-1.5 min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors ${
                      serverCodeStatus === 'verified'
                        ? 'bg-emerald-100 text-emerald-700 cursor-default'
                        : serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting'
                        ? 'bg-[#EBF5FD] text-[#1689DC] cursor-wait'
                        : 'bg-[#1689DC] hover:bg-[#087ACB] text-white cursor-pointer'
                    }`}
                  >
                    {serverCodeStatus === 'verified'
                      ? 'Done'
                      : serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting'
                      ? `${codeSecondsLeft}s...`
                      : 'Get Code'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  isLoading ||
                  pendingSubmit ||
                  !mobile ||
                  !password ||
                  (isSignUp && (!confirmPassword || confirmPassword !== password))
                }
                className="w-full min-h-[48px] mt-1 py-3.5 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{isSignUp ? 'Creating Account...' : 'Signing In...'}</span>
                  </>
                ) : pendingSubmit && (serverCodeStatus === 'verifying' || serverCodeStatus === 'requesting') ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <span>{isSignUp ? 'Register on DMAPAY' : 'Login to DMAPAY'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Bottom Switch */}
          <div className="bg-white rounded-2xl border border-[#E8ECF2] p-4 flex items-center justify-between text-xs">
            <span className="text-[#9299A5] font-medium">
              {isSignUp ? 'Already have a DMAPAY account?' : 'New to DMAPAY?'}
            </span>
            <button
              type="button"
              onClick={() => switchPage(isSignUp ? 'login' : 'register')}
              className="font-bold text-[#1689DC] hover:text-[#087ACB] cursor-pointer"
            >
              {isSignUp ? 'Sign In' : 'Create Account'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
