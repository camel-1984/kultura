ALTER TABLE program_periods ADD COLUMN "endExclusive" INTEGER NOT NULL DEFAULT 0 CHECK("endExclusive" IN (0,1));
