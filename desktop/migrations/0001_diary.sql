CREATE TABLE users (
  id TEXT PRIMARY KEY,
  singleton INTEGER NOT NULL UNIQUE DEFAULT 1 CHECK (singleton=1),
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  unlocked INTEGER NOT NULL DEFAULT 0 CHECK (unlocked IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE receipts (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(owner,id)
) STRICT;
CREATE TABLE profiles (
  owner TEXT PRIMARY KEY REFERENCES users(id), name TEXT NOT NULL, height REAL NOT NULL CHECK(height>0 AND height<=300),
  birth TEXT NOT NULL, sex TEXT NOT NULL CHECK(sex IN ('','male','female')), zone TEXT NOT NULL, "diaryStartedOn" TEXT NOT NULL
) STRICT;
CREATE TABLE personal_records (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, name TEXT NOT NULL, weight REAL NOT NULL CHECK(weight>0),
  date TEXT, PRIMARY KEY(owner,id)
) STRICT;
CREATE TABLE program_templates (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE program_template_days (
  id TEXT PRIMARY KEY, "programId" TEXT NOT NULL REFERENCES program_templates(id), name TEXT NOT NULL, "order" INTEGER NOT NULL,
  plan TEXT NOT NULL, UNIQUE("programId",id)
) STRICT;
CREATE TABLE stage_types (id TEXT PRIMARY KEY) STRICT;
INSERT INTO stage_types VALUES ('gain'),('maintenance'),('cut');
CREATE TABLE programs (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL REFERENCES program_templates(id), PRIMARY KEY(owner,id)
) STRICT;
CREATE TABLE program_days (
  owner TEXT NOT NULL, "programId" TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(owner,id), UNIQUE(owner,"programId",id),
  FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id), FOREIGN KEY("programId",id) REFERENCES program_template_days("programId",id)
) STRICT;
CREATE TABLE program_versions (
  owner TEXT NOT NULL, id TEXT NOT NULL, "programId" TEXT NOT NULL, date TEXT NOT NULL, "createdAt" TEXT NOT NULL,
  overview TEXT NOT NULL, days TEXT NOT NULL CHECK(json_type(days)='object'), PRIMARY KEY(owner,id), UNIQUE(owner,"programId",id),
  FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id)
) STRICT;
CREATE TABLE program_periods (
  owner TEXT NOT NULL, id TEXT NOT NULL, "programId" TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT,
  days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 7), minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
  PRIMARY KEY(owner,id), FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id), CHECK("end">=start)
) STRICT;
CREATE TABLE nutrition_stages (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, stage TEXT NOT NULL REFERENCES stage_types(id), start TEXT NOT NULL, "end" TEXT,
  weight REAL NOT NULL CHECK(weight>0), fat REAL CHECK(fat BETWEEN 1 AND 100), "targetDate" TEXT NOT NULL CHECK("targetDate">=start),
  "weeklyRate" REAL NOT NULL CHECK("weeklyRate" BETWEEN -20 AND 20), kcal INTEGER NOT NULL CHECK(kcal>0),
  protein INTEGER NOT NULL CHECK(protein>=0), "fatGrams" INTEGER NOT NULL CHECK("fatGrams">=0), carbs INTEGER NOT NULL CHECK(carbs>=0),
  PRIMARY KEY(owner,id), CHECK("end">=start)
) STRICT;
CREATE TABLE workouts (
  owner TEXT NOT NULL, id TEXT NOT NULL, date TEXT NOT NULL, "createdAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  "dayId" TEXT NOT NULL, "programId" TEXT NOT NULL, "versionId" TEXT, rating INTEGER CHECK(rating BETWEEN 1 AND 10), note TEXT NOT NULL,
  PRIMARY KEY(owner,id), FOREIGN KEY(owner,"programId","dayId") REFERENCES program_days(owner,"programId",id),
  FOREIGN KEY(owner,"programId","versionId") REFERENCES program_versions(owner,"programId",id)
) STRICT;
CREATE TABLE measurements (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=4000),
  "createdAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(owner,id)
) STRICT;
CREATE TABLE measurement_values (
  owner TEXT NOT NULL, series TEXT NOT NULL, metric TEXT NOT NULL CHECK(metric IN ('weight','chest','biceps','forearm','waist','hips','thigh','calf')),
  value REAL NOT NULL CHECK(value>0 AND value<=1000), PRIMARY KEY(owner,series,metric),
  FOREIGN KEY(owner,series) REFERENCES measurements(owner,id) ON DELETE CASCADE
) STRICT;
CREATE TABLE recovery_entries (
  owner TEXT NOT NULL REFERENCES users(id), date TEXT NOT NULL, sleep REAL CHECK(sleep BETWEEN 0 AND 24),
  steps INTEGER CHECK(steps BETWEEN 0 AND 200000), note TEXT NOT NULL, PRIMARY KEY(owner,date)
) STRICT;
CREATE TABLE recovery_habits (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind='supplement'),
  archived INTEGER NOT NULL CHECK(archived IN (0,1)), start TEXT NOT NULL, "end" TEXT,
  PRIMARY KEY(owner,id), CHECK("end">=start)
) STRICT;
CREATE TABLE recovery_checks (
  owner TEXT NOT NULL, date TEXT NOT NULL, habit TEXT NOT NULL, PRIMARY KEY(owner,date,habit),
  FOREIGN KEY(owner,date) REFERENCES recovery_entries(owner,date) ON DELETE CASCADE,
  FOREIGN KEY(owner,habit) REFERENCES recovery_habits(owner,id)
) STRICT;
CREATE INDEX version_lookup ON program_versions(owner,"programId",date DESC,"createdAt" DESC,id DESC);
CREATE INDEX workouts_date ON workouts(owner,date,"createdAt",id);
CREATE INDEX measurements_date ON measurements(owner,date,"createdAt",id);
CREATE INDEX stages_start ON nutrition_stages(owner,start);
CREATE INDEX periods_start ON program_periods(owner,start);
