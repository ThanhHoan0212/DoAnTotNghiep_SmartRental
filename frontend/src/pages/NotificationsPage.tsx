import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  FileText,
  Receipt,
  CreditCard,
  Scale,
  MessageSquare,
  AlertCircle,
  Check,
  Trash2,
  Settings,
  Radio,
  ExternalLink,
  Eye,
  Mail,
  Smartphone,
  Monitor,
} from 'lucide-react';
import { notificationService } from '../services/notificationService';
import { useAuth } from '../hooks/useAuth';
import type { NotificationItem, NotificationType } from '../types/notification';
import { NotificationPreferencesModal } from '../components/NotificationPreferencesModal';
import { BroadcastNotificationModal } from '../components/BroadcastNotificationModal';
import { ChannelLogsModal } from '../components/ChannelLogsModal';
import './NotificationsPage.css';

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedType, setSelectedType] = useState<NotificationType | ''>('');
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [totalElements, setTotalElements] = useState<number>(0);

  // Modals
  const [showPreferencesModal, setShowPreferencesModal] = useState<boolean>(false);
  const [showBroadcastModal, setShowBroadcastModal] = useState<boolean>(false);
  const [activeLogNotification, setActiveLogNotification] = useState<NotificationItem | null>(null);

  const isAdmin = user?.role === 'ADMIN';

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const [listRes, countRes] = await Promise.all([
        notificationService.getMyNotifications(
          0,
          50,
          selectedType || undefined,
          unreadOnly ? true : undefined
        ),
        notificationService.getUnreadCount(),
      ]);

      setNotifications(listRes.content || []);
      setTotalElements(listRes.totalElements || 0);
      setUnreadCount(countRes);
    } catch (err) {
      console.error('Error fetching notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, [selectedType, unreadOnly]);

  const handleMarkAsRead = async (notif: NotificationItem) => {
    if (notif.isRead) return;
    try {
      await notificationService.markAsRead(notif.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err: any) {
      alert(err.message || 'Không thể đánh dấu đã đọc.');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err: any) {
      alert(err.message || 'Không thể đánh dấu tất cả đã đọc.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa thông báo này?')) return;
    try {
      await notificationService.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setTotalElements((t) => Math.max(0, t - 1));
    } catch (err: any) {
      alert(err.message || 'Không thể xóa thông báo.');
    }
  };

  const handleDeleteAllRead = async () => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa tất cả các thông báo đã đọc?')) return;
    try {
      await notificationService.deleteAllRead();
      await fetchNotifications();
    } catch (err: any) {
      alert(err.message || 'Không thể xóa thông báo đã đọc.');
    }
  };

  const renderIcon = (type: NotificationType) => {
    switch (type) {
      case 'INVOICE':
        return <Receipt size={22} />;
      case 'CONTRACT':
        return <FileText size={22} />;
      case 'PAYMENT':
        return <CreditCard size={22} />;
      case 'DISPUTE':
        return <Scale size={22} />;
      case 'CHAT':
        return <MessageSquare size={22} />;
      case 'SYSTEM':
      default:
        return <AlertCircle size={22} />;
    }
  };

  return (
    <div className="notifications-page-container">
      {/* Header Banner */}
      <div className="notifications-header-banner">
        <div>
          <h1 className="notifications-page-title">Trung tâm Thông báo Đa kênh</h1>
          <p className="notifications-page-desc">
            Quản trị và nhận tin đa kênh tức thời qua Hệ thống Web In-App, Email và Tin nhắn SMS/Zalo
          </p>
        </div>

        <div className="notifications-header-actions">
          {unreadCount > 0 && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleMarkAllRead}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Check size={16} /> Đọc tất cả
            </button>
          )}

          <button
            type="button"
            className="btn btn-outline"
            onClick={handleDeleteAllRead}
            title="Dọn dẹp các thông báo đã đọc"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Trash2 size={16} /> Xóa đã đọc
          </button>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setShowPreferencesModal(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Settings size={16} /> Cài đặt đa kênh
          </button>

          {isAdmin && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowBroadcastModal(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#167c5a', borderColor: '#167c5a' }}
            >
              <Radio size={16} /> Phát sóng tin
            </button>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="notifications-stats-grid">
        <div className="notifications-stat-card">
          <div className="notifications-stat-icon total">
            <Bell size={22} />
          </div>
          <div>
            <div className="notifications-stat-val">{totalElements}</div>
            <div className="notifications-stat-label">Tổng thông báo lưu vết</div>
          </div>
        </div>

        <div className="notifications-stat-card">
          <div className="notifications-stat-icon unread">
            <AlertCircle size={22} />
          </div>
          <div>
            <div className="notifications-stat-val">{unreadCount}</div>
            <div className="notifications-stat-label">Thông báo chưa đọc</div>
          </div>
        </div>

        <div className="notifications-stat-card">
          <div className="notifications-stat-icon email">
            <Mail size={22} />
          </div>
          <div>
            <div className="notifications-stat-val">Email</div>
            <div className="notifications-stat-label">Đồng bộ hòm thư tự động</div>
          </div>
        </div>

        <div className="notifications-stat-card">
          <div className="notifications-stat-icon sms">
            <Smartphone size={22} />
          </div>
          <div>
            <div className="notifications-stat-val">SMS / Zalo</div>
            <div className="notifications-stat-label">Cảnh báo khẩn cấp tới SĐT</div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="notifications-filter-card">
        <div className="notifications-filter-tabs">
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === '' ? 'active' : ''}`}
            onClick={() => setSelectedType('')}
          >
            Tất cả
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'INVOICE' ? 'active' : ''}`}
            onClick={() => setSelectedType('INVOICE')}
          >
            Hóa đơn & Tiền trọ
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'CONTRACT' ? 'active' : ''}`}
            onClick={() => setSelectedType('CONTRACT')}
          >
            Hợp đồng & Ký số
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'PAYMENT' ? 'active' : ''}`}
            onClick={() => setSelectedType('PAYMENT')}
          >
            Thanh toán & Cọc
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'DISPUTE' ? 'active' : ''}`}
            onClick={() => setSelectedType('DISPUTE')}
          >
            Tranh chấp
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'SYSTEM' ? 'active' : ''}`}
            onClick={() => setSelectedType('SYSTEM')}
          >
            Hệ thống & Cảnh báo
          </button>
        </div>

        <label className="notifications-toggle-unread">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => setUnreadOnly(e.target.checked)}
            style={{ accentColor: '#167c5a', width: 16, height: 16 }}
          />
          <span>Chỉ xem chưa đọc</span>
        </label>
      </div>

      {/* List */}
      <div className="notifications-list">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#64748b' }}>
            Đang tải thông báo...
          </div>
        ) : notifications.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 20px', background: '#ffffff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#f1f5f9', color: '#94a3b8', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Bell size={28} />
            </div>
            <h3 style={{ margin: '0 0 6px', color: '#1e293b' }}>Không có thông báo nào</h3>
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#64748b' }}>
              {unreadOnly
                ? 'Tuyệt vời! Bạn đã đọc toàn bộ các thông báo gửi đến.'
                : 'Hiện tại chưa có thông báo nào trong chuyên mục này.'}
            </p>
          </div>
        ) : (
          notifications.map((notif) => (
            <div
              key={notif.id}
              className={`notification-card ${!notif.isRead ? 'unread' : ''}`}
            >
              <div className={`notification-item-icon ${notif.type}`} style={{ width: 44, height: 44 }}>
                {renderIcon(notif.type)}
              </div>

              <div className="notification-card-content">
                <div className="notification-card-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h3 className="notification-card-title">{notif.title}</h3>
                    <span className={`priority-badge ${notif.priority}`}>
                      {notif.priorityDisplayName}
                    </span>
                  </div>
                  <span className="notification-card-date">
                    {new Date(notif.createdAt).toLocaleString('vi-VN')}
                  </span>
                </div>

                <p className="notification-card-text">{notif.content}</p>

                <div className="notification-card-bottom">
                  <div className="notification-card-badges">
                    <span style={{ fontSize: '0.8rem', color: '#64748b', marginRight: 4 }}>
                      Kênh phát:
                    </span>
                    <span className="channel-tag in-app">
                      <Monitor size={12} /> Web
                    </span>
                    {notif.channelsSentList?.includes('EMAIL') && (
                      <span className="channel-tag email">
                        <Mail size={12} /> Email
                      </span>
                    )}
                    {notif.channelsSentList?.includes('SMS') && (
                      <span className="channel-tag sms">
                        <Smartphone size={12} /> SMS/Zalo
                      </span>
                    )}
                  </div>

                  <div className="notification-card-actions">
                    <button
                      type="button"
                      className="btn-card-action"
                      onClick={() => setActiveLogNotification(notif)}
                      title="Xem nhật ký gửi đa kênh của thông báo này"
                    >
                      <Eye size={14} /> Kiểm toán kênh
                    </button>

                    {notif.actionUrl && (
                      <button
                        type="button"
                        className="btn-card-action primary"
                        onClick={() => {
                          handleMarkAsRead(notif);
                          navigate(notif.actionUrl!);
                        }}
                      >
                        Xem chi tiết <ExternalLink size={13} />
                      </button>
                    )}

                    {!notif.isRead && (
                      <button
                        type="button"
                        className="btn-card-action"
                        onClick={() => handleMarkAsRead(notif)}
                      >
                        <Check size={14} /> Đã đọc
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn-card-action danger"
                      onClick={() => handleDelete(notif.id)}
                      title="Xóa thông báo"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modals */}
      {showPreferencesModal && (
        <NotificationPreferencesModal
          onClose={() => setShowPreferencesModal(false)}
        />
      )}

      {showBroadcastModal && (
        <BroadcastNotificationModal
          onClose={() => setShowBroadcastModal(false)}
          onSuccess={fetchNotifications}
        />
      )}

      {activeLogNotification && (
        <ChannelLogsModal
          notification={activeLogNotification}
          onClose={() => setActiveLogNotification(null)}
        />
      )}
    </div>
  );
};

export default NotificationsPage;
