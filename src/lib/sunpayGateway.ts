/**
 * SunPay / SilkPay Merchant Payment Gateway Client (Server-Side Only)
 * Implements the Merchant Payin Collections & Account API specification:
 * - POST /merchant/api/payin/create
 * - POST /merchant/api/payin/query
 * - GET  /merchant/api/payin/status/:orderNo
 * - GET  /merchant/api/payin/query?orderNo=...
 * - POST /merchant/api/payin/utr/submit
 * - GET  /merchant/api/payin/list
 * - GET  /merchant/api/payin/summary
 * - GET  /merchant/api/balance
 */

export interface SunPayCreatePayinParams {
  merchantOrderNo: string;
  amountInr: number;
  payinName: string;
  payinPhone: string;
  payinEmail?: string;
  notifyUrl: string;
  returnUrl: string;
  mark?: string;
}

export interface SunPayUpiApps {
  phonepe?: string;
  gpay?: string;
  paytm?: string;
  bhim?: string;
  generic?: string;
}

export interface SunPayCreatePayinResult {
  success: boolean;
  merchantOrderNo: string;
  gatewayOrderNo?: string;
  cashierUrl?: string;
  upiIntentUrl?: string;
  upiApps?: SunPayUpiApps;
  amount?: number;
  payinState?: number;
  createdAt?: string;
  error?: string;
  raw?: any;
}

export interface SunPayQueryStatusResult {
  success: boolean;
  isPaid: boolean;
  status: string;
  payinState?: number;
  payinStateName?: string;
  merchantOrderNo?: string;
  gatewayOrderNo?: string;
  amount?: number;
  actualAmount?: number;
  feeCharged?: number;
  settleAmount?: number;
  utr?: string;
  cashierUrl?: string;
  paidAt?: string;
  data?: any;
  raw?: any;
}

export interface SunPayUtrSubmitResult {
  success: boolean;
  message?: string;
  data?: any;
  raw?: any;
}

const DEFAULT_SILKPAY_BASE_URL = 'https://api.silkpay.live';

function readEnvFlexible(candidates: string[]): string {
  for (const name of candidates) {
    const direct = process.env[name];
    if (typeof direct === 'string' && direct.trim()) {
      return direct.trim();
    }
  }
  const normalizedCandidates = new Set(
    candidates.map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ''))
  );
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalizedCandidates.has(normalizedKey)) {
      return value.trim();
    }
  }
  return '';
}

function getGatewayBaseUrl(): string {
  const raw =
    readEnvFlexible([
      'SUNPAY_BASE_URL',
      'SILKPAY_BASE_URL',
      'PAYMENT_GATEWAY_BASE_URL'
    ]) || DEFAULT_SILKPAY_BASE_URL;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return trimmed;
  } catch {
    return '';
  }
}

function getGatewayApiToken(): string {
  return readEnvFlexible([
    'SUNPAY_API_TOKEN',
    'SILKPAY_API_TOKEN',
    'silkpayapitoken',
    'sunpayapitoken',
    'UPI_GATEWAY_API_KEY',
    'BLADEPAY_BEARER_TOKEN'
  ]);
}

export function isValidHttpUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidUpiDeepLink(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /^(upi|phonepe|tez|gpay|paytmmp|bhim):\/\//i.test(trimmed);
}

function buildUpiAppsFromIntent(upiIntent?: string, data?: any): SunPayUpiApps | undefined {
  const apps: SunPayUpiApps = {};

  if (upiIntent && /^upi:\/\/pay\?/i.test(upiIntent)) {
    const queryPart = upiIntent.slice(upiIntent.indexOf('?') + 1);
    apps.generic = upiIntent;
    apps.phonepe = `phonepe://pay?${queryPart}`;
    apps.gpay = `tez://upi/pay?${queryPart}`;
    apps.paytm = `paytmmp://pay?${queryPart}`;
    apps.bhim = upiIntent;
  }

  if (data && typeof data === 'object') {
    const rawPhonePe = data.phonepe || data.phonePeUrl || data.phonepeLink;
    const rawGpay = data.gpay || data.gpayUrl || data.gpayLink || data.tez;
    const rawPaytm = data.paytm || data.paytmUrl || data.paytmLink;
    const rawBhim = data.bhim || data.bhimUrl || data.upiIntent || data.upiLink || data.deepLink;
    if (isValidUpiDeepLink(rawPhonePe) || isValidHttpUrl(rawPhonePe)) apps.phonepe = String(rawPhonePe).trim();
    if (isValidUpiDeepLink(rawGpay) || isValidHttpUrl(rawGpay)) apps.gpay = String(rawGpay).trim();
    if (isValidUpiDeepLink(rawPaytm) || isValidHttpUrl(rawPaytm)) apps.paytm = String(rawPaytm).trim();
    if (isValidUpiDeepLink(rawBhim) || isValidHttpUrl(rawBhim)) apps.bhim = String(rawBhim).trim();
  }

  return Object.keys(apps).length > 0 ? apps : undefined;
}

export function isSunPayConfigured(): boolean {
  return Boolean(getGatewayBaseUrl() && getGatewayApiToken());
}

export function getSunPayConfigStatus(): {
  configured: boolean;
  hasBaseUrl: boolean;
  hasApiToken: boolean;
  provider: string;
} {
  const hasBaseUrl = Boolean(getGatewayBaseUrl());
  const hasApiToken = Boolean(getGatewayApiToken());
  return {
    configured: hasBaseUrl && hasApiToken,
    hasBaseUrl,
    hasApiToken,
    provider: 'SunPay / SilkPay Merchant API'
  };
}

function buildAuthHeaders(includeJsonContentType = true): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${getGatewayApiToken()}`
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parsePayinStatusResponse(json: any): SunPayQueryStatusResult {
  const data = json?.data && typeof json.data === 'object' ? json.data : json || {};
  const statusStr = String(data.status || json?.status || data.payinStateName || '').toUpperCase();
  const payinState =
    data.payinState !== undefined && data.payinState !== null ? Number(data.payinState) : undefined;

  const isPaid =
    data.isPaid === true ||
    payinState === 2 ||
    statusStr === 'PAID' ||
    statusStr === 'SUCCESS' ||
    statusStr === 'COMPLETED';

  const safeCashierUrl = isValidHttpUrl(data.cashierUrl || data.paymentUrl || data.payUrl)
    ? String(data.cashierUrl || data.paymentUrl || data.payUrl).trim()
    : undefined;

  return {
    success: json?.code === 0 || json?.success === true || Boolean(data.orderNo || data.merchantOrderNo || data.gatewayOrderNo),
    isPaid,
    status: statusStr || (payinState === 2 ? 'PAID' : payinState === 4 ? 'TIMEOUT' : 'PENDING'),
    payinState,
    payinStateName: data.payinStateName,
    merchantOrderNo: data.merchantOrderNo || data.orderNo,
    gatewayOrderNo: data.gatewayOrderNo || data.channelOrderNo,
    amount: data.amount !== undefined ? Number(data.amount) : undefined,
    actualAmount: data.actualAmount !== undefined ? Number(data.actualAmount) : data.amount !== undefined ? Number(data.amount) : undefined,
    feeCharged: data.feeCharged !== undefined ? Number(data.feeCharged) : undefined,
    settleAmount: data.settleAmount !== undefined ? Number(data.settleAmount) : undefined,
    utr: data.utr || data.bankRefNo || data.trade_no || undefined,
    cashierUrl: safeCashierUrl,
    paidAt: data.paidAt,
    data,
    raw: json
  };
}

/**
 * 1. Create Payin Order (POST /merchant/api/payin/create)
 */
export async function createSunPayPayinOrder(
  params: SunPayCreatePayinParams
): Promise<SunPayCreatePayinResult> {
  const baseUrl = getGatewayBaseUrl();
  const apiToken = getGatewayApiToken();

  if (!baseUrl || !apiToken) {
    return {
      success: false,
      merchantOrderNo: params.merchantOrderNo,
      error: 'SilkPay API token (SUNPAY_API_TOKEN) is not configured in Secrets yet.'
    };
  }

  const cleanPhone = String(params.payinPhone || '9876543210').replace(/\D/g, '').slice(-10) || '9876543210';
  const payload = {
    merchantOrderNo: params.merchantOrderNo,
    amount: Number(params.amountInr).toFixed(2),
    currency: 'INR',
    payinName: (params.payinName || 'RAZY PAY Customer').trim().slice(0, 80),
    payinPhone: cleanPhone,
    payinEmail: (params.payinEmail || 'support@razypay.network').trim(),
    notifyUrl: params.notifyUrl,
    returnUrl: params.returnUrl,
    mark: params.mark || 'RAZY PAY Buy RP Order'
  };

  try {
    const res = await fetchWithTimeout(`${baseUrl}/merchant/api/payin/create`, {
      method: 'POST',
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload)
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json) {
      return {
        success: false,
        merchantOrderNo: params.merchantOrderNo,
        error: json?.msg || json?.error || `Gateway HTTP ${res.status}`,
        raw: json
      };
    }

    const data = json.data && typeof json.data === 'object' ? json.data : json;
    const rawUrl = data.cashierUrl || data.paymentUrl || data.payUrl || data.url || '';
    const cashierUrl = isValidHttpUrl(rawUrl) ? String(rawUrl).trim() : undefined;
    const rawIntent = data.upiIntent || data.upiLink || data.intentUrl || data.deepLink || data.upi || '';
    const upiIntentUrl = isValidUpiDeepLink(rawIntent) ? String(rawIntent).trim() : undefined;
    const upiApps = buildUpiAppsFromIntent(upiIntentUrl, data);
    const gatewayOrderNo = data.gatewayOrderNo || data.orderNo || undefined;

    if ((json.code === 0 || json.success === true || res.ok) && (cashierUrl || upiIntentUrl)) {
      return {
        success: true,
        merchantOrderNo: data.merchantOrderNo || params.merchantOrderNo,
        gatewayOrderNo,
        cashierUrl,
        upiIntentUrl,
        upiApps,
        amount: data.amount !== undefined ? Number(data.amount) : params.amountInr,
        payinState: data.payinState !== undefined ? Number(data.payinState) : 1,
        createdAt: data.createdAt,
        raw: json
      };
    }

    return {
      success: false,
      merchantOrderNo: params.merchantOrderNo,
      gatewayOrderNo,
      error: json.msg || json.error || 'Gateway did not return a valid cashierUrl or UPI intent',
      raw: json
    };
  } catch (err: any) {
    return {
      success: false,
      merchantOrderNo: params.merchantOrderNo,
      error: err?.name === 'AbortError' ? 'Payment gateway request timed out' : err?.message || 'Gateway connection error'
    };
  }
}

/**
 * 2. Check Payin Status with automatic callback recovery
 * Tries POST /merchant/api/payin/query -> GET /merchant/api/payin/status/:orderNo -> GET /merchant/api/payin/query?orderNo=...
 */
export async function querySunPayPayinStatus(orderNo: string): Promise<SunPayQueryStatusResult> {
  const baseUrl = getGatewayBaseUrl();
  const apiToken = getGatewayApiToken();
  const cleanOrderNo = String(orderNo || '').trim();

  if (!baseUrl || !apiToken || !cleanOrderNo) {
    return { success: false, isPaid: false, status: 'UNCONFIGURED' };
  }

  // Method 1: POST /merchant/api/payin/query
  try {
    const res = await fetchWithTimeout(`${baseUrl}/merchant/api/payin/query`, {
      method: 'POST',
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ orderNo: cleanOrderNo })
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json) {
        const parsed = parsePayinStatusResponse(json);
        if (parsed.success || parsed.isPaid) return parsed;
      }
    }
  } catch {
    // Fallback to Method 2
  }

  // Method 2: GET /merchant/api/payin/status/:orderNo
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/merchant/api/payin/status/${encodeURIComponent(cleanOrderNo)}`,
      {
        method: 'GET',
        headers: buildAuthHeaders(false)
      }
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json) {
        const parsed = parsePayinStatusResponse(json);
        if (parsed.success || parsed.isPaid) return parsed;
      }
    }
  } catch {
    // Fallback to Method 3
  }

  // Method 3: GET /merchant/api/payin/query?orderNo=...
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/merchant/api/payin/query?orderNo=${encodeURIComponent(cleanOrderNo)}`,
      {
        method: 'GET',
        headers: buildAuthHeaders(false)
      }
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json) {
        return parsePayinStatusResponse(json);
      }
    }
  } catch {
    // Exhausted all 3 query methods
  }

  return { success: false, isPaid: false, status: 'UNKNOWN' };
}

/**
 * 3. Submit 12-Digit UTR to Gateway for Accelerated Bank Reconciliation
 * POST /merchant/api/payin/utr/submit
 */
export async function submitSunPayUtr(
  merchantOrderNo: string,
  utr: string
): Promise<SunPayUtrSubmitResult> {
  const baseUrl = getGatewayBaseUrl();
  const apiToken = getGatewayApiToken();
  if (!baseUrl || !apiToken) {
    return { success: false, message: 'Gateway not configured' };
  }

  try {
    const res = await fetchWithTimeout(`${baseUrl}/merchant/api/payin/utr/submit`, {
      method: 'POST',
      headers: buildAuthHeaders(true),
      body: JSON.stringify({
        merchantOrderNo: merchantOrderNo.trim(),
        utr: utr.trim()
      })
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json && (json.code === 0 || json.success === true)) {
      return { success: true, message: json.msg || 'UTR submitted to gateway', data: json.data, raw: json };
    }
    return {
      success: false,
      message: json?.msg || json?.error || `Gateway UTR submit HTTP ${res.status}`,
      raw: json
    };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gateway UTR submit failed' };
  }
}

/**
 * 4. Admin Account & Payin Monitoring Proxies
 */
export async function getSunPayMerchantBalance(): Promise<{ success: boolean; statusCode?: number; data?: any; error?: string }> {
  const baseUrl = getGatewayBaseUrl();
  const apiToken = getGatewayApiToken();
  if (!baseUrl || !apiToken) {
    return { success: false, error: 'Payment gateway not configured in server environment' };
  }
  try {
    const res = await fetchWithTimeout(`${baseUrl}/merchant/api/balance`, {
      method: 'GET',
      headers: buildAuthHeaders(false)
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json) {
      return { success: true, statusCode: res.status, data: json.data || json };
    }
    return { success: false, statusCode: res.status, error: json?.msg || json?.error || `HTTP ${res.status}` };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to fetch merchant balance' };
  }
}

export async function getSunPayPayinSummary(): Promise<{ success: boolean; data?: any; error?: string }> {
  const baseUrl = getGatewayBaseUrl();
  const apiToken = getGatewayApiToken();
  if (!baseUrl || !apiToken) {
    return { success: false, error: 'Payment gateway not configured in server environment' };
  }
  try {
    const res = await fetchWithTimeout(`${baseUrl}/merchant/api/payin/summary`, {
      method: 'GET',
      headers: buildAuthHeaders(false)
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json) {
      return { success: true, data: json.data || json };
    }
    return { success: false, error: json?.msg || json?.error || `HTTP ${res.status}` };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to fetch payin summary' };
  }
}

export async function listSunPayPayinOrders(
  limit = 20,
  offset = 0,
  state = 'all'
): Promise<{ success: boolean; data?: any; error?: string }> {
  const baseUrl = getGatewayBaseUrl();
  const apiToken = getGatewayApiToken();
  if (!baseUrl || !apiToken) {
    return { success: false, error: 'Payment gateway not configured in server environment' };
  }
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeState = ['all', '1', '2', '4'].includes(String(state)) ? String(state) : 'all';
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/merchant/api/payin/list?limit=${safeLimit}&offset=${safeOffset}&state=${encodeURIComponent(safeState)}`,
      {
        method: 'GET',
        headers: buildAuthHeaders(false)
      }
    );
    const json = await res.json().catch(() => null);
    if (res.ok && json) {
      return { success: true, data: json.data || json };
    }
    return { success: false, error: json?.msg || json?.error || `HTTP ${res.status}` };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to list payin orders' };
  }
}
