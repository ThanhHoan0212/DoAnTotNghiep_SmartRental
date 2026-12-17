import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Calculator, Check, MapPin, RotateCcw, Ruler } from 'lucide-react';
import { aiService } from '../services/aiService';
import { roomService } from '../services/roomService';
import type { RentalFurnishing, RentalPriceEstimate } from '../types/ai';
import type { Room } from '../types/room';
import RentalPriceResult from './RentalPriceResult';
import './PriceTrendWidget.css';

const furnishingOptions: { value: RentalFurnishing; label: string }[] = [
  { value: 'UNKNOWN', label: 'Chưa rõ' },
  { value: 'NONE', label: 'Không nội thất' },
  { value: 'BASIC', label: 'Cơ bản' },
  { value: 'FULL', label: 'Đầy đủ' },
];

function initialCriteria(room: Room) {
  return {
    district: room.district,
    ward: room.ward ?? '',
    size: room.area >= 5 && room.area <= 200 ? String(room.area) : '',
    furnishing: 'UNKNOWN' as RentalFurnishing,
    amenityIds: room.amenities.slice(0, 30).map(item => item.id),
  };
}

export default function PriceTrendWidget({ room }: { room: Room }) {
  return <PriceForecastForm key={room.id} room={room} />;
}

function PriceForecastForm({ room }: { room: Room }) {
  const [criteria, setCriteria] = useState(() => initialCriteria(room));
  const { district, ward, size, furnishing, amenityIds } = criteria;
  const [availableAmenities, setAvailableAmenities] = useState(room.amenities);
  const [result, setResult] = useState<RentalPriceEstimate>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const output = useRef<HTMLDivElement>(null);
  const original = initialCriteria(room);
  const customized = district.trim() !== original.district.trim() || ward.trim() !== original.ward.trim()
    || Number(size) !== Number(original.size) || furnishing !== original.furnishing
    || amenityIds.length !== original.amenityIds.length || amenityIds.some(id => !original.amenityIds.includes(id));

  useEffect(() => {
    let active = true;
    roomService.getAllAmenities().then(items => {
      if (active) {
        const all = new Map(items.map(item => [item.id, item]));
        for (const item of room.amenities) if (!all.has(item.id)) all.set(item.id, item);
        setAvailableAmenities([...all.values()]);
      }
    }).catch(() => {
      // Keep the amenities that came with the room.
    });
    return () => { active = false; };
  }, [room.amenities]);

  useEffect(() => {
    if (result && output.current && output.current.getBoundingClientRect().top > window.innerHeight - 260) {
      output.current.scrollIntoView({ block: 'start' });
    }
  }, [result]);

  function change(patch: Partial<typeof criteria>) {
    setCriteria({ ...criteria, ...patch });
    setResult(undefined);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError('');
    setResult(undefined);
    if (!district.trim()) {
      setError('Vui lòng nhập quận hoặc khu vực.');
      return;
    }
    if (!Number.isFinite(Number(size)) || Number(size) < 5 || Number(size) > 200) {
      setError('Vui lòng nhập diện tích từ 5 đến 200 m².');
      return;
    }
    setLoading(true);
    try {
      setResult(await aiService.estimateRentalPrice({
        city: room.city, district: district.trim(), ward: ward.trim(),
        area: Number(size), furnishing, amenityIds, excludedRoomId: room.id,
      }));
    } catch {
      setError('Chưa lấy được giá tham khảo. Các tiêu chí đã chọn vẫn được giữ để bạn thử lại.');
    } finally {
      setLoading(false);
    }
  }

  return <section className="rent-forecast" aria-labelledby="rent-forecast-title">
    <header className="rent-forecast__header">
      <div>
        <h2 id="rent-forecast-title">So sánh giá thuê</h2>
        <p>Ước tính từ các tin đã duyệt tại {room.city}, ngoại trừ phòng đang xem.</p>
      </div>
      <div className="rent-forecast__asking">Giá đăng của phòng này
        <strong>{room.price.toLocaleString('vi-VN')} ₫/tháng</strong>
      </div>
    </header>
    <form onSubmit={submit} aria-busy={loading} noValidate>
      <fieldset disabled={loading} className="rent-forecast__fields">
        <label>Quận hoặc khu vực
          <span><MapPin size={17} aria-hidden="true" />
            <input required maxLength={100} value={district} onChange={e => change({ district: e.target.value })} />
          </span>
        </label>
        <label>Phường hoặc xã <small>(tùy chọn)</small>
          <span><MapPin size={17} aria-hidden="true" />
            <input maxLength={100} value={ward} placeholder="Ví dụ Phường 7" onChange={e => change({ ward: e.target.value })} />
          </span>
        </label>
        <label>Diện tích (m²)
          <span><Ruler size={17} aria-hidden="true" />
            <input type="number" min={5} max={200} step="any" required value={size} placeholder="Từ 5 đến 200"
              onChange={e => change({ size: e.target.value })} />
          </span>
        </label>
      </fieldset>
      <fieldset disabled={loading} className="rent-forecast__choices">
        <legend>Nội thất</legend>
        <div>
          {furnishingOptions.map(option => <label key={option.value}>
            <input type="radio" name="rent-furnishing" value={option.value}
              checked={furnishing === option.value} onChange={() => change({ furnishing: option.value })} />
            <span>{option.label}</span>
          </label>)}
        </div>
      </fieldset>
      {availableAmenities.length > 0 && <fieldset disabled={loading} className="rent-forecast__choices">
        <legend>Tiện ích <small>Đã chọn {amenityIds.length}{amenityIds.length >= 30 && ' (tối đa)'}</small></legend>
        <div>
          {availableAmenities.map(item => {
            const selected = amenityIds.includes(item.id);
            return <label key={item.id}>
              <input type="checkbox" checked={selected} disabled={amenityIds.length >= 30 && !selected}
                onChange={() => change({ amenityIds: selected ? amenityIds.filter(id => id !== item.id) : [...amenityIds, item.id] })} />
              <span><Check size={15} aria-hidden="true" />{item.name}</span>
            </label>;
          })}
        </div>
      </fieldset>}
      <div className="rent-forecast__actions">
        {customized
          ? <button type="button" className="rent-forecast__reset" disabled={loading} onClick={() => change(original)}>
            <RotateCcw size={16} aria-hidden="true" />Dùng lại thông tin gốc
          </button>
          : <span>Đang dùng thông tin của phòng này.</span>}
        <button type="submit" disabled={loading} className="btn btn-primary">
          <Calculator size={18} aria-hidden="true" />
          {loading ? 'Đang so sánh…' : customized ? 'Ước tính theo tiêu chí mới' : 'So sánh với giá đăng'}
        </button>
      </div>
    </form>
    {error && <p className="rent-forecast__error" role="alert">{error}</p>}
    {result && <div ref={output} className="rent-forecast__output">
      <RentalPriceResult result={result} district={district.trim()} ward={ward.trim()} area={Number(size)}
        amenityCount={amenityIds.length} furnishing={furnishing} listingPrice={customized ? undefined : room.price} />
    </div>}
  </section>;
}
