import { useAppDialog } from '../context/appDialogContext';
import { useEffect, useState } from 'react';
import { smartcaService } from '../services/smartcaService';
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
import ContractSignedDocument from './ContractSignedDocument';

interface ContractPdfModalProps {
  contract: Contract;
  onClose: () => void;
}

export default function ContractPdfModal({ contract: c, onClose }: ContractPdfModalProps) {
  const { showNotice } = useAppDialog();
  const [isDownloading, setIsDownloading] = useState(false);
  const [showRawText, setShowRawText] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [pdfInfo, setPdfInfo] = useState<{mode: string; signatureCount: number; integrityVerified: boolean}>();
  useEffect(() => {
    let active = true;
    smartcaService.documentInfo(c.id).then(info => { if (active) setPdfInfo(info); })
      .catch(err => { if (active) setPdfError(err instanceof Error ? err.message : 'Chưa kiểm tra được PDF.'); });
    return () => { active = false; };
  }, [c.id, c.tenantSignedAt, c.landlordSignedAt]);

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
    if (c.documentContent) {
      setIsDownloading(true); setPdfError('');
      try {
        const blob = await smartcaService.downloadDocument(c.id);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `Hop_dong_${c.contractCode || c.id}.pdf`; a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      } catch (err) { setPdfError(err instanceof Error ? err.message : 'Chưa tải được PDF. Vui lòng thử lại.'); }
      finally { setIsDownloading(false); }
      return;
    }

    const pageElements = document.querySelectorAll<HTMLElement>('#contract-pdf-render-area .contract-a4-page');
    if (!pageElements || pageElements.length === 0) return;

    setIsDownloading(true);

    // Lưu lại vị trí cuộn hiện tại của modal để khôi phục sau khi xuất PDF
    const scrollContainer = document.querySelector<HTMLElement>('.contract-pdf-scroll-container') ||
                            document.querySelector<HTMLElement>('.contract-pdf-overlay');
    const prevScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
    const prevScrollLeft = scrollContainer ? scrollContainer.scrollLeft : 0;

    // Đưa scroll về đỉnh để html2canvas không bị lệch tọa độ hay cắt xén nội dung
    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
      scrollContainer.scrollLeft = 0;
    }
    window.scrollTo(0, 0);

    // Đợi 120ms để trình duyệt repaint hoàn tất
    await new Promise((resolve) => setTimeout(resolve, 120));

    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      for (let i = 0; i < pageElements.length; i++) {
        const pageEl = pageElements[i];
        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }

        // Chụp chính xác từng trang A4 riêng biệt với độ phân giải cao (scale: 2)
        const canvas = await html2canvas(pageEl, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          scrollX: 0,
          scrollY: 0,
          windowWidth: 1200
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.98);
        // Khổ chuẩn ISO A4: 210mm x 297mm
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }

      const code = c.contractCode || c.contractNumber || c.requestCode || c.id.slice(0, 8);
      pdf.save(`Hop_dong_thue_phong_${code}.pdf`);
    } catch (err) {
      console.error('Lỗi xuất file PDF:', err);
      void showNotice({ title: 'Chưa tạo được PDF', message: 'Bạn có thể chọn “In / Lưu PDF” để lưu bản đọc qua trình duyệt.', tone: 'error' });
    } finally {
      if (scrollContainer) {
        scrollContainer.scrollTop = prevScrollTop;
        scrollContainer.scrollLeft = prevScrollLeft;
      }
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
                ? c.tenantSignatureSandbox || c.landlordSignatureSandbox ? 'Đã hoàn tất ký · có ký thử nghiệm' : 'Đã ghi nhận chữ ký hai bên'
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

        {pdfError && <p role="alert" style={{padding:'12px 20px',color:'#b42318'}}>{pdfError}</p>}
        {pdfInfo && <p role="status" style={{padding:'12px 20px',margin:0}}>
          {pdfInfo.mode === 'SANDBOX' ? 'Bản mô phỏng, không chứa chữ ký số thật.' : pdfInfo.mode === 'LEGACY' ? 'Hợp đồng cũ chỉ có lịch sử ký; chưa có PDF chứa chữ ký số để kiểm tra.' : pdfInfo.integrityVerified ? `PDF có ${pdfInfo.signatureCount} chữ ký số vượt qua kiểm tra tính toàn vẹn.` : 'PDF hiện chưa có chữ ký số.'}
          {' '}Nút Tải file PDF giữ nguyên bản PDF trên máy chủ. Bản in từ trình duyệt dùng để đọc và không giữ chữ ký số.
        </p>}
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
          ) : c.documentContent ? <ContractSignedDocument contract={c} /> : (
            <div id="contract-pdf-render-area" className="contract-pages-stack">
              {/* TRANG 1: TIÊU NGỮ, PHÁP LÝ, THÔNG TIN HAI BÊN, ĐIỀU 1 */}
              <div className="contract-a4-page">
                <div className="contract-page-body">
                  {/* Tiêu ngữ Quốc gia & Căn cứ Nghị định 96/2024/NĐ-CP */}
                  <div className="contract-legal-header">
                    <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#475569', marginBottom: '2px' }}>
                      PHỤ LỤC II
                    </div>
                    <div style={{ fontSize: '11.5px', fontStyle: 'italic', color: '#64748b', marginBottom: '8px' }}>
                      (Kèm theo Nghị định số 96/2024/NĐ-CP ngày 24 tháng 7 năm 2024 của Chính phủ)
                    </div>
                    <div className="national-motto-country">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                    <div className="national-motto-independence">Độc lập – Tự do – Hạnh phúc</div>
                    <div className="national-motto-divider" />
                    <h1 className="contract-document-title">HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)</h1>
                    <div className="contract-document-code">Mã hợp đồng điện tử: <strong>{code}</strong> · {formatDate(c.createdAt || c.formalizedAt)}</div>

                    <div style={{ fontSize: '11.5px', fontStyle: 'italic', textAlign: 'left', lineHeight: 1.45, color: '#475569', margin: '8px 0', background: '#f8fafc', padding: '8px 12px', borderRadius: '6px', borderLeft: '3px solid #167c5a' }}>
                      <div>- Căn cứ Bộ luật Dân sự ngày 24 tháng 11 năm 2015;</div>
                      <div>- Căn cứ Luật Nhà ở ngày 27 tháng 11 năm 2023;</div>
                      <div>- Căn cứ Luật Kinh doanh bất động sản ngày 28 tháng 11 năm 2023;</div>
                      <div>- Căn cứ Nghị định số 96/2024/NĐ-CP ngày 24 tháng 7 năm 2024 của Chính phủ;</div>
                      <div>- Căn cứ Luật Giao dịch điện tử số 20/2023/QH15.</div>
                    </div>

                    <p className="contract-preamble" style={{ margin: '6px 0 10px' }}>
                      Hôm nay, {formatDate(c.createdAt || c.formalizedAt)}, tại Nền tảng quản lý và giao dịch thuê trọ thông minh SmartRental, chúng tôi gồm có các bên ký kết:
                    </p>
                  </div>

                  {/* Thông tin hai bên */}
                  <div className="contract-section">
                    <div className="contract-section-heading">I. CÁC BÊN THAM GIA KÝ KẾT HỢP ĐỒNG</div>
                    <div className="contract-parties-grid">
                      {/* Bên cho thuê */}
                      <div className="contract-party-box">
                        <div className="contract-party-role">BÊN CHO THUÊ NHÀ Ở (BÊN A)</div>
                        <p><strong>Họ và tên:</strong> {c.landlordName || c.landlord?.fullName || 'Chưa cung cấp'}</p>
                        <p><strong>Số CCCD:</strong> {c.landlordIdCardNumber || 'Theo hồ sơ xác thực số SmartRental'}</p>
                        {c.landlordIdCardIssueDate && <p><strong>Ngày cấp:</strong> {c.landlordIdCardIssueDate}</p>}
                        <p><strong>Nơi thường trú:</strong> {c.landlordIdCardAddress || 'Theo thông tin đăng ký tài khoản'}</p>
                        <p><strong>Điện thoại:</strong> {c.landlordPhone || c.landlord?.phoneNumber || 'Chưa cung cấp'}</p>
                        <p><strong>Email:</strong> {c.landlordEmail || c.landlord?.email || 'Chưa cung cấp'}</p>
                      </div>

                      {/* Bên thuê */}
                      <div className="contract-party-box">
                        <div className="contract-party-role">BÊN THUÊ NHÀ Ở (BÊN B)</div>
                        <p><strong>Họ và tên:</strong> {c.tenantName || c.tenant?.fullName || 'Chưa cung cấp'}</p>
                        <p><strong>Số CCCD:</strong> {c.tenantIdCardNumber || 'Theo hồ sơ xác thực số SmartRental'}</p>
                        {c.tenantIdCardIssueDate && <p><strong>Ngày cấp:</strong> {c.tenantIdCardIssueDate}</p>}
                        <p><strong>Nơi thường trú:</strong> {c.tenantIdCardAddress || 'Theo thông tin đăng ký tài khoản'}</p>
                        <p><strong>Điện thoại:</strong> {c.tenantPhone || c.tenant?.phoneNumber || 'Chưa cung cấp'}</p>
                        <p><strong>Email:</strong> {c.tenantEmail || c.tenant?.email || 'Chưa cung cấp'}</p>
                      </div>
                    </div>
                  </div>

                  {/* Điều khoản hợp đồng: Điều 1 */}
                  <div className="contract-section">
                    <div className="contract-section-heading">II. NỘI DUNG CÁC ĐIỀU KHOẢN THỎA THUẬN</div>

                    <div className="contract-clause-item">
                      <span className="contract-clause-title">Điều 1. Các thông tin về nhà ở cho thuê</span>
                      <br />
                      1. <strong>Loại nhà ở:</strong> Phòng trọ / Căn hộ mini khép kín phục vụ nhu cầu lưu trú cá nhân.
                      <br />
                      2. <strong>Tên tài sản:</strong> <strong>{c.roomTitle || c.room?.title || 'Phòng trọ'}</strong>.
                      <br />
                      3. <strong>Vị trí, địa điểm nhà ở:</strong> {[c.roomAddress || c.room?.address, c.roomWard, c.roomDistrict || c.room?.district, c.roomCity || c.room?.city].filter(Boolean).join(', ') || 'Theo mô tả trên hệ thống'}.
                      <br />
                      4. <strong>Diện tích sử dụng nhà ở:</strong> {c.roomArea ? `${c.roomArea} m²` : 'Theo thực tế nhận phòng'}.
                      <br />
                      5. <strong>Hiện trạng chất lượng:</strong> Công trình kiên cố, hệ thống chiếu sáng, cấp thoát nước và thiết bị vệ sinh hoạt động tốt, an toàn.
                      <br />
                      6. <strong>Công năng sử dụng:</strong> Dùng để ở và sinh hoạt cá nhân hợp pháp theo quy định của pháp luật.
                      <br />
                      7. <strong>Trang thiết bị kèm theo:</strong> {c.roomAmenities && c.roomAmenities.length > 0 ? c.roomAmenities.join(', ') : 'Tiện ích cơ bản bàn giao theo thực tế phòng'}.
                    </div>
                  </div>
                </div>

                <div className="contract-page-footer">
                  <span>Mã HĐ: <strong>{code}</strong></span>
                  <span>SmartRental · Nền tảng giao dịch thuê trọ điện tử (Nghị định 96/2024/NĐ-CP)</span>
                  <span><strong>Trang 1 / 3</strong></span>
                </div>
              </div>

              {/* TRANG 2: CÁC ĐIỀU KHOẢN TÀI CHÍNH & VẬN HÀNH (ĐIỀU 2 ĐẾN ĐIỀU 7) */}
              <div className="contract-a4-page">
                <div className="contract-page-body">
                  <div className="contract-mini-header">
                    <span>HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)</span>
                    <span>Mã hợp đồng: <strong>{code}</strong></span>
                  </div>

                  <div className="contract-clause-item">
                    <span className="contract-clause-title">Điều 2. Giá thuê nhà ở và chi phí sử dụng dịch vụ</span>
                    <table className="contract-table">
                      <thead>
                        <tr>
                          <th style={{ width: '38%' }}>Nội dung thanh toán</th>
                          <th style={{ width: '30%' }}>Mức phí quy định</th>
                          <th style={{ width: '32%' }}>Phương thức & Tình trạng</th>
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

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 3. Phương thức và thời hạn thanh toán</span>
                    <br />
                    1. <strong>Phương thức thanh toán:</strong> Thanh toán bằng tiền Việt Nam đồng qua chuyển khoản ngân hàng hoặc cổng thanh toán số trên nền tảng SmartRental.
                    <br />
                    2. <strong>Thời hạn thanh toán:</strong> Tiền thuê phòng được thanh toán định kỳ hàng tháng, chậm nhất vào ngày {c.paymentDueDay ?? 5} của mỗi kỳ thuê.
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 4. Thời hạn cho thuê và thời điểm giao nhận nhà ở</span>
                    <br />
                    1. <strong>Thời hạn cho thuê:</strong> Bắt đầu từ ngày <strong>{c.startDate}</strong> đến hết ngày <strong>{c.endDate}</strong>.
                    <br />
                    2. <strong>Thời điểm bàn giao:</strong> Ngày <strong>{c.startDate}</strong>. Hai bên kiểm tra và bàn giao tài sản, chìa khóa phòng thực tế.
                    <br />
                    3. <strong>Gia hạn hợp đồng:</strong> Trước khi hết hạn thuê 30 ngày, Bên thuê có nguyện vọng tiếp tục thuê phải thông báo cho Bên cho thuê để thỏa thuận gia hạn hợp đồng bằng văn bản điện tử trên hệ thống.
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 5. Sử dụng nhà ở thuê và tuân thủ quy chế an toàn</span>
                    <br />
                    1. <strong>Mục đích sử dụng:</strong> Bên thuê chỉ sử dụng phòng vào mục đích để ở; tuyệt đối không sử dụng vào mục đích kinh doanh trái phép, không chứa chấp hàng cấm hoặc chất cháy nổ.
                    <br />
                    2. <strong>An toàn PCCC & Trật tự an toàn:</strong> Chấp hành nghiêm chỉnh nội quy phòng trọ, bảo đảm an toàn phòng cháy chữa cháy, giữ gìn trật tự và vệ sinh môi trường chung; đăng ký tạm trú đúng quy định pháp luật.
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 6. Quyền và nghĩa vụ của Bên cho thuê (theo Điều 18, 19 Luật Kinh doanh BĐS 2023)</span>
                    <br />
                    - <strong>Quyền của Bên cho thuê:</strong> Nhận đủ tiền thuê và tiền đặt cọc đúng hạn; yêu cầu Bên thuê bảo quản tài sản; bồi thường thiệt hại do lỗi Bên thuê; đơn phương chấm dứt hợp đồng khi Bên thuê vi phạm nghiêm trọng; yêu cầu nhận lại phòng khi hết hạn thuê.
                    <br />
                    - <strong>Nghĩa vụ của Bên cho thuê:</strong> Bàn giao nhà ở đúng hẹn và hiện trạng cam kết; bảo đảm cho Bên thuê sử dụng ổn định; sửa chữa kịp thời các hư hỏng kết cấu tự nhiên; không tự ý xâm nhập vào phòng thuê khi chưa được Bên thuê đồng ý; hoàn trả tiền cọc đúng quy định.
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 7. Quyền và nghĩa vụ của Bên thuê (theo Điều 20, 21 Luật Kinh doanh BĐS 2023)</span>
                    <br />
                    - <strong>Quyền của Bên thuê:</strong> Nhận bàn giao phòng trọ đúng thỏa thuận; sử dụng ổn định; yêu cầu bảo trì, sửa chữa hư hỏng kết cấu tự nhiên; nhận lại tiền đặt cọc khi thanh lý hợp đồng đúng thỏa thuận.
                    <br />
                    - <strong>Nghĩa vụ của Bên thuê:</strong> Sử dụng phòng đúng mục đích để ở; thanh toán tiền thuê, điện, nước đúng hạn; không tự ý cải tạo, phá dỡ làm thay đổi kết cấu; không cho thuê lại nếu không có sự đồng ý bằng văn bản của Bên cho thuê; bồi thường nếu làm mất mát, hư hỏng tài sản.
                  </div>
                </div>

                <div className="contract-page-footer">
                  <span>Mã HĐ: <strong>{code}</strong></span>
                  <span>SmartRental · Nền tảng giao dịch thuê trọ điện tử (Nghị định 96/2024/NĐ-CP)</span>
                  <span><strong>Trang 2 / 3</strong></span>
                </div>
              </div>

              {/* TRANG 3: ĐIỀU KHOẢN KẾT THÚC, PHÁP LÝ ĐIỆN TỬ & CHỮ KÝ SỐ VNPT SMARTCA */}
              <div className="contract-a4-page">
                <div className="contract-page-body">
                  <div className="contract-mini-header">
                    <span>HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)</span>
                    <span>Mã hợp đồng: <strong>{code}</strong></span>
                  </div>

                  <div className="contract-clause-item">
                    <span className="contract-clause-title">Điều 8. Trách nhiệm do vi phạm hợp đồng và Sự kiện bất khả kháng</span>
                    <br />
                    1. Bên nào vi phạm hợp đồng mà gây thiệt hại cho bên kia thì phải bồi thường toàn bộ thiệt hại thực tế phát sinh theo quy định pháp luật.
                    <br />
                    2. Miễn trừ trách nhiệm bồi thường nếu việc vi phạm hoặc chậm trễ phát sinh do sự kiện bất khả kháng (thiên tai, dịch bệnh, giải tỏa mặt bằng theo quyết định của cơ quan Nhà nước có thẩm quyền).
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 9. Thỏa thuận bổ sung riêng của hai bên</span>
                    <br />
                    {c.terms ? (
                      <div style={{ margin: '4px 0', padding: '6px 10px', background: '#f8fafc', borderLeft: '3px solid #167c5a', fontStyle: 'italic' }}>
                        {c.terms}
                      </div>
                    ) : (
                      <span>Hai bên cam kết tuân thủ đầy đủ các thỏa thuận theo quy chế thuê trọ của hệ thống SmartRental.</span>
                    )}
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 10. Chấm dứt hợp đồng và Tất toán hoàn cọc (Contract Closure)</span>
                    <br />
                    1. Hợp đồng chấm dứt khi hết thời hạn thuê, theo thỏa thuận trước hạn của hai bên hoặc khi một bên đơn phương chấm dứt hợp pháp do vi phạm nghiêm trọng.
                    <br />
                    2. Khi hợp đồng chấm dứt, Bên cho thuê hoàn trả lại 100% tiền đặt cọc cho Bên thuê sau khi nghiệm thu phòng và khấu trừ công nợ dịch vụ, bồi thường hư hỏng (nếu có) thông qua quy trình <strong>Tất toán hợp đồng (Contract Closure)</strong> trên hệ thống SmartRental.
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 11. Giải quyết tranh chấp</span>
                    <br />
                    Hai bên có trách nhiệm thương lượng, hòa giải khi phát sinh bất đồng (có thể đề nghị Ban quản trị SmartRental hỗ trợ hòa giải qua Trung tâm Khiếu nại / Support Center). Trường hợp không tự thỏa thuận được, tranh chấp sẽ được đưa ra Tòa án nhân dân có thẩm quyền để giải quyết theo quy định của pháp luật Việt Nam.
                  </div>

                  <div className="contract-clause-item" style={{ marginTop: '8px' }}>
                    <span className="contract-clause-title">Điều 12. Hình thức hợp đồng điện tử và Giá trị pháp lý (VNPT SmartCA)</span>
                    <br />
                    1. Hợp đồng này được tạo lập và ký kết dưới dạng thông điệp dữ liệu điện tử có giá trị pháp lý theo Luật Giao dịch điện tử số 20/2023/QH15.
                    <br />
                    2. Hai bên sử dụng <strong>Dịch vụ Chữ ký số từ xa VNPT SmartCA</strong> để ký số điện tử. Chữ ký số gắn liền với mã băm toàn vẹn (SHA-256) của hợp đồng này có giá trị pháp lý ràng buộc tương đương chữ ký tay và con dấu.
                    <br />
                    3. Hợp đồng có hiệu lực pháp lý kể từ thời điểm cả Bên cho thuê và Bên thuê hoàn tất ký số điện tử trên hệ thống SmartRental.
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
                            <CheckCircle2 size={15} />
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
                            <ShieldCheck size={13} />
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
                            <CheckCircle2 size={15} />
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
                            <ShieldCheck size={13} />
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

                <div className="contract-page-footer">
                  <span>Mã HĐ: <strong>{code}</strong></span>
                  <span>SmartRental · Hợp đồng điện tử xác thực số VNPT SmartCA</span>
                  <span><strong>Trang 3 / 3 (Hoàn tất)</strong></span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
