CREATE TABLE contract_signing_documents (
 contract_id UUID PRIMARY KEY REFERENCES contracts(id),
 content_hash VARCHAR(64) NOT NULL,
 pdf_data BYTEA NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 sandbox BOOLEAN NOT NULL,
 updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE TABLE smartca_transactions (
 id VARCHAR(64) PRIMARY KEY,
 contract_id UUID NOT NULL REFERENCES contracts(id),
 signer_id UUID NOT NULL REFERENCES users(id),
 signer_identity_hash VARCHAR(64) NOT NULL,
 content_hash VARCHAR(64) NOT NULL,
 source_pdf_hash VARCHAR(64) NOT NULL,
 pdf_revision INTEGER NOT NULL,
 doc_id VARCHAR(255) NOT NULL,
 provider_transaction_id VARCHAR(255),
 status VARCHAR(24) NOT NULL,
 sandbox BOOLEAN NOT NULL,
 prepared_pdf BYTEA,
 signed_attributes BYTEA,
 certificate_pem TEXT,
 chain_pem TEXT,
 certificate_serial VARCHAR(255),
 certificate_subject TEXT,
 signature_value TEXT,
 message VARCHAR(1000),
 requested_at TIMESTAMP WITH TIME ZONE NOT NULL,
 expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
 signed_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_smartca_contract ON smartca_transactions(contract_id, requested_at DESC);
CREATE UNIQUE INDEX idx_smartca_pending_contract ON smartca_transactions(contract_id) WHERE status IN ('INITIATING','PENDING');
