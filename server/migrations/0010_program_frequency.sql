ALTER TABLE program_periods
  DROP CONSTRAINT program_periods_days_check,
  ALTER COLUMN days TYPE text USING days::text;
