package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public interface UserRepository extends JpaRepository<User, Integer> {
    Optional<User> findByUsername(String username);

    /** One column only, so a concurrent change to the account is not overwritten with an older copy. */
    @Transactional
    @Modifying
    @Query("UPDATE User u SET u.chatEmailEnabled = :enabled WHERE u.id = :id")
    void setChatEmailEnabled(@Param("id") Integer id, @Param("enabled") boolean enabled);
    /** Same lookup, with the row write-locked until the transaction ends, to serialise work per account. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE LOWER(u.email) = LOWER(:email)")
    Optional<User> lockByEmailIgnoreCase(@Param("email") String email);
    /** The row write-locked until the transaction ends: sign-in methods of one account change one at a time. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.id = :id")
    Optional<User> lockById(@Param("id") Integer id);

    /** Whether any account goes by a name with this key, as username or display name. */
    @Query("SELECT COUNT(u) > 0 FROM User u WHERE u.usernameKey = :key OR u.displayNameKey = :key")
    boolean anyAccountNamed(@Param("key") String key);

    /** Whether an account other than {@code id} goes by a name with this key, as username or display name. */
    @Query("SELECT COUNT(u) > 0 FROM User u WHERE u.id <> :id"
            + " AND (u.usernameKey = :key OR u.displayNameKey = :key)")
    boolean otherAccountNamed(@Param("id") Integer id, @Param("key") String key);

    boolean existsByEmailIgnoreCase(String email);

    List<User> findByRole(Role role);

    @Query("SELECT u FROM User u LEFT JOIN FETCH u.profile ORDER BY u.isVerified ASC")
    List<User> findAll();

    long countByRole(Role role);

    @Query("SELECT COUNT(u) FROM User u WHERE u.isVerified = false")
    long countUnverified();
}
