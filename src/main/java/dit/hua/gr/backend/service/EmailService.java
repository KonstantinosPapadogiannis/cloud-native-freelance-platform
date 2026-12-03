package dit.hua.gr.backend.service;

import dit.hua.gr.backend.config.MailSettings;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.repository.MailRepository;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Service
public class EmailService {
    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    private final JavaMailSender mailSender;
    private final MailRepository mailRepository;

    private final MailSettings settings;

    @Autowired
    public EmailService(JavaMailSender mailSender, MailRepository mailRepository, MailSettings settings) {
        this.mailSender = mailSender;
        this.mailRepository = mailRepository;
        this.settings = settings;
    }

    public void sendVerificationEmail(String to, String username) {
        EmailTemplates.Email email = EmailTemplates.verification(username, settings.link("/login"));

        Mail mail = new Mail(to, email.subject(), email.body(), MailType.VERIFICATION);

        try {
            SimpleMailMessage message = new SimpleMailMessage();
            message.setFrom(settings.from());
            message.setTo(to);
            message.setSubject(email.subject());
            message.setText(email.body());

            mailSender.send(message);
            mail.setSent(true);
        } catch (Exception e) {
            mail.setSent(false);
            log.warn("Failed to send email: {}", e.getMessage());
        }

        mailRepository.save(mail);
    }

    /** The user can no longer sign in to read the in-app notification, so the reason also goes by email. */
    public void sendRevocationEmail(String to, String username, String reason) {
        EmailTemplates.Email email = EmailTemplates.revocation(username, reason, settings.contactEmail());

        Mail mail = new Mail(to, email.subject(), email.body(), MailType.VERIFICATION);
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(settings.from());
        message.setTo(to);
        message.setSubject(email.subject());
        message.setText(email.body());
        try {
            mailSender.send(message);
            mail.setSent(true);
        } catch (Exception e) {
            mail.setSent(false);
            log.warn("Failed to send revocation email: {}", e.getClass().getSimpleName());
        }
        mailRepository.save(mail);
    }

    public void sendPasswordResetEmail(String to, String username, String resetToken) {
        String resetUrl =
                settings.link("/reset-password?token=" + URLEncoder.encode(resetToken, StandardCharsets.UTF_8));
        EmailTemplates.Email email = EmailTemplates.passwordReset(username, resetUrl);

        // The stored copy outlives the token, so it never holds the working link.
        Mail mail = new Mail(
                to,
                email.subject(),
                email.body().replace(resetUrl, "[ο σύνδεσμος δεν αποθηκεύεται]"),
                MailType.PASSWORD_RESET);

        try {
            SimpleMailMessage message = new SimpleMailMessage();
            message.setFrom(settings.from());
            message.setTo(to);
            message.setSubject(email.subject());
            message.setText(email.body());

            mailSender.send(message);
            mail.setSent(true);
        } catch (Exception e) {
            mail.setSent(false);
            // Only the class: the message of a mail exception can quote the body, and with it the link.
            log.warn("Failed to send password reset email: {}", e.getClass().getSimpleName());
        }

        mailRepository.save(mail);
    }

    /** Returns whether the email went out, so that the job can try again. */
    public boolean sendUnreadMessageEmail(
            String to, String username, String senderName, String projectTitle, String path) {
        EmailTemplates.Email email =
                EmailTemplates.unreadMessage(username, senderName, projectTitle, settings.link(path));
        Mail mail = new Mail(to, email.subject(), email.body(), MailType.CHAT_UNREAD);
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(settings.from());
        message.setTo(to);
        message.setSubject(email.subject());
        message.setText(email.body());
        try {
            mailSender.send(message);
            mail.setSent(true);
        } catch (Exception e) {
            mail.setSent(false);
            log.warn("Failed to send unread message email: {}", e.getClass().getSimpleName());
        }
        mailRepository.save(mail);
        return mail.isSent();
    }

    /** Tells a user that their ways of signing in changed. The text holds no secret, so the copy is complete. */
    void sendSecurityNotice(String to, EmailTemplates.Email email) {
        Mail mail = new Mail(to, email.subject(), email.body(), MailType.SECURITY_NOTIFICATION);
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(settings.from());
        message.setTo(to);
        message.setSubject(email.subject());
        message.setText(email.body());
        try {
            mailSender.send(message);
            mail.setSent(true);
        } catch (Exception e) {
            mail.setSent(false);
            log.warn("Failed to send security notice: {}", e.getClass().getSimpleName());
        }
        mailRepository.save(mail);
    }
}
