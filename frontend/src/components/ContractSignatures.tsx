import { PenLine, ShieldCheck } from 'lucide-react';
import type { Contract } from '../types/contract';
import './ContractSignatures.css';

export default function ContractSignatures({ contract, mode }: { contract: Contract; mode?: string }) {
  return (
    <section className="contract-signing" aria-label="Chữ ký các bên">
      {(['landlord', 'tenant'] as const).map(party => {
        const name = contract[`${party}Name`] || contract[party]?.fullName;
        const signedAt = contract[`${party}SignedAt`];
        const sandbox = contract[`${party}SignatureSandbox`] || mode === 'SANDBOX';
        const transaction = contract[`${party}SignTxnId`];
        const serial = contract[`${party}CertSerial`];
        const Mark = mode === 'SMARTCA' && !sandbox ? ShieldCheck : PenLine;
        const label = !signedAt ? 'Chưa ký' : sandbox ? 'Đã ký mô phỏng'
          : mode === 'SMARTCA_UAT' ? 'Đã ký thử nghiệm · SmartCA UAT'
          : mode === 'SMARTCA' ? 'Đã ký qua VNPT SmartCA' : 'Đã ghi nhận ký';
        return (
          <div key={party} className="contract-signatory" data-state={!signedAt ? 'waiting' : sandbox || mode === 'SMARTCA_UAT' ? 'demo' : 'signed'}>
            <strong>{signedAt && 'Chữ ký '}{party === 'landlord' ? 'Bên A · Bên cho thuê' : 'Bên B · Bên thuê'}</strong>
            <b className={signedAt ? 'contract-signed-name' : undefined}>
              {signedAt && <Mark size={23} aria-hidden="true" />}
              {name || 'Chưa có họ tên'}
            </b>
            <span>{label}</span>
            {signedAt && <>
              <time dateTime={signedAt}>{new Date(signedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (GMT+7)</time>
              {transaction && <small>Mã giao dịch ký {transaction}</small>}
              {serial && !sandbox && <small>Số sê-ri chứng thư {serial}</small>}
              {sandbox && <small>Xác nhận thử nghiệm, không có chữ ký số thật.</small>}
            </>}
          </div>
        );
      })}
    </section>
  );
}
