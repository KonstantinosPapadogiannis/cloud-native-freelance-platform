-- One row for every admin read of the conversation behind a report. The username is copied so the trace still
-- names the admin after the account is deleted.
CREATE TABLE report_chat_access (
    id BIGSERIAL PRIMARY KEY,
    report_id INTEGER NOT NULL REFERENCES reports (id) ON DELETE CASCADE,
    admin_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
    admin_username TEXT NOT NULL,
    page INT NOT NULL,
    accessed_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_report_chat_access_report ON report_chat_access (report_id);
