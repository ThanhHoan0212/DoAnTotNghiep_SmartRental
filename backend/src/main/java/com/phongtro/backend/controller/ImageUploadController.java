package com.phongtro.backend.controller;

import com.phongtro.backend.common.ApiResponse;
import com.phongtro.backend.entity.UploadedImage;
import com.phongtro.backend.service.ImageUploadService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.util.UUID;

@RestController @RequestMapping("/api/v1/media/images") @RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class ImageUploadController {
    private final ImageUploadService images;
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<ImageUploadService.ImageResponse> upload(@RequestParam("file") MultipartFile file,
            @RequestParam UploadedImage.Purpose purpose, @RequestParam(required = false) UUID contractId, Authentication auth) {
        return ApiResponse.success(images.upload(file, purpose, contractId, auth.getName()));
    }
    @GetMapping("/{id}/content")
    public ResponseEntity<byte[]> content(@PathVariable UUID id, Authentication auth) {
        var content = images.content(id, auth.getName());
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(content.contentType()))
                .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff").body(content.bytes());
    }
}
