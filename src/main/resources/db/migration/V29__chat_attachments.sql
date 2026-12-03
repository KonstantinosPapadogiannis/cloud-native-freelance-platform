-- One optional file per chat message. The object lives in the bucket under chat/, never under public/.
ALTER TABLE chat_messages
    ADD COLUMN attachment_key VARCHAR(200),
    ADD COLUMN attachment_name VARCHAR(120),
    ADD COLUMN attachment_type VARCHAR(100),
    ADD COLUMN attachment_size BIGINT;

-- An admin's read behind a report is either a page of messages or one attachment.
ALTER TABLE report_chat_access
    ADD COLUMN message_id BIGINT,
    ALTER COLUMN page DROP NOT NULL;
