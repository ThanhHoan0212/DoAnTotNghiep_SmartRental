import React, { useState, useEffect, useCallback, useRef } from 'react';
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
} from 'lucide-react';
import { notificationService } from '../services/notificationService';
import { useAuth } from '../hooks/useAuth';
import { useAppDialog } from '../context/appDialogContext';
import type { NotificationItem, NotificationType } from '../types/notification';
import { NotificationPreferencesModal } from '../components/NotificationPreferencesModal';
import { BroadcastNotificationModal } from '../components/BroadcastNotificationModal';
import { ChannelLogsModal } from '../components/ChannelLogsModal';
import './NotificationsPage.css';

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const { confirmAction } = useAppDialog();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionError, setActionError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [selectedType, setSelectedType] = useState<NotificationType | ''>('');
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [totalElements, setTotalElements] = useState<number>(0);

  // Modals
  const [showPreferencesModal, setShowPreferencesModal] = useState<boolean>(false);
  const [showBroadcastModal, setShowBroadcastModal] = useState<boolean>(false);
  const [activeLogNotification, setActiveLogNotification] = useState<NotificationItem | null>(null);

  const isAdmin = user?.role === 'ADMIN';

  const requestGeneration = useRef(0);
  const fetchNotifications = useCallback(() => {
    const generation = ++requestGeneration.current;
    return Promise.all([
        notificationService.getMyNotifications(
          0,
          50,
          selectedType || undefined,
          unreadOnly ? true : undefined
        ),
        notificationService.getUnreadCount(),
      ]).then(([listRes, countRes]) => {
        if (generation !== requestGeneration.current) return;
        setNotifications(listRes.content || []);
        setTotalElements(listRes.totalElements || 0);
        setUnreadCount(countRes);
        setLoadError('');
        setActionError('');
      }).catch(() => {
        if (generation === requestGeneration.current) setLoadError('Chưa tải được thông báo. Vui lòng thử lại.');
      }).finally(() => {
        if (generation === requestGeneration.current) setLoading(false);
      });
  }, [selectedType, unreadOnly]);

  useEffect(() => {
    const pendingRequests = requestGeneration;
    fetchNotifications();
    return () => { pendingRequests.current++; };
  }, [fetchNotifications]);

  const changeType = (type: NotificationType | '') => {
    if (type !== selectedType) setLoading(true);
    setSelectedType(type);
  };

  const handleMarkAsRead = async (notif: NotificationItem) => {
    if (notif.isRead) return;
    try {
      setActionError('');
      await notificationService.markAsRead(notif.id);
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể đánh dấu đã đọc.');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      setActionError('');
      await notificationService.markAllAsRead();
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể đánh dấu tất cả đã đọc.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!await confirmAction({
      title: 'Xóa thông báo này?',
      message: 'Thông báo sẽ được xóa khỏi hộp thông báo của bạn.',
      tone: 'danger',
      confirmLabel: 'Xóa thông báo',
    })) return;
    try {
      setActionError('');
      await notificationService.deleteNotification(id);
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setTotalElements((t) => Math.max(0, t - 1));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể xóa thông báo.');
    }
  };

  const handleDeleteAllRead = async () => {
    if (!await confirmAction({
      title: 'Xóa thông báo đã đọc?',
      message: 'Tất cả thông báo bạn đã đọc sẽ được xóa khỏi hộp thông báo.',
      tone: 'danger',
      confirmLabel: 'Xóa thông báo đã đọc',
    })) return;
    try {
      setActionError('');
      await notificationService.deleteAllRead();
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
      await fetchNotifications();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể xóa thông báo đã đọc.');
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
          <h1 className="notifications-page-title">Thông báo</h1>
          <p className="notifications-page-desc">
            Cập nhật về tin đăng, hợp đồng và thanh toán của bạn.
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

      {actionError && <p role="alert" className="inline-action-error">{actionError}</p>}
      <p className="notification-count-label">{totalElements} thông báo{unreadCount > 0 ? ` · ${unreadCount} chưa đọc` : ''}</p>
      {/* Filter Bar */}
      <div className="notifications-filter-card">
        <div className="notifications-filter-tabs">
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === '' ? 'active' : ''}`}
            onClick={() => changeType('')}
          >
            Tất cả
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'INVOICE' ? 'active' : ''}`}
            onClick={() => changeType('INVOICE')}
          >
            Hóa đơn & Tiền trọ
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'CONTRACT' ? 'active' : ''}`}
            onClick={() => changeType('CONTRACT')}
          >
            Hợp đồng & Ký số
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'PAYMENT' ? 'active' : ''}`}
            onClick={() => changeType('PAYMENT')}
          >
            Thanh toán & Cọc
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'DISPUTE' ? 'active' : ''}`}
            onClick={() => changeType('DISPUTE')}
          >
            Tranh chấp
          </button>
          <button
            type="button"
            className={`notifications-filter-tab ${selectedType === 'SYSTEM' ? 'active' : ''}`}
            onClick={() => changeType('SYSTEM')}
          >
            Hệ thống & Cảnh báo
          </button>
        </div>

        <label className="notifications-toggle-unread">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => { setLoading(true); setUnreadOnly(e.target.checked); }}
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
        ) : loadError ? (
          <div className="inline-action-error" role="alert">{loadError} <button type="button" className="btn btn-outline" onClick={() => { setLoading(true); void fetchNotifications(); }}>Thử lại</button></div>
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


                  <div className="notification-card-actions">
                    <button
                      type="button"
                      className="btn-card-action"
                      onClick={() => setActiveLogNotification(notif)}
                      title="Xem nhật ký gửi đa kênh của thông báo này"
                    >
                      <Eye size={14} /> Chi tiết gửi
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
