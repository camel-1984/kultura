ALTER TABLE recovery_habits ADD COLUMN dose DOUBLE PRECISION CHECK(dose >= 0);
ALTER TABLE recovery_habits ADD COLUMN unit TEXT NOT NULL DEFAULT 'g' CHECK(unit IN ('g', 'pcs'));
ALTER TABLE recovery_habits ADD COLUMN "autoMark" INTEGER NOT NULL DEFAULT 1 CHECK("autoMark" IN (0, 1));
