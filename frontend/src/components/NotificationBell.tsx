import React, { useState, useEffect, useRef, useCallback } from 'react';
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
} from 'lucide-react';
import { notificationService } from '../services/notificationService';
import type { NotificationItem, NotificationType } from '../types/notification';
import './NotificationBell.css';

export const NotificationBell: React.FC = () => {
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeTab, setActiveTab] = useState<'ALL' | 'UNREAD'>('ALL');
  const [loading, setLoading] = useState<boolean>(false);
  const [actionError, setActionError] = useState('');
  const [loadError, setLoadError] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Load unread count on mount & every 30s
  const fetchUnreadCount = useCallback(() => notificationService.getUnreadCount()
    .then(setUnreadCount).catch(() => undefined), []);

  const dropdownRequest = useRef(0);
  const fetchDropdownNotifications = useCallback(() => {
    const request = ++dropdownRequest.current;
    return notificationService.getMyNotifications(
        0,
        8,
        undefined,
        activeTab === 'UNREAD' ? true : undefined
      ).then(res => {
        if (request !== dropdownRequest.current) return;
        setNotifications(res.content || []);
        setLoadError('');
      }).catch(() => {
        if (request === dropdownRequest.current) setLoadError('Chưa tải được thông báo. Vui lòng thử lại.');
      }).finally(() => {
        if (request === dropdownRequest.current) setLoading(false);
      });
  }, [activeTab]);

  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 30000);
    const handleSync = () => {
      fetchUnreadCount();
      if (isOpen) fetchDropdownNotifications();
    };
    window.addEventListener('smartrental:notifications-updated', handleSync);
    return () => {
      clearInterval(interval);
      window.removeEventListener('smartrental:notifications-updated', handleSync);
    };
  }, [isOpen, fetchUnreadCount, fetchDropdownNotifications]);

  useEffect(() => {
    const pendingRequests = dropdownRequest;
    if (isOpen) {
      fetchDropdownNotifications();
    }
    return () => { pendingRequests.current++; };
  }, [isOpen, fetchDropdownNotifications]);

  // Click outside to close
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleToggle = () => {
    if (!isOpen) setLoading(true);
    setIsOpen(!isOpen);
  };

  const handleMarkAllRead = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setActionError('');
    try {
      await notificationService.markAllAsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      window.dispatchEvent(new Event('smartrental:notifications-updated'));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Chưa đánh dấu được thông báo. Vui lòng thử lại.');
    }
  };

  const handleItemClick = async (notif: NotificationItem) => {
    try {
      if (!notif.isRead) {
        await notificationService.markAsRead(notif.id);
        setUnreadCount((c) => Math.max(0, c - 1));
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        window.dispatchEvent(new Event('smartrental:notifications-updated'));
      }
    } catch {
      // ignore
    }

    setIsOpen(false);
    if (notif.actionUrl) {
      navigate(notif.actionUrl);
    } else {
      navigate('/notifications');
    }
  };

  const renderIcon = (type: NotificationType) => {
    switch (type) {
      case 'INVOICE':
        return <Receipt size={17} />;
      case 'CONTRACT':
        return <FileText size={17} />;
      case 'PAYMENT':
        return <CreditCard size={17} />;
      case 'DISPUTE':
        return <Scale size={17} />;
      case 'CHAT':
        return <MessageSquare size={17} />;
      case 'SYSTEM':
      default:
        return <AlertCircle size={17} />;
    }
  };

  const formatTimeAgo = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
      if (diffSec < 60) return 'Vừa xong';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin} phút trước`;
      const diffHour = Math.floor(diffMin / 60);
      if (diffHour < 24) return `${diffHour} giờ trước`;
      const diffDays = Math.floor(diffHour / 24);
      if (diffDays < 7) return `${diffDays} ngày trước`;
      return date.toLocaleDateString('vi-VN');
    } catch {
      return '';
    }
  };

  return (
    <div className="notification-bell-container" ref={dropdownRef}>
      <button
        type="button"
        className={`notification-bell-btn ${isOpen ? 'active' : ''}`}
        onClick={handleToggle}
        aria-label="Thông báo"
        title="Thông báo"
        aria-expanded={isOpen}
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="notification-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notification-dropdown">
          {/* Header */}
          <div className="notification-dropdown-header">
            <div className="notification-dropdown-title">
              <span>Thông báo</span>
              {unreadCount > 0 && (
                <span className="notification-unread-pill">{unreadCount} mới</span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                className="notification-mark-all-btn"
                onClick={handleMarkAllRead}
                title="Đánh dấu tất cả là đã đọc"
              >
                <Check size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 2 }} />
                Đọc tất cả
              </button>
            )}
          </div>

          {/* Tabs */}
          <div className="notification-dropdown-tabs">
            <button
              type="button"
              className={`notification-dropdown-tab ${activeTab === 'ALL' ? 'active' : ''}`}
              onClick={() => { if (activeTab !== 'ALL') setLoading(true); setActiveTab('ALL'); }}
            >
              Tất cả
            </button>
            <button
              type="button"
              className={`notification-dropdown-tab ${activeTab === 'UNREAD' ? 'active' : ''}`}
              onClick={() => { if (activeTab !== 'UNREAD') setLoading(true); setActiveTab('UNREAD'); }}
            >
              Chưa đọc {unreadCount > 0 ? `(${unreadCount})` : ''}
            </button>
          </div>

          {/* List */}
          {actionError && <p role="alert" className="inline-action-error">{actionError}</p>}
          <div className="notification-dropdown-list">
            {loading ? (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                Đang tải thông báo...
              </div>
            ) : loadError ? (
              <p className="inline-action-error" role="alert">{loadError} <button type="button" className="btn btn-outline" onClick={() => { setLoading(true); void fetchDropdownNotifications(); }}>Thử lại</button></p>
            ) : notifications.length === 0 ? (
              <div className="notification-empty-dropdown">
                {activeTab === 'UNREAD'
                  ? 'Bạn không có thông báo nào chưa đọc.'
                  : 'Chưa có thông báo nào gửi đến bạn.'}
              </div>
            ) : (
              notifications.map((notif) => (
                <div
                  key={notif.id}
                  className={`notification-item-card ${!notif.isRead ? 'unread' : ''}`}
                  onClick={() => handleItemClick(notif)}
                >
                  <div className={`notification-item-icon ${notif.type}`}>
                    {renderIcon(notif.type)}
                  </div>
                  <div className="notification-item-body">
                    <div className="notification-item-header">
                      <span className="notification-item-title" title={notif.title}>
                        {notif.title}
                      </span>
                      <span className="notification-item-time">
                        {formatTimeAgo(notif.createdAt)}
                      </span>
                    </div>
                    <div className="notification-item-text">{notif.content}</div>
                  </div>
                  {!notif.isRead && <span className="notification-unread-dot" />}
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="notification-dropdown-footer">
            <a
              href="/notifications"
              className="notification-view-all-link"
              onClick={(e) => {
                e.preventDefault();
                setIsOpen(false);
                navigate('/notifications');
              }}
            >
              Xem tất cả thông báo &rarr;
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
