package com.phongtro.backend.controller;

import com.phongtro.backend.common.ApiResponse;
import com.phongtro.backend.dto.response.RoomModerationResponse;
import com.phongtro.backend.service.RoomModerationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController @RequestMapping("/api/v1/rooms") @RequiredArgsConstructor
public class RoomModerationController {
    private final RoomModerationService moderation;
    public record RecheckRequest(@NotNull @PositiveOrZero Long version) {}

    @GetMapping("/{id}/moderation") @PreAuthorize("hasAnyRole('LANDLORD', 'ADMIN')")
    public ApiResponse<RoomModerationResponse> view(@PathVariable UUID id, Authentication auth) {
        return ApiResponse.success(moderation.view(id, auth.getName()));
    }
    @PostMapping("/{id}/moderation/recheck") @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<RoomModerationResponse> recheck(@PathVariable UUID id, @Valid @RequestBody RecheckRequest request, Authentication auth) {
        return ApiResponse.success(moderation.recheck(id, request.version(), auth.getName()));
    }
}
