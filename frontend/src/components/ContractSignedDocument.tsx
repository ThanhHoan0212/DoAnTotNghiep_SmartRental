import ContractSignatures from './ContractSignatures';
import type { Contract } from '../types/contract';

type Line = { text: string; kind: 'title' | 'heading' | 'body' | 'space' };

function pages(text: string, draft: boolean) {
  const sheets: Line[][] = [[]];
  let used = 0;
  for (const original of text.split(/\r?\n/)) {
    let line = original;
    const kind = /^HỢP ĐỒNG THUÊ/.test(line) ? 'title'
      : /^(Điều \d+\.|I{1,2}\. Bên )/i.test(line) ? 'heading' : 'body';
    const limit = kind === 'heading' ? 74 : 88;
    if (!line.trim()) {
      if (used > 0 && used < 42) {
        sheets[sheets.length - 1].push({ text: '', kind: 'space' });
        used += 0.5;
      }
      continue;
    }
    let paragraph: Line | undefined;
    while (line) {
      // Estimate A4 page breaks but let the browser wrap a paragraph at the actual viewport width.
      const space = line.lastIndexOf(' ', limit);
      const cut = line.length <= limit ? line.length : space > 0 ? space : limit;
      const units = kind === 'body' ? 1 : 2;
      if (used + units + (kind === 'heading' ? 1 : 0) > 42) {
        sheets.push([]);
        paragraph = undefined;
        used = 0;
      }
      if (!paragraph) {
        paragraph = { text: '', kind };
        sheets[sheets.length - 1].push(paragraph);
      }
      const end = line[cut] === ' ' ? cut + 1 : cut;
      paragraph.text += line.slice(0, end);
      used += units;
      line = line.slice(end);
    }
  }
  if (!draft && used > 23) {
    const last = sheets[sheets.length - 1];
    const heading = last.map(line => line.kind).lastIndexOf('heading');
    // Keep the final clause with the signature blocks when there is room.
    const tail = heading > 0 ? last.slice(heading) : [];
    const fits = tail.reduce((total, line) => total + Math.max(1, Math.ceil(line.text.length / 80)), 0) <= 20;
    sheets.push(heading > 0 && fits ? last.splice(heading) : []);
  }
  return sheets;
}

type DocumentProps = { contract: Contract; mode?: string; draftContent?: string };

export default function ContractSignedDocument({ contract: c, mode, draftContent }: DocumentProps) {
  const draft = !c.documentContent && !!draftContent;
  const documentPages = pages(c.documentContent || draftContent || '', draft);
  return <div id="contract-pdf-render-area" className="contract-pages-stack">
    {documentPages.map((page, index) => <div className="contract-a4-page agreement-sheet" key={index}>
      <div className="contract-page-body">
        {draft && <div className="agreement-draft">DỰ THẢO · Chưa xác nhận đặt cọc, chưa ký</div>}
        {page.map((line, n) => <div key={n} className={'agreement-line agreement-' + line.kind}>{line.text}</div>)}
        {!draft && index === documentPages.length - 1 && <>
          <h3 id="contract-signatures-heading" tabIndex={-1}>Chữ ký các bên</h3>
          {c.activatedAt && c.tenantSignedAt && c.landlordSignedAt && <p className="agreement-activation">
            Có hiệu lực từ {new Date(c.activatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (GMT+7)
          </p>}
          <ContractSignatures contract={c} mode={mode} />
          {c.documentHash && <p style={{ overflowWrap: 'anywhere' }}>Mã kiểm tra nội dung (SHA-256) {c.documentHash}</p>}
        </>}
      </div>
      <div className="contract-page-footer">
        <span>{draft ? 'Dự thảo' : c.landlordSignedAt || c.tenantSignedAt ? 'Bản đọc hợp đồng' : 'Hợp đồng'} {c.contractCode || c.id}</span>
        <span>Trang {index + 1}/{documentPages.length}</span>
      </div>
    </div>)}
  </div>;
}
