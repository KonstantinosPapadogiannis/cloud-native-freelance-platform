-- Which backend instance currently holds a chat socket for which user. Rows are refreshed while the instance
-- lives, so those of a crashed instance expire.
CREATE TABLE chat_presence (
    instance_id VARCHAR(36)  NOT NULL,
    username    VARCHAR(255) NOT NULL,
    seen_at     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    PRIMARY KEY (instance_id, username)
);

CREATE INDEX idx_chat_presence_username ON chat_presence (username);
