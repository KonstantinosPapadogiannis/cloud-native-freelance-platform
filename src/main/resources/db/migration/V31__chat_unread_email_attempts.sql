-- Failed sends of the unread-email job for this message; the job gives up after a few.
ALTER TABLE chat_messages ADD COLUMN email_attempts INTEGER NOT NULL DEFAULT 0;
