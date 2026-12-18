ALTER TABLE programs ADD COLUMN name text;
UPDATE programs p SET name=t.name FROM program_templates t WHERE p.id=t.id;
ALTER TABLE programs ALTER COLUMN name SET NOT NULL;
ALTER TABLE programs DROP CONSTRAINT programs_id_fkey;
ALTER TABLE program_days ADD COLUMN name text;
UPDATE program_days d SET name=t.name FROM program_template_days t WHERE d.id=t.id AND d."programId"=t."programId";
ALTER TABLE program_days ALTER COLUMN name SET NOT NULL;
ALTER TABLE program_days DROP CONSTRAINT "program_days_programId_id_fkey";
