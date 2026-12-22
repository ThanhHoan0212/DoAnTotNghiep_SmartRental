import { api, BASE_URL } from './api';
import { watchNotificationStream } from './notificationStream';
import type {
  NotificationItem,
  NotificationPreferences,
  NotificationChannelLog,
  NotificationType,
  BroadcastPayload,
} from '../types/notification';
import type { PageResponse } from './roomService';

export const notificationService = {
  watchUpdates() {
    return watchNotificationStream(`${BASE_URL}/notifications/stream`, () => {
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
    });
  },

  // Coalesce the local action, its server acknowledgement and bursts of new items.
  onUpdate(refresh: () => void) {
    let pending: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      pending ??= setTimeout(() => { pending = undefined; refresh(); }, 80);
    };
    window.addEventListener('smartrental:notifications-updated', schedule);
    return () => {
      clearTimeout(pending);
      window.removeEventListener('smartrental:notifications-updated', schedule);
    };
  },

  async getMyNotifications(
    page = 0,
    size = 15,
    type?: NotificationType,
    unreadOnly?: boolean
  ): Promise<PageResponse<NotificationItem>> {
    let url = `/notifications?page=${page}&size=${size}`;
    if (type) url += `&type=${type}`;
    if (unreadOnly !== undefined) url += `&unreadOnly=${unreadOnly}`;
    const res = await api.get<PageResponse<NotificationItem>>(url);
    return res.data;
  },

  async getUnreadCount(): Promise<number> {
    const res = await api.get<{ unreadCount: number }>('/notifications/unread-count');
    return res.data.unreadCount;
  },

  async markAsRead(id: string): Promise<NotificationItem> {
    const res = await api.put<NotificationItem>(`/notifications/${id}/read`);
    return res.data;
  },

  async markAllAsRead(): Promise<void> {
    await api.put('/notifications/read-all');
  },

  async deleteNotification(id: string): Promise<void> {
    await api.delete(`/notifications/${id}`);
  },

  async deleteAllRead(): Promise<void> {
    await api.delete('/notifications/read');
  },

  async getPreferences(): Promise<NotificationPreferences> {
    const res = await api.get<NotificationPreferences>('/notifications/preferences');
    return res.data;
  },

  async updatePreferences(payload: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
    const res = await api.put<NotificationPreferences>('/notifications/preferences', payload);
    return res.data;
  },

  async getChannelLogs(notificationId: string): Promise<NotificationChannelLog[]> {
    const res = await api.get<NotificationChannelLog[]>(`/notifications/${notificationId}/channel-logs`);
    return res.data;
  },

  async broadcast(payload: BroadcastPayload): Promise<number> {
    const res = await api.post<number>('/notifications/admin/broadcast', payload);
    return res.data;
  },

  async getNavBadges(): Promise<import('../types/notification').NavBadges> {
    const res = await api.get<import('../types/notification').NavBadges>('/notifications/nav-badges');
    return res.data;
  },

  async markTypeAsRead(type: NotificationType): Promise<void> {
    await api.patch(`/notifications/read-by-type?type=${type}`);
  },
};
