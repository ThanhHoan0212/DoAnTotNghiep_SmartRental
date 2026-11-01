export type NotificationType =
  | 'INVOICE'
  | 'CONTRACT'
  | 'PAYMENT'
  | 'DISPUTE'
  | 'CHAT'
  | 'SYSTEM';

export type NotificationPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'SMS';

export type ChannelDeliveryStatus = 'SUCCESS' | 'FAILED' | 'SIMULATED' | 'SKIPPED';

export interface NotificationItem {
  id: string;
  title: string;
  content: string;
  type: NotificationType;
  typeDisplayName: string;
  targetType?: string;
  targetId?: string;
  actionUrl?: string;
  priority: NotificationPriority;
  priorityDisplayName: string;
  isRead: boolean;
  readAt?: string;
  channelsSent?: string;
  channelsSentList: string[];
  createdAt: string;
  senderName?: string;
  senderId?: string;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  invoiceNotifications: boolean;
  contractNotifications: boolean;
  paymentNotifications: boolean;
  disputeNotifications: boolean;
  chatNotifications: boolean;
  systemNotifications: boolean;
  updatedAt?: string;
}

export interface NotificationChannelLog {
  id: string;
  channel: NotificationChannel;
  channelDisplayName: string;
  recipientAddress: string;
  status: ChannelDeliveryStatus;
  statusDisplayName: string;
  payloadPreview?: string;
  errorMessage?: string;
  sentAt: string;
}

export interface BroadcastPayload {
  title: string;
  content: string;
  type?: NotificationType;
  priority?: NotificationPriority;
  actionUrl?: string;
  targetAudience?: 'ALL' | 'LANDLORDS' | 'TENANTS';
  sendInApp?: boolean;
  sendEmail?: boolean;
  sendSms?: boolean;
}

export interface NavBadges {
  unreadChatCount: number;
  newContractsCount: number;
  newInvoicesCount: number;
  totalUnreadCount: number;
}
