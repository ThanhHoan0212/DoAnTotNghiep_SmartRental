-- Some development databases recorded payment migrations as V41-V43. Flyway repair
-- changed their metadata, but did not apply this branch's SQL. Hibernate may also
-- have created a subset of the columns, without their defaults or constraints.
SET LOCAL lock_timeout = '5s';

DO $repair$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = current_schema() AND table_name = 'amenities'
                     AND column_name = 'active' AND is_nullable = 'NO')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = current_schema() AND table_name = 'amenities'
                        AND column_name = 'aliases' AND is_nullable = 'NO') THEN
        ALTER TABLE amenities ADD COLUMN IF NOT EXISTS active boolean DEFAULT true,
                              ADD COLUMN IF NOT EXISTS aliases text[] DEFAULT '{}';
        UPDATE amenities SET active = coalesce(active, true), aliases = coalesce(aliases, '{}')
        WHERE active IS NULL OR aliases IS NULL;
        ALTER TABLE amenities ALTER COLUMN active SET DEFAULT true, ALTER COLUMN active SET NOT NULL,
                              ALTER COLUMN aliases SET DEFAULT '{}', ALTER COLUMN aliases SET NOT NULL;
        INSERT INTO amenities(name, icon)
        SELECT 'Thang máy', 'arrow-up-down'
        WHERE NOT EXISTS (SELECT 1 FROM amenities WHERE lower(name) = 'thang máy');
    END IF;
END
$repair$;

DO $repair$
DECLARE
    key_expression text;
BEGIN
    SELECT generation_expression INTO key_expression FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'search_histories' AND column_name = 'search_key';
    IF key_expression LIKE '%smart_rental_filter_key(%' THEN RETURN; END IF;
    IF key_expression IS NULL OR key_expression NOT LIKE '%smart_rental_search_key(%' THEN
        RAISE EXCEPTION 'Expected the V32 generated search key before applying V45';
    END IF;

    ALTER TABLE search_histories
        ADD COLUMN IF NOT EXISTS min_area double precision,
        ADD COLUMN IF NOT EXISTS max_area double precision,
        ADD COLUMN IF NOT EXISTS amenity_ids bigint[],
        ADD COLUMN IF NOT EXISTS excluded_amenity_ids bigint[],
        ADD COLUMN IF NOT EXISTS mode varchar(8),
        ADD COLUMN IF NOT EXISTS sort_by varchar(20),
        ADD COLUMN IF NOT EXISTS sort_direction varchar(4);
    UPDATE search_histories SET
        amenity_ids = coalesce(amenity_ids, '{}'),
        excluded_amenity_ids = coalesce(excluded_amenity_ids, '{}'),
        mode = coalesce(mode, CASE WHEN query_text IS NOT NULL THEN 'AI' ELSE 'MANUAL' END),
        sort_by = coalesce(sort_by, 'createdAt'),
        sort_direction = coalesce(sort_direction, 'desc')
    WHERE amenity_ids IS NULL OR excluded_amenity_ids IS NULL OR mode IS NULL
       OR sort_by IS NULL OR sort_direction IS NULL;
    ALTER TABLE search_histories
        ALTER COLUMN amenity_ids SET DEFAULT '{}', ALTER COLUMN amenity_ids SET NOT NULL,
        ALTER COLUMN excluded_amenity_ids SET DEFAULT '{}', ALTER COLUMN excluded_amenity_ids SET NOT NULL,
        ALTER COLUMN mode SET DEFAULT 'MANUAL', ALTER COLUMN mode SET NOT NULL,
        ALTER COLUMN sort_by SET DEFAULT 'createdAt', ALTER COLUMN sort_by SET NOT NULL,
        ALTER COLUMN sort_direction SET DEFAULT 'desc', ALTER COLUMN sort_direction SET NOT NULL;

    CREATE OR REPLACE FUNCTION smart_rental_filter_key(text,text,double precision,double precision,
        double precision,double precision,bigint[],bigint[],text,text,text)
    RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $key$
        SELECT smart_rental_search_key($1,$2,$3,$4) || jsonb_build_array($5,$6,$7,$8,$9,$10,$11);
    $key$;

    -- Only the generated value changes. Keep every search ID and timestamp.
    IF current_setting('server_version_num')::int >= 170000 THEN
        EXECUTE 'ALTER TABLE search_histories ALTER COLUMN search_key SET EXPRESSION AS (
            smart_rental_filter_key(query_text,district,min_price,max_price,min_area,max_area,
                amenity_ids,excluded_amenity_ids,mode,sort_by,sort_direction))';
    ELSE
        ALTER TABLE search_histories DROP COLUMN search_key;
        ALTER TABLE search_histories ADD COLUMN search_key jsonb GENERATED ALWAYS AS (
            smart_rental_filter_key(query_text,district,min_price,max_price,min_area,max_area,
                amenity_ids,excluded_amenity_ids,mode,sort_by,sort_direction)) STORED;
    END IF;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_search_histories_user_criteria ON search_histories(user_id, search_key);
END
$repair$;

-- Do not replay historical events or reset any existing counters.
CREATE TABLE IF NOT EXISTS rental_demand_daily (
    day date NOT NULL,
    district text NOT NULL,
    views bigint NOT NULL DEFAULT 0,
    saves bigint NOT NULL DEFAULT 0,
    searches bigint NOT NULL DEFAULT 0,
    PRIMARY KEY(day, district)
);
CREATE OR REPLACE FUNCTION record_rental_demand() RETURNS trigger LANGUAGE plpgsql AS $demand$
DECLARE area_name text;
BEGIN
    IF TG_TABLE_NAME = 'search_histories' THEN
        area_name := NEW.district;
    ELSE
        SELECT district INTO area_name FROM rooms WHERE id = NEW.room_id;
    END IF;
    INSERT INTO rental_demand_daily(day,district,views,saves,searches)
    VALUES ((clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
            coalesce(nullif(btrim(area_name), ''), 'Không xác định'),
            (TG_TABLE_NAME='room_view_visitors')::integer, (TG_TABLE_NAME='favorites')::integer,
            (TG_TABLE_NAME='search_histories')::integer)
    ON CONFLICT (day,district) DO UPDATE SET
        views = rental_demand_daily.views + excluded.views,
        saves = rental_demand_daily.saves + excluded.saves,
        searches = rental_demand_daily.searches + excluded.searches;
    RETURN NEW;
END;
$demand$;
CREATE OR REPLACE TRIGGER demand_view AFTER INSERT OR UPDATE OF last_counted_at ON room_view_visitors
    FOR EACH ROW EXECUTE FUNCTION record_rental_demand();
CREATE OR REPLACE TRIGGER demand_save AFTER INSERT ON favorites
    FOR EACH ROW EXECUTE FUNCTION record_rental_demand();
CREATE OR REPLACE TRIGGER demand_search AFTER INSERT OR UPDATE OF searched_at ON search_histories
    FOR EACH ROW EXECUTE FUNCTION record_rental_demand();
CREATE INDEX IF NOT EXISTS idx_recent_viewer ON room_view_visitors(viewer_key, last_counted_at DESC);
