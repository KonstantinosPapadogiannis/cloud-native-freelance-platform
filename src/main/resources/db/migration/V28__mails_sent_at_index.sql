-- The admin email history pages newest first; id breaks ties between mails sent in the same instant.
CREATE INDEX IF NOT EXISTS idx_mails_sent_at ON mails (sent_at DESC, id DESC);
