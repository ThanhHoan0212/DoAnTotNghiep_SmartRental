package com.phongtro.backend.service;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import com.phongtro.backend.exception.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import java.util.Map;

@Service
public class CloudinaryImageStorage {
    private final String configuration;
    private final CloudinaryChatImageStorage privateImages;
    public CloudinaryImageStorage(@Value("${cloudinary.url:}") String configuration, CloudinaryChatImageStorage privateImages) {
        this.configuration = configuration;
        this.privateImages = privateImages;
    }
    public record Stored(String publicId, String url) {}
    public Stored upload(byte[] bytes, String publicId, boolean restricted) {
        try {
            Map<?, ?> result = client().uploader().upload(bytes, ObjectUtils.asMap(
                    "resource_type", "image", "type", restricted ? "authenticated" : "upload",
                    "public_id", publicId, "overwrite", false));
            if (!(result.get("public_id") instanceof String id) || id.isBlank()
                    || !(result.get("secure_url") instanceof String url) || !url.startsWith("https://"))
                throw new IllegalStateException("Invalid Cloudinary response");
            return new Stored(id, url);
        } catch (AppException ex) { throw ex; }
        catch (Exception ex) { throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Chưa tải được ảnh lên Cloudinary. Vui lòng thử lại."); }
    }
    public byte[] download(String id, String contentType) { return privateImages.download(id, contentType); }
    public void delete(String id, boolean restricted) {
        try { client().uploader().destroy(id, ObjectUtils.asMap("resource_type", "image", "type", restricted ? "authenticated" : "upload")); }
        catch (Exception ignored) { /* Preserve the original database failure; no credentials in logs. */ }
    }
    private Cloudinary client() {
        if (configuration == null || configuration.isBlank() || configuration.contains("<") || configuration.contains(">")
                || configuration.contains("your_api_key") || configuration.contains("your_api_secret") || configuration.contains("your_cloud_name"))
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Chưa cấu hình dịch vụ lưu ảnh cho máy chủ.");
        return new Cloudinary(configuration);
    }
}
