CREATE TABLE IF NOT EXISTS contract_activity_logs (
    id UUID PRIMARY KEY,
    contract_id UUID NOT NULL REFERENCES contracts(id),
    actor_id UUID REFERENCES users(id),
    actor_name VARCHAR(150) NOT NULL,
    actor_role VARCHAR(50) NOT NULL,
    action_type VARCHAR(60) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    metadata_json TEXT,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_contract_id ON contract_activity_logs (contract_id);
CREATE INDEX IF NOT EXISTS idx_activity_created_at ON contract_activity_logs (created_at);
