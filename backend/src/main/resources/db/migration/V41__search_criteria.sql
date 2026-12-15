ALTER TABLE search_histories
    ADD COLUMN min_area double precision,
    ADD COLUMN max_area double precision,
    ADD COLUMN amenity_ids bigint[] NOT NULL DEFAULT '{}',
    ADD COLUMN excluded_amenity_ids bigint[] NOT NULL DEFAULT '{}',
    ADD COLUMN mode varchar(8) NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN sort_by varchar(20) NOT NULL DEFAULT 'createdAt',
    ADD COLUMN sort_direction varchar(4) NOT NULL DEFAULT 'desc';
UPDATE search_histories SET mode = 'AI' WHERE query_text IS NOT NULL;

-- Preserve V32 normalization and stable IDs. Include the entire filter in the upsert key.
CREATE FUNCTION smart_rental_filter_key(TEXT,TEXT,DOUBLE PRECISION,DOUBLE PRECISION,
    DOUBLE PRECISION,DOUBLE PRECISION,BIGINT[],BIGINT[],TEXT,TEXT,TEXT)
RETURNS JSONB LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
    SELECT smart_rental_search_key($1,$2,$3,$4) || jsonb_build_array($5,$6,$7,$8,$9,$10,$11);
$$;
ALTER TABLE search_histories DROP COLUMN search_key;
ALTER TABLE search_histories ADD COLUMN search_key JSONB GENERATED ALWAYS AS (
    smart_rental_filter_key(query_text,district,min_price,max_price,min_area,max_area,
        amenity_ids,excluded_amenity_ids,mode,sort_by,sort_direction)) STORED;
CREATE UNIQUE INDEX uq_search_histories_user_criteria ON search_histories(user_id, search_key);
