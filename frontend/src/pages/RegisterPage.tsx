import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';
import type { Role } from '../types/auth';
import { ApiError } from '../services/api';

import AuthIntro from '../components/AuthIntro';

export default function RegisterPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('TENANT');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { register } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const validateForm = () => {
    if (!fullName.trim() || !email.trim() || !password) {
      setError('Vui lòng điền đầy đủ các trường thông tin bắt buộc (*)');
      return false;
    }
    if (password.length < 6) {
      setError('Mật khẩu phải có tối thiểu 6 ký tự');
      return false;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return false;
    }
    if (phone.trim() && !/^(0|\+84)[3|5|7|8|9][0-9]{8}$/.test(phone.trim())) {
      setError('Số điện thoại không đúng định dạng Việt Nam (10 số)');
      return false;
    }
    return true;
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      await authService.sendRegisterOtp({
        email: email.trim(),
        phone: phone.trim() ? phone.trim() : undefined,
      });
      setStep(2);
      setCooldown(30);
      setNotice(`Mã OTP 6 chữ số đã được gửi tới Gmail ${email.trim()}. Vui lòng kiểm tra hộp thư (kể cả mục Spam).`);
    } catch (err: any) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err?.message || 'Không thể gửi mã OTP xác thực email');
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
      await authService.sendRegisterOtp({
        email: email.trim(),
        phone: phone.trim() ? phone.trim() : undefined,
      });
      setCooldown(30);
      setNotice(`Đã gửi lại mã OTP mới tới Gmail ${email.trim()}.`);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message || 'Không thể gửi lại mã OTP');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError('Mã OTP phải gồm đúng 6 chữ số');
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() ? phone.trim() : undefined,
        role,
        password,
        otpCode: otpCode.trim(),
      });

      navigate('/', { replace: true });
    } catch (err: any) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err?.message || 'Đăng ký không thành công, vui lòng thử lại');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-layout"><AuthIntro />
      <div className="auth-card">
        <span className="section-label">Bắt đầu</span>

        <h1>Tạo tài khoản</h1>

        <p>
          {step === 1
            ? 'Đăng ký tài khoản SmartRental và xác thực bằng mã OTP gửi về Gmail.'
            : `Nhập mã OTP 6 chữ số đã gửi về ${email.trim()} để hoàn tất tạo tài khoản.`}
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
              Họ và tên *
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                required
                disabled={isSubmitting}
              />
            </label>

            <label>
              Email (Gmail nhận mã OTP) *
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
              Số điện thoại
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0987654321"
                disabled={isSubmitting}
              />
            </label>

            <label>
              Bạn là
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                disabled={isSubmitting}
              >
                <option value="TENANT">Người thuê phòng</option>
                <option value="LANDLORD">Chủ nhà / Cho thuê</option>
              </select>
            </label>

            <label>
              Mật khẩu *
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                required
                disabled={isSubmitting}
              />
            </label>

            <label>
              Xác nhận mật khẩu *
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu"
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
              {isSubmitting ? 'Đang gửi mã OTP...' : 'Tiếp tục (Gửi mã OTP về Gmail)'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmRegister}>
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
              {isSubmitting ? 'Đang tạo tài khoản...' : 'Xác nhận & Tạo tài khoản'}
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
                ← Sửa thông tin đăng ký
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

        <p className="auth-footer">
          Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
        </p>
      </div>
      </div>
    </main>
  );
}
