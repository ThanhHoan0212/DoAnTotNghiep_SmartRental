-- Count committed actions only. A repeated search updates history, a suppressed view
-- changes no row, and removing a favorite does not erase the original save.
CREATE TABLE rental_demand_daily (
    day date NOT NULL,
    district text NOT NULL,
    views bigint NOT NULL DEFAULT 0,
    saves bigint NOT NULL DEFAULT 0,
    searches bigint NOT NULL DEFAULT 0,
    PRIMARY KEY(day, district)
);
CREATE FUNCTION record_rental_demand() RETURNS trigger LANGUAGE plpgsql AS $$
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
$$;
CREATE TRIGGER demand_view AFTER INSERT OR UPDATE OF last_counted_at ON room_view_visitors
    FOR EACH ROW EXECUTE FUNCTION record_rental_demand();
CREATE TRIGGER demand_save AFTER INSERT ON favorites
    FOR EACH ROW EXECUTE FUNCTION record_rental_demand();
CREATE TRIGGER demand_search AFTER INSERT OR UPDATE OF searched_at ON search_histories
    FOR EACH ROW EXECUTE FUNCTION record_rental_demand();
CREATE INDEX idx_recent_viewer ON room_view_visitors(viewer_key, last_counted_at DESC);
