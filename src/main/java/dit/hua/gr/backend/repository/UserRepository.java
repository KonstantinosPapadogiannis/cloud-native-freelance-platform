//UserRepository.java
package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Integer> {
    Optional<User> findByUsername(String username);
    Optional<User> findByEmail(String email);
    Optional<User> findByEmailIgnoreCase(String email);
    /** Same lookup, with the row write-locked until the transaction ends, to serialise work per account. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE LOWER(u.email) = LOWER(:email)")
    Optional<User> lockByEmailIgnoreCase(@Param("email") String email);
    /** The row write-locked until the transaction ends: sign-in methods of one account change one at a time. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.id = :id")
    Optional<User> lockById(@Param("id") Integer id);
    boolean existsByUsername(String username);
    /**
     * Whether an account other than {@code id} goes by {@code name}, as username or display name, ignoring case.
     * Folds with UPPER like Spring Data's IgnoreCase, so that a final sigma matches a medial one on both sides.
     */
    @Query("SELECT COUNT(u) > 0 FROM User u WHERE u.id <> :id"
            + " AND (UPPER(u.username) = UPPER(:name) OR UPPER(u.displayName) = UPPER(:name))")
    boolean otherAccountNamed(@Param("id") Integer id, @Param("name") String name);
    boolean existsByEmailIgnoreCase(String email);
    List<User> findByRole(Role role);

    @Query("SELECT u FROM User u LEFT JOIN FETCH u.profile ORDER BY u.isVerified ASC")
    List<User> findAll();


    long countByRole(Role role);

    @Query("SELECT COUNT(u) FROM User u WHERE u.isVerified = false")
    long countUnverified();
}
