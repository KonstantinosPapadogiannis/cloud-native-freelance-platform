package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Repository;

import java.util.Optional;



@Repository
public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {
    Optional<ChatMessage> findFirstByProjectOrderByTimestampDescIdDesc(Project project);

    Page<ChatMessage> findByProject(Project project, Pageable pageable);
} 