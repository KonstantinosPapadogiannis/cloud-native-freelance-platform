package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import java.time.LocalDateTime;

/** What an admin sees of a sent email. The text is private to its recipient and never leaves the database. */
public record MailSummary(String recipient, String subject, MailType mailType, LocalDateTime sentAt, boolean sent) {

    public static MailSummary from(Mail mail) {
        return new MailSummary(
                mail.getRecipient(), mail.getSubject(), mail.getMailType(), mail.getSentAt(), mail.isSent());
    }
}
