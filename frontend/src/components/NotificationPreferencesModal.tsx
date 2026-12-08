import { useAppDialog } from '../context/appDialogContext';
import React, { useState, useEffect } from 'react';
import { X, Save, Monitor, Mail, Smartphone, Bell, Check } from 'lucide-react';
import { notificationService } from '../services/notificationService';
import type { NotificationPreferences } from '../types/notification';

interface Props {
  onClose: () => void;
  onSuccess?: () => void;
}

export const NotificationPreferencesModal: React.FC<Props> = ({ onClose, onSuccess }) => {
  const { showNotice } = useAppDialog();
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    inAppEnabled: true,
    emailEnabled: true,
    smsEnabled: true,
    invoiceNotifications: true,
    contractNotifications: true,
    paymentNotifications: true,
    disputeNotifications: true,
    chatNotifications: true,
    systemNotifications: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    async function loadPreferences() {
      try {
        setLoading(true);
        const data = await notificationService.getPreferences();
        setPrefs(data);
      } catch (err) {
        console.error('Error loading preferences:', err);
      } finally {
        setLoading(false);
      }
    }
    loadPreferences();
  }, []);

  const handleToggle = (key: keyof NotificationPreferences) => {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await notificationService.updatePreferences(prefs);
      setSavedSuccess(true);
      if (onSuccess) onSuccess();
      setTimeout(() => {
        onClose();
      }, 800);
    } catch (err: unknown) {
      await showNotice({ title: 'Chưa lưu được cài đặt', message: err instanceof Error ? err.message : 'Vui lòng thử lại.', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-content" style={{ maxWidth: 560, borderRadius: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: '#e6f4ea', color: '#167c5a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Bell size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#0f172a' }}>
                Cài đặt Kênh Nhận Thông báo
              </h3>
              <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                Tùy chỉnh nhận thông báo qua Web In-App, Email và Tin nhắn SMS/Zalo
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
            Đang tải cài đặt thông báo...
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {/* Section 1: Channels */}
            <div style={{ marginBottom: 20 }}>
              <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                1. Kênh tiếp nhận thông báo
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* In-app */}
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Monitor size={18} color="#167c5a" />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>Hệ thống Web (In-App)</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Hiển thị chuông thông báo nổi trên trình duyệt và thanh Header</div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs.inAppEnabled}
                    onChange={() => handleToggle('inAppEnabled')}
                    style={{ width: 18, height: 18, accentColor: '#167c5a' }}
                  />
                </label>

                {/* Email */}
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Mail size={18} color="#0284c7" />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>Hòm thư điện tử (Email)</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Gửi thư xác nhận hợp đồng, hóa đơn và biên nhận đóng tiền về hòm thư</div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs.emailEnabled}
                    onChange={() => handleToggle('emailEnabled')}
                    style={{ width: 18, height: 18, accentColor: '#167c5a' }}
                  />
                </label>

                {/* SMS */}
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Smartphone size={18} color="#d97706" />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>Tin nhắn SMS / Zalo ZNS</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Gửi tin nhắn khẩn cấp nhắc nợ tiền phòng và cảnh báo quan trọng tới SĐT</div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs.smsEnabled}
                    onChange={() => handleToggle('smsEnabled')}
                    style={{ width: 18, height: 18, accentColor: '#167c5a' }}
                  />
                </label>
              </div>
            </div>

            {/* Section 2: Categories */}
            <div style={{ marginBottom: 20 }}>
              <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                2. Loại sự kiện muốn nhận
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', color: '#1e293b', background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={prefs.invoiceNotifications}
                    onChange={() => handleToggle('invoiceNotifications')}
                    style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                  />
                  <span>Hóa đơn tiền trọ định kỳ</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', color: '#1e293b', background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={prefs.contractNotifications}
                    onChange={() => handleToggle('contractNotifications')}
                    style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                  />
                  <span>Hợp đồng & Ký số SmartCA</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', color: '#1e293b', background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={prefs.paymentNotifications}
                    onChange={() => handleToggle('paymentNotifications')}
                    style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                  />
                  <span>Thanh toán & Đặt cọc VNPAY</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', color: '#1e293b', background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={prefs.disputeNotifications}
                    onChange={() => handleToggle('disputeNotifications')}
                    style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                  />
                  <span>Tranh chấp hợp đồng</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', color: '#1e293b', background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={prefs.chatNotifications}
                    onChange={() => handleToggle('chatNotifications')}
                    style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                  />
                  <span>Tin nhắn trực tiếp</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', color: '#1e293b', background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={prefs.systemNotifications}
                    onChange={() => handleToggle('systemNotifications')}
                    style={{ accentColor: '#167c5a', width: 16, height: 16 }}
                  />
                  <span>Cảnh báo & Hệ thống</span>
                </label>
              </div>
            </div>

            {savedSuccess && (
              <div style={{ margin: '12px 0', padding: '10px 14px', background: '#dcfce7', color: '#166534', borderRadius: 8, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Check size={16} /> Đã lưu cài đặt kênh nhận thông báo thành công!
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}>
              <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving} style={{ padding: '8px 18px', borderRadius: 8 }}>
                Hủy
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ padding: '8px 20px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Save size={16} /> {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
