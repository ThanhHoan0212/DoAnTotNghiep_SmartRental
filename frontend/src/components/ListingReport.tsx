import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';

export default function ListingReport({ roomId }: { roomId: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  if (state === 'sent') return <p role="status">Đã gửi báo cáo. <Link to="/support">Theo dõi kết quả</Link></p>;
  return <details className="rent-forecast">
    <summary style={{ cursor: 'pointer' }}>Báo cáo tin đăng</summary>
    <form style={{ display: 'grid', gap: 12 }} onSubmit={async e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const description = String(data.get('description')).trim();
      if (description.length < 10) return setError('Vui lòng mô tả ít nhất 10 ký tự.');
      setState('sending');
      setError('');
      try {
        await api.post('/complaints', { roomId, subject: 'Báo cáo tin đăng', category: data.get('category'), description });
        setState('sent');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Chưa gửi được báo cáo. Vui lòng thử lại.');
        setState('idle');
      }
    }}>
      <label>Lý do <select name="category">
        <option value="LISTING">Sai thông tin hoặc trùng tin</option>
        <option value="FRAUD">Có dấu hiệu lừa đảo</option><option value="OTHER">Khác</option>
      </select></label>
      <textarea required minLength={10} maxLength={5000} rows={4} aria-label="Chi tiết báo cáo"
        name="description" placeholder="Mô tả vấn đề bạn gặp. Tránh gửi giấy tờ cá nhân hay mã xác nhận." />
      {error && <p role="alert">{error}</p>}
      <button className="btn btn-outline" disabled={state === 'sending'}>Gửi báo cáo</button>
    </form>
  </details>;
}
