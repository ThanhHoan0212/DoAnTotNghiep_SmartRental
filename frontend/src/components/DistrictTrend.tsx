import { useState } from 'react';
import { aiService } from '../services/aiService';
import type { PricePredictionResponse } from '../types/ai';
import './DistrictTrend.css';

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const changes = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const displayMonth = (value?: string) => value ? value.split('-').reverse().join('/') : 'chưa rõ kỳ';

export default function DistrictTrend({ district }: { district: string }) {
  const [roomType, setRoomType] = useState('phòng trọ');
  const [result, setResult] = useState<PricePredictionResponse>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).format(new Date());
  const stale = result?.forecast_month && result.forecast_month <= month;
  const basePrice = result?.comparison_price ?? result?.current_avg_price ?? 0;
  const baseMonth = result?.comparison_month ?? result?.observed_month;
  const estimated = baseMonth !== result?.observed_month;
  const delta = (result?.predicted_next_month ?? 0) - basePrice;
  const history = result?.price_history ?? [];
  const peak = Math.max(...history.map(row => row.avg_price), 1);
  const simulated = /synthetic|simulat|mock|demo/i.test(result?.data_source ?? '');

  async function loadForecast() {
    setBusy(true);
    setError(false);
    setResult(undefined);
    try { setResult(await aiService.predictPrice(district, roomType)); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  return <section className="district-trend" aria-label="Dự báo giá thuê tháng tới" aria-busy={busy}>
    <div className="district-trend__controls">
      <strong>Giá thuê tháng tới · {district}</strong>
      <select aria-label="Loại phòng cần dự báo" disabled={busy} value={roomType} onChange={event => {
        setRoomType(event.target.value);
        setResult(undefined);
        setError(false);
      }}>
        <option value="phòng trọ">Phòng trọ</option>
        <option value="chung cư mini">Chung cư mini</option>
        <option value="studio">Studio</option>
      </select>
      <button type="button" className="btn btn-outline" disabled={busy || !district} onClick={loadForecast}>
        {busy ? 'Đang tính…' : 'Dự báo giá tháng tới'}
      </button>
    </div>
    {error && <p role="alert">Chưa lấy được dự báo cho {roomType} tại {district}. Bạn có thể đổi loại phòng hoặc thử lại sau.</p>}
    {result && <div className="district-trend__result" role="status">
      {stale && <p>Kỳ dự báo đã qua, chỉ dùng để đối chiếu lịch sử.</p>}
      <div className="district-trend__prices">
        <div>{estimated ? 'Ước tính' : 'Trung bình'} tháng {displayMonth(baseMonth)}
          <strong>{money.format(basePrice)}</strong>
        </div>
        <div>Dự báo tháng {displayMonth(result.forecast_month)}
          <strong>{money.format(result.predicted_next_month)}</strong>
        </div>
      </div>
      <p>{delta === 0 ? 'Không đổi' : (delta > 0 ? 'Tăng ' : 'Giảm ') + money.format(Math.abs(delta))
        + ' (' + changes.format(result.change_percentage) + '%)'} so với tháng {displayMonth(baseMonth)}
        {result.reference_area ? ' · Diện tích tham chiếu ' + result.reference_area.toLocaleString('vi-VN') + ' m²' : ''}
      </p>
      {result.confidence_interval?.length === 2
        ? <p>Khoảng tham khảo {result.confidence_interval.map(value => money.format(value)).join(' – ')}</p>
        : <p>Chưa đủ dữ liệu để xác định khoảng giá cho kỳ dự báo này.</p>}
      {!!history.length && <details>
        <summary>Lịch sử giá {result.room_type}</summary>
        {simulated && <small>Nguồn giá: dữ liệu mô phỏng</small>}
        {result.data_source === 'custom' && <small>Nguồn giá: dữ liệu do hệ thống nhập</small>}
        {history.map(row => <div className="district-trend__row" key={row.month}>
          <span>{displayMonth(row.month)}</span>
          <span aria-hidden="true"><i style={{ width: (100 * row.avg_price / peak) + '%' }} /></span>
          <span>{money.format(row.avg_price)}</span>
        </div>)}
      </details>}
    </div>}
  </section>;
}
