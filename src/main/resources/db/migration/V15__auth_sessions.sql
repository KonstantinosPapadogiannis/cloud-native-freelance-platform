-- One row per sign-in. A JWT names its row in the sid claim and stops working once the row is revoked,
-- expired or idle for longer than app.session.idle-timeout.
CREATE TABLE auth_sessions (
    id               UUID        PRIMARY KEY,
    user_id          INTEGER     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    method           VARCHAR(16) NOT NULL
        CONSTRAINT auth_sessions_method_check CHECK (method IN ('PASSWORD', 'GOOGLE', 'GITHUB', 'MICROSOFT', 'PASSKEY')),
    created_at       TIMESTAMPTZ NOT NULL,
    last_activity_at TIMESTAMPTZ NOT NULL,
    expires_at       TIMESTAMPTZ NOT NULL,
    revoked_at       TIMESTAMPTZ
);

CREATE INDEX idx_auth_sessions_user ON auth_sessions (user_id);
CREATE INDEX idx_auth_sessions_expires ON auth_sessions (expires_at);
