CREATE TABLE room_view_visitors (
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    viewer_key VARCHAR(80) NOT NULL,
    last_counted_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (room_id, viewer_key)
);
