ALTER TABLE amenities ADD COLUMN active boolean NOT NULL DEFAULT true,
    ADD COLUMN aliases text[] NOT NULL DEFAULT '{}';
INSERT INTO amenities(name, icon)
    SELECT 'Thang máy', 'arrow-up-down' WHERE NOT EXISTS (
        SELECT 1 FROM amenities WHERE lower(name) = 'thang máy'
    );
