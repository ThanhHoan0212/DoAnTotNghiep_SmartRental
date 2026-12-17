import { useEffect, useRef, useState } from 'react';
import { Download, Eye, FileSignature, FileText, Loader2, Printer, X } from 'lucide-react';
import { smartcaService, type SigningDocumentInfo } from '../services/smartcaService';
import type { Contract } from '../types/contract';
import ContractSignedDocument from './ContractSignedDocument';
import './ContractPdfModal.css';

interface ContractPdfModalProps {
  contract: Contract;
  onClose: () => void;
}

export default function ContractPdfModal({ contract: c, onClose }: ContractPdfModalProps) {
  const toolbar = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showRawText, setShowRawText] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [pdfInfo, setPdfInfo] = useState<SigningDocumentInfo>();

  useEffect(() => {
    let active = true;
    smartcaService.documentInfo(c.id).then(info => { if (active) setPdfInfo(info); })
      .catch(err => { if (active) setPdfError(err instanceof Error ? err.message : 'Chưa kiểm tra được PDF.'); });
    return () => { active = false; };
  }, [c.id, c.tenantSignedAt, c.landlordSignedAt, c.documentHash]);

  const draft = !c.documentContent && pdfInfo?.mode === 'DRAFT';
  const content = c.documentContent || (draft ? pdfInfo?.draftContent : undefined);
  const code = c.contractCode || c.contractNumber || c.requestCode || c.id.slice(0, 8);
  const signedCount = Number(!!c.tenantSignedAt) + Number(!!c.landlordSignedAt);
  const demo = pdfInfo?.mode === 'SMARTCA_UAT' || pdfInfo?.mode === 'SANDBOX'
    || c.tenantSignatureSandbox || c.landlordSignatureSandbox;
  const signedOriginal = !demo && pdfInfo?.mode === 'SMARTCA' && pdfInfo.integrityVerified
    && pdfInfo.signatureCount === 2 && signedCount === 2;
  const downloadLabel = draft ? 'Tải dự thảo' : signedOriginal ? 'Tải bản chính đã ký'
    : pdfInfo?.mode === 'SMARTCA_UAT' ? 'Tải PDF thử nghiệm'
    : pdfInfo?.mode === 'SANDBOX' ? 'Tải PDF mô phỏng'
    : pdfInfo?.mode === 'LEGACY' ? 'Tải bản ghi nhận'
    : pdfInfo?.integrityVerified ? 'Tải PDF gốc' : 'Tải file PDF';

  function showSignatures() {
    setShowRawText(false);
    requestAnimationFrame(() => {
      const heading = document.getElementById('contract-signatures-heading');
      if (!heading || !toolbar.current) return;
      heading.style.scrollMarginTop = `${toolbar.current.offsetHeight + 28}px`;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    });
  }

  async function handleDownloadPdf(readingCopy = false) {
    setIsDownloading(true);
    setPdfError('');
    try {
      const blob = await smartcaService.downloadDocument(c.id, readingCopy);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${draft ? 'Du_thao' : 'Hop_dong'}_${code}${readingCopy ? '_ban_doc' : ''}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Chưa tải được PDF. Vui lòng thử lại.');
    } finally {
      setIsDownloading(false);
    }
  }

  return <div className="contract-pdf-overlay" onClick={onClose}>
    <div className="contract-pdf-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="agreement-title">
      <div className="contract-pdf-toolbar agreement-toolbar" ref={toolbar}>
        <div className="contract-pdf-title-info">
          <FileText size={20} color="#167c5a" aria-hidden="true" />
          <h3 id="agreement-title">{draft ? 'Dự thảo' : 'Hợp đồng thuê phòng'} · {code}</h3>
          {content && <span className="contract-pdf-status-tag">
            {draft ? 'Chưa đặt cọc' : signedCount === 0 ? 'Chưa ký'
              : `${demo ? 'Ký thử nghiệm' : 'Đã ký'} · ${signedCount}/2 bên`}
          </span>}
        </div>
        <div className="contract-pdf-actions">
          {content && <>
            <button type="button" className="contract-pdf-btn" onClick={() => setShowRawText(!showRawText)}>
              <Eye size={15} />{showRawText ? 'Xem A4' : 'Xem văn bản'}
            </button>
            <button type="button" className="contract-pdf-btn" onClick={() => window.print()} disabled={showRawText}
              title={showRawText ? 'Chọn định dạng A4 để in' : 'In bản đọc qua trình duyệt'}>
              <Printer size={15} />{signedCount ? 'In bản đọc' : 'In / Lưu PDF'}
            </button>
          </>}
          {(content || pdfInfo?.integrityVerified) && <button type="button"
            className="contract-pdf-btn contract-pdf-btn-primary" onClick={() => void handleDownloadPdf()} disabled={isDownloading}>
            {isDownloading ? <Loader2 size={15} className="spin-animation" /> : <Download size={15} />}
            {isDownloading ? 'Đang tải…' : downloadLabel}
          </button>}
          <button type="button" className="contract-pdf-btn" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
      </div>
      {pdfError && <p role="alert" className="contract-pdf-note">{pdfError}</p>}
      {pdfInfo && content && <p role="status" className="contract-pdf-note">
        {draft ? 'Kiểm tra giá thuê, tiền cọc, thời hạn, phí dịch vụ và Điều 9 trước khi đặt cọc. Sau khi thanh toán, hai bên cần đọc lại bản dùng để ký.'
          : pdfInfo.mode === 'SANDBOX' ? 'Bản mô phỏng, không chứa chữ ký số thật.'
          : pdfInfo.mode === 'LEGACY' ? 'Hồ sơ cũ chỉ hiển thị thông tin ký đã lưu. Chưa có PDF gốc chứa chữ ký số để kiểm tra.'
          : pdfInfo.integrityVerified ? `${demo ? 'PDF thử nghiệm' : 'PDF gốc'} có ${pdfInfo.signatureCount} chữ ký số đã qua kiểm tra tính toàn vẹn.`
          : pdfInfo.signatureCount ? 'Chưa xác minh được đầy đủ chữ ký trong PDF.' : 'PDF hiện chưa có chữ ký số.'}
        {pdfInfo.integrityVerified
          ? pdfInfo.signaturesVisible === false
            ? ' File gốc cũ có chữ ký số ẩn. Chọn bản đọc để xem tên và thời gian ký của từng bên.'
            : ' Tải tệp gốc để giữ chữ ký số. Bản in chỉ hiển thị thông tin ký.'
          : !draft && ' Bản in từ trình duyệt chỉ dùng để đọc.'}
      </p>}
      {!draft && ((content && signedCount > 0) || pdfInfo?.integrityVerified) &&
        <div className="contract-pdf-signing-actions">
          {content && <button type="button" className="contract-pdf-btn" onClick={showSignatures}>
            <FileSignature size={15} aria-hidden="true" />Xem chữ ký
          </button>}
          {pdfInfo?.integrityVerified && <button type="button" className="contract-pdf-btn"
            disabled={isDownloading} onClick={() => void handleDownloadPdf(true)}>
            <Download size={15} aria-hidden="true" />Tải bản đọc có thông tin ký
          </button>}
        </div>}
      <div className="contract-pdf-scroll-container">
        {content ? showRawText
          ? <pre className="contract-pdf-text">{content}</pre>
          : <ContractSignedDocument contract={c} mode={pdfInfo?.mode} draftContent={draft ? content : undefined} />
          : !pdfError && <p className="contract-pdf-text" role="status">{pdfInfo
            ? 'Chưa có văn bản hợp đồng được lưu cho yêu cầu này.' : 'Đang tải văn bản…'}</p>}
      </div>
    </div>
  </div>;
}
