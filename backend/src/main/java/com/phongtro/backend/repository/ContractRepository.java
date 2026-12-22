package com.phongtro.backend.repository;

import com.phongtro.backend.dto.response.RentalRequestState;
import com.phongtro.backend.dto.response.RoomRentalPeriod;
import com.phongtro.backend.entity.Contract;
import com.phongtro.backend.entity.ContractStatus;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ContractRepository extends JpaRepository<Contract, UUID> {

    @org.springframework.data.jpa.repository.Query("select c.id from Contract c where (c.status = com.phongtro.backend.entity.ContractStatus.ACTIVE and (c.endDate < :today or c.agreedEndDate <= :today)) or (c.status = com.phongtro.backend.entity.ContractStatus.AWAITING_DEPOSIT and c.depositDeadline <= :now) or (c.status = com.phongtro.backend.entity.ContractStatus.AWAITING_SIGNATURES and (c.signatureDeadline <= :now or c.endDate < :today)) order by c.endDate, c.id")
    java.util.List<UUID> findExpiredActiveIds(@org.springframework.data.repository.query.Param("today") java.time.LocalDate today, @org.springframework.data.repository.query.Param("now") java.time.Instant now, Pageable pageable);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select c from Contract c where c.id = :id")
    Optional<Contract> findByIdForUpdate(UUID id);

    Optional<Contract> findByContractCode(String contractCode);

    Page<Contract> findByTenantOrderByCreatedAtDesc(User tenant, Pageable pageable);

    Page<Contract> findByTenantAndStatusOrderByCreatedAtDesc(User tenant, ContractStatus status, Pageable pageable);

    Page<Contract> findByLandlordOrderByCreatedAtDesc(User landlord, Pageable pageable);

    Page<Contract> findByLandlordAndStatusOrderByCreatedAtDesc(User landlord, ContractStatus status, Pageable pageable);

    Page<Contract> findByLandlordAndRoomIdOrderByCreatedAtDesc(User landlord, UUID roomId, Pageable pageable);

    Page<Contract> findByLandlordAndRoomIdAndStatusOrderByCreatedAtDesc(User landlord, UUID roomId, ContractStatus status, Pageable pageable);

    Page<Contract> findByStatusOrderByCreatedAtDesc(ContractStatus status, Pageable pageable);

    Page<Contract> findAllByOrderByCreatedAtDesc(Pageable pageable);

    @Query("""
            select new com.phongtro.backend.dto.response.RoomRentalPeriod(
                c.room.id, c.startDate, c.endDate, c.agreedEndDate, c.activatedAt)
            from Contract c
            where c.room.id in :roomIds and c.status = com.phongtro.backend.entity.ContractStatus.ACTIVE
            """)
    List<RoomRentalPeriod> findActiveRentalPeriods(@Param("roomIds") Collection<UUID> roomIds);

    // Load only the request fields shown to its sender. Keep pending requests even past the 24h window.
    @Query("""
            select new com.phongtro.backend.dto.response.RentalRequestState(c.id, c.status, c.createdAt)
            from Contract c where c.tenant.email = :email and c.room.id = :roomId
              and (c.status in :open or c.createdAt > :since)
            order by case when c.status in :open then 0 else 1 end, c.createdAt desc
            """)
    List<RentalRequestState> findRentalRequests(@Param("email") String email, @Param("roomId") UUID roomId,
            @Param("open") Collection<ContractStatus> open, @Param("since") Instant since, Pageable page);

    default Optional<RentalRequestState> blockingRentalRequest(String email, UUID roomId, Instant now) {
        return findRentalRequests(email, roomId, RentalRequestState.OPEN, now.minus(RentalRequestState.WINDOW),
                PageRequest.of(0, 1)).stream().findFirst();
    }

    boolean existsByRoomAndStatus(Room room, ContractStatus status);

    boolean existsByRoomAndStatusAndIdNot(Room room, ContractStatus status, UUID id);
    boolean existsByRoomAndStatusInAndIdNot(Room room, Collection<ContractStatus> statuses, UUID id);

    boolean existsByRoom(Room room);

    boolean existsByRoomAndStatusIn(Room room, Collection<ContractStatus> statuses);

    java.util.List<Contract> findByRoomAndStatusAndIdNot(Room room, ContractStatus status, UUID excludeId);

    long countByLandlordAndStatus(User landlord, ContractStatus status);
}
