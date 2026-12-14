import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  ChatAgentProfile,
  ChatAttachment,
  ChatConversation,
  ChatMessage
} from '../types/liveChat';

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'razypay-live-chat')
  : path.join(process.cwd(), 'data');
const CHAT_DB_FILE = path.join(DATA_DIR, 'live-chat-db.json');
const CHAT_DB_TMP = path.join(DATA_DIR, 'live-chat-db.json.tmp');
const CHAT_UPLOAD_DIR = path.join(DATA_DIR, 'chat-uploads');

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB full quality screenshots
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

// Runtime HMAC signing key for guest chat tokens (uses env secret or ephemeral random key)
const GUEST_SIGNING_SECRET =
  process.env.CHAT_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface LiveChatDatabase {
  agents: ChatAgentProfile[];
  supportOnline: boolean;
  conversations: Record<string, ChatConversation>;
  customerKeyToConvId: Record<string, string>;
  messagesByConv: Record<string, ChatMessage[]>;
}

const DEFAULT_AGENTS: ChatAgentProfile[] = [
  {
    id: 'agent_priya',
    name: 'DMAPAY Support Desk',
    roleTitle: 'Senior Support Specialist',
    avatarInitials: 'DM',
    avatarColor: '#1689DC',
    isOnline: false,
    lastSeenAt: new Date().toISOString()
  },
  {
    id: 'agent_rohan',
    name: 'DMAPAY Payments Desk',
    roleTitle: 'UPI & Settlement Specialist',
    avatarInitials: 'DP',
    avatarColor: '#087ACB',
    isOnline: false,
    lastSeenAt: new Date().toISOString()
  },
  {
    id: 'agent_ananya',
    name: 'DMAPAY Security Desk',
    roleTitle: 'Account & Verification Specialist',
    avatarInitials: 'DS',
    avatarColor: '#172033',
    isOnline: false,
    lastSeenAt: new Date().toISOString()
  }
];

function ensureDirs(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(CHAT_UPLOAD_DIR)) fs.mkdirSync(CHAT_UPLOAD_DIR, { recursive: true });
  } catch (err) {
    console.warn('[LiveChatStore] Directory setup warning:', err);
  }
}

function detectImageMimeFromBytes(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

class LiveChatStore {
  private db: LiveChatDatabase;

  constructor() {
    ensureDirs();
    this.db = this.load();
  }

  private load(): LiveChatDatabase {
    try {
      if (fs.existsSync(CHAT_DB_FILE)) {
        const raw = fs.readFileSync(CHAT_DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          let migrated = false;
          const loadedAgents: ChatAgentProfile[] =
            Array.isArray(parsed.agents) && parsed.agents.length > 0
              ? parsed.agents.map((a: ChatAgentProfile) => {
                  if (a.id === 'agent_priya' || a.name === 'Priya Sharma' || a.name === 'RAZY PAY Agent Support') {
                    if (a.name !== 'DMAPAY Support Desk' || a.avatarInitials !== 'DM') {
                      migrated = true;
                    }
                    return { ...a, name: 'DMAPAY Support Desk', avatarInitials: 'DM', avatarColor: '#1689DC' };
                  }
                  return a;
                })
              : DEFAULT_AGENTS;

          const conversations: Record<string, ChatConversation> = parsed.conversations || {};
          for (const conv of Object.values(conversations)) {
            if (
              conv &&
              (conv.assignedAgentId === 'agent_priya' ||
                conv.assignedAgentName === 'Priya Sharma' ||
                conv.assignedAgentName === 'RAZY PAY Agent Support')
            ) {
              if (conv.assignedAgentName !== 'DMAPAY Support Desk') {
                conv.assignedAgentName = 'DMAPAY Support Desk';
                migrated = true;
              }
            }
          }

          const messagesByConv: Record<string, ChatMessage[]> = parsed.messagesByConv || {};
          for (const convId of Object.keys(messagesByConv)) {
            const list = messagesByConv[convId];
            if (!Array.isArray(list)) continue;
            const filtered = list.filter((msg) => {
              if (
                msg.senderRole === 'system' &&
                typeof msg.body === 'string' &&
                msg.body.includes('Connected to 24/7 Live Human Support')
              ) {
                migrated = true;
                return false;
              }
              return true;
            });
            for (const msg of filtered) {
              if (msg.senderName === 'Priya Sharma' || msg.senderName === 'RAZY PAY Agent Support') {
                msg.senderName = 'DMAPAY Support Desk';
                migrated = true;
              }
              if (typeof msg.body === 'string' && (msg.body.includes('Priya Sharma') || msg.body.includes('RAZY PAY'))) {
                msg.body = msg.body
                  .replace(/Priya Sharma/g, 'DMAPAY Support Desk')
                  .replace(/RAZY PAY Agent Support/g, 'DMAPAY Support Desk')
                  .replace(/RAZY PAY/g, 'DMAPAY');
                migrated = true;
              }
            }
            messagesByConv[convId] = filtered;
          }

          const loaded: LiveChatDatabase = {
            agents: loadedAgents,
            supportOnline: typeof parsed.supportOnline === 'boolean' ? parsed.supportOnline : true,
            conversations,
            customerKeyToConvId: parsed.customerKeyToConvId || {},
            messagesByConv
          };
          if (migrated) {
            this.save(loaded);
          }
          return loaded;
        }
      }
    } catch (err) {
      console.warn('[LiveChatStore] Failed loading chat DB, initializing fresh store:', err);
    }

    const fresh: LiveChatDatabase = {
      agents: DEFAULT_AGENTS.map((a) => ({ ...a })),
      supportOnline: true,
      conversations: {},
      customerKeyToConvId: {},
      messagesByConv: {}
    };
    this.save(fresh);
    return fresh;
  }

  private save(target: LiveChatDatabase = this.db): void {
    try {
      ensureDirs();
      const serialized = JSON.stringify(target, null, 2);
      fs.writeFileSync(CHAT_DB_TMP, serialized, 'utf-8');
      fs.renameSync(CHAT_DB_TMP, CHAT_DB_FILE);
    } catch (err) {
      console.error('[LiveChatStore] Failed saving chat DB:', err);
    }
  }

  // Signed guest chat tokens so visitors on public pages keep persistent chat history securely
  public createGuestToken(guestId?: string): { guestId: string; token: string } {
    const id = guestId && /^gst_[a-f0-9]{16}$/.test(guestId)
      ? guestId
      : `gst_${crypto.randomBytes(8).toString('hex')}`;
    const sig = crypto
      .createHmac('sha256', GUEST_SIGNING_SECRET)
      .update(id)
      .digest('base64url');
    return { guestId: id, token: `${id}.${sig}` };
  }

  public verifyGuestToken(token: string | undefined): string | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [id, sig] = parts;
    if (!/^gst_[a-f0-9]{16}$/.test(id) || !sig) return null;
    const expected = crypto
      .createHmac('sha256', GUEST_SIGNING_SECRET)
      .update(id)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return null;
    return crypto.timingSafeEqual(a, b) ? id : null;
  }

  public getAgents(): ChatAgentProfile[] {
    return this.db.agents;
  }

  public isSupportOnline(): boolean {
    return this.db.supportOnline && this.db.agents.some((a) => a.isOnline);
  }

  public setSupportOnline(isOnline: boolean, agentId?: string): {
    supportOnline: boolean;
    agents: ChatAgentProfile[];
  } {
    const now = new Date().toISOString();
    if (agentId) {
      const target = this.db.agents.find((a) => a.id === agentId);
      if (target) {
        target.isOnline = isOnline;
        target.lastSeenAt = now;
      }
      this.db.supportOnline = this.db.agents.some((a) => a.isOnline);
    } else {
      this.db.supportOnline = isOnline;
      for (const a of this.db.agents) {
        a.isOnline = isOnline;
        a.lastSeenAt = now;
      }
    }
    this.save();
    return {
      supportOnline: this.isSupportOnline(),
      agents: this.db.agents
    };
  }

  public getOrCreateConversation(params: {
    customerKey: string;
    customerUserId?: string;
    customerName: string;
    customerMobile?: string;
  }): { conversation: ChatConversation; messages: ChatMessage[]; isNew: boolean } {
    const existingId = this.db.customerKeyToConvId[params.customerKey];
    if (existingId && this.db.conversations[existingId]) {
      const conv = this.db.conversations[existingId];
      // Keep profile metadata fresh if user later logged in or updated name
      let dirty = false;
      if (params.customerUserId && conv.customerUserId !== params.customerUserId) {
        conv.customerUserId = params.customerUserId;
        dirty = true;
      }
      if (params.customerName && params.customerName !== 'Website Visitor' && conv.customerName !== params.customerName) {
        conv.customerName = params.customerName;
        dirty = true;
      }
      if (params.customerMobile && conv.customerMobile !== params.customerMobile) {
        conv.customerMobile = params.customerMobile;
        dirty = true;
      }
      if (dirty) {
        conv.updatedAt = new Date().toISOString();
        this.save();
      }
      return {
        conversation: conv,
        messages: this.db.messagesByConv[existingId] || [],
        isNew: false
      };
    }

    const now = new Date().toISOString();
    const convId = `conv_${crypto.randomBytes(8).toString('hex')}`;
    const defaultAgent = this.db.agents.find((a) => a.isOnline) || this.db.agents[0];

    const conv: ChatConversation = {
      id: convId,
      customerKey: params.customerKey,
      customerUserId: params.customerUserId,
      customerName: params.customerName || 'Website Visitor',
      customerMobile: params.customerMobile,
      status: 'open',
      assignedAgentId: defaultAgent.id,
      assignedAgentName: defaultAgent.name,
      unreadForAgent: 0,
      unreadForCustomer: 0,
      lastMessagePreview: 'Conversation started',
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now
    };

    this.db.conversations[convId] = conv;
    this.db.customerKeyToConvId[params.customerKey] = convId;
    this.db.messagesByConv[convId] = [];
    this.save();

    return {
      conversation: conv,
      messages: [],
      isNew: true
    };
  }

  public getConversation(conversationId: string): ChatConversation | null {
    return this.db.conversations[conversationId] || null;
  }

  public getMessages(conversationId: string): ChatMessage[] {
    return this.db.messagesByConv[conversationId] || [];
  }

  public listConversations(onlineKeys: Set<string>): ChatConversation[] {
    return Object.values(this.db.conversations)
      .map((c) => ({
        ...c,
        isCustomerOnline: onlineKeys.has(c.customerKey)
      }))
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
  }

  public addMessage(params: {
    conversationId: string;
    senderRole: 'customer' | 'agent' | 'system';
    senderName: string;
    body: string;
    attachments?: ChatAttachment[];
    clientMessageId?: string;
  }): { message: ChatMessage; conversation: ChatConversation } {
    const conv = this.db.conversations[params.conversationId];
    if (!conv) {
      throw new Error('Conversation not found');
    }

    const cleanBody = String(params.body || '').trim().slice(0, 4000);
    const safeAttachments = Array.isArray(params.attachments) ? params.attachments.slice(0, 6) : [];

    if (!cleanBody && safeAttachments.length === 0) {
      throw new Error('Message text or at least one image attachment is required.');
    }

    const existingList = this.db.messagesByConv[params.conversationId] || [];
    if (params.clientMessageId) {
      const duplicate = existingList.find((m) => m.id === params.clientMessageId);
      if (duplicate) {
        return { message: duplicate, conversation: conv };
      }
    }

    const now = new Date().toISOString();
    const message: ChatMessage = {
      id: params.clientMessageId && /^msg_[a-zA-Z0-9_-]{6,48}$/.test(params.clientMessageId)
        ? params.clientMessageId
        : `msg_${crypto.randomBytes(8).toString('hex')}`,
      conversationId: params.conversationId,
      senderRole: params.senderRole,
      senderName: String(params.senderName || (params.senderRole === 'agent' ? conv.assignedAgentName : conv.customerName)).slice(0, 80),
      body: cleanBody,
      attachments: safeAttachments,
      deliveryStatus: 'delivered',
      createdAt: now
    };

    existingList.push(message);
    // Keep last 500 messages per conversation for smooth performance
    if (existingList.length > 500) {
      existingList.splice(0, existingList.length - 500);
    }
    this.db.messagesByConv[params.conversationId] = existingList;

    const preview =
      cleanBody ||
      (safeAttachments.length === 1
        ? '📷 Screenshot attachment'
        : `📷 ${safeAttachments.length} screenshots attached`);

    conv.lastMessagePreview = preview.slice(0, 120);
    conv.lastMessageAt = now;
    conv.updatedAt = now;

    if (params.senderRole === 'customer') {
      conv.unreadForAgent = (conv.unreadForAgent || 0) + 1;
      // Re-open resolved ticket if customer sends a new follow-up message
      if (conv.status === 'resolved') {
        conv.status = 'open';
      }
    } else if (params.senderRole === 'agent') {
      conv.unreadForCustomer = (conv.unreadForCustomer || 0) + 1;
    }

    this.save();
    return { message, conversation: conv };
  }

  public markConversationRead(
    conversationId: string,
    readerRole: 'customer' | 'agent'
  ): { conversation: ChatConversation; updatedIds: string[] } | null {
    const conv = this.db.conversations[conversationId];
    if (!conv) return null;

    const msgs = this.db.messagesByConv[conversationId] || [];
    const targetSender = readerRole === 'agent' ? 'customer' : 'agent';
    const updatedIds: string[] = [];

    for (const m of msgs) {
      if (m.senderRole === targetSender && m.deliveryStatus !== 'read') {
        m.deliveryStatus = 'read';
        updatedIds.push(m.id);
      }
    }

    if (readerRole === 'agent') {
      conv.unreadForAgent = 0;
    } else {
      conv.unreadForCustomer = 0;
    }
    conv.updatedAt = new Date().toISOString();
    this.save();
    return { conversation: conv, updatedIds };
  }

  public assignConversation(conversationId: string, agentId: string): ChatConversation {
    const conv = this.db.conversations[conversationId];
    if (!conv) throw new Error('Conversation not found');
    const agent = this.db.agents.find((a) => a.id === agentId);
    if (!agent) throw new Error('Agent not found');

    conv.assignedAgentId = agent.id;
    conv.assignedAgentName = agent.name;
    conv.updatedAt = new Date().toISOString();
    this.save();
    return conv;
  }

  public updateConversationStatus(
    conversationId: string,
    status: 'open' | 'resolved',
    actorName?: string
  ): { conversation: ChatConversation; systemMessage: ChatMessage } {
    const conv = this.db.conversations[conversationId];
    if (!conv) throw new Error('Conversation not found');

    conv.status = status;
    conv.updatedAt = new Date().toISOString();

    const now = new Date().toISOString();
    const systemMessage: ChatMessage = {
      id: `msg_${crypto.randomBytes(8).toString('hex')}`,
      conversationId,
      senderRole: 'system',
      senderName: 'Support Desk',
      body:
        status === 'resolved'
          ? `Conversation marked as Resolved by ${actorName || conv.assignedAgentName}. Reply anytime to reopen.`
          : `Conversation reopened by ${actorName || conv.assignedAgentName}.`,
      attachments: [],
      deliveryStatus: 'read',
      createdAt: now
    };

    const msgs = this.db.messagesByConv[conversationId] || [];
    msgs.push(systemMessage);
    this.db.messagesByConv[conversationId] = msgs;
    conv.lastMessageAt = now;
    this.save();

    return { conversation: conv, systemMessage };
  }

  public saveUploadedImage(params: {
    dataBase64: string;
    originalName: string;
    claimedMimeType?: string;
  }): ChatAttachment {
    const raw = String(params.dataBase64 || '').trim();
    const stripped = raw.includes(',') ? raw.split(',')[1] : raw;
    if (!stripped) {
      throw new Error('Image payload is empty.');
    }

    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0) {
      throw new Error('Invalid image encoding.');
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new Error('Image exceeds maximum 10 MB size limit.');
    }

    const detectedMime = detectImageMimeFromBytes(buffer);
    if (!detectedMime || !ALLOWED_MIME_TO_EXT[detectedMime]) {
      throw new Error('Only JPG, JPEG, PNG, and WEBP image files are supported.');
    }

    ensureDirs();
    const id = `att_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const ext = ALLOWED_MIME_TO_EXT[detectedMime];
    const safeFilename = `${id}${ext}`;
    const resolvedPath = path.resolve(CHAT_UPLOAD_DIR, safeFilename);
    const baseDir = path.resolve(CHAT_UPLOAD_DIR);
    if (!resolvedPath.startsWith(baseDir + path.sep)) {
      throw new Error('Invalid file storage path.');
    }

    fs.writeFileSync(resolvedPath, buffer);

    const cleanOriginalName = String(params.originalName || `screenshot${ext}`)
      .replace(/[^a-zA-Z0-9._ -]/g, '_')
      .slice(0, 80);

    return {
      id,
      url: `/api/chat/uploads/${encodeURIComponent(safeFilename)}`,
      name: cleanOriginalName,
      mimeType: detectedMime,
      sizeBytes: buffer.length
    };
  }

  public resolveUploadFilePath(filename: string): { filePath: string; mimeType: string } | null {
    if (!filename || !/^att_[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
      return null;
    }
    const baseDir = path.resolve(CHAT_UPLOAD_DIR);
    const resolvedPath = path.resolve(baseDir, filename);
    if (!resolvedPath.startsWith(baseDir + path.sep)) {
      return null;
    }
    if (!fs.existsSync(resolvedPath)) {
      return null;
    }
    const ext = path.extname(filename).toLowerCase();
    const mimeType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return { filePath: resolvedPath, mimeType };
  }

  public migrateCustomerUserIds(idMap: Record<string, string>): boolean {
    if (!idMap || Object.keys(idMap).length === 0) return false;
    let changed = false;

    for (const [oldId, newId] of Object.entries(idMap)) {
      if (!oldId || !newId || oldId === newId) continue;
      const oldKey = `usr:${oldId}`;
      const newKey = `usr:${newId}`;
      if (this.db.customerKeyToConvId[oldKey]) {
        const convId = this.db.customerKeyToConvId[oldKey];
        if (!this.db.customerKeyToConvId[newKey]) {
          this.db.customerKeyToConvId[newKey] = convId;
        }
        delete this.db.customerKeyToConvId[oldKey];
        changed = true;
      }
    }

    for (const conv of Object.values(this.db.conversations || {})) {
      if (!conv) continue;
      if (conv.customerUserId && idMap[conv.customerUserId]) {
        const newId = idMap[conv.customerUserId];
        conv.customerUserId = newId;
        conv.customerKey = `usr:${newId}`;
        changed = true;
      } else if (conv.customerKey?.startsWith('usr:')) {
        const rawUid = conv.customerKey.slice(4);
        if (idMap[rawUid]) {
          conv.customerUserId = idMap[rawUid];
          conv.customerKey = `usr:${idMap[rawUid]}`;
          changed = true;
        }
      }
    }

    if (changed) {
      this.save();
    }
    return changed;
  }
}

export const liveChatStore = new LiveChatStore();
