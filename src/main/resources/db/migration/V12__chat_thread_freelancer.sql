-- A conversation is identified by (project, freelancer), so the client can chat with applicants before hiring.
ALTER TABLE chat_messages ADD COLUMN freelancer_id INTEGER;

UPDATE chat_messages m SET freelancer_id = p.freelancer_id FROM projects p WHERE p.id = m.project_id;

-- A message on a project with nobody assigned belongs to no conversation; the application never showed it.
DELETE FROM chat_messages WHERE freelancer_id IS NULL;

ALTER TABLE chat_messages ALTER COLUMN freelancer_id SET NOT NULL;
ALTER TABLE chat_messages
    ADD CONSTRAINT fk_chat_messages_freelancer FOREIGN KEY (freelancer_id) REFERENCES users (id);

CREATE INDEX idx_chat_messages_thread ON chat_messages (project_id, freelancer_id, timestamp, id);
