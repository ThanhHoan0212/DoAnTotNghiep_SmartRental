CREATE TABLE uploaded_images (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id),
    contract_id UUID REFERENCES contracts(id),
    purpose VARCHAR(16) NOT NULL,
    public_id VARCHAR(255) NOT NULL UNIQUE,
    url TEXT NOT NULL,
    content_type VARCHAR(32) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX idx_uploaded_images_owner ON uploaded_images(owner_id);
