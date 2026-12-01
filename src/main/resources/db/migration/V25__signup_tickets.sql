-- Lets the page shown after a password sign-up learn about the approval and sign the person in, without the
-- browser keeping their password. Only the SHA-256 of the ticket is stored.
CREATE TABLE signup_tickets (
    id         BIGSERIAL PRIMARY KEY,
    user_id    INTEGER     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash CHAR(64)    NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_signup_tickets_expires ON signup_tickets (expires_at);
