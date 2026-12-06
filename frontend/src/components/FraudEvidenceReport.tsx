import type { FraudCheckResponse } from '../types/ai';
import { getFraudEvidence } from '../utils/fraudEvidence';
import FraudScoreSummary from './FraudScoreSummary';
import './FraudEvidenceReport.css';

const money = (value: number | null) => value === null ? 'Chưa có dữ liệu' : `${Math.round(value).toLocaleString('vi-VN')} đ`;
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;
const source = (value: string) => ({ synthetic: 'Dữ liệu mô phỏng dùng để thử nghiệm', observed: 'Thông tin từ các tin đăng được dùng để so sánh', mixed: 'Dữ liệu mô phỏng và thông tin tin đăng' }[value] || 'Chưa có thông tin về nguồn dữ liệu');

export default function FraudEvidenceReport({ assessment }: { assessment: FraudCheckResponse }) {
  const report = getFraudEvidence(assessment.details);
  if (!report) return <FraudScoreSummary assessment={assessment} />;
  const { price, duplicate, keywords, quality } = report;
  const components = [
    { label: 'Chênh lệch giá thuê', score: price.available ? price.score : null, weight: report.weights.price },
    { label: 'Mức độ giống tin khác', score: duplicate.checked ? duplicate.score : null, weight: report.weights.duplicate },
    { label: 'Yêu cầu đặt cọc', score: keywords.score, weight: report.weights.keyword },
  ];
  return <div className="fraud-evidence" aria-label="Chi tiết đánh giá AI">
    <FraudScoreSummary assessment={assessment} />
    {assessment.reasons?.length > 0 && <section><h4>Những điểm cần lưu ý</h4><ul>{assessment.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul></section>}
    <section><h4>Những việc cần kiểm tra thêm</h4><ol>{report.actions.map(item => <li key={item}>{item}</li>)}</ol></section>
    <section>
      <h4>Giá thuê so với các phòng trong khu vực</h4>
      <p className="fraud-data-source">Thông tin dùng để so sánh: <strong>{source(price.source)}</strong>{price.samples !== null ? ` · ${price.samples} phòng tại ${price.district}` : ''}</p>
      <dl className="fraud-price-grid">
        <div><dt>Giá thuê mỗi tháng</dt><dd>{money(price.current)}</dd></div>
        <div><dt>Diện tích</dt><dd>{price.area === null ? 'Chưa có dữ liệu' : `${price.area.toLocaleString('vi-VN')} m²`}</dd></div>
      </dl>
      {price.available ? <>
        <p><strong>Giá ước tính cho phòng có cùng diện tích: {money(price.reference)}/tháng</strong></p>
        {price.percent !== null && <p className="fraud-price-difference">Giá trong tin này <strong>{price.percent === 0 ? 'tương đương mức ước tính' : `${price.percent > 0 ? 'cao hơn' : 'thấp hơn'} ${percent(Math.abs(price.percent))} so với mức ước tính`}</strong>{price.difference !== null && price.difference !== 0 ? ` (khoảng ${money(Math.abs(price.difference))}/tháng)` : ''}.</p>}
        <details><summary>Mức giá so sánh này được tính như thế nào?</summary>
          {price.range && <p>Khi tính về cùng diện tích, một nửa số phòng trong dữ liệu có giá từ {money(price.range[0])} đến {money(price.range[1])}/tháng.</p>}
          <p>Hệ thống sắp xếp giá mỗi mét vuông của các phòng trong quận, lấy mức ở giữa rồi tính theo diện tích của phòng này. Giá thực tế có thể khác tùy vị trí, nội thất và tiện ích.</p>
          <small>{price.asOf ? `Thời điểm thu thập thông tin: ${price.asOf}.` : 'Chưa có thông tin xác nhận thời điểm thu thập dữ liệu.'}</small>
        </details>
      </> : <p>Chưa có đủ thông tin về giá phòng tại khu vực này để so sánh. Cần kiểm tra thêm các phòng gần đó có diện tích và tiện ích tương tự.</p>}
      {price.source === 'synthetic' && <p className="fraud-reference-note">Mức giá này được tính từ dữ liệu mô phỏng để thử nghiệm, chưa phản ánh giá thị trường thực tế.</p>}
    </section>
    <section>
      <h4>Nội dung có giống tin khác không?</h4>
      {duplicate.checked ? <>
        <p>Đã so sánh với {duplicate.count ?? '—'} tin. Mức độ giống với tin gần nhất: <strong>{percent(duplicate.similarity === null ? null : duplicate.similarity * 100)}</strong>.</p>
        {duplicate.score !== null && duplicate.score > 0 && duplicate.title && <p>Tin có nội dung giống cần xem lại: “{duplicate.title}”{duplicate.id ? ` (mã tin: ${duplicate.id})` : ''}.</p>}
      </> : <p>Hiện chưa thể so sánh nội dung với các tin khác. Chưa có kết quả để xác định tin có bị trùng hay không.</p>}
      <p>{quality.descriptionLength ? 'Đã có mô tả phòng' : 'Chưa có mô tả phòng'} · {quality.imageCount ?? 0} ảnh được cung cấp · {quality.addressProvided ? 'Đã có địa chỉ' : 'Chưa có địa chỉ'}.</p>
      <small>Ảnh phòng, địa chỉ thực tế và quyền cho thuê cần được kiểm tra thêm.</small>
    </section>
    <details className="fraud-scoring-details">
      <summary>Xem cách tính điểm cảnh báo</summary>
      {!report.outdated && <p>Điểm được tổng hợp từ ba nội dung dưới đây. Mỗi nội dung có mức ảnh hưởng khác nhau. Nếu có dấu hiệu cần chú ý, điểm tổng ít nhất là 35; nếu có dấu hiệu mạnh, điểm tổng ít nhất là 72.</p>}
      <div className="fraud-score-table"><table><thead><tr><th>Nội dung kiểm tra</th><th>Mức ảnh hưởng</th><th>Điểm / 100</th><th>Điểm được cộng</th></tr></thead>
        <tbody>{components.map(item => <tr key={item.label}><td>{item.label}</td><td>{percent(item.weight === null ? null : item.weight * 100)}</td><td>{item.score === null ? 'Chưa đánh giá' : (item.score * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</td><td>{item.score === null || item.weight === null ? '—' : `${(item.score * item.weight * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} điểm`}</td></tr>)}</tbody>
      </table></div>
      {report.weightedScore !== null && <p>Tổng điểm trước điều chỉnh: {(report.weightedScore * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}/100.</p>}
      {report.floorApplied && <p>Có dấu hiệu cần lưu ý nên điểm tổng được nâng lên ít nhất {(report.floor ?? .72) * 100}/100.</p>}
      {report.adjustment !== null && <p>Điều chỉnh mức cảnh báo và làm tròn: {report.adjustment >= 0 ? '+' : ''}{report.adjustment.toLocaleString('vi-VN')} điểm. Kết quả: {Math.round(assessment.fraud_score * 100)}/100.</p>}
      {!report.outdated && <>
        <p>Điểm của từng nội dung được tính như sau, trước khi nhân với mức ảnh hưởng:</p>
        <ul>
          <li>Giá thấp hơn ít nhất 20% hoặc cao hơn ít nhất 20% so với mức ước tính: 25 điểm; thấp hơn ít nhất 35% hoặc cao hơn ít nhất 50%: 55 điểm; thấp hơn ít nhất 55% hoặc cao hơn ít nhất 150%: 85 điểm. Nếu đạt nhiều mức, lấy mức cao nhất. AI có thể tăng điểm khi phát hiện thêm bất thường về giá và diện tích.</li>
          <li>Nội dung giống tin khác từ 75%: 35 điểm; từ 88%: 65 điểm.</li>
          <li>Có cách diễn đạt yêu cầu đặt cọc cần lưu ý: 85 điểm.</li>
        </ul>
        <p>Cách tính này chỉ hỗ trợ sàng lọc tin đăng và cần được đánh giá thêm bằng dữ liệu thực tế.</p>
      </>}
    </details>
    <details><summary>Những điều AI chưa thể xác minh</summary><ul>{report.limitations.map(item => <li key={item}>{item}</li>)}</ul></details>
  </div>;
}
