package com.phongtro.backend.repository.specification;

import com.phongtro.backend.dto.request.RoomSearchRequest;
import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.entity.RoomStatus;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

public class RoomSpecification {
    private static final Pattern NUMBERED_DISTRICT = Pattern.compile("(?:q\\.?|quận|quan)\\s*0?([1-9]|1[0-2])");

    private RoomSpecification() {
        // Utility class
    }

    static List<String> districtNames(String district) {
        String value = district.strip().toLowerCase(Locale.ROOT);
        var numbered = NUMBERED_DISTRICT.matcher(value);
        if (numbered.matches()) {
            String n = numbered.group(1);
            List<String> aliases = new ArrayList<>();
            for (String prefix : List.of("quận ", "quan ", "q", "q.", "q ", "q. ")) {
                aliases.add(prefix + n);
                if (n.length() == 1) aliases.add(prefix + "0" + n);
            }
            return aliases;
        }
        String name = value.replaceFirst("^(quận|huyện|thành phố|tp\\.?)\\s+", "");
        return List.of(name, "quận " + name, "huyện " + name, "thành phố " + name, "tp " + name, "tp. " + name);
    }

    public static Predicate inDistrict(Root<Room> root, CriteriaBuilder cb, String district) {
        return cb.lower(cb.trim(root.<String>get("district"))).in(districtNames(district));
    }

    private static Predicate hasAnyAmenity(Root<Room> room, CriteriaQuery<?> query,
                                           CriteriaBuilder cb, List<Long> ids) {
        Subquery<Integer> matching = query.subquery(Integer.class);
        Root<Room> candidate = matching.from(Room.class);
        Join<Room, Amenity> amenities = candidate.join("amenities");
        matching.select(cb.literal(1)).where(cb.equal(candidate.get("id"), room.get("id")),
                amenities.get("id").in(ids));
        return cb.exists(matching);
    }

    public static Specification<Room> buildSearchSpecification(RoomSearchRequest request) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            predicates.add(cb.equal(root.get("status"), RoomStatus.APPROVED));
            if (request.getRoomIds() != null) {
                predicates.add(request.getRoomIds().isEmpty()
                        ? cb.disjunction() : root.get("id").in(request.getRoomIds()));
            }

            // 2. Lọc theo từ khóa (khớp trong tiêu đề, mô tả, địa chỉ, phường, quận)
            if (request.getKeyword() != null && !request.getKeyword().trim().isBlank()) {
                String kw = "%" + request.getKeyword().trim().toLowerCase() + "%";
                Predicate titleMatch = cb.like(cb.lower(root.get("title")), kw);
                Predicate descMatch = cb.like(cb.lower(root.get("description")), kw);
                Predicate addrMatch = cb.like(cb.lower(root.get("address")), kw);
                Predicate wardMatch = cb.like(cb.lower(root.get("ward")), kw);
                Predicate distMatch = cb.like(cb.lower(root.get("district")), kw);

                predicates.add(cb.or(titleMatch, descMatch, addrMatch, wardMatch, distMatch));
            }

            // 3. Lọc theo Quận / Huyện
            if (request.getDistricts() != null && !request.getDistricts().isEmpty()) {
                predicates.add(cb.or(request.getDistricts().stream().filter(d -> d != null && !d.isBlank())
                        .map(d -> inDistrict(root, cb, d)).toArray(Predicate[]::new)));
            } else if (request.getDistrict() != null && !request.getDistrict().trim().isBlank()) {
                predicates.add(inDistrict(root, cb, request.getDistrict()));
            }

            // 4. Lọc theo Phường / Xã
            if (request.getWard() != null && !request.getWard().trim().isBlank()) {
                String ward = "%" + request.getWard().trim().toLowerCase() + "%";
                predicates.add(cb.like(cb.lower(root.get("ward")), ward));
            }

            // 5. Lọc theo Tỉnh / Thành phố
            if (request.getCity() != null && !request.getCity().trim().isBlank()) {
                String city = "%" + request.getCity().trim().toLowerCase() + "%";
                predicates.add(cb.like(cb.lower(root.get("city")), city));
            }

            // 6. Lọc theo khoảng giá thuê (minPrice - maxPrice)
            if (request.getMinPrice() != null && request.getMinPrice() > 0) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("price"), request.getMinPrice()));
            }
            if (request.getMaxPrice() != null && request.getMaxPrice() > 0) {
                predicates.add(cb.lessThanOrEqualTo(root.get("price"), request.getMaxPrice()));
            }

            // 7. Lọc theo khoảng diện tích (minArea - maxArea)
            if (request.getMinArea() != null && request.getMinArea() > 0) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("area"), request.getMinArea()));
            }
            if (request.getMaxArea() != null && request.getMaxArea() > 0) {
                predicates.add(cb.lessThanOrEqualTo(root.get("area"), request.getMaxArea()));
            }

            // 8. Lọc theo danh sách tiện ích bắt buộc (AND logic: phòng phải có TẤT CẢ tiện ích đã chọn)
            if (request.getAmenityIds() != null && !request.getAmenityIds().isEmpty()) {
                for (Long amenityId : request.getAmenityIds()) {
                    predicates.add(hasAnyAmenity(root, query, cb, List.of(amenityId)));
                }
            }
            if (request.getAmenityIdGroups() != null) {
                for (var group : request.getAmenityIdGroups()) {
                    if (group != null && !group.isEmpty()) predicates.add(hasAnyAmenity(root, query, cb, group));
                }
            }
            // NOT EXISTS cũng giữ được phòng chưa gắn tiện ích nào.
            if (request.getExcludedAmenityIds() != null && !request.getExcludedAmenityIds().isEmpty()) {
                predicates.add(cb.not(hasAnyAmenity(root, query, cb, request.getExcludedAmenityIds())));
            }

            // 9. Lọc theo bán kính tọa độ vị trí (Bounding Box quanh tâm latitude, longitude)
            if (request.getLatitude() != null && request.getLongitude() != null
                    && request.getRadiusKm() != null && request.getRadiusKm() > 0) {
                double lat = request.getLatitude();
                double lon = request.getLongitude();
                double radius = request.getRadiusKm();

                double deltaLat = radius / 111.0;
                double deltaLon = radius / (111.0 * Math.cos(Math.toRadians(lat)));

                predicates.add(cb.between(root.get("latitude"), lat - deltaLat, lat + deltaLat));
                predicates.add(cb.between(root.get("longitude"), lon - deltaLon, lon + deltaLon));
            }

            if (query != null) {
                query.distinct(true);
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }
}
