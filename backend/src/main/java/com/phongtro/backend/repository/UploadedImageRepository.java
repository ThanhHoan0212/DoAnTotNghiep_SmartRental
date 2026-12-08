package com.phongtro.backend.repository;
import com.phongtro.backend.entity.UploadedImage;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;
public interface UploadedImageRepository extends JpaRepository<UploadedImage, UUID> {}
