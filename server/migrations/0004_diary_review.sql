ALTER TABLE personal_records ADD COLUMN reps integer CHECK (reps BETWEEN 1 AND 1000);
ALTER TABLE program_versions ADD COLUMN hidden integer NOT NULL DEFAULT 0 CHECK (hidden IN (0,1));
ALTER TABLE measurement_values DROP CONSTRAINT measurement_values_metric_check;
ALTER TABLE measurement_values ADD CHECK (metric IN ('weight','shoulders','chest','biceps','forearm','waist','hips','thigh','calf'));

CREATE TABLE recovery_supplement_overrides (
  owner uuid NOT NULL, date date NOT NULL, habit uuid NOT NULL,
  taken integer NOT NULL CHECK (taken IN (0,1)), PRIMARY KEY(owner,date,habit),
  FOREIGN KEY(owner,habit) REFERENCES recovery_habits(owner,id) ON DELETE CASCADE
);
