-- Optional images: a profile photo on users (used by clients) and a cover image on projects.
-- IF EXISTS keeps fresh databases (where Hibernate has not created the tables yet) unaffected.
ALTER TABLE IF EXISTS users ADD COLUMN IF NOT EXISTS avatar_key varchar(200);
ALTER TABLE IF EXISTS projects ADD COLUMN IF NOT EXISTS image_key varchar(200);
