import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, MapPin, Ruler, TrendingUp } from 'lucide-react';
import { aiService } from '../services/aiService';
import { roomService } from '../services/roomService';
import type { RentalFurnishing, RentalPriceEstimate } from '../types/ai';
import type { Room } from '../types/room';
import './PriceTrendWidget.css';

const furnishingOptions: { value: RentalFurnishing; label: string }[] = [
  { value: 'UNKNOWN', label: 'Chưa rõ' },
  { value: 'NONE', label: 'Không nội thất' },
  { value: 'BASIC', label: 'Nội thất cơ bản' },
  { value: 'FULL', label: 'Nội thất đầy đủ' },
];
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

export default function PriceTrendWidget({ room }: { room: Room }) {
  return <PriceForecastForm key={room.id} room={room} />;
}

function PriceForecastForm({ room }: { room: Room }) {
  const [district, setDistrict] = useState(room.district);
  const [ward, setWard] = useState(room.ward ?? '');
  const [size, setSize] = useState(room.area >= 5 && room.area <= 200 ? String(room.area) : '');
  const [furnishing, setFurnishing] = useState<RentalFurnishing>('UNKNOWN');
  const [availableAmenities, setAvailableAmenities] = useState(room.amenities);
  const [amenityIds, setAmenityIds] = useState(room.amenities.slice(0, 30).map(item => item.id));
  const [result, setResult] = useState<RentalPriceEstimate>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    roomService.getAllAmenities().then(items => {
      if (active) setAvailableAmenities(items);
    }).catch(() => {
      // Retain the amenities already loaded with the listing.
    });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError('');
    setResult(undefined);
    if (!district.trim()) {
      setError('Vui lòng nhập quận hoặc khu vực.');
      return;
    }
    setLoading(true);
    try {
      setResult(await aiService.estimateRentalPrice({
        city: room.city, district: district.trim(), ward: ward.trim(),
        area: Number(size), furnishing, amenityIds, excludedRoomId: room.id,
      }));
    } catch {
      setError('Chưa tính được giá thuê. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }

  function toggleAmenity(id: number) {
    setAmenityIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  }

  return <section className="rent-forecast" aria-labelledby="rent-forecast-title">
    <header className="rent-forecast__header">
      <div>
        <h2 id="rent-forecast-title">Giá tham khảo hiện tại</h2>
        <p>So sánh với các tin đăng tương đồng tại {room.city}.</p>
      </div>
      <span className="rent-forecast__mark"><TrendingUp size={23} aria-hidden="true" /></span>
    </header>
    <form onSubmit={submit} onChange={() => { setResult(undefined); setError(''); }} aria-busy={loading}>
      <fieldset disabled={loading} className="rent-forecast__fields">
        <label>Quận hoặc khu vực
          <span><MapPin size={17} aria-hidden="true" />
            <input required maxLength={100} value={district} onChange={e => setDistrict(e.target.value)} />
          </span>
        </label>
        <label>Vị trí (phường hoặc xã)
          <span><MapPin size={17} aria-hidden="true" />
            <input maxLength={100} value={ward} placeholder="Ví dụ Phường 7" onChange={e => setWard(e.target.value)} />
          </span>
        </label>
        <label>Diện tích (m²)
          <span><Ruler size={17} aria-hidden="true" />
            <input type="number" min={5} max={200} step="any" required value={size} placeholder="Ví dụ 25"
              onChange={e => setSize(e.target.value)} />
          </span>
        </label>
      </fieldset>
      <fieldset disabled={loading} className="rent-forecast__choices">
        <legend>Nội thất</legend>
        <div>
          {furnishingOptions.map(option => <label key={option.value}>
            <input type="radio" name="rent-furnishing" value={option.value}
              checked={furnishing === option.value} onChange={() => setFurnishing(option.value)} />
            <span>{option.label}</span>
          </label>)}
        </div>
      </fieldset>
      {availableAmenities.length > 0 && <fieldset disabled={loading} className="rent-forecast__choices">
        <legend>Tiện ích</legend>
        <div>
          {availableAmenities.map(item => <label key={item.id}>
            <input type="checkbox" checked={amenityIds.includes(item.id)}
              disabled={amenityIds.length >= 30 && !amenityIds.includes(item.id)}
              onChange={() => toggleAmenity(item.id)} />
            <span>{item.name}</span>
          </label>)}
        </div>
      </fieldset>}
      <button type="submit" disabled={loading}><ArrowUpRight size={18} aria-hidden="true" />
        {loading ? 'Đang so sánh tin đăng…' : 'Ước tính từ tin tương tự'}
      </button>
    </form>
    {error && <p className="rent-forecast__error" role="alert">{error}</p>}
    {result && <div className="rent-forecast__result" role="status">
      {result.estimatedPrice === null ? <p>Chưa có tin tương đồng ở khu vực và diện tích đã chọn.</p> : <>
        <div className="rent-forecast__numbers">
          <div><span>Ước tính cho {Number(size).toLocaleString('vi-VN')} m²</span>
            <strong>{money.format(result.estimatedPrice)} <small>/ tháng</small></strong>
          </div>
          {result.lowPrice !== null && result.highPrice !== null && <div>
            <span>Khoảng tham khảo</span>
            <strong>{money.format(result.lowPrice)} – {money.format(result.highPrice)}</strong>
          </div>}
        </div>
        <p>Ước tính từ {result.sampleCount} tin cùng khu vực{ward.trim() && ', trong đó có ' + result.sameWardCount + ' tin cùng phường hoặc xã'}.</p>
        {result.sampleCount < 3 && <p>Chưa đủ 3 tin để tính khoảng giá tham khảo.</p>}
      </>}
    </div>}
  </section>;
}
