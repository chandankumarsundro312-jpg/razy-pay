import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  MessageCircle,
  X,
  Minus,
  Send,
  ImagePlus,
  Smile,
  Check,
  CheckCheck,
  Clock,
  WifiOff,
  RefreshCw,
  ShieldCheck,
  Headphones,
  Maximize2,
  AlertCircle,
  Trash2,
  Download,
  Lock
} from 'lucide-react';
import type { UserProfile } from '../../types/rushpay';
import type {
  ChatAgentProfile,
  ChatAttachment,
  ChatConversation,
  ChatMessage,
  PendingUploadPreview
} from '../../types/liveChat';
import {
  liveChatClient,
  readCachedChatHistory,
  writeCachedChatHistory,
  validateChatImageFile,
  generateClientMessageId,
  getActiveChatBackend
} from '../../lib/liveChatService';

const CUSTOMER_MESSAGING_ALLOWED = false;
const DEMO_CHAT_ENABLED = true;
const DEMO_AGENT_NAME = 'RAZY PAY Agent Support';
const DEMO_HISTORY_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 hours rolling history
const DEMO_CHAT_STORAGE_KEY = 'razypay_demo_chat_2h_history_v4';
const USER_SEND_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes cooldown per user send

const DEMO_SUPPORT_AGENT_NAMES = [
  'Priya Support',
  'Laxmi Support',
  'Anjali Support',
  'Pooja Support',
  'Neha Support',
  'Kavita Support',
  'Riya Support',
  'Sneha Support',
  'Divya Support',
  'Komal Support',
  'Shreya Support'
];

let supportGirlDeck: number[] = [];
let lastSupportGirlIdx = -1;

function pickNextSupportGirlName(): string {
  if (supportGirlDeck.length === 0) {
    supportGirlDeck = DEMO_SUPPORT_AGENT_NAMES.map((_, i) => i);
    for (let i = supportGirlDeck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = supportGirlDeck[i];
      supportGirlDeck[i] = supportGirlDeck[j];
      supportGirlDeck[j] = tmp;
    }
    if (supportGirlDeck.length > 1 && supportGirlDeck[supportGirlDeck.length - 1] === lastSupportGirlIdx) {
      const first = supportGirlDeck[0];
      supportGirlDeck[0] = supportGirlDeck[supportGirlDeck.length - 1];
      supportGirlDeck[supportGirlDeck.length - 1] = first;
    }
  }
  const nextIdx = supportGirlDeck.pop() ?? 0;
  lastSupportGirlIdx = nextIdx;
  return DEMO_SUPPORT_AGENT_NAMES[nextIdx];
}

const DEMO_MEMBER_NAMES = [
  'Rahul Verma',
  'Amit Kumar',
  'Sandeep Yadav',
  'Vikash Sharma',
  'Deepak Patel',
  'Rohit Singh',
  'Manish Gupta',
  'Karan Thakur',
  'Ankit Mishra',
  'Saurabh Tiwari',
  'Nitin Chauhan',
  'Prashant Das',
  'Rakesh Maurya',
  'Harsh Raj',
  'Sunil Sahu',
  'Pankaj Joshi',
  'Vivek Chauhan',
  'Ashish Dubey',
  'Gaurav Sinha',
  'Mohit Agarwal',
  'Ajay Rajbhar',
  'Sumit Nishad',
  'Ravi Kashyap',
  'Tarun Saxena',
  'Arjun Rathore',
  'Nikhil Pandey',
  'Sachin Dubey',
  'Kunal Verma',
  'Akash Bind',
  'Dinesh Mahto'
];

const DEMO_AGENT_REPLIES: Array<(code: string) => string> = [
  (code) => `Code ${code} mil gaya hai, aapka sell request fast-track desk pe forward kar diya gaya hai ✅`,
  (code) => `Thanks! We checked ${code} and moved your payout to the express settlement queue ⚡`,
  (code) => `Noted for ${code}. Payout team is reviewing your sell order right now, please stay active.`,
  (code) => `Verified ${code} successfully — your UPI settlement slot is locked for quick release 👍`,
  (code) => `Hi! Your refer code ${code} is active and tagged for priority sell clearance.`,
  (code) => `Done! ${code} has been added to the instant payout batch. Expect an update shortly.`,
  (code) => `Appreciate your patience! Code ${code} is now under active processing with our settlement officer.`,
  (code) => `Checked ${code} in our system — everything looks good, pushing your sell order forward ✅`,
  (code) => `Hello! We have flagged ${code} for quicker turnaround. Keep your UPI app notifications on.`,
  (code) => `Your request under ${code} is confirmed. Our payout desk is handling it on priority now.`,
  (code) => `All set for ${code}! Fast sell verification completed, settlement will reflect soon.`,
  (code) => `Received ${code}. Assigned directly to our live payout agent for speedy clearance 🚀`,
  (code) => `Aapka code ${code} verify ho gaya hai, settlement process fast mode mein chal raha hai.`,
  (code) => `Thank you for sharing ${code}. We have bumped your sell ticket to the front of the line.`,
  (code) => `Confirmed! Account linked with ${code} is cleared for rapid sell execution ✅`,
  (code) => `Got your code ${code}. Our UPI rail is clear right now — processing your sell request next.`,
  (code) => `We have logged ${code} under urgent sell assistance. Please allow a few moments.`,
  (code) => `Great, ${code} matched our active member list. Speeding up your pending sell payout ⚡`,
  (code) => `Noted! ${code} is in the current payout cycle. No further action needed from your side.`,
  (code) => `Thanks for reaching out! Code ${code} has been escalated to the senior settlement desk.`,
  (code) => `Sir, ${code} check kar liya hai — aapka sell order abhi priority queue mein hai 👍`,
  (code) => `Code ${code} acknowledged. Running final balance check before releasing your payout.`,
  (code) => `Your sell priority request for ${code} is approved. Settlement desk is on it now.`,
  (code) => `Checked and approved for ${code}! You will see status movement on your dashboard shortly.`,
  (code) => `Hello! ${code} is verified and queued for fast UPI payout dispatch.`,
  (code) => `Thank you! Our team picked up ${code} and initiated rapid verification ✅`,
  (code) => `We see your active profile for ${code}. Prioritizing your sell clearance right away.`,
  (code) => `Code ${code} received on the live desk — fast-track release has been triggered.`,
  (code) => `Everything is in order for ${code}. Payout operator is finalizing your request now.`,
  (code) => `Ji bilkul, ${code} ko priority list mein daal diya hai. Jaldi complete ho jayega ✅`,
  (code) => `Thanks! We matched ${code} and assigned an express settlement slot for your account.`,
  (code) => `Your code ${code} is confirmed. Sit tight while our team completes the quick transfer.`,
  (code) => `Live desk update for ${code}: verification passed, moving straight to payout release ⚡`,
  (code) => `Acknowledged ${code}. Your sell request has been highlighted for immediate attention.`,
  (code) => `Good news — ${code} passed automated checks and is now with the instant payout desk.`,
  (code) => `We have tagged ${code} as priority. Please keep an eye on your registered UPI account.`,
  (code) => `Copy that! Handling ${code} right now to ensure quick sell completion 👍`,
  (code) => `Code ${code} is live on our board. Expect swift confirmation from the payout team.`,
  (code) => `Verified! ${code} is queued in the next fast-release batch starting momentarily.`,
  (code) => `Thanks for confirming ${code}. Your sell order is being expedited by our support desk ✅`,
  (code) => `Hi there! ${code} has been picked up — fast sell processing is already underway.`,
  (code) => `Noted with thanks! Refer code ${code} is prioritized for smooth and quick settlement.`
];

let replyDeck: number[] = [];
let lastReplyIdx = -1;

function pickNextUniqueAgentReply(code: string): string {
  if (replyDeck.length === 0) {
    replyDeck = DEMO_AGENT_REPLIES.map((_, i) => i);
    for (let i = replyDeck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = replyDeck[i];
      replyDeck[i] = replyDeck[j];
      replyDeck[j] = tmp;
    }
    // Prevent boundary repeat when reshuffling
    if (replyDeck.length > 1 && replyDeck[replyDeck.length - 1] === lastReplyIdx) {
      const first = replyDeck[0];
      replyDeck[0] = replyDeck[replyDeck.length - 1];
      replyDeck[replyDeck.length - 1] = first;
    }
  }
  const nextIdx = replyDeck.pop() ?? 0;
  lastReplyIdx = nextIdx;
  return DEMO_AGENT_REPLIES[nextIdx](code);
}

function generateDemoReferCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function pruneDemoToTwoHours(list: ChatMessage[], nowMs = Date.now()): ChatMessage[] {
  const cutoff = nowMs - DEMO_HISTORY_WINDOW_MS;
  return list
    .filter((m) => {
      const ts = Date.parse(m.createdAt || '');
      return Number.isFinite(ts) && ts >= cutoff && ts <= nowMs + 5_000;
    })
    .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''))
    .slice(-260);
}

function generateDemoPairsInRange(
  startMs: number,
  endMs: number,
  agentName: string,
  seedOffset = 0
): ChatMessage[] {
  const generated: ChatMessage[] = [];
  if (endMs - startMs < 45_000) return generated;

  let cursor = startMs + 30_000;
  let idx = seedOffset;
  while (cursor < endMs - 25_000) {
    const memberName = DEMO_MEMBER_NAMES[idx % DEMO_MEMBER_NAMES.length];
    const demoCode = generateDemoReferCode();
    const replyBody = pickNextUniqueAgentReply(demoCode);
    const replyDelayMs = 14_000 + ((idx * 7919) % 24_000); // 14s - 38s
    const replyTs = Math.min(cursor + replyDelayMs, endMs - 5_000);

    generated.push({
      id: `demo_hist_u_${cursor}_${idx}`,
      conversationId: 'demo_chat',
      senderRole: 'customer',
      senderName: memberName,
      body: `hey my refer code is ${demoCode}. Please sell fast`,
      attachments: [],
      deliveryStatus: 'read',
      createdAt: new Date(cursor).toISOString(),
      isDemo: true
    });

    generated.push({
      id: `demo_hist_a_${replyTs}_${idx}`,
      conversationId: 'demo_chat',
      senderRole: 'agent',
      senderName: pickNextSupportGirlName() || agentName,
      body: replyBody,
      attachments: [],
      deliveryStatus: 'read',
      createdAt: new Date(replyTs).toISOString(),
      isDemo: true
    });

    // Natural 2.5 to 4.5 min spacing across the 2-hour window
    const stepMs = 150_000 + ((idx * 31_337) % 120_000);
    cursor += stepMs;
    idx += 1;
  }
  return generated;
}

function persistTwoHourDemoHistory(list: ChatMessage[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DEMO_CHAT_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // ignore storage quota restrictions
  }
}

function hydrateTwoHourDemoHistory(agentName = DEMO_AGENT_NAME): ChatMessage[] {
  const nowMs = Date.now();
  const twoHoursAgoMs = nowMs - DEMO_HISTORY_WINDOW_MS;
  let existing: ChatMessage[] = [];

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DEMO_CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          existing = pruneDemoToTwoHours(parsed, nowMs);
        }
      }
    }
  } catch {
    existing = [];
  }

  let combined = [...existing];
  if (combined.length === 0) {
    // Fresh start: populate full 2-hour history from (now - 2h) right up to now
    combined = generateDemoPairsInRange(twoHoursAgoMs, nowMs, agentName, Math.floor(nowMs / 60_000) % 20);
  } else {
    const oldestTs = Date.parse(combined[0].createdAt || '');
    const newestTs = Date.parse(combined[combined.length - 1].createdAt || '');

    // Backfill earlier messages if oldest stored message doesn't reach 2 hours back
    if (Number.isFinite(oldestTs) && oldestTs > twoHoursAgoMs + 6 * 60 * 1000) {
      const earlier = generateDemoPairsInRange(twoHoursAgoMs, oldestTs - 45_000, agentName, 3);
      combined = [...earlier, ...combined];
    }

    // Catch up messages if user returned after tab/browser was closed
    if (Number.isFinite(newestTs) && nowMs - newestTs > 90_000) {
      const recent = generateDemoPairsInRange(newestTs + 35_000, nowMs, agentName, combined.length);
      combined = [...combined, ...recent];
    }
  }

  const finalHistory = pruneDemoToTwoHours(combined, nowMs);
  persistTwoHourDemoHistory(finalHistory);
  return finalHistory;
}

interface LiveSupportChatWidgetProps {
  currentUser: UserProfile | null;
  walletAvailablePaise?: number;
}

const QUICK_EMOJIS = [
  '👋', '🙏', '✅', '👍', '😊', '🎉',
  '💳', '🏦', '📱', '📸', '⏳', '❓',
  '⚠️', '🔒', '✨', '🔥', '💯', '❤️',
  '🤝', '🙌', '📄', '💰', '📞', '👌'
];

// Clean SVG agent portrait avatar (zero external hotlink dependency)
function getAgentAvatarDataUrl(initials: string, accentHex = '#2563eb'): string {
  const safeInitials = (initials || 'SP').slice(0, 2).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${accentHex}"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
    </defs>
    <rect width="96" height="96" rx="48" fill="url(#g)"/>
    <circle cx="48" cy="37" r="15" fill="#e2e8f0" fill-opacity="0.22"/>
    <path d="M22 80c4-14 14-21 26-21s22 7 26 21" fill="#e2e8f0" fill-opacity="0.22"/>
    <text x="48" y="56" text-anchor="middle" fill="#ffffff" font-family="Inter,sans-serif" font-size="28" font-weight="800">${safeInitials}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function formatChatTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(d);
  } catch {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const TOTAL_MEMBERS_BASE = 11235;
const TOTAL_MEMBERS_ANCHOR_KEY = 'razypay_live_chat_members_anchor_ts';

function getHourlyTotalMemberCount(): number {
  const now = Date.now();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = Number(window.localStorage.getItem(TOTAL_MEMBERS_ANCHOR_KEY));
      if (Number.isFinite(saved) && saved > 0 && saved <= now) {
        const elapsedHours = Math.floor((now - saved) / (60 * 60 * 1000));
        return TOTAL_MEMBERS_BASE + elapsedHours * 2;
      }
      window.localStorage.setItem(TOTAL_MEMBERS_ANCHOR_KEY, String(now));
    }
  } catch {
    // ignore storage restrictions
  }
  return TOTAL_MEMBERS_BASE;
}

export const LiveSupportChatWidget: React.FC<LiveSupportChatWidgetProps> = ({
  currentUser,
  walletAvailablePaise = 0
}) => {
  const [isOpen, setIsOpen] = useState(false);

  // Real Live Support state (persisted across close/reopen & page reloads)
  const initialCache = useMemo(() => readCachedChatHistory(), []);
  const [conversation, setConversation] = useState<ChatConversation | null>(initialCache.conversation);
  const [messages, setMessages] = useState<ChatMessage[]>(initialCache.messages);
  const [agents, setAgents] = useState<ChatAgentProfile[]>([]);
  const [supportOnline, setSupportOnline] = useState<boolean>(true);
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting' | 'offline'>('connected');
  const [agentTypingName, setAgentTypingName] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState<number>(initialCache.conversation?.unreadForCustomer || 0);
  const [totalMemberCount, setTotalMemberCount] = useState<number>(() => getHourlyTotalMemberCount());
  const [onlineMemberCount, setOnlineMemberCount] = useState<number>(
    () => 1000 + Math.floor(Math.random() * 3001)
  );

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [pendingImages, setPendingImages] = useState<PendingUploadPreview[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<ChatAttachment | null>(null);

  // Offline outgoing queue (flushed automatically upon reconnect)
  const offlineQueueRef = useRef<
    Array<{ clientMessageId: string; body: string; files: File[] }>
  >([]);

  const socketHandleRef = useRef<{ sendTyping: (isTyping: boolean) => void; disconnect: () => void } | null>(null);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  const assignedAgent = useMemo(() => {
    if (DEMO_CHAT_ENABLED) {
      return {
        id: 'agent_razypay_support',
        name: DEMO_AGENT_NAME,
        roleTitle: '24/7 Priority Support',
        avatarInitials: 'RP',
        avatarColor: '#2563eb',
        isOnline: true,
        lastSeenAt: new Date().toISOString()
      };
    }
    if (conversation?.assignedAgentId) {
      const found = agents.find((a) => a.id === conversation.assignedAgentId);
      if (found) return found;
    }
    return (
      agents[0] || {
        id: 'agent_priya',
        name:
          conversation?.assignedAgentName && conversation.assignedAgentName !== 'Priya Sharma'
            ? conversation.assignedAgentName
            : DEMO_AGENT_NAME,
        roleTitle: 'Senior Support Specialist',
        avatarInitials: 'RP',
        avatarColor: '#2563eb',
        isOnline: supportOnline,
        lastSeenAt: new Date().toISOString()
      }
    );
  }, [agents, conversation, supportOnline]);

  // Idempotent message merger (prevents duplicates on reconnect)
  const upsertMessage = useCallback((incoming: ChatMessage) => {
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === incoming.id);
      const next = idx >= 0 ? prev.map((m, i) => (i === idx ? incoming : m)) : [...prev, incoming];
      return next;
    });
  }, []);

  // Sync cache whenever live conversation or messages change
  useEffect(() => {
    if (conversation && messages.length > 0) {
      writeCachedChatHistory(conversation, messages);
    }
  }, [conversation, messages]);

  // Flush queued offline messages when connection returns
  const flushOfflineQueue = useCallback(async () => {
    if (offlineQueueRef.current.length === 0) return;
    const queued = [...offlineQueueRef.current];
    offlineQueueRef.current = [];

    for (const item of queued) {
      try {
        const uploaded: ChatAttachment[] = [];
        for (const f of item.files) {
          const att = await liveChatClient.uploadImage(f);
          uploaded.push(att);
        }
        const res = await liveChatClient.sendMessage({
          body: item.body,
          attachments: uploaded,
          clientMessageId: item.clientMessageId
        });
        upsertMessage(res.message);
        setConversation(res.conversation);
      } catch {
        // Re-queue if still offline
        offlineQueueRef.current.push(item);
      }
    }
  }, [upsertMessage]);

  // Bootstrap real live session & connect persistent WebSocket
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        const boot = await liveChatClient.bootstrapSession(currentUser?.fullName);
        if (cancelled) return;
        setConversation(boot.conversation);
        setMessages(boot.messages);
        setAgents(boot.agents);
        setSupportOnline(boot.supportOnline);
        setUnreadCount(boot.conversation.unreadForCustomer || 0);
      } catch {
        if (!cancelled) {
          setConnectionState(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'reconnecting');
        }
      }

      if (cancelled) return;
      socketHandleRef.current?.disconnect();
      socketHandleRef.current = liveChatClient.connectCustomerSocket({
        onConnectionChange: (state) => {
          if (cancelled) return;
          setConnectionState(state);
          if (state === 'connected') {
            flushOfflineQueue();
          }
        },
        onInit: (payload) => {
          if (cancelled) return;
          setConversation(payload.conversation);
          setMessages(payload.messages || []);
          setAgents(payload.agents || []);
          setSupportOnline(Boolean(payload.supportOnline));
          if (!isOpenRef.current) {
            setUnreadCount(payload.conversation.unreadForCustomer || 0);
          } else {
            setUnreadCount(0);
            liveChatClient.markRead();
          }
        },
        onMessageCreated: ({ message, conversation: nextConv }) => {
          if (cancelled) return;
          upsertMessage(message);
          setConversation(nextConv);
          if (message.senderRole === 'agent') {
            setAgentTypingName(null);
            if (isOpenRef.current) {
              setUnreadCount(0);
              liveChatClient.markRead();
            } else {
              setUnreadCount(nextConv.unreadForCustomer || 1);
            }
          }
        },
        onMessagesRead: ({ updatedIds, conversation: nextConv }) => {
          if (cancelled) return;
          if (Array.isArray(updatedIds) && updatedIds.length > 0) {
            const readSet = new Set(updatedIds);
            setMessages((prev) =>
              prev.map((m) => (readSet.has(m.id) ? { ...m, deliveryStatus: 'read' } : m))
            );
          }
          if (nextConv) setConversation(nextConv);
        },
        onConversationUpdated: ({ conversation: nextConv }) => {
          if (cancelled) return;
          setConversation(nextConv);
        },
        onTyping: ({ senderRole, senderName, isTyping }) => {
          if (cancelled) return;
          if (senderRole === 'agent') {
            setAgentTypingName(isTyping ? senderName || 'Support Agent' : null);
          }
        },
        onAgentStatus: ({ supportOnline: online, agents: nextAgents }) => {
          if (cancelled) return;
          setSupportOnline(Boolean(online));
          if (Array.isArray(nextAgents)) setAgents(nextAgents);
        }
      });
    };

    init();

    return () => {
      cancelled = true;
      socketHandleRef.current?.disconnect();
      socketHandleRef.current = null;
    };
  }, [currentUser?.id, currentUser?.fullName, flushOfflineQueue, upsertMessage]);

  // Mark messages read whenever user opens the chat
  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      liveChatClient.markRead();
    }
  }, [isOpen]);

  // Continuously fluctuate online count naturally between 1000 and 4000, and increase total count +2 every hour
  useEffect(() => {
    if (!isOpen) return;
    setTotalMemberCount(getHourlyTotalMemberCount());
    const hourlyCheckInterval = setInterval(() => {
      setTotalMemberCount(getHourlyTotalMemberCount());
    }, 60_000);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNextTick = () => {
      const delay = 4000 + Math.floor(Math.random() * 3000);
      timer = setTimeout(() => {
        setOnlineMemberCount((prev) => {
          const delta = Math.floor(Math.random() * 361) - 180; // -180 to +180
          const next = prev + (delta === 0 ? 47 : delta);
          if (next < 1000) return 1000 + Math.floor(Math.random() * 180);
          if (next > 4000) return 4000 - Math.floor(Math.random() * 180);
          return next;
        });
        scheduleNextTick();
      }, delay);
    };
    scheduleNextTick();
    return () => {
      clearInterval(hourlyCheckInterval);
      if (timer) clearTimeout(timer);
    };
  }, [isOpen]);

  const [demoFeedMessages, setDemoFeedMessages] = useState<ChatMessage[]>(() =>
    hydrateTwoHourDemoHistory(DEMO_AGENT_NAME)
  );
  const cooldownStorageKey = `razypay_demo_send_cooldown_until_${currentUser?.id || 'guest'}`;
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState<number>(() => {
    try {
      const savedUntil = Number(window.localStorage.getItem(cooldownStorageKey) || '0');
      const remMs = savedUntil - Date.now();
      return remMs > 0 ? Math.ceil(remMs / 1000) : 0;
    } catch {
      return 0;
    }
  });
  const demoReplyTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const demoNameIdxRef = useRef<number>(Math.floor(Date.now() / 1000) % DEMO_MEMBER_NAMES.length);
  const demoReplyIdxRef = useRef<number>(0);

  // Sync cooldown when user changes & tick countdown every second
  useEffect(() => {
    const syncRemaining = () => {
      try {
        const savedUntil = Number(window.localStorage.getItem(cooldownStorageKey) || '0');
        const remMs = savedUntil - Date.now();
        if (remMs > 0) {
          setCooldownRemainingSec(Math.ceil(remMs / 1000));
        } else {
          setCooldownRemainingSec(0);
          if (savedUntil > 0) {
            window.localStorage.removeItem(cooldownStorageKey);
          }
        }
      } catch {
        setCooldownRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
      }
    };

    syncRemaining();
    const interval = setInterval(syncRemaining, 1000);
    return () => clearInterval(interval);
  }, [cooldownStorageKey]);

  const formatCooldownTimer = (totalSec: number): string => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const userRefCode = (currentUser?.referralCode || '').trim();
  const userPresetReferralBody = userRefCode
    ? `hey my refer code is ${userRefCode}. Please sell fast`
    : 'hey my refer code is. Please sell fast';

  // Persist rolling 2-hour demo chat history to localStorage on every update
  useEffect(() => {
    if (!DEMO_CHAT_ENABLED || demoFeedMessages.length === 0) return;
    persistTwoHourDemoHistory(demoFeedMessages);
  }, [demoFeedMessages]);

  // Refresh/catch-up 2-hour history whenever chat opens or browser tab returns to foreground
  useEffect(() => {
    if (!DEMO_CHAT_ENABLED) return;
    if (isOpen) {
      setDemoFeedMessages(hydrateTwoHourDemoHistory(DEMO_AGENT_NAME));
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setDemoFeedMessages(hydrateTwoHourDemoHistory(DEMO_AGENT_NAME));
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isOpen]);

  // Keep RAZY PAY Agent Support demo ALWAYS ON (runs continuously even when minimized/closed)
  useEffect(() => {
    if (!DEMO_CHAT_ENABLED) return;

    let cycleTimer: ReturnType<typeof setTimeout> | null = null;
    let typingStartTimer: ReturnType<typeof setTimeout> | null = null;
    let agentReplyTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const scheduleNextDemoExchange = () => {
      const delayMs = 8000 + Math.floor(Math.random() * 5000); // 8s - 13s continuous live flow
      cycleTimer = setTimeout(() => {
        if (cancelled) return;
        const memberName = DEMO_MEMBER_NAMES[demoNameIdxRef.current % DEMO_MEMBER_NAMES.length];
        demoNameIdxRef.current += 1;
        const demoCode = generateDemoReferCode();

        const memberMsg: ChatMessage = {
          id: `demo_usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          conversationId: 'demo_chat',
          senderRole: 'customer',
          senderName: memberName,
          body: `hey my refer code is ${demoCode}. Please sell fast`,
          attachments: [],
          deliveryStatus: 'read',
          createdAt: new Date().toISOString(),
          isDemo: true
        };

        setDemoFeedMessages((prev) => pruneDemoToTwoHours([...prev, memberMsg]));

        // Show support agent typing briefly, then send reply from one of the 11 support agents
        const respondingGirlName = pickNextSupportGirlName();
        typingStartTimer = setTimeout(() => {
          if (cancelled) return;
          if (isOpenRef.current) {
            setAgentTypingName(respondingGirlName);
          }

          agentReplyTimer = setTimeout(() => {
            if (cancelled) return;
            setAgentTypingName(null);

            const replyMsg: ChatMessage = {
              id: `demo_agt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              conversationId: 'demo_chat',
              senderRole: 'agent',
              senderName: respondingGirlName,
              body: pickNextUniqueAgentReply(demoCode),
              attachments: [],
              deliveryStatus: 'read',
              createdAt: new Date().toISOString(),
              isDemo: true
            };

            setDemoFeedMessages((prev) => pruneDemoToTwoHours([...prev, replyMsg]));
            scheduleNextDemoExchange();
          }, 1800 + Math.floor(Math.random() * 1100));
        }, 700);
      }, delayMs);
    };

    scheduleNextDemoExchange();

    return () => {
      cancelled = true;
      if (cycleTimer) clearTimeout(cycleTimer);
      if (typingStartTimer) clearTimeout(typingStartTimer);
      if (agentReplyTimer) clearTimeout(agentReplyTimer);
      setAgentTypingName(null);
    };
  }, []);

  // Clear pending user reply timers on unmount
  useEffect(() => {
    return () => {
      demoReplyTimersRef.current.forEach((t) => clearTimeout(t));
      demoReplyTimersRef.current = [];
    };
  }, []);

  // User clicks Send for their own preset referral code message -> requires balance > ₹200, starts 5-min timer, triggers agent reply
  const handleSendPresetReferralMessage = () => {
    if (cooldownRemainingSec > 0) return;

    const availableInr = Number(walletAvailablePaise || 0) / 100;
    if (availableInr <= 200) {
      setUploadError('Low balance cannot sell fast');
      return;
    }

    setUploadError(null);

    const cooldownUntil = Date.now() + USER_SEND_COOLDOWN_MS;
    try {
      window.localStorage.setItem(cooldownStorageKey, String(cooldownUntil));
    } catch {
      // ignore storage errors
    }
    setCooldownRemainingSec(Math.ceil(USER_SEND_COOLDOWN_MS / 1000));

    const sentId = `user_ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const outgoingMsg: ChatMessage = {
      id: sentId,
      conversationId: conversation?.id || 'demo_chat',
      senderRole: 'customer',
      senderName: currentUser?.fullName || 'You',
      body: userPresetReferralBody,
      attachments: [],
      deliveryStatus: 'delivered',
      createdAt: new Date().toISOString(),
      isDemo: false
    };

    setDemoFeedMessages((prev) => pruneDemoToTwoHours([...prev, outgoingMsg]));

    const replyingSupportAgent = pickNextSupportGirlName();

    const t1 = setTimeout(() => {
      setDemoFeedMessages((prev) =>
        prev.map((m) => (m.id === sentId ? { ...m, deliveryStatus: 'read' } : m))
      );
      setAgentTypingName(replyingSupportAgent);
    }, 600);

    const t2 = setTimeout(() => {
      setAgentTypingName(null);
      const replyCode = userRefCode || 'your account';
      const agentReply: ChatMessage = {
        id: `agent_reply_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        conversationId: conversation?.id || 'demo_chat',
        senderRole: 'agent',
        senderName: replyingSupportAgent,
        body: pickNextUniqueAgentReply(replyCode),
        attachments: [],
        deliveryStatus: 'read',
        createdAt: new Date().toISOString(),
        isDemo: false
      };
      setDemoFeedMessages((prev) => pruneDemoToTwoHours([...prev, agentReply]));
    }, 2200);

    demoReplyTimersRef.current.push(t1, t2);
  };

  // Demo chat mode: shows live demo stream + user's sent referral messages + agent replies
  const renderedMessages = useMemo(() => {
    if (DEMO_CHAT_ENABLED) {
      return demoFeedMessages;
    }
    return messages
      .filter(
        (m) =>
          !(
            m.senderRole === 'system' &&
            typeof m.body === 'string' &&
            m.body.includes('Connected to 24/7 Live Human Support')
          )
      )
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  }, [demoFeedMessages, messages]);

  // Auto-scroll to newest message
  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, renderedMessages.length, agentTypingName]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      pendingImages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  const handleDraftChange = (val: string) => {
    setDraftText(val);
    socketHandleRef.current?.sendTyping(val.trim().length > 0);
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = setTimeout(() => {
      socketHandleRef.current?.sendTyping(false);
    }, 1800);
  };

  const handleSelectImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const nextPreviews: PendingUploadPreview[] = [];
    for (const file of files) {
      if (pendingImages.length + nextPreviews.length >= 6) {
        setUploadError('You can attach up to 6 screenshots per message.');
        break;
      }
      const err = validateChatImageFile(file);
      if (err) {
        setUploadError(err);
        continue;
      }
      const mime = (file.type === 'image/jpg' ? 'image/jpeg' : file.type) as PendingUploadPreview['mimeType'];
      nextPreviews.push({
        id: `prev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        name: file.name,
        mimeType: mime,
        sizeBytes: file.size
      });
    }

    if (nextPreviews.length > 0) {
      setPendingImages((prev) => [...prev, ...nextPreviews]);
    }
    e.target.value = '';
  };

  const removePendingImage = (id: string) => {
    setPendingImages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!CUSTOMER_MESSAGING_ALLOWED) return;

    const text = draftText.trim();
    const filesToSend = pendingImages.map((p) => p.file);
    const localPreviewAttachments: ChatAttachment[] = pendingImages.map((p) => ({
      id: p.id,
      url: p.previewUrl,
      name: p.name,
      mimeType: p.mimeType,
      sizeBytes: p.sizeBytes
    }));

    if (!text && filesToSend.length === 0) return;
    if (isSending) return;

    setUploadError(null);
    setShowEmojiPicker(false);
    setDraftText('');
    setPendingImages([]);
    socketHandleRef.current?.sendTyping(false);

    const clientMessageId = generateClientMessageId();
    const optimisticMsg: ChatMessage = {
      id: clientMessageId,
      conversationId: conversation?.id || 'pending',
      senderRole: 'customer',
      senderName: currentUser?.fullName || conversation?.customerName || 'You',
      body: text,
      attachments: localPreviewAttachments,
      deliveryStatus: 'sending',
      createdAt: new Date().toISOString()
    };
    upsertMessage(optimisticMsg);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      offlineQueueRef.current.push({ clientMessageId, body: text, files: filesToSend });
      setUploadError('You are offline. Message queued and will deliver automatically once connected.');
      return;
    }

    setIsSending(true);
    try {
      const uploadedAttachments: ChatAttachment[] = [];
      for (const file of filesToSend) {
        const att = await liveChatClient.uploadImage(file);
        uploadedAttachments.push(att);
      }
      const res = await liveChatClient.sendMessage({
        body: text,
        attachments: uploadedAttachments,
        clientMessageId
      });
      localPreviewAttachments.forEach((a) => {
        if (a.url.startsWith('blob:')) URL.revokeObjectURL(a.url);
      });
      upsertMessage(res.message);
      setConversation(res.conversation);
    } catch (err: any) {
      setUploadError(err?.message || 'Network interrupted. Queued for retry.');
      offlineQueueRef.current.push({ clientMessageId, body: text, files: filesToSend });
    } finally {
      setIsSending(false);
    }
  };

  const activeTypingText = agentTypingName ? `${agentTypingName} is typing...` : null;

  return (
    <>
      {/* 1. FLOATING LIVE CHAT BUTTON (Visible on every website page, never overlaps mobile bottom nav) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open 24/7 Live Customer Support Chat"
          className="fixed bottom-20 right-4 sm:bottom-6 sm:right-6 z-[60] group flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-2xl shadow-blue-600/40 border border-blue-400/30 transition-all active:scale-95 cursor-pointer"
        >
          <span className="relative flex items-center justify-center">
            <MessageCircle className="w-6 h-6 text-white" />
            <span
              className={`absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-blue-700 ${
                supportOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
          </span>
          <span className="hidden sm:flex flex-col text-left leading-tight">
            <span className="font-['Outfit',sans-serif] font-extrabold text-xs tracking-wide text-white">
              Live Chat
            </span>
            <span className="text-[10px] font-semibold text-emerald-200">
              {supportOnline ? '24/7 Online' : 'Leave a message'}
            </span>
          </span>
          {unreadCount > 0 && (
            <span className="absolute -top-1.5 -left-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-black flex items-center justify-center shadow-lg border-2 border-slate-950">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      )}

      {/* 2. FULL-SCREEN WHATSAPP WEB-STYLE LIVE SUPPORT CHAT MODAL */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-md flex items-center justify-center sm:p-4 lg:p-6 font-['Plus_Jakarta_Sans',sans-serif]"
          role="dialog"
          aria-modal="true"
          aria-label="24/7 Live Customer Support Chat"
        >
          <div className="w-full h-[100dvh] sm:h-[90vh] sm:max-w-6xl bg-slate-950 sm:rounded-3xl sm:border sm:border-slate-800 shadow-2xl shadow-black/70 flex overflow-hidden">
            {/* DESKTOP LEFT SIDEBAR (Unified 24/7 Live Customer Support Desk) */}
            <aside className="hidden md:flex md:w-80 lg:w-88 shrink-0 flex-col bg-slate-900/90 border-r border-slate-800">
              <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-600/30">
                    <Headphones className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-['Outfit',sans-serif] font-black text-sm text-white leading-tight">
                      Live Customer Support
                    </h2>
                    <p className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                      <span className={`w-1.5 h-1.5 rounded-full ${supportOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      {supportOnline ? '24/7 Human Desk Online' : 'Agents Offline — Queued'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-3 space-y-3 flex-1 overflow-y-auto">
                <p className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Active Support Desk
                </p>

                {/* Unified Live Support Room */}
                <div className="w-full p-3 rounded-2xl text-left border bg-blue-600/15 border-blue-500/40 shadow-md flex items-start gap-3">
                  <div className="relative shrink-0">
                    <img
                      src={getAgentAvatarDataUrl(assignedAgent.avatarInitials, assignedAgent.avatarColor)}
                      alt={assignedAgent.name}
                      className="w-11 h-11 rounded-full object-cover border border-slate-700"
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-900 ${
                        supportOnline ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-white truncate">
                        {assignedAgent.name}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        LIVE
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {DEMO_CHAT_ENABLED
                        ? demoFeedMessages[demoFeedMessages.length - 1]?.body || userPresetReferralBody
                        : conversation?.lastMessagePreview || '24/7 Live Support & Help Feed'}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {conversation?.status === 'resolved' ? 'Resolved • Reply to reopen' : 'Active 24/7 Support'}
                    </p>
                  </div>
                </div>

                {/* Online Support Agents Roster */}
                {agents.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Support Team Online
                    </p>
                    {agents.map((ag) => (
                      <div
                        key={ag.id}
                        className="px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center gap-2.5"
                      >
                        <div className="relative shrink-0">
                          <img
                            src={getAgentAvatarDataUrl(ag.avatarInitials, ag.avatarColor)}
                            alt={ag.name}
                            className="w-8 h-8 rounded-full object-cover border border-slate-700"
                          />
                          <span
                            className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-slate-950 ${
                              ag.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-200 truncate">{ag.name}</p>
                          <p className="text-[10px] text-slate-400 truncate">{ag.roleTitle}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-3.5 border-t border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Encrypted 24/7 Support</span>
                </div>
                <p className="text-[10px] text-slate-500">
                  Real-time engine: {getActiveChatBackend() === 'supabase' ? 'Supabase Realtime + Storage' : 'Live WebSocket Server'}
                </p>
              </div>
            </aside>

            {/* MAIN FULL-SCREEN CONVERSATION PANE */}
            <div className="flex-1 flex flex-col min-w-0 bg-slate-950">
              {/* CHAT HEADER */}
              <header className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <img
                      src={getAgentAvatarDataUrl(assignedAgent.avatarInitials, assignedAgent.avatarColor)}
                      alt={assignedAgent.name}
                      className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover border-2 border-slate-700"
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-900 ${
                        supportOnline ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-['Outfit',sans-serif] font-black text-sm sm:text-base text-white truncate">
                        {assignedAgent.name}
                      </h3>
                      <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30 shrink-0">
                        {assignedAgent.roleTitle}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold flex items-center gap-1.5 truncate">
                      {activeTypingText ? (
                        <span className="text-emerald-400">{activeTypingText}</span>
                      ) : (
                        <span className={supportOnline ? 'text-emerald-400' : 'text-amber-400'}>
                          {supportOnline ? `${totalMemberCount} / ${onlineMemberCount} online` : 'Offline • Replies shortly'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Minimize & Close Buttons */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    title="Minimize chat"
                    aria-label="Minimize chat"
                    className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    title="Close chat"
                    aria-label="Close chat"
                    className="p-2 rounded-xl bg-slate-800/80 hover:bg-rose-600/80 text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* CONNECTION STATUS BANNER */}
              {!DEMO_CHAT_ENABLED && connectionState !== 'connected' && (
                <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs font-semibold flex items-center justify-center gap-2 shrink-0">
                  {connectionState === 'offline' ? (
                    <>
                      <WifiOff className="w-3.5 h-3.5" />
                      <span>Internet disconnected — messages will send automatically when back online.</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Reconnecting to live support...</span>
                    </>
                  )}
                </div>
              )}

              {/* MESSAGES STREAM */}
              <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-3 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.08),transparent_60%)]">
                {renderedMessages.map((msg) => {
                  if (msg.senderRole === 'system') {
                    return (
                      <div key={msg.id} className="flex justify-center my-2">
                        <div className="max-w-lg px-4 py-2 rounded-2xl bg-slate-900/90 border border-slate-800 text-center text-[11px] text-slate-300 leading-relaxed shadow">
                          {msg.body}
                        </div>
                      </div>
                    );
                  }

                  const isSelfOutgoing = msg.senderRole === 'customer' && !msg.isDemo;
                  const isAgentReply = msg.senderRole === 'agent';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isSelfOutgoing ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        <span className="text-[10px] font-bold text-slate-400">
                          {isSelfOutgoing ? 'You' : msg.senderName}
                        </span>
                        {isAgentReply && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Agent
                          </span>
                        )}
                      </div>

                      <div
                        className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 shadow-lg space-y-2 ${
                          isSelfOutgoing
                            ? 'bg-blue-600 text-white rounded-br-sm'
                            : isAgentReply
                            ? 'bg-slate-900 border border-emerald-500/25 text-slate-100 rounded-bl-sm'
                            : 'bg-slate-900/80 border border-slate-800 text-slate-100 rounded-bl-sm'
                        }`}
                      >
                        {/* Uploaded Screenshots / Images inside Bubble */}
                        {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                          <div
                            className={`grid gap-2 ${
                              msg.attachments.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            {msg.attachments.map((att) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => setLightboxImage(att)}
                                className="group relative rounded-xl overflow-hidden border border-white/15 bg-slate-950/60 cursor-pointer text-left"
                              >
                                <img
                                  src={att.url}
                                  alt={att.name}
                                  loading="lazy"
                                  className="w-full max-h-64 object-cover group-hover:opacity-90 transition-opacity"
                                />
                                <span className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-950/75 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {msg.body && (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                            {msg.body}
                          </p>
                        )}

                        <div
                          className={`flex items-center justify-end gap-1 text-[10px] ${
                            isSelfOutgoing ? 'text-blue-100/80' : 'text-slate-400'
                          }`}
                        >
                          <span>{formatChatTime(msg.createdAt)}</span>
                          {isSelfOutgoing && (
                            <span title={`Status: ${msg.deliveryStatus}`} className="inline-flex items-center">
                              {msg.deliveryStatus === 'sending' && <Clock className="w-3 h-3" />}
                              {msg.deliveryStatus === 'sent' && <Check className="w-3.5 h-3.5" />}
                              {msg.deliveryStatus === 'delivered' && <CheckCheck className="w-3.5 h-3.5" />}
                              {msg.deliveryStatus === 'read' && (
                                <CheckCheck className="w-3.5 h-3.5 text-emerald-300" />
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Typing Indicator Bubble */}
                {activeTypingText && (
                  <div className="flex items-start">
                    <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-slate-900 border border-slate-800 flex items-center gap-2 shadow">
                      <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce [animation-delay:-0.3s]" />
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce [animation-delay:-0.15s]" />
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-300">{activeTypingText}</span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* COMPOSER AREA */}
              <div className="bg-slate-900 border-t border-slate-800 p-3 sm:p-4 shrink-0 space-y-2.5">
                {uploadError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{uploadError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUploadError(null)}
                      className="text-rose-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Image Preview Strip Before Sending (Multiple Screenshot Support) */}
                {pendingImages.length > 0 && (
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {pendingImages.map((img) => (
                      <div
                        key={img.id}
                        className="relative shrink-0 w-20 h-20 rounded-xl overflow-hidden border border-slate-700 bg-slate-950 group"
                      >
                        <img
                          src={img.previewUrl}
                          alt={img.name}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removePendingImage(img.id)}
                          aria-label={`Remove ${img.name}`}
                          className="absolute top-1 right-1 p-1 rounded-full bg-slate-950/85 hover:bg-rose-600 text-white cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <span className="absolute bottom-0 inset-x-0 bg-slate-950/75 text-[9px] text-slate-200 px-1 py-0.5 truncate">
                          {formatBytes(img.sizeBytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Emoji Picker Popover */}
                {showEmojiPicker && (
                  <div className="p-2.5 rounded-2xl bg-slate-950 border border-slate-800 grid grid-cols-8 sm:grid-cols-12 gap-1.5 shadow-xl">
                    {QUICK_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          handleDraftChange(`${draftText}${emoji}`);
                          setShowEmojiPicker(false);
                        }}
                        className="h-9 rounded-lg hover:bg-slate-800 text-lg flex items-center justify-center transition-colors cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                {DEMO_CHAT_ENABLED ? (
                  <div className="flex items-center gap-2.5">
                    <div className="flex-1 min-w-0 px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-slate-200 font-medium truncate select-none">
                      {userPresetReferralBody}
                    </div>
                    <button
                      type="button"
                      onClick={handleSendPresetReferralMessage}
                      disabled={cooldownRemainingSec > 0}
                      aria-label={
                        cooldownRemainingSec > 0
                          ? `Wait ${formatCooldownTimer(cooldownRemainingSec)} before sending again`
                          : 'Send refer code message'
                      }
                      className="px-4 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-300 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-lg shadow-blue-600/25 disabled:shadow-none transition-all cursor-pointer disabled:cursor-not-allowed shrink-0 active:scale-95 tabular-nums"
                    >
                      {cooldownRemainingSec > 0 ? (
                        <>
                          <Clock className="w-4 h-4 text-amber-400" />
                          <span>{formatCooldownTimer(cooldownRemainingSec)}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>Send</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : !CUSTOMER_MESSAGING_ALLOWED ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-slate-400 text-xs sm:text-sm font-semibold select-none">
                    <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Not allowed to message now</span>
                  </div>
                ) : (
                  <form onSubmit={handleSendMessage} className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleSelectImages}
                      className="hidden"
                    />

                    {/* Emoji Toggle */}
                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker((v) => !v)}
                      title="Add emoji"
                      aria-label="Add emoji"
                      className={`p-3 rounded-2xl border transition-colors cursor-pointer shrink-0 ${
                        showEmojiPicker
                          ? 'bg-blue-600/20 border-blue-500/50 text-blue-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Smile className="w-5 h-5" />
                    </button>

                    {/* Screenshot / Photo Upload Button */}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Upload screenshot or photo (JPG, PNG, WEBP)"
                      aria-label="Upload screenshot or photo"
                      className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-emerald-300 hover:border-emerald-500/40 transition-colors cursor-pointer shrink-0"
                    >
                      <ImagePlus className="w-5 h-5" />
                    </button>

                    {/* Message Textarea */}
                    <textarea
                      rows={1}
                      value={draftText}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder={
                        pendingImages.length > 0
                          ? 'Describe your issue with the screenshot...'
                          : 'Type your message or attach a screenshot...'
                      }
                      className="flex-1 resize-none max-h-32 px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 focus:border-blue-500 focus:outline-none text-sm text-white placeholder-slate-500"
                    />

                    {/* Send Button */}
                    <button
                      type="submit"
                      disabled={isSending || (!draftText.trim() && pendingImages.length === 0)}
                      aria-label="Send message"
                      className="p-3 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer shrink-0 active:scale-95"
                    >
                      {isSending ? (
                        <RefreshCw className="w-5 h-5 animate-spin" />
                      ) : (
                        <Send className="w-5 h-5" />
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. FULL-SIZE IMAGE LIGHTBOX VIEWER */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[140] bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between gap-3 mb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{lightboxImage.name}</p>
              <p className="text-xs text-slate-400">
                {lightboxImage.mimeType} • {formatBytes(lightboxImage.sizeBytes)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={lightboxImage.url}
                download={lightboxImage.name}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </a>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-rose-600 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-2xl border border-slate-800 shadow-2xl object-contain"
          />
        </div>
      )}
    </>
  );
};
