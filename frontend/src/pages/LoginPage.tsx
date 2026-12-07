import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';
import { ApiError } from '../services/api';
import AuthIntro from '../components/AuthIntro';

export default function LoginPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
  const redirectPath = from?.pathname?.startsWith('/') && !from.pathname.startsWith('//')
    ? from.pathname + (from.search || '') + (from.hash || '') : user?.role === 'ADMIN' ? '/admin' : '/';

  useEffect(() => {
    if (isAuthenticated) {
      navigate(redirectPath, { replace: true });
    }
  }, [isAuthenticated, navigate, redirectPath]);

  useEffect(() => {
    const savedEmail = localStorage.getItem('savedEmail');
    if (savedEmail) {
      setEmail(savedEmail);
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.sendLoginOtp({ email: email.trim(), password });
      setStep(2);
      setCooldown(30);
      setNotice(`Mã OTP 6 chữ số đã được gửi tới Gmail ${email.trim()}. Vui lòng kiểm tra hộp thư (kể cả mục Spam).`);
    } catch (err: any) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err?.message || 'Không thể gửi mã OTP đăng nhập, vui lòng thử lại');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || isSubmitting) return;
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      await authService.sendLoginOtp({ email: email.trim(), password });
      setCooldown(30);
      setNotice(`Đã gửi lại mã OTP mới tới Gmail ${email.trim()}.`);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message || 'Không thể gửi lại mã OTP');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError('Mã OTP phải gồm đúng 6 chữ số');
      return;
    }

    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password, otpCode: otpCode.trim() });

      if (rememberMe) {
        localStorage.setItem('savedEmail', email.trim());
      } else {
        localStorage.removeItem('savedEmail');
      }
    } catch (err: any) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err?.message || 'Đăng nhập không thành công, vui lòng thử lại');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const fillAdminAccount = () => {
    setStep(1);
    setOtpCode('');
    setEmail('admin@phongtro.vn');
    setPassword('Admin@123');
    setError(null);
    setNotice(null);
  };

  return (
    <main className="auth-page">
      <div className="auth-layout"><AuthIntro />
      <div className="auth-card">
        <span className="section-label">Chào mừng trở lại</span>

        <h1>Đăng nhập</h1>

        <p>
          {step === 1
            ? 'Đăng nhập bằng email, mật khẩu và xác thực mã OTP gửi về Gmail.'
            : `Nhập mã OTP 6 chữ số đã gửi về ${email.trim()} để hoàn tất đăng nhập.`}
        </p>

        {error && (
          <div className="alert alert-error" style={{
            background: '#fee2e2',
            color: '#b91c1c',
            padding: '10px 14px',
            borderRadius: '6px',
            marginBottom: '16px',
            fontSize: '14px',
            border: '1px solid #f87171'
          }}>
            {error}
          </div>
        )}

        {notice && (
          <div style={{
            background: '#dcfce7',
            color: '#166534',
            padding: '10px 14px',
            borderRadius: '6px',
            marginBottom: '16px',
            fontSize: '14px',
            border: '1px solid #86efac'
          }}>
            {notice}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleRequestOtp}>
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@gmail.com"
                required
                disabled={isSubmitting}
              />
            </label>

            <label>
              Mật khẩu
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu"
                required
                disabled={isSubmitting}
              />
            </label>

            <div className="form-options">
              <label className="remember">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                Ghi nhớ đăng nhập
              </label>

              <Link to="/forgot-password">
                Quên mật khẩu?
              </Link>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={isSubmitting}
              style={{ opacity: isSubmitting ? 0.7 : 1 }}
            >
              {isSubmitting ? 'Đang gửi mã OTP...' : 'Tiếp tục (Nhận mã OTP qua Gmail)'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmLogin}>
            <label>
              Mã OTP (6 chữ số từ Gmail)
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="Nhập 6 chữ số OTP"
                required
                autoFocus
                disabled={isSubmitting}
                style={{ letterSpacing: '6px', fontWeight: 700, fontSize: '18px', textAlign: 'center' }}
              />
            </label>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={isSubmitting}
              style={{ opacity: isSubmitting ? 0.7 : 1 }}
            >
              {isSubmitting ? 'Đang xác thực...' : 'Xác nhận đăng nhập'}
            </button>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '14px', fontSize: '13px' }}>
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setOtpCode('');
                  setError(null);
                  setNotice(null);
                }}
                style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', padding: 0 }}
              >
                ← Quay lại nhập mật khẩu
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

        {/* Khối tiện ích demo đồ án */}
        <div style={{ marginTop: '16px', textAlign: 'center' }}>
          <button
            type="button"
            onClick={fillAdminAccount}
            style={{
              background: 'none',
              border: '1px dashed #167c5a',
              color: '#167c5a',
              padding: '6px 12px',
              borderRadius: '6px',
              fontSize: '12px',
              cursor: 'pointer',
              fontWeight: 500
            }}
          >
            ⚡ Demo: Điền tài khoản Admin (admin@phongtro.vn)
          </button>
        </div>

        <p className="auth-footer">
          Chưa có tài khoản? <Link to="/register">Đăng ký</Link>
        </p>
      </div>
      </div>
    </main>
  );
}
