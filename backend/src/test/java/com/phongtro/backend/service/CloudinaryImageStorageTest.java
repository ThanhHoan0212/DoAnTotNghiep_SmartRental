package com.phongtro.backend.service;
import com.phongtro.backend.exception.AppException;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

class CloudinaryImageStorageTest {
    @Test void placeholderConfigurationFailsWithoutTryingAnExternalUpload() {
        var storage = new CloudinaryImageStorage("cloudinary://your_api_key:your_api_secret@your_cloud_name", mock(CloudinaryChatImageStorage.class));
        var error = assertThrows(AppException.class, () -> storage.upload(new byte[]{1}, "test", false));
        assertTrue(error.getMessage().contains("Chưa cấu hình"));
        assertFalse(error.getMessage().contains("your_api_secret"));
    }
    @Test void missingConfigurationHasClearError() {
        var storage = new CloudinaryImageStorage("", mock(CloudinaryChatImageStorage.class));
        assertTrue(assertThrows(AppException.class, () -> storage.upload(new byte[]{1}, "test", true)).getMessage().contains("Chưa cấu hình"));
    }
}
