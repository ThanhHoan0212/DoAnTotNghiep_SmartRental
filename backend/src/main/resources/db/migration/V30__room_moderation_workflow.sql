ALTER TABLE rooms ADD COLUMN moderation_version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE rooms ADD COLUMN ai_review_status VARCHAR(20) NOT NULL DEFAULT 'NOT_CHECKED';
ALTER TABLE rooms ADD COLUMN ai_review_json TEXT;
ALTER TABLE rooms ADD COLUMN ai_checked_at TIMESTAMPTZ;

-- Keep audit snapshots even after a listing or user is deleted.
CREATE TABLE room_moderation_history (
    id UUID PRIMARY KEY,
    room_id UUID NOT NULL,
    actor_id UUID NOT NULL,
    actor_name VARCHAR(255) NOT NULL,
    action VARCHAR(30) NOT NULL,
    from_status VARCHAR(20),
    to_status VARCHAR(20) NOT NULL,
    reason TEXT NOT NULL,
    moderation_version BIGINT NOT NULL,
    ai_review_status VARCHAR(20) NOT NULL,
    ai_review_json TEXT,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_room_moderation_history ON room_moderation_history(room_id, created_at DESC);
