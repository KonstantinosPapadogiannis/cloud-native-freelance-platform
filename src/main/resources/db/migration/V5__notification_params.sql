-- Notifications now store a type plus JSON params; display text is built by the client.
-- The old message column (varchar(255) NOT NULL, created by Hibernate) stays for legacy rows but is no longer written.
-- IF EXISTS keeps fresh databases (where Hibernate has not created the table yet) unaffected.
ALTER TABLE IF EXISTS notifications ADD COLUMN IF NOT EXISTS params text;
ALTER TABLE IF EXISTS notifications ALTER COLUMN message DROP NOT NULL;
