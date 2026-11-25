-- Cover letters may be up to 2000 characters; the Hibernate default was varchar(255).
ALTER TABLE IF EXISTS applications ALTER COLUMN cover_letter TYPE text;
