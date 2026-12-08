import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, FileCheck2, Loader2, ShieldCheck, Smartphone, X } from 'lucide-react';
import type { Contract } from '../types/contract';
import type { SmartCaCapabilities, SmartCaCertificateInfo, SmartCaInitiateResponse, SmartCaStatusResponse } from '../types/smartca';
import { smartcaService } from '../services/smartcaService';
import './SmartCaSignModal.css';

interface Props {
  contract: Contract; userCccd?: string; userName?: string; userRole: 'TENANT' | 'LANDLORD';
  onSuccess: (updated: Contract) => void; onClose: () => void;
}
const ended = new Set(['FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED']);
export default function SmartCaSignModal({ contract, userName, userRole, onSuccess, onClose }: Props) {
  const [setup, setSetup] = useState<SmartCaCapabilities>();
  const [certificates, setCertificates] = useState<SmartCaCertificateInfo[]>([]);
  const [serial, setSerial] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [transaction, setTransaction] = useState<SmartCaInitiateResponse | null>(null);
  const [result, setResult] = useState<SmartCaStatusResponse | null>(null);
  const [terminal, setTerminal] = useState(false);
  const [retry, setRetry] = useState(0);
  const [reload, setReload] = useState(0);
  const [certificatesLoaded, setCertificatesLoaded] = useState(false);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(Date.now);
  const inFlight = useRef<{id: string; promise: Promise<SmartCaStatusResponse>} | null>(null);
  const locked = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const successRef = useRef(onSuccess);
  useEffect(() => { successRef.current = onSuccess; }, [onSuccess]);
  useEffect(() => {
    const before = document.activeElement;
    dialog.current?.focus();
    return () => { if (before instanceof HTMLElement) before.focus(); };
  }, [contract.id]);
  useEffect(() => {
    let active = true;
    Promise.all([smartcaService.capabilities(), smartcaService.current(contract.id)]).then(async ([capability, current]) => {
      if (!active) return;
      setSetup(capability); setTransaction(current);
      if (!capability.sandbox && !current && capability.ready) {
        const list = await smartcaService.getCertificates();
        if (!active) return;
        setCertificates(list); setSerial(list[0]?.serialNumber || ''); setCertificatesLoaded(true);
      }
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : 'Chưa tải được thông tin ký số.'); })
      .finally(() => { if (active) setInitializing(false); });
    return () => { active = false; };
  }, [contract.id, reload]);
  useEffect(() => {
    if (!transaction || terminal || result?.status === 'SIGNED') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [transaction, terminal, result?.status]);
  useEffect(() => {
    if (!transaction || terminal || result?.status === 'SIGNED') return;
    let active = true;
    let timer: number | undefined;
    let failures = 0;
    async function poll() {
      setChecking(true);
      try {
        const id = transaction!.transactionId;
        if (!inFlight.current || inFlight.current.id !== id) {
          inFlight.current = { id, promise: smartcaService.getStatus(contract.id, id) };
        }
        const flight = inFlight.current;
        let next: SmartCaStatusResponse;
        try { next = await flight.promise; }
        finally { if (inFlight.current === flight) inFlight.current = null; }
        if (!active) return;
        failures = 0; setError('');
        if (next.status === 'SIGNED') {
          setResult(next);
          if (next.contract) successRef.current(next.contract);
          return;
        }
        if (ended.has(next.status)) { setTerminal(true); setError(next.message || 'Yêu cầu ký đã kết thúc.'); return; }
        timer = window.setTimeout(() => void poll(), 4000);
      } catch (err) {
        if (!active) return;
        failures++;
        setError(err instanceof Error ? err.message : 'Chưa kiểm tra được trạng thái ký.');
        if (failures < 3) timer = window.setTimeout(() => void poll(), failures * 5000);
      } finally { if (active) setChecking(false); }
    }
    if (!transaction.sandbox || transaction.status === 'SIGNED') void poll();
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, [contract.id, transaction, terminal, result?.status, retry]);
  function reloadSetup() {
    setInitializing(true); setError(''); setTransaction(null); setTerminal(false); setResult(null);
    setAccepted(false); setCertificates([]); setSerial(''); setCertificatesLoaded(false); setChecking(false);
    setNow(Date.now()); setReload(n => n + 1);
  }
  async function initiate() {
    if (locked.current || !accepted) return;
    locked.current = true; setLoading(true); setError('');
    try {
      const next = await smartcaService.initiate(contract.id, serial ? { serialNumber: serial } : {});
      setNow(Date.now()); setTransaction(next); setTerminal(ended.has(next.status));
      if (ended.has(next.status)) setError(next.message || 'Chưa gửi được yêu cầu ký.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Chưa tạo được yêu cầu ký.'); }
    finally { locked.current = false; setLoading(false); }
  }
  async function cancel() {
    if (locked.current || !transaction) return;
    locked.current = true; setLoading(true);
    try { const next = await smartcaService.cancel(contract.id, transaction.transactionId); setTerminal(true); setError(next.message || 'Đã hủy yêu cầu.'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Chưa hủy được yêu cầu.'); }
    finally { locked.current = false; setLoading(false); }
  }
  async function simulate() {
    if (locked.current || !transaction?.sandbox) return;
    locked.current = true; setLoading(true); setError('');
    try {
      const next = await smartcaService.confirm(contract.id, { transactionId: transaction.transactionId, sandboxConfirm: true });
      if (next.status === 'SIGNED') { setResult(next); if (next.contract) onSuccess(next.contract); }
      else if (ended.has(next.status)) { setTerminal(true); setError(next.message || 'Yêu cầu đã kết thúc.'); }
      else setError(next.message || 'Chưa hoàn tất mô phỏng. Vui lòng kiểm tra lại.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Chưa hoàn tất mô phỏng.'); }
    finally { locked.current = false; setLoading(false); }
  }
  async function download() {
    try {
      const blob = await smartcaService.downloadDocument(contract.id); const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `Hop_dong_${contract.contractCode || contract.id}.pdf`; a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) { setError(err instanceof Error ? err.message : 'Chưa tải được PDF.'); }
  }
  function keyboard(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape' && !loading) onClose();
    if (e.key !== 'Tab') return;
    const items = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]');
    if (!items?.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  const secondsLeft = transaction ? Math.max(0, Math.ceil((Date.parse(transaction.expiresAt) - now) / 1000)) : 0;
  const expired = !!transaction && secondsLeft === 0;
  return <div className="smartca-backdrop" onClick={() => { if (!loading) onClose(); }}>
    <div className="smartca-modal" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="smartca-title" onKeyDown={keyboard} onClick={e => e.stopPropagation()}>
      <div className="smartca-header"><div className="smartca-brand"><ShieldCheck size={26} aria-hidden="true" /><div><h3 id="smartca-title">Ký hợp đồng qua SmartCA</h3>
        <span>{setup?.sandbox ? 'Chế độ mô phỏng' : setup?.environment === 'UAT' ? 'Môi trường SmartCA Demo' : 'VNPT SmartCA'}</span></div></div>
        <button type="button" className="smartca-close-btn" aria-label="Đóng" disabled={loading} onClick={onClose}><X size={18} /></button></div>
      <div className="smartca-body">
        {error && <div role="alert" className="smartca-error"><AlertCircle size={18} /><span>{error}</span></div>}
        {initializing ? <p role="status"><Loader2 size={18} /> Đang tải thông tin ký…</p> : result?.status === 'SIGNED' ? <div className="smartca-success-card">
          <FileCheck2 size={32} /><h3>{result.verified ? 'Đã xác minh chữ ký và lưu PDF' : 'Đã hoàn tất mô phỏng'}</h3>
          <p>{result.message}</p>{result.certSerial && <p>Chứng thư: {result.certSerial}</p>}
          {result.signedAt && <p>Ghi nhận lúc {new Date(result.signedAt).toLocaleString('vi-VN')}</p>}
          <p>{result.contractCompleted ? 'Hai bên đã hoàn tất bước ký.' : 'Đang chờ bên còn lại ký hợp đồng.'}</p>
          <button type="button" className="btn btn-primary" onClick={() => void download()}>Tải PDF hợp đồng</button>
        </div> : transaction ? <>
          <div className="smartca-info-card"><p><strong>Mã yêu cầu:</strong> {transaction.transactionId}</p><p><strong>Tài liệu:</strong> {transaction.docId}</p>
            <p>Hết hạn lúc {new Date(transaction.expiresAt).toLocaleString('vi-VN')}</p>
            {!terminal && <p className="smartca-countdown">{expired ? 'Đã hết thời gian xác nhận. Kiểm tra lại để nhận kết quả cuối cùng.' : `Thời gian còn lại: ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`}</p>}</div>
          {!terminal && (transaction.sandbox ? <p>Đây là mô phỏng nghiệp vụ, không tạo chữ ký số thật.</p> : <div className="smartca-radar-text"><Smartphone size={28} aria-hidden="true" />
            <h4>Mở ứng dụng {setup?.environment === 'UAT' ? 'SmartCA Demo' : 'VNPT SmartCA'} để xác nhận</h4>
            <p>Kiểm tra đúng tài liệu và người ký trên ứng dụng trước khi đồng ý. Bạn có thể đóng cửa sổ này; hệ thống vẫn tiếp tục cập nhật kết quả.</p></div>)}
          {!terminal && transaction.sandbox && !expired && <button type="button" className="btn btn-outline" disabled={loading} onClick={() => void simulate()}>Xác nhận mô phỏng</button>}
          {!terminal && !transaction.sandbox && <button type="button" className="btn btn-outline" disabled={checking || loading} onClick={() => setRetry(n => n + 1)}>{checking ? 'Đang kiểm tra…' : 'Kiểm tra lại trạng thái'}</button>}
          {!terminal && <button type="button" className="btn btn-outline" disabled={loading} onClick={() => void cancel()}>Hủy yêu cầu trên SmartRental</button>}
          {(terminal || expired && transaction.sandbox) && <button type="button" className="btn btn-primary" disabled={loading} onClick={reloadSetup}>Chuẩn bị yêu cầu mới</button>}
        </> : <>
          <div className="smartca-info-card"><p>Hợp đồng: <strong>{contract.contractCode}</strong></p><p>Người ký: {userName}</p><p>{userRole === 'TENANT' ? 'Bên thuê' : 'Bên cho thuê'}</p></div>
          {setup?.sandbox && <p role="status">Chế độ mô phỏng đang bật. PDF tải xuống sẽ ghi rõ đây là bản mô phỏng.</p>}
          {setup && !setup.ready && <p role="alert">{setup.message || 'Dịch vụ ký số chưa sẵn sàng. Vui lòng liên hệ quản trị viên.'}</p>}
          {!setup?.sandbox && certificates.length > 0 && <label>Chứng thư dùng để ký<select value={serial} onChange={e => setSerial(e.target.value)}>{certificates.map(cert => <option key={cert.serialNumber} value={cert.serialNumber}>{cert.subject} · {cert.serialNumber}</option>)}</select></label>}
          {setup?.ready && !setup.sandbox && certificatesLoaded && !certificates.length && <p>Chưa tìm thấy chứng thư của bạn. Kiểm tra chứng thư đang hoạt động trên SmartCA và thông tin định danh đã xác thực trong hồ sơ SmartRental.</p>}
          {(error || !setup?.ready || certificatesLoaded && !certificates.length) && <button type="button" className="btn btn-outline" onClick={reloadSetup}>Tải lại thông tin ký số</button>}
          <details><summary>Đọc nội dung hợp đồng</summary><pre className="smartca-document">{contract.documentContent}</pre></details>
          <button type="button" className="btn btn-outline" onClick={() => void download()}>Tải PDF để đọc trước khi ký</button>
          <label className="smartca-consent"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />Tôi đã đọc và đồng ý với nội dung hợp đồng.</label>
          <button type="button" className="btn btn-primary" onClick={() => void initiate()} disabled={loading || !accepted || !setup?.ready || !contract.documentContent || (!setup.sandbox && !serial)}>
            {loading ? <Loader2 size={16} /> : <Check size={16} />} Tạo yêu cầu ký</button>
        </>}
      </div>
      <div className="smartca-footer"><button type="button" className="btn btn-outline" onClick={onClose} disabled={loading}>Đóng</button></div>
    </div>
  </div>;
}
