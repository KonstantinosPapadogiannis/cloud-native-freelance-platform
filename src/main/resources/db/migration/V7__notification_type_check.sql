-- Hibernate (ddl-auto=update) created a CHECK constraint from the enum values known
-- at the time. New NotificationType values violate it, so drop it. The enum is
-- validated by the application, and update never re-adds a constraint to an existing table.
ALTER TABLE IF EXISTS notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
