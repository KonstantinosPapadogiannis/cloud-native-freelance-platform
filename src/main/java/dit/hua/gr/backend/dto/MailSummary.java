package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import java.time.Instant;
import java.time.ZoneId;

/** What an admin sees of a sent email. The text is private to its recipient and never leaves the database. */
public record MailSummary(Long id, String recipient, String subject, MailType mailType, Instant sentAt, boolean sent) {

    public static MailSummary from(Mail mail) {
        // sentAt is stored as the wall time of the JVM that wrote it, so it is read back in that same zone.
        Instant sentAt = mail.getSentAt().atZone(ZoneId.systemDefault()).toInstant();
        return new MailSummary(
                mail.getId(), mail.getRecipient(), mail.getSubject(), mail.getMailType(), sentAt, mail.isSent());
    }
}
