package com.phongtro.backend.service.impl;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.request.CreateRoomRequest;
import com.phongtro.backend.dto.request.RoomImageRequest;
import com.phongtro.backend.dto.request.UpdateRoomRequest;
import com.phongtro.backend.dto.response.RoomResponse;
import com.phongtro.backend.dto.response.RoomSummaryResponse;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.mapper.RoomMapper;
import com.phongtro.backend.repository.AmenityRepository;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.RoomRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.repository.specification.RoomSpecification;
import com.phongtro.backend.service.RoomService;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class RoomServiceImpl implements RoomService {

    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final AmenityRepository amenityRepository;
    private final RoomMapper roomMapper;
    private final ContractRepository contractRepository;
    private final com.phongtro.backend.service.RoomModerationService moderationService;

    private static void validateCoordinates(Double latitude, Double longitude) {
        if (latitude == null && longitude == null) return;
        if (latitude == null || longitude == null || !Double.isFinite(latitude)
                || !Double.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Tọa độ cần đủ vĩ độ và kinh độ hợp lệ.");
        }
    }

    private void applyAmenities(Room room, List<Long> ids) {
        List<Amenity> amenities = amenityRepository.findAllById(ids);
        if (amenities.stream().anyMatch(a -> !a.isActive() &&
                (room.getAmenities() == null || !room.getAmenities().contains(a)))) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Tiện ích đã ngừng sử dụng. Hãy tải lại danh mục.");
        }
        room.setAmenities(new HashSet<>(amenities));
    }


    @Override
    @Transactional
    public RoomResponse createRoom(CreateRoomRequest request, String landlordEmail) {
        User landlord = userRepository.findByEmail(landlordEmail)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        if (landlord.getRole() != Role.LANDLORD) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ chủ nhà mới có quyền đăng tin phòng trọ.");
        }

        if (!landlord.isIdentityVerified()) {
            throw new AppException(ErrorCode.EKYC_REQUIRED, "Bạn cần hoàn tất xác thực danh tính điện tử eKYC (độ tin cậy > 85%) trước khi đăng tin phòng trọ.");
        }

        validateCoordinates(request.getLatitude(), request.getLongitude());
        Room room = roomMapper.toEntity(request, landlord);

        // Xử lý tiện ích (Many-to-Many)
        if (request.getAmenityIds() != null && !request.getAmenityIds().isEmpty()) {
            applyAmenities(room, request.getAmenityIds());
        }

        // Xử lý hình ảnh (One-to-Many)
        if (request.getImages() != null && !request.getImages().isEmpty()) {
            boolean hasPrimary = false;
            for (RoomImageRequest imgReq : request.getImages()) {
                boolean isPrimary = imgReq.isPrimary() && !hasPrimary;
                if (isPrimary) hasPrimary = true;

                RoomImage roomImage = RoomImage.builder()
                        .imageUrl(imgReq.getImageUrl().trim())
                        .isPrimary(isPrimary)
                        .build();
                room.addImage(roomImage);
            }
            // Nếu chưa có ảnh nào được đánh dấu là primary thì gán ảnh đầu tiên làm primary
            if (!hasPrimary && !room.getImages().isEmpty()) {
                room.getImages().get(0).setPrimary(true);
            }
        }

        room.setStatus(RoomStatus.PENDING);
        moderationService.assess(room);

        Room savedRoom = roomRepository.save(room);
        log.info("User [{}] created room listing [{}] with status [{}]", landlordEmail, savedRoom.getId(), savedRoom.getStatus());

        moderationService.record(savedRoom, landlord, "SUBMITTED", null, "Tin mới gửi chờ quản trị viên kiểm duyệt");

        return roomMapper.toRoomResponse(savedRoom);
    }

    @Override
    @Transactional
    public RoomResponse updateRoom(UUID roomId, UpdateRoomRequest request, String userEmail) {
        Room room = roomRepository.findByIdForUpdate(roomId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy phòng trọ"));

        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        // Kiểm tra quyền sở hữu (chỉ chính chủ nhà hoặc ADMIN mới được sửa)
        if (!room.getLandlord().getId().equals(currentUser.getId()) && currentUser.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền chỉnh sửa tin đăng này");
        }

        moderationService.checkContract(room);
        RoomStatus previous = room.getStatus();
        if (request.getStatus() != null && request.getStatus() != RoomStatus.HIDDEN && request.getStatus() != RoomStatus.PENDING) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Không thể tự duyệt tin. Vui lòng sử dụng luồng kiểm duyệt của quản trị viên.");
        }
        validateCoordinates(request.getLatitude(), request.getLongitude());
        boolean contentChange = request.getTitle() != null || request.getDescription() != null || request.getPrice() != null
                || request.getArea() != null || request.getAddress() != null || request.getWard() != null
                || request.getDistrict() != null || request.getCity() != null || request.getLatitude() != null
                || request.getLongitude() != null || request.getImages() != null || request.getAmenityIds() != null;
        if (request.getStatus() == RoomStatus.HIDDEN) {
            if (contentChange || (previous != RoomStatus.APPROVED && previous != RoomStatus.PENDING))
                throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ có thể ẩn tin đang hiển thị hoặc chờ duyệt; lưu nội dung sẽ gửi duyệt lại.");
            room.setStatus(RoomStatus.HIDDEN);
            room.setModerationVersion(room.getModerationVersion() + 1);
            roomRepository.save(room);
            moderationService.record(room, currentUser, "OWNER_HIDDEN", previous, "Chủ tin chủ động ẩn tin đăng");
            return roomMapper.toRoomResponse(room);
        }
        if (!contentChange && request.getStatus() != RoomStatus.PENDING)
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Chưa có thông tin cần cập nhật");
        if (currentUser.getRole() != Role.ADMIN && !currentUser.isIdentityVerified())
            throw new AppException(ErrorCode.EKYC_REQUIRED);
        roomMapper.updateEntity(room, request);

        // Cập nhật tiện ích nếu có thay đổi
        if (request.getAmenityIds() != null) {
            applyAmenities(room, request.getAmenityIds());
        }

        // Cập nhật hình ảnh nếu có gửi lên
        if (request.getImages() != null) {
            room.clearImages();
            boolean hasPrimary = false;
            for (RoomImageRequest imgReq : request.getImages()) {
                boolean isPrimary = imgReq.isPrimary() && !hasPrimary;
                if (isPrimary) hasPrimary = true;

                RoomImage roomImage = RoomImage.builder()
                        .imageUrl(imgReq.getImageUrl().trim())
                        .isPrimary(isPrimary)
                        .build();
                room.addImage(roomImage);
            }
            if (!hasPrimary && !room.getImages().isEmpty()) {
                room.getImages().get(0).setPrimary(true);
            }
        }

        room.setStatus(RoomStatus.PENDING);
        room.setModerationVersion(room.getModerationVersion() + 1);
        moderationService.assess(room);
        Room updated = roomRepository.save(room);
        moderationService.record(updated, currentUser, "RESUBMITTED", previous, "Nội dung được cập nhật / gửi lại để kiểm duyệt");
        log.info("User [{}] updated room listing [{}]", userEmail, roomId);
        return roomMapper.toRoomResponse(updated);
    }

    @Override
    @Transactional
    public void deleteRoom(UUID roomId, String userEmail) {
        Room room = roomRepository.findByIdForUpdate(roomId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy phòng trọ"));

        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        // Kiểm tra quyền sở hữu
        if (!room.getLandlord().getId().equals(currentUser.getId()) && currentUser.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền xóa tin đăng này");
        }

        if (contractRepository.existsByRoom(room)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng đã phát sinh hợp đồng, không thể xóa lịch sử. Bạn có thể ẩn tin đăng.");
        }
        if (roomRepository.hasChatHistory(roomId)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng đã có cuộc trò chuyện. Vui lòng ẩn tin đăng để giữ lịch sử tin nhắn.");
        }
        roomRepository.delete(room);
        log.info("User [{}] deleted room listing [{}]", userEmail, roomId);
    }

    @Override
    @Transactional(readOnly = true)
    public RoomResponse getRoomDetail(UUID roomId, String viewerEmail) {
        Room room = roomRepository.findByIdWithDetails(roomId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy phòng trọ"));

        boolean isPublic = RoomStatus.PUBLIC_STATUSES.contains(room.getStatus());
        if (!isPublic) {
            User viewer = userRepository.findByEmail(Objects.toString(viewerEmail, "")).orElse(null);
            if (viewer == null || (viewer.getRole() != Role.ADMIN && !viewer.getId().equals(room.getLandlord().getId())))
                throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Tin đăng chưa được công khai hoặc đã bị ẩn");
        }
        RoomResponse detail = roomMapper.toRoomResponse(room);
        if (viewerEmail != null && !viewerEmail.isBlank()) {
            contractRepository.blockingRentalRequest(viewerEmail, roomId, java.time.Instant.now())
                    .ifPresent(detail::setMyRentalRequest);
        }
        return detail;
    }

    @Override
    @Transactional(readOnly = true)
    public RoomResponse getRoomDetailForAdmin(UUID roomId, String adminEmail) {
        RoomResponse detail = getRoomDetail(roomId, adminEmail);
        if (detail.getStatus() == RoomStatus.RENTED) {
            contractRepository.findActiveRentalPeriods(List.of(roomId)).stream()
                    .findFirst().ifPresent(detail::setRentalPeriod);
        }
        return detail;
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<RoomSummaryResponse> getApprovedRooms(
            int page,
            int size,
            String district,
            Double minPrice,
            Double maxPrice,
            Long amenityId
    ) {
        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());

        Specification<Room> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            predicates.add(cb.equal(root.get("status"), RoomStatus.APPROVED));

            if (district != null && !district.isBlank()) {
                predicates.add(RoomSpecification.inDistrict(root, cb, district));
            }

            if (minPrice != null && minPrice > 0) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("price"), minPrice));
            }

            if (maxPrice != null && maxPrice > 0) {
                predicates.add(cb.lessThanOrEqualTo(root.get("price"), maxPrice));
            }

            if (amenityId != null) {
                Join<Room, Amenity> amenityJoin = root.join("amenities");
                predicates.add(cb.equal(amenityJoin.get("id"), amenityId));
            }

            // Tránh bản ghi duplicate khi join với many-to-many
            if (query != null) {
                query.distinct(true);
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<Room> roomPage = roomRepository.findAll(spec, pageable);
        Page<RoomSummaryResponse> dtoPage = roomPage.map(roomMapper::toRoomSummaryResponse);
        return PageResponse.from(dtoPage);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<RoomSummaryResponse> getMyRooms(String landlordEmail, int page, int size, RoomStatus status) {
        User landlord = userRepository.findByEmail(landlordEmail)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<Room> roomPage;

        if (status != null) {
            roomPage = roomRepository.findByLandlordAndStatus(landlord, status, pageable);
        } else {
            roomPage = roomRepository.findByLandlord(landlord, pageable);
        }

        Page<RoomSummaryResponse> dtoPage = roomPage.map(roomMapper::toRoomSummaryResponse);
        return PageResponse.from(dtoPage);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<RoomSummaryResponse> getAllRoomsForAdmin(int page, int size, RoomStatus status, String district) {
        Pageable pageable = com.phongtro.backend.service.AdminOperationsService.page(page, size);

        Specification<Room> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }

            if (district != null && !district.isBlank()) {
                predicates.add(RoomSpecification.inDistrict(root, cb, district));
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<Room> roomPage = roomRepository.findAll(spec, pageable);
        Page<RoomSummaryResponse> dtoPage = roomPage.map(roomMapper::toRoomSummaryResponse);
        Map<UUID, RoomSummaryResponse> rented = new HashMap<>();
        dtoPage.forEach(room -> {
            if (room.getStatus() == RoomStatus.RENTED) rented.put(room.getId(), room);
        });
        if (!rented.isEmpty()) {
            contractRepository.findActiveRentalPeriods(rented.keySet())
                    .forEach(period -> rented.get(period.roomId()).setRentalPeriod(period));
        }
        return PageResponse.from(dtoPage);
    }

    @Override
    @Transactional
    public RoomResponse updateRoomStatus(UUID roomId, com.phongtro.backend.dto.request.UpdateRoomStatusRequest request, String adminEmail) {
        return roomMapper.toRoomResponse(moderationService.decide(roomId, request, adminEmail));
    }
}
