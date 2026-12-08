package com.phongtro.backend.service;

import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.*;
import com.phongtro.backend.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import javax.imageio.ImageIO;
import java.io.*;
import java.time.Instant;
import java.util.*;

@Service @RequiredArgsConstructor
public class ImageUploadService {
    private final UploadedImageRepository images;
    private final UserRepository users;
    private final ContractRepository contracts;
    private final CloudinaryImageStorage storage;
    public record ImageResponse(UUID id, String url) {}
    public record Content(byte[] bytes, String contentType) {}

    @Transactional
    public ImageResponse upload(MultipartFile file, UploadedImage.Purpose purpose, UUID contractId, String email) {
        User user = user(email);
        if (purpose == UploadedImage.Purpose.ROOM && user.getRole() != Role.LANDLORD && user.getRole() != Role.ADMIN)
            throw new AppException(ErrorCode.UNAUTHORIZED);
        Contract contract = null;
        boolean restricted = purpose == UploadedImage.Purpose.METER || purpose == UploadedImage.Purpose.EVIDENCE;
        if (restricted) {
            if (contractId == null) throw new AppException(ErrorCode.VALIDATION_FAILED, "Vui lòng chọn hợp đồng trước khi tải ảnh.");
            contract = contracts.findById(contractId).orElseThrow(() -> new AppException(ErrorCode.CONTRACT_NOT_FOUND));
            checkParty(contract, user);
            if (purpose == UploadedImage.Purpose.METER && user.getRole() != Role.ADMIN && !contract.getLandlord().getId().equals(user.getId()))
                throw new AppException(ErrorCode.UNAUTHORIZED);
        }
        byte[] bytes = validate(file);
        String type = detectType(bytes);
        UUID id = UUID.randomUUID();
        var stored = storage.upload(bytes, "smartrental/" + purpose.name().toLowerCase(Locale.ROOT) + "/" + user.getId() + "/" + id, restricted);
        UploadedImage image = new UploadedImage();
        image.setId(id); image.setOwner(user); image.setContract(contract); image.setPurpose(purpose);
        image.setPublicId(stored.publicId()); image.setContentType(type); image.setCreatedAt(Instant.now());
        image.setUrl(restricted ? "/api/v1/media/images/" + id + "/content" : stored.url());
        try { images.saveAndFlush(image); }
        catch (RuntimeException ex) { storage.delete(stored.publicId(), restricted); throw ex; }
        return new ImageResponse(id, image.getUrl());
    }
    @Transactional(readOnly = true)
    public Content content(UUID id, String email) {
        User user = user(email);
        UploadedImage image = images.findById(id).orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
        if (user.getRole() != Role.ADMIN && !image.getOwner().getId().equals(user.getId())) {
            if (image.getContract() == null) throw new AppException(ErrorCode.UNAUTHORIZED);
            checkParty(image.getContract(), user);
        }
        if (!image.isPrivate()) throw new AppException(ErrorCode.RESOURCE_NOT_FOUND);
        return new Content(storage.download(image.getPublicId(), image.getContentType()), image.getContentType());
    }
    private User user(String email) {
        User user = users.findByEmail(email).orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
        if (user.getStatus() != UserStatus.ACTIVE) throw new AppException(ErrorCode.UNAUTHORIZED);
        return user;
    }
    private void checkParty(Contract contract, User user) {
        if (user.getRole() != Role.ADMIN && !contract.getTenant().getId().equals(user.getId()) && !contract.getLandlord().getId().equals(user.getId()))
            throw new AppException(ErrorCode.UNAUTHORIZED);
    }
    private byte[] validate(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() > 5 * 1024 * 1024)
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Chọn ảnh có dung lượng tối đa 5 MB.");
        try { return file.getBytes(); }
        catch (IOException ex) { throw new AppException(ErrorCode.VALIDATION_FAILED, "Không đọc được ảnh đã chọn."); }
    }
    private String detectType(byte[] bytes) {
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new IOException();
            var reader = readers.next();
            try {
                reader.setInput(input);
                String type = switch (reader.getFormatName().toLowerCase(Locale.ROOT)) {
                    case "jpeg", "jpg" -> "image/jpeg";
                    case "png" -> "image/png";
                    case "gif" -> "image/gif";
                    default -> throw new IOException();
                };
                int w = reader.getWidth(0), h = reader.getHeight(0);
                if (w <= 0 || h <= 0 || (long) w * h > 20_000_000 || reader.read(0) == null) throw new IOException();
                return type;
            } finally { reader.dispose(); }
        } catch (IOException | RuntimeException ex) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Ảnh không hợp lệ. Chọn JPG, PNG hoặc GIF, tối đa 20 triệu điểm ảnh.");
        }
    }
}
