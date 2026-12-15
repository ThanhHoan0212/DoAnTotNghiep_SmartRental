package com.phongtro.backend.repository;

import com.phongtro.backend.dto.ai.FraudReference;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.entity.RoomStatus;
import com.phongtro.backend.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface RoomRepository extends JpaRepository<Room, UUID>, JpaSpecificationExecutor<Room> {

    @Query("select (count(c) > 0) from ChatConversation c where c.room.id = :roomId")
    boolean hasChatHistory(@Param("roomId") UUID roomId);

    @Query(value = """
            SELECT room_id FROM room_view_visitors WHERE viewer_key = :viewer
            AND last_counted_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
            ORDER BY last_counted_at DESC LIMIT 12
            """, nativeQuery = true)
    java.util.List<UUID> recentViews(@Param("viewer") String viewer);

    // Serialize final duplicate checks across backend instances, including simultaneous approvals.
    @Query(value = "SELECT 1 FROM pg_advisory_xact_lock(7316042)", nativeQuery = true)
    int lockPublication();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM Room r WHERE r.id = :id")
    Optional<Room> findByIdForUpdate(@Param("id") UUID id);

    Page<Room> findByStatus(RoomStatus status, Pageable pageable);

    @Query("""
        select new com.phongtro.backend.dto.ai.FraudReference(r.id, r.title, coalesce(r.description, ''))
        from Room r where r.status in :statuses order by r.id
        """)
    java.util.List<FraudReference> findFraudReferences(@Param("statuses") java.util.Set<RoomStatus> statuses);

    Page<Room> findByLandlord(User landlord, Pageable pageable);

    Page<Room> findByLandlordAndStatus(User landlord, RoomStatus status, Pageable pageable);

    @Query("SELECT DISTINCT r FROM Room r LEFT JOIN FETCH r.amenities " +
            "WHERE r.status = com.phongtro.backend.entity.RoomStatus.APPROVED " +
            "ORDER BY r.viewCount DESC, r.createdAt DESC, r.id")
    java.util.List<Room> findAvailableRecommendationRooms();

    @Query("SELECT DISTINCT r FROM Room r LEFT JOIN FETCH r.amenities " +
            "WHERE r.status = com.phongtro.backend.entity.RoomStatus.APPROVED " +
            "AND lower(trim(r.city)) = lower(:city) AND lower(trim(r.district)) = lower(:district) " +
            "AND r.price > 0 AND r.area BETWEEN :minArea AND :maxArea")
    java.util.List<Room> findRentalPriceComparables(@Param("city") String city, @Param("district") String district,
                                                   @Param("minArea") double minArea, @Param("maxArea") double maxArea);

    @Query("SELECT DISTINCT r FROM Room r LEFT JOIN FETCH r.amenities WHERE r.id IN :ids")
    java.util.List<Room> findRecommendationReferences(@Param("ids") java.util.Collection<UUID> ids);

    @Query("SELECT r FROM Room r " +
            "LEFT JOIN FETCH r.images " +
            "LEFT JOIN FETCH r.amenities " +
            "WHERE r.id = :id")
    Optional<Room> findByIdWithDetails(@Param("id") UUID id);

    @Modifying
    @Query("UPDATE Room r SET r.viewCount = r.viewCount + 1 WHERE r.id = :id")
    int incrementViewCount(@Param("id") UUID id);

    @Query("SELECT r.viewCount FROM Room r WHERE r.id = :id")
    Long getViewCount(@Param("id") UUID id);

    @Query("SELECT new com.phongtro.backend.dto.response.DistrictCountResponse(r.district, COUNT(r)) " +
            "FROM Room r " +
            "WHERE r.status = com.phongtro.backend.entity.RoomStatus.APPROVED AND r.district IS NOT NULL " +
            "GROUP BY r.district ORDER BY COUNT(r) DESC")
    java.util.List<com.phongtro.backend.dto.response.DistrictCountResponse> countRoomsByDistrict();
}
