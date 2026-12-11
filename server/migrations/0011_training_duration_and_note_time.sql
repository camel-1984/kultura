ALTER TABLE program_periods
  DROP CONSTRAINT program_periods_minutes_check,
  ALTER COLUMN minutes TYPE text USING minutes::text;
ALTER TABLE workouts ADD COLUMN "noteCreatedAt" text;
ALTER TABLE measurements ADD COLUMN "noteCreatedAt" text;
ALTER TABLE recovery_entries ADD COLUMN "noteCreatedAt" text;
