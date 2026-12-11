CREATE TABLE nutrition_days (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  PRIMARY KEY (owner, date)
);
