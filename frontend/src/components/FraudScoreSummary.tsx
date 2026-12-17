import { CircleAlert, CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react';
import type { FraudPresentation } from '../utils/fraudEvidence';

const levels = {
  low: { Icon: CircleCheck, label: 'Ít dấu hiệu' },
  medium: { Icon: CircleAlert, label: 'Cần kiểm tra' },
  high: { Icon: TriangleAlert, label: 'Ưu tiên xác minh' },
  incomplete: { Icon: CircleHelp, label: 'Thiếu dữ liệu' },
};

export default function FraudScoreSummary({ result }: { result: FraudPresentation }) {
  const { level, title, points, checked, report, flagged, missing, outdated } = result;
  const { Icon } = levels[level];
  const first = flagged[0];
  return <div className={`fraud-summary fraud-summary-${level}`} role="status">
    <div className="fraud-summary-heading">
      <Icon size={22} aria-hidden="true" />
      <strong>{title}</strong>
      {points !== null && <span className="fraud-points">Điểm cảnh báo <b>{points}</b>/100</span>}
    </div>
    {report && <p>Đã kiểm tra {checked}/3 mục.{missing.length > 0 && <> Còn thiếu dữ liệu về {missing.join(', ')}.</>}
      {first && <> Xem lại <strong>{flagged.map(item => item.label.toLocaleLowerCase('vi-VN')).join(', ')}</strong>.</>}
    </p>}
    {points !== null && !outdated && <>
      <div className="fraud-scale" aria-hidden="true">
        <i style={{ left: `${points}%` }} />
      </div>
      <div className="fraud-score-legend" aria-label="Ngưỡng điểm cảnh báo">
        {(['low', 'medium', 'high'] as const).map((key, i) =>
          <span key={key} aria-current={level === key ? 'true' : undefined}>
            <b>{['0–34', '35–64', '65–100'][i]}</b> {levels[key].label}
          </span>)}
      </div>
    </>}
    {points !== null && !outdated && report?.floorApplied && report.floor !== null && first?.score != null &&
      <p className="fraud-floor"><strong>Vì sao {points} điểm?</strong> Mục “{first.label}” đạt {Math.round(first.score * 100)}/100
        nên hệ thống nâng điểm cảnh báo lên mức tối thiểu {Math.round(report.floor * 100)}.</p>}
    {outdated && <p>Đây là kết quả từ phiên bản cũ. Cần đánh giá lại để có đủ căn cứ theo cách tính hiện tại.</p>}
    <p className="fraud-caption">{points !== null && 'Điểm thể hiện mức cần kiểm tra, không đo xác suất gian lận. '}Quản trị viên quyết định duyệt tin.</p>
  </div>;
}
