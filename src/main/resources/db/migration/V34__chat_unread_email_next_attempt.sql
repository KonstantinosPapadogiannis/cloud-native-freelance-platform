-- email_next_attempt_at: the unread-email job leaves the conversation of this message alone until then. While an
-- email is being sent it is when that attempt expires, after a failure it is when to try again.
ALTER TABLE chat_messages ADD COLUMN email_next_attempt_at TIMESTAMP;
