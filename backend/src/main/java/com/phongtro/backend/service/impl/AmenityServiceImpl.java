package com.phongtro.backend.service.impl;

import com.phongtro.backend.dto.request.AmenityRequest;
import com.phongtro.backend.dto.response.AmenityResponse;
import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.mapper.RoomMapper;
import com.phongtro.backend.repository.AmenityRepository;
import com.phongtro.backend.service.AmenityService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AmenityServiceImpl implements AmenityService {

    private final AmenityRepository amenityRepository;
    private final RoomMapper roomMapper;

    @Override
    @Transactional(readOnly = true)
    public List<AmenityResponse> getAllAmenities() {
        return amenityRepository.findAll().stream()
                .filter(Amenity::isActive)
                .map(roomMapper::toAmenityResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public List<AmenityResponse> catalog() {
        return amenityRepository.findAll().stream().sorted(java.util.Comparator.comparing(Amenity::getId))
                .map(roomMapper::toAmenityResponse).toList();
    }

    private void validateName(Long id, String name) {
        boolean taken = amenityRepository.findAll().stream().filter(a -> !a.getId().equals(id))
                .anyMatch(a -> name.equalsIgnoreCase(a.getName())
                        || java.util.Arrays.stream(a.getAliases()).anyMatch(name::equalsIgnoreCase));
        if (taken) throw new AppException(ErrorCode.VALIDATION_FAILED, "Tên hoặc bí danh này đã được sử dụng");
    }

    @Override
    @Transactional
    public AmenityResponse update(Long id, AmenityRequest request) {
        Amenity item = amenityRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
        String name = request.getName().strip();
        validateName(id, name);
        if (!name.equalsIgnoreCase(item.getName())) {
            var aliases = new java.util.LinkedHashSet<>(java.util.Arrays.asList(item.getAliases()));
            aliases.add(item.getName());
            aliases.removeIf(name::equalsIgnoreCase);
            item.setAliases(aliases.toArray(String[]::new));
        }
        item.setName(name);
        if (request.getIcon() != null) item.setIcon(request.getIcon().strip());
        if (request.getActive() != null) item.setActive(request.getActive());
        return roomMapper.toAmenityResponse(amenityRepository.save(item));
    }

    @Override
    @Transactional
    public AmenityResponse createAmenity(AmenityRequest request) {
        validateName(null, request.getName().strip());
        Amenity amenity = Amenity.builder()
                .name(request.getName().trim())
                .icon(request.getIcon() != null ? request.getIcon().trim() : null)
                .build();

        Amenity saved = amenityRepository.save(amenity);
        log.info("Admin created new amenity: [{}]", saved.getName());
        return roomMapper.toAmenityResponse(saved);
    }
}
