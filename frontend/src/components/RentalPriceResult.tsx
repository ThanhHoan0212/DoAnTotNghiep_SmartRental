import { ChevronDown, ExternalLink, SearchX } from 'lucide-react';
import type { RentalFurnishing, RentalPriceEstimate } from '../types/ai';

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const format = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const positive = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

type ResultProps = {
  result: RentalPriceEstimate;
  district: string;
  ward: string;
  area: number;
  amenityCount: number;
  furnishing: RentalFurnishing;
  listingPrice?: number;
};

function PriceDifference({ price, estimate }: { price: number; estimate: number }) {
  const difference = price - estimate;
  if (difference === 0) return <strong>Giá đăng bằng mức ước tính</strong>;
  const percent = Math.abs(difference) / estimate * 100;
  return <strong>Giá đăng {difference > 0 ? 'cao hơn' : 'thấp hơn'} {money.format(Math.abs(difference))}
    {' '}({percent < 0.01 ? 'dưới 0,01' : format(percent)}%) so với ước tính</strong>;
}

export default function RentalPriceResult({ result, district, ward, area, amenityCount, furnishing, listingPrice }: ResultProps) {
  const { estimatedPrice, sampleCount, lowPrice, highPrice, examples = [] } = result;
  if (!positive(estimatedPrice) || !sampleCount) return <div className="rent-empty" role="status">
    <SearchX size={22} aria-hidden="true" />
    <div><strong>Chưa đủ dữ liệu để ước tính</strong>
      <p>Chưa tìm thấy tin khác phù hợp tại {district} với diện tích từ {format(area / 2)} đến {format(area * 2)} m².
        Hãy kiểm tra tên khu vực hoặc thử diện tích khác.</p>
    </div>
  </div>;

  const hasRange = sampleCount >= 3 && positive(lowPrice) && positive(highPrice) && lowPrice <= highPrice;
  return <>
    <div className="rent-summary" role="status">
      <div className="rent-summary__prices">
        <div>
          <span>Giá ước tính cho {format(area)} m²</span>
          <strong>{money.format(estimatedPrice)} <small>/ tháng</small></strong>
          <span>Khoảng {money.format(estimatedPrice / area)}/m² mỗi tháng</span>
        </div>
        <div>
          {positive(listingPrice) ? <>
            <PriceDifference price={listingPrice} estimate={estimatedPrice} />
            <span>Giá đăng {money.format(listingPrice)}/tháng</span>
          </> : <strong>Ước tính theo tiêu chí đã chỉnh</strong>}
          {hasRange && <span>Khoảng tham khảo <b>{money.format(lowPrice)}{lowPrice !== highPrice && ' – ' + money.format(highPrice)}</b>/tháng</span>}
        </div>
      </div>
    </div>
    {examples.length > 0 && <div className="rent-examples">
      <h3>{examples.length < sampleCount ? `${examples.length} tin tương tự nhất trong ${sampleCount} tin` : 'Các tin dùng để so sánh'}</h3>
      <ul>{examples.map(item => <li key={item.id}>
        <div>
          <a href={`/rooms/${encodeURIComponent(item.id)}`} target="_blank" rel="noreferrer">
            {item.title || 'Xem tin cho thuê'} <ExternalLink size={14} aria-hidden="true" />
          </a>
          <p>{item.ward || district} · {format(item.area)} m²
            {amenityCount > 0 && <> · Khớp {item.matchedAmenities}/{amenityCount} tiện ích</>}</p>
        </div>
        <div>
          <strong>{money.format(item.price)}/tháng</strong>
          {item.area !== area && <p>Quy về {format(area)} m² ≈ {money.format(item.adjustedPrice)}/tháng</p>}
        </div>
      </li>)}</ul>
    </div>}
    <details className="rent-method">
      <summary>Cách tính và giới hạn của ước tính <ChevronDown size={17} aria-hidden="true" /></summary>
      <p>Hệ thống lấy các tin đã duyệt cùng thành phố và khu vực, diện tích từ {format(area / 2)} đến {format(area * 2)} m²,
        loại trừ phòng đang xem. Các phòng có diện tích gần nhau được ưu tiên.
        {ward && ' Tin cùng phường hoặc xã có trọng số cao hơn.'}</p>
      <p>{furnishing === 'UNKNOWN'
        ? 'Bạn chưa chọn mức nội thất nên tiêu chí này không ảnh hưởng đến giá ước tính.'
        : <>Hệ thống nhận diện mức nội thất từ tiêu đề và mô tả của {result.knownFurnishingCount}/{sampleCount} tin, ưu tiên các tin có nội thất giống lựa chọn của bạn.</>}
        {amenityCount > 0 && <> Có {result.amenityMatchCount}/{sampleCount} tin khớp ít nhất một tiện ích bạn chọn.
          Tin khớp càng nhiều tiện ích càng có trọng số cao.</>}</p>
      {sampleCount >= 15 && <p>Hệ thống ưu tiên 15 tin gần nhất về tiêu chí. Các tin đồng hạng ở vị trí cuối cùng chia sẻ phần trọng số còn lại.</p>}
      <p>Giá mỗi tin được chia cho diện tích rồi nhân với {format(area)} m². Hệ thống lấy trung vị có trọng số
        của các giá đã quy đổi và làm tròn đến 50.000 ₫ gần nhất.
        {hasRange && ' Khoảng tham khảo dùng các mốc 20% và 80% theo trọng số sau khi xếp giá từ thấp đến cao.'}</p>
      <p>Đây là giá chào thuê trên SmartRental. Tiền thuê thực tế và các khoản phí có thể khác.</p>
    </details>
  </>;
}
