package com.phongtro.backend.service;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "RUN_CLOUDINARY_SMOKE", matches = "true")
class CloudinaryImageStorageIntegrationTest {
    @Test void temporaryPublicAndPrivateImagesRoundTripAndAreRemoved() throws Exception {
        String config = System.getenv("CLOUDINARY_URL");
        assertNotNull(config, "CLOUDINARY_URL is required");
        var storage = new CloudinaryImageStorage(config, new CloudinaryChatImageStorage(config));
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", bytes);
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        for (boolean restricted : new boolean[]{false, true}) {
            String id = "smartrental/test/" + UUID.randomUUID();
            CloudinaryImageStorage.Stored asset = null;
            try {
                asset = storage.upload(bytes.toByteArray(), id, restricted);
                if (restricted) {
                    assertTrue(storage.download(asset.publicId(), "image/png").length > 0);
                } else {
                    var response = http.send(HttpRequest.newBuilder(URI.create(asset.url())).timeout(Duration.ofSeconds(20)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
                    assertEquals(200, response.statusCode()); assertTrue(response.body().length > 0);
                }
            } finally { storage.delete(asset == null ? id : asset.publicId(), restricted); }
        }
    }
}
