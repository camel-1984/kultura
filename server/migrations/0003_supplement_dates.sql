ALTER TABLE recovery_habits
  ADD COLUMN start date,
  ADD COLUMN "end" date,
  ADD CHECK ("end" >= start);

UPDATE recovery_habits h
SET start = first_check.date
FROM (
  SELECT owner, habit, min(date) AS date
  FROM recovery_checks
  GROUP BY owner, habit
) first_check
WHERE h.kind = 'supplement' AND h.owner = first_check.owner AND h.id = first_check.habit;
