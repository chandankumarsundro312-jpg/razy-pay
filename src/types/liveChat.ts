export interface ChatAttachment {
  id: string;
  url: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  width?: number;
  height?: number;
}

export type ChatDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read';

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderRole: 'customer' | 'agent' | 'system';
  senderName: string;
  body: string;
  attachments: ChatAttachment[];
  deliveryStatus: ChatDeliveryStatus;
  createdAt: string;
  isDemo?: boolean;
}

export interface ChatAgentProfile {
  id: string;
  name: string;
  roleTitle: string;
  avatarInitials: string;
  avatarColor: string;
  isOnline: boolean;
  lastSeenAt: string;
}

export interface ChatConversation {
  id: string;
  customerKey: string;
  customerUserId?: string;
  customerName: string;
  customerMobile?: string;
  status: 'open' | 'resolved';
  assignedAgentId: string;
  assignedAgentName: string;
  unreadForAgent: number;
  unreadForCustomer: number;
  lastMessagePreview: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  isCustomerOnline?: boolean;
}

export interface LiveChatSessionBootstrap {
  backendMode: 'supabase' | 'websocket';
  guestToken?: string;
  conversation: ChatConversation;
  messages: ChatMessage[];
  agents: ChatAgentProfile[];
  supportOnline: boolean;
}

export interface PendingUploadPreview {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
}
