import { Link, useLocation } from 'react-router-dom';

export default function SiteFooter() {
  const { pathname } = useLocation();
  if (/^\/(admin|chat)(\/|$)/.test(pathname)) return null;
  return <footer className="site-footer">
    <div className="container site-footer-content">
      <div><Link to="/" className="site-footer-brand">SmartRental</Link><p>Tìm phòng phù hợp. Kết nối trực tiếp với chủ phòng.</p></div>
      <nav aria-label="Liên kết cuối trang"><Link to="/rooms">Tìm phòng</Link><Link to="/favorites">Tin đã lưu</Link><Link to="/support">Hỗ trợ</Link></nav>
      <small>© {new Date().getFullYear()} SmartRental</small>
    </div>
  </footer>;
}
