-- One recent item per user and search criteria, regardless of repeated clicks.
CREATE FUNCTION smart_rental_search_key(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION)
RETURNS JSONB LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
    SELECT jsonb_build_array(
        btrim(regexp_replace(lower(normalize(coalesce($1, ''), NFKC)), '[[:space:]]+', ' ', 'g')),
        btrim(regexp_replace(lower(normalize(coalesce($2, ''), NFKC)), '[[:space:]]+', ' ', 'g')),
        $3, $4
    );
$$;

ALTER TABLE search_histories ADD COLUMN search_key JSONB
    GENERATED ALWAYS AS (smart_rental_search_key(query_text, district, min_price, max_price)) STORED;

-- Keep the newest ID and timestamp so existing remove buttons remain valid.
DELETE FROM search_histories older USING search_histories newer
WHERE older.user_id = newer.user_id AND older.search_key = newer.search_key
  AND (older.searched_at, older.id) < (newer.searched_at, newer.id);

CREATE UNIQUE INDEX uq_search_histories_user_criteria ON search_histories(user_id, search_key);
