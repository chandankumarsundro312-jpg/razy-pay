import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { RushPayDatabase, StoredUser } from './financialStore';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

const MAX_DOC_BYTES = 750_000; // Safe margin below Firestore 1 MiB document limit
const SYNC_DATA_DIR = process.env.VERCEL ? path.join('/tmp', 'rushpay-data') : path.join(process.cwd(), 'data');
const SYNC_HASH_CACHE_FILE = path.join(SYNC_DATA_DIR, 'firestore-sync-cache.json');
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000; // Pause cloud writes for 5m on HTTP 429, then auto-retry dirty docs

function loadFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (!parsed?.projectId || !parsed?.apiKey || !parsed?.firestoreDatabaseId) return null;
    return {
      projectId: String(parsed.projectId),
      apiKey: String(parsed.apiKey),
      firestoreDatabaseId: String(parsed.firestoreDatabaseId)
    };
  } catch {
    return null;
  }
}

function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    if (Number.isInteger(val) && Math.abs(val) <= Number.MAX_SAFE_INTEGER) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    const values = val.filter((item) => item !== undefined).map((item) => toFirestoreValue(item));
    return { arrayValue: { values } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v: any): any {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    const arr = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : [];
    return arr.map(fromFirestoreValue);
  }
  if ('mapValue' in v) {
    const fields = v.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(fv);
    }
    return out;
  }
  return null;
}

function fromFirestoreDoc(docObj: any): Record<string, any> | null {
  if (!docObj || !docObj.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, fv] of Object.entries(docObj.fields)) {
    out[k] = fromFirestoreValue(fv);
  }
  if (!out.id && typeof docObj.name === 'string') {
    const parts = docObj.name.split('/');
    out.id = parts[parts.length - 1];
  }
  return out;
}

function sanitizeForDocLimit(payload: Record<string, any>): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined) clean[k] = v;
  }
  try {
    if (Buffer.byteLength(JSON.stringify(clean), 'utf8') <= MAX_DOC_BYTES) {
      return clean;
    }
    // Strip oversized inline data URIs (e.g., payment screenshots > 500KB) while keeping all transaction data intact
    const trimmed: Record<string, any> = { ...clean };
    for (const bigKey of ['paymentProofUrl', 'proofScreenshotUrl', 'screenshot', 'screenshotUrl', 'avatar']) {
      if (typeof trimmed[bigKey] === 'string' && trimmed[bigKey].length > 100_000) {
        trimmed[bigKey] = '[stored_on_server]';
      }
    }
    return trimmed;
  } catch {
    return clean;
  }
}

function digestPayload(payload: Record<string, any>): string {
  return crypto.createHash('sha1').update(JSON.stringify(payload)).digest('hex');
}

function formatFieldPath(key: string): string {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? key : `\`${key.replace(/`/g, '')}\``;
}

export interface CloudHydrationBundle {
  users: Record<string, any>[];
  credentials: Record<string, any>[];
  orders: Record<string, any>[];
  withdrawals: Record<string, any>[];
  ledger: Record<string, any>[];
  referrals: Record<string, any>[];
  notifications: Record<string, any>[];
  auditLogs: Record<string, any>[];
  shareEvents?: Record<string, any>[];
  platformConfig: Record<string, any> | null;
  exchangeRates: Record<string, any> | null;
}

class ServerFirestoreSync {
  private config: FirebaseAppletConfig | null;
  private syncedHashes = new Map<string, string>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private latestDbRef: RushPayDatabase | null = null;
  private inflightSync: Promise<void> | null = null;
  private pendingResync = false;
  private quotaCooldownUntilMs = 0;

  constructor() {
    this.config = loadFirebaseConfig();
    this.loadSyncedHashCache();
  }

  private loadSyncedHashCache(): void {
    try {
      if (!fs.existsSync(SYNC_HASH_CACHE_FILE)) return;
      const raw = fs.readFileSync(SYNC_HASH_CACHE_FILE, 'utf-8');
      if (!raw || raw.trim().length < 2) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string') {
            this.syncedHashes.set(k, v);
          }
        }
      }
    } catch {
      // Non-fatal: cache rebuilds on next successful sync
    }
  }

  private saveSyncedHashCache(): void {
    try {
      if (!fs.existsSync(SYNC_DATA_DIR)) {
        fs.mkdirSync(SYNC_DATA_DIR, { recursive: true });
      }
      const obj: Record<string, string> = {};
      for (const [k, v] of this.syncedHashes.entries()) {
        obj[k] = v;
      }
      const tmp = `${SYNC_HASH_CACHE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(obj), 'utf-8');
      fs.renameSync(tmp, SYNC_HASH_CACHE_FILE);
    } catch {
      // Non-fatal
    }
  }

  private isQuotaCoolingDown(): boolean {
    return Date.now() < this.quotaCooldownUntilMs;
  }

  private markQuotaExceeded(): void {
    const wasCoolingDown = this.isQuotaCoolingDown();
    this.quotaCooldownUntilMs = Date.now() + QUOTA_COOLDOWN_MS;
    if (!wasCoolingDown) {
      console.warn('[ServerFirestoreSync] Firestore quota rate-limited (HTTP 429). Keeping changes safely on server disk and scheduling automatic retry.');
    }
    if (!this.retryTimer && this.latestDbRef) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (this.latestDbRef) {
          this.triggerSync();
        }
      }, QUOTA_COOLDOWN_MS + 1000);
      if (typeof this.retryTimer.unref === 'function') {
        this.retryTimer.unref();
      }
    }
  }

  public isEnabled(): boolean {
    return Boolean(this.config);
  }

  private getBaseUrl(): string {
    if (!this.config) return '';
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      this.config.projectId
    )}/databases/${encodeURIComponent(this.config.firestoreDatabaseId)}/documents`;
  }

  private async fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  public async getDocument(collectionPath: string, docId: string): Promise<Record<string, any> | null> {
    if (!this.config || !docId) return null;
    try {
      const url = `${this.getBaseUrl()}/${collectionPath}/${encodeURIComponent(docId)}?key=${encodeURIComponent(
        this.config.apiKey
      )}`;
      const res = await this.fetchWithTimeout(url, { method: 'GET' }, 5000);
      if (res.status === 404 || !res.ok) return null;
      const json = await res.json();
      return fromFirestoreDoc(json);
    } catch {
      return null;
    }
  }

  public async upsertDocument(
    collectionPath: string,
    docId: string,
    rawData: Record<string, any>
  ): Promise<'ok' | 'quota' | 'error'> {
    if (!this.config || !docId) return 'error';
    if (this.isQuotaCoolingDown()) return 'quota';
    const data = sanitizeForDocLimit(rawData);
    const keys = Object.keys(data);
    if (keys.length === 0) return 'ok';

    const fields: Record<string, any> = {};
    for (const k of keys) {
      fields[k] = toFirestoreValue(data[k]);
    }

    const maskParams = keys
      .map((k) => `updateMask.fieldPaths=${encodeURIComponent(formatFieldPath(k))}`)
      .join('&');
    const url = `${this.getBaseUrl()}/${collectionPath}/${encodeURIComponent(docId)}?${maskParams}&key=${encodeURIComponent(
      this.config.apiKey
    )}`;

    try {
      const res = await this.fetchWithTimeout(
        url,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields })
        },
        7000
      );
      if (res.status === 429) {
        this.markQuotaExceeded();
        return 'quota';
      }
      return res.ok ? 'ok' : 'error';
    } catch {
      return 'error';
    }
  }

  public async queryCollection(
    collectionId: string,
    options?: {
      limit?: number;
      whereField?: string;
      whereValue?: string;
    }
  ): Promise<Record<string, any>[]> {
    if (!this.config) return [];
    const structuredQuery: Record<string, any> = {
      from: [{ collectionId }],
      limit: options?.limit ?? 1000
    };
    if (options?.whereField && options?.whereValue !== undefined) {
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: options.whereField },
          op: 'EQUAL',
          value: toFirestoreValue(options.whereValue)
        }
      };
    }

    const url = `${this.getBaseUrl()}:runQuery?key=${encodeURIComponent(this.config.apiKey)}`;
    try {
      const res = await this.fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ structuredQuery })
        },
        9000
      );
      if (res.status === 429) {
        this.markQuotaExceeded();
        return [];
      }
      if (!res.ok) return [];
      const rows = await res.json();
      if (!Array.isArray(rows)) return [];
      const docs: Record<string, any>[] = [];
      for (const row of rows) {
        if (row?.document) {
          const parsed = fromFirestoreDoc(row.document);
          if (parsed) docs.push(parsed);
        }
      }
      return docs;
    } catch {
      return [];
    }
  }

  public async fetchAllCloudCollections(): Promise<CloudHydrationBundle | null> {
    if (!this.config) return null;
    try {
      const [
        users,
        credentials,
        orders,
        withdrawals,
        ledger,
        referrals,
        notifications,
        auditLogs,
        shareEvents,
        platformConfig,
        exchangeRates
      ] = await Promise.all([
        this.queryCollection('users', { limit: 1500 }),
        this.queryCollection('user_credentials', { limit: 1500 }),
        this.queryCollection('orders', { limit: 2500 }),
        this.queryCollection('withdrawals', { limit: 2000 }),
        this.queryCollection('ledger', { limit: 3000 }),
        this.queryCollection('referrals', { limit: 1500 }),
        this.queryCollection('notifications', { limit: 200 }),
        this.queryCollection('auditLogs', { limit: 250 }),
        this.queryCollection('share_events', { limit: 2000 }),
        this.getDocument('settings', 'platformConfig'),
        this.getDocument('settings', 'exchangeRates')
      ]);

      return {
        users,
        credentials,
        orders,
        withdrawals,
        ledger,
        referrals,
        notifications,
        auditLogs,
        shareEvents,
        platformConfig,
        exchangeRates
      };
    } catch {
      return null;
    }
  }

  public async fetchSingleUserBundleByMobile(cleanMobile: string): Promise<{
    userDoc: Record<string, any> | null;
    credentialDoc: Record<string, any> | null;
    orders: Record<string, any>[];
    withdrawals: Record<string, any>[];
    ledger: Record<string, any>[];
    referrals: Record<string, any>[];
  } | null> {
    if (!this.config || !cleanMobile || cleanMobile.length < 10) return null;
    try {
      const credentialDoc = await this.getDocument('user_credentials', cleanMobile);
      let userId: string | null = credentialDoc?.userId ? String(credentialDoc.userId) : null;
      let userDoc: Record<string, any> | null = null;

      if (userId) {
        userDoc = await this.getDocument('users', userId);
      }
      if (!userDoc) {
        const matches = await this.queryCollection('users', {
          limit: 2,
          whereField: 'mobile',
          whereValue: cleanMobile
        });
        if (matches.length > 0) {
          userDoc = matches[0];
          userId = String(userDoc.profile?.id || userDoc.id || '');
        }
      }

      if (!userId && !userDoc) return null;
      const targetId = userId || String(userDoc?.profile?.id || userDoc?.id);

      const [orders, withdrawals, ledger, referrals] = await Promise.all([
        this.queryCollection('orders', { limit: 1000, whereField: 'userId', whereValue: targetId }),
        this.queryCollection('withdrawals', { limit: 1000, whereField: 'userId', whereValue: targetId }),
        this.queryCollection('ledger', { limit: 1500, whereField: 'userId', whereValue: targetId }),
        this.queryCollection('referrals', { limit: 500, whereField: 'referrerUserId', whereValue: targetId })
      ]);

      return {
        userDoc,
        credentialDoc,
        orders,
        withdrawals,
        ledger,
        referrals
      };
    } catch {
      return null;
    }
  }

  private buildDirtyWriteTasks(db: RushPayDatabase): Array<{
    cacheKey: string;
    hash: string;
    collectionPath: string;
    docId: string;
    payload: Record<string, any>;
  }> {
    const tasks: Array<{
      cacheKey: string;
      hash: string;
      collectionPath: string;
      docId: string;
      payload: Record<string, any>;
    }> = [];

    const queueDoc = (collectionPath: string, docId: string, payload: Record<string, any>) => {
      if (!docId) return;
      const safe = sanitizeForDocLimit(payload);
      const cacheKey = `${collectionPath}/${docId}`;
      const hash = digestPayload(safe);
      if (this.syncedHashes.get(cacheKey) === hash) return;
      tasks.push({ cacheKey, hash, collectionPath, docId, payload: safe });
    };

    // 1. Users + Mobile Credentials (all new & existing user numbers, hashed credentials, wallet & claims)
    for (const stored of Object.values(db.users || {}) as StoredUser[]) {
      if (!stored?.profile?.id) continue;
      const uid = stored.profile.id;
      const cleanMobile = String(stored.profile.mobile || '').replace(/\D/g, '');
      const serverClaims = {
        taskClaim: db.taskClaims?.[uid] || null,
        orderMilestoneClaims: db.orderMilestoneClaims?.[uid] || {},
        dailyLoginClaims: db.dailyLoginClaims?.[uid] || {}
      };
      const { userPayload, credPayload } = this.buildUserPayloads(stored, serverClaims);
      queueDoc('users', uid, userPayload);

      if (cleanMobile.length >= 10 && credPayload) {
        queueDoc('user_credentials', cleanMobile, credPayload);
      }
    }

    // 2. Buy RP Orders
    for (const order of db.orders || []) {
      if (!order?.id) continue;
      queueDoc('orders', order.id, order as unknown as Record<string, any>);
    }

    // 3. Sell RP Withdrawals
    for (const w of db.withdrawals || []) {
      if (!w?.id) continue;
      queueDoc('withdrawals', w.id, w as unknown as Record<string, any>);
    }

    // 4. Ledger Transactions
    for (const entry of db.ledger || []) {
      if (!entry?.id) continue;
      queueDoc('ledger', entry.id, entry as unknown as Record<string, any>);
    }

    // 5. Referrals
    for (const ref of db.referrals || []) {
      if (!ref?.id) continue;
      queueDoc('referrals', ref.id, ref as unknown as Record<string, any>);
    }

    // 6. Platform Settings & Rates
    if (db.config) {
      queueDoc('settings', 'platformConfig', db.config as unknown as Record<string, any>);
    }
    if (db.rates) {
      queueDoc('settings', 'exchangeRates', db.rates as unknown as Record<string, any>);
    }

    // 7. Notifications (latest 100)
    for (const n of (db.notifications || []).slice(0, 100)) {
      if (!n?.id) continue;
      queueDoc('notifications', n.id, n as unknown as Record<string, any>);
    }

    // 8. Audit Logs (latest 200)
    for (const log of (db.auditLogs || []).slice(0, 200)) {
      if (!log?.id) continue;
      queueDoc('auditLogs', log.id, log as unknown as Record<string, any>);
    }

    // 9. Share & Earn Verified/Audited Events (latest 1000)
    for (const ev of (db.shareEvents || []).slice(0, 1000)) {
      if (!ev?.id) continue;
      queueDoc('share_events', ev.id, ev as unknown as Record<string, any>);
    }

    return tasks;
  }

  private async runSyncLoop(): Promise<void> {
    if (!this.config || !this.latestDbRef) return;
    if (this.isQuotaCoolingDown()) return;
    do {
      this.pendingResync = false;
      const snapshotDb = this.latestDbRef;
      const tasks = this.buildDirtyWriteTasks(snapshotDb);
      if (tasks.length === 0) break;

      const CONCURRENCY = 4;
      let cursor = 0;
      let wroteAny = false;
      let hitQuota = false;

      const worker = async () => {
        while (cursor < tasks.length && !hitQuota) {
          const item = tasks[cursor++];
          const status = await this.upsertDocument(item.collectionPath, item.docId, item.payload);
          if (status === 'ok') {
            this.syncedHashes.set(item.cacheKey, item.hash);
            wroteAny = true;
          } else if (status === 'quota') {
            hitQuota = true;
            break;
          }
        }
      };

      const workers = Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, () => worker());
      await Promise.allSettled(workers);

      if (wroteAny) {
        this.saveSyncedHashCache();
      }
      if (hitQuota) {
        break;
      }
    } while (this.pendingResync);
  }

  public scheduleSync(db: RushPayDatabase): void {
    if (!this.config) return;
    this.latestDbRef = db;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.triggerSync();
    }, 150);
    if (typeof this.debounceTimer.unref === 'function') {
      this.debounceTimer.unref();
    }
  }

  private triggerSync(): Promise<void> {
    if (!this.config || !this.latestDbRef) return Promise.resolve();
    if (this.inflightSync) {
      this.pendingResync = true;
      return this.inflightSync;
    }
    this.inflightSync = this.runSyncLoop().finally(() => {
      this.inflightSync = null;
    });
    return this.inflightSync;
  }

  private buildUserPayloads(
    stored: StoredUser,
    serverClaims: Record<string, any>
  ): { userPayload: Record<string, any>; credPayload: Record<string, any> | null } {
    const uid = stored.profile.id;
    const cleanMobile = String(stored.profile.mobile || '').replace(/\D/g, '');
    const timestamps = [
      stored.wallet?.updatedAt,
      stored.profile.pinUpdatedAt,
      stored.profile.lastLoginAt,
      stored.profile.createdAt
    ].filter((t): t is string => typeof t === 'string' && t.length > 0);
    const latestUpdatedAt =
      timestamps.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] || new Date().toISOString();

    const hasServerPin = Boolean(stored.pinHash && stored.pinSalt);
    const userPayload: Record<string, any> = {
      id: uid,
      mobile: cleanMobile,
      referralCode: stored.profile.referralCode || null,
      referredBy: stored.profile.referredBy || null,
      profile: {
        ...stored.profile,
        hasPin: Boolean(stored.profile.hasPin || hasServerPin)
      },
      wallet: stored.wallet,
      serverSalt: stored.salt,
      serverPasswordHash: stored.passwordHash,
      hasPin: Boolean(stored.profile.hasPin || hasServerPin),
      serverClaims,
      updatedAt: latestUpdatedAt
    };
    if (stored.profile.pinUpdatedAt) {
      userPayload.pinUpdatedAt = stored.profile.pinUpdatedAt;
    }
    if (stored.syncSalt && stored.syncVerifierHash) {
      userPayload.verifierSalt = stored.syncSalt;
      userPayload.verifierHash = stored.syncVerifierHash;
    }
    if (stored.pinHash && stored.pinSalt) {
      userPayload.serverPinHash = stored.pinHash;
      userPayload.serverPinSalt = stored.pinSalt;
    }

    let credPayload: Record<string, any> | null = null;
    if (cleanMobile.length >= 10) {
      credPayload = {
        userId: uid,
        mobile: cleanMobile,
        fullName: stored.profile.fullName || '',
        referralCode: stored.profile.referralCode || '',
        serverSalt: stored.salt,
        serverPasswordHash: stored.passwordHash,
        hasPin: Boolean(stored.profile.hasPin || hasServerPin),
        updatedAt: latestUpdatedAt
      };
      if (stored.profile.pinUpdatedAt) {
        credPayload.pinUpdatedAt = stored.profile.pinUpdatedAt;
      }
      if (stored.syncSalt && stored.syncVerifierHash) {
        credPayload.verifierSalt = stored.syncSalt;
        credPayload.verifierHash = stored.syncVerifierHash;
      }
      if (stored.pinHash && stored.pinSalt) {
        credPayload.serverPinHash = stored.pinHash;
        credPayload.serverPinSalt = stored.pinSalt;
      }
    }

    return { userPayload, credPayload };
  }

  public async syncSingleUserNow(stored: StoredUser, serverClaims: Record<string, any>): Promise<void> {
    if (!this.config || !stored?.profile?.id) return;
    const uid = stored.profile.id;
    const cleanMobile = String(stored.profile.mobile || '').replace(/\D/g, '');
    const { userPayload, credPayload } = this.buildUserPayloads(stored, serverClaims);

    const writeOne = async (collectionPath: string, docId: string, payload: Record<string, any>) => {
      const safe = sanitizeForDocLimit(payload);
      const cacheKey = `${collectionPath}/${docId}`;
      const hash = digestPayload(safe);
      const status = await this.upsertDocument(collectionPath, docId, safe);
      if (status === 'ok') {
        this.syncedHashes.set(cacheKey, hash);
        return true;
      }
      return false;
    };

    const results = await Promise.all([
      writeOne('users', uid, userPayload),
      cleanMobile.length >= 10 && credPayload
        ? writeOne('user_credentials', cleanMobile, credPayload)
        : Promise.resolve(false)
    ]);

    if (results.some(Boolean)) {
      this.saveSyncedHashCache();
    }
  }

  public async flushNow(db: RushPayDatabase, timeoutMs = 1500): Promise<void> {
    if (!this.config) return;
    this.latestDbRef = db;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    const syncPromise = this.triggerSync();
    await Promise.race([
      syncPromise,
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  }
}

export const serverFirestoreSync = new ServerFirestoreSync();
