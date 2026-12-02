package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ClientProfileDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** A client's own name and profile photo. Every method acts on the caller's data only. */
@Service
public class ClientProfileService {

    private final UserRepository users;
    private final DisplayNames names;
    private final MinioService minio;

    public ClientProfileService(UserRepository users, DisplayNames names, MinioService minio) {
        this.users = users;
        this.names = names;
        this.minio = minio;
    }

    public ClientProfileDTO get(User user) {
        return toDto(user);
    }

    @Transactional
    public ClientProfileDTO setDisplayName(User user, String name) {
        String trimmed = DisplayNames.canonical(name);
        if (!trimmed.isEmpty()
                && !trimmed.equalsIgnoreCase(user.getUsername())
                && names.takenByOther(user.getId(), trimmed)) {
            // The name appears on projects and in chat, so it must not pass for another account.
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.DISPLAY_NAME_TAKEN, "Another account uses this name");
        }
        user.setDisplayName(trimmed.isEmpty() ? null : trimmed);
        users.save(user);
        return toDto(user);
    }

    @Transactional
    public ClientProfileDTO setAvatar(User user, MultipartFile file) {
        String old = user.getAvatarKey();
        user.setAvatarKey(minio.uploadPublicImage(file));
        users.save(user);
        deleteQuietly(old);
        return toDto(user);
    }

    @Transactional
    public ClientProfileDTO removeAvatar(User user) {
        String old = user.getAvatarKey();
        user.setAvatarKey(null);
        users.save(user);
        deleteQuietly(old);
        return toDto(user);
    }

    private static ClientProfileDTO toDto(User u) {
        return new ClientProfileDTO(
                u.getUsername(), u.getEmail(), ProfileMapper.avatarUrl(u.getAvatarKey()), u.getDisplayName());
    }

    private void deleteQuietly(String key) {
        if (key != null) {
            try {
                minio.deleteFile(key);
            } catch (RuntimeException ignored) {
                // An orphaned object is harmless; the database row is the source of truth.
            }
        }
    }
}
