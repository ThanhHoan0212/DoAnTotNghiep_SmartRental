import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Building2, MapPin, Ruler, TrendingUp } from 'lucide-react';
import { aiService } from '../services/aiService';
import type { PricePredictionResponse } from '../types/ai';
import './PriceTrendWidget.css';

const districts = ['Quận 1', 'Quận 3', 'Quận 7', 'Quận 10', 'Quận 12', 'Bình Thạnh', 'Gò Vấp', 'Phú Nhuận', 'Tân Bình', 'Tân Phú', 'Thủ Đức'];
const types = ['Phòng trọ', 'Chung cư mini', 'Studio'];
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const month = (value?: string) => value?.split('-').reverse().join('/') || 'chưa xác định';

export default function PriceTrendWidget({ district, area }: { district?: string; area?: number }) {
  return <PriceForecastForm key={JSON.stringify([district, area])} district={district} area={area} />;
}

function PriceForecastForm({ district, area }: { district?: string; area?: number }) {
  const [location, setLocation] = useState(districts.includes(district ?? '') ? district! : '');
  const [roomType, setRoomType] = useState(types[0]);
  const [size, setSize] = useState(area && area >= 5 && area <= 200 ? String(area) : '');
  const [result, setResult] = useState<{ data: PricePredictionResponse; area: number }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError('');
    setResult(undefined);
    try {
      const data = await aiService.predictPrice(location, roomType.toLocaleLowerCase('vi'));
      setResult({ data, area: Number(size) });
    } catch {
      setError('Chưa tải được dự báo cho khu vực này. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }

  const data = result?.data;
  const reference = data?.reference_area;
  const estimate = result && reference && reference > 0 ? result.data.predicted_next_month * result.area / reference : null;

  return <section className="rent-forecast" aria-labelledby="rent-forecast-title">
    <header className="rent-forecast__header">
      <div>
        <h2 id="rent-forecast-title">Dự báo giá thuê</h2>
        <p>Chọn loại hình, diện tích và khu vực để xem giá thuê tham khảo.</p>
      </div>
      <span className="rent-forecast__mark"><TrendingUp size={23} aria-hidden="true" /></span>
    </header>
    <form onSubmit={submit} className="rent-forecast__form" aria-busy={loading}>
      <fieldset disabled={loading} className="rent-forecast__fields">
        <label>Loại hình
          <span><Building2 size={17} aria-hidden="true" />
            <select value={roomType} onChange={e => { setRoomType(e.target.value); setResult(undefined); }}>
              {types.map(type => <option key={type}>{type}</option>)}
            </select>
          </span>
        </label>
        <label>Diện tích (m²)
          <span><Ruler size={17} aria-hidden="true" />
            <input type="number" min={5} max={200} step="any" required value={size} placeholder="Ví dụ 25"
              onChange={e => { setSize(e.target.value); setResult(undefined); }} />
          </span>
        </label>
        <label>Khu vực
          <span><MapPin size={17} aria-hidden="true" />
            <select required value={location} onChange={e => { setLocation(e.target.value); setResult(undefined); }}>
              <option value="">Chọn quận hoặc khu vực</option>
              {districts.map(name => <option key={name}>{name}</option>)}
            </select>
          </span>
        </label>
      </fieldset>
      <button type="submit" disabled={loading}><ArrowUpRight size={18} aria-hidden="true" />
        {loading ? 'Đang tính giá thuê…' : 'Xem dự báo giá thuê'}
      </button>
    </form>
    {error && <p className="rent-forecast__error" role="alert">{error}</p>}
    {data && <div className="rent-forecast__result" role="status">
      <div className="rent-forecast__numbers">
        <div><span>{estimate === null ? 'Giá dự báo theo khu vực' : `Ước tính cho ${result.area} m²`}</span>
          <strong>{money.format(estimate === null ? data.predicted_next_month : Math.round(estimate / 50_000) * 50_000)} <small>/ tháng</small></strong>
        </div>
        <div><span>Dự báo khu vực tháng {month(data.forecast_month)}</span>
          <strong>{money.format(data.predicted_next_month)}</strong>
        </div>
      </div>
      <p>{data.district} · {data.room_type} · Dữ liệu đến tháng {month(data.observed_month)}</p>
      {data.confidence_interval?.length === 2 && <p>
        Khoảng tham khảo của khu vực {money.format(data.confidence_interval[0])} – {money.format(data.confidence_interval[1])}
      </p>}
      {estimate !== null && <p>Ước tính theo tỷ lệ diện tích so với mẫu {reference} m². Giá thực tế còn tùy đặc điểm từng phòng.</p>}
      {estimate === null && <p>Mô hình chưa có diện tích mẫu để quy đổi cho phòng này.</p>}
      {data.data_source === 'synthetic' && <p className="rent-forecast__source">Dữ liệu mô phỏng dùng để trình diễn.</p>}
    </div>}
  </section>;
}
