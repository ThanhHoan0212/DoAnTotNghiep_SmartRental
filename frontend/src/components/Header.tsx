import { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Building2, ChevronDown, ShieldCheck, Menu, X, UserRound, LogOut, Bell, BadgeCheck, LifeBuoy, Settings } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { NotificationBell } from './NotificationBell';
import { notificationService } from '../services/notificationService';
import type { NavBadges } from '../types/notification';
import './Header.css';

const EMPTY_BADGES: NavBadges = { unreadChatCount: 0, newContractsCount: 0, newInvoicesCount: 0, totalUnreadCount: 0 };

export default function Header() {
  const { user, isAuthenticated, logout } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [badgeState, setBadgeState] = useState({ owner: '', data: EMPTY_BADGES });
  const headerRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const isLandlord = user?.role === 'LANDLORD';
  const badges = badgeState.owner === user?.id ? badgeState.data : EMPTY_BADGES;
  const closeMenus = () => { setDropdownOpen(false); setNavigationOpen(false); };

  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    let generation = 0;
    const owner = user.id;
    const refresh = async () => {
      const request = ++generation;
      try {
        const data = await notificationService.getNavBadges();
        if (request === generation) setBadgeState({ owner, data });
      } catch { /* Navigation remains usable when badge refresh fails. */ }
    };
    void refresh();
    const unsubscribe = notificationService.onUpdate(refresh);
    const disconnect = notificationService.watchUpdates();
    return () => {
      generation++;
      unsubscribe();
      disconnect();
    };
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) closeMenus();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const trigger = headerRef.current?.querySelector<HTMLButtonElement>(
        '.header-account[aria-expanded="true"], .header-navigation-toggle[aria-expanded="true"]');
      closeMenus();
      trigger?.focus();
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, []);

  const handleLogout = async () => {
    closeMenus();
    await logout();
    navigate('/login');
  };
  const count = (value: number, label: string) => value > 0
    ? <span className="nav-badge" aria-label={`${value} ${label}`}>{value > 99 ? '99+' : value}</span> : null;

  return <header className="header site-header" ref={headerRef}>
    <div className="container header-content">
      <Link to="/" className="logo" onClick={closeMenus} aria-label="SmartRental — Trang chủ">
        <span className="logo-mark"><Building2 size={21} aria-hidden="true" /></span>SmartRental
      </Link>
      <nav id="site-navigation" className={`nav site-navigation ${navigationOpen ? 'is-open' : ''}`} aria-label="Điều hướng chính">
        <NavLink to="/rooms" onClick={closeMenus}>Tìm phòng</NavLink>
        <NavLink to="/favorites" onClick={closeMenus}>Đã lưu</NavLink>
        {(isLandlord || user?.role === 'ADMIN') && <NavLink to="/my-rooms" onClick={closeMenus}>Tin của tôi</NavLink>}
        {isLandlord && <NavLink to="/post-room" className="navigation-post" onClick={closeMenus}>Đăng tin mới</NavLink>}
        {isAuthenticated && <>
          <NavLink to="/contracts" className="nav-item-badge-wrap" onClick={closeMenus}>Hợp đồng{count(badges.newContractsCount, 'hợp đồng mới')}</NavLink>
          <NavLink to="/invoices" className="nav-item-badge-wrap" onClick={closeMenus}>Hóa đơn{count(badges.newInvoicesCount, 'hóa đơn mới')}</NavLink>
          <NavLink to="/chat" className="nav-item-badge-wrap" onClick={closeMenus}>Tin nhắn{count(badges.unreadChatCount, 'tin nhắn chưa đọc')}</NavLink>
        </>}
      </nav>
      <div className="header-actions">
        {isLandlord && <Link to="/post-room" className="btn btn-primary header-post" onClick={closeMenus}>Đăng tin</Link>}
        {isAuthenticated && <NotificationBell key={user?.id} unreadCount={badges.totalUnreadCount} />}
        {isAuthenticated && user ? <div className="user-menu">
          <button type="button" className="header-account" onClick={() => { setDropdownOpen(!dropdownOpen); setNavigationOpen(false); }}
            aria-label={`Tài khoản ${user.fullName}`} aria-expanded={dropdownOpen} aria-controls="header-account-menu">
            <span className="header-account-avatar" style={user.avatarUrl ? { backgroundImage: `url(${user.avatarUrl})` } : undefined}>
              {!user.avatarUrl && (user.fullName?.[0]?.toUpperCase() || 'U')}
            </span>
            <span className="header-account-name">{user.fullName}</span>
            {user.isIdentityVerified && <ShieldCheck className="header-account-check" size={15} aria-label="Đã xác minh danh tính" />}
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          {dropdownOpen && <div id="header-account-menu" className="header-profile-menu">
            <div className="header-profile-summary"><strong>{user.fullName}</strong><span>{user.email}</span></div>
            <Link to="/profile" onClick={closeMenus}><UserRound size={17} />Tài khoản</Link>
            <Link to="/ekyc" onClick={closeMenus}><BadgeCheck size={17} />Xác minh danh tính</Link>
            <Link to="/notifications" onClick={closeMenus}><Bell size={17} />Thông báo</Link>
            <Link to="/support" onClick={closeMenus}><LifeBuoy size={17} />Yêu cầu hỗ trợ</Link>
            {user.role === 'ADMIN' && <Link to="/admin" onClick={closeMenus}><Settings size={17} />Quản trị</Link>}
            <button type="button" className="header-logout" onClick={() => void handleLogout()}><LogOut size={17} />Đăng xuất</button>
          </div>}
        </div> : <>
          <Link to="/login" className="login-link" onClick={closeMenus}>Đăng nhập</Link>
          <Link to="/register" className="btn btn-primary header-register" onClick={closeMenus}>Đăng ký</Link>
        </>}
        <button type="button" className="header-navigation-toggle" onClick={() => { setNavigationOpen(!navigationOpen); setDropdownOpen(false); }}
          aria-label={navigationOpen ? 'Đóng menu' : 'Mở menu'} aria-expanded={navigationOpen} aria-controls="site-navigation">
          {navigationOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
    </div>
  </header>;
}
