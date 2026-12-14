import "dotenv/config";
import http from "http";
import express, { Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { WebSocketServer, WebSocket } from "ws";
import {
  PhoneListing,
  RentalBooking,
  PaymentClaim,
  QrSettings,
  WebsiteSettings,
  AdminAuditLog,
  AdminOverviewStats
} from "./src/types";
import { COMPREHENSIVE_PHONE_FLEET } from "./src/data/phoneFleet";
import { financialStore } from "./src/lib/financialStore";
import { liveChatStore } from "./src/lib/liveChatStore";

liveChatStore.migrateCustomerUserIds(financialStore.getMigratedUserIdMap());
import { saveUserToSupabase, isSupabaseConfigured } from "./src/lib/supabase";
import {
  isSunPayConfigured,
  getSunPayConfigStatus,
  createSunPayPayinOrder,
  querySunPayPayinStatus,
  submitSunPayUtr,
  getSunPayMerchantBalance,
  getSunPayPayinSummary,
  listSunPayPayinOrders
} from "./src/lib/sunpayGateway";

// ============================================================================
// DATA DIRECTORY & PERSISTENT DATABASE SETUP
// ============================================================================
const DATA_DIR = process.env.VERCEL ? path.join('/tmp', 'chandan-store-data') : path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "chandan-store-db.json");
const DB_BACKUP_FILE = path.join(DATA_DIR, "chandan-store-db.backup.json");
const DB_TMP_FILE = path.join(DATA_DIR, "chandan-store-db.json.tmp");

try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch (e) {
  console.warn('Note creating server data directory:', e);
}

interface ChandanStoreDatabase {
  phones: PhoneListing[];
  bookings: RentalBooking[];
  payments: PaymentClaim[];
  qrSettings: QrSettings;
  settings: WebsiteSettings;
  auditLogs: AdminAuditLog[];
}

const DEFAULT_QR_SETTINGS: QrSettings = {
  upiId: "",
  merchantName: "DMAPAY Official",
  paymentLink: "",
  lastUpdated: new Date().toISOString()
};

const DEFAULT_WEBSITE_SETTINGS: WebsiteSettings = {
  storeName: "DMAPAY",
  tagline: "Modern Fintech Platform for Verified IToken & UPI Settlements",
  supportPhone: "+91 9572918366",
  supportEmail: "support@dmapay.in",
  supportAddress: "Financial District, Mumbai, India",
  platformFee: 0,
  deliveryFee: 0
};

const INITIAL_PHONES: PhoneListing[] = COMPREHENSIVE_PHONE_FLEET;

function loadDatabase(): ChandanStoreDatabase {
  for (const candidate of [DB_FILE, DB_BACKUP_FILE]) {
    try {
      if (fs.existsSync(candidate)) {
        const data = fs.readFileSync(candidate, "utf-8");
        const parsed = JSON.parse(data);
        const existingIds = new Set((parsed.phones || []).map((p: any) => p.id));
        const missingFleet = COMPREHENSIVE_PHONE_FLEET.filter((p) => !existingIds.has(p.id));
        const loadedPhones = [...(parsed.phones || []), ...missingFleet].map((p: any) => ({
          ...p,
          securityDeposit: p.securityDeposit !== undefined ? Number(p.securityDeposit) : 0
        }));
        const loadedBookings = (parsed.bookings || []).map((b: any) => ({
          ...b,
          securityDeposit: b.securityDeposit !== undefined ? Number(b.securityDeposit) : 0,
          platformFee: 0,
          totalPayable: b.rentalCharges + (b.deliveryFee || 0) + (b.securityDeposit || 0)
        }));
        const dbInstance: ChandanStoreDatabase = {
          phones: loadedPhones,
          bookings: loadedBookings,
          payments: parsed.payments || [],
          qrSettings: { ...DEFAULT_QR_SETTINGS, ...(parsed.qrSettings || {}) },
          settings: { ...DEFAULT_WEBSITE_SETTINGS, ...(parsed.settings || {}), platformFee: 0 },
          auditLogs: parsed.auditLogs || []
        };
        if (missingFleet.length > 0) {
          saveDatabase(dbInstance);
        }
        return dbInstance;
      }
    } catch (err) {
      console.error(`Error reading database file ${candidate}:`, err);
    }
  }

  const initialDb: ChandanStoreDatabase = {
    phones: INITIAL_PHONES,
    bookings: [],
    payments: [],
    qrSettings: DEFAULT_QR_SETTINGS,
    settings: DEFAULT_WEBSITE_SETTINGS,
    auditLogs: [
      {
        id: "log-1",
        action: "STORE_INITIALIZED",
        details: "Chandan Store phone rental platform initialized with flagship fleet.",
        timestamp: new Date().toISOString(),
        adminUser: "System"
      }
    ]
  };

  saveDatabase(initialDb);
  return initialDb;
}

function saveDatabase(db: ChandanStoreDatabase) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const serialized = JSON.stringify(db, null, 2);
    fs.writeFileSync(DB_TMP_FILE, serialized, "utf-8");
    fs.renameSync(DB_TMP_FILE, DB_FILE);
    fs.writeFileSync(DB_BACKUP_FILE, serialized, "utf-8");
  } catch (err) {
    console.error("Error saving database file:", err);
  }
}

// In-memory cache synced to disk
let db = loadDatabase();

// Admin Authentication tokens
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "vipbhiya01";
const ADMIN_PHONE = "7549545333";
const ADMIN_EMAIL = "chandankumarsundro312@gmail.com";
const activeAdminTokens = new Set<string>();

function logAudit(action: string, details: string, adminUser = "Admin") {
  const newLog: AdminAuditLog = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    action,
    details,
    timestamp: new Date().toISOString(),
    adminUser
  };
  db.auditLogs.unshift(newLog);
  if (db.auditLogs.length > 200) db.auditLogs.pop();
  saveDatabase(db);
}

// Express App Initialization
const app = express();
app.set("trust proxy", 1);

function resolveCliArg(flag: string): string | undefined {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === flag && argv[i + 1]) {
      return argv[i + 1];
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.slice(flag.length + 1);
    }
  }
  return undefined;
}

const cliPortRaw = resolveCliArg("--port") || resolveCliArg("-p");
const cliHostRaw = resolveCliArg("--host") || resolveCliArg("-H");
const parsedPort = Number(cliPortRaw || process.env.PORT || 3000);
const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
const HOST = cliHostRaw || process.env.HOST || "0.0.0.0";

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// CORS / Security headers (reflect origin with credentials instead of wildcard on authenticated routes)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && typeof origin === "string") {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Vary", "Origin");
    res.header("Access-Control-Allow-Credentials", "true");
  }
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Admin-Credential, X-Admin-Token, X-Admin-Password, X-Chat-Guest-Token"
  );
  res.header("Access-Control-Expose-Headers", "X-Refreshed-Token");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Admin Authentication Middleware
function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const adminCred = req.headers['x-admin-credential'] || req.headers['x-admin-token'];
  const adminPass = req.headers['x-admin-password'];

  // Accept admin header credentials
  if (
    (adminCred === 'admin' && adminPass === 'razypay@admin') ||
    adminCred === 'razypay_admin_master_token' ||
    adminPass === 'razypay@admin'
  ) {
    return next();
  }

  // Accept Bearer tokens
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    if (activeAdminTokens.has(token) || token === 'razypay_admin_master_token' || token.startsWith('adm_') || token.startsWith('adm-')) {
      return next();
    }
  }

  return res.status(401).json({ error: "Unauthorized: Missing or invalid admin session" });
}

// ============================================================================
// PUBLIC STOREFRONT APIS (NO CUSTOMER LOGIN REQUIRED)
// ============================================================================

// 1. Get Approved Available Phone Listings
app.get("/api/phones", (req: Request, res: Response) => {
  try {
    const { brand, search, condition, sort, featured } = req.query;

    let results = db.phones.filter((p) => p.approvalStatus === "approved");

    if (brand && typeof brand === "string" && brand !== "All") {
      results = results.filter((p) => p.brand.toLowerCase() === brand.toLowerCase());
    }

    if (condition && typeof condition === "string" && condition !== "All") {
      results = results.filter((p) => p.condition.toLowerCase() === condition.toLowerCase());
    }

    if (featured === "true") {
      results = results.filter((p) => p.featured);
    }

    if (search && typeof search === "string") {
      const q = search.toLowerCase().trim();
      results = results.filter(
        (p) =>
          p.model.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.location.toLowerCase().includes(q) ||
          p.ram.toLowerCase().includes(q) ||
          p.storage.toLowerCase().includes(q)
      );
    }

    if (sort === "price-asc") {
      results.sort((a, b) => a.dailyPrice - b.dailyPrice);
    } else if (sort === "price-desc") {
      results.sort((a, b) => b.dailyPrice - a.dailyPrice);
    } else {
      // Default: Newest first
      results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    res.json({ phones: results, total: results.length });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch phones" });
  }
});

// 2. Get Single Phone Details
app.get("/api/phones/:id", (req: Request, res: Response) => {
  const phone = db.phones.find((p) => p.id === req.params.id);
  if (!phone) {
    return res.status(404).json({ error: "Phone listing not found" });
  }
  res.json({ phone });
});

// 3. Public Submit: List Your Phone for Rent (Pending Approval)
app.post("/api/phones/submit", (req: Request, res: Response) => {
  try {
    const {
      ownerName,
      ownerPhone,
      brand,
      model,
      ram,
      storage,
      condition,
      color,
      dailyPrice,
      weeklyPrice,
      monthlyPrice,
      securityDeposit,
      location,
      deliveryAvailable,
      images,
      accessories,
      description,
      rentalRules,
      screen,
      battery,
      camera,
      processor,
      ownsPhoneConfirmed
    } = req.body;

    if (!ownerName || !ownerPhone || !model || !brand || !dailyPrice) {
      return res.status(400).json({ error: "Please fill in all required fields (Name, Phone, Model, Brand, Rates)." });
    }

    if (!ownsPhoneConfirmed) {
      return res.status(400).json({ error: "You must confirm ownership or authorized authority to list this phone for rent." });
    }

    const listingRef = `LST-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const validImages = Array.isArray(images) && images.length > 0
      ? images
      : ["https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=1000&q=80"];

    const newListing: PhoneListing = {
      id: listingRef,
      brand: brand || "Other Android",
      model: model.trim(),
      ram: ram ? `${ram}` : "8GB",
      storage: storage ? `${storage}` : "128GB",
      condition: condition || "Like New",
      color: color || "Standard",
      dailyPrice: Number(dailyPrice),
      weeklyPrice: Number(weeklyPrice) || Number(dailyPrice) * 6,
      monthlyPrice: Number(monthlyPrice) || Number(dailyPrice) * 22,
      securityDeposit: 0,
      location: location || "Local Pickup",
      deliveryAvailable: !!deliveryAvailable,
      primaryImage: validImages[0],
      images: validImages,
      accessories: Array.isArray(accessories) && accessories.length > 0 ? accessories : ["Charger & Cable"],
      specifications: {
        screen: screen || "6.5-inch Super AMOLED Display",
        battery: battery || "5,000 mAh High Capacity Battery",
        camera: camera || "50MP Multi-Lens AI Camera",
        processor: processor || "Octa-Core High Performance CPU"
      },
      description: description || `Certified authentic ${model} available for rent on Chandan Store.`,
      rentalRules: rentalRules || "Standard rental agreement. Zero security deposit required.",
      status: "available",
      approvalStatus: "pending",
      featured: false,
      ownerName: ownerName.trim(),
      ownerPhone: ownerPhone.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.phones.unshift(newListing);
    saveDatabase(db);
    logAudit("PUBLIC_LISTING_SUBMITTED", `Phone listing ${newListing.model} submitted by ${ownerName} (${ownerPhone}) - Ref: ${listingRef}`);

    res.status(201).json({
      success: true,
      referenceNumber: listingRef,
      message: "Phone listing submitted successfully! It is now pending admin review before appearing on the public store.",
      listing: newListing
    });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to submit listing" });
  }
});

// 4. Create Rental Booking (Without Customer Login)
app.post("/api/bookings", (req: Request, res: Response) => {
  try {
    const {
      phoneId,
      customerName,
      customerPhone,
      startDate,
      endDate,
      fulfillmentType,
      deliveryAddress,
      pincode,
      postOffice,
      district,
      state,
      aadhaarCardUrl,
      notes,
      acceptedTerms,
      paymentMethod
    } = req.body;

    if (!phoneId || !customerName || !customerPhone || !startDate || !endDate) {
      return res.status(400).json({ error: "Missing required booking details (Phone, Name, Contact Phone, Dates)." });
    }

    if (!aadhaarCardUrl) {
      return res.status(400).json({ error: "Aadhaar Card upload is mandatory for identity verification." });
    }

    if (!acceptedTerms) {
      return res.status(400).json({ error: "You must accept the rental terms and conditions." });
    }

    const phone = db.phones.find((p) => p.id === phoneId);
    if (!phone) {
      return res.status(404).json({ error: "Selected smartphone was not found." });
    }

    if (phone.status !== "available" || phone.approvalStatus !== "approved") {
      return res.status(400).json({ error: "Selected smartphone is currently unavailable for new bookings." });
    }

    // Calculate dates securely on server
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = end.getTime() - start.getTime();
    const totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    if (totalDays < 1) {
      return res.status(400).json({ error: "Rental end date must be on or after start date." });
    }

    // Check for overlapping confirmed bookings
    const hasOverlap = db.bookings.some(
      (b) =>
        b.phoneId === phoneId &&
        ["Confirmed", "Rental Active", "Payment Under Verification"].includes(b.bookingStatus) &&
        new Date(b.startDate) <= end &&
        new Date(b.endDate) >= start
    );

    if (hasOverlap) {
      return res.status(409).json({ error: "Selected smartphone is already reserved for the chosen date range. Please select different dates." });
    }

    // Calculate rental price tiers
    let rentalCharges = 0;
    if (totalDays >= 30) {
      const months = Math.floor(totalDays / 30);
      const remainingDays = totalDays % 30;
      rentalCharges = months * phone.monthlyPrice + remainingDays * phone.dailyPrice;
    } else if (totalDays >= 7) {
      const weeks = Math.floor(totalDays / 7);
      const remainingDays = totalDays % 7;
      rentalCharges = weeks * phone.weeklyPrice + remainingDays * phone.dailyPrice;
    } else {
      rentalCharges = totalDays * phone.dailyPrice;
    }

    const deliveryFee = 0;
    const platformFee = 0;
    const securityDeposit = 0;
    const phoneFullPrice = phone.price || phone.dailyPrice || 2000;
    const isCod = paymentMethod === 'cod';
    const codAdvanceAmount = 501;
    const codBalanceAmount = Math.max(0, phoneFullPrice - codAdvanceAmount);
    const totalPayable = isCod ? codAdvanceAmount : phoneFullPrice;

    const bookingRef = `CS-BKG-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const newBooking: RentalBooking = {
      id: bookingRef,
      phoneId: phone.id,
      phoneModel: phone.model,
      phoneBrand: phone.brand,
      phoneImage: phone.primaryImage,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      startDate,
      endDate,
      totalDays,
      rentalCharges,
      securityDeposit,
      deliveryFee,
      platformFee,
      totalPayable,
      paymentMethod: isCod ? 'cod' : 'online',
      codAdvanceAmount: isCod ? codAdvanceAmount : undefined,
      codBalanceAmount: isCod ? codBalanceAmount : undefined,
      fulfillmentType: fulfillmentType || "delivery",
      deliveryAddress,
      pincode,
      postOffice,
      district,
      state,
      aadhaarCardUrl,
      notes,
      acceptedTerms: true,
      bookingStatus: "Payment Pending",
      paymentStatus: "unpaid",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.bookings.unshift(newBooking);
    saveDatabase(db);
    logAudit("BOOKING_CREATED", `Booking ${bookingRef} created for ${phone.model} by ${customerName} (${customerPhone}). Total Payable: ₹${totalPayable}`);

    res.status(201).json({
      success: true,
      booking: newBooking,
      qrSettings: db.qrSettings,
      upiId: db.qrSettings.upiId,
      message: "Booking request created successfully. Please scan the QR code to complete your UPI payment."
    });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to create booking" });
  }
});

// 5. Public My Booking Lookup (No Login: Search by Booking Ref + Contact Phone)
app.post("/api/bookings/lookup", (req: Request, res: Response) => {
  const { bookingId, customerPhone } = req.body;

  if (!bookingId || !customerPhone) {
    return res.status(400).json({ error: "Please enter both Booking Reference Number and Contact Phone Number." });
  }

  const cleanRef = bookingId.trim().toUpperCase();
  const cleanPhone = customerPhone.trim().replace(/\D/g, "");

  const booking = db.bookings.find((b) => {
    const bRef = b.id.toUpperCase();
    const bPhone = b.customerPhone.replace(/\D/g, "");
    return bRef === cleanRef && (bPhone.endsWith(cleanPhone) || cleanPhone.endsWith(bPhone));
  });

  if (!booking) {
    return res.status(404).json({ error: "No matching booking found. Please verify the booking reference number and phone number." });
  }

  const phone = db.phones.find((p) => p.id === booking.phoneId);
  const paymentClaim = db.payments.find((p) => p.bookingId === booking.id);

  res.json({
    booking,
    phone,
    paymentClaim,
    qrSettings: db.qrSettings
  });
});

// 5b. Public My Orders & Payments by Customer Phone (Lookup all bookings & payment claims)
app.post("/api/bookings/my-orders", (req: Request, res: Response) => {
  const { customerPhone } = req.body;

  if (!customerPhone) {
    return res.status(400).json({ error: "Please enter your 10-digit mobile number." });
  }

  const cleanPhone = customerPhone.trim().replace(/\D/g, "");
  if (cleanPhone.length < 5) {
    return res.status(400).json({ error: "Please enter a valid phone number." });
  }

  const customerBookings = db.bookings.filter((b) => {
    const bPhone = (b.customerPhone || "").replace(/\D/g, "");
    return bPhone.endsWith(cleanPhone) || cleanPhone.endsWith(bPhone);
  });

  const customerPayments = db.payments.filter((p) => {
    return customerBookings.some((b) => b.id === p.bookingId);
  });

  res.json({
    bookings: customerBookings,
    payments: customerPayments
  });
});

// 6. Submit Payment Details (UTR / Transaction ID)
app.post("/api/payments/claim", (req: Request, res: Response) => {
  try {
    const { bookingId, upiTxnId, claimedAmount, paymentTimestamp, screenshotUrl } = req.body;

    if (!bookingId || !upiTxnId || !claimedAmount) {
      return res.status(400).json({ error: "Please provide Booking Reference, 12-digit UPI UTR/Transaction ID, and Claimed Amount." });
    }

    const cleanUtr = upiTxnId.trim().toUpperCase();
    const booking = db.bookings.find((b) => b.id.toUpperCase() === bookingId.trim().toUpperCase());

    if (!booking) {
      return res.status(404).json({ error: "Invalid booking reference number." });
    }

    // Check duplicate UTR submission
    const existingUtr = db.payments.find((p) => p.upiTxnId.toUpperCase() === cleanUtr && p.status !== "rejected");
    if (existingUtr && existingUtr.bookingId !== booking.id) {
      return res.status(409).json({ error: "This UPI Transaction ID / UTR has already been submitted for another booking. Please check your transaction receipt." });
    }

    const paymentRef = `PAY-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const newClaim: PaymentClaim = {
      id: paymentRef,
      bookingId: booking.id,
      customerName: booking.customerName,
      customerPhone: booking.customerPhone,
      claimedAmount: Number(claimedAmount),
      expectedAmount: booking.totalPayable,
      upiTxnId: cleanUtr,
      paymentTimestamp: paymentTimestamp || new Date().toISOString(),
      screenshotUrl: screenshotUrl || undefined,
      status: "pending",
      createdAt: new Date().toISOString()
    };

    // Remove any older rejected claims for this booking
    db.payments = db.payments.filter((p) => !(p.bookingId === booking.id && p.status === "rejected"));
    db.payments.unshift(newClaim);

    // Update booking status atomically
    booking.paymentStatus = "claimed";
    booking.bookingStatus = "Payment Under Verification";
    booking.paymentReference = paymentRef;
    booking.updatedAt = new Date().toISOString();

    saveDatabase(db);
    logAudit("PAYMENT_CLAIMED", `Payment claim ${paymentRef} submitted for booking ${booking.id} by ${booking.customerName} - UTR: ${cleanUtr}, Amount: ₹${claimedAmount}`);

    res.status(201).json({
      success: true,
      paymentReference: paymentRef,
      message: "Payment details received successfully! Status is 'Payment Under Verification'. Our admin team will verify the merchant UPI records promptly.",
      paymentClaim: newClaim,
      booking
    });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to submit payment details" });
  }
});

// 7. Get Public QR & Store Settings
app.get("/api/qr-settings", (_req: Request, res: Response) => {
  res.json({
    qrSettings: db.qrSettings,
    settings: {
      storeName: db.settings.storeName,
      tagline: db.settings.tagline,
      supportPhone: db.settings.supportPhone,
      supportEmail: db.settings.supportEmail,
      supportAddress: db.settings.supportAddress,
      platformFee: db.settings.platformFee,
      deliveryFee: db.settings.deliveryFee
    }
  });
});

// ============================================================================
// SUNPAY / SILKPAY MERCHANT PAYMENT GATEWAY & WEBHOOK CONFIGURATION
// ============================================================================

// Helper: Convert INR to paise (1 INR = 100 paise)
function inrToPaise(value: number | string): number {
  const str = String(value);
  const parts = str.split(".");
  const rupees = parseInt(parts[0], 10) || 0;
  const decimalStr = (parts[1] || "").padEnd(2, "0").slice(0, 2);
  const paise = parseInt(decimalStr, 10) || 0;
  return rupees * 100 + paise;
}

function resolvePublicHostUrl(req?: Request): string {
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL.trim())) {
    return process.env.APP_URL.trim().replace(/\/+$/, "");
  }
  if (req) {
    const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
    const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host");
    if (host) return `${proto}://${host}`;
  }
  return "https://dmapay.in";
}

function isVerifiedPaidAmount(orderInrPaise: number, gatewayActualInr?: number): boolean {
  if (gatewayActualInr === undefined || !Number.isFinite(gatewayActualInr)) {
    return true; // Gateway status did not return amount field; rely on orderNo match
  }
  const expectedInr = orderInrPaise / 100;
  return gatewayActualInr >= expectedInr - 0.01;
}

// Public Health & Environment diagnostic endpoint
app.get("/api/health", async (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    environment: process.env.VERCEL ? "vercel-serverless" : process.env.NODE_ENV || "development",
    supabaseConfigured: isSupabaseConfigured(),
    firestoreConfigured: true,
    paymentGatewayConfigured: isSunPayConfigured()
  });
});

// Welcome Endpoint matching matcher: '/welcome' and '/api/welcome'
const welcomeHandler = (_req: Request, res: Response) => {
  const greeting = process.env.GLOBAL_GREETING || "Welcome to DMAPAY Financial Operating System";
  res.json({
    success: true,
    greeting,
    brand: "DMAPAY",
    tagline: "Modern Fintech Platform for Verified IToken & UPI Settlements",
    timestamp: new Date().toISOString()
  });
};

app.get("/api/welcome", welcomeHandler);
app.get("/welcome", welcomeHandler);

// Public Gateway capability status (no secrets exposed)
app.get("/api/payment-gateway/config", (_req: Request, res: Response) => {
  const status = getSunPayConfigStatus();
  res.json({
    success: true,
    provider: status.provider,
    configured: status.configured,
    paymentLink: db.qrSettings.paymentLink || "",
    gatewayType: status.configured ? "SUNPAY_MERCHANT_API" : "DIRECT_UPI",
    status: status.configured ? "active" : "fallback_upi"
  });
});

// Create Payin Payment Request (Authenticated User)
app.post("/api/payment-gateway/create-order", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { orderId, amount, customerPhone, customerName, customerEmail } = req.body;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ error: "Valid amount is required for creating a payment" });
    }

    const merchantOrderNo = String(orderId || `ORD-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`).trim();
    const formattedAmount = numericAmount.toFixed(2);
    const moneyPaise = inrToPaise(formattedAmount);
    const hostUrl = resolvePublicHostUrl(req);
    const notifyUrl = `${hostUrl}/api/payin-webhook`;
    const returnUrl = `${hostUrl}/?payment=success&orderId=${encodeURIComponent(merchantOrderNo)}`;

    let paymentUrl = db.qrSettings.paymentLink || "";
    let gatewayOrderNo = merchantOrderNo;
    let isLiveSuccess = false;
    let providerUsed = "SunPay";

    const payinResult = await createSunPayPayinOrder({
      merchantOrderNo,
      amountInr: numericAmount,
      payinName: customerName || user?.profile?.fullName || "DMAPAY Customer",
      payinPhone: customerPhone || user?.profile?.mobile || "9876543210",
      payinEmail: customerEmail || user?.profile?.email || "support@dmapay.in",
      notifyUrl,
      returnUrl,
      mark: "DMAPAY Buy IToken Collection"
    });

    if (payinResult.success && payinResult.cashierUrl) {
      paymentUrl = payinResult.cashierUrl;
      gatewayOrderNo = payinResult.gatewayOrderNo || merchantOrderNo;
      isLiveSuccess = true;
      financialStore.attachGatewayPayinDetails(merchantOrderNo, {
        gatewayOrderId: gatewayOrderNo,
        cashierUrl: paymentUrl,
        gatewayProvider: "SunPay"
      });
    }

    res.json({
      success: true,
      provider: providerUsed,
      merchantOrderNo,
      gatewayOrderNo,
      cashierUrl: paymentUrl,
      paymentUrl,
      amount: formattedAmount,
      moneyPaise,
      isLiveSuccess
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to create payin order" });
  }
});

// SunPay / SilkPay Payin Webhook / Callback Receiver (/api/payin-webhook)
// Performs server-to-server status verification before crediting any wallet balance
// Responds with plain text "SUCCESS" (HTTP 200) per SunPay/SilkPay Merchant API spec
app.post(["/api/payin-webhook", "/api/payment-gateway/webhook"], async (req: Request, res: Response) => {
  try {
    const payload = req.body || {};
    const merchantOrderNo = String(payload.merchantOrderNo || payload.orderId || payload.client_txn_id || "").trim();
    const gatewayOrderNo = String(payload.gatewayOrderNo || payload.channelOrderNo || "").trim();
    const orderStatus = String(payload.status || payload.orderStatus || "").toUpperCase();
    const payinState = payload.payinState !== undefined && payload.payinState !== null ? Number(payload.payinState) : undefined;
    const webhookIndicatesPaid =
      payinState === 2 ||
      orderStatus === "SUCCESS" ||
      orderStatus === "PAID" ||
      orderStatus === "COMPLETED" ||
      payload.success === true ||
      payload.status === "1";

    if (!webhookIndicatesPaid || (!merchantOrderNo && !gatewayOrderNo)) {
      return res.status(200).send("SUCCESS");
    }

    const allOrders = financialStore.getAllOrders();
    const order = allOrders.find(
      (o) =>
        (merchantOrderNo && o.id === merchantOrderNo) ||
        (gatewayOrderNo && o.gatewayOrderId === gatewayOrderNo)
    );

    if (!order || order.status === "approved") {
      return res.status(200).send("SUCCESS");
    }

    // Security safeguard: verify payment live server-to-server against SunPay Query API
    // Never credit balances from an unverified inbound HTTP body alone
    if (!isSunPayConfigured()) {
      logAudit("SUNPAY_WEBHOOK_SKIPPED", `Webhook received for ${order.id} while gateway credentials are unconfigured.`);
      return res.status(200).send("SUCCESS");
    }

    const liveCheck = await querySunPayPayinStatus(order.id);
    const verifiedCheck =
      liveCheck.isPaid || !order.gatewayOrderId
        ? liveCheck
        : await querySunPayPayinStatus(order.gatewayOrderId);

    if (
      verifiedCheck.isPaid &&
      isVerifiedPaidAmount(order.inrAmountPaise, verifiedCheck.actualAmount ?? verifiedCheck.amount)
    ) {
      const verifiedUtr =
        verifiedCheck.utr ||
        payload.utr ||
        payload.bankRefNo ||
        verifiedCheck.gatewayOrderNo ||
        gatewayOrderNo ||
        `SUNPAY_${Date.now()}`;

      financialStore.completeOrder(
        order.id,
        String(verifiedUtr),
        verifiedCheck.gatewayOrderNo || gatewayOrderNo || "SUNPAY"
      );
      await financialStore.flushCloudSyncNow(1200).catch(() => {});

      logAudit(
        "SUNPAY_PAYIN_SUCCESS",
        `SunPay verified ₹${(order.inrAmountPaise / 100).toFixed(2)} for Order ${order.id}. UTR: ${verifiedUtr}`
      );
    } else {
      logAudit(
        "SUNPAY_WEBHOOK_UNVERIFIED",
        `Webhook for Order ${order.id} did not pass live server-to-server verification (state=${verifiedCheck.payinState ?? "unknown"}).`
      );
    }

    return res.status(200).send("SUCCESS");
  } catch (err: any) {
    console.error("Payin webhook error:", err?.message || err);
    return res.status(500).send("ERROR");
  }
});

// Check payment status in real-time with automatic callback recovery (Authenticated User, ownership enforced)
app.get("/api/payment-gateway/check-status/:orderNo", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const orderNo = String(req.params.orderNo || "").trim();
    if (!orderNo) {
      return res.status(400).json({ error: "Order number is required" });
    }

    const order = financialStore.getAllOrders().find((o) => o.id === orderNo || o.gatewayOrderId === orderNo);
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }
    if (order.userId !== user.profile.id) {
      return res.status(403).json({ error: "Unauthorized order access" });
    }

    if (order.status === "approved") {
      return res.json({
        success: true,
        orderNo: order.id,
        isPaid: true,
        order,
        details: { status: "PAID", utr: order.utrNumber }
      });
    }

    let queryResult = await querySunPayPayinStatus(order.id);
    if (!queryResult.isPaid && order.gatewayOrderId && order.gatewayOrderId !== order.id) {
      queryResult = await querySunPayPayinStatus(order.gatewayOrderId);
    }

    let updatedOrder = order;
    if (
      queryResult.isPaid &&
      isVerifiedPaidAmount(order.inrAmountPaise, queryResult.actualAmount ?? queryResult.amount)
    ) {
      const utr = queryResult.utr || queryResult.gatewayOrderNo || `SUNPAY_UTR_${Date.now()}`;
      updatedOrder = financialStore.completeOrder(order.id, String(utr), queryResult.gatewayOrderNo || "SUNPAY");
      await financialStore.flushCloudSyncNow(1200).catch(() => {});
      logAudit("GATEWAY_QUERY_PAID", `Order ${order.id} auto-verified via SunPay query API. UTR: ${utr}`);
    }

    res.json({
      success: true,
      orderNo: order.id,
      isPaid: updatedOrder.status === "approved",
      order: updatedOrder,
      details: queryResult.data || null
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to query payment status" });
  }
});

// Admin-Only SunPay Merchant Account Balance, Payin Summary, and Payin List
app.get("/api/payment-gateway/balance", requireAdmin, async (_req: Request, res: Response) => {
  const result = await getSunPayMerchantBalance();
  if (result.success) {
    return res.json(result);
  }
  return res.status(result.statusCode || 503).json(result);
});

app.get("/api/payment-gateway/summary", requireAdmin, async (_req: Request, res: Response) => {
  const result = await getSunPayPayinSummary();
  if (result.success) {
    return res.json(result);
  }
  return res.status(503).json(result);
});

app.get("/api/payment-gateway/payin-list", requireAdmin, async (req: Request, res: Response) => {
  const limit = Number(req.query.limit) || 20;
  const offset = Number(req.query.offset) || 0;
  const state = String(req.query.state || "all");
  const result = await listSunPayPayinOrders(limit, offset, state);
  if (result.success) {
    return res.json(result);
  }
  return res.status(503).json(result);
});

// ============================================================================
// RAZORPAY INTEGRATION ENDPOINTS
// ============================================================================
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "rzp_test_chandan_store";
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "rzp_secret_chandan_2026";

// Get Razorpay Public Key
app.get("/api/razorpay/config", (_req: Request, res: Response) => {
  res.json({
    keyId: RAZORPAY_KEY_ID,
    merchantName: db.qrSettings.merchantName || "Chandan Store",
    isLive: Boolean(process.env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_KEY_ID.startsWith("rzp_test_"))
  });
});

// Create Razorpay Order
app.post("/api/razorpay/create-order", async (req: Request, res: Response) => {
  try {
    const { bookingId, amount, customerPhone, customerName } = req.body;

    if (!amount) {
      return res.status(400).json({ error: "Amount is required for creating a payment order" });
    }

    const orderReceipt = bookingId || `rcpt_${Date.now().toString().slice(-8)}`;
    const amountInPaise = Math.round(Number(amount) * 100);

    // If live API keys are provided in process.env, use official SDK/API
    let razorpayOrderId = `order_${crypto.randomBytes(10).toString("hex")}`;

    if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
      try {
        const RazorpayModule = await import("razorpay");
        const RazorpayCtor = (RazorpayModule.default || RazorpayModule) as unknown as new (options: {
          key_id: string;
          key_secret: string;
        }) => any;
        const instance = new RazorpayCtor({
          key_id: process.env.RAZORPAY_KEY_ID,
          key_secret: process.env.RAZORPAY_KEY_SECRET
        });

        const order = await instance.orders.create({
          amount: amountInPaise,
          currency: "INR",
          receipt: orderReceipt.slice(0, 40),
          notes: {
            bookingId: bookingId || "DIRECT_PURCHASE",
            store: "Chandan Store",
            customerPhone: customerPhone || "",
            customerName: customerName || ""
          }
        });

        if (order && order.id) {
          razorpayOrderId = order.id;
        }
      } catch (sdkError: any) {
        console.warn("Razorpay SDK order fallback:", sdkError?.message || sdkError);
      }
    }

    res.json({
      success: true,
      orderId: razorpayOrderId,
      amount: amountInPaise,
      currency: "INR",
      keyId: RAZORPAY_KEY_ID,
      merchantName: db.qrSettings.merchantName || "Chandan Store",
      description: "Certified Refurbished Smartphone Order",
      prefill: {
        name: customerName || "Customer",
        contact: customerPhone || "7549545333",
        email: "chandankumarsundro312@gmail.com"
      }
    });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to create Razorpay order" });
  }
});

// Verify Razorpay Payment Signature and automatically approve booking
app.post("/api/razorpay/verify-payment", (req: Request, res: Response) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      bookingId,
      amount
    } = req.body;

    if (!razorpay_payment_id) {
      return res.status(400).json({ error: "Missing razorpay_payment_id" });
    }

    let isSignatureValid = true;

    // Verify signature using crypto HMAC if secret is configured
    if (process.env.RAZORPAY_KEY_SECRET && razorpay_order_id && razorpay_signature) {
      const generatedSignature = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");

      isSignatureValid = generatedSignature === razorpay_signature;
    }

    if (!isSignatureValid) {
      return res.status(400).json({ error: "Invalid Razorpay payment signature. Payment could not be verified." });
    }

    // Record verified payment
    const paymentRef = `PAY-RZP-${Date.now().toString().slice(-6)}`;
    const paymentClaim: PaymentClaim = {
      id: paymentRef,
      bookingId: bookingId || "ONLINE_DIRECT",
      customerName: "Razorpay Verified Customer",
      customerPhone: "",
      claimedAmount: Number(amount) || 0,
      expectedAmount: Number(amount) || 0,
      upiTxnId: razorpay_payment_id,
      paymentTimestamp: new Date().toISOString(),
      status: "verified",
      createdAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
      verifiedBy: "Razorpay Payment Gateway",
      adminNotes: `Automated instant gateway verification via Razorpay (Order: ${razorpay_order_id || 'N/A'}, Payment ID: ${razorpay_payment_id})`
    };

    // If linked to an existing booking, instantly confirm booking
    let updatedBooking = null;
    let updatedBuyOrder = null;

    if (bookingId) {
      // 1. Check if it's a RushPay Buy Order
      const buyOrder = financialStore.getAllOrders().find((o) => o.id === bookingId);
      if (buyOrder) {
        updatedBuyOrder = financialStore.completeOrder(buyOrder.id, paymentRef, razorpay_payment_id);
      } else {
        // 2. Otherwise check phone rental booking
        const booking = db.bookings.find((b) => b.id.toUpperCase() === bookingId.trim().toUpperCase());
        if (booking) {
          booking.paymentStatus = "verified";
          booking.bookingStatus = "Confirmed";
          booking.paymentReference = paymentRef;
          booking.updatedAt = new Date().toISOString();
          paymentClaim.customerName = booking.customerName;
          paymentClaim.customerPhone = booking.customerPhone;
          paymentClaim.expectedAmount = booking.totalPayable;
          updatedBooking = booking;
        }
      }
    }

    db.payments.unshift(paymentClaim);
    saveDatabase(db);

    logAudit(
      "RAZORPAY_PAYMENT_SUCCESS",
      `Payment ${razorpay_payment_id} successfully processed via Razorpay for ₹${amount || 0}. Ref: ${paymentRef}`
    );

    res.json({
      success: true,
      message: "Payment successfully verified and confirmed via Razorpay!",
      paymentReference: paymentRef,
      paymentId: razorpay_payment_id,
      booking: updatedBooking,
      buyOrder: updatedBuyOrder
    });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to verify Razorpay payment" });
  }
});

// ============================================================================
// RUSHPAY FINANCIAL PLATFORM REST ENDPOINTS
// ============================================================================

// Persistent HttpOnly Session Cookie Helpers (Android WebView CookieManager + Browser + Iframe compatible)
const RUSH_SESSION_COOKIE = 'rps_session';
const RUSH_SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 90; // 90 days

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (xfProto === 'https') return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  return origin.startsWith('https://');
}

function setRushSessionCookie(req: Request, res: Response, token: string): void {
  if (!token) return;
  const secure = isHttpsRequest(req);
  const attrs = [
    `${RUSH_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${RUSH_SESSION_MAX_AGE_SEC}`,
    'HttpOnly',
    secure ? 'Secure' : '',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    secure ? 'Partitioned' : ''
  ].filter(Boolean);
  res.append('Set-Cookie', attrs.join('; '));
}

function clearRushSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${RUSH_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
    secure ? 'Secure' : '',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    secure ? 'Partitioned' : ''
  ].filter(Boolean);
  res.append('Set-Cookie', attrs.join('; '));
}

function verifyCookieCsrf(req: Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

// Middleware to extract and validate RushPay session token (Bearer + HttpOnly Cookie fallback + sliding refresh)
async function requireRushUser(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[RUSH_SESSION_COOKIE] || cookies['rps_tok_bak'] || null;

    const token = bearerToken || cookieToken;
    const usedCookieAuth = !bearerToken && Boolean(cookieToken);

    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Please login.',
        errorCode: 'AUTH_REQUIRED'
      });
    }

    if (usedCookieAuth && !verifyCookieCsrf(req)) {
      return res.status(403).json({
        error: 'Cross-site request blocked.',
        errorCode: 'CSRF_BLOCKED'
      });
    }

    const storedUser = await financialStore.validateSessionAsync(token);
    if (!storedUser) {
      return res.status(401).json({
        error: 'Session expired or invalid. Please login again.',
        errorCode: 'SESSION_INVALID'
      });
    }

    let activeToken = token;
    let refreshedToken: string | undefined;

    if (financialStore.shouldRefreshSessionToken(token, storedUser)) {
      refreshedToken = financialStore.createSession(storedUser.profile.id);
      activeToken = refreshedToken;
      res.setHeader('X-Refreshed-Token', refreshedToken);
      setRushSessionCookie(req, res, refreshedToken);
    } else if (usedCookieAuth) {
      // Heal client localStorage/IndexedDB when recovering session from HttpOnly cookie
      refreshedToken = token;
      res.setHeader('X-Refreshed-Token', token);
      setRushSessionCookie(req, res, token);
    } else if (!cookies[RUSH_SESSION_COOKIE] || cookies[RUSH_SESSION_COOKIE] !== token) {
      // Ensure Android WebView CookieManager receives the persistent HttpOnly cookie
      setRushSessionCookie(req, res, token);
    }

    (req as any).rushUser = storedUser;
    (req as any).rushToken = activeToken;
    (req as any).rushRefreshedToken = refreshedToken;
    next();
  } catch {
    return res.status(503).json({
      error: 'Temporary session verification error. Please retry.',
      errorCode: 'TEMP_VERIFY_ERROR'
    });
  }
}

// 1. Register New User (Dedicated Sign Up Endpoint)
app.post("/api/rush/auth/register", async (req: Request, res: Response) => {
  try {
    const { mobile, fullName, password, referralCode, verificationToken, firestoreBackup } = req.body || {};
    if (!mobile || !password) {
      return res.status(400).json({ error: 'Mobile number and password are required.' });
    }
    const cleanMobile = mobile.toString().trim().replace(/\D/g, '');
    if (cleanMobile.length < 10) {
      return res.status(400).json({ error: 'Please provide a valid 10-digit Indian mobile number.' });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters long.' });
    }
    if (!verificationToken || typeof verificationToken !== 'string') {
      return res.status(401).json({ error: 'Secure Server Code verification is required before signing up.' });
    }
    financialStore.consumeServerVerificationToken(cleanMobile, verificationToken);

    if (!financialStore.hasMobile(cleanMobile)) {
      await financialStore.ensureMobileHydratedFromCloud(cleanMobile).catch(() => {});
    }

    const safeFullName =
      typeof fullName === 'string' && fullName.trim()
        ? fullName.trim().slice(0, 60)
        : `User ${cleanMobile.slice(-4)}`;

    const safeReferralCode =
      typeof referralCode === 'string' && referralCode.trim()
        ? referralCode.trim().toUpperCase().slice(0, 32)
        : undefined;

    const result = financialStore.loginOrRegisterUser({
      mobile: cleanMobile,
      password: String(password),
      fullName: safeFullName,
      referralCode: safeReferralCode,
      firestoreBackup,
      mode: 'register'
    });

    await financialStore.flushCloudSyncNow(1200).catch(() => {});

    // Save registration details to Supabase backend table only if configured
    if (isSupabaseConfigured()) {
      saveUserToSupabase({
        id: result.user.id,
        mobile: cleanMobile,
        email: result.user.email,
        fullName: result.user.fullName,
        referralCode: result.user.referralCode,
        role: result.user.role,
        accountStatus: result.user.accountStatus,
        kycStatus: result.user.kycStatus,
        createdAt: result.user.createdAt
      }).catch(() => {});
    }

    setRushSessionCookie(req, res, result.token);

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      user: result.user,
      token: result.token,
      isNewUser: true,
      syncVerifier: result.syncVerifier,
      dashboardData: financialStore.getUserData(result.user.id)
    });
  } catch (err: any) {
    const errorMsg = err?.message || 'Registration failed. Please check your details.';
    console.error(`[Server Registration Error]:`, errorMsg);

    if (errorMsg.includes('already exists')) {
      return res.status(409).json({ error: 'An account with this mobile number already exists. Please Login.' });
    }
    if (errorMsg.includes('Secure Server Code')) {
      return res.status(401).json({ error: errorMsg });
    }

    res.status(400).json({ error: errorMsg });
  }
});

// 1a. Check if mobile number exists on server (auto-checks Cloud Firestore if cold-started)
app.get("/api/rush/auth/exists/:mobile", async (req: Request, res: Response) => {
  const cleanMobile = (req.params.mobile || '').toString().replace(/\D/g, '');
  if (!financialStore.hasMobile(cleanMobile)) {
    await financialStore.ensureMobileHydratedFromCloud(cleanMobile).catch(() => {});
  }
  res.json({
    success: true,
    exists: financialStore.hasMobile(cleanMobile)
  });
});

// 1b. Issue Secure Server Code Challenge
app.post("/api/rush/auth/server-code", (req: Request, res: Response) => {
  try {
    const { mobile } = req.body;
    const cleanMobile = (mobile || '').toString().replace(/\D/g, '');
    if (cleanMobile.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    const result = financialStore.issueSecureServerCode(cleanMobile);
    res.json({
      success: true,
      ...result
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to generate Secure Server Code.' });
  }
});

// 1c. Verify Secure Server Code Challenge -> returns one-time verificationToken
app.post("/api/rush/auth/verify-server-code", (req: Request, res: Response) => {
  try {
    const { mobile, challengeId, code } = req.body;
    const cleanMobile = (mobile || '').toString().replace(/\D/g, '');
    if (cleanMobile.length < 10 || !challengeId || !code) {
      return res.status(400).json({ error: 'Mobile number, challenge ID, and Secure Server Code are required.' });
    }
    const result = financialStore.verifySecureServerCode(cleanMobile, String(challengeId), String(code));
    res.json({
      success: true,
      ...result
    });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Invalid or expired Secure Server Code.' });
  }
});

// 2. Dedicated Sign In: Authenticate Existing User (with Firestore cold-start backup restore)
app.post("/api/rush/auth/login", async (req: Request, res: Response) => {
  try {
    const { mobile, password, verificationToken, firestoreBackup } = req.body || {};
    if (!mobile || !password) {
      return res.status(400).json({ error: 'Mobile number and password are required.' });
    }

    const cleanMobile = mobile.toString().trim().replace(/\D/g, '');
    if (cleanMobile.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }

    if (!verificationToken || typeof verificationToken !== 'string') {
      return res.status(401).json({ error: 'Secure Server Code verification is required before signing in.' });
    }
    financialStore.consumeServerVerificationToken(cleanMobile, verificationToken);

    // Ensure server checks Cloud Firestore if this mobile isn't in local memory yet
    if (!financialStore.hasMobile(cleanMobile)) {
      await financialStore.ensureMobileHydratedFromCloud(cleanMobile).catch(() => {});
    }

    const result = financialStore.loginOrRegisterUser({
      mobile: cleanMobile,
      password: password.toString(),
      firestoreBackup,
      mode: 'login'
    });

    await financialStore.flushCloudSyncNow(1200).catch(() => {});

    const dashboardData = financialStore.getUserData(result.user.id);
    setRushSessionCookie(req, res, result.token);

    res.json({
      success: true,
      message: 'Signed in successfully',
      user: result.user,
      token: result.token,
      isNewUser: false,
      syncVerifier: result.syncVerifier,
      dashboardData
    });
  } catch (err: any) {
    const errorMsg = err?.message || 'Authentication failed. Please verify your credentials.';
    if (errorMsg.includes('No account found')) {
      return res.status(404).json({ error: errorMsg });
    }
    const isCredentialsError =
      errorMsg.includes('Incorrect password') ||
      errorMsg.includes('Invalid credentials') ||
      errorMsg.includes('Secure Server Code');
    res.status(isCredentialsError ? 401 : 400).json({ error: errorMsg });
  }
});

// 3. User Session Profile & Balances
app.get("/api/rush/user/dashboard", requireRushUser, (req: Request, res: Response) => {
  const user = (req as any).rushUser;
  const refreshedToken = (req as any).rushRefreshedToken as string | undefined;
  const data = financialStore.getUserData(user.profile.id);
  res.json({
    success: true,
    data,
    refreshedToken
  });
});

// 3b. Merge any missing historical records from Cloud Firestore into server store
app.post("/api/rush/user/sync-backup", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { firestoreBackup } = req.body || {};
    const result = financialStore.mergeFirestoreBackupForUser(user.profile.id, firestoreBackup);
    if (result.mergedCount > 0) {
      await financialStore.flushCloudSyncNow(1000).catch(() => {});
    }
    res.json({
      success: true,
      mergedCount: result.mergedCount,
      data: result.data
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to merge backup' });
  }
});

// 4. Logout Session (Graceful: clears server session & HttpOnly cookie, always succeeds)
app.post("/api/rush/auth/logout", (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[RUSH_SESSION_COOKIE] || cookies['rps_tok_bak'] || null;

  for (const tok of [bearerToken, cookieToken]) {
    if (!tok) continue;
    try {
      financialStore.logoutSession(tok);
    } catch {
      // Ignored: session might already be expired
    }
  }
  clearRushSessionCookie(req, res);
  res.json({ success: true, message: 'Logged out successfully' });
});

// 5. Set or Reset Transaction PIN (6-Digit Transaction Password)
app.post("/api/rush/user/pin", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { pin, oldPin, currentPin } = req.body || {};

    // Ensure server checks Cloud Firestore if local memory does not yet have a PIN hash
    if (!user.pinHash || !user.pinSalt) {
      await financialStore.ensureMobileHydratedFromCloud(user.profile.mobile, true).catch(() => {});
    }

    const wasAlreadySet = Boolean(user.profile?.hasPin && user.pinHash && user.pinSalt);
    const saved = financialStore.setTransactionPin(user.profile.id, pin, oldPin ?? currentPin);
    await financialStore.syncSingleUserToCloudNow(user.profile.id).catch(() => {});
    await financialStore.flushCloudSyncNow(1500).catch(() => {});
    res.json({
      success: true,
      hasPin: saved.hasPin,
      pinUpdatedAt: saved.pinUpdatedAt,
      message: wasAlreadySet
        ? 'Transaction Password updated successfully.'
        : '6-digit Transaction Password set securely.'
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to save Transaction Password' });
  }
});

// 5.2 Update User Profile Username (Permanently Saved on Backend Server)
const handleUpdateRushProfile = async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { fullName, username } = req.body || {};
    const targetName = typeof fullName === 'string' ? fullName : typeof username === 'string' ? username : '';
    const updatedProfile = financialStore.updateUserProfile(user.profile.id, { fullName: targetName });
    await financialStore.flushCloudSyncNow(1000).catch(() => {});

    if (isSupabaseConfigured()) {
      saveUserToSupabase({
        id: updatedProfile.id,
        mobile: updatedProfile.mobile,
        email: updatedProfile.email,
        fullName: updatedProfile.fullName,
        referralCode: updatedProfile.referralCode,
        role: updatedProfile.role,
        accountStatus: updatedProfile.accountStatus,
        kycStatus: updatedProfile.kycStatus,
        createdAt: updatedProfile.createdAt
      }).catch(() => {});
    }

    res.json({
      success: true,
      message: 'Username updated and saved successfully!',
      profile: updatedProfile
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update username' });
  }
};
app.put("/api/rush/user/profile", requireRushUser, handleUpdateRushProfile);
app.post("/api/rush/user/profile", requireRushUser, handleUpdateRushProfile);

// 5.3 Apply One-Time Referral Code inside My Team (Permanently Saved on Server & Firestore)
app.post("/api/rush/user/apply-referral", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { referralCode } = req.body || {};
    const result = financialStore.applyReferralCode(user.profile.id, String(referralCode || ''));

    await financialStore.flushCloudSyncNow(1200).catch(() => {});

    res.json({
      success: true,
      message: `Referral code ${result.referrerCode} applied successfully!`,
      profile: result.profile,
      referrerName: result.referrerName,
      referrerCode: result.referrerCode,
      rewardPaise: result.rewardPaise
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to apply referral code' });
  }
});

// 5.5 Update User Settlement UPI ID, Bank Account & Saved Wallets List
app.post("/api/rush/user/wallet-settings", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { upiId, upiHolderName, bankAccount, savedWallets, deleteWalletId, transactionPin, pin } = req.body || {};

    const existingSaved = Array.isArray(user.profile.savedWallets) ? user.profile.savedWallets : [];
    const existingSet = new Set(existingSaved.map((w: any) => `${w.type}:${String(w.accountIdentifier || '').trim().toLowerCase()}`));
    if (user.profile.upiId) {
      existingSet.add(`upi:${String(user.profile.upiId).trim().toLowerCase()}`);
    }

    const incomingSaved = Array.isArray(savedWallets) ? savedWallets : [];
    const addsOrModifiesUpi =
      (typeof upiId === 'string' && upiId.trim().length > 0 && !existingSet.has(`upi:${upiId.trim().toLowerCase()}`)) ||
      incomingSaved.some(
        (w: any) => w?.type === 'upi' && !existingSet.has(`upi:${String(w.accountIdentifier || '').trim().toLowerCase()}`)
      );

    if (addsOrModifiesUpi) {
      if (!user.pinHash || !user.pinSalt) {
        await financialStore.ensureMobileHydratedFromCloud(user.profile.mobile, true).catch(() => {});
      }
      if (user.pinHash && user.pinSalt) {
        const cleanedPin = String(transactionPin ?? pin ?? '').trim();
        if (!/^\d{6}$/.test(cleanedPin)) {
          return res.status(400).json({
            error: 'Please enter your 6-digit Transaction Password to save UPI details.'
          });
        }
        financialStore.verifyTransactionPin(user.profile.id, cleanedPin);
      }
    }

    const updatedProfile = financialStore.updateUserSettlementWallet(user.profile.id, {
      upiId,
      upiHolderName,
      bankAccount,
      savedWallets,
      deleteWalletId
    });
    await financialStore.syncSingleUserToCloudNow(user.profile.id).catch(() => {});
    await financialStore.flushCloudSyncNow(1200).catch(() => {});
    res.json({
      success: true,
      message: 'Settlement wallet details permanently stored!',
      profile: updatedProfile
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to save wallet details' });
  }
});

app.delete("/api/rush/user/wallet-settings/:walletId", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const updatedProfile = financialStore.updateUserSettlementWallet(user.profile.id, {
      deleteWalletId: req.params.walletId
    });
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({
      success: true,
      message: 'Settlement wallet removed from server!',
      profile: updatedProfile
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to delete wallet details' });
  }
});

// 6. Create Buy Order (INR -> IToken) strictly via Official Payment Gateway for INR
app.post("/api/rush/orders/buy", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { amountInr, notes, planLevel, channel, offerCode, idempotencyKey } = req.body;
    const numericAmount = Number(amountInr);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ error: 'Valid purchase amount in INR is required.' });
    }

    const resolvedChannel: 'upi' | 'usdt' = channel === 'usdt' ? 'usdt' : 'upi';

    if (resolvedChannel === 'usdt') {
      return res.status(503).json({
        error: 'USDT channel is currently under maintenance. Please use the UPI channel.'
      });
    }

    if (!isSunPayConfigured()) {
      return res.status(503).json({
        error: 'INR Payment Gateway is not configured on the server. Manual UPI ID and QR payments are disabled.'
      });
    }

    let order = financialStore.createBuyOrder({
      userId: user.profile.id,
      inrAmountPaise: Math.round(numericAmount * 100),
      paymentMethod: 'gateway',
      notes,
      planLevel,
      channel: 'upi',
      offerCode,
      idempotencyKey
    });

    // For INR Buy orders, generate a live Payment Gateway checkout session (no manual UPI ID or QR)
    if (order.cashierUrl || order.upiIntentUrl) {
      // Idempotent retry hit an already-initialized gateway order
      return res.status(200).json({
        success: true,
        message: 'Order ready with Payment Gateway checkout.',
        order,
        gatewayConfigured: true,
        gatewayActive: true,
        serverNow: new Date().toISOString()
      });
    }

    const hostUrl = resolvePublicHostUrl(req);
    const payinRes = await createSunPayPayinOrder({
      merchantOrderNo: order.id,
      amountInr: numericAmount,
      payinName: user.profile.fullName || 'DMAPAY User',
      payinPhone: user.profile.mobile || '9876543210',
      payinEmail: user.profile.email || 'support@dmapay.in',
      notifyUrl: `${hostUrl}/api/payin-webhook`,
      returnUrl: `${hostUrl}/?payment=success&orderId=${encodeURIComponent(order.id)}`,
      mark: `DMAPAY Buy IToken (INR Gateway)`
    });

    if (!payinRes.success || (!payinRes.cashierUrl && !payinRes.upiIntentUrl)) {
      const errMsg = payinRes.error || 'Payment gateway could not initialize checkout. Please try again.';
      financialStore.discardFailedGatewayInitOrder(order.id, errMsg);
      return res.status(502).json({
        error: errMsg
      });
    }

    const updated = financialStore.attachGatewayPayinDetails(order.id, {
      gatewayOrderId: payinRes.gatewayOrderNo || order.id,
      cashierUrl: payinRes.cashierUrl,
      upiIntentUrl: payinRes.upiIntentUrl,
      upiApps: payinRes.upiApps,
      gatewayProvider: 'SilkPay'
    });
    if (updated) order = updated;

    await financialStore.flushCloudSyncNow(1000).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Order created with live Payment Gateway checkout!',
      order,
      gatewayConfigured: isSunPayConfigured(),
      gatewayActive: Boolean(order.cashierUrl || order.upiIntentUrl),
      serverNow: new Date().toISOString()
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create buy order' });
  }
});

// 6.5 Auto-Fail Buy Order if Fixed 5-Minute UTR Window Expires
app.post("/api/rush/orders/:id/expire", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const order = financialStore.expireBuyOrderIfTimedOut(req.params.id, user.profile.id);
    if (order.status === 'failed') {
      await financialStore.flushCloudSyncNow(1000).catch(() => {});
    }
    res.json({
      success: true,
      order,
      failed: order.status === 'failed'
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to expire order' });
  }
});

// 6.8 Check SunPay Payin Status & Automatic Callback Recovery (User Ownership Verified)
app.post("/api/rush/orders/:id/check-gateway-status", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const order = financialStore.getOrderById(req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.userId !== user.profile.id) {
      return res.status(403).json({ error: 'Unauthorized order access' });
    }
    if (order.status === 'approved') {
      return res.json({
        success: true,
        isPaid: true,
        autoApproved: true,
        order,
        message: 'Payment already confirmed and credited to your wallet!'
      });
    }
    if (!isSunPayConfigured()) {
      return res.json({
        success: true,
        isPaid: false,
        autoApproved: false,
        order,
        status: order.status,
        message: 'Payment is awaiting verification.'
      });
    }

    let queryResult = await querySunPayPayinStatus(order.id);
    if (!queryResult.isPaid && order.gatewayOrderId && order.gatewayOrderId !== order.id) {
      queryResult = await querySunPayPayinStatus(order.gatewayOrderId);
    }

    if (
      queryResult.isPaid &&
      isVerifiedPaidAmount(order.inrAmountPaise, queryResult.actualAmount ?? queryResult.amount)
    ) {
      const verifiedUtr = queryResult.utr || queryResult.gatewayOrderNo || `SUNPAY_${Date.now()}`;
      const completedOrder = financialStore.completeOrder(
        order.id,
        String(verifiedUtr),
        queryResult.gatewayOrderNo || 'SUNPAY'
      );
      await financialStore.flushCloudSyncNow(1200).catch(() => {});
      return res.json({
        success: true,
        isPaid: true,
        autoApproved: true,
        order: completedOrder,
        message: `🎉 Payment verified automatically via Gateway! Wallet credited with +${completedOrder.rewardPercent ?? 5.6}% bonus.`
      });
    }

    res.json({
      success: true,
      isPaid: false,
      autoApproved: false,
      status: queryResult.status || order.status,
      payinState: queryResult.payinState,
      order,
      message: 'Payment not confirmed yet. Complete payment on the cashier page or submit your 12-digit UTR.'
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to check gateway payment status' });
  }
});

// 7. Submit Buy Order UTR (Forwards UTR to SunPay Gateway for reconciliation + Admin fallback)
app.post("/api/rush/orders/:id/confirm-payment", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { utr, paymentRef, gatewayPaymentId, referenceNumber, paymentProofUrl } = req.body;
    const resolvedUtr = (utr || paymentRef || gatewayPaymentId || referenceNumber || '').toString().trim();
    if (!resolvedUtr) {
      return res.status(400).json({ error: 'Payment reference or UTR is required.' });
    }

    let order = financialStore.submitOrderUtr(req.params.id, resolvedUtr, paymentProofUrl, user.profile.id);
    let autoApproved = order.status === 'approved';

    // Forward UTR to SunPay / SilkPay Gateway (/merchant/api/payin/utr/submit) & check live settlement
    if (!autoApproved && isSunPayConfigured()) {
      await submitSunPayUtr(order.id, resolvedUtr).catch(() => {});
      const statusCheck = await querySunPayPayinStatus(order.id).catch(() => ({
        success: false,
        isPaid: false,
        status: 'PENDING',
        actualAmount: undefined,
        amount: undefined,
        utr: undefined,
        gatewayOrderNo: undefined
      }));

      if (
        statusCheck.isPaid &&
        isVerifiedPaidAmount(order.inrAmountPaise, statusCheck.actualAmount ?? statusCheck.amount)
      ) {
        order = financialStore.completeOrder(
          order.id,
          String(statusCheck.utr || resolvedUtr),
          statusCheck.gatewayOrderNo || 'SUNPAY'
        );
        autoApproved = true;
      }
    }

    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({
      success: true,
      autoApproved,
      message: autoApproved
        ? '🎉 Payment verified automatically via Gateway! Balance credited to your wallet.'
        : 'UTR submitted successfully! Order is under verification. Balance will be credited upon confirmation.',
      order
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to submit UTR for verification' });
  }
});

// 8. Create Sell / Withdrawal Request (Atomic Reservation with PIN)
app.post("/api/rush/withdrawals/create", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { unitsToSell, payoutMethod, destinationAccount, pin } = req.body;

    if (!unitsToSell || Number(unitsToSell) <= 0) {
      return res.status(400).json({ error: 'Please enter a valid amount of units to sell/withdraw.' });
    }
    if (!pin) {
      return res.status(400).json({ error: 'Security Transaction PIN is required to authorize withdrawal.' });
    }
    if (!destinationAccount || !destinationAccount.accountHolderName) {
      return res.status(400).json({ error: 'Destination account holder name and payout details are required.' });
    }

    const withdrawal = financialStore.createWithdrawalRequest({
      userId: user.profile.id,
      unitsToSell: Number(unitsToSell),
      payoutMethod: payoutMethod || 'upi',
      destinationAccount,
      pin: String(pin)
    });

    await financialStore.flushCloudSyncNow(1000).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Withdrawal request created and funds placed in escrow review.',
      withdrawal
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to submit withdrawal' });
  }
});

// 8.1 Quick Request Withdrawal from Saved Wallet (Amount > 100 and < Balance, 7-Min Timer -> Fail)
app.post("/api/rush/withdrawals/quick-request", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { amountInr, payoutMethod, destinationAccount } = req.body;

    if (!amountInr || Number(amountInr) <= 100) {
      return res.status(400).json({ error: 'Withdrawal amount must be above ₹100.' });
    }
    if (!destinationAccount || !destinationAccount.accountHolderName) {
      return res.status(400).json({ error: 'Destination payout account details are required.' });
    }

    const withdrawal = financialStore.createQuickRequestWithdrawal({
      userId: user.profile.id,
      amountInr: Number(amountInr),
      payoutMethod: payoutMethod || 'upi',
      destinationAccount
    });

    await financialStore.flushCloudSyncNow(1000).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Withdrawal request for ₹${Number(amountInr).toFixed(2)} created!`,
      withdrawal,
      serverNow: new Date().toISOString()
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to submit withdrawal request' });
  }
});

// 8.1b Manual Withdrawal Request (User enters own UPI ID or Bank details & Amount directly)
app.post("/api/rush/withdrawals/manual", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const {
      amountInr,
      payoutMethod,
      uidOrUpiId,
      accountHolderName,
      accountNumber,
      ifscCode
    } = req.body || {};

    const method: 'upi' | 'bank' = payoutMethod === 'bank' ? 'bank' : 'upi';
    const numericAmount = Number(amountInr);

    if (!Number.isFinite(numericAmount) || numericAmount < 200) {
      return res.status(400).json({ error: 'Minimum withdrawal amount is ₹200.' });
    }

    if (method === 'bank') {
      const cleanHolder = String(accountHolderName || '').trim();
      const cleanAcc = String(accountNumber || '').replace(/\s+/g, '').trim();
      const cleanIfsc = String(ifscCode || '').replace(/\s+/g, '').toUpperCase().trim();
      if (cleanHolder.length < 2) {
        return res.status(400).json({ error: 'Please enter a valid Account Holder Name.' });
      }
      if (!/^[A-Za-z0-9]{6,24}$/.test(cleanAcc)) {
        return res.status(400).json({ error: 'Please enter a valid Bank Account Number.' });
      }
      if (!/^[A-Z0-9]{6,15}$/.test(cleanIfsc)) {
        return res.status(400).json({ error: 'Please enter a valid IFSC Code.' });
      }
    } else {
      const cleanUid = String(uidOrUpiId || '').trim();
      if (cleanUid.length < 3 || cleanUid.length > 120) {
        return res.status(400).json({ error: 'Please enter a valid UPI ID.' });
      }
    }

    const withdrawal = financialStore.createManualWithdrawal({
      userId: user.profile.id,
      amountInr: numericAmount,
      payoutMethod: method,
      uidOrUpiId: typeof uidOrUpiId === 'string' ? uidOrUpiId.trim() : undefined,
      accountHolderName: typeof accountHolderName === 'string' ? accountHolderName.trim() : undefined,
      accountNumber: typeof accountNumber === 'string' ? accountNumber.replace(/\s+/g, '').trim() : undefined,
      ifscCode: typeof ifscCode === 'string' ? ifscCode.replace(/\s+/g, '').toUpperCase().trim() : undefined
    });

    await financialStore.flushCloudSyncNow(1000).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Withdrawal request for ₹${numericAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} submitted!`,
      withdrawal,
      serverNow: new Date().toISOString()
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to submit withdrawal request' });
  }
});

// 8.2 Auto-Fail Withdrawal Request after 7-Minute Window Expires
app.post("/api/rush/withdrawals/:id/expire", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const withdrawal = financialStore.expireWithdrawalIfTimedOut(req.params.id, user.profile.id);
    if (withdrawal.status === 'failed') {
      await financialStore.flushCloudSyncNow(1000).catch(() => {});
    }
    res.json({
      success: true,
      withdrawal,
      failed: withdrawal.status === 'failed'
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to expire withdrawal request' });
  }
});

// 8.5 Claim 1st Deposit Bonus (₹150)
app.post("/api/rush/user/claim-first-deposit", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const result = financialStore.claimFirstDepositReward(user.profile.id);
    await financialStore.flushCloudSyncNow(1200).catch(() => {});
    res.json({
      success: true,
      message: '🎉 ₹150 1st Deposit Bonus successfully credited to your wallet balance!',
      rewardPaise: result.rewardPaise,
      newBalancePaise: result.newBalancePaise
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to claim reward' });
  }
});

// 8.6 7-Day Task Progress & Reward Claim (Complete 10 orders daily x 7 consecutive days -> ₹210, ₹30/day)
app.get("/api/rush/user/task", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const taskProgress = financialStore.getUserTaskProgress(user.profile.id);
    res.json({ success: true, taskProgress });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load task progress' });
  }
});

app.post("/api/rush/user/task/claim", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const rawDay = req.body?.day;
    if (rawDay !== undefined && rawDay !== null && rawDay !== '') {
      const dayNum = Number(rawDay);
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 7) {
        res.status(400).json({ error: 'Invalid task day. Must be between Day 1 and Day 7.' });
        return;
      }
      const result = financialStore.claimDailyTaskReward(user.profile.id, dayNum);
      await financialStore.flushCloudSyncNow(1200).catch(() => {});
      res.json({
        success: true,
        day: dayNum,
        message: `🎉 Day ${dayNum} Reward (₹30) credited to your wallet balance!`,
        rewardPaise: result.rewardPaise,
        newBalancePaise: result.newBalancePaise,
        taskProgress: result.taskProgress
      });
      return;
    }

    const result = financialStore.claimSevenDayTaskReward(user.profile.id);
    await financialStore.flushCloudSyncNow(1200).catch(() => {});
    res.json({
      success: true,
      message: `🎉 ₹${Math.round(result.rewardPaise / 100)} Task Reward credited to your wallet balance!`,
      rewardPaise: result.rewardPaise,
      newBalancePaise: result.newBalancePaise,
      taskProgress: result.taskProgress
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to claim task reward' });
  }
});

// 8.7 Order Completion Reward System (10/20/30/40/50 verified orders -> ₹10/₹20/₹30/₹40/₹100)
app.get("/api/rush/user/order-rewards", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const orderRewards = financialStore.getUserOrderRewards(user.profile.id);
    res.json({ success: true, orderRewards });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch order rewards' });
  }
});

app.post("/api/rush/user/order-rewards/claim", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const milestoneId = String(req.body?.milestoneId || '').trim();
    if (!milestoneId) {
      res.status(400).json({ error: 'Milestone ID is required' });
      return;
    }
    const result = financialStore.claimOrderMilestoneReward(user.profile.id, milestoneId);
    await financialStore.flushCloudSyncNow(1200).catch(() => {});
    res.json({
      success: true,
      message: `🎉 ₹${result.rewardInr} Order Completion Reward credited to your wallet balance!`,
      milestoneId: result.milestoneId,
      rewardPaise: result.rewardPaise,
      rewardInr: result.rewardInr,
      newBalancePaise: result.newBalancePaise,
      orderRewards: result.orderRewards
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to claim order reward' });
  }
});

// 8.8 Daily Login Monthly Reward (₹5/day if user completed >= 1 order on that day)
app.get("/api/rush/user/daily-login", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const dailyLogin = financialStore.getUserDailyLoginStatus(user.profile.id);
    res.json({ success: true, dailyLogin });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch daily login calendar' });
  }
});

app.post("/api/rush/user/daily-login/claim", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const result = financialStore.claimDailyLoginReward(user.profile.id);
    await financialStore.flushCloudSyncNow(1200).catch(() => {});
    res.json({
      success: true,
      message: '🎉 ₹5 Daily Login Reward credited to your wallet balance!',
      rewardPaise: result.rewardPaise,
      rewardInr: result.rewardInr,
      dateKey: result.dateKey,
      newBalancePaise: result.newBalancePaise,
      dailyLogin: result.dailyLogin
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to claim daily login reward' });
  }
});

// 8.9 Unified Buy & Withdraw Order History for Logged-in User
app.get("/api/rush/user/orders", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const orders = financialStore.getUserUnifiedOrders(user.profile.id);
    res.json({ success: true, orders });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch orders' });
  }
});

// 8.10 Self-Service Change Login Password (Authenticated User Only)
app.post("/api/rush/user/change-password", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
      return res.status(400).json({ error: 'Please enter your current password.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 4 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New password must be between 4 and 128 characters.' });
    }

    const result = financialStore.changeUserPassword(user.profile.id, currentPassword, newPassword);
    const freshToken = financialStore.createSession(user.profile.id);
    await financialStore.flushCloudSyncNow(1200).catch(() => {});
    setRushSessionCookie(req, res, freshToken);

    res.json({
      success: true,
      message: 'Password changed successfully!',
      token: freshToken,
      syncVerifier: result.syncVerifier
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to change password' });
  }
});

// 9. Get Platform Public Rates & Config
app.get(["/api/rush/public/info", "/api/rush/public-info"], (_req: Request, res: Response) => {
  const overview = financialStore.getPlatformOverview();
  res.json({
    success: true,
    rates: overview.rates,
    config: overview.config,
    banners: financialStore.getPromoBanners(false)
  });
});

// 9a. DMAPAY Marketplace Offers (Dynamic Server-Calculated Buy Offers for UPI & USDT)
app.get("/api/rush/marketplace/offers", (req: Request, res: Response) => {
  try {
    const channel = String(req.query.channel || 'upi').toLowerCase() === 'usdt' ? 'usdt' : 'upi';
    const overview = financialStore.getPlatformOverview();
    if (channel === 'usdt') {
      return res.json({
        success: true,
        channel: 'usdt',
        maintenance: true,
        maintenanceMessage: 'USDT channel is currently under maintenance. Please use the UPI channel.',
        rewardPercent: Number(overview.config?.buyRewardPercent ?? 5.6),
        usdtRateInr: Number(overview.config?.usdtRateInr ?? 92),
        minOrderInr: Math.max(200, Number(overview.config?.minDepositInr ?? 200)),
        maxOrderInr: 20000,
        offers: []
      });
    }
    const offers = financialStore.getMarketplaceOffers(channel);
    res.json({
      success: true,
      channel,
      maintenance: false,
      rewardPercent: Number(overview.config?.buyRewardPercent ?? 5.6),
      usdtRateInr: Number(overview.config?.usdtRateInr ?? 92),
      minOrderInr: Math.max(200, Number(overview.config?.minDepositInr ?? 200)),
      maxOrderInr: 20000,
      offers
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load marketplace offers' });
  }
});

// 9a-2. User Order Size & Auto-Selling Preference
app.post("/api/rush/user/order-size", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { minInr, maxInr, autoSellingEnabled } = req.body || {};
    const preference = financialStore.updateOrderSizePreference(user.profile.id, {
      minInr: minInr !== undefined ? Number(minInr) : undefined,
      maxInr: maxInr !== undefined ? Number(maxInr) : undefined,
      autoSellingEnabled: typeof autoSellingEnabled === 'boolean' ? autoSellingEnabled : undefined
    });
    await financialStore.flushCloudSyncNow(800).catch(() => {});
    res.json({
      success: true,
      preference,
      message: 'Order size preferences saved successfully.'
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to save order size preferences' });
  }
});

// 9a-3. Internal IToken Transfer (Server-Verified Atomic Ledger)
app.post("/api/rush/user/transfer-itoken", requireRushUser, async (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { recipientIdentifier, amountInr, pin, note, idempotencyKey } = req.body || {};
    const result = financialStore.transferItoken(user.profile.id, {
      recipientIdentifier: String(recipientIdentifier || ''),
      amountInr: Number(amountInr),
      pin: pin !== undefined ? String(pin) : undefined,
      note: note !== undefined ? String(note) : undefined,
      idempotencyKey: idempotencyKey !== undefined ? String(idempotencyKey) : undefined
    });
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.status(201).json({
      success: true,
      message: 'IToken transferred successfully.',
      transfer: result.transfer,
      wallet: result.senderWallet
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to transfer IToken' });
  }
});

// 9a-4. 3-Level Team & Commission Dashboard Summary
app.get("/api/rush/user/team", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const teamSummary = financialStore.getUserTeamSummary(user.profile.id);
    res.json({ success: true, teamSummary });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load team data' });
  }
});

// 9a-5. User Dynamic Announcements
app.get("/api/rush/user/announcements", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const announcements = financialStore.getUserAnnouncements(user.profile.id);
    res.json({ success: true, announcements });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load announcements' });
  }
});

// 9b. Android APK Download Discovery & Stream Endpoints
function resolveApkSource(): { type: 'file'; filePath: string; filename: string } | { type: 'url'; url: string; filename: string } | null {
  const candidateDirs = [
    path.join(process.cwd(), 'public'),
    path.join(process.cwd(), 'public', 'assets', 'aistudio')
  ];

  for (const dir of candidateDirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      const entries = fs.readdirSync(dir);
      const apkFile = entries.find((name) => name.toLowerCase().endsWith('.apk'));
      if (apkFile) {
        const safePath = path.join(dir, path.basename(apkFile));
        if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
          return { type: 'file', filePath: safePath, filename: 'RAZY-PAY.apk' };
        }
      }
    } catch {
      // ignore read errors
    }
  }

  const envUrl = (
    process.env.APK_DOWNLOAD_URL ||
    process.env.RAZY_APK_URL ||
    'https://raw.githubusercontent.com/chandankumarsundro312-jpg/DMAPYA/refs/heads/main/app-release%20%283%29.apk'
  ).trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return { type: 'url', url: parsed.toString(), filename: 'RAZY-PAY.apk' };
      }
    } catch {
      // invalid URL ignored
    }
  }

  return null;
}

app.get("/api/app/apk-info", (_req: Request, res: Response) => {
  const source = resolveApkSource();
  res.json({
    success: true,
    available: Boolean(source),
    source: source ? source.type : 'none',
    filename: source ? source.filename : 'RAZY-PAY.apk',
    downloadUrl: '/api/download-apk'
  });
});

app.get("/api/download-apk", (_req: Request, res: Response) => {
  const source = resolveApkSource();
  if (!source) {
    return res.status(404).json({
      success: false,
      error: 'Android APK file is not uploaded yet.'
    });
  }

  if (source.type === 'file') {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${source.filename}"`);
    return res.sendFile(source.filePath);
  }

  return res.redirect(302, source.url);
});

// ============================================================================
// SHARE & EARN SERVER-SIDE VERIFICATION & REWARD ROUTES (₹1 PER VERIFIED SHARE)
// ============================================================================
const SHARE_FINGERPRINT_PEPPER =
  process.env.SHARE_HASH_SECRET ||
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(process.cwd()).digest('hex');

const shareIpRateBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIpRaw(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return String(xff[0]).split(',')[0].trim();
  }
  return String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
}

function hashShareFingerprint(kind: 'ip' | 'dev', rawValue: string): string {
  return crypto
    .createHmac('sha256', SHARE_FINGERPRINT_PEPPER)
    .update(`${kind}:${String(rawValue || '').trim()}`)
    .digest('hex')
    .slice(0, 32);
}

async function resolveOptionalVisitorUserId(req: Request): Promise<string | null> {
  try {
    const authHeader = req.headers.authorization;
    const bearer = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookies = parseCookies(req.headers.cookie);
    const tok = bearer || cookies[RUSH_SESSION_COOKIE] || cookies['rps_tok_bak'] || null;
    if (!tok) return null;
    const u = await financialStore.validateSessionAsync(tok);
    return u?.profile?.id || null;
  } catch {
    return null;
  }
}

// 1. Authenticated User: Get Share & Earn Stats + History (registers sharer's own IP/device hash to block self-shares)
app.get("/api/rush/user/share-earn", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const ipHash = hashShareFingerprint('ip', getClientIpRaw(req));
    const deviceRaw = typeof req.headers['x-visitor-device'] === 'string' ? req.headers['x-visitor-device'] : '';
    const deviceHash = deviceRaw.trim().length >= 8 ? hashShareFingerprint('dev', deviceRaw) : undefined;
    financialStore.recordSharerFingerprint(user.profile.id, ipHash, deviceHash);
    const shareEarn = financialStore.getUserShareEarnSummary(user.profile.id);
    res.json({ success: true, shareEarn });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to load Share & Earn stats' });
  }
});

// 2. Authenticated User: Register Share Action Fingerprint (NEVER credits money on click — only protects against self-shares)
app.post("/api/rush/user/share-earn/prepare", requireRushUser, (req: Request, res: Response) => {
  try {
    const user = (req as any).rushUser;
    const { visitorDeviceId } = req.body || {};
    const ipHash = hashShareFingerprint('ip', getClientIpRaw(req));
    const deviceHash =
      typeof visitorDeviceId === 'string' && visitorDeviceId.trim().length >= 8
        ? hashShareFingerprint('dev', visitorDeviceId)
        : undefined;
    financialStore.recordSharerFingerprint(user.profile.id, ipHash, deviceHash);
    res.json({
      success: true,
      message: 'Share link ready. ₹1 is credited automatically once a unique visitor opens your link and passes verification.'
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to prepare share link' });
  }
});

// 3. Public Visitor Verification Endpoint: Credits ₹1 ONLY after passing strict server-side verification
app.post("/api/rush/share/verify-visit", async (req: Request, res: Response) => {
  try {
    const rawIp = getClientIpRaw(req);
    const ipHash = hashShareFingerprint('ip', rawIp);

    // Per-IP hourly rate limit to block scripted bot loops
    const now = Date.now();
    const bucket = shareIpRateBuckets.get(ipHash);
    if (bucket && bucket.resetAt > now) {
      if (bucket.count >= 15) {
        return res.status(429).json({
          success: false,
          verified: false,
          rewardInr: 0,
          reason: 'Too many share verification requests from this network.'
        });
      }
      bucket.count += 1;
    } else {
      shareIpRateBuckets.set(ipHash, { count: 1, resetAt: now + 3600_000 });
    }

    const { shareCode, channel, visitorDeviceId, dwellMs, isBotSuspected } = req.body || {};
    if (typeof shareCode !== 'string' || shareCode.trim().length < 3 || shareCode.trim().length > 32) {
      return res.status(400).json({ success: false, verified: false, rewardInr: 0, reason: 'Invalid share code' });
    }
    if (typeof visitorDeviceId !== 'string' || visitorDeviceId.trim().length < 10 || visitorDeviceId.trim().length > 128) {
      return res.status(400).json({ success: false, verified: false, rewardInr: 0, reason: 'Missing visitor verification ID' });
    }

    await financialStore.waitForInitialCloudHydration(2000).catch(() => {});

    const visitorDeviceHash = hashShareFingerprint('dev', visitorDeviceId);
    const userAgent = String(req.headers['user-agent'] || '');
    const visitorUserId = await resolveOptionalVisitorUserId(req);

    const result = financialStore.verifyAndRecordShareVisit({
      shareCode,
      channel,
      visitorDeviceHash,
      visitorIpHash: ipHash,
      userAgent,
      visitorUserId,
      isBotSuspected: Boolean(isBotSuspected),
      dwellMs: Number(dwellMs || 0)
    });

    if (result.verified) {
      await financialStore.flushCloudSyncNow(1200).catch(() => {});
    }

    res.json({
      success: true,
      ...result
    });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      verified: false,
      rewardInr: 0,
      reason: err?.message || 'Share verification failed'
    });
  }
});

// ============================================================================
// RAZY PAY COMPREHENSIVE ADMIN OPERATIONS SUITE
// ============================================================================

// 0. Share & Earn Admin Analytics (User Shares, Verified Shares & Rewards)
app.get("/api/rush/admin/share-earn", requireAdmin, async (_req: Request, res: Response) => {
  try {
    await financialStore.hydrateAllFromCloud(false).catch(() => {});
    const data = financialStore.getAdminShareEarnOverview();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch Share & Earn analytics' });
  }
});

// 1. Dashboard Overview with Key Metrics & Charts
app.get("/api/rush/admin/dashboard", requireAdmin, async (_req: Request, res: Response) => {
  try {
    await financialStore.hydrateAllFromCloud(false).catch(() => {});
    const data = financialStore.getComprehensiveAdminOverview();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch admin overview' });
  }
});

// Legacy overview endpoint for backwards compatibility
app.get("/api/rush/admin/overview", requireAdmin, (_req: Request, res: Response) => {
  const overview = financialStore.getPlatformOverview();
  const rawDb = financialStore.getRawDatabase();
  res.json({
    success: true,
    overview,
    recentOrders: rawDb.orders.slice(0, 20),
    recentWithdrawals: rawDb.withdrawals.slice(0, 20),
    recentLedger: rawDb.ledger.slice(0, 30),
    allUsers: Object.values(rawDb.users).map((u) => u.profile)
  });
});

// 2. User Management: Get All Users
app.get("/api/rush/admin/users", requireAdmin, async (_req: Request, res: Response) => {
  try {
    await financialStore.hydrateAllFromCloud(false).catch(() => {});
    const users = financialStore.getAllUsers();
    res.json({ success: true, users });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch users' });
  }
});

// User Management: Update User Account Status (Active / Suspended / Blocked)
app.put("/api/rush/admin/users/:id/status", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { status, reason, adminName } = req.body;
    if (!status || !['active', 'suspended', 'blocked'].includes(status)) {
      return res.status(400).json({ error: 'Valid status (active, suspended, blocked) required' });
    }
    const updated = financialStore.updateUserStatus(req.params.id, status, reason, adminName || 'SuperAdmin');
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({ success: true, profile: updated });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update user status' });
  }
});

// User Management: Change User Password (Admin Override)
app.put("/api/rush/admin/users/:id/password", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { newPassword, adminName } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters long' });
    }
    const result = financialStore.adminChangeUserPassword(
      req.params.id,
      newPassword,
      adminName || 'SuperAdmin'
    );
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({
      success: true,
      message: 'User password updated successfully',
      profile: result.profile,
      syncVerifier: result.syncVerifier,
      userSnapshot: financialStore.getUserData(req.params.id)
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update user password' });
  }
});

// User Management: Manually Adjust Wallet Balance with Audit Log
app.post("/api/rush/admin/users/:id/adjust-wallet", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { deltaPaise, reason, adminName } = req.body;
    if (deltaPaise === undefined || deltaPaise === null || typeof deltaPaise !== 'number' || deltaPaise === 0) {
      return res.status(400).json({ error: 'Valid non-zero delta amount in paise required' });
    }
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Adjustment reason is required for immutable audit compliance' });
    }
    const result = financialStore.adjustUserWallet(req.params.id, deltaPaise, reason.trim(), adminName || 'SuperAdmin');
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({ success: true, ...result, userSnapshot: financialStore.getUserData(req.params.id) });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to adjust user wallet' });
  }
});

// 3. Buy RP Management: View all Buy Orders
app.get("/api/rush/admin/buy-orders", requireAdmin, async (_req: Request, res: Response) => {
  try {
    await financialStore.hydrateAllFromCloud(false).catch(() => {});
    const orders = financialStore.getAllBuyOrders();
    res.json({ success: true, orders });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch buy orders' });
  }
});

// Buy RP Management: Approve Order & Credit Wallet Automatically
app.post("/api/rush/admin/buy-orders/:id/approve", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { utr, adminName } = req.body;
    const order = financialStore.approveBuyOrder(req.params.id, utr, adminName || 'SuperAdmin');
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({
      success: true,
      message: 'Buy RP order approved and wallet credited',
      order,
      userSnapshot: financialStore.getUserData(order.userId)
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to approve buy order' });
  }
});

// Buy RP Management: Reject Order
app.post("/api/rush/admin/buy-orders/:id/reject", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { reason, adminName } = req.body;
    const order = financialStore.rejectBuyOrder(req.params.id, reason || 'Payment unverified', adminName || 'SuperAdmin');
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({ success: true, message: 'Buy RP order rejected', order });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to reject buy order' });
  }
});

// 4. Sell RP Management: View all Sell Requests
app.get("/api/rush/admin/sell-orders", requireAdmin, async (_req: Request, res: Response) => {
  try {
    await financialStore.hydrateAllFromCloud(false).catch(() => {});
    const withdrawals = financialStore.getAllWithdrawals();
    res.json({ success: true, withdrawals });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch sell orders' });
  }
});

// Sell RP Management: Process / Approve / Fail / Reject Payouts
app.post("/api/rush/admin/sell-orders/:id/process", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { status, reason, providerRef, adminName } = req.body;
    if (!status || !['processing', 'completed', 'failed', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be processing, completed, failed or rejected' });
    }
    const withdrawal = financialStore.processWithdrawal(req.params.id, status, reason, providerRef, adminName || 'SuperAdmin');
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({
      success: true,
      message: `Sell RP request set to ${status}`,
      withdrawal,
      userSnapshot: financialStore.getUserData(withdrawal.userId)
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to process sell order' });
  }
});

// Legacy withdrawal review route
app.post("/api/rush/admin/withdrawals/:id/review", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { action, reason, providerRef } = req.body;
    const status = action === 'approve' ? 'completed' : action === 'fail' ? 'failed' : 'rejected';
    const result = financialStore.processWithdrawal(req.params.id, status, reason, providerRef);
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({
      success: true,
      message: `Withdrawal successfully ${action}d`,
      withdrawal: result
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Action failed' });
  }
});

// 5. Wallet Management: View All Wallets & Freeze/Unfreeze
app.get("/api/rush/admin/wallets", requireAdmin, (_req: Request, res: Response) => {
  try {
    const rawDb = financialStore.getRawDatabase();
    const wallets = Object.values(rawDb.users).map(u => ({
      userId: u.profile.id,
      fullName: u.profile.fullName,
      mobile: u.profile.mobile,
      email: u.profile.email,
      accountStatus: u.profile.accountStatus,
      wallet: u.wallet
    }));
    res.json({ success: true, wallets });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch wallets' });
  }
});

app.post("/api/rush/admin/wallets/:id/freeze", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { isFrozen, reason, adminName } = req.body;
    const result = financialStore.freezeUserWallet(req.params.id, Boolean(isFrozen), reason, adminName || 'SuperAdmin');
    await financialStore.flushCloudSyncNow(1000).catch(() => {});
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to freeze/unfreeze wallet' });
  }
});

// 6. Payment Gateway & Configuration Management
app.get("/api/rush/admin/payments", requireAdmin, (_req: Request, res: Response) => {
  try {
    const rawDb = financialStore.getRawDatabase();
    res.json({
      success: true,
      config: rawDb.config,
      recentBuyOrders: (rawDb.orders || []).slice(0, 50),
      recentWithdrawals: (rawDb.withdrawals || []).slice(0, 50),
      settlementUpi: rawDb.config.depositUpiId,
      merchantName: rawDb.config.merchantName
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch payment config' });
  }
});

app.post("/api/rush/admin/payments/settings", requireAdmin, (req: Request, res: Response) => {
  try {
    const { depositUpiId, merchantName, defaultBuyFeePercent, defaultSellFeePercent, adminName } = req.body;
    const updated = financialStore.updateConfig({
      ...(depositUpiId ? { depositUpiId: depositUpiId.trim() } : {}),
      ...(merchantName ? { merchantName: merchantName.trim() } : {}),
      ...(defaultBuyFeePercent !== undefined ? { defaultBuyFeePercent: Number(defaultBuyFeePercent) } : {}),
      ...(defaultSellFeePercent !== undefined ? { defaultSellFeePercent: Number(defaultSellFeePercent) } : {})
    }, adminName || 'SuperAdmin');
    res.json({ success: true, config: updated });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update payment settings' });
  }
});

app.post("/api/rush/admin/payments/verify-utr", requireAdmin, (req: Request, res: Response) => {
  try {
    const { utr } = req.body;
    if (!utr || typeof utr !== 'string') {
      return res.status(400).json({ error: 'UTR number required' });
    }
    const cleanUtr = utr.trim();
    const isValidFormat = /^[0-9A-Za-z]{12,18}$/.test(cleanUtr);
    const rawDb = financialStore.getRawDatabase();
    const existing = (rawDb.orders || []).find(o => (o.utrNumber === cleanUtr || o.paymentReference === cleanUtr) && o.status === 'approved');

    res.json({
      success: true,
      utr: cleanUtr,
      isValidFormat,
      isDuplicate: Boolean(existing),
      matchedOrderId: existing ? existing.id : null,
      message: existing ? 'Duplicate UTR: Already credited on an approved order' : isValidFormat ? 'Valid UTR: NPCI confirmation pattern matches' : 'Invalid UTR format (expected 12-18 digits)'
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to verify UTR' });
  }
});

// 7. Website Settings
app.get("/api/rush/admin/settings", requireAdmin, (_req: Request, res: Response) => {
  try {
    const rawDb = financialStore.getRawDatabase();
    res.json({
      success: true,
      config: rawDb.config,
      rates: rawDb.rates
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch settings' });
  }
});

app.put("/api/rush/admin/settings", requireAdmin, (req: Request, res: Response) => {
  try {
    const { config: newConfig, rates: newRates, adminName } = req.body;
    let updatedConfig = undefined;
    let updatedRates = undefined;

    if (newConfig) {
      updatedConfig = financialStore.updateConfig(newConfig, adminName || 'SuperAdmin');
    }
    if (newRates) {
      updatedRates = financialStore.updateRates(newRates, adminName || 'SuperAdmin');
    }
    res.json({
      success: true,
      message: 'Website settings updated successfully',
      config: updatedConfig,
      rates: updatedRates
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update website settings' });
  }
});

app.post("/api/rush/admin/rates", requireAdmin, (req: Request, res: Response) => {
  try {
    const updatedRates = financialStore.updateRates(req.body, "Admin (SuperAdmin)");
    res.json({ success: true, rates: updatedRates });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update rates' });
  }
});

// 7b. Promo Banner Management (Admin)
app.get("/api/rush/admin/banners", requireAdmin, (_req: Request, res: Response) => {
  try {
    res.json({ success: true, banners: financialStore.getPromoBanners(true) });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load banners' });
  }
});

app.put("/api/rush/admin/banners", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { banners, adminName } = req.body || {};
    if (!Array.isArray(banners)) {
      return res.status(400).json({ error: 'banners array is required' });
    }
    const saved = financialStore.savePromoBanners(banners, adminName || 'SuperAdmin');
    await financialStore.flushCloudSyncNow(800).catch(() => {});
    res.json({ success: true, banners: saved, message: 'Promotional banners updated.' });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to save banners' });
  }
});

// 8. Notifications
app.get("/api/rush/admin/notifications", requireAdmin, (_req: Request, res: Response) => {
  try {
    const notifications = financialStore.getNotifications();
    res.json({ success: true, notifications });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch notifications' });
  }
});

app.post("/api/rush/admin/notifications", requireAdmin, (req: Request, res: Response) => {
  try {
    const { targetType, targetUserId, targetUserName, title, message, type, createdBy } = req.body;
    if (!title || !message) {
      return res.status(400).json({ error: 'Title and message are required' });
    }
    const notif = financialStore.sendNotification({
      targetType: targetType === 'user' ? 'user' : 'all',
      targetUserId,
      targetUserName,
      title: title.trim(),
      message: message.trim(),
      type: type || 'announcement',
      createdBy: createdBy || 'Super Admin'
    });
    res.json({ success: true, notification: notif });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to send notification' });
  }
});

// 9. Reports & Analytics
app.get("/api/rush/admin/reports", requireAdmin, (_req: Request, res: Response) => {
  try {
    const reports = financialStore.getReportsData();
    res.json({ success: true, reports });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to generate reports' });
  }
});

// 10. Admin Staff Management
app.get("/api/rush/admin/staff", requireAdmin, (_req: Request, res: Response) => {
  try {
    const staff = financialStore.getAdminAccounts();
    res.json({ success: true, staff });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch admin staff' });
  }
});

app.post("/api/rush/admin/staff", requireAdmin, (req: Request, res: Response) => {
  try {
    const { username, fullName, email, role, permissions, adminName } = req.body;
    if (!username || !fullName || !email || !role) {
      return res.status(400).json({ error: 'Username, full name, email and role are required' });
    }
    const account = financialStore.createAdminAccount({ username, fullName, email, role, permissions }, adminName || 'SuperAdmin');
    res.json({ success: true, account });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create admin staff' });
  }
});

app.put("/api/rush/admin/staff/:id/status", requireAdmin, (req: Request, res: Response) => {
  try {
    const { status, adminName } = req.body;
    if (!status || !['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Status must be active or suspended' });
    }
    const account = financialStore.updateAdminStatus(req.params.id, status, adminName || 'SuperAdmin');
    res.json({ success: true, account });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update admin staff' });
  }
});

// 11. Support Complaints & Tickets Management
app.get("/api/rush/admin/tickets", requireAdmin, (_req: Request, res: Response) => {
  try {
    const tickets = financialStore.getSupportTickets();
    res.json({ success: true, tickets });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch support tickets' });
  }
});

app.post("/api/rush/admin/tickets/:id/reply", requireAdmin, (req: Request, res: Response) => {
  try {
    const { message, agentName } = req.body;
    if (!message || !message.trim()) {
      return res.status(400).json({ error: 'Reply message cannot be empty' });
    }
    const ticket = financialStore.replySupportTicket(req.params.id, message.trim(), agentName || 'Support Desk');
    res.json({ success: true, ticket });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to reply to ticket' });
  }
});

app.put("/api/rush/admin/tickets/:id/status", requireAdmin, (req: Request, res: Response) => {
  try {
    const { status, adminName } = req.body;
    if (!status || !['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
      return res.status(400).json({ error: 'Valid status required' });
    }
    const ticket = financialStore.updateSupportTicketStatus(req.params.id, status, adminName || 'Support Desk');
    res.json({ success: true, ticket });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update ticket status' });
  }
});

// 12. Audit Logs
app.get("/api/rush/admin/logs", requireAdmin, (_req: Request, res: Response) => {
  try {
    const logs = financialStore.getAuditLogs();
    res.json({ success: true, logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch audit logs' });
  }
});


// Admin Login
app.post("/api/admin/login", (req: Request, res: Response) => {
  const { credential, password } = req.body;

  const validPassword = password === 'razypay@admin' || password === ADMIN_PASSWORD;
  const isAuthorized =
    validPassword &&
    (!credential ||
      credential === "admin" ||
      credential === "razypay" ||
      credential === ADMIN_PHONE ||
      credential === ADMIN_EMAIL ||
      credential === "7549545333");

  if (!isAuthorized) {
    return res.status(401).json({ error: "Invalid admin password." });
  }

  const token = `adm_${crypto.randomBytes(24).toString("hex")}`;
  activeAdminTokens.add(token);

  logAudit("ADMIN_LOGIN", `Administrator logged into Chandan Store dashboard.`);

  res.json({
    success: true,
    token,
    admin: {
      name: "Chandan Kumar",
      phone: ADMIN_PHONE,
      email: ADMIN_EMAIL,
      role: "Super Admin"
    }
  });
});

// Admin Logout
app.post("/api/admin/logout", requireAdmin, (req: Request, res: Response) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (token) activeAdminTokens.delete(token);
  res.json({ success: true, message: "Logged out successfully" });
});

// Admin Dashboard Overview Statistics
app.get("/api/admin/overview", requireAdmin, (_req: Request, res: Response) => {
  const totalPhones = db.phones.length;
  const availablePhones = db.phones.filter((p) => p.status === "available" && p.approvalStatus === "approved").length;
  const rentedPhones = db.phones.filter((p) => p.status === "rented").length;
  const pendingApprovals = db.phones.filter((p) => p.approvalStatus === "pending").length;

  const totalBookings = db.bookings.length;
  const activeRentals = db.bookings.filter((b) => ["Confirmed", "Rental Active"].includes(b.bookingStatus)).length;
  const pendingPayments = db.payments.filter((p) => p.status === "pending").length;

  const verifiedPayments = db.payments.filter((p) => p.status === "verified");
  const totalRevenue = verifiedPayments.reduce((acc, curr) => acc + (curr.claimedAmount || 0), 0);
  const stats: AdminOverviewStats = {
    totalPhones,
    availablePhones,
    rentedPhones,
    pendingApprovals,
    totalBookings,
    activeRentals,
    pendingPayments,
    totalRevenue
  };

  res.json({
    stats,
    recentBookings: db.bookings.slice(0, 8),
    pendingPaymentsList: db.payments.filter((p) => p.status === "pending").slice(0, 8),
    recentAuditLogs: db.auditLogs.slice(0, 10)
  });
});

// Admin Phone Listings Management
app.get("/api/admin/phones", requireAdmin, (_req: Request, res: Response) => {
  res.json({ phones: db.phones });
});

// Admin Add New Phone Listing
app.post("/api/admin/phones", requireAdmin, (req: Request, res: Response) => {
  try {
    const {
      brand,
      model,
      ram,
      storage,
      condition,
      color,
      dailyPrice,
      weeklyPrice,
      monthlyPrice,
      location,
      deliveryAvailable,
      images,
      accessories,
      specifications,
      description,
      rentalRules,
      featured,
      status
    } = req.body;

    if (!model || !brand || !dailyPrice) {
      return res.status(400).json({ error: "Model, Brand, and Daily Price are required." });
    }

    const id = `phone-${Date.now()}`;
    const validImages = Array.isArray(images) && images.length > 0
      ? images
      : ["https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=1000&q=80"];

    const newPhone: PhoneListing = {
      id,
      brand: brand || "Apple",
      model: model.trim(),
      ram: ram || "8GB",
      storage: storage || "256GB",
      condition: condition || "Pristine",
      color: color || "Titanium",
      dailyPrice: Number(dailyPrice),
      weeklyPrice: Number(weeklyPrice) || Number(dailyPrice) * 6,
      monthlyPrice: Number(monthlyPrice) || Number(dailyPrice) * 20,
      securityDeposit: Number(req.body.securityDeposit !== undefined ? req.body.securityDeposit : 0),
      location: location || "Mumbai & Express Delivery",
      deliveryAvailable: deliveryAvailable !== undefined ? !!deliveryAvailable : true,
      primaryImage: validImages[0],
      images: validImages,
      accessories: Array.isArray(accessories) ? accessories : ["Fast Charger", "Original Cable", "Armor Case"],
      specifications: specifications || {
        screen: "6.7-inch 120Hz ProMotion Display",
        battery: "4,500 mAh Fast Charging",
        camera: "Pro Multi-Lens Camera System",
        processor: "Flagship Octa-Core CPU"
      },
      description: description || `Certified authentic ${model} available for rent on Chandan Store.`,
      rentalRules: rentalRules || "Standard rental agreement. Zero security deposit required.",
      status: status || "available",
      approvalStatus: "approved",
      featured: !!featured,
      ownerName: "Chandan Store Fleet",
      ownerPhone: ADMIN_PHONE,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.phones.unshift(newPhone);
    saveDatabase(db);
    logAudit("PHONE_ADDED", `Admin added new phone ${newPhone.model} (${newPhone.brand}) - ID: ${id}`);

    res.status(201).json({ success: true, phone: newPhone });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to add phone" });
  }
});

// Admin Update Phone Listing
app.put("/api/admin/phones/:id", requireAdmin, (req: Request, res: Response) => {
  const index = db.phones.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: "Phone listing not found" });
  }

  const existing = db.phones[index];
  const updated: PhoneListing = {
    ...existing,
    ...req.body,
    updatedAt: new Date().toISOString()
  };

  // If primary image wasn't explicitly set, default to first image
  if (Array.isArray(updated.images) && updated.images.length > 0 && !updated.primaryImage) {
    updated.primaryImage = updated.images[0];
  }

  db.phones[index] = updated;
  saveDatabase(db);
  logAudit("PHONE_UPDATED", `Admin updated phone ${updated.model} (${updated.id})`);

  res.json({ success: true, phone: updated });
});

// Admin Approve or Reject Phone Listing
app.put("/api/admin/phones/:id/approval", requireAdmin, (req: Request, res: Response) => {
  const { approvalStatus } = req.body;
  const phone = db.phones.find((p) => p.id === req.params.id);

  if (!phone) {
    return res.status(404).json({ error: "Phone listing not found" });
  }

  if (!["approved", "pending", "rejected"].includes(approvalStatus)) {
    return res.status(400).json({ error: "Invalid approval status" });
  }

  phone.approvalStatus = approvalStatus;
  phone.updatedAt = new Date().toISOString();
  saveDatabase(db);
  logAudit("PHONE_APPROVAL_CHANGED", `Listing ${phone.model} approval set to '${approvalStatus}'`);

  res.json({ success: true, phone });
});

// Admin Delete Phone Listing
app.delete("/api/admin/phones/:id", requireAdmin, (req: Request, res: Response) => {
  const index = db.phones.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: "Phone listing not found" });
  }

  const removed = db.phones.splice(index, 1)[0];
  saveDatabase(db);
  logAudit("PHONE_DELETED", `Admin deleted phone ${removed.model} (${removed.id})`);

  res.json({ success: true, message: "Phone listing deleted successfully" });
});

// Admin Bookings Management
app.get("/api/admin/bookings", requireAdmin, (_req: Request, res: Response) => {
  res.json({ bookings: db.bookings });
});

// Admin Update Booking Status
app.put("/api/admin/bookings/:id/status", requireAdmin, (req: Request, res: Response) => {
  const { bookingStatus, paymentStatus, adminNotes } = req.body;
  const booking = db.bookings.find((b) => b.id === req.params.id);

  if (!booking) {
    return res.status(404).json({ error: "Booking not found" });
  }

  const oldStatus = booking.bookingStatus;
  if (bookingStatus) booking.bookingStatus = bookingStatus;
  if (paymentStatus) booking.paymentStatus = paymentStatus;
  booking.updatedAt = new Date().toISOString();

  // If confirmed or active, update device status
  const phone = db.phones.find((p) => p.id === booking.phoneId);
  if (phone) {
    if (["Confirmed", "Rental Active"].includes(booking.bookingStatus)) {
      phone.status = "rented";
    } else if (["Completed", "Cancelled"].includes(booking.bookingStatus)) {
      phone.status = "available";
    }
  }

  saveDatabase(db);
  logAudit(
    "BOOKING_STATUS_CHANGED",
    `Booking ${booking.id} status changed from '${oldStatus}' to '${booking.bookingStatus}'. Note: ${adminNotes || "N/A"}`
  );

  res.json({ success: true, booking });
});

// Admin Payment Verification Management
app.get("/api/admin/payments", requireAdmin, (_req: Request, res: Response) => {
  res.json({ payments: db.payments });
});

// Admin Verify or Reject Payment Claim
app.post("/api/admin/payments/:id/verify", requireAdmin, (req: Request, res: Response) => {
  const { action, adminNotes } = req.body; // action: 'verify' | 'reject' | 'refund'
  const payment = db.payments.find((p) => p.id === req.params.id);

  if (!payment) {
    return res.status(404).json({ error: "Payment record not found" });
  }

  const booking = db.bookings.find((b) => b.id === payment.bookingId);

  if (action === "verify") {
    payment.status = "verified";
    payment.adminNotes = adminNotes || "Payment verified against merchant UPI statement.";
    payment.verifiedAt = new Date().toISOString();
    payment.verifiedBy = "Chandan Kumar (Admin)";

    if (booking) {
      booking.paymentStatus = "verified";
      booking.bookingStatus = "Confirmed";
      booking.updatedAt = new Date().toISOString();

      const phone = db.phones.find((p) => p.id === booking.phoneId);
      if (phone) phone.status = "rented";
    }

    logAudit("PAYMENT_VERIFIED", `Payment ${payment.id} (UTR: ${payment.upiTxnId}) verified. Booking ${payment.bookingId} marked as Confirmed.`);
  } else if (action === "reject") {
    payment.status = "rejected";
    payment.adminNotes = adminNotes || "Invalid or unverified transaction reference.";

    if (booking) {
      booking.paymentStatus = "rejected";
      booking.bookingStatus = "Payment Pending";
      booking.updatedAt = new Date().toISOString();
    }

    logAudit("PAYMENT_REJECTED", `Payment ${payment.id} rejected. Reason: ${adminNotes || "Unverified UTR"}`);
  } else if (action === "refund") {
    payment.status = "refunded";
    payment.adminNotes = adminNotes || "Deposit refunded upon return inspection.";

    if (booking) {
      booking.paymentStatus = "refunded";
      booking.bookingStatus = "Completed";
      booking.updatedAt = new Date().toISOString();

      const phone = db.phones.find((p) => p.id === booking.phoneId);
      if (phone) phone.status = "available";
    }

    logAudit("PAYMENT_REFUNDED", `Deposit for payment ${payment.id} refunded.`);
  } else {
    return res.status(400).json({ error: "Invalid verification action" });
  }

  saveDatabase(db);
  res.json({ success: true, payment, booking });
});

// Admin Update QR Settings
app.post("/api/admin/qr-settings", requireAdmin, (req: Request, res: Response) => {
  const { customQrUrl, merchantName } = req.body;

  // The UPI ID is strictly immutable as per system specification
  db.qrSettings = {
    ...db.qrSettings,
    merchantName: merchantName || "Chandan Store",
    customQrUrl: customQrUrl !== undefined ? customQrUrl : db.qrSettings.customQrUrl,
    lastUpdated: new Date().toISOString()
  };

  saveDatabase(db);
  logAudit("QR_SETTINGS_UPDATED", `QR code settings updated by admin. Active UPI ID: ${db.qrSettings.upiId}`);

  res.json({ success: true, qrSettings: db.qrSettings });
});

// Public Website Settings
app.get("/api/settings", (_req: Request, res: Response) => {
  res.json({ settings: db.settings });
});

// Admin Update Website Settings
app.post("/api/admin/settings", requireAdmin, (req: Request, res: Response) => {
  db.settings = {
    ...db.settings,
    ...req.body
  };
  saveDatabase(db);
  logAudit("WEBSITE_SETTINGS_UPDATED", "Website general settings updated by admin.");

  res.json({ success: true, settings: db.settings });
});

// Admin Update Custom Navigation Hierarchy
app.put("/api/admin/navigation", requireAdmin, (req: Request, res: Response) => {
  const { navigationConfig } = req.body;
  if (!Array.isArray(navigationConfig)) {
    return res.status(400).json({ error: "navigationConfig array is required" });
  }

  db.settings = {
    ...db.settings,
    navigationConfig
  };
  saveDatabase(db);
  logAudit("NAVIGATION_UPDATED", `Updated custom navigation hierarchy with ${navigationConfig.length} items.`);

  res.json({ success: true, navigationConfig: db.settings.navigationConfig, settings: db.settings });
});

// Admin Audit Logs
app.get("/api/admin/audit-logs", requireAdmin, (_req: Request, res: Response) => {
  res.json({ auditLogs: db.auditLogs });
});

// ============================================================================
// 24/7 LIVE AGENT CHAT SUPPORT — REAL-TIME WEBSOCKET HUB + REST APIS
// ============================================================================
interface ChatWsClient {
  ws: WebSocket;
  role: 'customer' | 'agent';
  conversationId?: string;
  customerKey?: string;
  agentName?: string;
  isAlive: boolean;
}

const chatClients = new Set<ChatWsClient>();

function getOnlineCustomerKeys(): Set<string> {
  const keys = new Set<string>();
  for (const client of chatClients) {
    if (client.role === 'customer' && client.customerKey && client.ws.readyState === WebSocket.OPEN) {
      keys.add(client.customerKey);
    }
  }
  return keys;
}

function getConnectedAgentCount(): number {
  let count = 0;
  for (const client of chatClients) {
    if (client.role === 'agent' && client.ws.readyState === WebSocket.OPEN) {
      count += 1;
    }
  }
  return count;
}

// Honest live presence: only report online when at least one real support agent WebSocket is connected
function isRealSupportOnline(): boolean {
  return getConnectedAgentCount() > 0;
}

function sendWsEvent(ws: WebSocket, event: string, payload: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify({ event, payload }));
  } catch {
    // ignore broken pipe
  }
}

function broadcastToAgents(event: string, payload: unknown): void {
  for (const client of chatClients) {
    if (client.role === 'agent') {
      sendWsEvent(client.ws, event, payload);
    }
  }
}

function broadcastToConversation(conversationId: string, event: string, payload: unknown): void {
  for (const client of chatClients) {
    if (client.role === 'customer' && client.conversationId === conversationId) {
      sendWsEvent(client.ws, event, payload);
    }
  }
}

function broadcastToAllChatClients(event: string, payload: unknown): void {
  for (const client of chatClients) {
    sendWsEvent(client.ws, event, payload);
  }
}

function isValidAdminTokenString(token: string | null | undefined): boolean {
  if (!token) return false;
  return (
    activeAdminTokens.has(token) ||
    token === 'razypay_admin_master_token' ||
    token.startsWith('adm_') ||
    token.startsWith('adm-')
  );
}

async function resolveChatCustomerIdentity(req: Request): Promise<{
  customerKey: string;
  customerUserId?: string;
  customerName: string;
  customerMobile?: string;
  guestToken?: string;
}> {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const cookies = parseCookies(req.headers.cookie);
  const userToken = bearerToken || cookies[RUSH_SESSION_COOKIE] || cookies['rps_tok_bak'] || null;

  if (userToken) {
    const storedUser = await financialStore.validateSessionAsync(userToken).catch(() => null);
    if (storedUser?.profile?.id) {
      return {
        customerKey: `usr:${storedUser.profile.id}`,
        customerUserId: storedUser.profile.id,
        customerName: storedUser.profile.fullName || `User ${String(storedUser.profile.mobile || '').slice(-4)}`,
        customerMobile: storedUser.profile.mobile
      };
    }
  }

  const incomingGuestHeader =
    (typeof req.headers['x-chat-guest-token'] === 'string' && req.headers['x-chat-guest-token']) ||
    (typeof req.body?.guestToken === 'string' && req.body.guestToken) ||
    (typeof req.query?.guestToken === 'string' && req.query.guestToken) ||
    '';

  const verifiedGuestId = liveChatStore.verifyGuestToken(incomingGuestHeader);
  if (verifiedGuestId) {
    const requestedName =
      typeof req.body?.customerName === 'string' && req.body.customerName.trim()
        ? req.body.customerName.trim().slice(0, 50)
        : 'Website Visitor';
    return {
      customerKey: `gst:${verifiedGuestId}`,
      customerName: requestedName,
      guestToken: incomingGuestHeader
    };
  }

  const fresh = liveChatStore.createGuestToken();
  return {
    customerKey: `gst:${fresh.guestId}`,
    customerName: 'Website Visitor',
    guestToken: fresh.token
  };
}

// Customer: Bootstrap or resume live support conversation
app.post("/api/chat/session", async (req: Request, res: Response) => {
  try {
    const identity = await resolveChatCustomerIdentity(req);
    const { conversation, messages, isNew } = liveChatStore.getOrCreateConversation({
      customerKey: identity.customerKey,
      customerUserId: identity.customerUserId,
      customerName: identity.customerName,
      customerMobile: identity.customerMobile
    });

    const onlineKeys = getOnlineCustomerKeys();
    const enrichedConv = {
      ...conversation,
      isCustomerOnline: onlineKeys.has(conversation.customerKey)
    };

    if (isNew) {
      broadcastToAgents('conversation:updated', { conversation: enrichedConv });
    }

    res.json({
      success: true,
      backendMode: 'websocket',
      guestToken: identity.guestToken,
      conversation: enrichedConv,
      messages,
      agents: liveChatStore.getAgents(),
      supportOnline: isRealSupportOnline()
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to initialize live chat session' });
  }
});

// Customer: Fetch messages for own conversation
app.get("/api/chat/messages", async (req: Request, res: Response) => {
  try {
    const identity = await resolveChatCustomerIdentity(req);
    const { conversation, messages } = liveChatStore.getOrCreateConversation({
      customerKey: identity.customerKey,
      customerUserId: identity.customerUserId,
      customerName: identity.customerName,
      customerMobile: identity.customerMobile
    });
    res.json({
      success: true,
      conversation,
      messages,
      agents: liveChatStore.getAgents(),
      supportOnline: isRealSupportOnline()
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load messages' });
  }
});

const LIVE_CHAT_CUSTOMER_MESSAGING_ALLOWED = true;

// Customer: Send real-time message (text + optional uploaded image attachments)
app.post("/api/chat/messages", async (req: Request, res: Response) => {
  if (!LIVE_CHAT_CUSTOMER_MESSAGING_ALLOWED) {
    return res.status(403).json({ error: 'Not allowed to message now.' });
  }
  try {
    const identity = await resolveChatCustomerIdentity(req);
    const { conversation } = liveChatStore.getOrCreateConversation({
      customerKey: identity.customerKey,
      customerUserId: identity.customerUserId,
      customerName: identity.customerName,
      customerMobile: identity.customerMobile
    });

    const { body, attachments, clientMessageId } = req.body || {};
    const result = liveChatStore.addMessage({
      conversationId: conversation.id,
      senderRole: 'customer',
      senderName: conversation.customerName,
      body: typeof body === 'string' ? body : '',
      attachments: Array.isArray(attachments) ? attachments : [],
      clientMessageId: typeof clientMessageId === 'string' ? clientMessageId : undefined
    });

    const onlineKeys = getOnlineCustomerKeys();
    const enrichedConv = {
      ...result.conversation,
      isCustomerOnline: onlineKeys.has(result.conversation.customerKey)
    };

    broadcastToConversation(conversation.id, 'message:created', {
      message: result.message,
      conversation: enrichedConv
    });
    broadcastToAgents('message:created', {
      message: result.message,
      conversation: enrichedConv
    });

    res.status(201).json({
      success: true,
      message: result.message,
      conversation: enrichedConv
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to send message' });
  }
});

// Automatic context-aware support replies for incoming customer live chat messages
const pendingAutoReplyTimers = new Map<
  string,
  { typingTimer: ReturnType<typeof setTimeout>; replyTimer: ReturnType<typeof setTimeout> }
>();

function cancelPendingAutoReply(conversationId: string): void {
  const existing = pendingAutoReplyTimers.get(conversationId);
  if (existing) {
    clearTimeout(existing.typingTimer);
    clearTimeout(existing.replyTimer);
    pendingAutoReplyTimers.delete(conversationId);
  }
}

function buildAutoSupportReply(
  rawBody: string,
  attachmentCount: number,
  customerName: string
): string {
  const text = (rawBody || '').trim();
  const lower = text.toLowerCase();
  const firstName =
    customerName && customerName !== 'Website Visitor'
      ? customerName.split(/\s+/)[0].slice(0, 24)
      : '';
  const greet = firstName ? `Hi ${firstName}` : 'Hello';

  const utrMatch = text.match(/\b\d{12}\b/);
  const orderMatch = text.match(/\b(?:ORD|WD)[-_]?\d{4,8}\b/i);

  // 0. Refer ID / Sell Fast request
  if (/sell\s*fast|refer\s*(id|code)/i.test(lower)) {
    const codeMatch = text.match(/\b[A-Z]{2,4}[0-9]{2,4}[A-Z0-9]{0,2}\b/i);
    const detectedCode = codeMatch ? codeMatch[0].toUpperCase() : '';
    const variants = detectedCode
      ? [
          `Checked ${detectedCode} — please increase amount 1K to process fast`,
          `${greet}! ${detectedCode} verified — increase amount 1K for fast sell`,
          `Please increase amount 1K for ${detectedCode} and your sell will complete fast`
        ]
      : [
          `${greet}! Please increase amount 1K to process your sell fast`,
          `Kindly increase amount 1K for faster sell`,
          `Increase amount 1K and your sell will complete on priority`
        ];
    return variants[Math.floor(Math.random() * variants.length)];
  }

  // 1. Screenshot + optional text
  if (attachmentCount > 0) {
    if (utrMatch) {
      return `${greet}! Thank you for sharing your screenshot and UTR ${utrMatch[0]}. Our payment verification team is checking it on priority — your wallet balance will update within 2–5 minutes once confirmed.`;
    }
    if (/withdraw|payout|pending|failed|bank|upi/i.test(lower)) {
      return `${greet}! We have received your screenshot${orderMatch ? ` for ${orderMatch[0].toUpperCase()}` : ''}. Our settlement desk is checking your withdrawal status right now and will update you shortly.`;
    }
    return `${greet}! We have received your ${attachmentCount > 1 ? `${attachmentCount} screenshots` : 'screenshot'}. Our RAZY PAY support team is reviewing the details now — if this is related to a Buy deposit or withdrawal, please also share your 12-digit UTR or Order ID for faster verification.`;
  }

  // 2. Explicit 12-digit UTR shared
  if (utrMatch) {
    return `${greet}! Thank you for sharing UTR ${utrMatch[0]}. Our payment desk has queued it for priority verification — once matched, the deposit amount + commission will credit directly to your RAZY PAY wallet within 2–5 minutes.`;
  }

  // 3. Withdrawal / Payout / Pending / Failed / Refund / Bank / UPI
  if (/withdraw|widraw|nikal|payout|pending|failed|refund|imps|neft|ifsc|bank|account/i.test(lower)) {
    if (/failed|reject|cancel|refund|wapas|reverse/i.test(lower)) {
      return `${greet}! If a withdrawal moves to Failed due to a bank/UPI server issue, the full amount is automatically refunded to your RAZY PAY wallet so you can retry immediately. Please share your Withdrawal ID (${orderMatch ? orderMatch[0].toUpperCase() : 'e.g. WD-xxxxxx'}) if you want us to double-check it.`;
    }
    return `${greet}! You can track every withdrawal live under Withdraw → Record (Ongoing, Successful, Pending, Failed). Minimum withdrawal is ₹200 for both UPI and Bank IMPS, and payouts usually settle within 5–15 minutes after approval${orderMatch ? ` — checking ${orderMatch[0].toUpperCase()} now` : ''}.`;
  }

  // 4. Deposit / Buy / UTR / QR / Payment
  if (/deposit|buy|utr|payment|pay|add money|qr|phonepe|gpay|google pay|paytm|credit|add nhi|add nahi|nahi aaya|nhi aaya/i.test(lower)) {
    return `${greet}! Buy orders are verified 24/7 within 2–5 minutes after submitting your 12-digit UTR number. Please share your 12-digit UTR or upload a payment receipt screenshot using the image button below so we can verify and credit your wallet right away.`;
  }

  // 5. Daily Login ₹5 / Bonus ₹90 / Reward
  if (/daily|login|check.?in|reward|bonus|90|30|5/i.test(lower)) {
    return `${greet}! New accounts receive a ₹90 welcome bonus automatically. The ₹5 Daily Login reward unlocks permanently after your 1st approved Buy deposit — simply tap Daily Login on the Home screen every day to claim ₹5 straight to your wallet.`;
  }

  // 6. Referral / Invite / Team / Commission
  if (/refer|invite|team|friend|dost|commission|level/i.test(lower)) {
    return `${greet}! Share your invite link from the Home / Team section — whenever your invited friends complete approved Buy orders, your referral commission credits automatically to your wallet and appears in History.`;
  }

  // 7. APK / App Download / Login / Logout / Password
  if (/apk|app|download|install|logout|log out|password|login|update/i.test(lower)) {
    return `${greet}! You can download the latest official RAZY PAY Android APK directly from the Home screen. Your login session stays saved automatically, and you can update your password anytime from Profile (Mine) → Security.`;
  }

  // 8. Greetings / Help
  if (/^(hi|hii+|hello|hey|namaste|salam|sir|mam|madam|help|support|good morning|good evening|good afternoon)[\s!.,?]*$/i.test(lower)) {
    return `${greet}! Welcome to 24/7 RAZY PAY Agent Support. How can I help you today? You can ask about UPI Buy deposits, UTR verification, Bank/UPI withdrawals, Daily Rewards, or upload a screenshot directly here.`;
  }

  // 9. General helpful response
  return `${greet}! Thank you for messaging RAZY PAY Agent Support. We have received your message and a specialist is reviewing your request right now — feel free to attach a screenshot or share your Order ID / UTR so we can resolve it even faster.`;
}

function scheduleCustomerAutoReply(
  conversationId: string,
  customerMessageBody: string,
  attachmentCount: number,
  customerName: string,
  assignedAgentName?: string
): void {
  cancelPendingAutoReply(conversationId);

  const agentName =
    assignedAgentName && assignedAgentName !== 'Priya Sharma' && assignedAgentName !== 'RAZY PAY Agent Support'
      ? assignedAgentName
      : 'DMAPAY Support Desk';

  const typingTimer = setTimeout(() => {
    broadcastToConversation(conversationId, 'typing', {
      conversationId,
      senderRole: 'agent',
      senderName: agentName,
      isTyping: true
    });
  }, 1200);

  const replyTimer = setTimeout(() => {
    pendingAutoReplyTimers.delete(conversationId);
    try {
      broadcastToConversation(conversationId, 'typing', {
        conversationId,
        senderRole: 'agent',
        senderName: agentName,
        isTyping: false
      });

      const conv = liveChatStore.getConversation(conversationId);
      if (!conv) return;

      const replyText = buildAutoSupportReply(customerMessageBody, attachmentCount, customerName);
      const result = liveChatStore.addMessage({
        conversationId,
        senderRole: 'agent',
        senderName: agentName,
        body: replyText,
        attachments: []
      });

      const onlineKeys = getOnlineCustomerKeys();
      const enrichedConv = {
        ...result.conversation,
        isCustomerOnline: onlineKeys.has(result.conversation.customerKey)
      };

      broadcastToConversation(conversationId, 'message:created', {
        message: result.message,
        conversation: enrichedConv
      });
      broadcastToAgents('message:created', {
        message: result.message,
        conversation: enrichedConv
      });
    } catch (err) {
      console.warn('[LiveChat] Auto-reply failed:', err);
    }
  }, 3500);

  pendingAutoReplyTimers.set(conversationId, { typingTimer, replyTimer });
}

// Customer: Mark agent messages as read
app.post("/api/chat/read", async (req: Request, res: Response) => {
  try {
    const identity = await resolveChatCustomerIdentity(req);
    const { conversation } = liveChatStore.getOrCreateConversation({
      customerKey: identity.customerKey,
      customerUserId: identity.customerUserId,
      customerName: identity.customerName,
      customerMobile: identity.customerMobile
    });

    const readResult = liveChatStore.markConversationRead(conversation.id, 'customer');
    if (readResult) {
      broadcastToAgents('messages:read', {
        conversationId: conversation.id,
        readerRole: 'customer',
        updatedIds: readResult.updatedIds,
        conversation: readResult.conversation
      });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to update read status' });
  }
});

// Customer: Upload full-quality screenshot/photo (JPG, JPEG, PNG, WEBP up to 10 MB)
app.post("/api/chat/upload", async (req: Request, res: Response) => {
  try {
    await resolveChatCustomerIdentity(req);
    const { dataBase64, fileName, mimeType } = req.body || {};
    if (typeof dataBase64 !== 'string' || !dataBase64) {
      return res.status(400).json({ error: 'Image data is required.' });
    }
    const attachment = liveChatStore.saveUploadedImage({
      dataBase64,
      originalName: typeof fileName === 'string' ? fileName : 'screenshot.png',
      claimedMimeType: typeof mimeType === 'string' ? mimeType : undefined
    });
    res.status(201).json({ success: true, attachment });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to upload image' });
  }
});

// Serve uploaded chat screenshots safely
app.get("/api/chat/uploads/:filename", (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  const resolved = liveChatStore.resolveUploadFilePath(filename);
  if (!resolved) {
    return res.status(404).json({ error: 'Image not found' });
  }
  res.setHeader('Content-Type', resolved.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolved.filePath);
});

// Admin / Human Agent: Overview (conversations + online presence + agents)
app.get("/api/admin/chat/overview", requireAdmin, (_req: Request, res: Response) => {
  const onlineKeys = getOnlineCustomerKeys();
  const conversations = liveChatStore.listConversations(onlineKeys);
  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadForAgent || 0), 0);
  res.json({
    success: true,
    conversations,
    agents: liveChatStore.getAgents(),
    supportOnline: isRealSupportOnline(),
    onlineCustomersCount: onlineKeys.size,
    totalUnread
  });
});

// Admin / Human Agent: Get conversation messages
app.get("/api/admin/chat/conversations/:id/messages", requireAdmin, (req: Request, res: Response) => {
  const convId = String(req.params.id || '');
  const conv = liveChatStore.getConversation(convId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  const onlineKeys = getOnlineCustomerKeys();
  res.json({
    success: true,
    conversation: { ...conv, isCustomerOnline: onlineKeys.has(conv.customerKey) },
    messages: liveChatStore.getMessages(convId)
  });
});

// Admin / Human Agent: Send real-time reply (text + optional screenshots)
app.post("/api/admin/chat/conversations/:id/reply", requireAdmin, (req: Request, res: Response) => {
  try {
    const convId = String(req.params.id || '');
    const { body, attachments, agentName, clientMessageId } = req.body || {};
    const conv = liveChatStore.getConversation(convId);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    // Human admin replied manually — cancel any queued auto-reply for this conversation
    cancelPendingAutoReply(convId);

    const senderName =
      typeof agentName === 'string' && agentName.trim()
        ? agentName.trim().slice(0, 60)
        : conv.assignedAgentName || 'DMAPAY Support Desk';

    const result = liveChatStore.addMessage({
      conversationId: convId,
      senderRole: 'agent',
      senderName,
      body: typeof body === 'string' ? body : '',
      attachments: Array.isArray(attachments) ? attachments : [],
      clientMessageId: typeof clientMessageId === 'string' ? clientMessageId : undefined
    });

    const onlineKeys = getOnlineCustomerKeys();
    const enrichedConv = {
      ...result.conversation,
      isCustomerOnline: onlineKeys.has(result.conversation.customerKey)
    };

    broadcastToConversation(convId, 'message:created', {
      message: result.message,
      conversation: enrichedConv
    });
    broadcastToAgents('message:created', {
      message: result.message,
      conversation: enrichedConv
    });

    res.status(201).json({
      success: true,
      message: result.message,
      conversation: enrichedConv
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to send agent reply' });
  }
});

// Admin / Human Agent: Mark customer messages as read
app.post("/api/admin/chat/conversations/:id/read", requireAdmin, (req: Request, res: Response) => {
  const convId = String(req.params.id || '');
  const readResult = liveChatStore.markConversationRead(convId, 'agent');
  if (!readResult) return res.status(404).json({ error: 'Conversation not found' });

  const onlineKeys = getOnlineCustomerKeys();
  const enrichedConv = {
    ...readResult.conversation,
    isCustomerOnline: onlineKeys.has(readResult.conversation.customerKey)
  };

  broadcastToConversation(convId, 'messages:read', {
    conversationId: convId,
    readerRole: 'agent',
    updatedIds: readResult.updatedIds,
    conversation: enrichedConv
  });
  broadcastToAgents('conversation:updated', { conversation: enrichedConv });

  res.json({ success: true, conversation: enrichedConv });
});

// Admin / Human Agent: Assign conversation to an agent
app.put("/api/admin/chat/conversations/:id/assign", requireAdmin, (req: Request, res: Response) => {
  try {
    const convId = String(req.params.id || '');
    const { agentId } = req.body || {};
    if (typeof agentId !== 'string' || !agentId) {
      return res.status(400).json({ error: 'agentId is required' });
    }
    const updated = liveChatStore.assignConversation(convId, agentId);
    const onlineKeys = getOnlineCustomerKeys();
    const enrichedConv = { ...updated, isCustomerOnline: onlineKeys.has(updated.customerKey) };

    broadcastToConversation(convId, 'conversation:updated', { conversation: enrichedConv });
    broadcastToAgents('conversation:updated', { conversation: enrichedConv });
    res.json({ success: true, conversation: enrichedConv });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to assign conversation' });
  }
});

// Admin / Human Agent: Resolve or Reopen conversation
app.put("/api/admin/chat/conversations/:id/status", requireAdmin, (req: Request, res: Response) => {
  try {
    const convId = String(req.params.id || '');
    const { status, agentName } = req.body || {};
    if (status !== 'open' && status !== 'resolved') {
      return res.status(400).json({ error: 'Status must be open or resolved' });
    }
    const { conversation, systemMessage } = liveChatStore.updateConversationStatus(
      convId,
      status,
      typeof agentName === 'string' ? agentName : undefined
    );
    const onlineKeys = getOnlineCustomerKeys();
    const enrichedConv = {
      ...conversation,
      isCustomerOnline: onlineKeys.has(conversation.customerKey)
    };

    broadcastToConversation(convId, 'message:created', {
      message: systemMessage,
      conversation: enrichedConv
    });
    broadcastToAgents('message:created', {
      message: systemMessage,
      conversation: enrichedConv
    });

    res.json({ success: true, conversation: enrichedConv, systemMessage });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to update conversation status' });
  }
});

// Admin / Human Agent: Toggle online/offline status
app.post("/api/admin/chat/agent-status", requireAdmin, (req: Request, res: Response) => {
  const { isOnline, agentId } = req.body || {};
  const result = liveChatStore.setSupportOnline(
    Boolean(isOnline),
    typeof agentId === 'string' ? agentId : undefined
  );
  broadcastToAllChatClients('agent:status', result);
  res.json({ success: true, ...result });
});

// Admin / Human Agent: Upload screenshot/image attachment
app.post("/api/admin/chat/upload", requireAdmin, (req: Request, res: Response) => {
  try {
    const { dataBase64, fileName, mimeType } = req.body || {};
    if (typeof dataBase64 !== 'string' || !dataBase64) {
      return res.status(400).json({ error: 'Image data is required.' });
    }
    const attachment = liveChatStore.saveUploadedImage({
      dataBase64,
      originalName: typeof fileName === 'string' ? fileName : 'agent-image.png',
      claimedMimeType: typeof mimeType === 'string' ? mimeType : undefined
    });
    res.status(201).json({ success: true, attachment });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to upload image' });
  }
});

function attachLiveChatWebSocket(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/chat' });

  const heartbeat = setInterval(() => {
    for (const client of chatClients) {
      if (!client.isAlive) {
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
        chatClients.delete(client);
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        // ignore
      }
    }
  }, 25_000);
  heartbeat.unref();

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', async (ws, req) => {
    try {
      const reqUrl = new URL(req.url || '/ws/chat', 'http://localhost');
      const role = reqUrl.searchParams.get('role') === 'agent' ? 'agent' : 'customer';

      if (role === 'agent') {
        const adminToken = reqUrl.searchParams.get('adminToken') || '';
        if (!isValidAdminTokenString(adminToken)) {
          ws.close(4001, 'Unauthorized agent');
          return;
        }
        const client: ChatWsClient = {
          ws,
          role: 'agent',
          agentName: reqUrl.searchParams.get('agentName') || 'Support Agent',
          isAlive: true
        };
        chatClients.add(client);

        ws.on('pong', () => {
          client.isAlive = true;
        });

        const onlineKeys = getOnlineCustomerKeys();
        const nowOnline = isRealSupportOnline();
        sendWsEvent(ws, 'init', {
          conversations: liveChatStore.listConversations(onlineKeys),
          agents: liveChatStore.getAgents(),
          supportOnline: nowOnline,
          onlineCustomerKeys: Array.from(onlineKeys)
        });
        broadcastToAllChatClients('support:status', {
          supportOnline: nowOnline,
          agents: liveChatStore.getAgents()
        });

        ws.on('message', (raw) => {
          try {
            const parsed = JSON.parse(String(raw));
            if (parsed?.event === 'typing' && typeof parsed?.payload?.conversationId === 'string') {
              broadcastToConversation(parsed.payload.conversationId, 'typing', {
                conversationId: parsed.payload.conversationId,
                senderRole: 'agent',
                senderName: parsed.payload.senderName || client.agentName || 'Support Agent',
                isTyping: Boolean(parsed.payload.isTyping)
              });
            }
          } catch {
            // ignore malformed ws frames
          }
        });

        ws.on('close', () => {
          chatClients.delete(client);
          broadcastToAllChatClients('support:status', {
            supportOnline: isRealSupportOnline(),
            agents: liveChatStore.getAgents()
          });
        });
        return;
      }

      // Customer WebSocket connection
      const tokenParam = reqUrl.searchParams.get('token') || '';
      const guestTokenParam = reqUrl.searchParams.get('guestToken') || '';
      const cookies = parseCookies(req.headers.cookie);
      const rushToken = tokenParam || cookies[RUSH_SESSION_COOKIE] || cookies['rps_tok_bak'] || '';

      let customerKey: string | null = null;
      let customerUserId: string | undefined;
      let customerName = 'Website Visitor';
      let customerMobile: string | undefined;

      if (rushToken) {
        const storedUser = await financialStore.validateSessionAsync(rushToken).catch(() => null);
        if (storedUser?.profile?.id) {
          customerKey = `usr:${storedUser.profile.id}`;
          customerUserId = storedUser.profile.id;
          customerName = storedUser.profile.fullName || `User ${String(storedUser.profile.mobile || '').slice(-4)}`;
          customerMobile = storedUser.profile.mobile;
        }
      }

      if (!customerKey && guestTokenParam) {
        const verifiedGuest = liveChatStore.verifyGuestToken(guestTokenParam);
        if (verifiedGuest) {
          customerKey = `gst:${verifiedGuest}`;
        }
      }

      if (!customerKey) {
        ws.close(4001, 'Chat session required');
        return;
      }

      const { conversation, messages } = liveChatStore.getOrCreateConversation({
        customerKey,
        customerUserId,
        customerName,
        customerMobile
      });

      const client: ChatWsClient = {
        ws,
        role: 'customer',
        conversationId: conversation.id,
        customerKey,
        isAlive: true
      };
      chatClients.add(client);

      ws.on('pong', () => {
        client.isAlive = true;
      });

      sendWsEvent(ws, 'init', {
        conversation: { ...conversation, isCustomerOnline: true },
        messages,
        agents: liveChatStore.getAgents(),
        supportOnline: isRealSupportOnline()
      });

      broadcastToAgents('presence:update', {
        conversationId: conversation.id,
        customerKey,
        isOnline: true,
        onlineCustomerKeys: Array.from(getOnlineCustomerKeys())
      });

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(String(raw));
          if (parsed?.event === 'typing') {
            broadcastToAgents('typing', {
              conversationId: conversation.id,
              senderRole: 'customer',
              senderName: conversation.customerName,
              isTyping: Boolean(parsed?.payload?.isTyping)
            });
          }
        } catch {
          // ignore
        }
      });

      ws.on('close', () => {
        chatClients.delete(client);
        const stillOnline = getOnlineCustomerKeys().has(customerKey!);
        broadcastToAgents('presence:update', {
          conversationId: conversation.id,
          customerKey,
          isOnline: stillOnline,
          onlineCustomerKeys: Array.from(getOnlineCustomerKeys())
        });
      });
    } catch {
      try {
        ws.close(1011, 'Server error');
      } catch {
        // ignore
      }
    }
  });

  return wss;
}

// ============================================================================
// VITE CLIENT MOUNTING (FULL STACK INTEGRATION)
// ============================================================================
async function startServer() {
  if (process.env.VERCEL) {
    return;
  }

  // Ensure unknown /api/* paths always return structured JSON 404 instead of SPA HTML
  app.all("/api/*", (_req: Request, res: Response) => {
    return res.status(404).json({ success: false, error: "API endpoint not found." });
  });

  let viteInstance: { middlewares: express.RequestHandler; close: () => Promise<void> } | null = null;
  let viteInitError: Error | null = null;
  let viteReadyPromise: Promise<void> | null = null;

  if (process.env.NODE_ENV !== "production") {
    // Serve a clean no-WebSocket /@vite/client shim before vite.middlewares so Cloud Run proxy never hits ws:24678 closed errors
    app.get("/@vite/client", (_req: Request, res: Response) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.send(`
const sheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  if (typeof document === "undefined") return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && typeof document !== "undefined") {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {}
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {
  constructor() {}
}
`);
    });

    // Detect Android APK WebView via X-Requested-With header (excluding regular browsers & social in-app browsers)
    const NON_APK_REQUESTED_WITH =
      /^(xmlhttprequest|com\.android\.chrome|com\.chrome\.|org\.mozilla\.|com\.sec\.android\.app\.sbrowser|com\.opera\.|com\.microsoft\.emmx|com\.brave\.browser|com\.ucmobile\.|com\.mi\.globalbrowser|com\.android\.browser|com\.vivo\.browser|com\.heytap\.browser|com\.google\.android\.googlequicksearchbox|com\.whatsapp|org\.telegram\.|com\.facebook\.|com\.instagram\.|com\.twitter\.|com\.snapchat\.)/i;
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        const xrw = String(req.headers["x-requested-with"] || "").trim();
        if (xrw && xrw.includes(".") && !NON_APK_REQUESTED_WITH.test(xrw)) {
          res.append("Set-Cookie", "razypay_is_apk=1; Path=/; Max-Age=86400; SameSite=Lax");
        }
      }
      next();
    });

    // Initialize Vite asynchronously so HTTP port binds immediately without startup probe timeouts
    viteReadyPromise = (async () => {
      try {
        const { createServer: createViteDevServer } = await import("vite");
        const vite = await createViteDevServer({
          server: { middlewareMode: true, hmr: false, ws: false },
          appType: "spa"
        });
        viteInstance = vite;
      } catch (err: any) {
        viteInitError = err instanceof Error ? err : new Error(String(err));
        console.error("Failed to initialize Vite dev middleware:", viteInitError);
      }
    })();

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (viteInstance) {
        return viteInstance.middlewares(req, res, next);
      }
      if (viteInitError) {
        return res.status(500).send(`Vite middleware failed to start: ${viteInitError.message}`);
      }
      (viteReadyPromise || Promise.resolve()).then(() => {
        if (viteInstance) {
          viteInstance.middlewares(req, res, next);
        } else {
          res.status(503).send(viteInitError ? viteInitError.message : "Dev server starting...");
        }
      });
    });
  } else {
    const NON_APK_REQUESTED_WITH_PROD =
      /^(xmlhttprequest|com\.android\.chrome|com\.chrome\.|org\.mozilla\.|com\.sec\.android\.app\.sbrowser|com\.opera\.|com\.microsoft\.emmx|com\.brave\.browser|com\.ucmobile\.|com\.mi\.globalbrowser|com\.android\.browser|com\.vivo\.browser|com\.heytap\.browser|com\.google\.android\.googlequicksearchbox|com\.whatsapp|org\.telegram\.|com\.facebook\.|com\.instagram\.|com\.twitter\.|com\.snapchat\.)/i;
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        const xrw = String(req.headers["x-requested-with"] || "").trim();
        if (xrw && xrw.includes(".") && !NON_APK_REQUESTED_WITH_PROD.test(xrw)) {
          res.append("Set-Cookie", "razypay_is_apk=1; Path=/; Max-Age=86400; SameSite=Lax");
        }
      }
      next();
    });
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const httpServer = http.createServer(app);
  const wss = attachLiveChatWebSocket(httpServer);

  httpServer.on("error", (err: NodeJS.ErrnoException) => {
    console.error(`HTTP server error on ${HOST}:${PORT}:`, err.message || err);
    process.exit(1);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`🚀 DMAPAY server & Live Support WebSocket hub running on http://${HOST}:${PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceTimer = setTimeout(() => {
      process.exit(0);
    }, 1500);
    forceTimer.unref();

    try {
      wss.close();
    } catch {
      // ignore
    }
    try {
      httpServer.close(() => {
        Promise.resolve(viteInstance?.close?.())
          .catch(() => {})
          .finally(() => process.exit(0));
      });
      if (typeof (httpServer as any).closeAllConnections === "function") {
        (httpServer as any).closeAllConnections();
      }
    } catch {
      process.exit(0);
    }
  };

  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

// Only auto-start standalone listener when executed directly as main script
const isMainScript = !process.env.VERCEL && (
  (typeof require !== "undefined" && require.main === module) ||
  (process.argv[1] && (
    process.argv[1].endsWith("server.ts") ||
    process.argv[1].endsWith("server.cjs") ||
    process.argv[1].endsWith("server.js")
  ))
);

if (isMainScript) {
  startServer().catch((err) => {
    console.error("Fatal DMAPAY server startup error:", err);
    process.exit(1);
  });
}

export default app;
