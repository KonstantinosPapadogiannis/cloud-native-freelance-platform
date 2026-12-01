-- Admin responses may be up to 2000 characters, the same as the reason they answer (was varchar(255)).
ALTER TABLE IF EXISTS reports ALTER COLUMN admin_response TYPE varchar(2000);
