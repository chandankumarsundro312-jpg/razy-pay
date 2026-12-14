// RushPay-Inspired Financial Types & Domain Models
// All balances represented in integer paise (₹1 = 100 paise) for exact financial arithmetic

export type UserRole = 'user' | 'merchant' | 'admin' | 'superadmin';
export type AccountStatus = 'pending_verification' | 'active' | 'suspended' | 'locked' | 'blocked';
export type KycStatus = 'not_submitted' | 'pending' | 'verified' | 'rejected';

export interface RegisteredSettlementWallet {
  id: string;
  type: 'upi' | 'bank';
  title: string;
  accountIdentifier: string;
  holderName: string;
  mobileNumber?: string;
  provider?:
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
    | 'jio_finance'
    | 'gpay'
    | 'bank';
  bankName?: string;
  ifsc?: string;
  isDefault?: boolean;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  mobile: string;
  email: string;
  fullName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  kycStatus: KycStatus;
  referralCode: string;
  referredBy?: string;
  hasPin: boolean;
  pinUpdatedAt?: string;
  failedPinAttempts: number;
  pinLockedUntil?: string;
  upiId?: string;
  upiHolderName?: string;
  bankAccount?: {
    accountNumber: string;
    ifscCode: string;
    bankName?: string;
    holderName?: string;
  };
  savedWallets?: RegisteredSettlementWallet[];
  orderSizePreference?: UserOrderSizePreference;
  createdAt: string;
  lastLoginAt?: string;
  twoFactorEnabled: boolean;
}

export interface WalletBalances {
  // exact amounts in paise (1 INR = 100 paise)
  availablePaise: number;
  inReviewPaise: number;
  escrowPaise: number;
  totalDepositedPaise: number;
  totalWithdrawnPaise: number;
  totalEarnedPaise: number;
  dailyStatsDateKey?: string;
  dailyDepositedPaise?: number;
  dailyWithdrawnPaise?: number;
  dailyEarnedPaise?: number;
  updatedAt: string;
}

export type OrderStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'failed' | 'cancelled';
export type OrderType = 'buy' | 'deposit';

export interface BuyOrder {
  id: string;
  userId: string;
  userName: string;
  userMobile: string;
  orderType: OrderType;
  inrAmountPaise: number;
  rateInrPerUnit: number; // e.g. 1.00 for direct wallet load or configured conversion
  unitsEstimated: number; // units received
  feePaise: number;
  netAmountPaise: number;
  paymentMethod: 'gateway' | 'razorpay' | 'upi_qr' | 'bank_transfer' | 'manual_review';
  paymentReference?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  cashierUrl?: string;
  upiIntentUrl?: string;
  upiApps?: {
    phonepe?: string;
    gpay?: string;
    paytm?: string;
    bhim?: string;
    generic?: string;
  };
  gatewayProvider?: string;
  status: OrderStatus;
  notes?: string;
  adminReason?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  payUnits?: number;
  utrNumber?: string;
  paymentProofUrl?: string;
  approvedAt?: string;
  adminReviewer?: string;
  rejectedReason?: string;
  channel?: 'upi' | 'usdt';
  offerCode?: string;
  rewardPercent?: number;
  rewardPaise?: number;
  idempotencyKey?: string;
}

export type PayoutStatus = 'pending' | 'under_review' | 'processing' | 'completed' | 'rejected' | 'failed' | 'cancelled';
export type PayoutMethod = 'upi' | 'bank_neft' | 'imps';

export interface SellWithdrawRequest {
  id: string;
  userId: string;
  userName: string;
  userMobile: string;
  unitsToSell: number;
  rateInrPerUnit: number;
  grossAmountPaise: number;
  feePaise: number;
  netAmountPaise: number;
  payoutMethod: PayoutMethod;
  destinationAccount: {
    upiId?: string;
    accountHolderName: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
  };
  status: PayoutStatus;
  reservedPaise: number;
  payoutProviderRef?: string;
  adminReason?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  isQuickRequest?: boolean;
  isManualWithdrawal?: boolean;
  payUnits?: number;
  payoutPaise?: number;
  payoutType?: 'upi' | 'bank';
  destinationUpiId?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankAccountName?: string;
}

export type LedgerEntryType =
  | 'WELCOME_BONUS'
  | 'DEPOSIT_CREDIT'
  | 'BUY_CREDIT'
  | 'SELL_HOLD'
  | 'SELL_COMPLETE'
  | 'SELL_REFUND'
  | 'REFERRAL_REWARD'
  | 'FIRST_DEPOSIT_REWARD'
  | 'TASK_REWARD'
  | 'ORDER_MILESTONE_REWARD'
  | 'DAILY_LOGIN_REWARD'
  | 'SHARE_EARN_REWARD'
  | 'BUY_REWARD_BONUS'
  | 'TEAM_L1_COMMISSION'
  | 'TEAM_L2_COMMISSION'
  | 'TEAM_L3_COMMISSION'
  | 'ITOKEN_TRANSFER_OUT'
  | 'ITOKEN_TRANSFER_IN'
  | 'FEE_DEBIT'
  | 'ADMIN_ADJUSTMENT';

export interface LedgerEntry {
  id: string;
  userId: string;
  relatedOrderId?: string;
  entryType: LedgerEntryType;
  type?: string;
  amountPaise: number; // positive or negative
  balanceBeforePaise: number;
  balanceAfterPaise: number;
  description: string;
  referenceId: string;
  createdAt: string;
}

export interface ExchangeRateConfig {
  id: string;
  pair: string; // e.g., 'INR_STABLE', 'USDT_INR', 'PAY_UNIT'
  buyRate: number;
  sellRate: number;
  buyFeePercent: number;
  sellFeePercent: number;
  minBuyInr: number;
  maxBuyInr: number;
  minSellInr: number;
  maxSellInr: number;
  lastUpdated: string;
  updatedBy: string;
}

export interface ReferralRewardRecord {
  id: string;
  referrerUserId: string;
  referredUserId: string;
  referredUserMobile: string;
  rewardPaise: number;
  status: 'pending' | 'credited' | 'reversed';
  triggerEvent: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userMobile: string;
  userName: string;
  subject: string;
  category: 'deposit' | 'withdrawal' | 'buy_order' | 'kyc' | 'pin_reset' | 'other';
  priority: 'low' | 'medium' | 'high';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  messages: {
    sender: 'user' | 'agent';
    senderName: string;
    message: string;
    timestamp: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface RushPayPlatformConfig {
  brandName: string;
  tagline: string;
  supportEmail: string;
  supportPhone: string;
  telegramSupportUrl: string;
  minDepositInr: number;
  maxDepositInr: number;
  minWithdrawInr: number;
  maxWithdrawInr: number;
  defaultBuyFeePercent: number;
  defaultSellFeePercent: number;
  referralRewardPaise: number;
  referralDepositBonusPercent?: number;
  depositUpiId: string;
  merchantName: string;
  isMaintenanceMode: boolean;
  logoUrl?: string;
  homepageBanner?: string;
  announcementBar?: string;
  termsAndConditions?: string;
  privacyPolicy?: string;
  contactAddress?: string;
  apkDownloadUrl?: string;
  rebateLevelAPercent?: number;
  rebateLevelBPercent?: number;
  rebateLevelCPercent?: number;
  buyRewardPercent?: number;
  usdtRateInr?: number;
  teamLevel1Percent?: number;
  teamLevel2Percent?: number;
  teamLevel3Percent?: number;
  banners?: PromoBannerItem[];
}

export interface NotificationRecord {
  id: string;
  targetType: 'all' | 'user';
  targetUserId?: string;
  targetUserName?: string;
  title: string;
  message: string;
  type: 'announcement' | 'transaction' | 'payment' | 'security';
  createdAt: string;
  createdBy: string;
}

export type AdminRole = 'superadmin' | 'manager' | 'support';

export interface AdminAccount {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: AdminRole;
  permissions: string[];
  status: 'active' | 'suspended';
  createdAt: string;
  lastLoginAt?: string;
}

export interface TransactionChartPoint {
  label: string;
  date?: string;
  revenueInr: number;
  buyVolumeRp: number;
  sellVolumeRp: number;
  txCount: number;
}

export interface AdminDashboardOverviewData {
  totalRegisteredUsers: number;
  totalActiveUsers: number;
  totalWalletBalancePaise: number;
  totalRpSoldUnits: number;
  totalRpPurchasedUnits: number;
  totalTransactions: number;
  pendingTransactions: number;
  todayRevenuePaise: number;
  totalProfitPaise: number;
  suspendedAccounts: number;
  charts: {
    daily: TransactionChartPoint[];
    weekly: TransactionChartPoint[];
    monthly: TransactionChartPoint[];
  };
}

export interface AdminAuditLog {
  id: string;
  adminName: string;
  adminRole?: string;
  action: string;
  category: 'users' | 'wallets' | 'buy_rp' | 'sell_rp' | 'settings' | 'security' | 'notifications' | 'support' | 'staff';
  targetId?: string;
  targetName?: string;
  details: string;
  ipAddress?: string;
  timestamp: string;
}

export interface DailyTaskDayProgress {
  day: number;
  completed: boolean;
  date?: string;
  ordersCompleted: number;
  rpPurchased: number;
  claimed?: boolean;
  claimedAt?: string;
  canClaim?: boolean;
  rewardInr?: number;
}

export interface TaskProgressStatus {
  taskId: string;
  title: string;
  requiredOrdersPerDay: number;
  requiredRpPerDay: number;
  requiredDays: number;
  dailyRewardInr: number;
  rewardInr: number;
  rewardPaise: number;
  completedDays: number;
  consecutiveStreak: number;
  isCompleted: boolean;
  isClaimed: boolean;
  claimedAt?: string;
  todayCompleted: boolean;
  todayOrdersCompleted: number;
  todayRpPurchased: number;
  days: DailyTaskDayProgress[];
}

export interface UnifiedOrderRecord {
  id: string;
  orderType: 'Buy RP' | 'Sell RP';
  rawType: 'buy' | 'sell';
  rpAmount: number;
  inrAmountPaise: number;
  status: 'Pending' | 'Completed' | 'Failed' | 'Rejected';
  rawStatus: string;
  createdAt: string;
  updatedAt: string;
  reference?: string;
  reason?: string;
}

export interface OrderMilestoneItem {
  id: string;
  targetOrders: number;
  rewardInr: number;
  rewardPaise: number;
  unlocked: boolean;
  claimed: boolean;
  claimedAt?: string;
  progressPercent: number;
}

export interface OrderRewardsStatus {
  completedOrdersCount: number;
  maxOrdersTarget: number;
  totalClaimedInr: number;
  claimableCount: number;
  milestones: OrderMilestoneItem[];
}

export interface DailyLoginDayItem {
  day: number;
  dateKey: string;
  weekday: number;
  ordersCompleted: number;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  claimed: boolean;
  claimedAt?: string;
  canClaim: boolean;
  rewardInr: number;
}

export interface DailyLoginStatus {
  monthKey: string;
  monthLabel: string;
  year: number;
  month: number;
  daysInMonth: number;
  firstDayOfWeek: number;
  todayDateKey: string;
  todayDay: number;
  dailyRewardInr: number;
  requiredOrdersPerDay: number;
  todayOrdersCompleted: number;
  hasSuccessfulDeposit?: boolean;
  todayEligible: boolean;
  todayClaimed: boolean;
  claimedDaysThisMonth: number;
  totalEarnedThisMonthInr: number;
  totalClaimedAllTimeInr: number;
  currentStreak: number;
  days: DailyLoginDayItem[];
}

export type ShareEventStatus = 'verified' | 'rejected';

export interface ShareEventRecord {
  id: string;
  sharerUserId: string;
  sharerMobile: string;
  sharerName: string;
  shareCode: string;
  channel: 'whatsapp' | 'copy_link' | 'direct_link' | 'signup_referral';
  status: ShareEventStatus;
  rewardPaise: number; // 100 paise (₹1) ONLY when verified, 0 otherwise
  visitorHash: string;
  visitorIpHash?: string;
  visitorLabel: string;
  verificationReason: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface ShareEarnMilestone {
  target: number;
  rewardInr: number;
  reached: boolean;
}

export interface ShareEarnSummary {
  shareCode: string;
  rewardPerShareInr: number;
  totalShares: number;
  totalVerifiedShares: number;
  totalRejectedShares: number;
  totalEarnedPaise: number;
  totalEarnedInr: number;
  dailyVerifiedCount: number;
  dailyLimit: number;
  milestones: ShareEarnMilestone[];
  history: ShareEventRecord[];
}

export interface AdminShareUserSummary {
  userId: string;
  fullName: string;
  mobile: string;
  referralCode: string;
  totalShares: number;
  verifiedShares: number;
  rejectedShares: number;
  totalRewardPaise: number;
  totalRewardInr: number;
  lastShareAt?: string;
}

export interface AdminShareEarnOverview {
  totalSharesAllUsers: number;
  totalVerifiedSharesAllUsers: number;
  totalRejectedSharesAllUsers: number;
  totalRewardsDistributedPaise: number;
  totalRewardsDistributedInr: number;
  userSummaries: AdminShareUserSummary[];
  recentEvents: ShareEventRecord[];
}

export interface PromoBannerItem {
  id: string;
  title: string;
  subtitle: string;
  badgeText?: string;
  ctaLabel?: string;
  ctaTab?: 'home' | 'buy' | 'upi' | 'team' | 'mine';
  accentFrom?: string;
  accentTo?: string;
  imageUrl?: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface UserOrderSizePreference {
  minInr: number;
  maxInr: number;
  autoSellingEnabled: boolean;
  updatedAt: string;
}

export interface MarketplaceOrderOffer {
  id: string;
  orderNumber: string;
  channel: 'upi' | 'usdt';
  priceInr: number;
  pricePaise: number;
  usdtAmount?: number;
  rewardPercent: number;
  rewardInr: number;
  rewardPaise: number;
  totalItoken: number;
  totalItokenPaise: number;
  category: '0-999' | '1000-2999' | '3000-4999' | '5000-7999' | '8000-9999' | '10000+';
  paymentMethods: string[];
}

export interface ITokenTransferRecord {
  id: string;
  senderUserId: string;
  senderName: string;
  senderMobile: string;
  recipientUserId: string;
  recipientName: string;
  recipientMobile: string;
  amountPaise: number;
  note?: string;
  status: 'completed';
  direction?: 'sent' | 'received';
  createdAt: string;
}

export interface TeamLevelMember {
  userId: string;
  fullName: string;
  maskedMobile: string;
  level: 1 | 2 | 3;
  joinedAt: string;
  totalBuyPaise: number;
  todayBuyPaise: number;
  commissionGeneratedPaise: number;
}

export interface TeamCommissionEntry {
  id: string;
  level: 1 | 2 | 3;
  fromUserId: string;
  fromUserName: string;
  orderId: string;
  eligibleBuyPaise: number;
  ratePercent: number;
  commissionPaise: number;
  createdAt: string;
}

export interface TeamDashboardSummary {
  teamCount: number;
  totalCommissionPaise: number;
  myTotalProfitPaise: number;
  todayTeamTopupsPaise: number;
  todayDirectUsdtPaise: number;
  rates: {
    level1Percent: number;
    level2Percent: number;
    level3Percent: number;
  };
  level1: TeamLevelMember[];
  level2: TeamLevelMember[];
  level3: TeamLevelMember[];
  commissionHistory: TeamCommissionEntry[];
  referralActivity: Array<{
    id: string;
    type: 'signup' | 'commission';
    level: 1 | 2 | 3;
    memberName: string;
    detail: string;
    amountPaise?: number;
    createdAt: string;
  }>;
}



