import type { Contract } from '../types/contract';

function pages(text: string) {
  const lines: string[] = [];
  for (const original of text.split('\n')) {
    let line = original;
    while (line.length > 88) {
      const space = line.lastIndexOf(' ', 88);
      const cut = space > 0 ? space : 88;
      lines.push(line.slice(0, cut));
      line = line.slice(cut + (space > 0 ? 1 : 0));
    }
    lines.push(line);
  }
  return Array.from({ length: Math.ceil(lines.length / 42) }, (_, i) => lines.slice(i * 42, (i + 1) * 42).join('\n'));
}

export default function ContractSignedDocument({ contract: c }: { contract: Contract }) {
  const documentPages = pages(c.documentContent || '');
  return <div id="contract-pdf-render-area" className="contract-pages-stack">
    {documentPages.map((page, index) => <div className="contract-a4-page" key={index}>
      <div className="contract-page-body"><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'Arial, sans-serif', fontSize: 13, lineHeight: 1.7, margin: 0 }}>{page}</pre></div>
      <div className="contract-page-footer">Bản nội dung đã chốt · Trang {index + 1}/{documentPages.length}</div>
    </div>)}
    <div className="contract-a4-page"><div className="contract-page-body">
      <h3>Thông tin xác nhận của hai bên</h3>
      <p>Phần này được hiển thị riêng, không thay đổi nội dung hợp đồng đã chốt ở các trang trước.</p>
      {c.documentHash && <p style={{ overflowWrap: 'anywhere' }}>Mã kiểm tra nội dung (SHA-256): {c.documentHash}</p>}
      <p>Người thuê: {c.tenantName} · {c.tenantSignedAt ? new Date(c.tenantSignedAt).toLocaleString('vi-VN') : 'Chưa ký'}{c.tenantSignatureSandbox === true ? ' · Ký thử nghiệm, không phải chữ ký số thật' : c.tenantSignatureSandbox === false ? ' · VNPT SmartCA' : ''}</p>
      <p>Mã giao dịch người thuê: {c.tenantSignTxnId || 'Chưa có'}</p>
      <p>Chủ nhà: {c.landlordName} · {c.landlordSignedAt ? new Date(c.landlordSignedAt).toLocaleString('vi-VN') : 'Chưa ký'}{c.landlordSignatureSandbox === true ? ' · Ký thử nghiệm, không phải chữ ký số thật' : c.landlordSignatureSandbox === false ? ' · VNPT SmartCA' : ''}</p>
      <p>Mã giao dịch chủ nhà: {c.landlordSignTxnId || 'Chưa có'}</p>
    </div></div>
  </div>;
}
