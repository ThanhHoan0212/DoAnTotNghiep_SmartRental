ALTER TABLE support_complaints
    ADD COLUMN IF NOT EXISTS contract_id UUID REFERENCES contracts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_support_complaints_contract_reporter
    ON support_complaints(contract_id, reporter_id, created_at DESC);
