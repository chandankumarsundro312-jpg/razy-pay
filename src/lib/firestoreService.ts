import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs
} from 'firebase/firestore';
import { db } from './firebase';
import {
  PhoneListing,
  RentalBooking,
  PaymentClaim,
  QrSettings,
  WebsiteSettings,
  AdminAuditLog
} from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export function handleFirestoreError(error: unknown, op: OperationType, path: string | null) {
  console.warn(`Firestore operation ${op} at ${path} note:`, error);
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.filter((item) => item !== undefined).map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, any>)) {
    if (v === undefined) continue;
    clean[k] = stripUndefinedDeep(v);
  }
  return clean as T;
}

// Per-document fingerprint cache to avoid redundant duplicate Firestore writes on polling
const syncedDocFingerprints = new Map<string, string>();

async function setDocIfChanged(pathKey: string, ref: ReturnType<typeof doc>, payload: Record<string, any>): Promise<void> {
  const clean = stripUndefinedDeep(payload);
  let fingerprint = '';
  try {
    fingerprint = JSON.stringify(clean);
  } catch {
    fingerprint = '';
  }
  if (fingerprint && syncedDocFingerprints.get(pathKey) === fingerprint) {
    return;
  }
  await setDoc(ref, clean, { merge: true });
  if (fingerprint) {
    syncedDocFingerprints.set(pathKey, fingerprint);
  }
}

// Phones
export async function syncPhoneToFirestore(phone: PhoneListing): Promise<void> {
  try {
    if (!db) return;
    await setDoc(doc(db, 'phones', phone.id), phone, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `phones/${phone.id}`);
  }
}

export async function deletePhoneFromFirestore(phoneId: string): Promise<void> {
  try {
    if (!db) return;
    await deleteDoc(doc(db, 'phones', phoneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `phones/${phoneId}`);
  }
}

export async function fetchPhonesFromFirestore(): Promise<PhoneListing[]> {
  try {
    if (!db) return [];
    // Protect against sandbox offline/network latency with a graceful timeout
    const fetchPromise = getDocs(collection(db, 'phones'));
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Firestore connection timeout')), 2500)
    );
    const snap = await Promise.race([fetchPromise, timeoutPromise]);
    return snap.docs.map((d) => d.data() as PhoneListing);
  } catch (err) {
    // Graceful silent fallback without spamming console
    return [];
  }
}

// Bookings
export async function syncBookingToFirestore(booking: RentalBooking): Promise<void> {
  try {
    if (!db) return;
    await setDoc(doc(db, 'bookings', booking.id), booking, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `bookings/${booking.id}`);
  }
}

// Payments
export async function syncPaymentToFirestore(payment: PaymentClaim): Promise<void> {
  try {
    if (!db) return;
    await setDoc(doc(db, 'payments', payment.id), payment, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${payment.id}`);
  }
}

// QR Settings
export async function syncQrSettingsToFirestore(qrSettings: QrSettings): Promise<void> {
  try {
    if (!db) return;
    await setDoc(doc(db, 'settings', 'qrSettings'), qrSettings, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/qrSettings');
  }
}

// Audit Logs
export async function logAuditToFirestore(log: AdminAuditLog): Promise<void> {
  try {
    if (!db) return;
    await setDoc(doc(db, 'auditLogs', log.id), log);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `auditLogs/${log.id}`);
  }
}

// User Profiles & Wallets (Permanent Persistence)
export async function syncUserToFirestore(
  userRecord: any,
  extra?: { verifierSalt?: string; verifierHash?: string }
): Promise<void> {
  try {
    if (!db || !userRecord || !userRecord.profile?.id) return;
    const userId = userRecord.profile.id;
    const cleanMobile = String(userRecord.profile.mobile || '').replace(/\D/g, '');
    const stableTimestamp =
      userRecord.wallet?.updatedAt ||
      userRecord.profile.lastLoginAt ||
      userRecord.profile.createdAt ||
      new Date().toISOString();
    const payload: Record<string, any> = {
      id: userId,
      mobile: cleanMobile,
      referralCode: userRecord.profile.referralCode || null,
      referredBy: userRecord.profile.referredBy || null,
      profile: userRecord.profile,
      wallet: userRecord.wallet,
      updatedAt: stableTimestamp
    };
    if (extra?.verifierSalt && extra?.verifierHash) {
      payload.verifierSalt = extra.verifierSalt;
      payload.verifierHash = extra.verifierHash;
    }

    await setDocIfChanged(`users/${userId}`, doc(db, 'users', userId), payload);

    if (cleanMobile.length >= 10) {
      const credPayload: Record<string, any> = {
        userId,
        mobile: cleanMobile,
        fullName: userRecord.profile.fullName || '',
        referralCode: userRecord.profile.referralCode || '',
        updatedAt: stableTimestamp
      };
      if (extra?.verifierSalt && extra?.verifierHash) {
        credPayload.verifierSalt = extra.verifierSalt;
        credPayload.verifierHash = extra.verifierHash;
      }
      await setDocIfChanged(`user_credentials/${cleanMobile}`, doc(db, 'user_credentials', cleanMobile), credPayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userRecord?.profile?.id}`);
  }
}

function withTimeout<T>(promise: Promise<T>, ms = 3500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Firestore timeout')), ms))
  ]);
}

async function safeGetDocs(q: any): Promise<any[]> {
  try {
    const snap: any = await withTimeout(getDocs(q), 3500);
    return snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  } catch {
    return [];
  }
}

export async function fetchFullUserBackupFromFirestore(userId: string, mobile?: string): Promise<any | null> {
  try {
    if (!db || !userId) return null;
    const cleanMobile = (mobile || '').replace(/\D/g, '');

    const [userSnap, orders, deposits, withdrawals, ledger, referrals, taskClaims, orderRewardClaims, dailyLoginClaims] =
      await Promise.all([
        withTimeout(getDoc(doc(db, 'users', userId)), 3500).catch(() => null),
        safeGetDocs(query(collection(db, 'orders'), where('userId', '==', userId))),
        safeGetDocs(query(collection(db, 'deposits'), where('userId', '==', userId))),
        safeGetDocs(query(collection(db, 'withdrawals'), where('userId', '==', userId))),
        safeGetDocs(query(collection(db, 'ledger'), where('userId', '==', userId))),
        safeGetDocs(query(collection(db, 'referrals'), where('referrerUserId', '==', userId))),
        safeGetDocs(collection(db, 'users', userId, 'taskClaims')),
        safeGetDocs(collection(db, 'users', userId, 'orderRewardClaims')),
        safeGetDocs(collection(db, 'users', userId, 'dailyLoginClaims'))
      ]);

    const txsById = await safeGetDocs(query(collection(db, 'transactions'), where('userId', '==', userId)));
    const txsByMobile =
      cleanMobile.length >= 10
        ? await safeGetDocs(query(collection(db, 'transactions'), where('userMobile', '==', cleanMobile)))
        : [];
    const mergedTxsMap = new Map<string, any>();
    [...txsById, ...txsByMobile].forEach((t) => {
      if (t?.id) mergedTxsMap.set(t.id, t);
    });

    const userData = userSnap && (userSnap as any).exists() ? (userSnap as any).data() : null;
    if (
      !userData &&
      orders.length === 0 &&
      deposits.length === 0 &&
      withdrawals.length === 0 &&
      ledger.length === 0 &&
      referrals.length === 0 &&
      mergedTxsMap.size === 0
    ) {
      return null;
    }

    return {
      user: userData,
      orders,
      deposits,
      transactions: Array.from(mergedTxsMap.values()),
      withdrawals,
      ledger,
      referrals,
      taskClaims,
      orderRewardClaims,
      dailyLoginClaims
    };
  } catch {
    return null;
  }
}

export async function fetchFullUserBackupFromFirestoreByMobile(mobile: string): Promise<any | null> {
  try {
    if (!db) return null;
    const cleanMobile = (mobile || '').replace(/\D/g, '');
    if (cleanMobile.length < 10) return null;

    let targetUserId: string | null = null;
    let credentialData: any = null;

    const credSnap: any = await withTimeout(getDoc(doc(db, 'user_credentials', cleanMobile)), 3000).catch(() => null);
    if (credSnap && credSnap.exists()) {
      credentialData = credSnap.data();
      if (credentialData?.userId) targetUserId = String(credentialData.userId);
    }

    if (!targetUserId) {
      const [byTopMobile, byProfileMobile] = await Promise.all([
        safeGetDocs(query(collection(db, 'users'), where('mobile', '==', cleanMobile))),
        safeGetDocs(query(collection(db, 'users'), where('profile.mobile', '==', cleanMobile)))
      ]);
      const match = byTopMobile[0] || byProfileMobile[0];
      if (match?.id || match?.profile?.id) {
        targetUserId = String(match.profile?.id || match.id);
      }
    }

    if (!targetUserId) return null;
    const backup = await fetchFullUserBackupFromFirestore(targetUserId, cleanMobile);
    if (!backup) return null;
    if (credentialData) {
      backup.credential = credentialData;
    }
    return backup;
  } catch {
    return null;
  }
}

// Orders Permanent Persistence
export async function syncOrderToFirestore(order: any): Promise<void> {
  try {
    if (!db || !order || !order.id) return;
    await setDocIfChanged(`orders/${order.id}`, doc(db, 'orders', order.id), order);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${order?.id}`);
  }
}

// Withdrawals Permanent Persistence
export async function syncWithdrawalToFirestore(withdrawal: any): Promise<void> {
  try {
    if (!db || !withdrawal || !withdrawal.id) return;
    await setDocIfChanged(`withdrawals/${withdrawal.id}`, doc(db, 'withdrawals', withdrawal.id), withdrawal);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${withdrawal?.id}`);
  }
}

// Ledger Records Permanent Persistence
export async function syncLedgerToFirestore(ledgerEntry: any): Promise<void> {
  try {
    if (!db || !ledgerEntry || !ledgerEntry.id) return;
    await setDocIfChanged(`ledger/${ledgerEntry.id}`, doc(db, 'ledger', ledgerEntry.id), ledgerEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ledger/${ledgerEntry?.id}`);
  }
}

// Admin Notices / Announcements Persistence
export async function syncNoticeToFirestore(notice: any): Promise<void> {
  try {
    if (!db || !notice || !notice.id) return;
    await setDoc(doc(db, 'notifications', notice.id), notice, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `notifications/${notice?.id}`);
  }
}

export async function fetchNoticesFromFirestore(): Promise<any[]> {
  try {
    if (!db) return [];
    const fetchPromise = getDocs(collection(db, 'notifications'));
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Firestore connection timeout')), 2500)
    );
    const snap = await Promise.race([fetchPromise, timeoutPromise]);
    return snap.docs.map((d) => d.data());
  } catch {
    return [];
  }
}

// 7-Day Task Claims Persistence
export async function syncTaskClaimToFirestore(userId: string, taskProgress: any): Promise<void> {
  try {
    if (!db || !userId || !taskProgress) return;
    const docId = taskProgress.taskId || 'seven_day_10orders_streak';
    await setDocIfChanged(
      `users/${userId}/taskClaims/${docId}`,
      doc(db, 'users', userId, 'taskClaims', docId),
      {
        ...taskProgress,
        userId
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/taskClaims`);
  }
}

// Order Completion Reward Milestones Persistence
export async function syncOrderRewardClaimToFirestore(userId: string, orderRewards: any): Promise<void> {
  try {
    if (!db || !userId || !orderRewards) return;
    await setDocIfChanged(
      `users/${userId}/orderRewardClaims/milestones_summary`,
      doc(db, 'users', userId, 'orderRewardClaims', 'milestones_summary'),
      {
        ...orderRewards,
        userId
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/orderRewardClaims`);
  }
}

// Daily Login Monthly Claims Persistence
export async function syncDailyLoginToFirestore(userId: string, dailyLogin: any): Promise<void> {
  try {
    if (!db || !userId || !dailyLogin) return;
    const monthDocId = dailyLogin.monthKey || 'current_month';
    await setDocIfChanged(
      `users/${userId}/dailyLoginClaims/${monthDocId}`,
      doc(db, 'users', userId, 'dailyLoginClaims', monthDocId),
      {
        ...dailyLogin,
        userId
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/dailyLoginClaims`);
  }
}

// Referrals Permanent Persistence
export async function syncReferralToFirestore(referral: any): Promise<void> {
  try {
    if (!db || !referral || !referral.id) return;
    await setDocIfChanged(
      `referrals/${referral.id}`,
      doc(db, 'referrals', referral.id),
      {
        ...referral
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `referrals/${referral?.id}`);
  }
}

// Platform Config & Rates Persistence
export async function syncPlatformSettingsToFirestore(config?: any, rates?: any): Promise<void> {
  try {
    if (!db) return;
    if (config) {
      await setDocIfChanged('settings/platformConfig', doc(db, 'settings', 'platformConfig'), { ...config });
    }
    if (rates) {
      await setDocIfChanged('settings/exchangeRates', doc(db, 'settings', 'exchangeRates'), { ...rates });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/platformConfig');
  }
}

// Batch Full User Sync to Cloud Firestore
export async function syncAllUserDataToFirestore(
  d: any,
  verifier?: { verifierSalt: string; verifierHash: string }
): Promise<void> {
  if (!db || !d?.profile?.id) return;
  const tasks: Promise<void>[] = [syncUserToFirestore({ profile: d.profile, wallet: d.wallet }, verifier)];
  if (Array.isArray(d.recentOrders)) {
    d.recentOrders.forEach((o: any) => tasks.push(syncOrderToFirestore(o)));
  }
  if (Array.isArray(d.recentWithdrawals)) {
    d.recentWithdrawals.forEach((w: any) => tasks.push(syncWithdrawalToFirestore(w)));
  }
  if (Array.isArray(d.recentLedger)) {
    d.recentLedger.forEach((l: any) => tasks.push(syncLedgerToFirestore(l)));
  }
  if (Array.isArray(d.teamStats?.referrals)) {
    d.teamStats.referrals.forEach((r: any) => tasks.push(syncReferralToFirestore(r)));
  }
  if (d.orderRewards) {
    tasks.push(syncOrderRewardClaimToFirestore(d.profile.id, d.orderRewards));
  }
  if (d.taskProgress) {
    tasks.push(syncTaskClaimToFirestore(d.profile.id, d.taskProgress));
  }
  if (d.dailyLogin) {
    tasks.push(syncDailyLoginToFirestore(d.profile.id, d.dailyLogin));
  }
  if (d.config || d.rates) {
    tasks.push(syncPlatformSettingsToFirestore(d.config, d.rates));
  }
  await Promise.allSettled(tasks);
}

