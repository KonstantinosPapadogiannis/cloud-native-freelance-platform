-- Passkeys. Only adds tables; no existing table or row changes.

-- The random identifier an account is known by on authenticators. It never reveals the username or the user id.
CREATE TABLE webauthn_users (
    user_id INTEGER      PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    handle  VARCHAR(128) NOT NULL,
    CONSTRAINT webauthn_users_handle_key UNIQUE (handle)
);

-- Byte identifiers are stored as base64url text.
CREATE TABLE webauthn_credentials (
    id                      BIGSERIAL PRIMARY KEY,
    user_id                 INTEGER       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    credential_id           VARCHAR(1400) NOT NULL,
    public_key              BYTEA         NOT NULL,
    signature_count         BIGINT        NOT NULL,
    uv_initialized          BOOLEAN       NOT NULL,
    transports              VARCHAR(128)  NOT NULL,
    backup_eligible         BOOLEAN       NOT NULL,
    backup_state            BOOLEAN       NOT NULL,
    attestation_object      BYTEA,
    attestation_client_data BYTEA,
    label                   VARCHAR(60)   NOT NULL,
    created_at              TIMESTAMPTZ   NOT NULL,
    last_used_at            TIMESTAMPTZ,
    CONSTRAINT webauthn_credentials_credential_key UNIQUE (credential_id)
);

CREATE INDEX idx_webauthn_credentials_user ON webauthn_credentials (user_id);

-- A ceremony that has not finished yet. Single use; only the hash of the browser's ticket is stored.
-- user_id, session_id and token_version are set for registrations, which belong to a signed-in user.
CREATE TABLE webauthn_challenges (
    id            CHAR(64)     PRIMARY KEY,
    purpose       VARCHAR(16)  NOT NULL
        CONSTRAINT webauthn_challenges_purpose_check CHECK (purpose IN ('REGISTRATION', 'SIGN_IN')),
    challenge     VARCHAR(128) NOT NULL,
    user_id       INTEGER      REFERENCES users (id) ON DELETE CASCADE,
    session_id    UUID,
    token_version INTEGER,
    expires_at    TIMESTAMPTZ  NOT NULL
);

CREATE INDEX idx_webauthn_challenges_expires ON webauthn_challenges (expires_at);
