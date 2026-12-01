package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ClientProfileDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.text.Normalizer;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** A client's own name and profile photo. Every method acts on the caller's data only. */
@Service
public class ClientProfileService {

    // format characters such as zero-width spaces, and runs of any kind of space
    private static final Pattern INVISIBLE = Pattern.compile("\\p{Cf}+");
    private static final Pattern SPACES = Pattern.compile("[\\p{Z}\\s]+");

    private final UserRepository users;
    private final FreelancerProfileRepository profiles;
    private final MinioService minio;

    public ClientProfileService(UserRepository users, FreelancerProfileRepository profiles, MinioService minio) {
        this.users = users;
        this.profiles = profiles;
        this.minio = minio;
    }

    public ClientProfileDTO get(User user) {
        return toDto(user);
    }

    @Transactional
    public ClientProfileDTO setDisplayName(User user, String name) {
        String trimmed = canonical(name);
        if (!trimmed.isEmpty() && !trimmed.equalsIgnoreCase(user.getUsername()) && namedElsewhere(user, trimmed)) {
            // the name appears on projects and in chat, so it must not pass for another account
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.DISPLAY_NAME_TAKEN, "Another account uses this name");
        }
        user.setDisplayName(trimmed.isEmpty() ? null : trimmed);
        users.save(user);
        return toDto(user);
    }

    /** The name as it is stored and compared: NFKC, no invisible characters, one plain space between words. */
    private static String canonical(String name) {
        if (name == null) {
            return "";
        }
        String folded = Normalizer.normalize(name, Normalizer.Form.NFKC);
        folded = INVISIBLE.matcher(folded).replaceAll("");
        return SPACES.matcher(folded).replaceAll(" ").strip();
    }

    private boolean namedElsewhere(User user, String name) {
        return users.otherAccountNamed(user.getId(), name)
                || profiles.existsByDisplayNameIgnoreCaseAndUserIdNot(name, user.getId());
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
