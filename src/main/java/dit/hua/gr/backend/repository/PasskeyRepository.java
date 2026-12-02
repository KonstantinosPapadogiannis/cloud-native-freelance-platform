package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Passkey;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface PasskeyRepository extends JpaRepository<Passkey, Long> {

    List<Passkey> findByUserIdOrderByCreatedAt(Integer userId);

    Optional<Passkey> findByCredentialId(String credentialId);

    Optional<Passkey> findByIdAndUserId(Long id, Integer userId);

    long countByUserId(Integer userId);

    void deleteByCredentialId(String credentialId);
}
