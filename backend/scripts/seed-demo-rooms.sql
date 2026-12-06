-- Optional development fixture, deliberately outside Flyway migrations.
-- Fictional listings: addresses, prices and stock photos are illustrative.
-- Run: psql -X -v ON_ERROR_STOP=1 -f scripts/seed-demo-rooms.sql
-- Fixed UUIDs make reruns safe without updating existing listings.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM users
        WHERE id = 'a0000000-0000-0000-0000-000000000001'
          AND role = 'ADMIN' AND status = 'ACTIVE'
    ) THEN
        RAISE EXCEPTION 'The original active demo admin must exist before seeding rooms.';
    END IF;
    IF (SELECT count(*) FROM amenities WHERE id BETWEEN 1 AND 10) <> 10 THEN
        RAISE EXCEPTION 'Expected the original amenities with IDs 1 through 10.';
    END IF;
END $$;

CREATE TEMP TABLE demo_room_seed (
    n INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    price DOUBLE PRECISION NOT NULL,
    area DOUBLE PRECISION NOT NULL,
    address TEXT NOT NULL,
    ward TEXT NOT NULL,
    district TEXT NOT NULL,
    amenity_ids BIGINT[] NOT NULL
) ON COMMIT DROP;

-- District/ward labels follow the existing application's search categories.
INSERT INTO demo_room_seed VALUES
    (1, 'Phòng có gác lửng đường Nguyễn Xí', 2800000, 22, '24/5 Nguyễn Xí', 'Phường 26', 'Bình Thạnh', ARRAY[1,4,7,9,10]),
    (2, 'Studio ban công đường D2', 5200000, 32, '46/12 Nguyễn Gia Trí', 'Phường 25', 'Bình Thạnh', ARRAY[1,2,3,4,5,6,7,8,9,10]),
    (3, 'Phòng thoáng sáng đường Bạch Đằng', 3600000, 26, '72/8 Bạch Đằng', 'Phường 24', 'Bình Thạnh', ARRAY[1,2,4,6,7,10]),
    (4, 'Phòng khép kín đường Hoàng Diệu 2', 2300000, 20, '18/6 Hoàng Diệu 2', 'Linh Chiểu', 'Thủ Đức', ARRAY[1,4,7,10]),
    (5, 'Studio bếp riêng đường Đặng Văn Bi', 4200000, 30, '86/14 Đặng Văn Bi', 'Trường Thọ', 'Thủ Đức', ARRAY[1,2,3,4,5,7,9,10]),
    (6, 'Phòng có gác đường Tô Ngọc Vân', 2700000, 24, '32/9 Tô Ngọc Vân', 'Linh Đông', 'Thủ Đức', ARRAY[1,4,6,7,9,10]),
    (7, 'Phòng tiết kiệm đường Lê Đức Thọ', 1800000, 16, '54/7 Lê Đức Thọ', 'Phường 13', 'Gò Vấp', ARRAY[1,4,7,10]),
    (8, 'Phòng ban công đường Phan Văn Trị', 3400000, 27, '112/16 Phan Văn Trị', 'Phường 5', 'Gò Vấp', ARRAY[1,2,4,6,7,8,10]),
    (9, 'Studio nội thất đường Nguyễn Văn Lượng', 4600000, 34, '38/11 Nguyễn Văn Lượng', 'Phường 17', 'Gò Vấp', ARRAY[1,2,3,4,5,6,7,9,10]),
    (10, 'Phòng cửa sổ đường Nguyễn Cư Trinh', 4500000, 25, '28/4 Nguyễn Cư Trinh', 'Nguyễn Cư Trinh', 'Quận 1', ARRAY[1,2,3,6,7,10]),
    (11, 'Studio ban công đường Nguyễn Đình Chiểu', 7200000, 38, '66/10 Nguyễn Đình Chiểu', 'Đa Kao', 'Quận 1', ARRAY[1,2,3,4,5,6,7,8,9,10]),
    (12, 'Căn hộ mini rộng rãi đường Cô Giang', 10500000, 52, '42/15 Cô Giang', 'Cô Giang', 'Quận 1', ARRAY[1,2,3,4,5,6,7,8,9,10]),
    (13, 'Phòng bếp riêng đường Lê Văn Sỹ', 3800000, 26, '154/8 Lê Văn Sỹ', 'Phường 13', 'Quận 3', ARRAY[1,2,4,7,9,10]),
    (14, 'Studio sáng thoáng đường Võ Văn Tần', 6500000, 36, '88/6 Võ Văn Tần', 'Phường 6', 'Quận 3', ARRAY[1,2,3,5,6,7,8,9,10]),
    (15, 'Phòng có máy lạnh đường Cách Mạng Tháng Tám', 3200000, 23, '210/12 Cách Mạng Tháng Tám', 'Phường 10', 'Quận 3', ARRAY[1,2,4,6,7,10]),
    (16, 'Phòng có gác đường Huỳnh Tấn Phát', 2400000, 21, '128/9 Huỳnh Tấn Phát', 'Tân Thuận Tây', 'Quận 7', ARRAY[1,4,7,9,10]),
    (17, 'Studio bếp riêng đường Lâm Văn Bền', 4900000, 33, '52/14 Lâm Văn Bền', 'Tân Kiểng', 'Quận 7', ARRAY[1,2,3,4,5,6,7,9,10]),
    (18, 'Căn hộ mini ban công đường Nguyễn Thị Thập', 8500000, 46, '184/7 Nguyễn Thị Thập', 'Tân Phong', 'Quận 7', ARRAY[1,2,3,4,5,6,7,8,9,10]),
    (19, 'Phòng khép kín đường Thành Thái', 3100000, 24, '44/8 Thành Thái', 'Phường 14', 'Quận 10', ARRAY[1,2,4,7,10]),
    (20, 'Studio có máy giặt đường Sư Vạn Hạnh', 5800000, 35, '122/16 Sư Vạn Hạnh', 'Phường 12', 'Quận 10', ARRAY[1,2,3,4,5,6,7,9,10]),
    (21, 'Phòng bếp riêng đường Tô Hiến Thành', 3900000, 28, '96/5 Tô Hiến Thành', 'Phường 15', 'Quận 10', ARRAY[1,2,3,4,7,9,10]),
    (22, 'Phòng tiết kiệm đường Bàu Cát', 2200000, 18, '68/9 Bàu Cát', 'Phường 14', 'Tân Bình', ARRAY[1,4,6,7,10]),
    (23, 'Studio nội thất đường Cộng Hòa', 5100000, 32, '142/12 Cộng Hòa', 'Phường 12', 'Tân Bình', ARRAY[1,2,3,4,5,6,7,9,10]),
    (24, 'Phòng ban công đường Phổ Quang', 3700000, 26, '34/6 Phổ Quang', 'Phường 2', 'Tân Bình', ARRAY[1,2,4,6,7,8,10]),
    (25, 'Phòng có gác đường Lũy Bán Bích', 2000000, 19, '176/10 Lũy Bán Bích', 'Hòa Thạnh', 'Tân Phú', ARRAY[1,4,7,9,10]),
    (26, 'Studio có bếp đường Tân Sơn Nhì', 4000000, 29, '82/7 Tân Sơn Nhì', 'Tân Sơn Nhì', 'Tân Phú', ARRAY[1,2,3,4,5,7,9,10]),
    (27, 'Phòng ban công đường Gò Dầu', 2900000, 23, '48/15 Gò Dầu', 'Tân Quý', 'Tân Phú', ARRAY[1,4,6,7,8,10]),
    (28, 'Phòng máy lạnh đường Phan Xích Long', 3500000, 25, '90/6 Phan Xích Long', 'Phường 2', 'Phú Nhuận', ARRAY[1,2,4,6,7,10]),
    (29, 'Studio ban công đường Hoa Lan', 6200000, 37, '26/8 Hoa Lan', 'Phường 2', 'Phú Nhuận', ARRAY[1,2,3,4,5,6,7,8,9,10]),
    (30, 'Phòng bếp riêng đường Nguyễn Kiệm', 3000000, 24, '164/11 Nguyễn Kiệm', 'Phường 3', 'Phú Nhuận', ARRAY[1,2,4,7,9,10]);

INSERT INTO rooms (
    id, landlord_id, title, description, price, area, address, ward, district,
    city, latitude, longitude, status, view_count, created_at, updated_at
)
SELECT
    ('d3000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
    'a0000000-0000-0000-0000-000000000001'::uuid,
    '[Mẫu] ' || title,
    'DỮ LIỆU MẪU SMARTRENTAL — Không phải tin cho thuê thực tế. '
        || 'Địa chỉ, giá thuê và ảnh chỉ dùng để minh họa, kiểm tra tìm kiếm và Google Maps.'
        || E'\n\n' || title || ', diện tích ' || area || ' m². '
        || 'Tiện ích được liệt kê riêng bên dưới. '
        || 'Mức giá minh họa chưa bao gồm điện, nước và phí dịch vụ.',
    price, area, address, ward, district, 'Hồ Chí Minh',
    NULL, NULL, 'APPROVED', 0,
    CURRENT_TIMESTAMP - make_interval(hours => n),
    CURRENT_TIMESTAMP
FROM demo_room_seed
ON CONFLICT (id) DO NOTHING;

-- Stock photo sources already used by the application's initial demo.
CREATE TEMP TABLE demo_room_photos (n INTEGER PRIMARY KEY, photo TEXT NOT NULL) ON COMMIT DROP;
INSERT INTO demo_room_photos VALUES
    (0, 'photo-1522708323590-d24dbb6b0267'),
    (1, 'photo-1502672260266-1c1ef2d93688'),
    (2, 'photo-1560448204-e02f11c3d0e2'),
    (3, 'photo-1586023492125-27b2c045efd7'),
    (4, 'photo-1598928506311-c55ded91a20c');

INSERT INTO room_images (id, room_id, image_url, is_primary, created_at)
SELECT
    ('e3000000-0000-0000-0000-' || lpad((seed.n * 10 + image.n)::text, 12, '0'))::uuid,
    ('d3000000-0000-0000-0000-' || lpad(seed.n::text, 12, '0'))::uuid,
    'https://images.unsplash.com/' || photos.photo || '?auto=format&fit=crop&w=800&q=80',
    image.n = 1,
    CURRENT_TIMESTAMP
FROM demo_room_seed seed
CROSS JOIN (VALUES (1), (2)) image(n)
JOIN demo_room_photos photos ON photos.n = mod(seed.n + image.n - 2, 5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO room_amenities (room_id, amenity_id)
SELECT
    ('d3000000-0000-0000-0000-' || lpad(seed.n::text, 12, '0'))::uuid,
    amenity.id
FROM demo_room_seed seed
CROSS JOIN LATERAL unnest(seed.amenity_ids) amenity(id)
ON CONFLICT (room_id, amenity_id) DO NOTHING;

COMMIT;
