import { useAppDialog } from '../context/appDialogContext';
import React, { useState } from 'react';
import { X, Send, Radio } from 'lucide-react';
import { notificationService } from '../services/notificationService';
import type { NotificationType, NotificationPriority } from '../types/notification';

interface Props {
  onClose: () => void;
  onSuccess?: () => void;
}

export const BroadcastNotificationModal: React.FC<Props> = ({ onClose, onSuccess }) => {
  const { showNotice } = useAppDialog();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState<NotificationType>('SYSTEM');
  const [priority, setPriority] = useState<NotificationPriority>('NORMAL');
  const [targetAudience, setTargetAudience] = useState<'ALL' | 'LANDLORDS' | 'TENANTS'>('ALL');
  const [sendInApp, setSendInApp] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [sendSms, setSendSms] = useState(false);
  const [actionUrl, setActionUrl] = useState('');

  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      void showNotice({ title: 'Thông báo chưa đầy đủ', message: 'Vui lòng nhập tiêu đề và nội dung thông báo.' });
      return;
    }

    try {
      setLoading(true);
      const count = await notificationService.broadcast({
        title: title.trim(),
        content: content.trim(),
        type,
        priority,
        targetAudience,
        sendInApp,
        sendEmail,
        sendSms,
        actionUrl: actionUrl.trim() || undefined,
      });

      await showNotice({ title: 'Đã gửi thông báo', message: `Thông báo đã được gửi tới ${count} tài khoản.`, tone: 'success' });
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: unknown) {
      await showNotice({ title: 'Chưa gửi được thông báo', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-content" style={{ maxWidth: 600, borderRadius: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: '#fee2e2', color: '#b91c1c', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Radio size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#0f172a' }}>
                Gửi thông báo
              </h3>
              <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                Gửi đến tất cả tài khoản hoặc một nhóm người dùng.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Target Audience */}
          <div>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
              Đối tượng nhận tin
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {[
                { key: 'ALL', label: 'Tất cả người dùng' },
                { key: 'LANDLORDS', label: 'Chỉ Chủ nhà' },
                { key: 'TENANTS', label: 'Chỉ Khách thuê' },
              ].map((aud) => (
                <button
                  type="button"
                  key={aud.key}
                  onClick={() => setTargetAudience(aud.key as any)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    fontSize: '0.86rem',
                    fontWeight: 600,
                    border: targetAudience === aud.key ? '2px solid #167c5a' : '1px solid #cbd5e1',
                    background: targetAudience === aud.key ? '#f0fdf4' : '#ffffff',
                    color: targetAudience === aud.key ? '#167c5a' : '#475569',
                    cursor: 'pointer',
                  }}
                >
                  {aud.label}
                </button>
              ))}
            </div>
          </div>

          {/* Channels Selection */}
          <div>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
              Kênh phát sóng
            </label>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.88rem', color: '#1e293b' }}>
                <input
                  type="checkbox"
                  checked={sendInApp}
                  onChange={(e) => setSendInApp(e.target.checked)}
                  style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                />
                <span>Hệ thống Web (In-App)</span>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.88rem', color: '#1e293b' }}>
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                />
                <span>Hòm thư Email</span>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.88rem', color: '#1e293b' }}>
                <input
                  type="checkbox"
                  checked={sendSms}
                  onChange={(e) => setSendSms(e.target.checked)}
                  style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                />
                <span>Tin nhắn SMS/Zalo</span>
              </label>
            </div>
          </div>

          {/* Title */}
          <div>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
              Tiêu đề thông báo *
            </label>
            <input
              type="text"
              className="form-control"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Cập nhật quy định kiểm duyệt tin đăng phòng trọ..."
              required
              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1' }}
            />
          </div>

          {/* Type & Priority */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                Chuyên mục
              </label>
              <select
                className="form-control"
                value={type}
                onChange={(e) => setType(e.target.value as NotificationType)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              >
                <option value="SYSTEM">Hệ thống & Cảnh báo</option>
                <option value="INVOICE">Hóa đơn & Tiền trọ</option>
                <option value="CONTRACT">Hợp đồng & Ký số</option>
                <option value="PAYMENT">Thanh toán & Cọc</option>
                <option value="DISPUTE">Tranh chấp hợp đồng</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                Mức độ ưu tiên
              </label>
              <select
                className="form-control"
                value={priority}
                onChange={(e) => setPriority(e.target.value as NotificationPriority)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              >
                <option value="NORMAL">Bình thường (NORMAL)</option>
                <option value="HIGH">Quan trọng (HIGH)</option>
                <option value="URGENT">Khẩn cấp (URGENT)</option>
                <option value="LOW">Thấp (LOW)</option>
              </select>
            </div>
          </div>

          {/* Content */}
          <div>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
              Nội dung thông báo *
            </label>
            <textarea
              className="form-control"
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Nhập nội dung đầy đủ của thông báo..."
              required
              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1' }}
            />
          </div>

          {/* Action URL */}
          <div>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
              Liên kết chuyển hướng (Action URL - không bắt buộc)
            </label>
            <input
              type="text"
              className="form-control"
              value={actionUrl}
              onChange={(e) => setActionUrl(e.target.value)}
              placeholder="VD: /contracts, /invoices, /rooms..."
              style={{ width: '100%', padding: '9px 14px', borderRadius: 8, border: '1px solid #cbd5e1' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={loading} style={{ padding: '8px 18px', borderRadius: 8 }}>
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading} style={{ padding: '8px 22px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6, background: '#167c5a', borderColor: '#167c5a' }}>
              <Send size={16} /> {loading ? 'Đang phát sóng...' : 'Phát sóng ngay'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
