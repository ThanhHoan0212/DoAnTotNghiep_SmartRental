import { useState } from 'react';
import { roomService } from '../services/roomService';
import { message } from '../services/adminFormat';
import type { RoomDetail } from '../types/room';
import './RoomModeration.css';
import ImageUploader from './ImageUploader';

export default function RoomEditForm({ room, onSaved }: { room: RoomDetail; onSaved: () => void }) {
  const [form, setForm] = useState(room);
  const [images, setImages] = useState(room.images.map(i => i.imageUrl));
  const [uploadingImages, setUploadingImages] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy || uploadingImages) return;
    setBusy(true); setError('');
    try {
      await roomService.updateRoom(room.id, {
        title: form.title, description: form.description, price: form.price, area: form.area,
        address: form.address, ward: form.ward, district: form.district, city: form.city,
        images: images.map((imageUrl, i) => ({ imageUrl, isPrimary: i === 0 })),
      });
      onSaved();
    } catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  return <form className="room-edit-form" onSubmit={e => void save(e)}>
    <p>Lưu thay đổi sẽ đưa tin về <strong>Chờ duyệt</strong> để quản trị viên xem lại.</p>
    <label>Tiêu đề<input required maxLength={255} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
    <div className="form-pair"><label>Giá thuê (đ/tháng)<input required type="number" min="1" value={form.price} onChange={e => setForm({ ...form, price: Number(e.target.value) })} /></label>
      <label>Diện tích (m²)<input required type="number" min="1" step="0.1" value={form.area} onChange={e => setForm({ ...form, area: Number(e.target.value) })} /></label></div>
    <label>Địa chỉ<input required maxLength={255} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></label>
    <div className="form-pair"><label>Phường / xã<input maxLength={100} value={form.ward || ''} onChange={e => setForm({ ...form, ward: e.target.value })} /></label>
      <label>Quận / huyện<input required maxLength={100} value={form.district} onChange={e => setForm({ ...form, district: e.target.value })} /></label></div>
    <label>Mô tả<textarea rows={6} value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
    <ImageUploader label="Ảnh phòng" purpose="ROOM" max={10} value={images} onChange={setImages}
      disabled={busy} onBusyChange={setUploadingImages} />
    {error && <p className="moderation-error" role="alert">{error}</p>}
    <button className="btn btn-primary" disabled={busy || uploadingImages}>{busy ? 'Đang gửi…' : 'Lưu và gửi kiểm duyệt'}</button>
  </form>;
}
