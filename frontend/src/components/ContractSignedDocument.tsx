import ContractSignatures from './ContractSignatures';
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

export default function ContractSignedDocument({ contract: c, mode }: { contract: Contract; mode?: string }) {
  const documentPages = pages(c.documentContent || '');
  // Keep both signatures and the content hash together on the last sheet.
  if ((documentPages.at(-1)?.split('\n').length ?? 0) > 25) documentPages.push('');
  return <div id="contract-pdf-render-area" className="contract-pages-stack">
    {documentPages.map((page, index) => <div className="contract-a4-page" key={index}>
      <div className="contract-page-body">
        {page && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'Arial, sans-serif', fontSize: 13, lineHeight: 1.7, margin: 0 }}>{page}</pre>}
        {index === documentPages.length - 1 && <>
          <h3>Chữ ký các bên</h3>
          <ContractSignatures contract={c} mode={mode} />
          {c.documentHash && <p style={{ overflowWrap: 'anywhere' }}>Mã kiểm tra nội dung (SHA-256) {c.documentHash}</p>}
        </>}
      </div>
      <div className="contract-page-footer">
        <span>Hợp đồng {c.contractCode || c.id}</span>
        <span>Trang {index + 1}/{documentPages.length}</span>
      </div>
    </div>)}
  </div>;
}
