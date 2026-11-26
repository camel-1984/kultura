ALTER TABLE measurements ADD COLUMN note text NOT NULL DEFAULT '' CHECK (length(note) <= 4000);
ALTER TABLE recovery_entries ADD COLUMN steps integer CHECK (steps BETWEEN 0 AND 200000);
ALTER TABLE nutrition_stages ADD COLUMN "weeklyRate" double precision CHECK ("weeklyRate" BETWEEN -20 AND 20);
ALTER TABLE profiles ADD COLUMN "diaryStartedOn" date;

UPDATE profiles p
SET "diaryStartedOn" = (
  SELECT (min(created) AT TIME ZONE p.zone)::date
  FROM (
    SELECT m."createdAt" AS created FROM measurements m WHERE m.owner = p.owner
    UNION ALL
    SELECT w."createdAt" AS created FROM workouts w WHERE w.owner = p.owner
    UNION ALL
    SELECT v."createdAt" AS created FROM program_versions v WHERE v.owner = p.owner
  ) entries
);
