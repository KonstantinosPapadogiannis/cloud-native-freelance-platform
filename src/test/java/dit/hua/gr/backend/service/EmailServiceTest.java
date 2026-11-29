package dit.hua.gr.backend.service;

import dit.hua.gr.backend.config.MailSettings;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.repository.MailRepository;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.BeforeEach;
import org.slf4j.LoggerFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Captor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class EmailServiceTest {

    @Mock
    private JavaMailSender mailSender;

    @Mock
    private MailRepository mailRepository;

    private EmailService emailService;

    @Captor
    private ArgumentCaptor<SimpleMailMessage> messageCaptor;

    @Captor
    private ArgumentCaptor<Mail> mailCaptor;

    private String testEmail;
    private String testUsername;

    @BeforeEach
    void setUp() {
        testEmail = "test@example.com";
        testUsername = "testuser";
        emailService = new EmailService(mailSender, mailRepository,
                new MailSettings("http://mail.test/", "ErgoHub <no-reply@mail.test>", "appeals@mail.test"));
    }

    @Test
    void sendVerificationEmail_ShouldSendEmailAndSaveMail() {
        // Arrange
        doNothing().when(mailSender).send(any(SimpleMailMessage.class));
        when(mailRepository.save(any(Mail.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // Act
        emailService.sendVerificationEmail(testEmail, testUsername);

        // Assert
        verify(mailSender).send(messageCaptor.capture());
        verify(mailRepository).save(mailCaptor.capture());

        SimpleMailMessage capturedMessage = messageCaptor.getValue();
        assertEquals("ErgoHub <no-reply@mail.test>", capturedMessage.getFrom());
        assertEquals(testEmail, capturedMessage.getTo()[0]);
        assertEquals("Ο λογαριασμός σου στο ErgoHub εγκρίθηκε", capturedMessage.getSubject());
        assertTrue(capturedMessage.getText().contains("Γεια σου, " + testUsername + "!"));
        assertTrue(capturedMessage.getText().contains("ενέκρινε τον λογαριασμό σου"));
        assertTrue(capturedMessage.getText().contains("http://mail.test/login"));

        Mail capturedMail = mailCaptor.getValue();
        assertEquals(testEmail, capturedMail.getRecipient());
        assertEquals("Ο λογαριασμός σου στο ErgoHub εγκρίθηκε", capturedMail.getSubject());
        assertTrue(capturedMail.getContent().contains("Γεια σου, " + testUsername + "!"));
        assertTrue(capturedMail.getContent().contains("ενέκρινε τον λογαριασμό σου"));
        assertTrue(capturedMail.getContent().contains("http://mail.test/login"));
        assertEquals(MailType.VERIFICATION, capturedMail.getMailType());
        assertTrue(capturedMail.isSent());
    }

    @Test
    void sendVerificationEmail_WhenExceptionOccurs_ShouldSaveMailWithSentFalse() {
        // Arrange
        doThrow(new RuntimeException("Mail server error")).when(mailSender).send(any(SimpleMailMessage.class));
        when(mailRepository.save(any(Mail.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // Act
        emailService.sendVerificationEmail(testEmail, testUsername);

        // Assert
        verify(mailSender).send(any(SimpleMailMessage.class));
        verify(mailRepository).save(mailCaptor.capture());

        Mail capturedMail = mailCaptor.getValue();
        assertEquals(testEmail, capturedMail.getRecipient());
        assertEquals("Ο λογαριασμός σου στο ErgoHub εγκρίθηκε", capturedMail.getSubject());
        assertEquals(MailType.VERIFICATION, capturedMail.getMailType());
        assertFalse(capturedMail.isSent());
    }

    @Test
    void revocationEmailCarriesTheReasonAndTheAppeal() {
        emailService.sendRevocationEmail(testEmail, testUsername, "Ψευδή στοιχεία στο προφίλ");

        verify(mailSender).send(messageCaptor.capture());
        verify(mailRepository).save(mailCaptor.capture());
        SimpleMailMessage message = messageCaptor.getValue();
        assertEquals(testEmail, message.getTo()[0]);
        assertEquals("Η έγκριση του λογαριασμού σου στο ErgoHub ανακλήθηκε", message.getSubject());
        assertTrue(message.getText().contains("Γεια σου, " + testUsername + "!"));
        assertTrue(message.getText().contains("Ψευδή στοιχεία στο προφίλ"));
        assertTrue(message.getText().contains("14 ημέρες από την ενημέρωση"));
        assertTrue(message.getText().contains("appeals@mail.test"));

        Mail stored = mailCaptor.getValue();
        assertEquals(message.getText(), stored.getContent());
        assertEquals(MailType.VERIFICATION, stored.getMailType());
        assertTrue(stored.isSent());
    }

    @Test
    void revocationEmailFailureIsRecordedNotThrown() {
        doThrow(new RuntimeException("Mail server error")).when(mailSender).send(any(SimpleMailMessage.class));

        emailService.sendRevocationEmail(testEmail, testUsername, "Λόγος");

        verify(mailRepository).save(mailCaptor.capture());
        assertFalse(mailCaptor.getValue().isSent());
    }

    @Test
    void createMail_ShouldSaveAndReturnMail() {
        // Arrange
        String subject = "Test Subject";
        String content = "Test Content";
        MailType mailType = MailType.PROJECT_NOTIFICATION;

        Mail mail = new Mail(testEmail, subject, content, mailType);
        when(mailRepository.save(any(Mail.class))).thenReturn(mail);

        // Act
        Mail result = emailService.createMail(testEmail, subject, content, mailType);

        // Assert
        assertNotNull(result);
        assertEquals(testEmail, result.getRecipient());
        assertEquals(subject, result.getSubject());
        assertEquals(content, result.getContent());
        assertEquals(mailType, result.getMailType());
        verify(mailRepository).save(any(Mail.class));
    }

    @Test
    void sendPasswordResetEmail_ShouldSendEmailAndSaveMail() {
        // Arrange
        String resetToken = "test-reset-token";
        doNothing().when(mailSender).send(any(SimpleMailMessage.class));
        when(mailRepository.save(any(Mail.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // Act
        emailService.sendPasswordResetEmail(testEmail, testUsername, resetToken);

        // Assert
        verify(mailSender).send(messageCaptor.capture());
        verify(mailRepository).save(mailCaptor.capture());

        SimpleMailMessage capturedMessage = messageCaptor.getValue();
        assertEquals("ErgoHub <no-reply@mail.test>", capturedMessage.getFrom());
        assertEquals(testEmail, capturedMessage.getTo()[0]);
        assertEquals("Επαναφορά κωδικού στο ErgoHub", capturedMessage.getSubject());
        assertTrue(capturedMessage.getText().contains("Γεια σου, " + testUsername + "!"));
        assertTrue(capturedMessage.getText().contains("30 λεπτά"));
        assertTrue(capturedMessage.getText().contains("http://mail.test/reset-password?token=test-reset-token"));

        Mail capturedMail = mailCaptor.getValue();
        assertEquals(testEmail, capturedMail.getRecipient());
        assertEquals("Επαναφορά κωδικού στο ErgoHub", capturedMail.getSubject());
        assertTrue(capturedMail.getContent().contains("Γεια σου, " + testUsername + "!"));
        assertTrue(capturedMail.getContent().contains("30 λεπτά"));
        assertFalse(capturedMail.getContent().contains("test-reset-token"));
        assertEquals(MailType.PASSWORD_RESET, capturedMail.getMailType());
        assertTrue(capturedMail.isSent());
    }

    @Test
    void sendPasswordResetEmail_WhenExceptionOccurs_ShouldSaveMailWithSentFalse() {
        // Arrange
        String resetToken = "test-reset-token";
        doThrow(new RuntimeException("Mail server error")).when(mailSender).send(any(SimpleMailMessage.class));
        when(mailRepository.save(any(Mail.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // Act
        emailService.sendPasswordResetEmail(testEmail, testUsername, resetToken);

        // Assert
        verify(mailSender).send(any(SimpleMailMessage.class));
        verify(mailRepository).save(mailCaptor.capture());

        Mail capturedMail = mailCaptor.getValue();
        assertEquals(testEmail, capturedMail.getRecipient());
        assertEquals("Επαναφορά κωδικού στο ErgoHub", capturedMail.getSubject());
        assertEquals(MailType.PASSWORD_RESET, capturedMail.getMailType());
        assertFalse(capturedMail.isSent());
    }

    @Test
    void resetTokenIsUrlEncoded() {
        emailService.sendPasswordResetEmail(testEmail, testUsername, "a+b/c=");

        verify(mailSender).send(messageCaptor.capture());
        assertTrue(messageCaptor.getValue().getText().contains("?token=a%2Bb%2Fc%3D"));
    }

    @Test
    void passwordResetMailRowOmitsTheLink() {
        when(mailRepository.save(any(Mail.class))).thenAnswer(invocation -> invocation.getArgument(0));

        emailService.sendPasswordResetEmail(testEmail, testUsername, "SECRET-TOKEN-123");

        verify(mailRepository).save(mailCaptor.capture());
        String stored = mailCaptor.getValue().getContent();
        assertFalse(stored.contains("SECRET-TOKEN-123"));
        assertFalse(stored.contains("/reset-password"));
        assertTrue(stored.contains("[ο σύνδεσμος δεν αποθηκεύεται]"));
    }

    @Test
    void passwordResetMessageStillCarriesTheLink() {
        emailService.sendPasswordResetEmail(testEmail, testUsername, "SECRET-TOKEN-123");

        verify(mailSender).send(messageCaptor.capture());
        assertTrue(messageCaptor.getValue().getText().contains("SECRET-TOKEN-123"));
    }

    @Test
    void failureLogDoesNotCarryTheToken() {
        Logger logger = (Logger) LoggerFactory.getLogger(EmailService.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            doThrow(new RuntimeException("rejected body with SECRET-TOKEN-123"))
                    .when(mailSender).send(any(SimpleMailMessage.class));

            emailService.sendPasswordResetEmail(testEmail, testUsername, "SECRET-TOKEN-123");

            assertFalse(appender.list.isEmpty());
            for (ILoggingEvent event : appender.list) {
                assertFalse(event.getFormattedMessage().contains("SECRET-TOKEN-123"));
                assertNull(event.getThrowableProxy());
            }
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    void sendSimpleEmail_ShouldSendEmail() {
        // Arrange
        String subject = "Test Subject";
        String content = "Test Content";
        doNothing().when(mailSender).send(any(SimpleMailMessage.class));

        // Act
        emailService.sendSimpleEmail(testEmail, subject, content);

        // Assert
        verify(mailSender).send(messageCaptor.capture());

        SimpleMailMessage capturedMessage = messageCaptor.getValue();
        assertEquals("ErgoHub <no-reply@mail.test>", capturedMessage.getFrom());
        assertEquals(testEmail, capturedMessage.getTo()[0]);
        assertEquals(subject, capturedMessage.getSubject());
        assertEquals(content, capturedMessage.getText());
    }

    @Test
    void sendSimpleEmail_WhenExceptionOccurs_ShouldPropagateException() {
        // Arrange
        String subject = "Test Subject";
        String content = "Test Content";
        doThrow(new RuntimeException("Mail server error")).when(mailSender).send(any(SimpleMailMessage.class));

        // Act & Assert
        Exception exception = assertThrows(RuntimeException.class, () -> {
            emailService.sendSimpleEmail(testEmail, subject, content);
        });

        assertEquals("Mail server error", exception.getMessage());
        verify(mailSender).send(any(SimpleMailMessage.class));
    }
} 