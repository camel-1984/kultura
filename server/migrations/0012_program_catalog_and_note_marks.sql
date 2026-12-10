ALTER TABLE program_templates ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1));
ALTER TABLE program_template_days ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1));
UPDATE program_templates SET hidden=1
WHERE id IN ('full-body','upper-lower') AND NOT EXISTS (SELECT 1 FROM programs WHERE programs.id=program_templates.id);
ALTER TABLE workouts ADD COLUMN "noteMarked" INTEGER NOT NULL DEFAULT 0 CHECK("noteMarked" IN (0,1));
ALTER TABLE measurements ADD COLUMN "noteMarked" INTEGER NOT NULL DEFAULT 0 CHECK("noteMarked" IN (0,1));
ALTER TABLE recovery_entries ADD COLUMN "noteMarked" INTEGER NOT NULL DEFAULT 0 CHECK("noteMarked" IN (0,1));
