import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { paymentService, type VnpayPayment } from '../services/paymentService';
import { invoiceService, type InvoiceDetail } from '../services/invoiceService';
import { CheckCircle2, XCircle, AlertTriangle, Clock, ArrowRight, ShieldCheck, RefreshCw, Receipt } from 'lucide-react';

export default function VnpayReturnPage() {
  const [params] = useSearchParams();
  const reference = params.get('vnp_TxnRef');
  const [payment, setPayment] = useState<VnpayPayment | null>(null);
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [isConfirmingSandbox, setIsConfirmingSandbox] = useState(false);

  // Phân loại giao dịch theo tiền tố mã tham chiếu
  const isInvoicePayment = Boolean(reference && reference.startsWith('INV'));
  const isContractDeposit = Boolean(reference && /^[a-f0-9]{32}$/i.test(reference));

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const verify = async () => {
      if (!reference || (!isInvoicePayment && !isContractDeposit)) {
        setError('Thiếu hoặc sai mã giao dịch VNPAY.');
        setWaiting(false);
        return;
      }

      // Thu thập toàn bộ tham số trả về từ VNPAY
      const fields: Record<string, string> = {};
      params.forEach((val, key) => {
        fields[key] = val;
      });

      try {
        if (isInvoicePayment) {
          // ==========================================
          // 1. XỬ LÝ THANH TOÁN HÓA ĐƠN (TIỀN TỐ INV)
          // ==========================================
          let invResult: InvoiceDetail | null = null;

          if (fields.vnp_ResponseCode) {
            try {
              invResult = await invoiceService.processVnpayReturn(fields);
            } catch (e: any) {
              console.warn('invoice processReturn error, falling back to status:', e);
            }
          }

          if (!invResult) {
            invResult = await invoiceService.getInvoiceByPaymentReference(reference);
          }

          if (disposed) return;
          setInvoice(invResult);
          setError('');
          setWaiting(false);
        } else {
          // ==========================================
          // 2. XỬ LÝ THANH TOÁN TIỀN CỌC HỢP ĐỒNG (HEX 32)
          // ==========================================
          let result: VnpayPayment | null = null;

          if (fields.vnp_ResponseCode) {
            try {
              result = await paymentService.processReturn(fields);
            } catch (e: any) {
              console.warn('processReturn error, falling back to reconcile/status:', e);
            }
          }

          if (!result) {
            try {
              const verification = await paymentService.reconcile(reference);
              result = verification.payment;
            } catch {
              result = await paymentService.status(reference);
            }
          }

          if (disposed) return;
          setPayment(result);
          setError('');
          setWaiting(false);
        }
      } catch (err: any) {
        if (disposed) return;
        setError(err instanceof Error ? err.message : 'Không thể kiểm tra giao dịch.');
        setWaiting(false);
      }
    };

    void verify();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [reference, refresh, params, isInvoicePayment, isContractDeposit]);

  const handleSandboxConfirm = async () => {
    if (!reference) return;
    setIsConfirmingSandbox(true);
    try {
      if (isInvoicePayment) {
        const confirmed = await invoiceService.confirmVnpayPaymentSandboxByReference(reference);
        setInvoice(confirmed);
        setError('');
      } else {
        const confirmed = await paymentService.confirmSandbox(reference);
        setPayment(confirmed);
        setError('');
      }
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Không thể xác nhận giao dịch sandbox.');
    } finally {
      setIsConfirmingSandbox(false);
    }
  };

  // Trạng thái theo loại giao dịch
  const isSuccess = isInvoicePayment
    ? invoice?.status === 'PAID'
    : payment?.status === 'SUCCESS';

  const isFailed = isInvoicePayment
    ? (Boolean(params.get('vnp_ResponseCode')) && params.get('vnp_ResponseCode') !== '00') || invoice?.status === 'CANCELLED'
    : payment?.status === 'FAILED';

  const isPending = waiting || (isInvoicePayment ? (!isSuccess && !isFailed) : payment?.status === 'PENDING');
  const isReviewRequired = !isInvoicePayment && payment?.status === 'REVIEW_REQUIRED';

  return (
    <main className="container payment-page" style={{ padding: '60px 20px', maxWidth: 680 }}>
      <div style={{
        background: '#fff',
        borderRadius: 16,
        padding: '40px 32px',
        boxShadow: '0 10px 30px rgba(0,0,0,0.06)',
        border: '1px solid #eef2f5',
        textAlign: 'center'
      }}>
        {/* Biểu tượng trạng thái */}
        {isSuccess && (
          <div style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: '#ecfdf5',
            color: '#10b981',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px'
          }}>
            <CheckCircle2 size={44} strokeWidth={2.5} />
          </div>
        )}
        {isFailed && (
          <div style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: '#fef2f2',
            color: '#ef4444',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px'
          }}>
            <XCircle size={44} strokeWidth={2.5} />
          </div>
        )}
        {isPending && (
          <div style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: '#eff6ff',
            color: '#3b82f6',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px'
          }}>
            <Clock size={44} strokeWidth={2.5} />
          </div>
        )}
        {isReviewRequired && (
          <div style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: '#fffbeb',
            color: '#f59e0b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px'
          }}>
            <AlertTriangle size={44} strokeWidth={2.5} />
          </div>
        )}

        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 12px', color: '#111827' }}>
          {isInvoicePayment ? (
            isSuccess
              ? 'Thanh toán hóa đơn thành công!'
              : isFailed
              ? 'Thanh toán hóa đơn không thành công'
              : isPending
              ? 'Đang kiểm tra kết quả hóa đơn'
              : 'Kết quả thanh toán hóa đơn'
          ) : (
            isSuccess
              ? 'Thanh toán tiền cọc thành công!'
              : isFailed
              ? 'Thanh toán không thành công'
              : isPending
              ? 'Đang kiểm tra kết quả thanh toán'
              : 'Cần kiểm tra đối soát'
          )}
        </h1>

        <p style={{ color: '#6b7280', fontSize: 15, lineHeight: 1.6, margin: '0 0 24px' }}>
          {error ? (
            error
          ) : isInvoicePayment ? (
            isSuccess
              ? `Hệ thống đã ghi nhận thanh toán thành công cho hóa đơn ${invoice?.invoiceCode || ''} (Kỳ: Tháng ${invoice?.billingMonth}/${invoice?.billingYear}). Trạng thái hóa đơn đã chuyển thành ĐÃ THANH TOÁN.`
              : isFailed
              ? 'Giao dịch thanh toán VNPAY cho hóa đơn đã bị hủy hoặc không thành công. Bạn có thể quay lại trang hóa đơn để thanh toán lại.'
              : waiting
              ? 'Đang kết nối với cổng thanh toán VNPAY để xác nhận kết quả hóa đơn…'
              : 'Chưa nhận được kết quả đối soát tự động từ cổng VNPAY Sandbox.'
          ) : (
            isSuccess
              ? 'Hệ thống đã ghi nhận tiền đặt cọc phòng trọ của bạn. Hợp đồng đã chuyển sang trạng thái sẵn sàng để hai bên tiến hành ký số VNPT SmartCA.'
              : isFailed
              ? 'Giao dịch thanh toán VNPAY đã bị hủy hoặc không thành công. Bạn có thể quay lại trang hợp đồng để thanh toán lại.'
              : isReviewRequired
              ? 'VNPAY báo đã thanh toán nhưng hợp đồng không còn đủ điều kiện nhận cọc. Vui lòng liên hệ quản trị viên để được hỗ trợ đối soát.'
              : waiting
              ? 'Đang kết nối với cổng thanh toán VNPAY để xác nhận kết quả…'
              : 'Chưa nhận được kết quả đối soát tự động từ cổng VNPAY Sandbox.'
          )}
        </p>

        {/* Bảng chi tiết thanh toán */}
        {(invoice || payment) && (
          <div style={{
            background: '#f5f7f4',
            borderRadius: 12,
            padding: '20px 24px',
            margin: '0 0 28px',
            textAlign: 'left',
            border: '1px solid #dde5dc',
            fontSize: 14
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ color: '#738174' }}>Loại thanh toán:</span>
              <strong style={{ color: '#233c2e' }}>
                {isInvoicePayment ? 'Hóa đơn tiền thuê & dịch vụ' : 'Tiền đặt cọc hợp đồng'}
              </strong>
            </div>

            {isInvoicePayment && invoice && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ color: '#738174' }}>Mã hóa đơn:</span>
                  <span style={{ fontWeight: 600, color: '#0284c7' }}>{invoice.invoiceCode}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ color: '#738174' }}>Kỳ thanh toán:</span>
                  <span style={{ color: '#334155' }}>Tháng {invoice.billingMonth}/{invoice.billingYear}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ color: '#738174' }}>Số tiền thanh toán:</span>
                  <strong style={{ color: '#233c2e', fontSize: 16 }}>
                    {(invoice.paidAmount || invoice.totalAmount).toLocaleString('vi-VN')} đ
                  </strong>
                </div>
              </>
            )}

            {!isInvoicePayment && payment && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ color: '#738174' }}>Số tiền cọc:</span>
                <strong style={{ color: '#233c2e', fontSize: 16 }}>{payment.amount.toLocaleString('vi-VN')} đ</strong>
              </div>
            )}

            {reference && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ color: '#738174' }}>Mã giao dịch:</span>
                <span style={{ fontFamily: 'monospace', color: '#334155' }}>{reference}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#738174' }}>Trạng thái:</span>
              <span style={{
                fontWeight: 600,
                color: isSuccess ? '#16a34a' : isFailed ? '#dc2626' : isPending ? '#2563eb' : '#d97706'
              }}>
                {isSuccess
                  ? 'ĐÃ THANH TOÁN THÀNH CÔNG'
                  : isFailed
                  ? 'THẤT BẠI'
                  : isPending
                  ? 'CHỜ XÁC NHẬN'
                  : 'CẦN ĐỐI SOÁT'}
              </span>
            </div>
          </div>
        )}

        {/* Nút hành động */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
          {isSuccess && isInvoicePayment && (
            <Link
              to="/invoices"
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '12px 24px',
                fontSize: 16,
                borderRadius: 10,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 8
              }}
            >
              <Receipt size={20} />
              Xem danh sách hóa đơn
              <ArrowRight size={18} />
            </Link>
          )}

          {isSuccess && !isInvoicePayment && (
            <Link
              to="/contracts"
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '12px 24px',
                fontSize: 16,
                borderRadius: 10,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 8
              }}
            >
              <ShieldCheck size={20} />
              Tiến hành ký hợp đồng (VNPT SmartCA)
              <ArrowRight size={18} />
            </Link>
          )}

          {isPending && !waiting && (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="btn btn-outline"
                style={{ width: '100%', padding: '10px 20px', borderRadius: 8 }}
                onClick={() => { setWaiting(true); setRefresh(v => v + 1); }}
              >
                <RefreshCw size={16} /> Kiểm tra lại
              </button>

              <button
                className="btn"
                style={{
                  width: '100%',
                  padding: '12px 20px',
                  borderRadius: 8,
                  backgroundColor: '#f59e0b',
                  color: '#ffffff',
                  fontWeight: 600
                }}
                disabled={isConfirmingSandbox}
                onClick={handleSandboxConfirm}
              >
                {isConfirmingSandbox
                  ? 'Đang xác nhận…'
                  : isInvoicePayment
                  ? '⚡ Xác nhận thanh toán hóa đơn thành công (Thử nghiệm Sandbox)'
                  : '⚡ Xác nhận thanh toán cọc thành công (Thử nghiệm Sandbox)'}
              </button>
            </div>
          )}

          {isFailed && (
            <Link
              to={isInvoicePayment ? "/invoices" : "/contracts"}
              className="btn btn-outline"
              style={{ width: '100%', padding: '10px 20px', borderRadius: 8 }}
            >
              {isInvoicePayment ? 'Quay lại danh sách hóa đơn' : 'Quay lại danh sách hợp đồng'}
            </Link>
          )}

          {isSuccess && (
            <Link
              to={isInvoicePayment ? "/invoices" : "/contracts"}
              style={{ color: '#738174', fontSize: 14, textDecoration: 'underline' }}
            >
              {isInvoicePayment ? 'Về danh sách hóa đơn' : 'Về danh sách hợp đồng'}
            </Link>
          )}
        </div>

        <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid #f1f5f9', fontSize: 13, color: '#94a3b8' }}>
          Môi trường thử nghiệm VNPAY Sandbox • Không trừ tiền thật
        </div>
      </div>
    </main>
  );
}
