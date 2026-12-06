ALTER TABLE chat_images
    ALTER COLUMN data DROP NOT NULL;

ALTER TABLE chat_images
    ADD COLUMN cloudinary_public_id VARCHAR(512);

ALTER TABLE chat_images
    ADD CONSTRAINT chk_chat_images_storage
        CHECK ((data IS NOT NULL) <> (cloudinary_public_id IS NOT NULL));
