CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), singleton boolean NOT NULL UNIQUE DEFAULT true CHECK(singleton),
  username text NOT NULL UNIQUE, password_hash text NOT NULL, revision integer NOT NULL DEFAULT 0
);
CREATE TABLE setup_links (singleton boolean PRIMARY KEY CHECK(singleton), hash text NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE sessions (hash text PRIMARY KEY, owner uuid NOT NULL REFERENCES users(id), expires timestamptz NOT NULL);
CREATE INDEX sessions_owner ON sessions(owner);
CREATE TABLE receipts (owner uuid REFERENCES users(id), id uuid, digest text NOT NULL, PRIMARY KEY(owner,id));
CREATE TABLE profiles (owner uuid PRIMARY KEY REFERENCES users(id), name text NOT NULL, height real NOT NULL CHECK(height > 0 AND height <= 300),
  birth date NOT NULL, sex text NOT NULL CHECK(sex IN ('','male','female')), zone text NOT NULL, "startedOn" date);
CREATE TABLE personal_records (owner uuid REFERENCES users(id), id uuid, name text NOT NULL, weight real NOT NULL CHECK(weight > 0), date date, PRIMARY KEY(owner,id));
CREATE TABLE program_templates (id text PRIMARY KEY, name text NOT NULL);
CREATE TABLE program_template_days (id text PRIMARY KEY, "programId" text REFERENCES program_templates(id) NOT NULL, name text NOT NULL, "order" integer NOT NULL, plan text NOT NULL, UNIQUE("programId",id));
CREATE TABLE stage_types (id text PRIMARY KEY);
INSERT INTO stage_types VALUES ('gain'),('maintenance'),('cut');
CREATE TABLE programs (owner uuid REFERENCES users(id), id text REFERENCES program_templates(id), PRIMARY KEY(owner,id));
CREATE TABLE program_days (owner uuid, "programId" text, id text, PRIMARY KEY(owner,id), UNIQUE(owner,"programId",id),
  FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id), FOREIGN KEY("programId",id) REFERENCES program_template_days("programId",id));
CREATE TABLE program_versions (owner uuid, id uuid, "programId" text NOT NULL, date date NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), overview text NOT NULL, days jsonb NOT NULL CHECK(jsonb_typeof(days)='object'),
  PRIMARY KEY(owner,id), UNIQUE(owner,"programId",id), FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id));
CREATE INDEX version_lookup ON program_versions(owner,"programId",date DESC,"createdAt" DESC);
CREATE TABLE program_periods (owner uuid REFERENCES users(id), id uuid, "programId" text NOT NULL, start date NOT NULL, "end" date,
  days smallint NOT NULL CHECK(days BETWEEN 1 AND 7), minutes smallint NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
  PRIMARY KEY(owner,id), FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id), CHECK("end" >= start),
  EXCLUDE USING gist(owner WITH =, daterange(start,"end",'[]') WITH &&));
CREATE TABLE nutrition_stages (owner uuid REFERENCES users(id), id uuid, stage text NOT NULL REFERENCES stage_types(id), start date NOT NULL, "end" date,
  weight real NOT NULL CHECK(weight > 0), fat real CHECK(fat BETWEEN 1 AND 100), "targetDate" date CHECK("targetDate" >= start),
  kcal integer NOT NULL CHECK(kcal > 0), protein integer NOT NULL CHECK(protein >= 0), fatGrams integer NOT NULL CHECK(fatGrams >= 0),
  carbs integer NOT NULL CHECK(carbs >= 0), PRIMARY KEY(owner,id), CHECK("end" >= start),
  EXCLUDE USING gist(owner WITH =, daterange(start,"end",'[]') WITH &&));
ALTER TABLE nutrition_stages RENAME COLUMN fatgrams TO "fatGrams";
CREATE TABLE workouts (owner uuid REFERENCES users(id), id uuid, date date NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
  "dayId" text NOT NULL, "programId" text NOT NULL, "versionId" uuid, rating smallint CHECK(rating BETWEEN 1 AND 10), note text NOT NULL,
  PRIMARY KEY(owner,id), FOREIGN KEY(owner,"programId","dayId") REFERENCES program_days(owner,"programId",id),
  FOREIGN KEY(owner,"programId","versionId") REFERENCES program_versions(owner,"programId",id));
CREATE TABLE measurements (owner uuid REFERENCES users(id), id uuid, date date NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner,id));
CREATE TABLE measurement_values (owner uuid, series uuid, metric text CHECK(metric IN ('weight','chest','biceps','forearm','waist','hips','thigh','calf')),
  value real NOT NULL CHECK(value > 0 AND value <= 1000), PRIMARY KEY(owner,series,metric), FOREIGN KEY(owner,series) REFERENCES measurements(owner,id) ON DELETE CASCADE);
CREATE TABLE recovery_entries (owner uuid REFERENCES users(id), date date, sleep real CHECK(sleep BETWEEN 0 AND 24), walk integer CHECK(walk BETWEEN 0 AND 1440), note text NOT NULL, PRIMARY KEY(owner,date));
CREATE TABLE recovery_habits (owner uuid REFERENCES users(id), id uuid, name text NOT NULL, kind text NOT NULL CHECK(kind IN ('habit','supplement')), archived boolean NOT NULL, PRIMARY KEY(owner,id));
CREATE TABLE recovery_checks (owner uuid, date date, habit uuid, PRIMARY KEY(owner,date,habit), FOREIGN KEY(owner,date) REFERENCES recovery_entries(owner,date) ON DELETE CASCADE, FOREIGN KEY(owner,habit) REFERENCES recovery_habits(owner,id));
CREATE INDEX workouts_date ON workouts(owner,date,"createdAt",id);
CREATE INDEX measurements_date ON measurements(owner,date,"createdAt",id);
