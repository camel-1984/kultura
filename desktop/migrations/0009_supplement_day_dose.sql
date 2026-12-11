ALTER TABLE recovery_supplement_overrides ADD COLUMN dose REAL CHECK(dose >= 0);
ALTER TABLE recovery_supplement_overrides ADD COLUMN unit TEXT CHECK(unit IN ('g', 'pcs'));
