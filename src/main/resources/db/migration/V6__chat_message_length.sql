-- Chat messages may now be up to 2000 characters (was varchar(255)). IF EXISTS keeps fresh databases,
-- where Hibernate already creates the wider column, unaffected.
ALTER TABLE IF EXISTS chat_messages ALTER COLUMN content TYPE varchar(2000);
