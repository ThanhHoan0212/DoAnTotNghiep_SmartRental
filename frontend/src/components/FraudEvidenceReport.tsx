import { Banknote, Copy, HandCoins, ChevronDown, ExternalLink } from 'lucide-react';
import type { FraudCheckResponse } from '../types/ai';
import { getFraudPresentation, type FraudPresentation } from '../utils/fraudEvidence';
import FraudScoreSummary from './FraudScoreSummary';
import './FraudEvidenceReport.css';

const format = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const money = (n: number) => `${format(Math.round(n))} đ`;
const source = (key: string) => ({
  synthetic: 'Dữ liệu mô phỏng', observed: 'Dữ liệu từ tin đăng', mixed: 'Dữ liệu mô phỏng và tin đăng',
}[key] || 'Chưa rõ nguồn dữ liệu');

const icons = { price: Banknote, duplicate: Copy, keyword: HandCoins };
type Check = FraudPresentation['checks'][number];
type Report = NonNullable<FraudPresentation['report']>;

function Finding({ check, report, draft }: { check: Check; report: Report; draft: boolean }) {
  const { price, duplicate, keywords } = report;
  const { key, score } = check;
  const flagged = score !== null && score > 0;
  if (key === 'price') {
    if (score === null) return <p>Chưa đủ dữ liệu để so sánh giá{price.district && ` tại ${price.district}`}. Hãy đối chiếu với phòng gần đó có diện tích tương tự.</p>;
    return <>
      <p>{price.current !== null && <strong>{money(price.current)}/tháng{price.area !== null && ` cho ${format(price.area)} m²`}. </strong>}
        {price.percent !== null && price.percent !== 0
          ? <>{price.percent > 0 ? 'Cao hơn' : 'Thấp hơn'} <strong>{format(Math.abs(price.percent))}%</strong>
            {price.difference !== null && ` (${money(Math.abs(price.difference))})`} so với mức tham chiếu</>
          : price.percent === 0 ? 'Bằng mức tham chiếu' : 'Mức tham chiếu'}{price.reference !== null && ` ${money(price.reference)}/tháng`}{price.district && ` tại ${price.district}`}.</p>
      <p className="fraud-caption">{source(price.source)}{price.samples !== null && ` từ ${format(price.samples)} mẫu`}. Giá thực tế còn tùy vị trí, nội thất và tiện ích.</p>
      {flagged && <p className="fraud-advice">{draft
        ? <>Kiểm tra đơn vị giá và diện tích. Nếu giá đã đúng, hãy giải thích các khoản phí trong mô tả. <a href="#listing-price">Xem lại giá</a></>
        : 'Đối chiếu giá, diện tích và các khoản phí với thông tin chủ nhà cung cấp.'}</p>}
    </>;
  }
  if (key === 'duplicate') {
    if (score === null || duplicate.similarity === null) return <p>{duplicate.count === 0 ? 'Chưa có tin khác để đối chiếu.' : 'Chưa đối chiếu được với các tin khác.'} Chưa thể kết luận về độ trùng lặp.</p>;
    return <>
      <p>Mức tương đồng cao nhất là <strong>{format(duplicate.similarity * 100)}%</strong>{duplicate.count !== null && ` trong ${format(duplicate.count)} tin đã so sánh`}.
        {duplicate.source !== 'observed' && ` ${source(duplicate.source)}.`}</p>
      {flagged && <>
        <p>{duplicate.title && <>Tin tương tự “{duplicate.title}”. </>}
          {duplicate.id && duplicate.source === 'observed' && <a href={`/rooms/${encodeURIComponent(duplicate.id)}`} target="_blank" rel="noreferrer">
            Xem tin để đối chiếu <ExternalLink size={13} aria-hidden="true" /></a>}</p>
        <p className="fraud-advice">{draft
          ? <>Nêu đặc điểm riêng của phòng, vị trí và tiện ích thực tế. <a href="#listing-description">Sửa mô tả</a></>
          : 'So sánh địa chỉ và thông tin liên hệ để phân biệt tin đăng lại với các tin dùng chung mẫu.'}</p>
      </>}
    </>;
  }
  if (score === null) return <p>Chưa có kết quả rà soát yêu cầu đặt cọc trong tiêu đề và mô tả.</p>;
  if (!flagged) return <p>Chưa thấy cách diễn đạt đáng ngờ về tiền cọc trong tiêu đề và mô tả.</p>;
  return <>
    <p>Phát hiện dấu hiệu {keywords.matches.length ? keywords.matches.join(', ') : 'yêu cầu đặt cọc cần xác minh'}.</p>
    <p className="fraud-advice">{draft
      ? <>Ghi rõ số tiền, thời điểm và điều kiện hoàn cọc. Xem lại <a href="#listing-title">tiêu đề</a> và <a href="#listing-description">mô tả</a>.</>
      : 'Xác minh thời điểm yêu cầu chuyển tiền và điều kiện hoàn cọc với chủ nhà.'}</p>
  </>;
}

function Scoring({ result }: { result: FraudPresentation }) {
  const { report, checks, points } = result;
  if (!report || report.outdated) return null;
  return <details>
    <summary>Cách tính điểm cảnh báo <ChevronDown size={17} aria-hidden="true" /></summary>
    <div className="fraud-detail">
      <p>Mỗi điểm thành phần được nhân với trọng số tương ứng.
        {result.missing.length > 0 && ' Mục thiếu dữ liệu chưa được đánh giá. Các mục còn lại vẫn có thể tạo cảnh báo.'}</p>
      <dl className="fraud-calculation">
        {checks.map(({ key, label, score, weight }) => <div key={key}>
          <dt>{label}</dt>
          <dd>{score === null ? 'Chưa đánh giá' : weight === null ? 'Thiếu trọng số'
            : `${format(score * 100)} × ${format(weight * 100)}% = ${format(score * weight * 100)} điểm`}</dd>
        </div>)}
        {points !== null && <>
          {report.weightedScore !== null && <div><dt>Tổng trước điều chỉnh</dt><dd>{format(report.weightedScore * 100)} điểm</dd></div>}
          {report.adjustment !== null && report.adjustment !== 0 && <div>
            <dt>{report.floorApplied ? 'Áp dụng mức sàn và làm tròn' : 'Làm tròn'}</dt>
            <dd>{report.adjustment > 0 && '+'}{format(report.adjustment)} điểm</dd>
          </div>}
          <div><dt>Điểm cuối cùng</dt><dd>{points}/100</dd></div>
        </>}
      </dl>
      <p>Nếu một mục đạt từ 55 điểm, tổng ít nhất là 35. Nếu một mục đạt từ 75 điểm, tổng ít nhất là 72. Hệ thống giữ tổng cao hơn mức sàn.</p>
      <ul>
        <li>Giá thấp hơn mức tham chiếu từ 20%, 35%, 55% tương ứng 25, 55, 85 điểm. Với giá cao hơn, các ngưỡng là 20%, 50%, 150%. Mô hình có thể tăng điểm nếu giá và diện tích bất thường.</li>
        <li>Độ tương đồng từ 75% được tính 35 điểm, từ 88% được tính 65 điểm.</li>
        <li>Khớp một hoặc nhiều quy tắc cảnh báo về tiền cọc được tính 85 điểm.</li>
      </ul>
    </div>
  </details>;
}

export default function FraudEvidenceReport({ assessment, draft = false }: { assessment: FraudCheckResponse; draft?: boolean }) {
  const result = getFraudPresentation(assessment);
  const { report, checks } = result;
  const { price, quality } = report ?? {};
  return <section className="fraud-evidence" aria-label="Đánh giá rủi ro tin đăng bằng AI">
    <FraudScoreSummary result={result} />
    {report && price && quality && <>
      <ul className="fraud-checks">
        {checks.map(check => {
          const Icon = icons[check.key];
          const state = check.score === null ? 'missing' : check.score > 0 ? 'flag' : 'clear';
          return <li key={check.key} className={`fraud-check fraud-check-${state}`}>
            <Icon size={19} aria-hidden="true" />
            <div>
              <div className="fraud-check-heading">
                <strong>{check.label}</strong>
                <span>{{ missing: 'Thiếu dữ liệu', flag: 'Cần xem lại', clear: 'Chưa có cảnh báo' }[state]}</span>
              </div>
              <Finding check={check} report={report} draft={draft} />
            </div>
          </li>;
        })}
      </ul>
      <p className="fraud-caption fraud-quality">
        {quality.descriptionLength === 0 && 'Thiếu mô tả. '}
        {quality.imageCount === 0 && 'Chưa có ảnh phòng. '}
        {quality.addressProvided === false && 'Thiếu địa chỉ. '}
        AI chưa xác minh ảnh, địa chỉ thực tế và quyền cho thuê.
      </p>
      <Scoring result={result} />
    </>}
    {(report || assessment.reasons?.length > 0) && <details>
      <summary>Căn cứ và giới hạn đánh giá <ChevronDown size={17} aria-hidden="true" /></summary>
      <div className="fraud-detail">
        {price?.available && <>
          <p>Giá tham chiếu lấy trung vị giá mỗi m² trong quận nhân với diện tích phòng.
            {price.medianPerM2 !== null && price.area !== null && price.reference !== null &&
              ` ${money(price.medianPerM2)}/m² × ${format(price.area)} m² ≈ ${money(price.reference)}/tháng.`}</p>
          {price.range && <p>Một nửa số phòng trong mẫu có giá từ {money(price.range[0])} đến {money(price.range[1])}/tháng khi quy về cùng diện tích.</p>}
          <p>{price.asOf ? `Thời điểm thu thập dữ liệu giá ${price.asOf}.` : 'Chưa xác định được thời điểm thu thập dữ liệu giá.'}</p>
        </>}
        {assessment.reasons?.length > 0 && <><strong>Ghi nhận của AI</strong><ul>{assessment.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul></>}
        {!!report?.actions.length && <><strong>Việc cần xác minh</strong><ul>{report.actions.map((action, i) => <li key={i}>{action}</li>)}</ul></>}
        {!!report?.limitations.length && <><strong>Giới hạn</strong><ul>{report.limitations.map((note, i) => <li key={i}>{note}</li>)}</ul></>}
      </div>
    </details>}
  </section>;
}
