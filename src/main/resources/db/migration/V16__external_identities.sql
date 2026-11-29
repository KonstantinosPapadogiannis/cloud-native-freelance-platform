-- Sign-in with an external provider. Only adds tables and columns and relaxes constraints; no row changes.

-- Accounts created through a provider have no password.
ALTER TABLE users ALTER COLUMN password DROP NOT NULL;
-- True only when a provider vouched for the address at sign-up.
ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE;

-- A user is recognised by (provider, subject), never by email.
CREATE TABLE external_identities (
    id           BIGSERIAL PRIMARY KEY,
    user_id      INTEGER      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider     VARCHAR(16)  NOT NULL
        CONSTRAINT external_identities_provider_check CHECK (provider IN ('GOOGLE', 'GITHUB', 'MICROSOFT')),
    subject      VARCHAR(255) NOT NULL,
    email        VARCHAR(255),
    created_at   TIMESTAMPTZ  NOT NULL,
    last_used_at TIMESTAMPTZ,
    CONSTRAINT external_identities_subject_key UNIQUE (provider, subject),
    CONSTRAINT external_identities_user_provider_key UNIQUE (user_id, provider)
);

-- A trip to a provider that has not returned yet. user_id is set when the trip links a provider to an account.
CREATE TABLE oauth_requests (
    state_hash    CHAR(64)     PRIMARY KEY,
    browser_hash  CHAR(64)     NOT NULL,
    provider      VARCHAR(16)  NOT NULL,
    code_verifier VARCHAR(128) NOT NULL,
    nonce         VARCHAR(64)  NOT NULL,
    user_id       INTEGER      REFERENCES users (id) ON DELETE CASCADE,
    session_id    UUID,
    token_version INTEGER,
    expires_at    TIMESTAMPTZ  NOT NULL
);

CREATE INDEX idx_oauth_requests_expires ON oauth_requests (expires_at);

-- The one-time code the browser holds after the provider answered. Only its hash is stored.
CREATE TABLE oauth_tickets (
    code_hash      CHAR(64)     PRIMARY KEY,
    kind           VARCHAR(16)  NOT NULL
        CONSTRAINT oauth_tickets_kind_check CHECK (kind IN ('SIGN_IN', 'SIGN_UP', 'SIGN_UP_FORM')),
    provider       VARCHAR(16)  NOT NULL,
    subject        VARCHAR(255) NOT NULL,
    user_id        INTEGER      REFERENCES users (id) ON DELETE CASCADE,
    token_version  INTEGER,
    email          VARCHAR(255),
    email_verified BOOLEAN      NOT NULL,
    expires_at     TIMESTAMPTZ  NOT NULL
);

CREATE INDEX idx_oauth_tickets_expires ON oauth_tickets (expires_at);

ALTER TABLE mails DROP CONSTRAINT IF EXISTS mails_mail_type_check;
ALTER TABLE mails ADD CONSTRAINT mails_mail_type_check CHECK (mail_type IN
    ('VERIFICATION', 'PASSWORD_RESET', 'PROJECT_NOTIFICATION', 'APPLICATION_NOTIFICATION', 'SECURITY_NOTIFICATION'));
