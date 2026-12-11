/**
 * Device & Environment Detection Utilities
 * Handles compatibility detection for Android WebViews, APK converters, and external browser launch.
 */

export function isRunningInWebViewOrApp(): boolean {
  if (typeof window === 'undefined') return false;

  // 0. Explicit web/front-page override (?web=true or ?download=true)
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('web') === 'true' || params.get('download') === 'true') {
      try {
        sessionStorage.removeItem('razypay_is_apk');
      } catch {}
      return false;
    }

    // 1. Explicit query param (e.g. ?isApp=true, ?app=true, ?mode=app, ?apk=true, ?platform=android)
    if (
      params.get('isApp') === 'true' ||
      params.get('app') === 'true' ||
      params.get('mode') === 'app' ||
      params.get('apk') === 'true' ||
      params.get('env') === 'apk' ||
      params.get('platform') === 'android'
    ) {
      try {
        sessionStorage.setItem('razypay_is_apk', '1');
      } catch {}
      return true;
    }
    if (sessionStorage.getItem('razypay_is_apk') === '1') {
      return true;
    }
  } catch {}

  // 1b. Server-detected Android APK WebView cookie (via X-Requested-With package header)
  try {
    if (typeof document !== 'undefined' && /(?:^|;\s*)razypay_is_apk=1(?:;|$)/.test(document.cookie || '')) {
      try {
        sessionStorage.setItem('razypay_is_apk', '1');
      } catch {}
      return true;
    }
  } catch {}

  // 2. Standalone / TWA display mode (installed APK / TWA / PWA)
  if (
    window.matchMedia &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches)
  ) {
    return true;
  }
  if ((window.navigator as any).standalone === true) {
    return true;
  }

  // 3. User agent inspection for Android WebView / Cordova / Capacitor / Custom APK wrappers
  // Exclude social in-app browsers (WhatsApp, Facebook, Instagram, Telegram) so shared links show the Front Page Download
  const ua = window.navigator.userAgent || '';
  const isSocialInAppBrowser =
    /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Telegram|Line\/|Twitter|Snapchat|MicroMessenger/i.test(ua);

  const isWebView =
    !isSocialInAppBrowser &&
    (/\bwv\b/i.test(ua) ||
      /Version\/[0-9.]+\s+(?:Mobile\s+)?(?:Safari\/[0-9.]+\s+)?Chrome\/[0-9.]+/i.test(ua) ||
      /Android.*Version\/[0-9.]+/i.test(ua) ||
      /ReactNativeWebView|Capacitor|Cordova|RazyPayApp|RAZYPAY|RushPayApp|XYRPayApp|XYRPAY|Web2App|Website2APK|WebIntoApp|Appilix|WebViewGold|AppsGeyser|Kodular|Thunkable|Hermit|GoNative|Median|Appgyver/i.test(ua));

  if (isWebView) {
    return true;
  }

  // 4. Android native JavaScript interface
  if (
    (window as any).Android ||
    (window as any).AndroidInterface ||
    (window as any).JSBridge ||
    (window as any).isNativeApp ||
    (window as any).isAndroidApp ||
    (window as any).RAZYPAY_APP ||
    (window as any).XYRPAY_APP ||
    (window as any).flutter_inappwebview ||
    (window as any).ReactNativeWebView
  ) {
    return true;
  }

  // 5. Android app referrer (excluding standard browsers and social apps)
  if (
    document.referrer &&
    (document.referrer.startsWith('android-app://') || document.referrer.includes('upload-apk')) &&
    !/android-app:\/\/(?:com\.whatsapp|org\.telegram|com\.facebook|com\.instagram|com\.android\.chrome|com\.google\.android\.googlequicksearchbox)/i.test(
      document.referrer
    )
  ) {
    try {
      sessionStorage.setItem('razypay_is_apk', '1');
    } catch {}
    return true;
  }

  return false;
}

/**
 * Opens a URL in the device's default external browser (e.g. Chrome on Android)
 * Useful for APK converters / WebViews where Google OAuth popups are restricted
 */
export function openInExternalBrowser(url: string = window.location.href): void {
  try {
    const opened = window.open(url, '_system');
    if (opened) return;
  } catch {}

  try {
    const openedBlank = window.open(url, '_blank', 'noopener,noreferrer');
    if (openedBlank) return;
  } catch {}

  // Android Chrome Intent fallback for WebView wrappers
  try {
    const cleanUrl = url.replace(/^https?:\/\//, '');
    window.location.href = `intent://${cleanUrl}#Intent;scheme=https;action=android.intent.action.VIEW;end`;
  } catch {
    window.location.href = url;
  }
}
