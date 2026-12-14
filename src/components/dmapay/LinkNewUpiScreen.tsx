import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Download,
  Lock,
  RefreshCw,
  ShieldCheck,
  Star
} from 'lucide-react';
import { RegisteredSettlementWallet, UserProfile } from '../../types/rushpay';
import { rushApi } from '../../utils/rushApi';

export type LinkUpiAppId =
  | 'paytm_business'
  | 'phonepe_business'
  | 'mobikwik'
  | 'paytm'
  | 'phonepe'
  | 'freecharge'
  | 'airtel'
  | 'slice'
  | 'induspay'
  | 'amazon_pay'
  | 'navi'
  | 'moneyview'
  | 'gpay_business'
  | 'bharatpe_business'
  | 'iob_upi_vyapar'
  | 'utk'
  | 'esaf_upi'
  | 'jio_finance';

export type LinkUpiAppStatus = 'featured' | 'supported' | 'unavailable';

export interface LinkUpiAppItem {
  id: LinkUpiAppId;
  name: string;
  description: string;
  status: LinkUpiAppStatus;
  supportsBuy: boolean;
  supportsSell: boolean;
  sampleHandle: string;
  playStoreUrl: string;
  brandBg: string;
}

export const LINK_UPI_APPS: LinkUpiAppItem[] = [
  {
    id: 'paytm_business',
    name: 'Paytm Business',
    description: 'High-limit merchant UPI settlements & payouts',
    status: 'featured',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'business@paytm',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.paytm.business',
    brandBg: 'bg-[#002970]'
  },
  {
    id: 'phonepe_business',
    name: 'PhonePe Business',
    description: 'Merchant QR & instant verified UPI transfers',
    status: 'featured',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'merchant@ybl',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.phonepe.app.business',
    brandBg: 'bg-[#5F259F]'
  },
  {
    id: 'mobikwik',
    name: 'MobiKwik',
    description: 'Wallet & @ikwik UPI handle supported',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'name@ikwik',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.mobikwik_new',
    brandBg: 'bg-[#0066CC]'
  },
  {
    id: 'paytm',
    name: 'Paytm',
    description: 'Personal Paytm UPI & bank settlements',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: '9876543210@paytm',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=net.one97.paytm',
    brandBg: 'bg-[#00BAF2]'
  },
  {
    id: 'phonepe',
    name: 'PhonePe',
    description: 'Standard @ybl, @ibl & @axl UPI handles',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'yourname@ybl',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.phonepe.app',
    brandBg: 'bg-[#5F259F]'
  },
  {
    id: 'freecharge',
    name: 'Freecharge',
    description: 'Axis Bank backed @freecharge UPI',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'yourname@freecharge',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.freecharge.android',
    brandBg: 'bg-[#E36C2B]'
  },
  {
    id: 'airtel',
    name: 'Airtel',
    description: 'Airtel Payments Bank @airtel UPI',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: '9876543210@airtel',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.myairtelapp',
    brandBg: 'bg-[#E40000]'
  },
  {
    id: 'slice',
    name: 'Slice',
    description: 'Slice UPI (@sliceaxis) instant transfers',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'name@sliceaxis',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=indwin.c3.shareapp',
    brandBg: 'bg-[#7B2CBF]'
  },
  {
    id: 'induspay',
    name: 'IndusPay',
    description: 'IndusInd Bank personal & merchant UPI',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'name@indus',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.mgs.induspsp',
    brandBg: 'bg-[#8B1A2B]'
  },
  {
    id: 'amazon_pay',
    name: 'Amazon Pay',
    description: 'Amazon Pay @apl UPI for Buy settlements',
    status: 'supported',
    supportsBuy: true,
    supportsSell: false,
    sampleHandle: '9876543210@apl',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=in.amazon.mShop.android.shopping',
    brandBg: 'bg-[#232F3E]'
  },
  {
    id: 'navi',
    name: 'Navi',
    description: 'Navi UPI (@naviaxis) quick verification',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'name@naviaxis',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.naviapp',
    brandBg: 'bg-[#1D1B58]'
  },
  {
    id: 'moneyview',
    name: 'MoneyView',
    description: 'MoneyView bank-linked UPI payouts',
    status: 'supported',
    supportsBuy: false,
    supportsSell: true,
    sampleHandle: 'name@okicici',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.whizdm.moneyview.loans',
    brandBg: 'bg-[#15803D]'
  },
  {
    id: 'gpay_business',
    name: 'Google Pay Business',
    description: 'Google Pay merchant instant settlement',
    status: 'featured',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'merchant@okbizaxis',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.google.android.apps.nbu.paisa.merchant',
    brandBg: 'bg-[#1A73E8]'
  },
  {
    id: 'bharatpe_business',
    name: 'BharatPe Business',
    description: 'Merchant QR & business settlement UPI',
    status: 'supported',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'bharatpe@yesbank',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.bharatpe.app',
    brandBg: 'bg-[#00A699]'
  },
  {
    id: 'iob_upi_vyapar',
    name: 'IOB UPI Vyapar',
    description: 'Indian Overseas Bank merchant UPI',
    status: 'supported',
    supportsBuy: false,
    supportsSell: true,
    sampleHandle: 'merchant@iob',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.iob.upivyapar',
    brandBg: 'bg-[#0C4DA2]'
  },
  {
    id: 'utk',
    name: 'UTK',
    description: 'Utkarsh Small Finance Bank UPI service',
    status: 'unavailable',
    supportsBuy: false,
    supportsSell: true,
    sampleHandle: 'name@utkarsh',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.mgs.utkarshbank',
    brandBg: 'bg-[#64748B]'
  },
  {
    id: 'esaf_upi',
    name: 'ESAF UPI',
    description: 'ESAF Small Finance Bank BHIM UPI',
    status: 'unavailable',
    supportsBuy: true,
    supportsSell: true,
    sampleHandle: 'name@esaf',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.esaf.upi',
    brandBg: 'bg-[#64748B]'
  },
  {
    id: 'jio_finance',
    name: 'Jio Finance',
    description: 'Jio Financial Services UPI integration',
    status: 'unavailable',
    supportsBuy: true,
    supportsSell: false,
    sampleHandle: 'name@jio',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.jio.jiomoney',
    brandBg: 'bg-[#64748B]'
  }
];

function renderUpiAppLogo(app: LinkUpiAppItem) {
  const isUnavailable = app.status === 'unavailable';
  const wrapClass = `w-11 h-11 rounded-xl ${app.brandBg} text-white flex items-center justify-center shrink-0 shadow-xs transition-opacity ${
    isUnavailable ? 'opacity-45 grayscale' : ''
  }`;

  switch (app.id) {
    case 'paytm_business':
    case 'paytm':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
            <rect x="4" y="9" width="28" height="18" rx="4.5" fill="white" fillOpacity="0.16" />
            <text
              x="18"
              y="21.5"
              textAnchor="middle"
              fill="white"
              fontSize="8.8"
              fontWeight="900"
              fontFamily="system-ui, sans-serif"
            >
              {app.id === 'paytm_business' ? 'P•B' : 'Paytm'}
            </text>
          </svg>
        </div>
      );
    case 'phonepe_business':
    case 'phonepe':
      return (
        <div className={wrapClass}>
          <div className="flex flex-col items-center leading-none">
            <span className="font-black text-lg select-none">पे</span>
            {app.id === 'phonepe_business' && (
              <span className="text-[7px] font-extrabold tracking-wider uppercase opacity-90">
                BIZ
              </span>
            )}
          </div>
        </div>
      );
    case 'mobikwik':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <path
              d="M7 25V11L18 20L29 11V25"
              stroke="white"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    case 'freecharge':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <path
              d="M21 6L10 20H18L15 30L26 16H18L21 6Z"
              fill="white"
              stroke="white"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    case 'airtel':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <path
              d="M11 23C11 16 16 11 23 11C25 11 26.5 12.2 26.5 14C26.5 18 21 20 16 20C14 20 12.5 21 12.5 23C12.5 24.5 14 25.5 16.5 25.5C20.5 25.5 23.5 23.5 25 21.5"
              stroke="white"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </svg>
        </div>
      );
    case 'slice':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <path d="M9 26L25 10V26H9Z" fill="white" fillOpacity="0.92" />
          </svg>
        </div>
      );
    case 'induspay':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <circle cx="18" cy="18" r="9" stroke="white" strokeWidth="2.5" />
            <path d="M18 12V24M13 18H23" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </div>
      );
    case 'amazon_pay':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
            <text
              x="18"
              y="19"
              textAnchor="middle"
              fill="white"
              fontSize="14"
              fontWeight="900"
              fontFamily="system-ui, sans-serif"
            >
              a
            </text>
            <path
              d="M10 23.5C14 26.5 22 26.5 26 23"
              stroke="#FF9900"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path d="M24 22.5L26.8 22.7L25.6 25.3" stroke="#FF9900" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      );
    case 'navi':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <path
              d="M10 25V11L26 25V11"
              stroke="#4ADE80"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    case 'moneyview':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <path
              d="M8 24V13L15 20L21 13L28 24"
              stroke="white"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    case 'gpay_business':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <circle cx="18" cy="18" r="9" fill="white" fillOpacity="0.18" />
            <text
              x="18"
              y="22"
              textAnchor="middle"
              fill="white"
              fontSize="12"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
            >
              G
            </text>
          </svg>
        </div>
      );
    case 'bharatpe_business':
      return (
        <div className={wrapClass}>
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
            <rect x="9" y="9" width="18" height="18" rx="4" stroke="white" strokeWidth="2.4" />
            <text
              x="18"
              y="22"
              textAnchor="middle"
              fill="white"
              fontSize="11"
              fontWeight="900"
              fontFamily="system-ui, sans-serif"
            >
              B₹
            </text>
          </svg>
        </div>
      );
    case 'iob_upi_vyapar':
      return (
        <div className={wrapClass}>
          <span className="font-display font-extrabold text-[11px] tracking-tight select-none">
            IOB
          </span>
        </div>
      );
    case 'utk':
      return (
        <div className={wrapClass}>
          <span className="font-display font-extrabold text-[11px] tracking-tight select-none">
            UTK
          </span>
        </div>
      );
    case 'esaf_upi':
      return (
        <div className={wrapClass}>
          <span className="font-display font-extrabold text-[10px] tracking-tight select-none">
            ESAF
          </span>
        </div>
      );
    case 'jio_finance':
      return (
        <div className={wrapClass}>
          <span className="font-display font-extrabold text-xs tracking-tight select-none">
            Jio
          </span>
        </div>
      );
  }
}

interface LinkNewUpiScreenProps {
  profile: UserProfile;
  existingUpiWallets: RegisteredSettlementWallet[];
  onBack: () => void;
  onRefreshData: () => Promise<void> | void;
  onLinkedSuccess: () => void;
}

export const LinkNewUpiScreen: React.FC<LinkNewUpiScreenProps> = ({
  profile,
  existingUpiWallets,
  onBack,
  onRefreshData,
  onLinkedSuccess
}) => {
  const [step, setStep] = useState<'select_app' | 'enter_details'>('select_app');
  const [initializing, setInitializing] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<LinkUpiAppId | null>(null);
  const [continuing, setContinuing] = useState(false);

  // Step 2: Real UPI Linking form state
  const [upiId, setUpiId] = useState('');
  const [holderName, setHolderName] = useState(profile.fullName || '');
  const [transactionPin, setTransactionPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setInitializing(false);
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const selectedApp = useMemo(
    () => LINK_UPI_APPS.find((app) => app.id === selectedAppId) || null,
    [selectedAppId]
  );

  const handleSelectApp = (app: LinkUpiAppItem) => {
    if (app.status === 'unavailable') return;
    setLoadError(null);
    setSelectedAppId(app.id);
  };

  const handleContinueToNextStep = async () => {
    if (!selectedApp || selectedApp.status === 'unavailable' || continuing) return;
    setLoadError(null);
    setSubmitError(null);
    setContinuing(true);
    try {
      if (existingUpiWallets.length >= 1) {
        setLoadError('Only 1 UPI account can be linked. Remove or edit your existing UPI account first.');
        return;
      }
      setStep('enter_details');
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to start UPI linking step. Please try again.');
    } finally {
      setContinuing(false);
    }
  };

  const handleHeaderBack = () => {
    if (step === 'enter_details') {
      setSubmitError(null);
      setStep('select_app');
      return;
    }
    onBack();
  };

  const handleSubmitUpiLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) {
      setSubmitError('Please select a supported UPI application first.');
      return;
    }
    setSubmitError(null);

    const cleanUpi = upiId.trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,32}$/i.test(cleanUpi)) {
      setSubmitError(`Please enter a valid UPI ID (e.g. ${selectedApp.sampleHandle}).`);
      return;
    }

    const cleanHolder = holderName.trim();
    if (cleanHolder.length < 2) {
      setSubmitError('Please enter the bank-registered account holder name.');
      return;
    }

    if (profile.hasPin && transactionPin.trim().length < 6) {
      setSubmitError('Please enter your 6-digit Transaction Password to link this UPI.');
      return;
    }

    setSubmitting(true);
    try {
      const existingAll =
        profile.savedWallets && profile.savedWallets.length > 0
          ? profile.savedWallets
          : existingUpiWallets;

      if (existingUpiWallets.length >= 1) {
        setSubmitError('Only 1 UPI account can be linked. Remove or edit your existing UPI account first.');
        setSubmitting(false);
        return;
      }

      const duplicate = existingAll.some(
        (w) => w.type === 'upi' && w.accountIdentifier.toLowerCase() === cleanUpi
      );
      if (duplicate) {
        setSubmitError('This UPI ID is already linked to your account.');
        setSubmitting(false);
        return;
      }

      const newEntry: RegisteredSettlementWallet = {
        id: `upi_${Date.now()}`,
        type: 'upi',
        title: `${selectedApp.name} UPI`,
        accountIdentifier: cleanUpi,
        holderName: cleanHolder,
        provider: selectedApp.id,
        isDefault: true,
        createdAt: new Date().toISOString()
      };

      const nextWallets = [...existingAll, newEntry];
      const res = await rushApi.saveWalletSettings({
        upiId: cleanUpi,
        upiHolderName: cleanHolder,
        savedWallets: nextWallets,
        transactionPin: profile.hasPin ? transactionPin.trim() : undefined
      });

      if (!res?.success) {
        throw new Error(res?.message || 'Could not verify and save UPI details.');
      }

      await onRefreshData();
      onLinkedSuccess();
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to link UPI account. Please verify your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-5rem)] bg-[#F5F6FA] flex flex-col">
      {/* Top Bar: Back arrow on top-left, centered "Link New UPI" heading */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E8ECF2] px-3 h-14 flex items-center justify-between">
        <button
          type="button"
          onClick={handleHeaderBack}
          aria-label="Go back"
          className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-[#F5F6FA] text-[#172033] flex items-center justify-center transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <h1 className="font-display font-extrabold text-base sm:text-lg text-[#172033] text-center truncate px-2">
          Link New UPI
        </h1>

        <div className="w-11 shrink-0" aria-hidden="true" />
      </header>

      {/* Main Content Container */}
      <div className="flex-1 w-full max-w-2xl mx-auto px-3 sm:px-4 pt-3 pb-4 flex flex-col">
        {step === 'select_app' ? (
          /* White Rounded Bottom-Sheet-Style Panel */
          <section
            aria-label="Supported UPI Applications"
            className="flex-1 bg-white rounded-3xl border border-[#E8ECF2] shadow-[0_8px_30px_-8px_rgba(23,32,51,0.08)] flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200"
          >
            {/* Bottom-sheet top grab handle + subtitle */}
            <div className="px-4 pt-3 pb-3 border-b border-[#F1F4F9] shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-[#DCE3EE] mx-auto mb-2.5" />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#5B6474]">
                  Select your UPI app to continue linking
                </p>
                <span className="text-[11px] font-bold text-[#1689DC] whitespace-nowrap">
                  {LINK_UPI_APPS.filter((a) => a.status !== 'unavailable').length} Supported
                </span>
              </div>
            </div>

            {loadError && (
              <div className="mx-4 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2 shrink-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{loadError}</span>
              </div>
            )}

            {/* Vertically Scrollable UPI Application List */}
            {initializing ? (
              <div className="flex-1 py-16 flex flex-col items-center justify-center gap-2.5 text-[#9299A5]">
                <RefreshCw className="w-6 h-6 animate-spin text-[#1689DC]" />
                <p className="text-xs font-semibold">Loading UPI applications...</p>
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label="Choose a UPI application"
                className="flex-1 max-h-[calc(100dvh-16.5rem)] sm:max-h-[60vh] overflow-y-auto overscroll-contain scroll-smooth px-3 sm:px-4 py-2 space-y-2"
              >
                {LINK_UPI_APPS.map((app) => {
                  const isFeatured = app.status === 'featured';
                  const isUnavailable = app.status === 'unavailable';
                  const isSelected = selectedAppId === app.id;

                  return (
                    <div
                      key={app.id}
                      role="radio"
                      aria-checked={isSelected}
                      aria-disabled={isUnavailable}
                      tabIndex={isUnavailable ? -1 : 0}
                      onClick={() => handleSelectApp(app)}
                      onKeyDown={(e) => {
                        if (!isUnavailable && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          handleSelectApp(app);
                        }
                      }}
                      className={`rounded-2xl border p-3 sm:p-3.5 flex items-center justify-between gap-2.5 sm:gap-3 transition-all ${
                        isUnavailable
                          ? 'bg-[#F8FAFC] border-[#EDF1F7] opacity-70 cursor-not-allowed'
                          : isSelected
                          ? 'bg-[#F2F8FE] border-[#1689DC] shadow-[0_2px_10px_-2px_rgba(22,137,220,0.18)] cursor-pointer'
                          : 'bg-white border-[#E8ECF2] hover:border-[#CBD5E1] hover:bg-[#FAFBFD] cursor-pointer'
                      }`}
                    >
                      {/* Left: Logo + Info */}
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        {renderUpiAppLogo(app)}

                        <div className="min-w-0 flex-1 space-y-1">
                          {/* Application Name + Featured / Disabled indicators */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span
                              className={`text-sm leading-tight truncate ${
                                isUnavailable
                                  ? 'font-semibold text-[#9CA3AF]'
                                  : isFeatured
                                  ? 'font-extrabold text-[#D97706]'
                                  : 'font-bold text-[#172033]'
                              }`}
                            >
                              {app.name}
                            </span>

                            {isUnavailable && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E5E7EB] text-[#6B7280] text-[10px] font-bold whitespace-nowrap">
                                <Ban className="w-2.5 h-2.5" />
                                <span>Unavailable</span>
                              </span>
                            )}
                          </div>

                          {/* Featured Row: "Fastest Transactions" + 5 Gold Stars */}
                          {isFeatured && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <div
                                className="inline-flex items-center gap-0.5"
                                aria-label="5 out of 5 stars"
                              >
                                {[0, 1, 2, 3, 4].map((starIdx) => (
                                  <Star
                                    key={starIdx}
                                    className="w-3 h-3 fill-[#F59E0B] text-[#F59E0B]"
                                  />
                                ))}
                              </div>
                              <span className="text-[11px] font-bold text-[#B45309]">
                                Fastest Transactions
                              </span>
                            </div>
                          )}

                          {/* Short description */}
                          <p
                            className={`text-xs leading-snug line-clamp-2 ${
                              isUnavailable ? 'text-[#9CA3AF]' : 'text-[#64748B]'
                            }`}
                          >
                            {app.description}
                          </p>

                          {/* Sell & Buy badges wherever applicable */}
                          {(app.supportsBuy || app.supportsSell) && (
                            <div className="flex items-center gap-1.5 pt-0.5">
                              {app.supportsBuy && (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                                    isUnavailable
                                      ? 'bg-[#EEF2F6] text-[#9CA3AF]'
                                      : 'bg-[#EBF5FD] text-[#087ACB]'
                                  }`}
                                >
                                  Buy
                                </span>
                              )}
                              {app.supportsSell && (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                                    isUnavailable
                                      ? 'bg-[#EEF2F6] text-[#9CA3AF]'
                                      : 'bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  Sell
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right: Blue Download button + Circular Radio Selection */}
                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <a
                          href={app.playStoreUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Download ${app.name} from Google Play`}
                          className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] active:scale-[0.97] text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs transition-all whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>

                        <button
                          type="button"
                          disabled={isUnavailable}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectApp(app);
                          }}
                          aria-label={
                            isUnavailable
                              ? `${app.name} is unavailable`
                              : `Select ${app.name}`
                          }
                          className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                            isUnavailable ? 'cursor-not-allowed' : 'cursor-pointer'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                              isUnavailable
                                ? 'border-[#D1D5DB] bg-[#F3F4F6]'
                                : isSelected
                                ? 'border-[#1689DC] bg-[#1689DC]'
                                : 'border-[#CBD5E1] bg-white'
                            }`}
                          >
                            {isSelected && !isUnavailable && (
                              <span className="w-2 h-2 rounded-full bg-white" />
                            )}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Continue Footer (shown cleanly once an application is selected) */}
            {selectedApp && (
              <div className="p-3.5 sm:p-4 border-t border-[#E8ECF2] bg-white shrink-0 animate-in fade-in slide-in-from-bottom-2 duration-150">
                <div className="flex items-center justify-between text-xs text-[#5B6474] mb-2.5 px-1">
                  <span>
                    Selected:{' '}
                    <strong className="text-[#172033]">{selectedApp.name}</strong>
                  </span>
                  <span className="text-[11px] text-[#1689DC] font-semibold">
                    Step 1 of 2
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleContinueToNextStep}
                  disabled={continuing}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] active:scale-[0.99] text-white font-display font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                >
                  {continuing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Preparing...</span>
                    </>
                  ) : (
                    <>
                      <span>Continue</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            )}
          </section>
        ) : (
          /* Step 2: Real UPI Account Details & Server Linking Step */
          <section
            aria-label="Enter UPI Linking Details"
            className="bg-white rounded-3xl border border-[#E8ECF2] shadow-[0_8px_30px_-8px_rgba(23,32,51,0.08)] overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200"
          >
            <div className="px-4 pt-3 pb-3 border-b border-[#F1F4F9]">
              <div className="w-10 h-1.5 rounded-full bg-[#DCE3EE] mx-auto mb-2.5" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#5B6474]">
                  Enter your {selectedApp?.name || 'UPI'} details
                </span>
                <span className="text-[11px] font-bold text-[#1689DC]">Step 2 of 2</span>
              </div>
            </div>

            {selectedApp && (
              <div className="mx-4 mt-4 p-3.5 rounded-2xl bg-[#F8FBFF] border border-[#DCEBFB] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {renderUpiAppLogo(selectedApp)}
                  <div className="min-w-0">
                    <div
                      className={`text-sm truncate ${
                        selectedApp.status === 'featured'
                          ? 'font-extrabold text-[#D97706]'
                          : 'font-bold text-[#172033]'
                      }`}
                    >
                      {selectedApp.name}
                    </div>
                    <div className="text-xs text-[#64748B] truncate">
                      {selectedApp.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('select_app')}
                  className="text-xs font-bold text-[#1689DC] hover:text-[#087ACB] px-2.5 py-1.5 rounded-lg hover:bg-white transition-colors shrink-0 cursor-pointer"
                >
                  Change
                </button>
              </div>
            )}

            <form onSubmit={handleSubmitUpiLink} className="p-4 sm:p-5 space-y-4">
              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="link-upi-id" className="text-xs font-bold text-[#172033] block">
                  UPI ID (VPA)
                </label>
                <input
                  id="link-upi-id"
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder={`e.g. ${selectedApp?.sampleHandle || 'yourname@ybl'}`}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] font-mono-num text-sm text-[#172033] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="link-holder-name" className="text-xs font-bold text-[#172033] block">
                  Account Holder Name
                </label>
                <input
                  id="link-holder-name"
                  type="text"
                  required
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="Exact name registered with bank/UPI"
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] text-sm text-[#172033] focus:outline-none"
                />
              </div>

              {profile.hasPin && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="link-tx-pin"
                    className="text-xs font-bold text-[#172033] flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#1689DC]" />
                    <span>6-Digit Transaction Password</span>
                  </label>
                  <input
                    id="link-tx-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={transactionPin}
                    onChange={(e) => setTransactionPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit PIN"
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F5F6FA] focus:bg-white border border-[#E2E8F0] focus:border-[#1689DC] font-mono-num text-sm tracking-widest text-[#172033] focus:outline-none"
                  />
                </div>
              )}

              <div className="rounded-xl bg-[#F5F6FA] border border-[#E8ECF2] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#5B6474]">
                <ShieldCheck className="w-4 h-4 text-[#1689DC] shrink-0" />
                <span>Your UPI ID is verified and saved securely on the DMAPAY server.</span>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStep('select_app')}
                  disabled={submitting}
                  className="min-h-[48px] px-4 rounded-xl bg-[#F5F6FA] hover:bg-[#E8ECF2] text-[#172033] font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] text-white font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Linking UPI...</span>
                    </>
                  ) : (
                    <span>Verify &amp; Link UPI</span>
                  )}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </div>
  );
};
