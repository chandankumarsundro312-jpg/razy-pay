// RushPay Client API Service
import {
  UserProfile,
  WalletBalances,
  BuyOrder,
  SellWithdrawRequest,
  LedgerEntry,
  ExchangeRateConfig,
  RushPayPlatformConfig,
  NotificationRecord,
  TaskProgressStatus,
  UnifiedOrderRecord,
  OrderRewardsStatus,
  DailyLoginStatus,
  RegisteredSettlementWallet,
  PromoBannerItem,
  MarketplaceOrderOffer,
  ITokenTransferRecord,
  UserOrderSizePreference,
  TeamDashboardSummary
} from '../types/rushpay';

const STORAGE_KEY = 'rps_token';
const USER_KEY = 'rps_user';
const DASHBOARD_CACHE_KEY = 'rps_dashboard_cache';
const COOKIE_TOKEN_KEY = 'rps_tok_bak';
const COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 90; // 90 days
const IDB_NAME = 'razypay_auth_db';
const IDB_STORE = 'session_kv';

// In-memory mirror so rapid calls never fail even if localStorage is temporarily locked
let memoryToken: string | null = null;

function isInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function readCookieValue(name: string): string | null {
  try {
    if (typeof document === 'undefined' || !document.cookie) return null;
    const prefix = `${name}=`;
    const parts = document.cookie.split(';');
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeCookieBackup(token: string): void {
  try {
    if (typeof document === 'undefined' || !token) return;
    const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
    const expires = new Date(Date.now() + COOKIE_MAX_AGE_SEC * 1000).toUTCString();
    const sameSite = isHttps && isInsideIframe() ? 'SameSite=None' : 'SameSite=Lax';
    const secureFlag = isHttps ? '; Secure' : '';
    document.cookie = `${COOKIE_TOKEN_KEY}=${encodeURIComponent(token)}; path=/; max-age=${COOKIE_MAX_AGE_SEC}; expires=${expires}; ${sameSite}${secureFlag}`;
  } catch {
    // ignore cookie errors in restricted contexts
  }
}

function clearCookieBackup(): void {
  try {
    if (typeof document === 'undefined') return;
    const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
    const secureFlag = isHttps ? '; Secure' : '';
    for (const sameSite of ['SameSite=Lax', 'SameSite=None']) {
      document.cookie = `${COOKIE_TOKEN_KEY}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; ${sameSite}${secureFlag}`;
    }
  } catch {
    // ignore
  }
}

// Durable IndexedDB backup (persists to SQLite in Android WebView even if localStorage is evicted)
function openAuthDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        } catch {
          // ignore
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: any): Promise<void> {
  try {
    const db = await openAuthDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  } catch {
    // ignore
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openAuthDb();
    if (!db) return null;
    return await new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as T) ?? null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

async function idbClearAll(): Promise<void> {
  try {
    const db = await openAuthDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  } catch {
    // ignore
  }
}

function readRushToken(): string | null {
  if (memoryToken) return memoryToken;
  try {
    const lsToken = localStorage.getItem(STORAGE_KEY);
    if (lsToken) {
      memoryToken = lsToken;
      return lsToken;
    }
    // Recover from cookie backup if Android WebView evicted localStorage
    const cookieToken = readCookieValue(COOKIE_TOKEN_KEY);
    if (cookieToken) {
      memoryToken = cookieToken;
      try {
        localStorage.setItem(STORAGE_KEY, cookieToken);
      } catch {
        // ignore
      }
      return cookieToken;
    }
    return null;
  } catch {
    const fallback = readCookieValue(COOKIE_TOKEN_KEY);
    if (fallback) memoryToken = fallback;
    return fallback;
  }
}

function persistTokenOnly(token: string): void {
  if (!token) return;
  memoryToken = token;
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch {
    // ignore
  }
  writeCookieBackup(token);
  idbSet(STORAGE_KEY, token).catch(() => {});
}

function clearRushSessionStorage(): void {
  memoryToken = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(DASHBOARD_CACHE_KEY);
  } catch (e) {
    console.error(e);
  }
  clearCookieBackup();
  idbClearAll().catch(() => {});
}

async function rushRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = readRushToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    credentials: 'include',
    ...options,
    headers
  });

  // Seamlessly apply sliding token renewals or cookie-recovered tokens from server
  try {
    const serverRefreshedToken = response.headers.get('X-Refreshed-Token');
    if (serverRefreshedToken && serverRefreshedToken.trim().length > 10) {
      persistTokenOnly(serverRefreshedToken.trim());
    }
  } catch {
    // ignore header read issues
  }

  let data: any = {};
  let rawText = '';
  try {
    rawText = await response.text();
    data = JSON.parse(rawText);
  } catch {
    data = {};
  }

  if (!response.ok) {
    // Check all possible error shapes
    const errorMsg =
      data.error ||
      data.message ||
      data.msg ||
      (response.status === 404
        ? 'API endpoint not reachable. Please verify server routing.'
        : response.status === 500
        ? (data.error || 'Server error processing request. Please try again.')
        : `Request failed with status ${response.status}`);

    const err = new Error(errorMsg) as Error & { status?: number; errorCode?: string };
    err.status = response.status;
    err.errorCode = typeof data.errorCode === 'string' ? data.errorCode : undefined;
    throw err;
  }
  return data as T;
}

async function rushAdminRequest<T>(path: string, adminToken: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    Authorization: `Bearer ${adminToken}`,
    ...((options.headers as Record<string, string>) || {})
  };

  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers
  });

  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export const rushApi = {
  getToken(): string | null {
    return readRushToken();
  },

  persistToken(token: string) {
    persistTokenOnly(token);
  },

  setSession(token: string, user: UserProfile) {
    memoryToken = token;
    try {
      localStorage.setItem(STORAGE_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch (e) {
      console.error(e);
    }
    writeCookieBackup(token);
    idbSet(STORAGE_KEY, token).catch(() => {});
    idbSet(USER_KEY, user).catch(() => {});
  },

  setCachedDashboard(dashboard: any) {
    if (!dashboard || !dashboard.profile) return;
    try {
      // Keep cached dashboard compact so it never hits storage quota
      const compact = {
        ...dashboard,
        recentOrders: Array.isArray(dashboard.recentOrders) ? dashboard.recentOrders.slice(0, 25) : [],
        recentWithdrawals: Array.isArray(dashboard.recentWithdrawals) ? dashboard.recentWithdrawals.slice(0, 25) : [],
        recentLedger: Array.isArray(dashboard.recentLedger) ? dashboard.recentLedger.slice(0, 30) : [],
        unifiedOrders: Array.isArray(dashboard.unifiedOrders) ? dashboard.unifiedOrders.slice(0, 30) : []
      };
      localStorage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify(compact));
      idbSet(DASHBOARD_CACHE_KEY, compact).catch(() => {});
    } catch {
      // ignore quota errors
    }
  },

  getCachedDashboard(): any | null {
    try {
      const raw = localStorage.getItem(DASHBOARD_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.profile && parsed.wallet ? parsed : null;
    } catch {
      return null;
    }
  },

  async hydrateSessionFromDurableStorage(): Promise<{
    token: string | null;
    user: UserProfile | null;
    dashboard: any | null;
  }> {
    let token = readRushToken();
    let user = this.getStoredUser();
    let dashboard = this.getCachedDashboard();

    if (!token) {
      const idbToken = await idbGet<string>(STORAGE_KEY);
      if (idbToken && typeof idbToken === 'string') {
        token = idbToken;
        persistTokenOnly(idbToken);
      }
    }
    if (!user) {
      const idbUser = await idbGet<UserProfile>(USER_KEY);
      if (idbUser && idbUser.id) {
        user = idbUser;
        try {
          localStorage.setItem(USER_KEY, JSON.stringify(idbUser));
        } catch {
          // ignore
        }
      }
    }
    if (!dashboard) {
      const idbDash = await idbGet<any>(DASHBOARD_CACHE_KEY);
      if (idbDash && idbDash.profile && idbDash.wallet) {
        dashboard = idbDash;
        try {
          localStorage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify(idbDash));
        } catch {
          // ignore
        }
      }
    }
    return { token, user, dashboard };
  },

  clearSession() {
    clearRushSessionStorage();
  },

  getStoredUser(): UserProfile | null {
    try {
      const u = localStorage.getItem(USER_KEY);
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  },

  request: rushRequest,

  // Auth
  async register(params: {
    mobile: string;
    fullName?: string;
    email?: string;
    password: string;
    referralCode?: string;
    verificationToken?: string;
    firestoreBackup?: any;
  }) {
    const res = await rushRequest<{
      success: boolean;
      user: UserProfile;
      token: string;
      message: string;
      isNewUser?: boolean;
      syncVerifier?: { verifierSalt: string; verifierHash: string };
      dashboardData?: any;
    }>('/api/rush/auth/register', {
      method: 'POST',
      body: JSON.stringify(params)
    });
    this.setSession(res.token, res.user);
    return res;
  },

  async requestServerCode(mobile: string) {
    return rushRequest<{
      success: boolean;
      challengeId: string;
      serverCode: string;
      expiresInSeconds: number;
    }>('/api/rush/auth/server-code', {
      method: 'POST',
      body: JSON.stringify({ mobile })
    });
  },

  async verifyServerCode(mobile: string, challengeId: string, code: string) {
    return rushRequest<{
      success: boolean;
      verificationToken: string;
      expiresAt: number;
    }>('/api/rush/auth/verify-server-code', {
      method: 'POST',
      body: JSON.stringify({ mobile, challengeId, code })
    });
  },

  async checkMobileExists(mobile: string): Promise<boolean> {
    try {
      const cleanMobile = (mobile || '').replace(/\D/g, '');
      if (cleanMobile.length < 10) return false;
      const res = await rushRequest<{ success: boolean; exists: boolean }>(
        `/api/rush/auth/exists/${encodeURIComponent(cleanMobile)}`
      );
      return Boolean(res.exists);
    } catch {
      return false;
    }
  },

  async login(
    mobile: string,
    password: string,
    referralCode?: string,
    verificationToken?: string,
    firestoreBackup?: any
  ) {
    const res = await rushRequest<{
      success: boolean;
      user: UserProfile;
      token: string;
      isNewUser?: boolean;
      syncVerifier?: { verifierSalt: string; verifierHash: string };
      dashboardData?: any;
    }>('/api/rush/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile, password, referralCode, verificationToken, firestoreBackup })
    });
    this.setSession(res.token, res.user);
    return res;
  },

  async syncBackupFromFirestore(firestoreBackup: any): Promise<{
    success: boolean;
    mergedCount: number;
    data: {
      profile: UserProfile;
      wallet: WalletBalances;
      recentOrders: BuyOrder[];
      recentWithdrawals: SellWithdrawRequest[];
      recentLedger: LedgerEntry[];
      orderRewards?: OrderRewardsStatus;
      taskProgress?: TaskProgressStatus;
      dailyLogin?: DailyLoginStatus;
      unifiedOrders?: UnifiedOrderRecord[];
      teamStats?: {
        totalInvites: number;
        totalEarnedPaise: number;
        referrals: any[];
      };
      rates: ExchangeRateConfig;
      config: RushPayPlatformConfig;
    };
  }> {
    return rushRequest('/api/rush/user/sync-backup', {
      method: 'POST',
      body: JSON.stringify({ firestoreBackup })
    });
  },

  async logout() {
    try {
      await rushRequest('/api/rush/auth/logout', { method: 'POST' });
    } catch (e) {
      // Ignored: If session already expired on server, local clean up still completes
      console.warn('Logout network notification finished or session already purged:', e);
    } finally {
      this.clearSession();
    }
  },

  // Dashboard & Wallet
  async getDashboardData(): Promise<{
    profile: UserProfile;
    wallet: WalletBalances;
    recentOrders: BuyOrder[];
    recentWithdrawals: SellWithdrawRequest[];
    recentLedger: LedgerEntry[];
    orderRewards?: OrderRewardsStatus;
    taskProgress?: TaskProgressStatus;
    dailyLogin?: DailyLoginStatus;
    unifiedOrders?: UnifiedOrderRecord[];
    teamStats?: {
      totalInvites: number;
      totalEarnedPaise: number;
      referrals: any[];
    };
    rates: ExchangeRateConfig;
    config: RushPayPlatformConfig;
  }> {
    const res = await rushRequest<{
      success: boolean;
      data: {
        profile: UserProfile;
        wallet: WalletBalances;
        recentOrders: BuyOrder[];
        recentWithdrawals: SellWithdrawRequest[];
        recentLedger: LedgerEntry[];
        orderRewards?: OrderRewardsStatus;
        taskProgress?: TaskProgressStatus;
        dailyLogin?: DailyLoginStatus;
        unifiedOrders?: UnifiedOrderRecord[];
        teamStats?: {
          totalInvites: number;
          totalEarnedPaise: number;
          referrals: any[];
        };
        rates: ExchangeRateConfig;
        config: RushPayPlatformConfig;
      };
    }>('/api/rush/user/dashboard');
    return res.data;
  },

  // PIN (6-Digit Transaction Password)
  async setPin(pin: string, oldPin?: string) {
    return rushRequest<{ success: boolean; message: string }>('/api/rush/user/pin', {
      method: 'POST',
      body: JSON.stringify(oldPin ? { pin, oldPin } : { pin })
    });
  },

  // Update Profile Username Permanently on Server
  async updateProfile(params: { fullName: string }): Promise<{ success: boolean; message: string; profile: UserProfile }> {
    const res = await rushRequest<{ success: boolean; message: string; profile: UserProfile }>('/api/rush/user/profile', {
      method: 'PUT',
      body: JSON.stringify(params)
    });
    if (res?.profile) {
      try {
        localStorage.setItem(USER_KEY, JSON.stringify(res.profile));
      } catch {
        // ignore storage errors
      }
    }
    return res;
  },

  // Apply One-Time Referral Code inside My Team
  async applyReferralCode(referralCode: string): Promise<{
    success: boolean;
    message: string;
    profile: UserProfile;
    referrerName?: string;
    referrerCode?: string;
    rewardPaise?: number;
  }> {
    const res = await rushRequest<{
      success: boolean;
      message: string;
      profile: UserProfile;
      referrerName?: string;
      referrerCode?: string;
      rewardPaise?: number;
    }>('/api/rush/user/apply-referral', {
      method: 'POST',
      body: JSON.stringify({ referralCode })
    });
    if (res?.profile) {
      try {
        localStorage.setItem(USER_KEY, JSON.stringify(res.profile));
      } catch {
        // ignore storage errors
      }
    }
    return res;
  },

  // Save Settlement Wallet / UPI ID / Multi-Wallet List Permanently
  async saveWalletSettings(params: {
    upiId?: string;
    upiHolderName?: string;
    bankAccount?: {
      accountNumber: string;
      ifscCode: string;
      bankName?: string;
      holderName?: string;
    };
    savedWallets?: RegisteredSettlementWallet[];
    deleteWalletId?: string;
    transactionPin?: string;
  }): Promise<{ success: boolean; message: string; profile: UserProfile }> {
    return rushRequest('/api/rush/user/wallet-settings', {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  async deleteSavedWallet(walletId: string): Promise<{ success: boolean; message: string; profile: UserProfile }> {
    return rushRequest(`/api/rush/user/wallet-settings/${encodeURIComponent(walletId)}`, {
      method: 'DELETE'
    });
  },

  // Buy Orders
  async createBuyOrder(params: {
    amountInr: number;
    paymentMethod: 'gateway' | 'razorpay' | 'upi_qr' | 'bank_transfer' | 'manual_review';
    notes?: string;
    planLevel?: string;
    channel?: 'upi' | 'usdt';
    offerCode?: string;
    idempotencyKey?: string;
  }): Promise<{
    success: boolean;
    order: BuyOrder;
    message: string;
    gatewayConfigured?: boolean;
    gatewayActive?: boolean;
    serverNow?: string;
  }> {
    return rushRequest('/api/rush/orders/buy', {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  // DMAPAY Marketplace Offers
  async getMarketplaceOffers(channel: 'upi' | 'usdt' = 'upi'): Promise<{
    success: boolean;
    channel: 'upi' | 'usdt';
    rewardPercent: number;
    usdtRateInr: number;
    minOrderInr: number;
    maxOrderInr: number;
    offers: MarketplaceOrderOffer[];
  }> {
    return rushRequest(`/api/rush/marketplace/offers?channel=${encodeURIComponent(channel)}`);
  },

  // DMAPAY Order Size & Auto-Selling Preferences
  async saveOrderSizePreference(params: {
    minInr?: number;
    maxInr?: number;
    autoSellingEnabled?: boolean;
  }): Promise<{ success: boolean; preference: UserOrderSizePreference; message: string }> {
    return rushRequest('/api/rush/user/order-size', {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  // DMAPAY Internal IToken Transfer
  async transferItoken(params: {
    recipientIdentifier: string;
    amountInr: number;
    pin?: string;
    note?: string;
    idempotencyKey?: string;
  }): Promise<{ success: boolean; message: string; transfer: ITokenTransferRecord; wallet: WalletBalances }> {
    return rushRequest('/api/rush/user/transfer-itoken', {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  // DMAPAY 3-Level Team Summary
  async getTeamSummary(): Promise<{ success: boolean; teamSummary: TeamDashboardSummary }> {
    return rushRequest('/api/rush/user/team');
  },

  // DMAPAY Dynamic Announcements
  async getUserAnnouncements(): Promise<{ success: boolean; announcements: NotificationRecord[] }> {
    return rushRequest('/api/rush/user/announcements');
  },

  async expireBuyOrder(orderId: string): Promise<{ success: boolean; order: BuyOrder; failed: boolean }> {
    return rushRequest(`/api/rush/orders/${orderId}/expire`, {
      method: 'POST'
    });
  },

  async checkOrderGatewayStatus(orderId: string): Promise<{
    success: boolean;
    isPaid: boolean;
    autoApproved?: boolean;
    status?: string;
    order: BuyOrder;
    message?: string;
  }> {
    return rushRequest(`/api/rush/orders/${orderId}/check-gateway-status`, {
      method: 'POST'
    });
  },

  async confirmOrderPayment(
    orderId: string,
    params: { paymentRef: string; gatewayPaymentId?: string }
  ): Promise<{ success: boolean; autoApproved?: boolean; order: BuyOrder; message: string }> {
    return rushRequest(`/api/rush/orders/${orderId}/confirm-payment`, {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  // Withdrawals
  async createWithdrawal(params: {
    unitsToSell: number;
    payoutMethod: 'upi' | 'bank_neft' | 'imps';
    destinationAccount: {
      upiId?: string;
      accountHolderName: string;
      accountNumber?: string;
      ifscCode?: string;
      bankName?: string;
    };
    pin: string;
  }): Promise<{ success: boolean; withdrawal: SellWithdrawRequest; message: string }> {
    return rushRequest('/api/rush/withdrawals/create', {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  async createQuickWithdrawalRequest(params: {
    amountInr: number;
    payoutMethod: 'upi' | 'bank_neft' | 'imps';
    destinationAccount: {
      upiId?: string;
      accountHolderName: string;
      accountNumber?: string;
      ifscCode?: string;
      bankName?: string;
    };
  }): Promise<{ success: boolean; withdrawal: SellWithdrawRequest; serverNow?: string; message: string }> {
    return rushRequest('/api/rush/withdrawals/quick-request', {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  async createManualWithdrawal(params: {
    amountInr: number;
    payoutMethod?: 'upi' | 'bank';
    uidOrUpiId?: string;
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
  }): Promise<{ success: boolean; withdrawal: SellWithdrawRequest; serverNow?: string; message: string }> {
    return rushRequest('/api/rush/withdrawals/manual', {
      method: 'POST',
      body: JSON.stringify(params)
    });
  },

  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{
    success: boolean;
    message: string;
    token?: string;
    syncVerifier?: { verifierSalt: string; verifierHash: string };
  }> {
    const res = await rushRequest<{
      success: boolean;
      message: string;
      token?: string;
      syncVerifier?: { verifierSalt: string; verifierHash: string };
    }>('/api/rush/user/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    });
    if (res.token) {
      const existingUser = this.getStoredUser();
      if (existingUser) {
        this.setSession(res.token, existingUser);
      } else {
        try {
          localStorage.setItem(STORAGE_KEY, res.token);
        } catch {
          // ignore
        }
        writeCookieBackup(res.token);
      }
    }
    return res;
  },

  async expireWithdrawal(
    withdrawalId: string
  ): Promise<{ success: boolean; withdrawal: SellWithdrawRequest; failed: boolean }> {
    return rushRequest(`/api/rush/withdrawals/${withdrawalId}/expire`, {
      method: 'POST'
    });
  },

  // Claim 1st Deposit Bonus (₹150)
  async claimFirstDepositReward(): Promise<{ success: boolean; message: string; rewardPaise: number; newBalancePaise: number }> {
    return rushRequest('/api/rush/user/claim-first-deposit', {
      method: 'POST'
    });
  },

  // 7-Day Daily 10 Orders Task Progress & Claim (₹700 total, ₹100/day)
  async getTaskProgress(): Promise<{ success: boolean; taskProgress: TaskProgressStatus }> {
    return rushRequest('/api/rush/user/task');
  },

  async claimTaskReward(day?: number): Promise<{
    success: boolean;
    day?: number;
    message: string;
    rewardPaise: number;
    newBalancePaise: number;
    taskProgress: TaskProgressStatus;
  }> {
    return rushRequest('/api/rush/user/task/claim', {
      method: 'POST',
      body: JSON.stringify(typeof day === 'number' ? { day } : {})
    });
  },

  // Order Completion Reward System (10/20/30/40/50 orders -> ₹10/₹20/₹30/₹40/₹100)
  async getOrderRewards(): Promise<{ success: boolean; orderRewards: OrderRewardsStatus }> {
    return rushRequest('/api/rush/user/order-rewards');
  },

  async claimOrderMilestoneReward(milestoneId: string): Promise<{
    success: boolean;
    message: string;
    milestoneId: string;
    rewardPaise: number;
    rewardInr: number;
    newBalancePaise: number;
    orderRewards: OrderRewardsStatus;
  }> {
    return rushRequest('/api/rush/user/order-rewards/claim', {
      method: 'POST',
      body: JSON.stringify({ milestoneId })
    });
  },

  // Daily Login Monthly Reward (₹10/day if >= 1 completed order today)
  async getDailyLogin(): Promise<{ success: boolean; dailyLogin: DailyLoginStatus }> {
    return rushRequest('/api/rush/user/daily-login');
  },

  async claimDailyLogin(): Promise<{
    success: boolean;
    message: string;
    rewardPaise: number;
    rewardInr: number;
    dateKey: string;
    newBalancePaise: number;
    dailyLogin: DailyLoginStatus;
  }> {
    return rushRequest('/api/rush/user/daily-login/claim', {
      method: 'POST'
    });
  },

  // Unified Buy RP & Sell RP Order History
  async getUserOrders(): Promise<{ success: boolean; orders: UnifiedOrderRecord[] }> {
    return rushRequest('/api/rush/user/orders');
  },
  async getPublicInfo(): Promise<{
    rates: ExchangeRateConfig;
    config: RushPayPlatformConfig;
  }> {
    try {
      const res = await rushRequest<{
        success: boolean;
        rates: ExchangeRateConfig;
        config: RushPayPlatformConfig;
      }>('/api/rush/public/info');
      return { rates: res.rates, config: res.config };
    } catch (err) {
      console.warn('Network issue or server booting, using resilient fallback for Razy Pay public info:', err);
      return {
        rates: {
          id: 'INR_STABLE_V1',
          pair: 'INR / ITOKEN',
          buyRate: 1.0,
          sellRate: 1.0,
          buyFeePercent: 0,
          sellFeePercent: 0,
          minBuyInr: 200,
          maxBuyInr: 100000,
          minSellInr: 200,
          maxSellInr: 100000,
          lastUpdated: new Date().toISOString(),
          updatedBy: 'System Resilient Engine'
        },
        config: {
          brandName: 'DMAPAY',
          tagline: 'Modern Mobile-First Fintech & Verified IToken Settlement Platform',
          supportEmail: 'support@dmapay.in',
          supportPhone: '+91 9572918366',
          telegramSupportUrl: 'https://t.me/DMAPAYSUPPORT',
          minDepositInr: 200,
          maxDepositInr: 100000,
          minWithdrawInr: 200,
          maxWithdrawInr: 100000,
          defaultBuyFeePercent: 0,
          defaultSellFeePercent: 0,
          referralRewardPaise: 0,
          referralDepositBonusPercent: 0.3,
          buyRewardPercent: 5.6,
          usdtRateInr: 92,
          teamLevel1Percent: 0.3,
          teamLevel2Percent: 0.2,
          teamLevel3Percent: 0.1,
          depositUpiId: 'razypy@ptyes',
          merchantName: 'DMAPAY Financial Services',
          logoUrl: '/assets/aistudio/IMG_20261213_095136_582_3926a478.jpg',
          isMaintenanceMode: false
        }
      };
    }
  },

  // --- COMPREHENSIVE RAZY PAY ADMIN CLIENT APIS ---
  adminRequest: rushAdminRequest,

  async getAdminDashboard(adminToken: string) {
    return rushAdminRequest<{ success: boolean; data: any }>('/api/rush/admin/dashboard', adminToken);
  },

  async getAdminOverview(adminToken: string) {
    return rushAdminRequest<any>('/api/rush/admin/overview', adminToken);
  },

  async getAllUsers(adminToken: string) {
    return rushAdminRequest<{ success: boolean; users: any[] }>('/api/rush/admin/users', adminToken);
  },

  async updateUserStatus(adminToken: string, userId: string, status: 'active' | 'suspended' | 'blocked', reason?: string) {
    return rushAdminRequest<{ success: boolean; profile: any }>(`/api/rush/admin/users/${userId}/status`, adminToken, {
      method: 'PUT',
      body: JSON.stringify({ status, reason })
    });
  },

  async changeUserPassword(adminToken: string, userId: string, newPassword: string) {
    return rushAdminRequest<{
      success: boolean;
      message?: string;
      profile: any;
      syncVerifier?: { verifierSalt: string; verifierHash: string };
      userSnapshot?: any;
    }>(`/api/rush/admin/users/${userId}/password`, adminToken, {
      method: 'PUT',
      body: JSON.stringify({ newPassword })
    });
  },

  async adjustUserWallet(adminToken: string, userId: string, deltaPaise: number, reason: string) {
    return rushAdminRequest<{ success: boolean; wallet: any; transactionId: string; userSnapshot?: any }>(`/api/rush/admin/users/${userId}/adjust-wallet`, adminToken, {
      method: 'POST',
      body: JSON.stringify({ deltaPaise, reason })
    });
  },

  async getAllBuyOrders(adminToken: string) {
    return rushAdminRequest<{ success: boolean; orders: BuyOrder[] }>('/api/rush/admin/buy-orders', adminToken);
  },

  async approveBuyOrder(adminToken: string, orderId: string, utr?: string) {
    return rushAdminRequest<{ success: boolean; order: BuyOrder; userSnapshot?: any }>(`/api/rush/admin/buy-orders/${orderId}/approve`, adminToken, {
      method: 'POST',
      body: JSON.stringify({ utr })
    });
  },

  async rejectBuyOrder(adminToken: string, orderId: string, reason: string) {
    return rushAdminRequest<{ success: boolean; order: BuyOrder }>(`/api/rush/admin/buy-orders/${orderId}/reject`, adminToken, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  async getAllSellOrders(adminToken: string) {
    return rushAdminRequest<{ success: boolean; withdrawals: SellWithdrawRequest[] }>('/api/rush/admin/sell-orders', adminToken);
  },

  async processSellOrder(adminToken: string, withdrawalId: string, status: 'processing' | 'completed' | 'failed' | 'rejected', reason?: string, providerRef?: string) {
    return rushAdminRequest<{ success: boolean; withdrawal: SellWithdrawRequest; userSnapshot?: any }>(`/api/rush/admin/sell-orders/${withdrawalId}/process`, adminToken, {
      method: 'POST',
      body: JSON.stringify({ status, reason, providerRef })
    });
  },

  async getAllWallets(adminToken: string) {
    return rushAdminRequest<{ success: boolean; wallets: any[] }>('/api/rush/admin/wallets', adminToken);
  },

  async freezeWallet(adminToken: string, userId: string, isFrozen: boolean, reason?: string) {
    return rushAdminRequest<{ success: boolean; isFrozen: boolean }>(`/api/rush/admin/wallets/${userId}/freeze`, adminToken, {
      method: 'POST',
      body: JSON.stringify({ isFrozen, reason })
    });
  },

  async getPaymentSettings(adminToken: string) {
    return rushAdminRequest<{ success: boolean; config: RushPayPlatformConfig; recentBuyOrders: BuyOrder[]; recentWithdrawals: SellWithdrawRequest[]; settlementUpi: string; merchantName: string }>('/api/rush/admin/payments', adminToken);
  },

  async updatePaymentSettings(adminToken: string, data: Partial<RushPayPlatformConfig>) {
    return rushAdminRequest<{ success: boolean; config: RushPayPlatformConfig }>('/api/rush/admin/payments/settings', adminToken, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async verifyUtr(adminToken: string, utr: string) {
    return rushAdminRequest<{ success: boolean; utr: string; isValidFormat: boolean; isDuplicate: boolean; matchedOrderId?: string; message: string }>('/api/rush/admin/payments/verify-utr', adminToken, {
      method: 'POST',
      body: JSON.stringify({ utr })
    });
  },

  async getWebsiteSettings(adminToken: string) {
    return rushAdminRequest<{ success: boolean; config: RushPayPlatformConfig; rates: ExchangeRateConfig }>('/api/rush/admin/settings', adminToken);
  },

  async updateWebsiteSettings(adminToken: string, data: { config?: Partial<RushPayPlatformConfig>; rates?: Partial<ExchangeRateConfig> }) {
    return rushAdminRequest<{ success: boolean; message: string; config?: RushPayPlatformConfig; rates?: ExchangeRateConfig }>('/api/rush/admin/settings', adminToken, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  async getNotifications(adminToken: string) {
    return rushAdminRequest<{ success: boolean; notifications: any[] }>('/api/rush/admin/notifications', adminToken);
  },

  async sendNotification(adminToken: string, data: { targetType: 'all' | 'user'; targetUserId?: string; targetUserName?: string; title: string; message: string; type?: string }) {
    return rushAdminRequest<{ success: boolean; notification: any }>('/api/rush/admin/notifications', adminToken, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async getReports(adminToken: string) {
    return rushAdminRequest<{ success: boolean; reports: any }>('/api/rush/admin/reports', adminToken);
  },

  async getStaff(adminToken: string) {
    return rushAdminRequest<{ success: boolean; staff: any[] }>('/api/rush/admin/staff', adminToken);
  },

  async createStaff(adminToken: string, data: { username: string; fullName: string; email: string; role: string; permissions?: string[] }) {
    return rushAdminRequest<{ success: boolean; account: any }>('/api/rush/admin/staff', adminToken, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async updateStaffStatus(adminToken: string, staffId: string, status: 'active' | 'suspended') {
    return rushAdminRequest<{ success: boolean; account: any }>(`/api/rush/admin/staff/${staffId}/status`, adminToken, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
  },

  async getSupportTickets(adminToken: string) {
    return rushAdminRequest<{ success: boolean; tickets: any[] }>('/api/rush/admin/tickets', adminToken);
  },

  async replyTicket(adminToken: string, ticketId: string, message: string) {
    return rushAdminRequest<{ success: boolean; ticket: any }>(`/api/rush/admin/tickets/${ticketId}/reply`, adminToken, {
      method: 'POST',
      body: JSON.stringify({ message })
    });
  },

  async updateTicketStatus(adminToken: string, ticketId: string, status: 'open' | 'in_progress' | 'resolved' | 'closed') {
    return rushAdminRequest<{ success: boolean; ticket: any }>(`/api/rush/admin/tickets/${ticketId}/status`, adminToken, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
  },

  async getAuditLogs(adminToken: string) {
    return rushAdminRequest<{ success: boolean; logs: any[] }>('/api/rush/admin/logs', adminToken);
  },

  async reviewWithdrawal(
    adminToken: string,
    id: string,
    action: 'approve' | 'reject',
    reason?: string
  ) {
    return this.processSellOrder(adminToken, id, action === 'approve' ? 'completed' : 'rejected', reason);
  },

  async updateRates(adminToken: string, rates: Partial<ExchangeRateConfig>) {
    return this.updateWebsiteSettings(adminToken, { rates });
  },

  // Share & Earn (₹1 per server-verified share)
  async getShareEarnStats(visitorDeviceId?: string) {
    return rushRequest<{ success: boolean; shareEarn: any }>('/api/rush/user/share-earn', {
      headers: visitorDeviceId ? { 'X-Visitor-Device': visitorDeviceId } : undefined
    });
  },

  async prepareShareLink(visitorDeviceId?: string) {
    return rushRequest<{ success: boolean; message: string }>('/api/rush/user/share-earn/prepare', {
      method: 'POST',
      body: JSON.stringify({ visitorDeviceId })
    });
  },

  async verifyShareVisit(params: {
    shareCode: string;
    channel?: 'whatsapp' | 'copy_link' | 'direct_link';
    visitorDeviceId: string;
    dwellMs: number;
    isBotSuspected?: boolean;
  }) {
    const res = await fetch('/api/rush/share/verify-visit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(rushApi.getToken() ? { Authorization: `Bearer ${rushApi.getToken()}` } : {})
      },
      credentials: 'include',
      body: JSON.stringify(params)
    });
    return res.json();
  },

  async getAdminShareEarn(adminToken: string) {
    return rushAdminRequest<{ success: boolean; data: any }>('/api/rush/admin/share-earn', adminToken);
  },

  async getAdminBanners(adminToken: string) {
    return rushAdminRequest<{ success: boolean; banners: PromoBannerItem[] }>('/api/rush/admin/banners', adminToken);
  },

  async saveAdminBanners(adminToken: string, banners: PromoBannerItem[]) {
    return rushAdminRequest<{ success: boolean; banners: PromoBannerItem[]; message: string }>('/api/rush/admin/banners', adminToken, {
      method: 'PUT',
      body: JSON.stringify({ banners })
    });
  }
};

