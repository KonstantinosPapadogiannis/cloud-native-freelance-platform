-- One account per email address whatever its case. The application already checks this, but two sign-ups at the
-- same moment could both pass the check.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (lower(email));
