package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import io.minio.*;
import io.minio.errors.*;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MinioService {

    private static final Logger log = LoggerFactory.getLogger(MinioService.class);

    @Autowired
    private MinioClient minioClient;

    @Autowired
    private Environment environment;

    @Value("${minio.bucketName}")
    private String bucketName;

    /** Creates the bucket if it does not exist. */
    public void init() {
        if (isTestEnvironment()) {
            return;
        }

        try {
            boolean bucketExists = minioClient.bucketExists(
                    BucketExistsArgs.builder().bucket(bucketName).build());
            if (!bucketExists) {
                minioClient.makeBucket(
                        MakeBucketArgs.builder().bucket(bucketName).build());
            }
        } catch (Exception e) {
            throw new RuntimeException("Error initializing MinIO bucket", e);
        }
    }

    /** Stores a CV under {@code <username>/<projectId>/<uuid>.<ext>} and returns that key. */
    public String uploadFile(MultipartFile file, String username, Integer projectId) {
        if (isTestEnvironment()) {
            String originalFilename = file.getOriginalFilename();
            String extension = originalFilename.substring(originalFilename.lastIndexOf("."));
            return username + "/" + projectId + "/" + UUID.randomUUID() + extension;
        }

        try {
            String originalFilename = file.getOriginalFilename();
            String extension = originalFilename.substring(originalFilename.lastIndexOf("."));
            String objectName = username + "/" + projectId + "/" + UUID.randomUUID() + extension;

            minioClient.putObject(PutObjectArgs.builder().bucket(bucketName).object(objectName).stream(
                            file.getInputStream(), file.getSize(), -1)
                    .contentType(file.getContentType())
                    .build());

            return objectName;
        } catch (Exception e) {
            throw new RuntimeException("Error uploading file to MinIO", e);
        }
    }

    /** Stores a chat attachment under the given private key. */
    public void uploadAttachment(MultipartFile file, String key, String contentType) {
        if (isTestEnvironment()) {
            return;
        }
        try (InputStream in = file.getInputStream()) {
            minioClient.putObject(PutObjectArgs.builder().bucket(bucketName).object(key).stream(in, file.getSize(), -1)
                    .contentType(contentType)
                    .build());
        } catch (Exception e) {
            throw new RuntimeException("Error uploading attachment to MinIO", e);
        }
    }

    private static final java.util.Map<String, String> IMAGE_TYPES =
            java.util.Map.of("image/jpeg", "jpg", "image/png", "png", "image/webp", "webp");
    private static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;

    /**
     * Stores a public image (avatar or portfolio) under {@code public/img-<uuid>.<ext>} and returns that key.
     * The type is decided from the file's magic bytes, never from the client-supplied name or content type.
     */
    public String uploadPublicImage(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() > MAX_IMAGE_BYTES) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, ErrorCode.INVALID_IMAGE, "The image is missing or larger than 5 MB");
        }
        try {
            byte[] head = file.getInputStream().readNBytes(12);
            String contentType = sniff(head);
            if (contentType == null) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST, ErrorCode.INVALID_IMAGE, "Only JPEG, PNG and WebP images are accepted");
            }
            String key = "public/img-" + UUID.randomUUID() + "." + IMAGE_TYPES.get(contentType);
            if (!isTestEnvironment()) {
                minioClient.putObject(PutObjectArgs.builder().bucket(bucketName).object(key).stream(
                                file.getInputStream(), file.getSize(), -1)
                        .contentType(contentType)
                        .build());
            }
            return key;
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("Error uploading image to MinIO", e);
        }
    }

    /** Whether the key is one {@link #uploadPublicImage} could have produced. */
    public static boolean isPublicImageKey(String key) {
        return key != null
                && key.matches(
                        "public/img-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)");
    }

    public static String contentTypeOfKey(String key) {
        return key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg";
    }

    private static String sniff(byte[] h) {
        if (h.length >= 3 && (h[0] & 0xFF) == 0xFF && (h[1] & 0xFF) == 0xD8 && (h[2] & 0xFF) == 0xFF)
            return "image/jpeg";
        if (h.length >= 8 && (h[0] & 0xFF) == 0x89 && h[1] == 'P' && h[2] == 'N' && h[3] == 'G') return "image/png";
        if (h.length >= 12
                && h[0] == 'R'
                && h[1] == 'I'
                && h[2] == 'F'
                && h[3] == 'F'
                && h[8] == 'W'
                && h[9] == 'E'
                && h[10] == 'B'
                && h[11] == 'P') return "image/webp";
        return null;
    }

    /** Opens a stored object for reading; a key with no object behind it is a 404. */
    public InputStream getFile(String objectName) {
        if (isTestEnvironment()) {
            return new ByteArrayInputStream("Test file content".getBytes());
        }

        try {
            return minioClient.getObject(GetObjectArgs.builder()
                    .bucket(bucketName)
                    .object(objectName)
                    .build());
        } catch (ErrorResponseException e) {
            if ("NoSuchKey".equals(e.errorResponse().code())) {
                throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "The stored file is missing");
            }
            throw new RuntimeException("Error retrieving file from MinIO", e);
        } catch (Exception e) {
            throw new RuntimeException("Error retrieving file from MinIO", e);
        }
    }

    /** Removes a stored object. */
    public void deleteFile(String objectName) {
        if (isTestEnvironment()) {
            return;
        }

        try {
            minioClient.removeObject(RemoveObjectArgs.builder()
                    .bucket(bucketName)
                    .object(objectName)
                    .build());
        } catch (Exception e) {
            throw new RuntimeException("Error deleting file from MinIO", e);
        }
    }

    /**
     * Removes an object whose database row is already gone or replaced. A failure only orphans the object, so it
     * is logged, not thrown; a null key is ignored.
     */
    public void deleteQuietly(String objectName) {
        if (objectName == null) {
            return;
        }
        try {
            deleteFile(objectName);
        } catch (RuntimeException e) {
            log.warn("Could not delete the stored object {}", objectName, e);
        }
    }

    /**
     * Removes the objects once the surrounding transaction has committed, so that a rollback leaves the
     * rows that still point at them intact. Outside a transaction they go at once. Like
     * {@link #deleteQuietly}, a failure is logged and never thrown, and null keys are ignored.
     */
    public void deleteAfterCommit(Collection<String> objectNames) {
        List<String> keys = objectNames.stream().filter(Objects::nonNull).toList();
        if (keys.isEmpty()) {
            return;
        }
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            keys.forEach(this::deleteQuietly);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                keys.forEach(MinioService.this::deleteQuietly);
            }
        });
    }

    private boolean isTestEnvironment() {
        String[] activeProfiles = environment.getActiveProfiles();
        return Arrays.asList(activeProfiles).contains("test");
    }
}
