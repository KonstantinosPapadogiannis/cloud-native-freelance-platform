-- email_handled_at: the unread-email job has dealt with the message. email_sent: an email went out for it.
-- Messages from before this migration count as dealt with, so a deploy emails nobody about them.
ALTER TABLE chat_messages ADD COLUMN email_handled_at TIMESTAMP;
ALTER TABLE chat_messages ADD COLUMN email_sent BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE chat_messages SET email_handled_at = now();
CREATE INDEX idx_chat_messages_unread_email ON chat_messages (timestamp)
    WHERE email_handled_at IS NULL AND read_at IS NULL;

ALTER TABLE users ADD COLUMN chat_email_enabled BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE mails DROP CONSTRAINT IF EXISTS mails_mail_type_check;
ALTER TABLE mails ADD CONSTRAINT mails_mail_type_check CHECK (mail_type IN
    ('VERIFICATION', 'PASSWORD_RESET', 'PROJECT_NOTIFICATION', 'APPLICATION_NOTIFICATION', 'SECURITY_NOTIFICATION',
     'CHAT_UNREAD'));
