import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { userService } from '../services/userService';
import { ApiError } from '../services/api';

export default function ProfilePage() {
  const { user, updateUser } = useAuth();

  // Tab state: 'info' | 'password'
  const [activeTab, setActiveTab] = useState<'info' | 'password'>('info');

  // Profile Form state
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Password Form state (2 bước với OTP Gmail)
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStep, setPasswordStep] = useState<1 | 2>(1);
  const [passwordOtp, setPasswordOtp] = useState('');
  const [passwordOtpCooldown, setPasswordOtpCooldown] = useState(0);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  useEffect(() => {
    if (passwordOtpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setPasswordOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [passwordOtpCooldown]);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setPhone(user.phone || '');
      setAvatarUrl(user.avatarUrl || '');
    }
  }, [user]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);

    if (!fullName.trim()) {
      setProfileMsg({ type: 'error', text: 'Họ và tên không được để trống' });
      return;
    }

    setIsSavingProfile(true);
    try {
      await updateUser({
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        avatarUrl: avatarUrl.trim() || undefined,
      });
      setProfileMsg({ type: 'success', text: 'Cập nhật thông tin cá nhân thành công!' });
    } catch (err: any) {
      const text = err instanceof ApiError ? err.message : err?.message || 'Không thể cập nhật hồ sơ';
      setProfileMsg({ type: 'error', text });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleRequestChangePasswordOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);

    if (!oldPassword || !newPassword) {
      setPasswordMsg({ type: 'error', text: 'Vui lòng nhập đầy đủ mật khẩu cũ và mới' });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordMsg({ type: 'error', text: 'Mật khẩu mới phải có tối thiểu 6 ký tự' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'Mật khẩu xác nhận không khớp' });
      return;
    }

    setIsSavingPassword(true);
    try {
      await userService.sendChangePasswordOtp({ oldPassword });
      setPasswordStep(2);
      setPasswordOtpCooldown(30);
      setPasswordMsg({
        type: 'success',
        text: `Mã OTP 6 chữ số đã được gửi về Gmail ${user?.email}. Vui lòng nhập mã OTP để xác nhận đổi mật khẩu.`,
      });
    } catch (err: any) {
      const text = err instanceof ApiError ? err.message : err?.message || 'Không thể gửi mã OTP đổi mật khẩu';
      setPasswordMsg({ type: 'error', text });
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleResendChangePasswordOtp = async () => {
    if (passwordOtpCooldown > 0 || isSavingPassword) return;
    setPasswordMsg(null);
    setIsSavingPassword(true);
    try {
      await userService.sendChangePasswordOtp({ oldPassword });
      setPasswordOtpCooldown(30);
      setPasswordMsg({ type: 'success', text: `Đã gửi lại mã OTP mới về Gmail ${user?.email}.` });
    } catch (err: any) {
      const text = err instanceof ApiError ? err.message : err?.message || 'Không thể gửi lại mã OTP';
      setPasswordMsg({ type: 'error', text });
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);

    if (!/^\d{6}$/.test(passwordOtp.trim())) {
      setPasswordMsg({ type: 'error', text: 'Mã OTP phải gồm đúng 6 chữ số' });
      return;
    }

    setIsSavingPassword(true);
    try {
      await userService.changePassword({ oldPassword, newPassword, otpCode: passwordOtp.trim() });
      setPasswordMsg({ type: 'success', text: 'Đổi mật khẩu thành công! Vui lòng ghi nhớ mật khẩu mới.' });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOtp('');
      setPasswordStep(1);
    } catch (err: any) {
      const text = err instanceof ApiError ? err.message : err?.message || 'Không thể đổi mật khẩu';
      setPasswordMsg({ type: 'error', text });
    } finally {
      setIsSavingPassword(false);
    }
  };

  const getRoleBadge = (role?: string) => {
    switch (role) {
      case 'ADMIN':
        return { label: 'Quản trị viên', bg: '#fee2e2', color: '#991b1b' };
      case 'LANDLORD':
        return { label: 'Chủ nhà', bg: '#e0f2fe', color: '#075985' };
      case 'TENANT':
      default:
        return { label: 'Người thuê', bg: '#dcfce7', color: '#166534' };
    }
  };

  const roleInfo = getRoleBadge(user?.role);

  return (
    <main className="page profile-page" style={{ padding: '40px 0', minHeight: '80vh' }}>
      <div className="container" style={{ maxWidth: '800px', margin: '0 auto' }}>
        {/* Header Hồ Sơ */}
        <div className="profile-identity-card" style={{
          display: 'flex',
          alignItems: 'center',
          gap: '24px',
          background: '#ffffff',
          padding: '32px',
          borderRadius: '12px',
          marginBottom: '28px',
          border: '1px solid #e8ecef'
        }}>
          <div style={{
            width: '80px',
            height: '80px',
            borderRadius: '50%',
            background: user?.avatarUrl ? `url(${user.avatarUrl}) center/cover` : '#167c5a',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '32px',
            fontWeight: 700,
            flexShrink: 0
          }}>
            {!user?.avatarUrl && (user?.fullName ? user.fullName[0].toUpperCase() : 'U')}
          </div>

          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '24px', margin: 0, fontWeight: 700 }}>{user?.fullName}</h1>
              <span style={{
                fontSize: '12px',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '12px',
                background: roleInfo.bg,
                color: roleInfo.color
              }}>
                {roleInfo.label}
              </span>

              {user?.isIdentityVerified ? (
                <span style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '12px',
                  background: '#ecfdf5',
                  color: '#059669',
                  border: '1px solid #a7f3d0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}>
                  ✓ Đã eKYC ({user.ekycConfidenceScore?.toFixed(1) || 90}%)
                </span>
              ) : (
                <Link
                  to="/ekyc"
                  style={{
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '3px 10px',
                    borderRadius: '12px',
                    background: '#fef3c7',
                    color: '#d97706',
                    border: '1px solid #fde68a',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  🛡️ Chưa eKYC (Bấm xác thực)
                </Link>
              )}
            </div>
            <p style={{ margin: '6px 0 0 0', color: '#738174', fontSize: '14px' }}>
              {user?.email} • Tham gia từ {user?.createdAt ? new Date(user.createdAt).toLocaleDateString('vi-VN') : 'Gần đây'}
            </p>
          </div>
        </div>

        {/* Tab chuyển đổi */}
        <div className="profile-tabs" style={{
          display: 'flex',
          gap: '12px',
          borderBottom: '2px solid #dde5dc',
          marginBottom: '28px'
        }}>
          <button
            type="button"
            onClick={() => setActiveTab('info')}
            style={{
              padding: '12px 20px',
              fontWeight: 600,
              fontSize: '15px',
              border: 'none',
              background: 'none',
              borderBottom: activeTab === 'info' ? '3px solid #167c5a' : '3px solid transparent',
              color: activeTab === 'info' ? '#167c5a' : '#738174',
              cursor: 'pointer',
              marginBottom: '-2px'
            }}
          >
            Thông tin tài khoản
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('password')}
            style={{
              padding: '12px 20px',
              fontWeight: 600,
              fontSize: '15px',
              border: 'none',
              background: 'none',
              borderBottom: activeTab === 'password' ? '3px solid #167c5a' : '3px solid transparent',
              color: activeTab === 'password' ? '#167c5a' : '#738174',
              cursor: 'pointer',
              marginBottom: '-2px'
            }}
          >
            Đổi mật khẩu
          </button>
        </div>

        {/* Nội dung Tab 1: Thông tin tài khoản */}
        {activeTab === 'info' && (
          <div style={{
            background: '#ffffff',
            padding: '28px',
            borderRadius: '12px',
            border: '1px solid #e8ecef'
          }}>
            {/* Thẻ trạng thái eKYC */}
            <div style={{
              background: user?.isIdentityVerified ? '#f0fdf4' : '#fffbeb',
              border: `1px solid ${user?.isIdentityVerified ? '#bbf7d0' : '#fde68a'}`,
              borderRadius: '10px',
              padding: '16px 20px',
              marginBottom: '24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <span style={{ fontSize: '26px' }}>
                  {user?.isIdentityVerified ? '🛡️' : '⚠️'}
                </span>
                <div>
                  <div style={{
                    fontWeight: 700,
                    fontSize: '14px',
                    color: user?.isIdentityVerified ? '#166534' : '#92400e',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}>
                    <span>{user?.isIdentityVerified ? 'Đã xác thực danh tính điện tử (eKYC)' : 'Chưa xác thực danh tính (eKYC)'}</span>
                    {user?.isIdentityVerified && user?.ekycConfidenceScore && (
                      <span style={{
                        fontSize: '11px',
                        background: '#dcfce7',
                        color: '#15803d',
                        padding: '2px 8px',
                        borderRadius: '12px',
                        fontWeight: 700,
                      }}>
                        Độ tin cậy: {user.ekycConfidenceScore.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '13px', color: user?.isIdentityVerified ? '#15803d' : '#b45309', marginTop: '2px' }}>
                    {user?.isIdentityVerified
                      ? `Số CCCD: ${user.idCardNumber || '***'} • Chủ thẻ: ${user.idCardName || user.fullName} • Ngày duyệt: ${user.ekycVerifiedAt ? new Date(user.ekycVerifiedAt).toLocaleDateString('vi-VN') : 'Đã xác thực'}`
                      : 'Bạn cần hoàn tất định danh eKYC qua CCCD và khuôn mặt (> 85%) để đăng tin hoặc gửi yêu cầu thuê phòng.'}
                  </div>
                </div>
              </div>

              <Link
                to="/ekyc"
                style={{
                  background: user?.isIdentityVerified ? '#167c5a' : '#d97706',
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: '13px',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {user?.isIdentityVerified ? 'Xem chi tiết eKYC →' : 'Xác thực ngay →'}
              </Link>
            </div>

            {profileMsg && (
              <div style={{
                background: profileMsg.type === 'success' ? '#dcfce7' : '#fee2e2',
                color: profileMsg.type === 'success' ? '#166534' : '#b91c1c',
                padding: '12px 16px',
                borderRadius: '8px',
                marginBottom: '20px',
                fontSize: '14px',
                border: `1px solid ${profileMsg.type === 'success' ? '#86efac' : '#f87171'}`
              }}>
                {profileMsg.text}
              </div>
            )}

            <form onSubmit={handleUpdateProfile}>
              <div style={{ marginBottom: '18px' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                  Địa chỉ Email (Không thể thay đổi)
                </label>
                <input
                  type="email"
                  value={user?.email || ''}
                  disabled
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #dde5dc',
                    background: '#f1f5f9',
                    color: '#738174'
                  }}
                />
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                  Họ và tên *
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nhập họ và tên"
                  required
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #d5dfd3'
                  }}
                />
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ví dụ: 0987654321"
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #d5dfd3'
                  }}
                />
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                  Đường dẫn ảnh đại diện (Avatar URL)
                </label>
                <input
                  type="url"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.jpg"
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #d5dfd3'
                  }}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSavingProfile}
                style={{ minWidth: '160px' }}
              >
                {isSavingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </form>
          </div>
        )}

        {/* Nội dung Tab 2: Đổi mật khẩu */}
        {activeTab === 'password' && (
          <div style={{
            background: '#ffffff',
            padding: '28px',
            borderRadius: '12px',
            border: '1px solid #e8ecef'
          }}>
            {passwordMsg && (
              <div style={{
                background: passwordMsg.type === 'success' ? '#dcfce7' : '#fee2e2',
                color: passwordMsg.type === 'success' ? '#166534' : '#b91c1c',
                padding: '12px 16px',
                borderRadius: '8px',
                marginBottom: '20px',
                fontSize: '14px',
                border: `1px solid ${passwordMsg.type === 'success' ? '#86efac' : '#f87171'}`
              }}>
                {passwordMsg.text}
              </div>
            )}

            {passwordStep === 1 ? (
              <form onSubmit={handleRequestChangePasswordOtp}>
                <div style={{ marginBottom: '18px' }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                    Mật khẩu hiện tại *
                  </label>
                  <input
                    type="password"
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    placeholder="Nhập mật khẩu hiện tại"
                    required
                    disabled={isSavingPassword}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '18px' }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                    Mật khẩu mới *
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    required
                    disabled={isSavingPassword}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '24px' }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                    Xác nhận mật khẩu mới *
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    required
                    disabled={isSavingPassword}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3'
                    }}
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSavingPassword}
                  style={{ minWidth: '200px' }}
                >
                  {isSavingPassword ? 'Đang gửi mã OTP...' : 'Tiếp tục (Gửi mã OTP về Gmail)'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleChangePassword}>
                <div style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '14px' }}>
                    Mã OTP (6 chữ số đã gửi về {user?.email}) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={passwordOtp}
                    onChange={(e) => setPasswordOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="Nhập 6 chữ số OTP"
                    required
                    autoFocus
                    disabled={isSavingPassword}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: '8px',
                      border: '1px solid #d5dfd3',
                      letterSpacing: '6px',
                      fontWeight: 700,
                      fontSize: '18px',
                      textAlign: 'center',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isSavingPassword}
                    style={{ minWidth: '180px' }}
                  >
                    {isSavingPassword ? 'Đang đổi mật khẩu...' : 'Xác nhận đổi mật khẩu'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={passwordOtpCooldown > 0 || isSavingPassword}
                    onClick={handleResendChangePasswordOtp}
                  >
                    {passwordOtpCooldown > 0 ? `Gửi lại OTP (${passwordOtpCooldown}s)` : 'Gửi lại mã OTP'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPasswordStep(1);
                      setPasswordOtp('');
                      setPasswordMsg(null);
                    }}
                    style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', fontSize: '14px' }}
                  >
                    ← Quay lại
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
