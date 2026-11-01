import { useState } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import {
  Download,
  Printer,
  X,
  FileText,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Eye,
  Loader2
} from 'lucide-react';
import type { Contract } from '../types/contract';
import './ContractPdfModal.css';

interface ContractPdfModalProps {
  contract: Contract;
  onClose: () => void;
}

export default function ContractPdfModal({ contract: c, onClose }: ContractPdfModalProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [showRawText, setShowRawText] = useState(false);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '…';
    const d = new Date(dateStr);
    return `ngày ${d.getDate()} tháng ${d.getMonth() + 1} năm ${d.getFullYear()}`;
  };

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return 'Chưa ghi nhận';
    return new Date(dateStr).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  };

  const formatMoney = (amount?: number) => {
    if (amount === undefined || amount === null) return '0 đ';
    return `${amount.toLocaleString('vi-VN')} VNĐ`;
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    const element = document.getElementById('contract-pdf-render-area');
    if (!element) return;

    setIsDownloading(true);
    try {
      // Chụp phần tử văn bản A4 với độ phân giải cao
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff'
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const imgWidth = 210; // Khổ ngang A4 (mm)
      const pageHeight = 297; // Khổ dọc A4 (mm)
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;

      // Trang 1
      pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      // Thêm trang nếu văn bản dài hơn 1 trang A4
      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const code = c.contractCode || c.contractNumber || c.requestCode || c.id.slice(0, 8);
      pdf.save(`Hop_dong_thue_phong_${code}.pdf`);
    } catch (err) {
      console.error('Lỗi xuất file PDF:', err);
      alert('Không thể tạo file PDF tự động. Bạn có thể sử dụng nút "In / Lưu PDF" để lưu văn bản dưới dạng PDF qua trình duyệt.');
    } finally {
      setIsDownloading(false);
    }
  };

  const code = c.contractCode || c.contractNumber || c.requestCode || c.id.slice(0, 8);
  const isBothSigned = Boolean(c.tenantSignedAt && c.landlordSignedAt);

  return (
    <div className="contract-pdf-overlay" onClick={onClose}>
      <div className="contract-pdf-modal" onClick={e => e.stopPropagation()}>
        {/* Toolbar điều khiển */}
        <div className="contract-pdf-toolbar">
          <div className="contract-pdf-title-info">
            <FileText size={20} color="#167c5a" />
            <div>
              <h3>Hợp đồng thuê phòng: {code}</h3>
            </div>
            <span
              className="contract-pdf-status-tag"
              style={{
                backgroundColor: isBothSigned ? '#dcfce7' : c.depositPaidAt ? '#e0f2fe' : '#fef3c7',
                color: isBothSigned ? '#15803d' : c.depositPaidAt ? '#0369a1' : '#b45309'
              }}
            >
              {isBothSigned
                ? 'Đã hoàn tất ký số hai bên'
                : c.depositPaidAt
                ? 'Đã đặt cọc - Chờ ký số'
                : 'Chờ thanh toán cọc'}
            </span>
          </div>

          <div className="contract-pdf-actions">
            <button
              className="contract-pdf-btn"
              onClick={() => setShowRawText(!showRawText)}
              title="Xem văn bản niêm phong thô"
            >
              <Eye size={15} />
              {showRawText ? 'Xem định dạng A4' : 'Xem mã niêm phong'}
            </button>

            <button
              className="contract-pdf-btn"
              onClick={handlePrint}
              title="In hoặc lưu PDF qua trình duyệt"
            >
              <Printer size={15} />
              In / Lưu PDF
            </button>

            <button
              className="contract-pdf-btn contract-pdf-btn-primary"
              onClick={handleDownloadPdf}
              disabled={isDownloading}
              title="Tải trực tiếp file PDF về máy"
            >
              {isDownloading ? <Loader2 size={15} className="spin-animation" /> : <Download size={15} />}
              {isDownloading ? 'Đang tạo PDF…' : 'Tải file PDF'}
            </button>

            <button className="contract-pdf-btn" onClick={onClose} aria-label="Đóng">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Khung cuộn tài liệu */}
        <div className="contract-pdf-scroll-container">
          {showRawText ? (
            <div
              style={{
                background: '#ffffff',
                padding: '30px',
                borderRadius: '8px',
                maxWidth: '794px',
                width: '100%',
                fontFamily: 'monospace',
                fontSize: '13px',
                lineHeight: 1.6,
                whiteSpace: 'pre-wrap',
                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
              }}
            >
              {c.documentContent || 'Chưa có nội dung văn bản ký số.'}
            </div>
          ) : (
            <div id="contract-pdf-render-area" className="contract-a4-page">
              {/* Tiêu ngữ Quốc gia & Căn cứ Nghị định 96/2024/NĐ-CP */}
              <div className="contract-legal-header">
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#475569', marginBottom: '2px' }}>
                  PHỤ LỤC II
                </div>
                <div style={{ fontSize: '12px', fontStyle: 'italic', color: '#64748b', marginBottom: '10px' }}>
                  (Kèm theo Nghị định số 96/2024/NĐ-CP ngày 24 tháng 7 năm 2024 của Chính phủ)
                </div>
                <div className="national-motto-country">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                <div className="national-motto-independence">Độc lập – Tự do – Hạnh phúc</div>
                <div className="national-motto-divider" />
                <h1 className="contract-document-title">HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)</h1>
                <div className="contract-document-code">Mã hợp đồng điện tử: <strong>{code}</strong> · {formatDate(c.createdAt || c.formalizedAt)}</div>

                <div style={{ fontSize: '12px', fontStyle: 'italic', textAlign: 'justify', lineHeight: 1.6, color: '#475569', margin: '14px 0', background: '#f8fafc', padding: '10px 14px', borderRadius: '6px', borderLeft: '3px solid #167c5a' }}>
                  <div>- Căn cứ Bộ luật Dân sự ngày 24 tháng 11 năm 2015;</div>
                  <div>- Căn cứ Luật Nhà ở ngày 27 tháng 11 năm 2023;</div>
                  <div>- Căn cứ Luật Kinh doanh bất động sản ngày 28 tháng 11 năm 2023;</div>
                  <div>- Căn cứ Nghị định số 96/2024/NĐ-CP ngày 24 tháng 7 năm 2024 của Chính phủ quy định chi tiết một số điều của Luật Kinh doanh bất động sản;</div>
                  <div>- Căn cứ Luật Giao dịch điện tử số 20/2023/QH15.</div>
                </div>

                <p className="contract-preamble">
                  Hôm nay, {formatDate(c.createdAt || c.formalizedAt)}, tại Nền tảng quản lý và giao dịch thuê trọ thông minh SmartRental, chúng tôi gồm có các bên ký kết sau đây:
                </p>
              </div>

              {/* Thông tin hai bên */}
              <div className="contract-section">
                <div className="contract-section-heading">I. CÁC BÊN THAM GIA KÝ KẾT HỢP ĐỒNG</div>
                <div className="contract-parties-grid">
                  {/* Bên cho thuê */}
                  <div className="contract-party-box">
                    <div className="contract-party-role">BÊN CHO THUÊ NHÀ Ở (BÊN CHO THUÊ / BÊN A)</div>
                    <p><strong>Họ và tên cá nhân:</strong> {c.landlordName || c.landlord?.fullName || 'Chưa cung cấp'}</p>
                    <p><strong>Số CCCD/Hộ chiếu:</strong> {c.landlordIdCardNumber || 'Theo hồ sơ xác thực số SmartRental'}</p>
                    {c.landlordIdCardIssueDate && <p><strong>Ngày cấp:</strong> {c.landlordIdCardIssueDate}</p>}
                    <p><strong>Nơi đăng ký cư trú:</strong> {c.landlordIdCardAddress || 'Theo thông tin đăng ký tài khoản'}</p>
                    <p><strong>Điện thoại liên hệ:</strong> {c.landlordPhone || c.landlord?.phoneNumber || 'Chưa cung cấp'}</p>
                    <p><strong>Email:</strong> {c.landlordEmail || c.landlord?.email || 'Chưa cung cấp'}</p>
                    <p><strong>Vai trò:</strong> Chủ sở hữu / Người đại diện quản lý phòng trọ</p>
                  </div>

                  {/* Bên thuê */}
                  <div className="contract-party-box">
                    <div className="contract-party-role">BÊN THUÊ NHÀ Ở (BÊN THUÊ / BÊN B)</div>
                    <p><strong>Họ và tên cá nhân:</strong> {c.tenantName || c.tenant?.fullName || 'Chưa cung cấp'}</p>
                    <p><strong>Số CCCD/Hộ chiếu:</strong> {c.tenantIdCardNumber || 'Theo hồ sơ xác thực số SmartRental'}</p>
                    {c.tenantIdCardIssueDate && <p><strong>Ngày cấp:</strong> {c.tenantIdCardIssueDate}</p>}
                    <p><strong>Nơi đăng ký cư trú:</strong> {c.tenantIdCardAddress || 'Theo thông tin đăng ký tài khoản'}</p>
                    <p><strong>Điện thoại liên hệ:</strong> {c.tenantPhone || c.tenant?.phoneNumber || 'Chưa cung cấp'}</p>
                    <p><strong>Email:</strong> {c.tenantEmail || c.tenant?.email || 'Chưa cung cấp'}</p>
                    <p><strong>Vai trò:</strong> Khách thuê phòng trực tiếp</p>
                  </div>
                </div>
              </div>

              {/* Điều khoản hợp đồng */}
              <div className="contract-section">
                <div className="contract-section-heading">II. NỘI DUNG CÁC ĐIỀU KHOẢN THỎA THUẬN</div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 1. Các thông tin về nhà ở cho thuê</span>
                  <br />
                  1. <strong>Loại nhà ở:</strong> Phòng trọ / Căn hộ mini khép kín phục vụ nhu cầu lưu trú.
                  <br />
                  2. <strong>Tên tài sản:</strong> <strong>{c.roomTitle || c.room?.title || 'Phòng trọ'}</strong>.
                  <br />
                  3. <strong>Vị trí, địa điểm nhà ở:</strong> {[c.roomAddress || c.room?.address, c.roomWard, c.roomDistrict || c.room?.district, c.roomCity || c.room?.city].filter(Boolean).join(', ') || 'Theo mô tả trên hệ thống'}.
                  <br />
                  4. <strong>Diện tích sử dụng nhà ở:</strong> {c.roomArea ? `${c.roomArea} m²` : 'Theo thực tế nhận phòng'}.
                  <br />
                  5. <strong>Hiện trạng chất lượng nhà ở:</strong> Công trình kiên cố, hệ thống chiếu sáng, cấp thoát nước và thiết bị vệ sinh hoạt động tốt, bảo đảm các tiêu chuẩn kỹ thuật an toàn sinh hoạt.
                  <br />
                  6. <strong>Công năng sử dụng:</strong> Dùng để ở và sinh hoạt cá nhân hợp pháp theo quy định của pháp luật.
                  <br />
                  7. <strong>Trang thiết bị kèm theo:</strong> {c.roomAmenities && c.roomAmenities.length > 0 ? c.roomAmenities.join(', ') : 'Tiện ích cơ bản bàn giao theo thực tế phòng'}.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 2. Giá thuê nhà ở và chi phí sử dụng dịch vụ</span>
                  <table className="contract-table">
                    <thead>
                      <tr>
                        <th>Nội dung thanh toán</th>
                        <th>Mức phí quy định</th>
                        <th>Phương thức & Tình trạng</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Tiền thuê nhà ở hàng tháng</strong></td>
                        <td><strong>{formatMoney(c.monthlyRent)}/tháng</strong></td>
                        <td>Thanh toán định kỳ hàng tháng</td>
                      </tr>
                      <tr>
                        <td><strong>Tiền đặt cọc bảo đảm hợp đồng</strong></td>
                        <td><strong>{formatMoney(c.depositAmount)}</strong></td>
                        <td style={{ color: c.depositPaidAt ? '#15803d' : '#b45309', fontWeight: 600 }}>
                          {c.depositPaidAt
                            ? `✓ Đã bảo chứng qua Cổng VNPAY (${formatDateTime(c.depositPaidAt)})`
                            : 'Chưa thanh toán cọc'}
                        </td>
                      </tr>
                      {c.paymentReference && (
                        <tr>
                          <td>Mã đối soát giao dịch VNPAY</td>
                          <td colSpan={2} style={{ fontFamily: 'monospace' }}>{c.paymentReference}</td>
                        </tr>
                      )}
                      <tr>
                        <td>Chi phí điện, nước, internet</td>
                        <td colSpan={2}>
                          Bên thuê thanh toán theo thực tế chỉ số tiêu thụ công tơ hoặc định mức thỏa thuận giữa hai bên.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 3. Phương thức và thời hạn thanh toán</span>
                  <br />
                  1. <strong>Phương thức thanh toán:</strong> Thanh toán bằng tiền Việt Nam đồng qua hình thức chuyển khoản ngân hàng hoặc cổng thanh toán số trên nền tảng SmartRental.
                  <br />
                  2. <strong>Thời hạn thanh toán:</strong> Tiền thuê phòng được thanh toán định kỳ hàng tháng, chậm nhất vào ngày 05 của mỗi kỳ thuê.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 4. Thời hạn cho thuê và thời điểm giao nhận nhà ở</span>
                  <br />
                  1. <strong>Thời hạn cho thuê:</strong> Bắt đầu từ ngày <strong>{c.startDate}</strong> đến hết ngày <strong>{c.endDate}</strong>.
                  <br />
                  2. <strong>Thời điểm bàn giao:</strong> Ngày <strong>{c.startDate}</strong>. Hai bên kiểm tra và bàn giao tài sản, chìa khóa phòng thực tế.
                  <br />
                  3. <strong>Gia hạn hợp đồng:</strong> Trước khi hết hạn thuê 30 ngày, Bên thuê có nguyện vọng tiếp tục thuê phải thông báo cho Bên cho thuê để thỏa thuận gia hạn hợp đồng bằng văn bản điện tử trên hệ thống.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 5. Sử dụng nhà ở thuê và tuân thủ quy chế an toàn</span>
                  <br />
                  1. <strong>Mục đích sử dụng:</strong> Bên thuê chỉ sử dụng phòng vào mục đích để ở; tuyệt đối không sử dụng vào mục đích kinh doanh trái phép, không chứa chấp hàng cấm hoặc chất cháy nổ.
                  <br />
                  2. <strong>An toàn PCCC & Trật tự an toàn:</strong> Chấp hành nghiêm chỉnh nội quy phòng trọ, bảo đảm an toàn phòng cháy chữa cháy, giữ gìn trật tự và vệ sinh môi trường chung; đăng ký tạm trú đúng quy định pháp luật.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 6. Quyền và nghĩa vụ của Bên cho thuê (theo Điều 18, 19 Luật Kinh doanh BĐS 2023)</span>
                  <br />
                  - <strong>Quyền của Bên cho thuê:</strong> Nhận đủ tiền thuê và tiền đặt cọc đúng hạn; yêu cầu Bên thuê bảo quản tài sản; bồi thường thiệt hại do lỗi Bên thuê; đơn phương chấm dứt hợp đồng khi Bên thuê vi phạm nghiêm trọng; yêu cầu nhận lại phòng khi hết hạn thuê.
                  <br />
                  - <strong>Nghĩa vụ của Bên cho thuê:</strong> Bàn giao nhà ở đúng hẹn và hiện trạng cam kết; bảo đảm cho Bên thuê sử dụng ổn định; sửa chữa kịp thời các hư hỏng kết cấu tự nhiên; không tự ý xâm nhập vào phòng thuê khi chưa được Bên thuê đồng ý; hoàn trả tiền cọc đúng quy định.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 7. Quyền và nghĩa vụ của Bên thuê (theo Điều 20, 21 Luật Kinh doanh BĐS 2023)</span>
                  <br />
                  - <strong>Quyền của Bên thuê:</strong> Nhận bàn giao phòng trọ đúng thỏa thuận; sử dụng ổn định; yêu cầu bảo trì, sửa chữa hư hỏng kết cấu tự nhiên; nhận lại tiền đặt cọc khi thanh lý hợp đồng đúng thỏa thuận.
                  <br />
                  - <strong>Nghĩa vụ của Bên thuê:</strong> Sử dụng phòng đúng mục đích để ở; thanh toán tiền thuê, điện, nước đúng hạn; không tự ý cải tạo, phá dỡ làm thay đổi kết cấu; không cho thuê lại nếu không có sự đồng ý bằng văn bản của Bên cho thuê; bồi thường nếu làm mất mát, hư hỏng tài sản.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 8. Trách nhiệm do vi phạm hợp đồng và Sự kiện bất khả kháng</span>
                  <br />
                  1. Bên nào vi phạm hợp đồng mà gây thiệt hại cho bên kia thì phải bồi thường toàn bộ thiệt hại thực tế phát sinh theo quy định pháp luật.
                  <br />
                  2. Miễn trừ trách nhiệm bồi thường nếu việc vi phạm hoặc chậm trễ phát sinh do sự kiện bất khả kháng (thiên tai, dịch bệnh, giải tỏa mặt bằng theo quyết định của cơ quan Nhà nước có thẩm quyền).
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 9. Thỏa thuận bổ sung riêng của hai bên</span>
                  <br />
                  {c.terms ? (
                    <div style={{ margin: '4px 0', padding: '8px 12px', background: '#f8fafc', borderLeft: '3px solid #167c5a', fontStyle: 'italic' }}>
                      {c.terms}
                    </div>
                  ) : (
                    <span>Hai bên cam kết tuân thủ đầy đủ các thỏa thuận theo quy chế thuê trọ của hệ thống SmartRental.</span>
                  )}
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 10. Chấm dứt hợp đồng và Tất toán hoàn cọc (Contract Closure)</span>
                  <br />
                  1. Hợp đồng chấm dứt khi hết thời hạn thuê, theo thỏa thuận trước hạn của hai bên hoặc khi một bên đơn phương chấm dứt hợp pháp do vi phạm nghiêm trọng.
                  <br />
                  2. Khi hợp đồng chấm dứt, Bên cho thuê hoàn trả lại 100% tiền đặt cọc cho Bên thuê sau khi nghiệm thu phòng và khấu trừ công nợ dịch vụ, bồi thường hư hỏng (nếu có) thông qua quy trình <strong>Tất toán hợp đồng (Contract Closure)</strong> trên hệ thống SmartRental.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 11. Giải quyết tranh chấp</span>
                  <br />
                  Hai bên có trách nhiệm thương lượng, hòa giải khi phát sinh bất đồng (có thể đề nghị Ban quản trị SmartRental hỗ trợ hòa giải qua Trung tâm Khiếu nại / Support Center). Trường hợp không tự thỏa thuận được, tranh chấp sẽ được đưa ra Tòa án nhân dân có thẩm quyền để giải quyết theo quy định của pháp luật Việt Nam.
                </div>

                <div className="contract-clause-item">
                  <span className="contract-clause-title">Điều 12. Hình thức hợp đồng điện tử và Giá trị pháp lý (VNPT SmartCA)</span>
                  <br />
                  1. Hợp đồng này được tạo lập và ký kết dưới dạng thông điệp dữ liệu điện tử có giá trị pháp lý theo Luật Giao dịch điện tử số 20/2023/QH15.
                  <br />
                  2. Hai bên sử dụng <strong>Dịch vụ Chữ ký số từ xa VNPT SmartCA</strong> để ký số điện tử. Chữ ký số gắn liền với mã băm toàn vẹn (SHA-256) của hợp đồng này có giá trị pháp lý ràng buộc tương đương chữ ký tay và con dấu.
                  <br />
                  3. Hợp đồng có hiệu lực pháp lý kể từ thời điểm cả Bên cho thuê và Bên thuê hoàn tất ký số điện tử trên hệ thống SmartRental.
                </div>
              </div>

              {/* Khung con dấu chữ ký số điện tử */}
              <div className="contract-signatures-container">
                {/* Chữ ký Bên A (Chủ nhà) */}
                <div className="contract-signature-column">
                  <div className="signature-role-title">ĐẠI DIỆN BÊN CHO THUÊ (BÊN A)</div>
                  <div className="signature-role-subtitle">(Ký số qua VNPT SmartCA)</div>

                  {c.landlordSignedAt ? (
                    <div className="vnpt-smartca-stamp">
                      <div className="vnpt-stamp-header">
                        <CheckCircle2 size={16} />
                        <span>ĐÃ KÝ SỐ ĐIỆN TỬ</span>
                      </div>
                      <div className="vnpt-stamp-signer">Ký bởi: {c.landlordName || c.landlord?.fullName}</div>
                      <div className="vnpt-stamp-detail">Dịch vụ: VNPT SmartCA Remote Signing</div>
                      {c.landlordCertSerial && (
                        <div className="vnpt-stamp-detail">Serial CTS: {c.landlordCertSerial}</div>
                      )}
                      {c.landlordSignTxnId && (
                        <div className="vnpt-stamp-detail">Mã GD ký: {c.landlordSignTxnId}</div>
                      )}
                      <div className="vnpt-stamp-detail">Thời gian: {formatDateTime(c.landlordSignedAt)}</div>
                      <div className="vnpt-stamp-footer">
                        <ShieldCheck size={14} />
                        <span>CHỨNG THỰC BỞI VNPT-CA</span>
                      </div>
                    </div>
                  ) : (
                    <div className="unsigned-stamp-placeholder">
                      <AlertCircle size={20} style={{ margin: '0 auto 6px', display: 'block' }} />
                      Chưa hoàn tất ký số điện tử
                    </div>
                  )}
                </div>

                {/* Chữ ký Bên B (Người thuê) */}
                <div className="contract-signature-column">
                  <div className="signature-role-title">ĐẠI DIỆN BÊN THUÊ (BÊN B)</div>
                  <div className="signature-role-subtitle">(Ký số qua VNPT SmartCA)</div>

                  {c.tenantSignedAt ? (
                    <div className="vnpt-smartca-stamp">
                      <div className="vnpt-stamp-header">
                        <CheckCircle2 size={16} />
                        <span>ĐÃ KÝ SỐ ĐIỆN TỬ</span>
                      </div>
                      <div className="vnpt-stamp-signer">Ký bởi: {c.tenantName || c.tenant?.fullName}</div>
                      <div className="vnpt-stamp-detail">Dịch vụ: VNPT SmartCA Remote Signing</div>
                      {c.tenantCertSerial && (
                        <div className="vnpt-stamp-detail">Serial CTS: {c.tenantCertSerial}</div>
                      )}
                      {c.tenantSignTxnId && (
                        <div className="vnpt-stamp-detail">Mã GD ký: {c.tenantSignTxnId}</div>
                      )}
                      <div className="vnpt-stamp-detail">Thời gian: {formatDateTime(c.tenantSignedAt)}</div>
                      <div className="vnpt-stamp-footer">
                        <ShieldCheck size={14} />
                        <span>CHỨNG THỰC BỞI VNPT-CA</span>
                      </div>
                    </div>
                  ) : (
                    <div className="unsigned-stamp-placeholder">
                      <AlertCircle size={20} style={{ margin: '0 auto 6px', display: 'block' }} />
                      Chưa hoàn tất ký số điện tử
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
