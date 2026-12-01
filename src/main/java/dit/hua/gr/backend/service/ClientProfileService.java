package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ClientProfileDTO;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** A client's own name and profile photo. Every method acts on the caller's data only. */
@Service
public class ClientProfileService {

    private final UserRepository users;
    private final MinioService minio;

    public ClientProfileService(UserRepository users, MinioService minio) {
        this.users = users;
        this.minio = minio;
    }

    public ClientProfileDTO get(User user) {
        return toDto(user);
    }

    @Transactional
    public ClientProfileDTO setDisplayName(User user, String name) {
        String trimmed = name == null ? "" : name.trim();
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
        return new ClientProfileDTO(u.getUsername(), u.getEmail(), ProfileMapper.avatarUrl(u.getAvatarKey()),
                u.getDisplayName());
    }

    private void deleteQuietly(String key) {
        if (key != null) {
            try {
                minio.deleteFile(key);
            } catch (RuntimeException ignored) {
                // an orphaned object is harmless; the database row is the source of truth
            }
        }
    }
}
