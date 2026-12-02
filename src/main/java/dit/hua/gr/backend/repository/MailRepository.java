package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Mail;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.stereotype.Repository;

@Repository
public interface MailRepository extends JpaRepository<Mail, Long>, JpaSpecificationExecutor<Mail> {
    List<Mail> findByRecipientOrderBySentAtDesc(String recipient);
}
