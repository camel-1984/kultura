ALTER TABLE personal_records ADD COLUMN reps INTEGER CHECK (reps BETWEEN 1 AND 1000);
ALTER TABLE program_versions ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0,1));
ALTER TABLE measurement_values RENAME TO old_measurement_values;
CREATE TABLE measurement_values (
  owner TEXT NOT NULL, series TEXT NOT NULL,
  metric TEXT NOT NULL CHECK(metric IN ('weight','shoulders','chest','biceps','forearm','waist','hips','thigh','calf')),
  value REAL NOT NULL CHECK(value>0 AND value<=1000), PRIMARY KEY(owner,series,metric),
  FOREIGN KEY(owner,series) REFERENCES measurements(owner,id) ON DELETE CASCADE
) STRICT;
INSERT INTO measurement_values SELECT * FROM old_measurement_values;
DROP TABLE old_measurement_values;

CREATE TABLE recovery_supplement_overrides (
  owner TEXT NOT NULL, date TEXT NOT NULL, habit TEXT NOT NULL,
  taken INTEGER NOT NULL CHECK(taken IN (0,1)), PRIMARY KEY(owner,date,habit),
  FOREIGN KEY(owner,habit) REFERENCES recovery_habits(owner,id) ON DELETE CASCADE
) STRICT;
