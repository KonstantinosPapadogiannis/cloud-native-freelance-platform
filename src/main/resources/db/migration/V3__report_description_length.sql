-- Report reasons may now be up to 2000 characters (was varchar(255)). IF EXISTS keeps fresh databases,
-- where Hibernate already creates the wider column, unaffected.
ALTER TABLE IF EXISTS reports ALTER COLUMN description TYPE varchar(2000);
