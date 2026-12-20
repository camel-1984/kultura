UPDATE program_template_days SET plan = exercise_names(plan) WHERE plan IS NOT NULL;

UPDATE program_versions SET days = (
  SELECT json_group_object(key, exercise_names(value)) FROM json_each(program_versions.days)
);
