import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, AlertTriangle, Monitor, Mail, Smartphone } from 'lucide-react';
import { notificationService } from '../services/notificationService';
import type { NotificationItem, NotificationChannelLog } from '../types/notification';

interface Props {
  notification: NotificationItem;
  onClose: () => void;
}

export const ChannelLogsModal: React.FC<Props> = ({ notification, onClose }) => {
  const [logs, setLogs] = useState<NotificationChannelLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadLogs() {
      try {
        setLoading(true);
        const data = await notificationService.getChannelLogs(notification.id);
        setLogs(data);
      } catch (err) {
        console.error('Error loading channel logs:', err);
      } finally {
        setLoading(false);
      }
    }
    loadLogs();
  }, [notification.id]);

  const renderChannelIcon = (ch: string) => {
    switch (ch) {
      case 'EMAIL':
        return <Mail size={16} color="#0284c7" />;
      case 'SMS':
        return <Smartphone size={16} color="#d97706" />;
      case 'IN_APP':
      default:
        return <Monitor size={16} color="#167c5a" />;
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-content" style={{ maxWidth: 640, borderRadius: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#0f172a' }}>
              Nhật ký phát Đa kênh (Multi-channel Audit)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Mã thông báo: {notification.id.slice(0, 8)}... | {notification.title}
            </p>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
            Đang tải dữ liệu kiểm toán các kênh...
          </div>
        ) : logs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 0', color: '#94a3b8' }}>
            Chưa có thông tin phát kênh nào được ghi lại.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {logs.map((log) => (
              <div
                key={log.id}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '12px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: '0.92rem', color: '#1e293b' }}>
                    {renderChannelIcon(log.channel)}
                    <span>{log.channelDisplayName} ({log.channel})</span>
                  </div>

                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: 12,
                      background: log.status === 'SUCCESS' || log.status === 'SIMULATED' ? '#dcfce7' : '#fee2e2',
                      color: log.status === 'SUCCESS' || log.status === 'SIMULATED' ? '#166534' : '#991b1b',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {log.status === 'SUCCESS' || log.status === 'SIMULATED' ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                    {log.statusDisplayName}
                  </span>
                </div>

                <div style={{ fontSize: '0.85rem', color: '#475569' }}>
                  <strong>Địa chỉ nhận:</strong> <span style={{ fontFamily: 'monospace', color: '#0f172a' }}>{log.recipientAddress}</span>
                  <span style={{ margin: '0 8px', color: '#cbd5e1' }}>|</span>
                  <strong>Thời gian gửi:</strong> {new Date(log.sentAt).toLocaleString('vi-VN')}
                </div>

                {log.payloadPreview && (
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: 6,
                      padding: '8px 12px',
                      fontSize: '0.82rem',
                      color: '#334155',
                      fontFamily: 'monospace',
                      wordBreak: 'break-word',
                    }}
                  >
                    {log.payloadPreview}
                  </div>
                )}

                {log.errorMessage && (
                  <div style={{ fontSize: '0.82rem', color: '#dc2626', background: '#fef2f2', padding: '6px 10px', borderRadius: 6 }}>
                    <strong>Lỗi:</strong> {log.errorMessage}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: 20, textAlign: 'right' }}>
          <button type="button" className="btn btn-outline" onClick={onClose} style={{ padding: '8px 18px', borderRadius: 8 }}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
