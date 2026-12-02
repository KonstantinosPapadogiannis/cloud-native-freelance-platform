package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.SessionMethod;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface ExternalIdentityRepository extends JpaRepository<ExternalIdentity, Long> {
    Optional<ExternalIdentity> findByProviderAndSubject(SessionMethod provider, String subject);

    List<ExternalIdentity> findByUserIdOrderByCreatedAt(Integer userId);

    Optional<ExternalIdentity> findByUserIdAndProvider(Integer userId, SessionMethod provider);

    long countByUserId(Integer userId);
}
