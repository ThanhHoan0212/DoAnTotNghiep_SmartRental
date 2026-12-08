import { useState, useEffect, useRef, type FormEvent } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import AuthIntro from '../components/AuthIntro';

export default function LoginPage() {
  const [email, setEmail] = useState(() => {
    try { return localStorage.getItem('savedEmail') || ''; } catch { return ''; }
  });
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
  const redirectPath = from?.pathname?.startsWith('/') && !from.pathname.startsWith('//')
    ? from.pathname + (from.search || '') + (from.hash || '') : user?.role === 'ADMIN' ? '/admin' : '/';

  useEffect(() => {
    if (isAuthenticated) navigate(redirectPath, { replace: true });
  }, [isAuthenticated, navigate, redirectPath]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    setError(null);
    if (!email.trim() || !password) {
      setError('Vui lòng nhập email và mật khẩu.');
      return;
    }
    submitting.current = true;
    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      try {
        if (rememberMe) localStorage.setItem('savedEmail', email.trim());
        else localStorage.removeItem('savedEmail');
      } catch { /* Remembering the email is optional and must not fail a valid login. */ }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa đăng nhập được. Vui lòng thử lại.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  return <main className="auth-page">
    <div className="auth-layout"><AuthIntro />
      <div className="auth-card">
        <span className="section-label">Chào mừng trở lại</span>
        <h1>Đăng nhập</h1>
        <p>Đăng nhập bằng email và mật khẩu của bạn.</p>
        {error && <div className="inline-action-error" role="alert">{error}</div>}
        <form onSubmit={handleLogin} aria-busy={isSubmitting}>
          <label htmlFor="login-email">Email
            <input id="login-email" name="email" type="email" autoComplete="username" value={email}
              onChange={event => setEmail(event.target.value)} placeholder="Nhập email" required disabled={isSubmitting} />
          </label>
          <label htmlFor="login-password">Mật khẩu
            <input id="login-password" name="password" type="password" autoComplete="current-password" value={password}
              onChange={event => setPassword(event.target.value)} placeholder="Nhập mật khẩu" required disabled={isSubmitting} />
          </label>
          <div className="form-options">
            <label className="remember"><input type="checkbox" checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} disabled={isSubmitting} />Ghi nhớ email</label>
            <Link to="/forgot-password">Quên mật khẩu?</Link>
          </div>
          <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
            {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
        </form>
        <p className="auth-footer">Chưa có tài khoản? <Link to="/register">Đăng ký</Link></p>
      </div>
    </div>
  </main>;
}
