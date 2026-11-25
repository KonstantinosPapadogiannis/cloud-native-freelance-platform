-- Project descriptions were varchar(255); long briefs must fit. IF EXISTS keeps fresh databases
-- (where Hibernate has not created the table yet, or already created it as text) unaffected.
ALTER TABLE IF EXISTS projects ALTER COLUMN description TYPE text;
