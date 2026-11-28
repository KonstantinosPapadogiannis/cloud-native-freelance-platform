-- The one conversation of the project a report concerns, fixed when the report is filed; null when there is none.
ALTER TABLE reports ADD COLUMN chat_freelancer_id INTEGER;

-- A freelancer's report concerns their own conversation; the client's, the reported freelancer's or the assignee's.
UPDATE reports r
SET chat_freelancer_id = CASE
        WHEN r.reporter_id IS DISTINCT FROM p.client_id THEN r.reporter_id
        ELSE COALESCE(r.reported_user_id, p.freelancer_id)
    END
FROM projects p
WHERE p.id = r.project_id;

ALTER TABLE reports
    ADD CONSTRAINT fk_reports_chat_freelancer FOREIGN KEY (chat_freelancer_id) REFERENCES users (id);
