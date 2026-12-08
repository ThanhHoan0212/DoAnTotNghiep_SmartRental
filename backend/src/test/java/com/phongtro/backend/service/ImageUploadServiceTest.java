package com.phongtro.backend.service;

import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.*;
import com.phongtro.backend.repository.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ImageUploadServiceTest {
    @Mock UploadedImageRepository images;
    @Mock UserRepository users;
    @Mock ContractRepository contracts;
    @Mock CloudinaryImageStorage storage;
    @InjectMocks ImageUploadService service;
    User landlord, tenant, stranger;
    Contract contract;
    @BeforeEach void setup() {
        landlord = person(Role.LANDLORD); tenant = person(Role.TENANT); stranger = person(Role.TENANT);
        contract = new Contract(); contract.setId(UUID.randomUUID()); contract.setLandlord(landlord); contract.setTenant(tenant);
    }
    User person(Role role) { User u = new User(); u.setId(UUID.randomUUID()); u.setRole(role); u.setStatus(UserStatus.ACTIVE); return u; }
    MockMultipartFile png() throws Exception {
        var out = new ByteArrayOutputStream(); ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", out);
        return new MockMultipartFile("file", "photo.png", "image/png", out.toByteArray());
    }
    void as(User user) { when(users.findByEmail("user")).thenReturn(Optional.of(user)); }
    void store() { when(storage.upload(any(), anyString(), anyBoolean())).thenReturn(new CloudinaryImageStorage.Stored("asset-id", "https://res.cloudinary.com/test/image/upload/asset.png")); }
    @Test void publicRoomUploadUsesCloudinaryUrlAndRecordsOwner() throws Exception {
        as(landlord); store();
        var result = service.upload(png(), UploadedImage.Purpose.ROOM, null, "user");
        assertTrue(result.url().startsWith("https://res.cloudinary.com/"));
        verify(storage).upload(any(), contains("smartrental/room/" + landlord.getId()), eq(false));
        verify(images).saveAndFlush(argThat(image -> image.getOwner() == landlord && !image.isPrivate()));
    }
    @Test void tenantCannotUploadRoomImages() throws Exception {
        as(tenant); assertThrows(AppException.class, () -> service.upload(png(), UploadedImage.Purpose.ROOM, null, "user"));
        verifyNoInteractions(storage, images);
    }
    @Test void invalidImageBytesAreRejectedBeforeCloudinary() {
        as(landlord);
        var fake = new MockMultipartFile("file", "photo.jpg", "image/jpeg", "<svg>not an image</svg>".getBytes());
        assertEquals(ErrorCode.VALIDATION_FAILED, assertThrows(AppException.class, () -> service.upload(fake, UploadedImage.Purpose.ROOM, null, "user")).getErrorCode());
        verifyNoInteractions(storage);
    }
    @Test void oversizedImageIsRejectedBeforeCloudinary() {
        as(landlord);
        var file = new MockMultipartFile("file", "photo.jpg", "image/jpeg", new byte[5 * 1024 * 1024 + 1]);
        assertThrows(AppException.class, () -> service.upload(file, UploadedImage.Purpose.ROOM, null, "user")); verifyNoInteractions(storage);
    }
    @Test void meterUploadIsPrivateAndBoundToContract() throws Exception {
        as(landlord); store(); when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        var result = service.upload(png(), UploadedImage.Purpose.METER, contract.getId(), "user");
        assertEquals("/api/v1/media/images/" + result.id() + "/content", result.url());
        verify(storage).upload(any(), anyString(), eq(true));
        verify(images).saveAndFlush(argThat(image -> image.getContract() == contract && image.isPrivate()));
    }
    @Test void tenantCanUploadEvidenceButCannotUploadMeter() throws Exception {
        as(tenant); store(); when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        assertThrows(AppException.class, () -> service.upload(png(), UploadedImage.Purpose.METER, contract.getId(), "user"));
        service.upload(png(), UploadedImage.Purpose.EVIDENCE, contract.getId(), "user");
        verify(storage, times(1)).upload(any(), anyString(), eq(true));
    }
    UploadedImage privateImage() {
        var image = new UploadedImage(); image.setId(UUID.randomUUID()); image.setOwner(landlord); image.setContract(contract);
        image.setPurpose(UploadedImage.Purpose.METER); image.setPublicId("private-asset"); image.setContentType("image/png");
        when(images.findById(image.getId())).thenReturn(Optional.of(image)); return image;
    }
    @Test void contractTenantCanReadPrivateImage() {
        as(tenant); var image = privateImage(); when(storage.download("private-asset", "image/png")).thenReturn(new byte[]{1});
        assertArrayEquals(new byte[]{1}, service.content(image.getId(), "user").bytes());
    }
    @Test void strangerCannotReadOrUploadPrivateContractImage() throws Exception {
        as(stranger); var image = privateImage();
        assertThrows(AppException.class, () -> service.content(image.getId(), "user"));
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        assertThrows(AppException.class, () -> service.upload(png(), UploadedImage.Purpose.EVIDENCE, contract.getId(), "user"));
        verifyNoInteractions(storage);
    }
    @Test void databaseFailureRemovesUploadedAsset() throws Exception {
        as(landlord); store(); when(images.saveAndFlush(any())).thenThrow(new IllegalStateException("db"));
        assertThrows(IllegalStateException.class, () -> service.upload(png(), UploadedImage.Purpose.ROOM, null, "user"));
        verify(storage).delete("asset-id", false);
    }
    @Test void disabledAccountCannotUpload() throws Exception {
        landlord.setStatus(UserStatus.BANNED); as(landlord);
        assertThrows(AppException.class, () -> service.upload(png(), UploadedImage.Purpose.AVATAR, null, "user")); verifyNoInteractions(storage);
    }
}
