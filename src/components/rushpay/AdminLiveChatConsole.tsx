import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Headphones,
  Search,
  Send,
  ImagePlus,
  CheckCircle2,
  RotateCcw,
  UserCheck,
  Wifi,
  WifiOff,
  Check,
  CheckCheck,
  Clock,
  X,
  Trash2,
  Maximize2,
  Download,
  RefreshCw,
  MessageSquare,
  Power
} from 'lucide-react';
import type {
  ChatAgentProfile,
  ChatAttachment,
  ChatConversation,
  ChatMessage,
  PendingUploadPreview
} from '../../types/liveChat';
import {
  adminChatClient,
  validateChatImageFile,
  generateClientMessageId,
  getActiveChatBackend
} from '../../lib/liveChatService';

interface AdminLiveChatConsoleProps {
  adminToken: string;
  onUnreadCountChange?: (totalUnread: number) => void;
  onNotify?: (text: string, type?: 'success' | 'error' | 'info') => void;
}

function formatTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(d);
  } catch {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

export const AdminLiveChatConsole: React.FC<AdminLiveChatConsoleProps> = ({
  adminToken,
  onUnreadCountChange,
  onNotify
}) => {
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [agents, setAgents] = useState<ChatAgentProfile[]>([]);
  const [supportOnline, setSupportOnline] = useState<boolean>(true);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('agent_priya');
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting' | 'offline'>('connected');
  const [customerTypingConvId, setCustomerTypingConvId] = useState<string | null>(null);

  const [replyText, setReplyText] = useState('');
  const [pendingImages, setPendingImages] = useState<PendingUploadPreview[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<ChatAttachment | null>(null);

  const selectedConvIdRef = useRef<string | null>(null);
  const socketRef = useRef<{
    sendTyping: (conversationId: string, isTyping: boolean, senderName: string) => void;
    disconnect: () => void;
  } | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedConvIdRef.current = selectedConvId;
  }, [selectedConvId]);

  const activeAgent = useMemo(() => {
    return (
      agents.find((a) => a.id === selectedAgentId) ||
      agents[0] || {
        id: 'agent_priya',
        name: 'DMAPAY Customer Support',
        roleTitle: 'Senior Support Specialist',
        avatarInitials: 'RP',
        avatarColor: '#2563eb',
        isOnline: supportOnline,
        lastSeenAt: new Date().toISOString()
      }
    );
  }, [agents, selectedAgentId, supportOnline]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  // Sync unread count to parent Admin sidebar badge
  useEffect(() => {
    const total = conversations.reduce((sum, c) => sum + (c.unreadForAgent || 0), 0);
    onUnreadCountChange?.(total);
  }, [conversations, onUnreadCountChange]);

  const upsertConversation = useCallback((conv: ChatConversation) => {
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === conv.id);
      const next = idx >= 0 ? prev.map((c, i) => (i === idx ? conv : c)) : [conv, ...prev];
      return [...next].sort(
        (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
      );
    });
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const data = await adminChatClient.getOverview(adminToken);
      setConversations(data.conversations || []);
      setAgents(data.agents || []);
      setSupportOnline(Boolean(data.supportOnline));
      if (!selectedConvIdRef.current && data.conversations?.length > 0) {
        setSelectedConvId(data.conversations[0].id);
      }
    } catch (err: any) {
      onNotify?.(err?.message || 'Failed to load live support inbox', 'error');
    }
  }, [adminToken, onNotify]);

  // Connect real-time Agent WebSocket + initial REST overview
  useEffect(() => {
    loadOverview();

    socketRef.current?.disconnect();
    socketRef.current = adminChatClient.connectAgentSocket(adminToken, activeAgent.name, {
      onConnectionChange: (state) => setConnectionState(state),
      onInit: (payload) => {
        setConversations(payload.conversations || []);
        setAgents(payload.agents || []);
        setSupportOnline(Boolean(payload.supportOnline));
      },
      onMessageCreated: ({ message, conversation }) => {
        upsertConversation(conversation);
        if (selectedConvIdRef.current === conversation.id) {
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === message.id);
            return idx >= 0 ? prev.map((m, i) => (i === idx ? message : m)) : [...prev, message];
          });
          if (message.senderRole === 'customer') {
            setCustomerTypingConvId((cur) => (cur === conversation.id ? null : cur));
            adminChatClient.markRead(adminToken, conversation.id).catch(() => {});
          }
        }
      },
      onMessagesRead: ({ conversationId, updatedIds, conversation }) => {
        if (conversation) upsertConversation(conversation);
        if (selectedConvIdRef.current === conversationId && Array.isArray(updatedIds)) {
          const readSet = new Set(updatedIds);
          setMessages((prev) =>
            prev.map((m) => (readSet.has(m.id) ? { ...m, deliveryStatus: 'read' } : m))
          );
        }
      },
      onConversationUpdated: ({ conversation }) => {
        upsertConversation(conversation);
      },
      onPresenceUpdate: ({ onlineCustomerKeys }) => {
        const onlineSet = new Set(onlineCustomerKeys || []);
        setConversations((prev) =>
          prev.map((c) => ({ ...c, isCustomerOnline: onlineSet.has(c.customerKey) }))
        );
      },
      onTyping: ({ conversationId, senderRole, isTyping }) => {
        if (senderRole === 'customer') {
          setCustomerTypingConvId(isTyping ? conversationId : null);
        }
      },
      onAgentStatus: ({ supportOnline: online, agents: nextAgents }) => {
        setSupportOnline(Boolean(online));
        if (Array.isArray(nextAgents)) setAgents(nextAgents);
      }
    });

    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [adminToken, activeAgent.name, loadOverview, upsertConversation]);

  // Fetch conversation history when selecting a customer thread
  useEffect(() => {
    if (!selectedConvId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setIsLoadingMessages(true);
    adminChatClient
      .getMessages(adminToken, selectedConvId)
      .then((res) => {
        if (cancelled) return;
        setMessages(res.messages || []);
        if (res.conversation) upsertConversation(res.conversation);
        if ((res.conversation?.unreadForAgent || 0) > 0) {
          adminChatClient.markRead(adminToken, selectedConvId).catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [adminToken, selectedConvId, upsertConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, customerTypingConvId]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (c.customerName || '').toLowerCase().includes(q) ||
        (c.customerMobile || '').toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q) ||
        (c.assignedAgentName || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, searchQuery, statusFilter]);

  const onlineCustomersCount = useMemo(
    () => conversations.filter((c) => c.isCustomerOnline).length,
    [conversations]
  );

  const handleToggleSupportOnline = async () => {
    try {
      const next = !supportOnline;
      const res = await adminChatClient.setAgentOnlineStatus(adminToken, next);
      setSupportOnline(res.supportOnline);
      setAgents(res.agents);
      onNotify?.(`24/7 Live Support Desk is now ${res.supportOnline ? 'ONLINE' : 'OFFLINE'}.`, 'info');
    } catch (err: any) {
      onNotify?.(err?.message || 'Failed to update online status', 'error');
    }
  };

  const handleAssignAgent = async (agentId: string) => {
    if (!selectedConvId) return;
    try {
      const res = await adminChatClient.assignConversation(adminToken, selectedConvId, agentId);
      upsertConversation(res.conversation);
      onNotify?.(`Conversation assigned to ${res.conversation.assignedAgentName}.`, 'success');
    } catch (err: any) {
      onNotify?.(err?.message || 'Failed to assign conversation', 'error');
    }
  };

  const handleToggleResolved = async () => {
    if (!selectedConversation) return;
    const nextStatus = selectedConversation.status === 'resolved' ? 'open' : 'resolved';
    try {
      const res = await adminChatClient.updateStatus(
        adminToken,
        selectedConversation.id,
        nextStatus,
        activeAgent.name
      );
      upsertConversation(res.conversation);
      onNotify?.(
        nextStatus === 'resolved' ? 'Conversation marked as Resolved.' : 'Conversation reopened.',
        'success'
      );
    } catch (err: any) {
      onNotify?.(err?.message || 'Failed to update conversation status', 'error');
    }
  };

  const handleSelectImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const previews: PendingUploadPreview[] = [];
    for (const file of files) {
      if (pendingImages.length + previews.length >= 6) break;
      const err = validateChatImageFile(file);
      if (err) {
        onNotify?.(err, 'error');
        continue;
      }
      const mime = (file.type === 'image/jpg' ? 'image/jpeg' : file.type) as PendingUploadPreview['mimeType'];
      previews.push({
        id: `aprev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        name: file.name,
        mimeType: mime,
        sizeBytes: file.size
      });
    }
    if (previews.length > 0) setPendingImages((prev) => [...prev, ...previews]);
    e.target.value = '';
  };

  const removePendingImage = (id: string) => {
    setPendingImages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleReplyInputChange = (val: string) => {
    setReplyText(val);
    if (!selectedConvId) return;
    socketRef.current?.sendTyping(selectedConvId, val.trim().length > 0, activeAgent.name);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (selectedConvIdRef.current) {
        socketRef.current?.sendTyping(selectedConvIdRef.current, false, activeAgent.name);
      }
    }, 1800);
  };

  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedConvId) return;
    const text = replyText.trim();
    const files = pendingImages.map((p) => p.file);
    if (!text && files.length === 0) return;
    if (isSending) return;

    setIsSending(true);
    setReplyText('');
    pendingImages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPendingImages([]);
    socketRef.current?.sendTyping(selectedConvId, false, activeAgent.name);

    try {
      const uploaded: ChatAttachment[] = [];
      for (const file of files) {
        const att = await adminChatClient.uploadImage(adminToken, file);
        uploaded.push(att);
      }
      const res = await adminChatClient.sendReply(adminToken, selectedConvId, {
        body: text,
        attachments: uploaded,
        agentName: activeAgent.name,
        clientMessageId: generateClientMessageId()
      });
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === res.message.id);
        return idx >= 0 ? prev.map((m, i) => (i === idx ? res.message : m)) : [...prev, res.message];
      });
      upsertConversation(res.conversation);
    } catch (err: any) {
      onNotify?.(err?.message || 'Failed to send reply', 'error');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Agent Online/Offline Control + Active Agent Selector + Presence Stats */}
      <div className="p-4 rounded-2xl bg-[#090e1c] border border-blue-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
            <Headphones className="w-5 h-5 text-blue-400" />
            <span>24/7 Live Human Agent Chat Console</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time customer conversations, screenshots, agent assignment, and instant replies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Online Customers Counter */}
          <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{onlineCustomersCount} Online Customers</span>
          </div>

          {/* Realtime Engine Badge */}
          <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            {connectionState === 'connected' ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>
              {getActiveChatBackend() === 'supabase' ? 'Supabase Realtime' : 'Live WebSocket'}
            </span>
          </div>

          {/* Replying As Selector */}
          <select
            value={selectedAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            aria-label="Select active agent profile"
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-blue-500"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                Agent: {a.name}
              </option>
            ))}
          </select>

          {/* Online / Offline Toggle */}
          <button
            type="button"
            onClick={handleToggleSupportOnline}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer border ${
              supportOnline
                ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/30'
                : 'bg-rose-600/20 text-rose-300 border-rose-500/40 hover:bg-rose-600/30'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{supportOnline ? 'Agent Online' : 'Agent Offline'}</span>
          </button>
        </div>
      </div>

      {/* Main Split-Pane Agent Console (WhatsApp Web Layout) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[600px]">
        {/* LEFT PANE: Customer Conversations List */}
        <div className="lg:col-span-4 rounded-2xl bg-[#090e1c] border border-blue-500/20 flex flex-col overflow-hidden max-h-[680px]">
          <div className="p-3 border-b border-slate-800 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, mobile, message..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['all', 'open', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`py-1.5 rounded-lg text-[11px] font-bold capitalize transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-slate-500 space-y-2">
                <MessageSquare className="w-8 h-8 mx-auto opacity-40" />
                <p className="text-xs font-semibold">No real customer chats yet.</p>
                <p className="text-[11px] text-slate-600">
                  Incoming Live Chat messages appear here instantly in real time.
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.id === selectedConvId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedConvId(conv.id)}
                    className={`w-full p-3.5 text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      isSelected ? 'bg-blue-600/15' : 'hover:bg-slate-900/80'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-black text-blue-300">
                        {(conv.customerName || 'V').slice(0, 2).toUpperCase()}
                      </div>
                      <span
                        className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#090e1c] ${
                          conv.isCustomerOnline ? 'bg-emerald-400' : 'bg-slate-600'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-white truncate">
                          {conv.customerName}
                        </span>
                        <span className="text-[10px] text-slate-500 shrink-0">
                          {formatTime(conv.lastMessageAt)}
                        </span>
                      </div>
                      {conv.customerMobile && (
                        <p className="text-[10px] font-mono text-slate-400">{conv.customerMobile}</p>
                      )}
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <p className="text-[11px] text-slate-400 truncate">
                          {customerTypingConvId === conv.id ? (
                            <span className="text-emerald-400 font-semibold">Typing...</span>
                          ) : (
                            conv.lastMessagePreview
                          )}
                        </p>
                        {(conv.unreadForAgent || 0) > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                            {conv.unreadForAgent}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                            conv.status === 'resolved'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {conv.status}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">
                          Assigned: {conv.assignedAgentName}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: Active Customer Conversation */}
        <div className="lg:col-span-8 rounded-2xl bg-[#090e1c] border border-blue-500/20 flex flex-col overflow-hidden max-h-[680px]">
          {!selectedConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-500 space-y-2">
              <Headphones className="w-10 h-10 opacity-40" />
              <p className="text-sm font-bold text-slate-300">Select a Customer Conversation</p>
              <p className="text-xs max-w-sm">
                Choose any incoming chat from the left inbox to inspect screenshots, assign an agent, and reply in real time.
              </p>
            </div>
          ) : (
            <>
              {/* Active Thread Header */}
              <div className="p-3.5 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative">
                    <div className="w-10 h-10 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-xs font-black text-blue-300">
                      {(selectedConversation.customerName || 'V').slice(0, 2).toUpperCase()}
                    </div>
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-slate-900 ${
                        selectedConversation.isCustomerOnline ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-white truncate">
                      {selectedConversation.customerName}
                      {selectedConversation.customerMobile ? ` (${selectedConversation.customerMobile})` : ''}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {selectedConversation.isCustomerOnline ? (
                        <span className="text-emerald-400 font-semibold">Customer Online Now</span>
                      ) : (
                        <span>Offline • History persisted</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Assign Agent + Mark Resolved Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                    <select
                      value={selectedConversation.assignedAgentId}
                      onChange={(e) => handleAssignAgent(e.target.value)}
                      aria-label="Assign conversation to agent"
                      className="bg-transparent text-xs font-semibold text-white focus:outline-none"
                    >
                      {agents.map((a) => (
                        <option key={a.id} value={a.id} className="bg-slate-900">
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleResolved}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      selectedConversation.status === 'resolved'
                        ? 'bg-amber-600/20 text-amber-300 border border-amber-500/40 hover:bg-amber-600/30'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {selectedConversation.status === 'resolved' ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reopen</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Resolved</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Message History */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950/60">
                {isLoadingMessages ? (
                  <div className="py-12 text-center text-xs text-slate-400">Loading chat history...</div>
                ) : (
                  messages.map((msg) => {
                    if (msg.senderRole === 'system') {
                      return (
                        <div key={msg.id} className="flex justify-center">
                          <span className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
                            {msg.body}
                          </span>
                        </div>
                      );
                    }
                    const isAgent = msg.senderRole === 'agent';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isAgent ? 'items-end' : 'items-start'}`}
                      >
                        <span className="text-[10px] font-bold text-slate-400 mb-1 px-1">
                          {msg.senderName}
                        </span>
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 space-y-2 ${
                            isAgent
                              ? 'bg-blue-600 text-white rounded-br-sm'
                              : 'bg-slate-900 border border-slate-800 text-slate-100 rounded-bl-sm'
                          }`}
                        >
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
                                  className="group relative rounded-xl overflow-hidden border border-white/15 bg-slate-950 cursor-pointer"
                                >
                                  <img
                                    src={att.url}
                                    alt={att.name}
                                    className="w-full max-h-56 object-cover"
                                  />
                                  <span className="absolute top-2 right-2 p-1 rounded bg-black/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                          {msg.body && (
                            <p className="text-sm whitespace-pre-wrap break-words">{msg.body}</p>
                          )}
                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] ${
                              isAgent ? 'text-blue-100/80' : 'text-slate-400'
                            }`}
                          >
                            <span>{formatTime(msg.createdAt)}</span>
                            {isAgent && (
                              <span>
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
                  })
                )}

                {customerTypingConvId === selectedConversation.id && (
                  <div className="flex items-start">
                    <div className="px-3.5 py-2 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-emerald-400 font-semibold">
                      Customer is typing...
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Agent Reply Composer */}
              <div className="p-3 border-t border-slate-800 bg-slate-900/80 space-y-2">
                {pendingImages.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {pendingImages.map((img) => (
                      <div
                        key={img.id}
                        className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-700 shrink-0"
                      >
                        <img src={img.previewUrl} alt={img.name} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => removePendingImage(img.id)}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-black/80 text-white hover:bg-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSendReply} className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    multiple
                    onChange={handleSelectImages}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach image or screenshot"
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-emerald-300 cursor-pointer shrink-0"
                  >
                    <ImagePlus className="w-5 h-5" />
                  </button>
                  <textarea
                    rows={1}
                    value={replyText}
                    onChange={(e) => handleReplyInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendReply();
                      }
                    }}
                    placeholder={`Reply to ${selectedConversation.customerName} as ${activeAgent.name}...`}
                    className="flex-1 resize-none max-h-28 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-blue-500 focus:outline-none text-sm text-white placeholder-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={isSending || (!replyText.trim() && pendingImages.length === 0)}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {isSending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Send</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Full-size Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[150] bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between gap-3 mb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-bold truncate">{lightboxImage.name}</p>
            <div className="flex items-center gap-2">
              <a
                href={lightboxImage.url}
                download={lightboxImage.name}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5"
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
            className="max-h-[82vh] max-w-full rounded-2xl border border-slate-800 object-contain"
          />
        </div>
      )}
    </div>
  );
};
