import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  ExternalLink,
  Headphones,
  ImagePlus,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Wifi,
  WifiOff,
  X
} from 'lucide-react';
import {
  generateClientMessageId,
  liveChatClient,
  readCachedChatHistory,
  validateChatImageFile,
  writeCachedChatHistory
} from '../../lib/liveChatService';
import type { ChatAttachment, ChatConversation, ChatMessage } from '../../types/liveChat';
import type { UserProfile } from '../../types/rushpay';

interface LiveSupportChatWidgetProps {
  currentUser?: UserProfile | null;
  walletAvailablePaise?: number;
  telegramSupportUrl?: string;
}

interface PendingAttachment {
  localId: string;
  file: File;
  previewUrl: string;
  uploading: boolean;
  uploaded?: ChatAttachment;
  error?: string;
}

type UIChatMessage = ChatMessage & {
  clientMessageId?: string;
  failed?: boolean;
};

function formatMessageTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(date);
  } catch {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function formatDayLabel(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function mergeMessages(prev: UIChatMessage[], incoming: UIChatMessage[]): UIChatMessage[] {
  const byId = new Map<string, UIChatMessage>();
  for (const m of prev) {
    byId.set(m.id, m);
  }
  for (const m of incoming) {
    // Replace optimistic message if matching clientMessageId or id
    if (m.clientMessageId) {
      for (const [k, existing] of byId.entries()) {
        if (existing.clientMessageId && existing.clientMessageId === m.clientMessageId && k !== m.id) {
          byId.delete(k);
        }
      }
    }
    byId.set(m.id, m);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export function LiveSupportChatWidget({
  currentUser
}: LiveSupportChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting' | 'offline'>('reconnecting');

  // Honest real-time agent presence from backend (never faked)
  const [supportOnline, setSupportOnline] = useState(false);
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<UIChatMessage[]>(() => readCachedChatHistory().messages || []);
  const [unreadCount, setUnreadCount] = useState(0);
  const [agentTypingName, setAgentTypingName] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const isOpenRef = useRef(isOpen);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const socketRef = useRef<{ sendTyping: (isTyping: boolean) => void; disconnect: () => void } | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    });
  }, []);

  const bootstrapChat = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const displayName = currentUser?.fullName || currentUser?.mobile || undefined;
      const data = await liveChatClient.bootstrapSession(displayName);
      setConversation(data.conversation);
      setMessages(data.messages || []);
      setSupportOnline(Boolean(data.supportOnline));
      writeCachedChatHistory(data.conversation, data.messages || []);
      if (isOpenRef.current) {
        liveChatClient.markRead();
        setUnreadCount(0);
        scrollToBottom(false);
      } else {
        setUnreadCount(data.conversation?.unreadForCustomer || 0);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to connect to DMAPAY support.');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser?.fullName, currentUser?.mobile, scrollToBottom]);

  // Connect live WebSocket when user opens chat or after initial mount
  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    bootstrapChat().then(() => {
      if (!active) return;
      socketRef.current?.disconnect();
      socketRef.current = liveChatClient.connectCustomerSocket({
        onConnectionChange: (state) => {
          if (!active) return;
          setConnectionState(state);
        },
        onInit: (payload) => {
          if (!active) return;
          setConversation(payload.conversation);
          setMessages((prev) => {
            const merged = mergeMessages(prev, payload.messages || []);
            writeCachedChatHistory(payload.conversation, merged);
            return merged;
          });
          setSupportOnline(Boolean(payload.supportOnline));
          if (isOpenRef.current) {
            liveChatClient.markRead();
            setUnreadCount(0);
          }
          scrollToBottom(false);
        },
        onMessageCreated: (payload) => {
          if (!active) return;
          setConversation(payload.conversation);
          setMessages((prev) => {
            const merged = mergeMessages(prev, [payload.message]);
            writeCachedChatHistory(payload.conversation, merged);
            return merged;
          });
          if (payload.message.senderRole === 'agent') {
            setAgentTypingName(null);
            if (isOpenRef.current) {
              liveChatClient.markRead();
              setUnreadCount(0);
            } else {
              setUnreadCount((c) => c + 1);
            }
          }
          scrollToBottom(true);
        },
        onMessagesRead: (payload) => {
          if (!active) return;
          setConversation(payload.conversation);
          const idSet = new Set(payload.updatedIds || []);
          setMessages((prev) =>
            prev.map((m) => (idSet.has(m.id) ? { ...m, deliveryStatus: 'read' } : m))
          );
        },
        onConversationUpdated: (payload) => {
          if (!active) return;
          setConversation(payload.conversation);
        },
        onTyping: (payload) => {
          if (!active) return;
          if (payload.senderRole === 'agent') {
            setAgentTypingName(payload.isTyping ? payload.senderName || 'Support Agent' : null);
          }
        },
        onAgentStatus: (payload) => {
          if (!active) return;
          setSupportOnline(Boolean(payload.supportOnline));
        }
      });
    });

    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [isOpen, bootstrapChat, scrollToBottom]);

  // Listen for custom global event so Mine -> Official Service can open support chat
  useEffect(() => {
    const handleOpenSupport = () => setIsOpen(true);
    window.addEventListener('dmapay:open-support', handleOpenSupport);
    return () => window.removeEventListener('dmapay:open-support', handleOpenSupport);
  }, []);

  // Lock body scroll on mobile when chat is full screen
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    if (window.innerWidth < 640) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    setSendError(null);
    if (socketRef.current) {
      socketRef.current.sendTyping(val.trim().length > 0);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        socketRef.current?.sendTyping(false);
      }, 2500);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setSendError(null);
    for (const file of files.slice(0, 3)) {
      const validationErr = validateChatImageFile(file);
      if (validationErr) {
        setSendError(validationErr);
        continue;
      }

      const localId = `att_local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = URL.createObjectURL(file);
      setPendingAttachments((prev) => [
        ...prev,
        { localId, file, previewUrl, uploading: true }
      ]);

      try {
        const uploaded = await liveChatClient.uploadImage(file);
        setPendingAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId ? { ...item, uploading: false, uploaded } : item
          )
        );
      } catch (err: any) {
        setPendingAttachments((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? { ...item, uploading: false, error: err?.message || 'Upload failed' }
              : item
          )
        );
      }
    }
  };

  const removePendingAttachment = (localId: string) => {
    setPendingAttachments((prev) => {
      const target = prev.find((p) => p.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.localId !== localId);
    });
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = draft.trim();
    const readyAttachments = pendingAttachments
      .filter((a) => !a.uploading && a.uploaded)
      .map((a) => a.uploaded as ChatAttachment);

    if (pendingAttachments.some((a) => a.uploading)) {
      setSendError('Please wait for image upload to finish.');
      return;
    }
    if (!trimmed && readyAttachments.length === 0) return;

    const clientMessageId = generateClientMessageId();
    const optimisticMessage: UIChatMessage = {
      id: `opt_${clientMessageId}`,
      conversationId: conversation?.id || 'pending',
      senderRole: 'customer',
      senderName: currentUser?.fullName || 'You',
      body: trimmed,
      attachments: readyAttachments,
      deliveryStatus: 'sending',
      createdAt: new Date().toISOString(),
      clientMessageId
    };

    setMessages((prev) => mergeMessages(prev, [optimisticMessage]));
    setDraft('');
    pendingAttachments.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPendingAttachments([]);
    setSendError(null);
    setIsSending(true);
    socketRef.current?.sendTyping(false);
    scrollToBottom(true);

    try {
      const res = await liveChatClient.sendMessage({
        body: trimmed,
        attachments: readyAttachments,
        clientMessageId
      });
      setConversation(res.conversation);
      setMessages((prev) => {
        const cleaned = prev.filter((m) => m.id !== optimisticMessage.id);
        const merged = mergeMessages(cleaned, [res.message]);
        writeCachedChatHistory(res.conversation, merged);
        return merged;
      });
      scrollToBottom(true);
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticMessage.id ? { ...m, failed: true } : m))
      );
      setSendError(err?.message || 'Message could not be sent. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleRetryMessage = async (failedMsg: UIChatMessage) => {
    setSendError(null);
    setMessages((prev) =>
      prev.map((m) => (m.id === failedMsg.id ? { ...m, deliveryStatus: 'sending', failed: false } : m))
    );
    try {
      const res = await liveChatClient.sendMessage({
        body: failedMsg.body,
        attachments: failedMsg.attachments,
        clientMessageId: failedMsg.clientMessageId || generateClientMessageId()
      });
      setConversation(res.conversation);
      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== failedMsg.id);
        const merged = mergeMessages(filtered, [res.message]);
        writeCachedChatHistory(res.conversation, merged);
        return merged;
      });
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) => (m.id === failedMsg.id ? { ...m, failed: true } : m))
      );
      setSendError(err?.message || 'Retry failed. Please check your connection.');
    }
  };

  return (
    <>
      {/* Floating Circular Customer Support Headset Button (Every Page) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            setUnreadCount(0);
          }}
          aria-label="Open DMAPAY Customer Support"
          className="fixed bottom-20 right-4 sm:bottom-6 sm:right-6 z-40 w-13 h-13 rounded-full bg-[#1689DC] hover:bg-[#087ACB] active:scale-95 text-white shadow-lg shadow-[#1689DC]/35 flex items-center justify-center transition-all border-2 border-white"
        >
          <Headphones className="w-6 h-6" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      )}

      {/* Support Chat Modal (Full-Screen on Mobile, Floating Panel on Desktop) */}
      {isOpen && (
        <div className="fixed inset-0 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[400px] sm:h-[620px] z-50 flex flex-col bg-[#F5F6FA] sm:rounded-3xl sm:shadow-2xl sm:border sm:border-slate-200 overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#1689DC] to-[#087ACB] text-white px-4 py-3.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close support chat"
                className="sm:hidden p-1.5 -ml-1 rounded-xl hover:bg-white/15 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold tracking-tight truncate">DMAPAY Customer Support</h2>
                <div className="flex items-center gap-1.5 text-[11px] text-white/90">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      supportOnline ? 'bg-emerald-300' : 'bg-slate-300'
                    }`}
                  />
                  <span className="truncate">
                    {supportOnline ? 'Agent Online' : 'Support Offline'}
                  </span>
                  {connectionState === 'offline' && (
                    <span className="inline-flex items-center gap-1 text-[10px] bg-white/15 px-1.5 py-0.5 rounded-md">
                      <WifiOff className="w-3 h-3" /> No network
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={bootstrapChat}
                disabled={isLoading}
                aria-label="Refresh chat history"
                className="p-2 rounded-xl hover:bg-white/15 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat"
                className="hidden sm:inline-flex p-2 rounded-xl hover:bg-white/15 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Support Availability Banner (shown when agent is online) */}
          {supportOnline && (
            <div className="px-4 py-2 text-xs flex items-center justify-between border-b shrink-0 bg-emerald-50 border-emerald-100 text-emerald-800">
              <span className="font-medium">
                A DMAPAY support agent is connected right now.
              </span>
              {connectionState === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 text-[#1689DC] shrink-0 ml-2" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-[#9299A5] shrink-0 ml-2" />
              )}
            </div>
          )}

          {/* Official Telegram Service Channels */}
          <div className="bg-white border-b border-slate-200 px-3.5 py-2.5 grid grid-cols-2 gap-2 shrink-0">
            <a
              href="https://t.me/DAM667_BOT"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E8ECF2] hover:border-[#1689DC]/40 p-2.5 transition-colors block"
            >
              <div className="text-[11px] font-extrabold text-[#172033] leading-tight">
                DmaPay Online Service
              </div>
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#1689DC]">
                <MessageCircle className="w-3 h-3 shrink-0" />
                <span>TG - Subscription Channel</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
              </div>
            </a>

            <a
              href="https://t.me/DAM667_BOT"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-[#F5F6FA] hover:bg-[#EBF5FD] border border-[#E8ECF2] hover:border-[#1689DC]/40 p-2.5 transition-colors block"
            >
              <div className="text-[11px] font-extrabold text-[#172033] leading-tight">
                Personal Customer Service
              </div>
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#1689DC]">
                <MessageCircle className="w-3 h-3 shrink-0" />
                <span>TG - VIP Service</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
              </div>
            </a>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {isLoading && messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-[#9299A5] gap-2 py-12">
                <Loader2 className="w-6 h-6 animate-spin text-[#1689DC]" />
                <p className="text-xs font-medium">Loading your conversation...</p>
              </div>
            ) : loadError && messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mb-3">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#172033] mb-1">Connection Error</p>
                <p className="text-xs text-[#9299A5] mb-4">{loadError}</p>
                <button
                  type="button"
                  onClick={bootstrapChat}
                  className="px-4 py-2 rounded-xl bg-[#1689DC] text-white text-xs font-semibold hover:bg-[#087ACB]"
                >
                  Retry Connection
                </button>
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10">
                <div className="w-14 h-14 rounded-2xl bg-[#1689DC]/10 text-[#1689DC] flex items-center justify-center mb-3">
                  <Headphones className="w-7 h-7" />
                </div>
                <p className="text-sm font-bold text-[#172033]">How can we help?</p>
                <p className="text-xs text-[#9299A5] mt-1 leading-relaxed">
                  Send a message or upload a payment screenshot for Buy orders, UPI linking, withdrawals, or account support.
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const prevMsg = idx > 0 ? messages[idx - 1] : null;
                const currentDay = formatDayLabel(msg.createdAt);
                const prevDay = prevMsg ? formatDayLabel(prevMsg.createdAt) : '';
                const showDayDivider = currentDay && currentDay !== prevDay;
                const isCustomer = msg.senderRole === 'customer';
                const isSystem = msg.senderRole === 'system';

                return (
                  <React.Fragment key={msg.id}>
                    {showDayDivider && (
                      <div className="flex justify-center my-2">
                        <span className="px-3 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-semibold text-[#9299A5]">
                          {currentDay}
                        </span>
                      </div>
                    )}

                    {isSystem ? (
                      <div className="flex justify-center my-1">
                        <span className="px-3 py-1 rounded-xl bg-slate-200/70 text-[11px] text-[#172033] text-center max-w-[85%]">
                          {msg.body}
                        </span>
                      </div>
                    ) : (
                      <div className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}>
                        {!isCustomer && (
                          <span className="text-[11px] font-semibold text-[#9299A5] mb-1 ml-1">
                            {msg.senderName || 'DMAPAY Support'}
                          </span>
                        )}

                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                            isCustomer
                              ? 'bg-[#1689DC] text-white rounded-br-sm'
                              : 'bg-white text-[#172033] border border-slate-200/80 rounded-bl-sm'
                          }`}
                        >
                          {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                            <div className="space-y-2 mb-1.5">
                              {msg.attachments.map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => setLightboxImage(att.url)}
                                  className="block rounded-xl overflow-hidden border border-black/10 max-w-full"
                                >
                                  <img
                                    src={att.url}
                                    alt={att.name || 'Attachment'}
                                    className="max-h-52 w-auto object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          )}

                          {msg.body && (
                            <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                              {msg.body}
                            </p>
                          )}

                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                              isCustomer ? 'text-white/80' : 'text-[#9299A5]'
                            }`}
                          >
                            <span>{formatMessageTime(msg.createdAt)}</span>
                            {isCustomer && (
                              <>
                                {msg.failed ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRetryMessage(msg)}
                                    className="underline font-semibold text-rose-100 ml-1"
                                  >
                                    Retry
                                  </button>
                                ) : (
                                  <>
                                    {msg.deliveryStatus === 'sending' && <Loader2 className="w-3 h-3 animate-spin" />}
                                    {msg.deliveryStatus === 'sent' && <Check className="w-3 h-3" />}
                                    {(msg.deliveryStatus === 'delivered' || msg.deliveryStatus === 'read') && (
                                      <CheckCheck className="w-3.5 h-3.5" />
                                    )}
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })
            )}

            {agentTypingName && (
              <div className="flex items-center gap-2 text-xs text-[#9299A5] pl-1">
                <span className="inline-flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1689DC] animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1689DC] animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1689DC] animate-bounce [animation-delay:240ms]" />
                </span>
                <span>{agentTypingName} is typing...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Pending Image Previews */}
          {pendingAttachments.length > 0 && (
            <div className="px-4 py-2 bg-white border-t border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
              {pendingAttachments.map((att) => (
                <div
                  key={att.localId}
                  className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-100"
                >
                  <img src={att.previewUrl} alt="Upload preview" className="w-full h-full object-cover" />
                  {att.uploading && (
                    <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                      <Loader2 className="w-4 h-4 text-white animate-spin" />
                    </div>
                  )}
                  {att.error && (
                    <div className="absolute inset-0 bg-rose-600/80 flex items-center justify-center text-[9px] text-white font-bold px-1 text-center">
                      Failed
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removePendingAttachment(att.localId)}
                    aria-label="Remove attachment"
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Error Banner */}
          {sendError && (
            <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2 shrink-0">
              <span className="truncate">{sendError}</span>
              <button type="button" onClick={() => setSendError(null)} aria-label="Dismiss error">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="bg-white border-t border-slate-200 px-3 py-2.5 flex items-end gap-2 shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload image"
              className="w-10 h-10 rounded-xl bg-[#F5F6FA] hover:bg-slate-200/70 text-[#172033] flex items-center justify-center shrink-0 transition-colors"
            >
              <ImagePlus className="w-5 h-5 text-[#1689DC]" />
            </button>

            <textarea
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Write your message..."
              className="flex-1 max-h-24 resize-none rounded-xl bg-[#F5F6FA] border border-slate-200 px-3.5 py-2.5 text-sm text-[#172033] placeholder:text-[#9299A5] focus:outline-none focus:border-[#1689DC]"
            />

            <button
              type="submit"
              disabled={isSending || (!draft.trim() && pendingAttachments.length === 0)}
              aria-label="Send message"
              className="w-10 h-10 rounded-xl bg-[#1689DC] hover:bg-[#087ACB] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </div>
      )}

      {/* Full-Screen Attachment Lightbox */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Close image preview"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Full screenshot"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
          />
        </div>
      )}
    </>
  );
}
