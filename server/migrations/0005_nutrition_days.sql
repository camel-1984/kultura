CREATE TABLE nutrition_days (
  owner uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date date NOT NULL,
  PRIMARY KEY (owner, date)
);
