ALTER TABLE contracts
    ADD COLUMN payment_due_day INTEGER NOT NULL DEFAULT 5 CHECK (payment_due_day BETWEEN 1 AND 28),
    ADD COLUMN signature_deadline TIMESTAMPTZ,
    ADD COLUMN document_hash VARCHAR(64),
    ADD COLUMN tenant_sign_hash VARCHAR(64),
    ADD COLUMN landlord_sign_hash VARCHAR(64),
    ADD COLUMN tenant_signature_sandbox BOOLEAN,
    ADD COLUMN landlord_signature_sandbox BOOLEAN;

ALTER TABLE contracts DROP CONSTRAINT chk_contracts_status;
ALTER TABLE contracts ADD CONSTRAINT chk_contracts_status CHECK
    (status IN ('PENDING', 'AWAITING_DEPOSIT', 'AWAITING_SIGNATURES', 'SIGNING_EXPIRED', 'ACTIVE', 'REJECTED', 'EXPIRED', 'TERMINATED', 'CANCELLED'));

-- Existing unsigned agreements get a grace period; signed text and evidence stay untouched.
UPDATE contracts SET signature_deadline = LEAST(
    NOW() + INTERVAL '72 hours',
    ((end_date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'))
WHERE status = 'AWAITING_SIGNATURES';

CREATE INDEX idx_contract_signature_deadline ON contracts(signature_deadline)
WHERE status = 'AWAITING_SIGNATURES';
