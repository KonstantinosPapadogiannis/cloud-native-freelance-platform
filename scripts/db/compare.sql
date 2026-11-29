-- State that a dump and restore must preserve, one line per fact. Names are sorted with the "C" collation so that
-- the output is identical under musl and glibc.
SELECT 'database:' || datname, datcollate, datctype FROM pg_database WHERE datname = current_database();

SELECT format('SELECT %L, count(*) FROM public.%I', 'rows:' || tablename, tablename)
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename COLLATE "C"
\gexec

SELECT 'sequence:' || sequencename, coalesce(last_value::text, 'unused')
FROM pg_sequences
WHERE schemaname = 'public'
ORDER BY sequencename COLLATE "C";

SELECT 'large_objects', count(*) FROM pg_largeobject_metadata;
