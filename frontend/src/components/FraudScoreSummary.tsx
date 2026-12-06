import type { FraudCheckResponse } from '../types/ai';
import { getFraudPresentation } from '../utils/fraudEvidence';
import './FraudEvidenceReport.css';

export default function FraudScoreSummary({ assessment }: { assessment: FraudCheckResponse }) {
  const result = getFraudPresentation(assessment);
  return <div className={`fraud-summary fraud-summary-${result.level}`}>
    <div className="fraud-summary-heading"><strong>{result.title}</strong>
      {result.points !== null && result.level !== 'incomplete' && <span>Điểm cảnh báo <b>{result.points}/100</b></span>}
    </div>
    <p>{result.level === 'incomplete' ? `Chưa kiểm tra được: ${result.missing.join(', ')}. Cần thêm thông tin để đánh giá tin này đầy đủ hơn.` : 'Điểm càng cao, tin càng cần được kiểm tra kỹ. Ví dụ, 72 điểm không có nghĩa là có 72% khả năng gian lận.'}</p>
    <p className="fraud-coverage">Đã kiểm tra {result.checked}/3 nội dung: giá thuê, mức độ giống tin khác và yêu cầu đặt cọc.{result.missing.length > 0 && result.level !== 'incomplete' ? ` Chưa kiểm tra được: ${result.missing.join(', ')}.` : ''}</p>
    <div className="fraud-score-legend" aria-label="Ngưỡng điểm cảnh báo"><span>0–34: Ít dấu hiệu</span><span>35–64: Cần kiểm tra</span><span>65–100: Ưu tiên xác minh</span></div>
    <p>Kết quả AI chỉ để tham khảo. Quản trị viên sẽ kiểm tra và quyết định duyệt tin; điểm thấp chưa bảo đảm mọi thông tin trong tin là chính xác.</p>
    {result.outdated && <p className="fraud-reference-note">Kết quả này được chấm theo cách tính cũ. Chọn “Đánh giá lại bằng AI” để xem kết quả cập nhật.</p>}
  </div>;
}
