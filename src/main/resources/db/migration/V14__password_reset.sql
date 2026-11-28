-- Password reset links: only the SHA-256 of the token is stored, never the token itself.
CREATE TABLE password_reset_tokens (
    id         BIGSERIAL PRIMARY KEY,
    user_id    INTEGER     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash CHAR(64)    NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_password_reset_tokens_user ON password_reset_tokens (user_id);

-- Bumped on every successful reset; a JWT carries the value it was issued with and stops working when it differs.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
