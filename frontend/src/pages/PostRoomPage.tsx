import DistrictTrend from '../components/DistrictTrend';
import { useAppDialog } from '../context/appDialogContext';
import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { roomService } from '../services/roomService';
import { aiService } from '../services/aiService';
import type { Amenity, RoomImageRequest } from '../types/room';
import type { FraudCheckResponse } from '../types/ai';
import { ApiError } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import FraudEvidenceReport from '../components/FraudEvidenceReport';
import ImageUploader from '../components/ImageUploader';

export default function PostRoomPage() {
  const { showNotice } = useAppDialog();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isVerified = Boolean(user?.isIdentityVerified || user?.role === 'ADMIN');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [ward, setWard] = useState('');
  const [district, setDistrict] = useState('Bình Thạnh');
  const [city] = useState('Hồ Chí Minh');

  // AI Fraud Check state
  const [isAiChecking, setIsAiChecking] = useState(false);
  const [aiResult, setAiEvaluation] = useState<FraudCheckResponse | null>(null);
  const [aiSnapshot, setAiSnapshot] = useState('');

  // Tiện ích
  const [availableAmenities, setAvailableAmenities] = useState<Amenity[]>([]);
  const [selectedAmenityIds, setSelectedAmenityIds] = useState<number[]>([]);

  // Hình ảnh
  const [images, setImages] = useState<RoomImageRequest[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const currentSnapshot = JSON.stringify([title, description, price, area, district, address, images.map(image => image.imageUrl)]);
  const aiEvaluation = aiSnapshot === currentSnapshot ? aiResult : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const districts = [
    "Quận 1",
    "Quận 3",
    "Quận 4",
    "Quận 5",
    "Quận 6",
    "Quận 7",
    "Quận 8",
    "Quận 10",
    "Quận 11",
    "Quận 12",
    "Bình Thạnh",
    "Gò Vấp",
    "Phú Nhuận",
    "Tân Bình",
    "Tân Phú",
    "Bình Tân",
    "Thủ Đức",
    "Nhà Bè",
    "Hóc Môn",
    "Bình Chánh",
  ];

  useEffect(() => {
    roomService.getAllAmenities()
      .then(setAvailableAmenities)
      .catch((err) => console.warn("Lỗi tải tiện ích:", err));
  }, []);

  const toggleAmenity = (id: number) => {
    setSelectedAmenityIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleRunAiEvaluation = async () => {
    if (!title.trim() || !price || !area || !district) {
      void showNotice({ title: 'Thiếu thông tin tin đăng', message: 'Nhập tiêu đề, giá thuê, diện tích và quận để kiểm tra tin.' });
      return;
    }
    const priceNum = parseFloat(price);
    const areaNum = parseFloat(area);
    if (isNaN(priceNum) || isNaN(areaNum)) {
      void showNotice({ title: 'Giá thuê hoặc diện tích chưa hợp lệ', message: 'Vui lòng nhập giá thuê và diện tích bằng số.' });
      return;
    }

    setIsAiChecking(true);
    try {
      const result = await aiService.checkListingFraud({
        title: title.trim(),
        description: description.trim(),
        price: priceNum,
        area: areaNum,
        district,
        address: address.trim(),
        image_urls: images.map(image => image.imageUrl),
      });
      setAiEvaluation(result);
      setAiSnapshot(currentSnapshot);
    } catch (err) {
      console.warn('Lỗi kiểm tra AI:', err);
      void showNotice({ title: 'Chưa kiểm tra được tin đăng', message: 'Dịch vụ AI kiểm duyệt tạm thời chưa phản hồi. Vui lòng thử lại.', tone: 'error' });
    } finally {
      setIsAiChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (uploadingImages || isSubmitting) return;

    if (!isVerified) {
      setError('Bạn cần hoàn tất xác thực danh tính eKYC trước khi đăng tin phòng trọ.');
      return;
    }

    if (!title.trim() || !price || !area || !address.trim() || !district) {
      setError('Vui lòng điền đầy đủ các trường thông tin bắt buộc (*)');
      return;
    }

    const priceNum = parseFloat(price);
    const areaNum = parseFloat(area);

    if (isNaN(priceNum) || priceNum <= 0) {
      setError('Giá thuê phải là số dương hợp lệ');
      return;
    }

    if (isNaN(areaNum) || areaNum <= 0) {
      setError('Diện tích phòng phải là số dương hợp lệ');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await roomService.createRoom({
        title: title.trim(),
        description: description.trim() || undefined,
        price: priceNum,
        area: areaNum,
        address: address.trim(),
        ward: ward.trim() || undefined,
        district,
        city,
        amenityIds: selectedAmenityIds,
        images,
      });

      navigate(`/my-rooms?room=${created.id}`);
    } catch (err: unknown) {
      const msg = err instanceof ApiError || err instanceof Error ? err.message : 'Không thể tạo tin đăng';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="page post-room-page" style={{ padding: '40px 0', minHeight: '80vh' }}>
      <div className="container" style={{ maxWidth: '840px', margin: '0 auto' }}>
        <div style={{ marginBottom: '28px' }}>
          <span className="section-label">Dành cho chủ nhà</span>
          <h1 style={{ fontSize: '28px', fontWeight: 700, margin: '8px 0' }}>Đăng tin cho thuê phòng trọ</h1>
          <p style={{ color: '#738174' }}>Thêm thông tin, hình ảnh và địa chỉ để người thuê dễ tìm hiểu phòng của bạn.</p>
        </div>

        {!isVerified && (
          <div style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: '12px',
            padding: '20px',
            marginBottom: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '24px' }}>🛡️</span>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#92400e' }}>
                  Xác minh danh tính để đăng tin
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '14px', color: '#b45309' }}>
                  Vui lòng xác minh căn cước và ảnh chân dung trước khi đăng tin cho thuê.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              <Link
                to="/ekyc"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#d97706',
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: '14px',
                  padding: '8px 18px',
                  borderRadius: '8px',
                  textDecoration: 'none',
                }}
              >
                <span>Xác minh ngay</span>
                <span>→</span>
              </Link>
              <span style={{ fontSize: '13px', color: '#78350f' }}>
                Chỉ mất khoảng 1 phút để hoàn tất và được hệ thống AI duyệt tự động!
              </span>
            </div>
          </div>
        )}

        {error && (
          <div style={{
            background: '#fee2e2',
            color: '#b91c1c',
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '24px',
            border: '1px solid #f87171'
          }}>
            {error}
          </div>
        )}

        <form className="sr-form-panel" onSubmit={handleSubmit} style={{ background: '#fff', padding: '32px', borderRadius: '12px', border: '1px solid #dde5dc' }}>
          {/* Thông tin cơ bản */}
          <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '16px', color: '#167c5a' }}>
            1. Thông tin cơ bản
          </h2>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
              Tiêu đề tin đăng *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Phòng khép kín full đồ ban công thoáng gần ĐH Quốc Gia"
              required
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #d5dfd3' }}
            />
          </div>

          <div className="sr-grid-two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
                Giá thuê hàng tháng (VNĐ) *
              </label>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="VD: 3500000"
                required
                style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #d5dfd3' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
                Diện tích (m²) *
              </label>
              <input
                type="number"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="VD: 25"
                required
                style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #d5dfd3' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
              Mô tả chi tiết phòng trọ
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả nội thất, giờ giấc, an ninh, tiện ích xung quanh..."
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #d5dfd3', fontFamily: 'inherit' }}
            />
          </div>

          <DistrictTrend key={district} district={district} />
          {/* Vị trí */}
          <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '16px', color: '#167c5a' }}>
            2. Vị trí phòng trọ
          </h2>

          <div className="sr-grid-two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
                Quận / Huyện *
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #d5dfd3' }}
              >
                {districts.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
                Phường / Xã
              </label>
              <input
                type="text"
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                placeholder="VD: Phường 25"
                style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #d5dfd3' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>
              Địa chỉ cụ thể (Số nhà, ngõ ngách, tên đường) *
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="VD: 123 Điện Biên Phủ"
              required
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #d5dfd3' }}
            />
          </div>

          {/* Tiện ích */}
          <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '16px', color: '#167c5a' }}>
            3. Tiện ích có sẵn
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '10px', marginBottom: '24px' }}>
            {availableAmenities.map((amenity) => (
              <label
                key={amenity.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 12px',
                  background: selectedAmenityIds.includes(amenity.id) ? '#dcfce7' : '#f5f7f4',
                  borderRadius: '8px',
                  border: `1px solid ${selectedAmenityIds.includes(amenity.id) ? '#86efac' : '#dde5dc'}`,
                  cursor: 'pointer',
                  fontWeight: selectedAmenityIds.includes(amenity.id) ? 600 : 400
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedAmenityIds.includes(amenity.id)}
                  onChange={() => toggleAmenity(amenity.id)}
                  style={{ accentColor: '#167c5a' }}
                />
                {amenity.name}
              </label>
            ))}
          </div>

          {/* Hình ảnh */}
          <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '16px', color: '#167c5a' }}>
            4. Hình ảnh phòng trọ
          </h2>

          <ImageUploader label="Ảnh phòng trọ" purpose="ROOM" max={10}
            value={images.map(image => image.imageUrl)}
            onChange={urls => setImages(urls.map((imageUrl, i) => ({ imageUrl, isPrimary: i === 0 })))}
            disabled={uploadingImages || isSubmitting} onBusyChange={setUploadingImages} />

          {/* AI Tiền kiểm duyệt & Đánh giá an toàn tin đăng */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '16px 20px',
              marginBottom: '24px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={20} color="#2563eb" />
                <div>
                  <strong style={{ fontSize: '14px', color: '#1e293b' }}>AI Tiền kiểm duyệt & Đánh giá tin đăng</strong>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>Kết quả tham khảo; quản trị viên sẽ xem xét và quyết định duyệt tin.</div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRunAiEvaluation}
                disabled={isAiChecking}
                style={{
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  border: '1px solid #bfdbfe',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: isAiChecking ? 'default' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Sparkles size={15} />
                {isAiChecking ? 'AI đang phân tích...' : 'Kiểm tra bằng AI'}
              </button>
            </div>

            {aiEvaluation && <FraudEvidenceReport assessment={aiEvaluation} />}
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={uploadingImages || isSubmitting || !isVerified}
            style={{
              minHeight: '48px',
              fontSize: '16px',
              opacity: !isVerified ? 0.6 : 1,
              cursor: !isVerified ? 'not-allowed' : 'pointer',
            }}
          >
            {!isVerified
              ? '🛡️ Cần xác thực eKYC để đăng tin'
              : isSubmitting
              ? 'Đang tạo tin đăng...'
              : 'Đăng tin ngay'}
          </button>
        </form>
      </div>
    </main>
  );
}
