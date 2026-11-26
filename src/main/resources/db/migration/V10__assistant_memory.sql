-- Assistant memory: conversations, their messages, and the confirm cards that double as the action log.
-- JSON values are stored as text (the H2 test schema has no jsonb).
CREATE TABLE IF NOT EXISTS assistant_conversation (
    id         uuid PRIMARY KEY,
    owner_id   integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title      varchar(120) NOT NULL,
    created_at timestamptz(6) NOT NULL,
    updated_at timestamptz(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assistant_conversation_owner
    ON assistant_conversation (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS assistant_message (
    id              bigserial PRIMARY KEY,
    conversation_id uuid NOT NULL REFERENCES assistant_conversation (id) ON DELETE CASCADE,
    seq             integer NOT NULL,
    kind            varchar(16) NOT NULL CHECK (kind IN ('USER', 'ASSISTANT', 'ACTION_RESULT')),
    content         text NOT NULL DEFAULT '',
    tools           text NOT NULL DEFAULT '[]',
    action_id       uuid,
    created_at      timestamptz(6) NOT NULL,
    UNIQUE (conversation_id, seq)
);

CREATE TABLE IF NOT EXISTS assistant_action (
    id              uuid PRIMARY KEY,
    owner_id        integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    conversation_id uuid REFERENCES assistant_conversation (id) ON DELETE SET NULL,
    message_seq     integer,
    tool            varchar(80) NOT NULL,
    title           varchar(160) NOT NULL,
    params          text NOT NULL,
    display         text NOT NULL,
    tool_use_id     varchar(120),
    status          varchar(12) NOT NULL
        CHECK (status IN ('PENDING', 'EXECUTING', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'FAILED')),
    created_at      timestamptz(6) NOT NULL,
    expires_at      timestamptz(6) NOT NULL,
    decided_at      timestamptz(6),
    result_summary  text,
    result_entities text NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_assistant_action_owner ON assistant_action (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_action_status ON assistant_action (status, expires_at);
