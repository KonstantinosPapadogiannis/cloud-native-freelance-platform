package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.MailSummary;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.repository.MailRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/mail")
public class MailController {

    private final MailRepository mailRepository;

    @Autowired
    public MailController(MailRepository mailRepository) {
        this.mailRepository = mailRepository;
    }

    @GetMapping("/all")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<MailSummary>> getAllMails() {
        return ResponseEntity.ok(summaries(mailRepository.findAll()));
    }

    @GetMapping("/sent")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<MailSummary>> getSentMails() {
        return ResponseEntity.ok(summaries(mailRepository.findBySentOrderBySentAtDesc(true)));
    }

    @GetMapping("/failed")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<MailSummary>> getFailedMails() {
        return ResponseEntity.ok(summaries(mailRepository.findBySentOrderBySentAtDesc(false)));
    }

    @GetMapping("/user/{email}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<MailSummary>> getMailsByRecipient(@PathVariable String email) {
        return ResponseEntity.ok(summaries(mailRepository.findByRecipientOrderBySentAtDesc(email)));
    }

    private static List<MailSummary> summaries(List<Mail> mails) {
        return mails.stream().map(MailSummary::from).toList();
    }
}
