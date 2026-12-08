-- The reply an admin writes for the person who filed a report. It is the only admin text the reporter ever
-- sees; admin_response stays an internal note and is never copied here.
--   reporter_reply             the text; once written it can be corrected, never removed
--   reporter_reply_at          when the first non-blank reply was written; fixed from then on
--   reporter_reply_updated_at  when the text was last corrected; null until the first correction
ALTER TABLE reports
    ADD COLUMN reporter_reply varchar(2000),
    ADD COLUMN reporter_reply_at timestamp(6),
    ADD COLUMN reporter_reply_updated_at timestamp(6);

ALTER TABLE reports ADD CONSTRAINT reports_reporter_reply_consistent CHECK (
    (reporter_reply IS NULL AND reporter_reply_at IS NULL AND reporter_reply_updated_at IS NULL)
    OR (reporter_reply IS NOT NULL
        AND btrim(reporter_reply) <> ''
        AND reporter_reply_at IS NOT NULL
        AND (reporter_reply_updated_at IS NULL OR reporter_reply_updated_at >= reporter_reply_at)));

-- The first-reply time is evidence of when the reporter was answered, so the database itself refuses to move
-- it, or to take the reply away, whatever code or SQL runs.
CREATE FUNCTION reports_reporter_reply_guard() RETURNS trigger AS $$
BEGIN
    IF OLD.reporter_reply_at IS NOT NULL THEN
        IF NEW.reporter_reply_at IS DISTINCT FROM OLD.reporter_reply_at THEN
            RAISE EXCEPTION 'reports.reporter_reply_at is immutable once set (report %)', OLD.id
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.reporter_reply IS NULL THEN
            RAISE EXCEPTION 'reports.reporter_reply cannot be removed once written (report %)', OLD.id
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reports_reporter_reply_guard
    BEFORE UPDATE ON reports
    FOR EACH ROW EXECUTE FUNCTION reports_reporter_reply_guard();
