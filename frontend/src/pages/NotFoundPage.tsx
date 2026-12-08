import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return <main className="page"><div className="container not-found-page">
    <span className="section-label">404</span><h1>Không tìm thấy trang</h1>
    <p>Đường dẫn có thể đã thay đổi hoặc không còn tồn tại.</p>
    <div><Link className="btn btn-primary" to="/rooms">Tìm phòng trọ</Link><Link className="btn btn-outline" to="/">Về trang chủ</Link></div>
  </div></main>;
}
