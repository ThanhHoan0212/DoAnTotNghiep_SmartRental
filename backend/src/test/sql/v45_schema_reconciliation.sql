-- Run with psql -X -f on a disposable PostgreSQL database. No application data is needed.
\set ON_ERROR_STOP on
BEGIN;
CREATE SCHEMA test_v45;
SET LOCAL search_path TO test_v45;
SET LOCAL plpgsql.check_asserts = on;

-- Flyway recorded V41-V43 for payments. Hibernate added only some nullable columns.
CREATE TABLE amenities (id bigserial PRIMARY KEY, name text UNIQUE, icon text, aliases text[]);
CREATE TABLE rooms (id int PRIMARY KEY, district text);
CREATE TABLE favorites (room_id int);
CREATE TABLE room_view_visitors (room_id int, viewer_key text, last_counted_at timestamptz);
CREATE TABLE search_histories (
    id int PRIMARY KEY, user_id int, query_text text, district text,
    min_price double precision, max_price double precision, searched_at timestamptz DEFAULT now(),
    mode varchar(8), amenity_ids bigint[]
);
\ir ../../main/resources/db/migration/V32__deduplicate_recent_searches.sql
INSERT INTO amenities(name,aliases) VALUES ('A', NULL), ('B', '{alias}');
INSERT INTO rooms VALUES (1, 'Test');
INSERT INTO search_histories(id,user_id,query_text,district) VALUES (1,1,'room','Test');

\ir ../../main/resources/db/migration/V45__reconcile_search_demand_and_amenities.sql
DO $$
BEGIN
    ASSERT (SELECT active AND aliases = '{}' FROM amenities WHERE name = 'A') IS TRUE;
    ASSERT (SELECT aliases = '{alias}' FROM amenities WHERE name = 'B') IS TRUE;
    ASSERT (SELECT mode = 'AI' AND amenity_ids = '{}' FROM search_histories WHERE id = 1) IS TRUE;
    ASSERT NOT EXISTS (SELECT 1 FROM rental_demand_daily);
END $$;

INSERT INTO search_histories(id,user_id,query_text,district,mode,amenity_ids)
    VALUES (2,1,'room','Test','AI','{1}');
INSERT INTO search_histories(id,user_id,query_text,district,mode,amenity_ids)
    VALUES (3,1,'room','Test','AI','{1}')
    ON CONFLICT (user_id, search_key) DO UPDATE SET searched_at = clock_timestamp();
INSERT INTO favorites VALUES (1);
INSERT INTO room_view_visitors VALUES (1,'test',now());
UPDATE amenities SET active = false WHERE name = 'B';

-- A database already on the correct schema must keep its settings and counters.
\ir ../../main/resources/db/migration/V45__reconcile_search_demand_and_amenities.sql
DO $$
BEGIN
    ASSERT (SELECT count(*) FROM search_histories) = 2;
    ASSERT (SELECT active FROM amenities WHERE name = 'B') IS FALSE;
    ASSERT (SELECT count(*) FROM amenities WHERE name = 'Thang máy') = 1;
    ASSERT (SELECT sum(searches) = 2 AND sum(saves) = 1 AND sum(views) = 1
            FROM rental_demand_daily WHERE district = 'Test') IS TRUE;
END $$;
ROLLBACK;
