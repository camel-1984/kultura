ALTER TABLE program_periods ADD COLUMN "endExclusive" boolean NOT NULL DEFAULT false;
ALTER TABLE program_periods DROP CONSTRAINT program_periods_owner_daterange_excl;
ALTER TABLE program_periods ADD CONSTRAINT program_periods_no_overlap EXCLUDE USING gist (
  owner WITH =, daterange(start, "end", CASE WHEN "endExclusive" THEN '[)' ELSE '[]' END) WITH &&
);
