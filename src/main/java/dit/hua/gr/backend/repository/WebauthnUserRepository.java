package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.WebauthnUser;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface WebauthnUserRepository extends JpaRepository<WebauthnUser, Integer> {

    Optional<WebauthnUser> findByHandle(String handle);
}
