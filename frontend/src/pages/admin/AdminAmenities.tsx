import { useState } from 'react';
import { useRemote } from '../../hooks/useRemote';
import { api } from '../../services/api';
import { message } from '../../services/adminFormat';
import type { Amenity } from '../../types/room';

export default function AdminAmenities() {
  const [revision, setRevision] = useState(0);
  const { data, loading, error } = useRemote<Amenity[]>('/amenities/catalog', revision);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function save(name: string, item?: Amenity, active = item?.active) {
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      if (item) await api.put('/amenities/' + item.id, { name, active });
      else await api.post('/amenities', { name });
      setRevision(v => v + 1);
      setNotice('Đã cập nhật danh mục.');
    } catch (err) { setNotice(message(err)); }
    finally { setBusy(false); }
  }
  return <section className="admin-panel">
    <h1>Tiện ích phòng</h1>
    <p>Tên cũ được giữ làm bí danh khi tìm kiếm. Ngừng sử dụng sẽ ẩn tiện ích khỏi lựa chọn mới và giữ nguyên liên kết với tin cũ.</p>
    <form key={revision} className="admin-filters" onSubmit={e => {
      e.preventDefault();
      void save(String(new FormData(e.currentTarget).get('name')));
    }}>
      <label>Tiện ích mới<input name="name" maxLength={100} required /></label>
      <button disabled={busy}>Thêm tiện ích</button>
    </form>
    <p role="status">{error || (loading ? 'Đang tải…' : notice)}</p>
    <div className="admin-table-wrap"><table><thead><tr><th>Tên hiển thị</th><th>Bí danh</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{data?.map(item => <tr key={item.id}>
        <td><form className="admin-filters" onSubmit={e => {
          e.preventDefault();
          void save(String(new FormData(e.currentTarget).get('name')), item);
        }}><input name="name" aria-label={'Tên ' + item.name} defaultValue={item.name} maxLength={100} required />
          <button disabled={busy}>Lưu tên</button></form></td>
        <td>{item.aliases?.join(', ') || '—'}</td><td>{item.active ? 'Đang dùng' : 'Đã ngừng'}</td>
        <td><button disabled={busy} onClick={() => void save(item.name, item, !item.active)}>{item.active ? 'Ngừng sử dụng' : 'Dùng lại'}</button></td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}
