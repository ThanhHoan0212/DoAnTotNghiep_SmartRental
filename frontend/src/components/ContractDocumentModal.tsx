import { useAppDialog } from '../context/appDialogContext';
import { useState } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import {
  Download,
  Printer,
  X,
  FileText,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import type { Contract } from '../types/contract';
import './ContractPdfModal.css';

export type DocumentType = 'CONTRACT' | 'HANDOVER' | 'TERMINATION' | 'DISPUTE_RESOLUTION';

interface ContractDocumentModalProps {
  contract: Contract;
  docType: DocumentType;
  disputeData?: any;
  onClose: () => void;
}

export default function ContractDocumentModal({
  contract: c,
  docType,
  disputeData,
  onClose
}: ContractDocumentModalProps) {
  const { showNotice } = useAppDialog();
  const [isDownloading, setIsDownloading] = useState(false);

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

  const getDocTitle = () => {
    switch (docType) {
      case 'HANDOVER':
        return 'BIÊN BẢN BÀN GIAO PHÒNG TRỌ VÀ TRANG THIẾT BỊ';
      case 'TERMINATION':
        return 'BIÊN BẢN THANH LÝ VÀ CHẤM DỨT HỢP ĐỒNG THUÊ PHÒNG';
      case 'DISPUTE_RESOLUTION':
        return 'BIÊN BẢN HÒA GIẢI VÀ GIẢI QUYẾT TRANH CHẤP';
      case 'CONTRACT':
      default:
        return 'HỢP ĐỒNG THUÊ PHÒNG TRỌ ĐIỆN TỬ';
    }
  };

  const handleDownloadPdf = async () => {
    const pageElements = document.querySelectorAll<HTMLElement>('#doc-pdf-render-area .contract-a4-page');
    if (!pageElements || pageElements.length === 0) return;

    setIsDownloading(true);
    const scrollContainer = document.querySelector<HTMLElement>('.contract-pdf-scroll-container') ||
                            document.querySelector<HTMLElement>('.contract-pdf-overlay');
    const prevScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
    if (scrollContainer) scrollContainer.scrollTop = 0;

    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      for (let i = 0; i < pageElements.length; i++) {
        const pageEl = pageElements[i];
        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }

        const canvas = await html2canvas(pageEl, {
          scale: 2,
          useCORS: true,
          logging: false,
          allowTaint: true,
          backgroundColor: '#ffffff',
          windowWidth: 1200,
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }

      const code = c.contractCode || c.id.substring(0, 8);
      pdf.save(`${docType}_${code}.pdf`);
    } catch (err) {
      console.error('Lỗi xuất file PDF:', err);
      void showNotice({ title: 'Chưa tạo được PDF', message: 'Bạn có thể chọn “In / Lưu PDF” để lưu văn bản qua trình duyệt.', tone: 'error' });
    } finally {
      setIsDownloading(false);
      if (scrollContainer) scrollContainer.scrollTop = prevScrollTop;
    }
  };

  const isSigned = Boolean(c.tenantSignedAt && c.landlordSignedAt);

  return (
    <div className="contract-pdf-overlay" onClick={onClose}>
      <div className="contract-pdf-modal" onClick={e => e.stopPropagation()}>
        {/* Toolbar */}
        <div className="contract-pdf-toolbar">
          <div className="contract-pdf-title-info">
            <FileText size={20} color="#059669" />
            <div>
              <h3>{getDocTitle()}</h3>
              <div className="contract-pdf-meta">
                Mã HĐ: <strong>{c.contractCode}</strong>
                <span className="contract-pdf-status-tag" style={{
                  background: isSigned ? '#ecfdf5' : '#eff6ff',
                  color: isSigned ? '#059669' : '#2563eb'
                }}>
                  {isSigned ? '✓ ĐÃ KÝ SỐ ĐIỆN TỬ' : 'VĂN BẢN HỢP LỆ'}
                </span>
              </div>
            </div>
          </div>

          <div className="contract-pdf-actions">
            <button
              className="contract-pdf-btn"
              onClick={handlePrint}
              title="Mở giao diện in chuẩn A4 hoặc Lưu dạng PDF của trình duyệt"
            >
              <Printer size={16} />
              In / Lưu PDF
            </button>
            <button
              className="contract-pdf-btn contract-pdf-btn-primary"
              onClick={handleDownloadPdf}
              disabled={isDownloading}
            >
              {isDownloading ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
              {isDownloading ? 'Đang tạo PDF…' : 'Tải file PDF'}
            </button>
            <button className="contract-pdf-close" onClick={onClose}>
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Scrollable Preview Area */}
        <div className="contract-pdf-scroll-container">
          <div id="doc-pdf-render-area">
            {/* TRANG 1 */}
            <div className="contract-a4-page">
              <div className="national-header">
                <h4>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</h4>
                <div className="motto">Độc lập – Tự do – Hạnh phúc</div>
                <div className="divider-line"></div>
              </div>

              <div className="contract-main-title">
                <h2>{getDocTitle()}</h2>
                <div className="contract-doc-number">
                  Số: <strong>{c.contractCode}/{docType}</strong>
                </div>
                <div className="contract-date-location">
                  Hôm nay, {formatDate(c.formalizedAt || c.createdAt)}, tại nền tảng Quản lý thuê trọ SmartRental.
                </div>
              </div>

              {/* THÔNG TIN HAI BÊN */}
              <div className="parties-container">
                <div className="party-box">
                  <div className="party-role">BÊN CHO THUÊ (BÊN A - CHỦ NHÀ):</div>
                  <div className="party-info-row">
                    <span className="info-label">Họ và tên:</span>
                    <span className="info-val strong">{c.landlordName || '................................'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Số CCCD/Định danh:</span>
                    <span className="info-val">{c.landlordIdCardNumber || 'Chưa cập nhật'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Số điện thoại:</span>
                    <span className="info-val">{c.landlordPhone || '................................'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Email:</span>
                    <span className="info-val">{c.landlordEmail || '................................'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Nơi thường trú:</span>
                    <span className="info-val">{c.landlordIdCardAddress || c.roomAddress || 'Hồ Chí Minh'}</span>
                  </div>
                </div>

                <div className="party-box">
                  <div className="party-role">BÊN THUÊ (BÊN B - KHÁCH THUÊ):</div>
                  <div className="party-info-row">
                    <span className="info-label">Họ và tên:</span>
                    <span className="info-val strong">{c.tenantName || '................................'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Số CCCD/Định danh:</span>
                    <span className="info-val">{c.tenantIdCardNumber || 'Chưa cập nhật'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Số điện thoại:</span>
                    <span className="info-val">{c.tenantPhone || '................................'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Email:</span>
                    <span className="info-val">{c.tenantEmail || '................................'}</span>
                  </div>
                  <div className="party-info-row">
                    <span className="info-label">Nơi thường trú:</span>
                    <span className="info-val">{c.tenantIdCardAddress || 'Hồ Chí Minh'}</span>
                  </div>
                </div>
              </div>

              {/* NỘI DUNG TÙY THEO LOẠI TÀI LIỆU */}
              {docType === 'HANDOVER' && (
                <div className="contract-clauses">
                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 1: ĐỐI TƯỢNG BÀN GIAO VÀ HIỆN TRẠNG PHÒNG TRỌ</div>
                    <div className="clause-text">
                      Bên A tiến hành bàn giao phòng trọ cho Bên B sử dụng theo hợp đồng thuê <strong>{c.contractCode}</strong>:
                    </div>
                    <ul className="clause-bullets">
                      <li><strong>Phòng trọ:</strong> {c.roomTitle}</li>
                      <li><strong>Địa chỉ:</strong> {c.roomAddress}, {c.roomWard ? c.roomWard + ', ' : ''}{c.roomDistrict}, {c.roomCity || 'TP. Hồ Chí Minh'}</li>
                      <li><strong>Diện tích sử dụng:</strong> {c.roomArea ? `${c.roomArea} m²` : 'Tiêu chuẩn'}</li>
                      <li><strong>Tình trạng chung:</strong> Tường, trần, nền nhà sạch sẽ, hệ thống cửa khóa hoạt động bình thường, không có dấu hiệu nứt vỡ hay hư hỏng.</li>
                    </ul>
                  </div>

                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 2: CHỈ SỐ CÔNG TƠ ĐIỆN VÀ NƯỚC TẠI THỜI ĐIỂM BÀN GIAO</div>
                    <div className="clause-text">Hai bên cùng nhau kiểm tra và chốt chỉ số công tơ ban đầu như sau:</div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, fontSize: '13px' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                          <th style={{ padding: '6px 10px', textAlign: 'left', border: '1px solid #cbd5e1' }}>Hạng mục</th>
                          <th style={{ padding: '6px 10px', textAlign: 'center', border: '1px solid #cbd5e1' }}>Chỉ số chốt đầu kỳ</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left', border: '1px solid #cbd5e1' }}>Tình trạng công tơ</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Công tơ Điện (kWh)</td>
                          <td style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 'bold', border: '1px solid #cbd5e1' }}>00000</td>
                          <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Niêm phong nguyên vẹn, chạy chuẩn</td>
                        </tr>
                        <tr>
                          <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Đồng hồ Nước (m³)</td>
                          <td style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 'bold', border: '1px solid #cbd5e1' }}>0000</td>
                          <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Hoạt động tốt, không rò rỉ</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 3: DANH MỤC TRANG THIẾT BỊ VÀ TÀI SẢN KÈM THEO</div>
                    <div className="clause-text">
                      Các tiện ích và thiết bị bàn giao kèm phòng gồm:{' '}
                      <strong>{c.roomAmenities && c.roomAmenities.length > 0 ? c.roomAmenities.join(', ') : 'Điều hòa, Bình nóng lạnh, Giường ngủ, Tủ quần áo, Thiết bị vệ sinh cao cấp'}</strong>.
                    </div>
                  </div>
                </div>
              )}

              {docType === 'TERMINATION' && (
                <div className="contract-clauses">
                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 1: CĂN CỨ VÀ NỘI DUNG CHẤM DỨT HỢP ĐỒNG</div>
                    <div className="clause-text">
                      Căn cứ Hợp đồng thuê phòng số <strong>{c.contractCode}</strong> có thời hạn từ {c.startDate} đến {c.endDate}.
                      Hai bên cùng tự nguyện thống nhất chấm dứt hiệu lực hợp đồng kể từ ngày{' '}
                      <strong>{c.agreedEndDate || c.endDate}</strong>.
                    </div>
                  </div>

                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 2: QUYẾT TOÁN TÀI CHÍNH VÀ TIỀN ĐẶT CỌC</div>
                    <div className="clause-text">
                      Số tiền đặt cọc Bên B đã nộp cho Bên A là <strong>{formatMoney(c.depositAmount)}</strong>.
                      Hai bên đã kiểm tra hiện trạng phòng và thống nhất quyết toán nghĩa vụ tài chính hoàn cọc theo đúng thỏa thuận ghi nhận trên hệ thống SmartRental.
                    </div>
                  </div>

                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 3: BÀN GIAO LẠI MẶT BẰNG VÀ CAM KẾT CHUNG</div>
                    <div className="clause-text">
                      Bên B đã bàn giao lại toàn bộ chìa khóa, phòng trọ và trang thiết bị cho Bên A. Kể từ ngày ký biên bản này, hai bên không còn bất kỳ khiếu nại hay tranh chấp nào liên quan đến hợp đồng thuê nói trên.
                    </div>
                  </div>
                </div>
              )}

              {docType === 'DISPUTE_RESOLUTION' && (
                <div className="contract-clauses">
                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 1: NỘI DUNG VỤ VIỆC KHIẾU NẠI & TRANH CHẤP</div>
                    <div className="clause-text">
                      Vụ việc tranh chấp phát sinh từ Hợp đồng thuê số <strong>{c.contractCode}</strong>:
                    </div>
                    <ul className="clause-bullets">
                      <li><strong>Mã tranh chấp:</strong> {disputeData?.disputeCode || 'TC-' + c.id.substring(0, 8)}</li>
                      <li><strong>Nội dung khiếu nại:</strong> {disputeData?.title || 'Tranh chấp nghĩa vụ thực hiện hợp đồng'}</li>
                      <li><strong>Chi tiết:</strong> {disputeData?.description || 'Hai bên đã trao đổi và cung cấp các chứng cứ tài liệu liên quan trên hệ thống.'}</li>
                      {disputeData?.claimAmount && <li><strong>Số tiền yêu cầu giải quyết:</strong> {formatMoney(disputeData.claimAmount)}</li>}
                    </ul>
                  </div>

                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 2: KẾT QUẢ THƯƠNG LƯỢNG VÀ HÒA GIẢI THÀNH</div>
                    <div className="clause-text">
                      Dưới sự hỗ trợ của Ban quản trị SmartRental, hai bên đã cùng nhau trao đổi thẳng thắn và đạt được thỏa thuận giải quyết dứt điểm như sau:
                    </div>
                    <div style={{ padding: '10px 14px', background: '#f8fafc', borderLeft: '4px solid #10b981', margin: '8px 0', fontSize: '13px' }}>
                      {disputeData?.settlementAgreement || disputeData?.settlementRecord || 'Hai bên cam kết tuân thủ đầy đủ các thỏa thuận đã ghi nhận và chính thức khép lại hồ sơ khiếu nại.'}
                    </div>
                  </div>
                </div>
              )}

              {docType === 'CONTRACT' && (
                <div className="contract-clauses">
                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 1: PHÒNG THUÊ VÀ MỤC ĐÍCH THUÊ</div>
                    <div className="clause-text">
                      Bên A đồng ý cho Bên B thuê phòng trọ: <strong>{c.roomTitle}</strong> tại địa chỉ{' '}
                      <strong>{c.roomAddress}, {c.roomWard ? c.roomWard + ', ' : ''}{c.roomDistrict}, {c.roomCity || 'TP. Hồ Chí Minh'}</strong>.
                      Mục đích thuê: Dùng để ở và sinh hoạt hợp pháp.
                    </div>
                  </div>

                  <div className="clause-item">
                    <div className="clause-title">ĐIỀU 2: THỜI HẠN THUÊ VÀ GIÁ THUÊ</div>
                    <ul className="clause-bullets">
                      <li><strong>Thời hạn thuê:</strong> Từ ngày <strong>{c.startDate}</strong> đến hết ngày <strong>{c.endDate}</strong>.</li>
                      <li><strong>Giá tiền thuê phòng:</strong> <strong>{formatMoney(c.monthlyRent)}</strong> / tháng.</li>
                      <li><strong>Tiền đặt cọc bảo đảm:</strong> <strong>{formatMoney(c.depositAmount)}</strong>. Tiền cọc được hoàn lại khi hết hạn hợp đồng theo điều khoản quy định.</li>
                      <li><strong>Kỳ thanh toán:</strong> Định kỳ từ ngày 01 đến ngày 05 hàng tháng.</li>
                    </ul>
                  </div>
                </div>
              )}

              {/* KHU VỰC KÝ TÊN & DẤU CHỮ KÝ SỐ */}
              <div className="signatures-container" style={{ marginTop: '30px' }}>
                <div className="sig-column">
                  <div className="sig-title">ĐẠI DIỆN BÊN CHO THUÊ (BÊN A)</div>
                  <div className="sig-subtitle">(Ký, ghi rõ họ tên và đóng dấu số điện tử)</div>

                  {c.landlordSignedAt ? (
                    <div className="smartca-signature-box">
                      <div className="smartca-header">
                        <ShieldCheck size={18} color="#059669" />
                        <span>KÝ BỞI: <strong>{c.landlordName}</strong></span>
                      </div>
                      <div className="smartca-detail">Dịch vụ: <strong>VNPT SmartCA</strong></div>
                      <div className="smartca-detail">Mã GD ký: <code>{c.landlordSignTxnId || 'VNPT-TXN-SUCCESS'}</code></div>
                      <div className="smartca-detail">Thời gian ký: <strong>{formatDateTime(c.landlordSignedAt)}</strong></div>
                      <div className="smartca-verified">✓ CHỮ KÝ SỐ ĐIỆN TỬ HỢP LỆ THEO LUẬT GDĐT</div>
                    </div>
                  ) : (
                    <div className="unsigned-box">
                      <em>(Chưa ký số)</em>
                    </div>
                  )}
                </div>

                <div className="sig-column">
                  <div className="sig-title">ĐẠI DIỆN BÊN THUÊ (BÊN B)</div>
                  <div className="sig-subtitle">(Ký, ghi rõ họ tên và đóng dấu số điện tử)</div>

                  {c.tenantSignedAt ? (
                    <div className="smartca-signature-box">
                      <div className="smartca-header">
                        <ShieldCheck size={18} color="#059669" />
                        <span>KÝ BỞI: <strong>{c.tenantName}</strong></span>
                      </div>
                      <div className="smartca-detail">Dịch vụ: <strong>VNPT SmartCA</strong></div>
                      <div className="smartca-detail">Mã GD ký: <code>{c.tenantSignTxnId || 'VNPT-TXN-SUCCESS'}</code></div>
                      <div className="smartca-detail">Thời gian ký: <strong>{formatDateTime(c.tenantSignedAt)}</strong></div>
                      <div className="smartca-verified">✓ CHỮ KÝ SỐ ĐIỆN TỬ HỢP LỆ THEO LUẬT GDĐT</div>
                    </div>
                  ) : (
                    <div className="unsigned-box">
                      <em>(Chưa ký số)</em>
                    </div>
                  )}
                </div>
              </div>

              {/* FOOTER TRANG */}
              <div className="page-footer-note" style={{ marginTop: '24px', textAlign: 'center', fontSize: '11px', color: '#94a3b8', borderTop: '1px solid #f1f5f9', paddingTop: '10px' }}>
                Hệ thống Quản lý thuê trọ thông minh SmartRental • Văn bản số hóa bảo đảm giá trị pháp lý theo Luật Giao dịch điện tử 2023.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
