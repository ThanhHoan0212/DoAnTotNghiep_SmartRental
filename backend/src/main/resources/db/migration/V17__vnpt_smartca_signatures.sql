-- Migration V17: VNPT SmartCA Digital Signatures
ALTER TABLE contracts
    ADD COLUMN IF NOT EXISTS tenant_signature TEXT,
    ADD COLUMN IF NOT EXISTS landlord_signature TEXT,
    ADD COLUMN IF NOT EXISTS tenant_sign_txn_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS landlord_sign_txn_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS tenant_cert_serial VARCHAR(255),
    ADD COLUMN IF NOT EXISTS landlord_cert_serial VARCHAR(255);
