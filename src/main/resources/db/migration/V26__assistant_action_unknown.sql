-- An approved action whose tool call was cut off ends as UNKNOWN: the change may have happened,
-- so it is neither CONFIRMED nor FAILED. V10 named no constraint, so PostgreSQL called it
-- assistant_action_status_check.
ALTER TABLE assistant_action DROP CONSTRAINT IF EXISTS assistant_action_status_check;
ALTER TABLE assistant_action ADD CONSTRAINT assistant_action_status_check
    CHECK (status IN ('PENDING', 'EXECUTING', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'FAILED', 'UNKNOWN'));
