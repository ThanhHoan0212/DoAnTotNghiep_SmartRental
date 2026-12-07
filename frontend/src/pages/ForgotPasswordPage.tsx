import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import { ApiError } from '../services/api';
import AuthIntro from '../components/AuthIntro';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!email.trim()) {
      setError('Vui lòng nhập địa chỉ Gmail đã đăng ký');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.forgotPassword({ email: email.trim() });
      setStep(2);
      setCooldown(30);
      setSuccess(`Mã OTP 6 chữ số đã được gửi tới ${email.trim()}. Vui lòng kiểm tra hộp thư Gmail (kể cả mục Spam).`);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message || 'Không thể gửi mã OTP khôi phục mật khẩu');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || isSubmitting) return;
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);
    try {
      await authService.forgotPassword({ email: email.trim() });
      setCooldown(30);
      setSuccess(`Đã gửi lại mã OTP mới tới ${email.trim()}.`);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message || 'Không thể gửi lại mã OTP');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError('Mã OTP phải gồm đúng 6 chữ số');
      return;
    }
    if (newPassword.length < 6) {
      setError('Mật khẩu mới phải có tối thiểu 6 ký tự');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.resetPassword({
        email: email.trim(),
        token: otpCode.trim(),
        newPassword,
      });
      setSuccess('Đặt lại mật khẩu thành công! Đang chuyển về trang đăng nhập...');
      window.setTimeout(() => navigate('/login', { replace: true }), 1500);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message || 'Đặt lại mật khẩu thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <AuthIntro />
        <div className="auth-card">
          <span className="section-label">Khôi phục tài khoản</span>
          <h1>Quên mật khẩu</h1>
          <p>
            {step === 1
              ? 'Nhập địa chỉ Gmail của tài khoản để nhận mã OTP 6 chữ số đặt lại mật khẩu.'
              : `Nhập mã OTP 6 chữ số đã gửi về ${email.trim()} và tạo mật khẩu mới.`}
          </p>

          {error && (
            <div style={{
              background: '#fee2e2',
              color: '#b91c1c',
              padding: '10px 14px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '14px',
              border: '1px solid #f87171',
            }}>
              {error}
            </div>
          )}

          {success && (
            <div style={{
              background: '#dcfce7',
              color: '#166534',
              padding: '10px 14px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '14px',
              border: '1px solid #86efac',
            }}>
              {success}
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={handleSendOtp}>
              <label>
                Email tài khoản *
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="example@gmail.com"
                  required
                  disabled={isSubmitting}
                />
              </label>

              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={isSubmitting}
                style={{ opacity: isSubmitting ? 0.7 : 1 }}
              >
                {isSubmitting ? 'Đang gửi mã OTP...' : 'Gửi mã OTP về Gmail'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword}>
              <label>
                Mã OTP (6 chữ số từ Gmail) *
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Nhập 6 chữ số OTP"
                  required
                  disabled={isSubmitting}
                  style={{ letterSpacing: '6px', fontWeight: 700, fontSize: '18px', textAlign: 'center' }}
                />
              </label>

              <label>
                Mật khẩu mới *
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  required
                  disabled={isSubmitting}
                />
              </label>

              <label>
                Xác nhận mật khẩu mới *
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  required
                  disabled={isSubmitting}
                />
              </label>

              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={isSubmitting}
                style={{ opacity: isSubmitting ? 0.7 : 1 }}
              >
                {isSubmitting ? 'Đang xử lý...' : 'Xác nhận đặt lại mật khẩu'}
              </button>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '14px', fontSize: '13px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setOtpCode('');
                    setError(null);
                    setSuccess(null);
                  }}
                  style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', padding: 0 }}
                >
                  ← Đổi email khác
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={cooldown > 0 || isSubmitting}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: cooldown > 0 ? '#94a3b8' : '#167c5a',
                    fontWeight: 600,
                    cursor: cooldown > 0 ? 'not-allowed' : 'pointer',
                    padding: 0,
                  }}
                >
                  {cooldown > 0 ? `Gửi lại mã (${cooldown}s)` : 'Gửi lại mã OTP'}
                </button>
              </div>
            </form>
          )}

          <p className="auth-switch" style={{ marginTop: '20px' }}>
            Đã nhớ mật khẩu? <Link to="/login">Quay lại đăng nhập</Link>
          </p>
        </div>
      </div>
    </main>
  );
}

