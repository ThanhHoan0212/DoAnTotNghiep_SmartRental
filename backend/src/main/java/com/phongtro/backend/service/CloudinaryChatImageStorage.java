package com.phongtro.backend.service;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
public class CloudinaryChatImageStorage {
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private final String cloudinaryUrl;
    private volatile Cloudinary cloudinary;

    public CloudinaryChatImageStorage(@Value("${cloudinary.url:}") String cloudinaryUrl) {
        this.cloudinaryUrl = cloudinaryUrl == null ? "" : cloudinaryUrl.trim();
    }

    public String upload(UUID messageId, byte[] data) {
        try {
            Map<?, ?> result = client().uploader().upload(data, ObjectUtils.asMap(
                    "resource_type", "image",
                    "type", "authenticated",
                    "folder", "smartrental/chat",
                    "public_id", messageId.toString(),
                    "overwrite", false));
            Object publicId = result.get("public_id");
            if (!(publicId instanceof String value) || value.isBlank()) {
                throw new IllegalStateException("Cloudinary upload response did not contain a public ID");
            }
            return value;
        } catch (AppException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Không thể tải ảnh lên Cloudinary.");
        }
    }

    public byte[] download(String publicId, String contentType) {
        try {
            String format = formatFor(contentType);
            String url = client().privateDownload(publicId, format, ObjectUtils.asMap(
                    "resource_type", "image",
                    "type", "authenticated",
                    "expires_at", Instant.now().plusSeconds(60).getEpochSecond()));
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(25))
                    .GET()
                    .build();
            HttpResponse<byte[]> response = HTTP.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() != 200 || response.body().length == 0) {
                throw new IOException("Cloudinary did not return the requested image");
            }
            return response.body();
        } catch (AppException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Không thể tải ảnh từ Cloudinary.");
        } catch (Exception ex) {
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Không thể tải ảnh từ Cloudinary.");
        }
    }

    public void delete(String publicId) {
        try {
            Map<?, ?> result = client().uploader().destroy(publicId, ObjectUtils.asMap(
                    "resource_type", "image",
                    "type", "authenticated",
                    "invalidate", true));
            Object status = result.get("result");
            if (!"ok".equals(status) && !"not found".equals(status)) {
                throw new IOException("Cloudinary did not delete the requested image");
            }
        } catch (AppException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Không thể xóa ảnh khỏi Cloudinary.");
        }
    }

    private Cloudinary client() {
        if (cloudinaryUrl.isBlank()) {
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION,
                    "Chưa cấu hình CLOUDINARY_URL cho backend.");
        }
        Cloudinary result = cloudinary;
        if (result == null) {
            synchronized (this) {
                result = cloudinary;
                if (result == null) {
                    result = new Cloudinary(cloudinaryUrl);
                    cloudinary = result;
                }
            }
        }
        return result;
    }

    private String formatFor(String contentType) {
        return switch (contentType) {
            case "image/jpeg" -> "jpg";
            case "image/png" -> "png";
            case "image/gif" -> "gif";
            default -> throw new AppException(ErrorCode.RESOURCE_NOT_FOUND);
        };
    }
}
