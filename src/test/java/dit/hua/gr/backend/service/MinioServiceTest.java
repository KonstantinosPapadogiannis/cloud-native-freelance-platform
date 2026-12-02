package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dit.hua.gr.backend.exception.ApiException;
import io.minio.GetObjectArgs;
import io.minio.MinioClient;
import io.minio.RemoveObjectArgs;
import io.minio.errors.ErrorResponseException;
import io.minio.messages.ErrorResponse;
import okhttp3.Protocol;
import okhttp3.Request;
import okhttp3.Response;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class MinioServiceTest {

    @Mock
    MinioClient minioClient;

    @Mock
    Environment environment;

    @InjectMocks
    MinioService minio;

    @BeforeEach
    void setUp() {
        lenient().when(environment.getActiveProfiles()).thenReturn(new String[0]);
        ReflectionTestUtils.setField(minio, "bucketName", "cvs");
    }

    /** A real response, because ErrorResponseException.toString() reads it and test reporters call toString(). */
    private static ErrorResponseException minioError(String code) {
        Response response = new Response.Builder()
                .request(new Request.Builder()
                        .url("http://minio:9000/cvs/a/1/cv.pdf")
                        .build())
                .protocol(Protocol.HTTP_1_1)
                .code(404)
                .message("Not Found")
                .build();
        return new ErrorResponseException(
                new ErrorResponse(code, "message", "cvs", "a/1/cv.pdf", "/cvs/a/1/cv.pdf", "req", "host"),
                response,
                null);
    }

    @Test
    void getFile_missingObject_isNotFound() throws Exception {
        when(minioClient.getObject(any(GetObjectArgs.class))).thenThrow(minioError("NoSuchKey"));

        ApiException e = assertThrows(ApiException.class, () -> minio.getFile("a/1/cv.pdf"));

        assertEquals(HttpStatus.NOT_FOUND, e.getStatus());
    }

    @Test
    void getFile_otherStorageError_staysAServerError() throws Exception {
        when(minioClient.getObject(any(GetObjectArgs.class))).thenThrow(minioError("AccessDenied"));

        RuntimeException e = assertThrows(RuntimeException.class, () -> minio.getFile("a/1/cv.pdf"));

        assertFalse(e instanceof ApiException);
        assertInstanceOf(ErrorResponseException.class, e.getCause());
    }

    @Test
    void deleteQuietly_storageFailure_doesNotReachTheCaller() throws Exception {
        doThrow(new RuntimeException("storage down")).when(minioClient).removeObject(any(RemoveObjectArgs.class));

        assertDoesNotThrow(() -> minio.deleteQuietly("a/1/cv.pdf"));

        verify(minioClient).removeObject(any(RemoveObjectArgs.class));
    }

    @Test
    void deleteQuietly_nullKey_touchesNothing() throws Exception {
        minio.deleteQuietly(null);

        verify(minioClient, never()).removeObject(any(RemoveObjectArgs.class));
    }
}
