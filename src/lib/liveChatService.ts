import { isSupabaseConfigured, supabase } from './supabase';
import { rushApi } from '../utils/rushApi';
import type {
  ChatAgentProfile,
  ChatAttachment,
  ChatConversation,
  ChatMessage,
  LiveChatSessionBootstrap
} from '../types/liveChat';

const GUEST_TOKEN_KEY = 'razypay_chat_guest_token';
const CHAT_HISTORY_CACHE_KEY = 'razypay_live_chat_cache_v1';
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB full quality

export function getActiveChatBackend(): 'supabase' | 'websocket' {
  return isSupabaseConfigured() && supabase ? 'supabase' : 'websocket';
}

export function getStoredGuestToken(): string | null {
  try {
    return localStorage.getItem(GUEST_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredGuestToken(token: string | undefined): void {
  if (!token) return;
  try {
    localStorage.setItem(GUEST_TOKEN_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function readCachedChatHistory(): {
  conversation: ChatConversation | null;
  messages: ChatMessage[];
} {
  try {
    const raw = localStorage.getItem(CHAT_HISTORY_CACHE_KEY);
    if (!raw) return { conversation: null, messages: [] };
    const parsed = JSON.parse(raw);
    return {
      conversation: parsed?.conversation || null,
      messages: Array.isArray(parsed?.messages) ? parsed.messages : []
    };
  } catch {
    return { conversation: null, messages: [] };
  }
}

export function writeCachedChatHistory(
  conversation: ChatConversation | null,
  messages: ChatMessage[]
): void {
  if (!conversation) return;
  try {
    localStorage.setItem(
      CHAT_HISTORY_CACHE_KEY,
      JSON.stringify({
        conversation,
        messages: messages.slice(-150)
      })
    );
  } catch {
    // ignore quota errors
  }
}

export function validateChatImageFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  const normalized = mime === 'image/jpg' ? 'image/jpeg' : mime;
  if (!ALLOWED_MIME_TYPES.has(normalized)) {
    return `Unsupported format (${file.name}). Please upload JPG, JPEG, PNG, or WEBP.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `${file.name} is larger than 10 MB. Please choose a smaller image.`;
  }
  return null;
}

function fileToBase64DataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function buildCustomerHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest'
  };
  const rushToken = rushApi.getToken();
  if (rushToken) {
    headers['Authorization'] = `Bearer ${rushToken}`;
  }
  const guestToken = getStoredGuestToken();
  if (guestToken) {
    headers['X-Chat-Guest-Token'] = guestToken;
  }
  return headers;
}

function buildAdminHeaders(adminToken: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    Authorization: `Bearer ${adminToken}`
  };
}

function buildWsUrl(params: Record<string, string>): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const qs = new URLSearchParams(params).toString();
  return `${protocol}//${window.location.host}/ws/chat?${qs}`;
}

export function generateClientMessageId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

// ============================================================================
// CUSTOMER LIVE CHAT API (Supabase Storage/Realtime when configured, else Live WebSocket/Express)
// ============================================================================
export const liveChatClient = {
  async bootstrapSession(customerName?: string): Promise<LiveChatSessionBootstrap> {
    // If Supabase credentials are configured, ensure anonymous/user auth session is active
    if (getActiveChatBackend() === 'supabase' && supabase) {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData?.session) {
          await supabase.auth.signInAnonymously().catch(() => {});
        }
      } catch {
        // fallback gracefully if anonymous sign-in is disabled in Supabase dashboard
      }
    }

    const res = await fetch('/api/chat/session', {
      method: 'POST',
      credentials: 'include',
      headers: buildCustomerHeaders(),
      body: JSON.stringify({
        guestToken: getStoredGuestToken() || undefined,
        customerName
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Unable to connect to live support.');
    }
    if (data.guestToken) {
      setStoredGuestToken(data.guestToken);
    }
    writeCachedChatHistory(data.conversation, data.messages || []);
    return {
      backendMode: getActiveChatBackend(),
      guestToken: data.guestToken,
      conversation: data.conversation,
      messages: data.messages || [],
      agents: data.agents || [],
      supportOnline: Boolean(data.supportOnline)
    };
  },

  async uploadImage(file: File): Promise<ChatAttachment> {
    const err = validateChatImageFile(file);
    if (err) throw new Error(err);

    // Use Supabase Storage bucket 'chat-attachments' when Supabase is configured
    if (getActiveChatBackend() === 'supabase' && supabase) {
      try {
        const ext =
          file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const objectPath = `customer/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('chat-attachments')
          .upload(objectPath, file, {
            contentType: file.type === 'image/jpg' ? 'image/jpeg' : file.type,
            upsert: false
          });
        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage
            .from('chat-attachments')
            .getPublicUrl(objectPath);
          if (publicUrlData?.publicUrl) {
            return {
              id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              url: publicUrlData.publicUrl,
              name: file.name,
              mimeType: (file.type === 'image/jpg' ? 'image/jpeg' : file.type) as ChatAttachment['mimeType'],
              sizeBytes: file.size
            };
          }
        }
      } catch {
        // fall through to Express disk storage
      }
    }

    const dataBase64 = await fileToBase64DataUrl(file);
    const res = await fetch('/api/chat/upload', {
      method: 'POST',
      credentials: 'include',
      headers: buildCustomerHeaders(),
      body: JSON.stringify({
        dataBase64,
        fileName: file.name,
        mimeType: file.type
      })
    });
    const data = await res.json();
    if (!res.ok || !data.attachment) {
      throw new Error(data?.error || 'Failed to upload screenshot');
    }
    return data.attachment as ChatAttachment;
  },

  async sendMessage(params: {
    body: string;
    attachments?: ChatAttachment[];
    clientMessageId?: string;
  }): Promise<{ message: ChatMessage; conversation: ChatConversation }> {
    const res = await fetch('/api/chat/messages', {
      method: 'POST',
      credentials: 'include',
      headers: buildCustomerHeaders(),
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Failed to send message');
    }
    return { message: data.message, conversation: data.conversation };
  },

  async markRead(): Promise<void> {
    await fetch('/api/chat/read', {
      method: 'POST',
      credentials: 'include',
      headers: buildCustomerHeaders(),
      body: JSON.stringify({})
    }).catch(() => {});
  },

  connectCustomerSocket(handlers: {
    onConnectionChange: (state: 'connected' | 'reconnecting' | 'offline') => void;
    onInit: (payload: {
      conversation: ChatConversation;
      messages: ChatMessage[];
      agents: ChatAgentProfile[];
      supportOnline: boolean;
    }) => void;
    onMessageCreated: (payload: { message: ChatMessage; conversation: ChatConversation }) => void;
    onMessagesRead: (payload: { conversationId: string; readerRole: 'customer' | 'agent'; updatedIds: string[]; conversation: ChatConversation }) => void;
    onConversationUpdated: (payload: { conversation: ChatConversation }) => void;
    onTyping: (payload: { senderRole: 'agent' | 'customer'; senderName: string; isTyping: boolean }) => void;
    onAgentStatus: (payload: { supportOnline: boolean; agents: ChatAgentProfile[] }) => void;
  }): { sendTyping: (isTyping: boolean) => void; disconnect: () => void } {
    let ws: WebSocket | null = null;
    let closedByCaller = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByCaller) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        handlers.onConnectionChange('offline');
        return;
      }

      const params: Record<string, string> = { role: 'customer' };
      const rushToken = rushApi.getToken();
      const guestToken = getStoredGuestToken();
      if (rushToken) params.token = rushToken;
      if (guestToken) params.guestToken = guestToken;

      try {
        ws = new WebSocket(buildWsUrl(params));
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        handlers.onConnectionChange('connected');
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data));
          switch (parsed?.event) {
            case 'init':
              handlers.onInit(parsed.payload);
              break;
            case 'message:created':
              handlers.onMessageCreated(parsed.payload);
              break;
            case 'messages:read':
              handlers.onMessagesRead(parsed.payload);
              break;
            case 'conversation:updated':
              handlers.onConversationUpdated(parsed.payload);
              break;
            case 'typing':
              handlers.onTyping(parsed.payload);
              break;
            case 'agent:status':
            case 'support:status':
              handlers.onAgentStatus(parsed.payload);
              break;
            default:
              break;
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (closedByCaller) return;
        handlers.onConnectionChange(
          typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'reconnecting'
        );
        scheduleReconnect();
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    const scheduleReconnect = () => {
      if (closedByCaller || reconnectTimer) return;
      const delayMs = Math.min(12_000, 1000 * Math.pow(1.6, attempt++));
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delayMs);
    };

    const handleOnline = () => {
      attempt = 0;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        connect();
      }
    };
    const handleOffline = () => {
      handlers.onConnectionChange('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return {
      sendTyping: (isTyping: boolean) => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ event: 'typing', payload: { isTyping } }));
          } catch {
            // ignore
          }
        }
      },
      disconnect: () => {
        closedByCaller = true;
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        try {
          ws?.close();
        } catch {
          // ignore
        }
      }
    };
  }
};

// ============================================================================
// HUMAN AGENT / ADMIN LIVE CHAT API
// ============================================================================
export const adminChatClient = {
  async getOverview(adminToken: string): Promise<{
    conversations: ChatConversation[];
    agents: ChatAgentProfile[];
    supportOnline: boolean;
    onlineCustomersCount: number;
    totalUnread: number;
  }> {
    const res = await fetch('/api/admin/chat/overview', {
      credentials: 'include',
      headers: buildAdminHeaders(adminToken)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to fetch live chats');
    return data;
  },

  async getMessages(
    adminToken: string,
    conversationId: string
  ): Promise<{ conversation: ChatConversation; messages: ChatMessage[] }> {
    const res = await fetch(`/api/admin/chat/conversations/${encodeURIComponent(conversationId)}/messages`, {
      credentials: 'include',
      headers: buildAdminHeaders(adminToken)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load conversation');
    return data;
  },

  async sendReply(
    adminToken: string,
    conversationId: string,
    params: { body: string; attachments?: ChatAttachment[]; agentName: string; clientMessageId?: string }
  ): Promise<{ message: ChatMessage; conversation: ChatConversation }> {
    const res = await fetch(`/api/admin/chat/conversations/${encodeURIComponent(conversationId)}/reply`, {
      method: 'POST',
      credentials: 'include',
      headers: buildAdminHeaders(adminToken),
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to send reply');
    return data;
  },

  async markRead(adminToken: string, conversationId: string): Promise<{ conversation: ChatConversation }> {
    const res = await fetch(`/api/admin/chat/conversations/${encodeURIComponent(conversationId)}/read`, {
      method: 'POST',
      credentials: 'include',
      headers: buildAdminHeaders(adminToken),
      body: JSON.stringify({})
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to mark read');
    return data;
  },

  async assignConversation(
    adminToken: string,
    conversationId: string,
    agentId: string
  ): Promise<{ conversation: ChatConversation }> {
    const res = await fetch(`/api/admin/chat/conversations/${encodeURIComponent(conversationId)}/assign`, {
      method: 'PUT',
      credentials: 'include',
      headers: buildAdminHeaders(adminToken),
      body: JSON.stringify({ agentId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to assign conversation');
    return data;
  },

  async updateStatus(
    adminToken: string,
    conversationId: string,
    status: 'open' | 'resolved',
    agentName: string
  ): Promise<{ conversation: ChatConversation; systemMessage: ChatMessage }> {
    const res = await fetch(`/api/admin/chat/conversations/${encodeURIComponent(conversationId)}/status`, {
      method: 'PUT',
      credentials: 'include',
      headers: buildAdminHeaders(adminToken),
      body: JSON.stringify({ status, agentName })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to update status');
    return data;
  },

  async setAgentOnlineStatus(
    adminToken: string,
    isOnline: boolean,
    agentId?: string
  ): Promise<{ supportOnline: boolean; agents: ChatAgentProfile[] }> {
    const res = await fetch('/api/admin/chat/agent-status', {
      method: 'POST',
      credentials: 'include',
      headers: buildAdminHeaders(adminToken),
      body: JSON.stringify({ isOnline, agentId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to update agent status');
    return data;
  },

  async uploadImage(adminToken: string, file: File): Promise<ChatAttachment> {
    const err = validateChatImageFile(file);
    if (err) throw new Error(err);

    if (getActiveChatBackend() === 'supabase' && supabase) {
      try {
        const ext =
          file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const objectPath = `agent/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('chat-attachments')
          .upload(objectPath, file, {
            contentType: file.type === 'image/jpg' ? 'image/jpeg' : file.type,
            upsert: false
          });
        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage
            .from('chat-attachments')
            .getPublicUrl(objectPath);
          if (publicUrlData?.publicUrl) {
            return {
              id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              url: publicUrlData.publicUrl,
              name: file.name,
              mimeType: (file.type === 'image/jpg' ? 'image/jpeg' : file.type) as ChatAttachment['mimeType'],
              sizeBytes: file.size
            };
          }
        }
      } catch {
        // fall back to Express upload
      }
    }

    const dataBase64 = await fileToBase64DataUrl(file);
    const res = await fetch('/api/admin/chat/upload', {
      method: 'POST',
      credentials: 'include',
      headers: buildAdminHeaders(adminToken),
      body: JSON.stringify({
        dataBase64,
        fileName: file.name,
        mimeType: file.type
      })
    });
    const data = await res.json();
    if (!res.ok || !data.attachment) {
      throw new Error(data?.error || 'Failed to upload image');
    }
    return data.attachment as ChatAttachment;
  },

  connectAgentSocket(
    adminToken: string,
    agentName: string,
    handlers: {
      onConnectionChange: (state: 'connected' | 'reconnecting' | 'offline') => void;
      onInit: (payload: {
        conversations: ChatConversation[];
        agents: ChatAgentProfile[];
        supportOnline: boolean;
        onlineCustomerKeys: string[];
      }) => void;
      onMessageCreated: (payload: { message: ChatMessage; conversation: ChatConversation }) => void;
      onMessagesRead: (payload: { conversationId: string; readerRole: 'customer' | 'agent'; updatedIds: string[]; conversation: ChatConversation }) => void;
      onConversationUpdated: (payload: { conversation: ChatConversation }) => void;
      onPresenceUpdate: (payload: { conversationId: string; customerKey: string; isOnline: boolean; onlineCustomerKeys: string[] }) => void;
      onTyping: (payload: { conversationId: string; senderRole: 'customer' | 'agent'; senderName: string; isTyping: boolean }) => void;
      onAgentStatus: (payload: { supportOnline: boolean; agents: ChatAgentProfile[] }) => void;
    }
  ): { sendTyping: (conversationId: string, isTyping: boolean, senderName: string) => void; disconnect: () => void } {
    let ws: WebSocket | null = null;
    let closedByCaller = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByCaller) return;
      try {
        ws = new WebSocket(buildWsUrl({ role: 'agent', adminToken, agentName }));
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        handlers.onConnectionChange('connected');
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data));
          switch (parsed?.event) {
            case 'init':
              handlers.onInit(parsed.payload);
              break;
            case 'message:created':
              handlers.onMessageCreated(parsed.payload);
              break;
            case 'messages:read':
              handlers.onMessagesRead(parsed.payload);
              break;
            case 'conversation:updated':
              handlers.onConversationUpdated(parsed.payload);
              break;
            case 'presence:update':
              handlers.onPresenceUpdate(parsed.payload);
              break;
            case 'typing':
              handlers.onTyping(parsed.payload);
              break;
            case 'agent:status':
            case 'support:status':
              handlers.onAgentStatus(parsed.payload);
              break;
            default:
              break;
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (closedByCaller) return;
        handlers.onConnectionChange('reconnecting');
        scheduleReconnect();
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    const scheduleReconnect = () => {
      if (closedByCaller || reconnectTimer) return;
      const delayMs = Math.min(10_000, 1000 * Math.pow(1.6, attempt++));
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delayMs);
    };

    connect();

    return {
      sendTyping: (conversationId: string, isTyping: boolean, senderName: string) => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(
              JSON.stringify({
                event: 'typing',
                payload: { conversationId, isTyping, senderName }
              })
            );
          } catch {
            // ignore
          }
        }
      },
      disconnect: () => {
        closedByCaller = true;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        try {
          ws?.close();
        } catch {
          // ignore
        }
      }
    };
  }
};
