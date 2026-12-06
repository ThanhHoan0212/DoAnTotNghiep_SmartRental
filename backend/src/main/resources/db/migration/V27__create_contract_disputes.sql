CREATE TABLE IF NOT EXISTS contract_disputes (
    id UUID PRIMARY KEY,
    dispute_code VARCHAR(50) NOT NULL UNIQUE,
    contract_id UUID NOT NULL REFERENCES contracts(id),
    closure_request_id UUID,
    creator_id UUID NOT NULL REFERENCES users(id),
    respondent_id UUID NOT NULL REFERENCES users(id),
    dispute_type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    claim_amount DOUBLE PRECISION,
    expected_resolution TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'OPEN',
    settlement_record TEXT,
    settlement_agreement TEXT,
    settlement_amount DOUBLE PRECISION,
    resolution_type VARCHAR(50),
    mediator_id UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP WITH TIME ZONE,
    version BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contract_disputes_contract ON contract_disputes(contract_id);
CREATE INDEX IF NOT EXISTS idx_contract_disputes_creator ON contract_disputes(creator_id);
CREATE INDEX IF NOT EXISTS idx_contract_disputes_respondent ON contract_disputes(respondent_id);
CREATE INDEX IF NOT EXISTS idx_contract_disputes_status ON contract_disputes(status);
CREATE INDEX IF NOT EXISTS idx_contract_disputes_closure ON contract_disputes(closure_request_id) WHERE closure_request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS contract_dispute_messages (
    id UUID PRIMARY KEY,
    dispute_id UUID NOT NULL REFERENCES contract_disputes(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id),
    sender_role VARCHAR(30) NOT NULL,
    message_type VARCHAR(50) NOT NULL DEFAULT 'STATEMENT',
    content TEXT NOT NULL,
    proposed_amount DOUBLE PRECISION,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_dispute_messages_dispute ON contract_dispute_messages(dispute_id, created_at);

CREATE TABLE IF NOT EXISTS contract_dispute_attachments (
    id UUID PRIMARY KEY,
    dispute_id UUID NOT NULL REFERENCES contract_disputes(id) ON DELETE CASCADE,
    message_id UUID REFERENCES contract_dispute_messages(id) ON DELETE SET NULL,
    uploader_id UUID NOT NULL REFERENCES users(id),
    file_name VARCHAR(255) NOT NULL,
    file_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL,
    file_data BYTEA,
    external_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_dispute_attachments_dispute ON contract_dispute_attachments(dispute_id);
