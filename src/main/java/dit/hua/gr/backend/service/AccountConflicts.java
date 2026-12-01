package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Locale;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;

/**
 * Saves an account and turns a unique-key violation into the same 409 the up-front checks give. Two requests can both
 * pass those checks; the database then rejects the second.
 */
final class AccountConflicts {

    private AccountConflicts() {
    }

    static User saveOrConflict(UserRepository users, User user) {
        try {
            return users.saveAndFlush(user);
        } catch (DataIntegrityViolationException e) {
            String cause = String.valueOf(e.getMostSpecificCause().getMessage()).toLowerCase(Locale.ROOT);
            if (!cause.contains("unique")) {
                throw e;
            }
            if (cause.contains("email")) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN, "Email is already registered");
            }
            if (cause.contains("username")) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.USERNAME_TAKEN, "Username is already taken");
            }
            throw e;
        }
    }
}
