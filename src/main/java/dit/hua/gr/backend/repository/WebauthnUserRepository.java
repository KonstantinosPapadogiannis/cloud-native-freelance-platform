package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.WebauthnUser;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface WebauthnUserRepository extends JpaRepository<WebauthnUser, Integer> {

    Optional<WebauthnUser> findByHandle(String handle);
}
