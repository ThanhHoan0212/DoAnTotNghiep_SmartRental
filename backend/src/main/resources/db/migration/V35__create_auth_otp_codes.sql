CREATE TABLE IF NOT EXISTS auth_otp_codes (
    id UUID PRIMARY KEY,
    email VARCHAR(150) NOT NULL,
    purpose VARCHAR(30) NOT NULL,
    code_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    attempts INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_otp_email_purpose_created
    ON auth_otp_codes (email, purpose, created_at DESC);

