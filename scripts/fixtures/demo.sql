PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  singleton INTEGER NOT NULL UNIQUE DEFAULT 1 CHECK (singleton=1),
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  unlocked INTEGER NOT NULL DEFAULT 0 CHECK (unlocked IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 0
) STRICT;
INSERT INTO users VALUES('5dd4f098-02fe-4873-9994-a52485f12436',1,'123','d825dc183fa61c77e2c09f6ea1c59fe7:74b1ce9be911691fd0a16d5780bc03361edce94bb17269cd4ba3d7fa411abd1ada59c0186d216e1ccb4d2f4e24af2ba50156200f92f80e93624daf2745e3f764',1,0);
CREATE TABLE receipts (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(owner,id)
) STRICT;
CREATE TABLE profiles (
  owner TEXT PRIMARY KEY REFERENCES users(id), name TEXT NOT NULL, height REAL NOT NULL CHECK(height>0 AND height<=300),
  birth TEXT NOT NULL, sex TEXT NOT NULL CHECK(sex IN ('','male','female')), zone TEXT NOT NULL, "diaryStartedOn" TEXT NOT NULL
) STRICT;
INSERT INTO profiles VALUES('5dd4f098-02fe-4873-9994-a52485f12436','Атлет',180.0,'1995-06-20','male','Europe/Moscow','2026-09-01');
CREATE TABLE personal_records (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, name TEXT NOT NULL, weight REAL NOT NULL CHECK(weight>0),
  date TEXT, reps INTEGER CHECK (reps BETWEEN 1 AND 1000), PRIMARY KEY(owner,id)
) STRICT;
INSERT INTO personal_records VALUES('5dd4f098-02fe-4873-9994-a52485f12436','04820f31-f281-4fe7-ac2d-15fa0c79d015','Barbell Bench Press',90.0,'2026-10-15',5);
INSERT INTO personal_records VALUES('5dd4f098-02fe-4873-9994-a52485f12436','e0b40b0f-08ce-425c-bf2b-89eb9696dc13','Barbell Bench Press',97.5,'2026-12-03',4);
INSERT INTO personal_records VALUES('5dd4f098-02fe-4873-9994-a52485f12436','c5405d41-4f58-49eb-99ed-107d934f06f7','Barbell Back Squat',125.0,'2026-11-09',5);
INSERT INTO personal_records VALUES('5dd4f098-02fe-4873-9994-a52485f12436','6d3a2b27-44ce-42c0-af72-26c582c8cda5','Conventional Barbell Deadlift',155.0,'2026-11-27',3);
CREATE TABLE program_templates (id TEXT PRIMARY KEY, name TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1))) STRICT;
INSERT INTO program_templates VALUES('ppl','Push / Pull / Legs',0);
INSERT INTO program_templates VALUES('full-body','Full Body',1);
INSERT INTO program_templates VALUES('upper-lower','Upper / Lower',1);
INSERT INTO program_templates VALUES('dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','Силовой цикл',0);
INSERT INTO program_templates VALUES('49cde122-f380-42cc-9126-e8f3815c10f9','A/L/T',0);
CREATE TABLE program_template_days (
  id TEXT PRIMARY KEY, "programId" TEXT NOT NULL REFERENCES program_templates(id), name TEXT NOT NULL, "order" INTEGER NOT NULL,
  plan TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)), UNIQUE("programId",id)
) STRICT;
INSERT INTO program_template_days VALUES('push','ppl','Push',1,unistr('**Chest**\u000aIncline Barbell Bench Press - 70 кг\u000aIncline Dumbbell Bench Press - 32 кг\u000aMachine Chest Fly - 65 кг\u000a\u000a**Shoulders**\u000aSmith Machine Shoulder Press - 40 кг\u000aIncline Dumbbell Lateral Raise - 8 кг\u000aReverse Pec Deck Fly - 35 кг\u000a\u000a**Triceps**\u000aCable Triceps Pressdown - 40 кг\u000aOverhead Dumbbell Triceps Extension - 30 кг'),0);
INSERT INTO program_template_days VALUES('pull','ppl','Pull',2,unistr('**Back**\u000aWeighted Pull-Up - 10 кг\u000aBent-Over Barbell Row - 60 кг\u000aMachine Lat Pulldown - 35 кг\u000aSeated Machine Row - 40 кг\u000aBarbell Shrug - 100 кг\u000aWeighted Back Extension - 25 кг\u000a\u000a**Biceps**\u000aDumbbell Preacher Curl - 16 кг\u000aDumbbell Preacher Hammer Curl - 14 кг\u000a\u000a**Forearms**\u000aDumbbell Wrist Curl - 12 кг\u000aEZ-Bar Reverse Curl - 20 кг\u000aDumbbell Forearm Pronation and Supination - 12 кг\u000aDumbbell Wrist Extension - 12 кг'),0);
INSERT INTO program_template_days VALUES('legs','ppl','Legs',3,unistr('**Legs**\u000aLeg Press - 220 кг\u000aMachine Leg Extension - 35 кг\u000aMachine Leg Curl - 75 кг\u000aCalf Raise - 20 кг\u000aMachine Hip Adduction - 90 кг'),0);
INSERT INTO program_template_days VALUES('full-a','full-body','Full Body A',1,unistr('**Legs**\u000aLeg Press - 220 кг\u000aMachine Leg Curl - 75 кг\u000a\u000a**Chest**\u000aIncline Barbell Bench Press - 70 кг\u000a\u000a**Back**\u000aWeighted Pull-Up - 10 кг\u000aBent-Over Barbell Row - 60 кг\u000a\u000a**Shoulders**\u000aIncline Dumbbell Lateral Raise - 8 кг\u000a\u000a**Arms**\u000aDumbbell Preacher Curl - 16 кг\u000aCable Triceps Pressdown - 40 кг\u000aDumbbell Wrist Curl - 12 кг'),0);
INSERT INTO program_template_days VALUES('full-b','full-body','Full Body B',2,unistr('**Legs**\u000aMachine Leg Extension - 35 кг\u000aMachine Hip Adduction - 90 кг\u000a\u000a**Chest**\u000aIncline Dumbbell Bench Press - 32 кг\u000a\u000a**Back**\u000aMachine Lat Pulldown - 35 кг\u000aSeated Machine Row - 40 кг\u000a\u000a**Shoulders**\u000aSmith Machine Shoulder Press - 40 кг\u000a\u000a**Arms**\u000aDumbbell Preacher Hammer Curl - 14 кг\u000aOverhead Dumbbell Triceps Extension - 30 кг\u000aDumbbell Forearm Pronation and Supination - 12 кг'),0);
INSERT INTO program_template_days VALUES('full-c','full-body','Full Body C',3,unistr('**Legs**\u000aLeg Press - 220 кг\u000aCalf Raise - 20 кг\u000a\u000a**Chest**\u000aMachine Chest Fly - 65 кг\u000a\u000a**Back**\u000aBent-Over Barbell Row - 60 кг\u000aBarbell Shrug - 100 кг\u000aWeighted Back Extension - 25 кг\u000a\u000a**Shoulders**\u000aReverse Pec Deck Fly - 35 кг\u000a\u000a**Arms**\u000aEZ-Bar Reverse Curl - 20 кг\u000aDumbbell Wrist Extension - 12 кг'),0);
INSERT INTO program_template_days VALUES('upper','upper-lower','Upper A',1,unistr('**Chest**\u000aIncline Barbell Bench Press - 70 кг\u000a\u000a**Back**\u000aWeighted Pull-Up - 10 кг\u000aBent-Over Barbell Row - 60 кг\u000aBarbell Shrug - 100 кг\u000a\u000a**Shoulders**\u000aIncline Dumbbell Lateral Raise - 8 кг\u000a\u000a**Arms**\u000aDumbbell Preacher Curl - 16 кг\u000aCable Triceps Pressdown - 40 кг\u000aDumbbell Wrist Curl - 12 кг'),0);
INSERT INTO program_template_days VALUES('lower','upper-lower','Lower A',2,unistr('**Legs**\u000aLeg Press - 220 кг\u000aMachine Leg Curl - 75 кг\u000aCalf Raise - 20 кг\u000aMachine Hip Adduction - 90 кг'),0);
INSERT INTO program_template_days VALUES('upper-b','upper-lower','Upper B',3,unistr('**Chest**\u000aIncline Dumbbell Bench Press - 32 кг\u000aMachine Chest Fly - 65 кг\u000a\u000a**Back**\u000aMachine Lat Pulldown - 35 кг\u000aSeated Machine Row - 40 кг\u000a\u000a**Shoulders**\u000aSmith Machine Shoulder Press - 40 кг\u000aReverse Pec Deck Fly - 35 кг\u000a\u000a**Arms**\u000aDumbbell Preacher Hammer Curl - 14 кг\u000aOverhead Dumbbell Triceps Extension - 30 кг\u000aEZ-Bar Reverse Curl - 20 кг\u000aDumbbell Forearm Pronation and Supination - 12 кг\u000aDumbbell Wrist Extension - 12 кг'),0);
INSERT INTO program_template_days VALUES('lower-b','upper-lower','Lower B',4,unistr('**Legs**\u000aLeg Press - 220 кг\u000aMachine Leg Extension - 35 кг\u000aMachine Leg Curl - 75 кг\u000aCalf Raise - 20 кг\u000a\u000a**Back**\u000aWeighted Back Extension - 25 кг'),0);
INSERT INTO program_template_days VALUES('6c6552ab-b1d7-4bba-bce9-93c6040832f4','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','Верх A',1,'',0);
INSERT INTO program_template_days VALUES('59c5bfd2-85d0-4e89-80b2-b8e303458e81','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','Ноги',2,'',0);
INSERT INTO program_template_days VALUES('fcb1afef-238e-475c-b085-6543171ad5bf','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','Верх B',3,'',0);
INSERT INTO program_template_days VALUES('alt-arms','49cde122-f380-42cc-9126-e8f3815c10f9','Arms & Shoulders',1,'',0);
INSERT INTO program_template_days VALUES('alt-legs','49cde122-f380-42cc-9126-e8f3815c10f9','Legs & Forearms',2,'',0);
INSERT INTO program_template_days VALUES('alt-torso','49cde122-f380-42cc-9126-e8f3815c10f9','Torso',3,'',0);
CREATE TABLE stage_types (id TEXT PRIMARY KEY) STRICT;
INSERT INTO stage_types VALUES('gain');
INSERT INTO stage_types VALUES('maintenance');
INSERT INTO stage_types VALUES('cut');
CREATE TABLE programs (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL REFERENCES program_templates(id), PRIMARY KEY(owner,id)
) STRICT;
INSERT INTO programs VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ppl');
INSERT INTO programs VALUES('5dd4f098-02fe-4873-9994-a52485f12436','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701');
INSERT INTO programs VALUES('5dd4f098-02fe-4873-9994-a52485f12436','49cde122-f380-42cc-9126-e8f3815c10f9');
CREATE TABLE program_days (
  owner TEXT NOT NULL, "programId" TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(owner,id), UNIQUE(owner,"programId",id),
  FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id), FOREIGN KEY("programId",id) REFERENCES program_template_days("programId",id)
) STRICT;
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ppl','legs');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ppl','pull');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ppl','push');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','59c5bfd2-85d0-4e89-80b2-b8e303458e81');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','6c6552ab-b1d7-4bba-bce9-93c6040832f4');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','fcb1afef-238e-475c-b085-6543171ad5bf');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','49cde122-f380-42cc-9126-e8f3815c10f9','alt-arms');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','49cde122-f380-42cc-9126-e8f3815c10f9','alt-legs');
INSERT INTO program_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','49cde122-f380-42cc-9126-e8f3815c10f9','alt-torso');
CREATE TABLE program_versions (
  owner TEXT NOT NULL, id TEXT NOT NULL, "programId" TEXT NOT NULL, date TEXT NOT NULL, "createdAt" TEXT NOT NULL,
  overview TEXT NOT NULL, days TEXT NOT NULL CHECK(json_type(days)='object'), hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0,1)), number INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner,id), UNIQUE(owner,"programId",id),
  FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id)
) STRICT;
INSERT INTO program_versions VALUES('5dd4f098-02fe-4873-9994-a52485f12436','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f','ppl','2026-09-01','2026-12-10T18:40:20.313Z','','{"legs":"**Legs**\nLeg Press - 220 кг\nMachine Leg Extension - 35 кг\nMachine Leg Curl - 75 кг\nCalf Raise - 20 кг\nMachine Hip Adduction - 90 кг","pull":"**Back**\nWeighted Pull-Up - 10 кг\nBent-Over Barbell Row - 60 кг\nMachine Lat Pulldown - 35 кг\nSeated Machine Row - 40 кг\nBarbell Shrug - 100 кг\nWeighted Back Extension - 25 кг\n\n**Biceps**\nDumbbell Preacher Curl - 16 кг\nDumbbell Preacher Hammer Curl - 14 кг\n\n**Forearms**\nDumbbell Wrist Curl - 12 кг\nEZ-Bar Reverse Curl - 20 кг\nDumbbell Forearm Rotations - 12 кг\nDumbbell Wrist Extension - 12 кг","push":"**Chest**\nIncline Barbell Bench Press - 70 кг\nIncline Dumbbell Bench Press - 32 кг\nMachine Chest Fly - 65 кг\n\n**Shoulders**\nSmith Machine Shoulder Press - 40 кг\nIncline Dumbbell Lateral Raise - 8 кг\nReverse Pec Deck Fly - 35 кг\n\n**Triceps**\nCable Triceps Pressdown - 40 кг\nOverhead Dumbbell Triceps Extension - 30 кг"}',0,1);
INSERT INTO program_versions VALUES('5dd4f098-02fe-4873-9994-a52485f12436','26d95005-6896-4f99-8069-46ba633cf3d2','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','2026-11-16','2026-12-10T18:40:20.314Z','','{"59c5bfd2-85d0-4e89-80b2-b8e303458e81":"Barbell Back Squat - 105 кг\n\nSeated Calf Raise - 35 кг","6c6552ab-b1d7-4bba-bce9-93c6040832f4":"Barbell Bench Press - 80 кг\n\nSeated Cable Row - 65 кг","fcb1afef-238e-475c-b085-6543171ad5bf":"Weighted Pull-Up - 15 кг\n\nIncline Dumbbell Press - 32 кг"}',0,1);
INSERT INTO program_versions VALUES('5dd4f098-02fe-4873-9994-a52485f12436','5542aa27-a0b9-4116-8826-7b12df380dc5','49cde122-f380-42cc-9126-e8f3815c10f9','2026-12-10','2026-12-10T20:02:08.709Z','Первая неделя нового цикла. Начать с запаса в два повтора.','{"alt-arms":"1. EZ-Bar Curl — 3 x 8-12 x\n2. Overhead Cable Triceps Extension — 3 x 10-15 x\n3. Bayesian Cable Curl — 3 x 10-15 x\n4. Lying EZ-Bar Triceps Extension — 3 x 10-12 x\n5. Dumbbell Preacher Hammer Curl — 3 x 8-12 x\n6. Cable Triceps Pressdown — 3 x 12-15 x\n7. Incline Dumbbell Lateral Raise — 6 x 12-20 x\n8. Barbell Shrug — 3 x 10-15 x\n9. Cable Face Pull — 3 x 12-20 x","alt-legs":"1. Squat — 3 x 6-10 x\n2. Romanian Deadlift — 3 x 6-10 x\n3. Machine Leg Extension — 3 x 10-15 x\n4. Machine Leg Curl — 3 x 10-15 x\n5. Calf Raise — 6 x 12-20 x\n6. Dumbbell Wrist Curl — 6 x 12-20 x\n7. Machine Hip Adduction — 3 x 12-15 x\n8. Dumbbell Wrist Extension — 6 x 15-20 x","alt-torso":"1. Incline Dumbbell Bench Press — 3 x 8-12 x\n2. Weighted Pull-Up — 3 x 6-10 x\n3. Incline Barbell Bench Press — 3 x 6-10 x\n4. Bent-Over Barbell Row — 3 x 8-12 x\n5. Smith Machine Shoulder Press — 3 x 8-12 x\n6. Machine Lat Pulldown — 3 x 10-15 x\n7. Machine Chest Fly — 3 x 12-15 x\n8. Seated Machine Row — 3 x 10-15 x\n9. Weighted Back Extension — 3 x 10-15 x"}',0,1);
CREATE TABLE nutrition_stages (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, stage TEXT NOT NULL REFERENCES stage_types(id), start TEXT NOT NULL, "end" TEXT,
  weight REAL NOT NULL CHECK(weight>0), fat REAL CHECK(fat BETWEEN 1 AND 100), "targetDate" TEXT NOT NULL CHECK("targetDate">=start),
  "weeklyRate" REAL NOT NULL CHECK("weeklyRate" BETWEEN -20 AND 20), kcal INTEGER NOT NULL CHECK(kcal>0),
  protein INTEGER NOT NULL CHECK(protein>=0), "fatGrams" INTEGER NOT NULL CHECK("fatGrams">=0), carbs INTEGER NOT NULL CHECK(carbs>=0),
  PRIMARY KEY(owner,id), CHECK("end">=start)
) STRICT;
INSERT INTO nutrition_stages VALUES('5dd4f098-02fe-4873-9994-a52485f12436','01800170-8a82-4db6-aabf-66af6785f6bd','gain','2026-09-01','2026-11-15',88.5,17.0,'2026-12-10',0.2,2650,155,80,327);
INSERT INTO nutrition_stages VALUES('5dd4f098-02fe-4873-9994-a52485f12436','9648247e-d896-423f-b10f-b5110d5a383a','maintenance','2026-11-16',NULL,86.5,17.5,'2026-12-31',0.0,2470,160,74,291);
CREATE TABLE workouts (
  owner TEXT NOT NULL, id TEXT NOT NULL, date TEXT NOT NULL, "createdAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  "dayId" TEXT NOT NULL, "programId" TEXT NOT NULL, "versionId" TEXT, rating INTEGER CHECK(rating BETWEEN 1 AND 10), note TEXT NOT NULL, "noteCreatedAt" TEXT, "noteMarked" INTEGER NOT NULL DEFAULT 0 CHECK("noteMarked" IN (0,1)),
  PRIMARY KEY(owner,id), FOREIGN KEY(owner,"programId","dayId") REFERENCES program_days(owner,"programId",id),
  FOREIGN KEY(owner,"programId","versionId") REFERENCES program_versions(owner,"programId",id)
) STRICT;
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','cbbc9cf2-1dc6-494b-8fde-e6f6d70890ad','2026-09-01','2026-12-10T18:40:20.316Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',2,'Добавил один рабочий подход.','2026-12-10T18:40:20.315Z',1);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','fcdc0334-c28e-4050-9cbb-e505bdbe94b7','2026-09-03','2026-12-10T18:40:20.318Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','5df096b0-7b96-4162-acad-60ac6d64cadf','2026-09-05','2026-12-10T18:40:20.319Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','01f3f536-899d-449a-9b64-853a5c4ee168','2026-09-08','2026-12-10T18:40:20.321Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','00e4b54d-9c45-4ae7-8383-2b5209b041e4','2026-09-10','2026-12-10T18:40:20.323Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'Ровные повторы во всех подходах.','2026-12-10T18:40:20.322Z',0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','d9c2fef3-18ed-462d-b10c-102bb440c5fe','2026-09-12','2026-12-10T18:40:20.324Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','994f2941-b67b-4b7d-a92a-db0e17b6559d','2026-09-14','2026-12-10T18:40:20.325Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',2,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','3412d2d3-21ac-433a-97d8-831781bd11b4','2026-09-15','2026-12-10T18:40:20.326Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','c56f7a09-e428-4ce8-9d30-f52043916ac1','2026-09-17','2026-12-10T18:40:20.328Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'Сегодня тяжёлая тяга, оставил вес прежним.','2026-12-10T18:40:20.327Z',1);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','f8dae9c8-cb0b-4610-b604-659155bef3b9','2026-09-19','2026-12-10T18:40:20.329Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','05211297-552d-4146-b156-08da4105e193','2026-09-22','2026-12-10T18:40:20.331Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','fd42003e-cedf-4281-bc48-92a98bdd0e27','2026-09-24','2026-12-10T18:40:20.332Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','0741e0e8-f759-4e0f-b626-e19893fcc6b2','2026-09-26','2026-12-10T18:40:20.333Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',2,'Добавил один рабочий подход.','2026-12-10T18:40:20.333Z',0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','63570a5b-0395-489c-919c-983ec3498bc4','2026-09-27','2026-12-10T18:40:20.334Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','904c8851-31c4-45f2-8634-0875b88beb03','2026-09-29','2026-12-10T18:40:20.335Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','bf68ee02-505b-4559-aee8-5ae9e9834dd0','2026-10-01','2026-12-10T18:40:20.336Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a3144ec0-f9df-4b99-84be-79c3326d74ea','2026-10-03','2026-12-10T18:40:20.337Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'Ровные повторы во всех подходах.','2026-12-10T18:40:20.337Z',1);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','0f1e639c-d8b3-43f2-90c7-116b7b487cd0','2026-10-06','2026-12-10T18:40:20.338Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2237c418-0be7-45e4-9afb-dc4c7537c601','2026-10-08','2026-12-10T18:40:20.340Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',2,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a9432094-725e-4a09-b169-befb49eb5364','2026-10-10','2026-12-10T18:40:20.341Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','f2cabb8d-1f96-4cdf-85e7-9f9f7a7294fd','2026-10-13','2026-12-10T18:40:20.343Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'Сегодня тяжёлая тяга, оставил вес прежним.','2026-12-10T18:40:20.342Z',0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','dcdb9de6-c890-48df-ad1c-56eec9123ba6','2026-10-15','2026-12-10T18:40:20.343Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2f868028-3cbd-4a32-bb49-3d9d8d67cf8a','2026-10-17','2026-12-10T18:40:20.345Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','72841ccf-39f4-4475-8452-9b201f80e764','2026-10-20','2026-12-10T18:40:20.346Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','413ef5f1-0508-4d04-bebd-214cad8fe869','2026-10-22','2026-12-10T18:40:20.347Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',2,'Добавил один рабочий подход.','2026-12-10T18:40:20.347Z',1);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','cd09488f-82b4-406e-a9bb-c6aff7b2b2e6','2026-10-23','2026-12-10T18:40:20.348Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ab1b38b2-f038-4acf-b3f2-15e8d1fc424a','2026-10-24','2026-12-10T18:40:20.349Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1579f140-eb21-4344-a63b-e1ea92d668aa','2026-10-27','2026-12-10T18:40:20.350Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','6fa1c850-aefd-42a8-8421-cb0f95f637f2','2026-10-29','2026-12-10T18:40:20.352Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'Ровные повторы во всех подходах.','2026-12-10T18:40:20.352Z',0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','4f8a1da8-a480-4279-bc24-a7b230a04bae','2026-10-31','2026-12-10T18:40:20.353Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','0855dcc6-080c-4c4d-849f-ef7d38a34f1e','2026-11-03','2026-12-10T18:40:20.354Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',2,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a013fc4f-6f98-4461-a757-7a9c589716e8','2026-11-05','2026-12-10T18:40:20.356Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','102f296c-f880-40e4-b1d6-cc185ea66c3d','2026-11-07','2026-12-10T18:40:20.357Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'Сегодня тяжёлая тяга, оставил вес прежним.','2026-12-10T18:40:20.357Z',1);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','c870a06c-399d-4421-86e4-77e247c0467f','2026-11-10','2026-12-10T18:40:20.359Z','push','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a2b5cfd5-2fef-48b4-b7fc-2be3ce6644e9','2026-11-12','2026-12-10T18:40:20.360Z','pull','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a5ba6162-9574-44eb-8b34-5ab72a8b26b8','2026-11-14','2026-12-10T18:40:20.361Z','legs','ppl','e3361d62-8d92-4e7f-ab95-26ab19dc8a6f',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','b583717c-2255-4bc1-aba6-37593ca3983f','2026-11-17','2026-12-10T18:40:20.362Z','6c6552ab-b1d7-4bba-bce9-93c6040832f4','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',2,'Добавил один рабочий подход.','2026-12-10T18:40:20.362Z',0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','68ca1255-43e5-4923-8aaa-5fce919049a8','2026-11-18','2026-12-10T18:40:20.363Z','59c5bfd2-85d0-4e89-80b2-b8e303458e81','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','747a26af-6d19-4749-ad22-741a09542b8d','2026-11-19','2026-12-10T18:40:20.364Z','fcb1afef-238e-475c-b085-6543171ad5bf','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','63a8a773-6033-48c4-b39f-90b59a4b648f','2026-11-21','2026-12-10T18:40:20.365Z','6c6552ab-b1d7-4bba-bce9-93c6040832f4','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a9513d2a-795d-4d03-ae1f-ddd6a3d5d7b5','2026-11-24','2026-12-10T18:40:20.366Z','59c5bfd2-85d0-4e89-80b2-b8e303458e81','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',3,'Ровные повторы во всех подходах.','2026-12-10T18:40:20.366Z',1);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','762b21cc-5bd1-4283-88b8-4b8946706203','2026-11-26','2026-12-10T18:40:20.367Z','fcb1afef-238e-475c-b085-6543171ad5bf','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','7c472462-d991-41e4-a679-b33c30d1a071','2026-11-28','2026-12-10T18:40:20.368Z','6c6552ab-b1d7-4bba-bce9-93c6040832f4','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',2,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','80be1ea5-a6f5-4493-9852-f63f673ea9ce','2026-12-01','2026-12-10T18:40:20.370Z','59c5bfd2-85d0-4e89-80b2-b8e303458e81','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','56431dfc-f8a9-4a2b-8443-1b8ae885ad94','2026-12-03','2026-12-10T18:40:20.371Z','fcb1afef-238e-475c-b085-6543171ad5bf','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',3,'Сегодня тяжёлая тяга, оставил вес прежним.','2026-12-10T18:40:20.371Z',0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1a5bea3f-f90d-4f96-8539-8d667f7de3d6','2026-12-05','2026-12-10T18:40:20.373Z','6c6552ab-b1d7-4bba-bce9-93c6040832f4','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',4,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1c2d21de-51e3-49c2-83e3-c2b9bf02067e','2026-12-08','2026-12-10T18:40:20.375Z','59c5bfd2-85d0-4e89-80b2-b8e303458e81','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','26d95005-6896-4f99-8069-46ba633cf3d2',3,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a199f84a-55e6-4917-9e6e-fd7205d8ee00','2026-12-10','2026-12-10T20:02:31.755Z','alt-arms','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',3,'',NULL,0);
CREATE TABLE measurements (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=4000),
  "createdAt" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), "noteCreatedAt" TEXT, "noteMarked" INTEGER NOT NULL DEFAULT 0 CHECK("noteMarked" IN (0,1)), PRIMARY KEY(owner,id)
) STRICT;
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','c515864b-ba91-4dce-83ca-c8cd38286e86','2026-09-01','','2026-12-10T18:40:20.317Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','d5ab2fe4-9069-4d11-addd-463bf8f090bd','2026-09-06','','2026-12-10T18:40:20.320Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','fd1c223f-f412-4736-8d22-9c4b59d50730','2026-09-11','','2026-12-10T18:40:20.323Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','8003a160-4169-4b8c-b33d-db8d3d479904','2026-09-16','','2026-12-10T18:40:20.327Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','3a920806-3e2f-4b1f-9667-ea389bf7709e','2026-09-21','','2026-12-10T18:40:20.330Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','d366accd-a799-47f1-bf48-412d57f9144f','2026-09-26','','2026-12-10T18:40:20.333Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1a97e1a1-88bd-4557-9540-059df1a546e5','2026-10-01','','2026-12-10T18:40:20.336Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','30c79c8c-e91a-417d-a060-a4fac959f6bb','2026-10-06','','2026-12-10T18:40:20.339Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ae453776-8290-4434-bc2f-fabb545e2021','2026-10-11','','2026-12-10T18:40:20.342Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1030c13c-af88-404a-86c8-bb72a83d8190','2026-10-16','','2026-12-10T18:40:20.344Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','5c6e9a9d-ad3c-4f39-a8e0-a00b14749e45','2026-10-21','','2026-12-10T18:40:20.347Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','27c5d8bf-6270-40b9-9ce6-f249ab7751b9','2026-10-26','','2026-12-10T18:40:20.350Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','12536e22-bc9c-4d4b-a54d-597bff051a7c','2026-10-31','','2026-12-10T18:40:20.353Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a8937bd2-2c60-4fa4-8198-e01febd65fe0','2026-11-05','','2026-12-10T18:40:20.356Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2a4b7387-e8c2-47c8-975b-e9be1a5abe88','2026-11-10','','2026-12-10T18:40:20.359Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','8c48e94a-f1ab-4d0d-b0f8-2573b55c3554','2026-11-15','','2026-12-10T18:40:20.361Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','bc16ed60-c70d-4ebf-9d1b-f70d70fa9216','2026-11-20','','2026-12-10T18:40:20.364Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','45fe5281-b529-4be3-846c-19722ddafd95','2026-11-25','','2026-12-10T18:40:20.367Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','8559476c-0c75-4b61-9708-47ae56e13418','2026-11-30','','2026-12-10T18:40:20.369Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','09516a6c-b887-4803-a410-e0a5c03e2341','2026-12-05','','2026-12-10T18:40:20.373Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','4d088fed-efd5-4f11-a47a-1fae0ae8ec34','2026-12-10','','2026-12-10T18:40:20.376Z',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','2026-12-10','Обхваты после нового цикла.','2026-12-10T18:40:20.376Z','2026-12-10T18:40:20.376Z',0);
CREATE TABLE recovery_entries (
  owner TEXT NOT NULL REFERENCES users(id), date TEXT NOT NULL, sleep REAL CHECK(sleep BETWEEN 0 AND 24),
  steps INTEGER CHECK(steps BETWEEN 0 AND 200000), note TEXT NOT NULL, "noteCreatedAt" TEXT, "noteMarked" INTEGER NOT NULL DEFAULT 0 CHECK("noteMarked" IN (0,1)), PRIMARY KEY(owner,date)
) STRICT;
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-01',6.5,4600,'Хорошо выспался.','2026-12-10T18:40:20.317Z',0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-03',7.3,6046,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-04',7.7,6769,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-06',6.5,8215,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-07',6.9,8938,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-09',7.7,10384,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-10',8.1,11107,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-12',6.9,5353,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-13',7.3,6076,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-15',8.1,7522,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-16',6.5,8245,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-18',7.3,9691,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-19',7.7,10414,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-21',6.5,4660,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-22',6.9,5383,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-24',7.7,6829,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-25',8.1,7552,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-27',6.9,8998,'Хорошо выспался.','2026-12-10T18:40:20.334Z',0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-28',7.3,9721,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-30',8.1,11167,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-01',6.5,4690,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-03',7.3,6136,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-04',7.7,6859,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-06',6.5,8305,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-07',6.9,9028,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-09',7.7,10474,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-10',8.1,11197,'После прогулки восстановился быстрее.','2026-12-10T18:40:20.341Z',0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-12',6.9,5443,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-13',7.3,6166,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-15',8.1,7612,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-16',6.5,8335,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-18',7.3,9781,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-19',7.7,10504,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-21',6.5,4750,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-22',6.9,5473,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-24',7.7,6919,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-25',8.1,7642,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-27',6.9,9088,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-28',7.3,9811,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-30',8.1,11257,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-31',6.5,4780,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-02',7.3,6226,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-03',7.7,6949,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-05',6.5,8395,'После прогулки восстановился быстрее.','2026-12-10T18:40:20.356Z',0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-06',6.9,9118,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-08',7.7,10564,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-09',8.1,11287,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-11',6.9,5533,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-12',7.3,6256,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-14',8.1,7702,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-15',6.5,8425,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-17',7.3,9871,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-18',7.7,10594,'Хорошо выспался.','2026-12-10T18:40:20.363Z',0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-20',6.5,4840,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-21',6.9,5563,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-23',7.7,7009,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-24',8.1,7732,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-26',6.9,9178,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-27',7.3,9901,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-29',8.1,11347,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-30',6.5,4870,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-02',7.3,6316,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-03',7.7,7039,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-05',6.5,8485,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-06',6.9,9208,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-08',7.7,10654,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-09',8.1,11377,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-10',7.5,9200,'',NULL,0);
CREATE TABLE recovery_habits (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind='supplement'),
  archived INTEGER NOT NULL CHECK(archived IN (0,1)), start TEXT NOT NULL, "end" TEXT, dose REAL CHECK(dose >= 0), unit TEXT NOT NULL DEFAULT 'g' CHECK(unit IN ('g', 'pcs')), "autoMark" INTEGER NOT NULL DEFAULT 1 CHECK("autoMark" IN (0, 1)),
  PRIMARY KEY(owner,id), CHECK("end">=start)
) STRICT;
INSERT INTO recovery_habits VALUES('5dd4f098-02fe-4873-9994-a52485f12436','d3a9ad9f-d34a-47e1-a367-e1218394c447','Креатин','supplement',0,'2026-09-10',NULL,5.0,'g',1);
INSERT INTO recovery_habits VALUES('5dd4f098-02fe-4873-9994-a52485f12436','00a6666c-1f87-473f-ae33-398678af549d','Магний','supplement',0,'2026-11-01',NULL,2.0,'pcs',0);
INSERT INTO recovery_habits VALUES('5dd4f098-02fe-4873-9994-a52485f12436','24ff6d0b-9b5a-4867-b1ea-c48f92e6a73e','Омега-3','supplement',1,'2026-09-01','2026-10-31',1.0,'pcs',0);
CREATE TABLE recovery_checks (
  owner TEXT NOT NULL, date TEXT NOT NULL, habit TEXT NOT NULL, PRIMARY KEY(owner,date,habit),
  FOREIGN KEY(owner,date) REFERENCES recovery_entries(owner,date) ON DELETE CASCADE,
  FOREIGN KEY(owner,habit) REFERENCES recovery_habits(owner,id)
) STRICT;
CREATE TABLE measurement_values (
  owner TEXT NOT NULL, series TEXT NOT NULL,
  metric TEXT NOT NULL CHECK(metric IN ('weight','shoulders','chest','biceps','forearm','waist','hips','thigh','calf')),
  value REAL NOT NULL CHECK(value>0 AND value<=1000), PRIMARY KEY(owner,series,metric),
  FOREIGN KEY(owner,series) REFERENCES measurements(owner,id) ON DELETE CASCADE
) STRICT;
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','c515864b-ba91-4dce-83ca-c8cd38286e86','weight',82.5);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','d5ab2fe4-9069-4d11-addd-463bf8f090bd','weight',82.2);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','fd1c223f-f412-4736-8d22-9c4b59d50730','weight',82.6);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','8003a160-4169-4b8c-b33d-db8d3d479904','weight',83.4);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','3a920806-3e2f-4b1f-9667-ea389bf7709e','weight',83.8);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','d366accd-a799-47f1-bf48-412d57f9144f','weight',83.4);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1a97e1a1-88bd-4557-9540-059df1a546e5','weight',83.2);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','30c79c8c-e91a-417d-a060-a4fac959f6bb','weight',83.7);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ae453776-8290-4434-bc2f-fabb545e2021','weight',84.5);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1030c13c-af88-404a-86c8-bb72a83d8190','weight',84.7);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','5c6e9a9d-ad3c-4f39-a8e0-a00b14749e45','weight',84.4);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','27c5d8bf-6270-40b9-9ce6-f249ab7751b9','weight',84.2);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','12536e22-bc9c-4d4b-a54d-597bff051a7c','weight',84.7);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a8937bd2-2c60-4fa4-8198-e01febd65fe0','weight',85.5);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2a4b7387-e8c2-47c8-975b-e9be1a5abe88','weight',85.7);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','8c48e94a-f1ab-4d0d-b0f8-2573b55c3554','weight',85.3);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','bc16ed60-c70d-4ebf-9d1b-f70d70fa9216','weight',85.2);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','45fe5281-b529-4be3-846c-19722ddafd95','weight',85.8);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','8559476c-0c75-4b61-9708-47ae56e13418','weight',86.5);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','09516a6c-b887-4803-a410-e0a5c03e2341','weight',86.6);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','4d088fed-efd5-4f11-a47a-1fae0ae8ec34','weight',86.2);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','chest',101.5);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','biceps',37.5);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','forearm',30.0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','waist',79.0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','hips',96.0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','thigh',58.0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','069c4318-8156-436d-b830-2c018ea3f077','calf',38.0);
CREATE TABLE recovery_supplement_overrides (
  owner TEXT NOT NULL, date TEXT NOT NULL, habit TEXT NOT NULL,
  taken INTEGER NOT NULL CHECK(taken IN (0,1)), dose REAL CHECK(dose >= 0), unit TEXT CHECK(unit IN ('g', 'pcs')), PRIMARY KEY(owner,date,habit),
  FOREIGN KEY(owner,habit) REFERENCES recovery_habits(owner,id) ON DELETE CASCADE
) STRICT;
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-20','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-23','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-01','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-03','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-05','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-08','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-09','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-10','00a6666c-1f87-473f-ae33-398678af549d',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-04','24ff6d0b-9b5a-4867-b1ea-c48f92e6a73e',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-12','24ff6d0b-9b5a-4867-b1ea-c48f92e6a73e',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-15','24ff6d0b-9b5a-4867-b1ea-c48f92e6a73e',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-27','24ff6d0b-9b5a-4867-b1ea-c48f92e6a73e',1,NULL,NULL);
INSERT INTO recovery_supplement_overrides VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-10','d3a9ad9f-d34a-47e1-a367-e1218394c447',1,4.0,'g');
CREATE TABLE nutrition_days (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  PRIMARY KEY (owner, date)
);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-01');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-02');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-04');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-05');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-07');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-08');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-09');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-10');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-12');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-13');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-15');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-16');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-17');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-18');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-20');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-21');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-23');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-24');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-25');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-26');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-28');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-09-29');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-01');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-02');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-03');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-04');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-06');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-07');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-09');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-10');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-11');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-12');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-14');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-15');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-17');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-18');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-19');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-20');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-22');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-23');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-25');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-26');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-27');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-28');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-30');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-10-31');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-02');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-03');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-04');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-05');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-07');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-08');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-10');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-11');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-12');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-13');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-15');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-16');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-18');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-19');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-20');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-21');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-23');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-24');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-26');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-27');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-28');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-11-29');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-01');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-02');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-04');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-05');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-06');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-07');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-09');
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-10');
CREATE TABLE program_activations (
  owner TEXT NOT NULL, "programId" TEXT NOT NULL, position INTEGER NOT NULL,
  "versionId" TEXT NOT NULL, date TEXT NOT NULL, "activatedAt" TEXT NOT NULL,
  PRIMARY KEY(owner,"programId",position),
  FOREIGN KEY(owner,"programId","versionId") REFERENCES program_versions(owner,"programId",id)
) STRICT;
INSERT INTO program_activations VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ppl',1,'e3361d62-8d92-4e7f-ab95-26ab19dc8a6f','2026-09-01','2026-12-10T18:40:20.313Z');
INSERT INTO program_activations VALUES('5dd4f098-02fe-4873-9994-a52485f12436','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701',1,'26d95005-6896-4f99-8069-46ba633cf3d2','2026-11-16','2026-12-10T18:40:20.314Z');
INSERT INTO program_activations VALUES('5dd4f098-02fe-4873-9994-a52485f12436','49cde122-f380-42cc-9126-e8f3815c10f9',1,'5542aa27-a0b9-4116-8826-7b12df380dc5','2026-12-10','2026-12-10T20:02:08.709Z');
CREATE TABLE private_notes (
  owner TEXT NOT NULL REFERENCES users(id),
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  ciphertext TEXT NOT NULL, "createdAt" TEXT,
  PRIMARY KEY (owner, id)
) STRICT;
INSERT INTO private_notes VALUES('5dd4f098-02fe-4873-9994-a52485f12436','6500823e-c65b-4a92-8a95-8f14910cb39d','2026-09-03','qlu4sHV8N+kknzsb:fEmUVFVMdCfT16gRi7f2ng==:T0AQ0X6GY2eKuUylJVxfKa99xR77EX6Dz2yIc2t3UxB4DlF0qukMg97TyG9fXeQrhWB7muiB4EjzGt8s4npIatd5HoF6fOkgKLFBw15jT+3QNOYxQ65Rs9fFcepLQdvAdvavaM7Rm/nuO7i1/iDPgVuHCfeS5N34I5eJQX7ofyRyCw0=','2026-12-10T19:12:36.382Z');
INSERT INTO private_notes VALUES('5dd4f098-02fe-4873-9994-a52485f12436','73fecb9c-54ec-460f-a98d-2fd3edeaa28a','2026-11-16','kU/ljFka/y1ipFNB:B2yzbe2z7tDMv0MiIqvuaw==:HyZ3Jg9yWELsserR+loBgW+UH/gtjvU6KmQgzPx0hwOVOh/FshQOSgvcv+5Si5FKzekOrhHNNoAqK9j5jdIbtG2NAT1UB9ECQQznOlz64LbpBE90aVmJCGNhpi/cuX2AizNCpcLfsF9m2BIBLE3bujV3gkHe','2026-12-10T19:12:36.382Z');
INSERT INTO private_notes VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ebc735bf-c127-4383-9ecd-9eafa21c706c','2026-12-09','ZJpxmMPKuD325A7K:mPn9pRCd2AvpJQ6Ufo0evw==:YlRYfoCeesNYxVKV7gWjLzsY4d3DHj7ok7MexFzvIbph+mC8COVSfcwysuXgR0a66jAT1tsouhuvPne5wCW+TFSsOQpUKr9ga1a9/F7+HgSoi3cIrhmQyqiQEkklTHfbKixVlEcVmz5vC9CZukuc3qZThKDzmI50UQDz52MmfpcXd8mvKj7+cQ==','2026-12-10T19:12:36.383Z');
CREATE TABLE private_note_credentials (
  owner TEXT PRIMARY KEY REFERENCES users(id),
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL
) STRICT;
INSERT INTO private_note_credentials VALUES('5dd4f098-02fe-4873-9994-a52485f12436','0170585336cb1341382281a64e26f9123e3972fba5ffd87a435fddd0f74fa1be','e41be01711fbd34092184e061c9dde16459659d210e889f9cb4f94f213221a7e');
CREATE TABLE program_periods (
  owner TEXT NOT NULL, id TEXT NOT NULL, "programId" TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT,
  days TEXT NOT NULL, minutes TEXT NOT NULL,
  PRIMARY KEY(owner,id), FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id), CHECK("end">=start)
) STRICT;
INSERT INTO program_periods VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2dc2f8aa-16ee-4595-a7b7-3dd89002ecd8','ppl','2026-09-01','2026-11-15','3-4','60-85');
INSERT INTO program_periods VALUES('5dd4f098-02fe-4873-9994-a52485f12436','9115970e-a784-487c-af39-1abf3ec64b0b','dd212ab1-2b1e-4603-8b94-bbcf4e5c4701','2026-11-16','2026-12-09','3-4','60-90');
INSERT INTO program_periods VALUES('5dd4f098-02fe-4873-9994-a52485f12436','f230aae6-8f56-4504-83d9-83b9fd7642c0','49cde122-f380-42cc-9126-e8f3815c10f9','2026-12-10',NULL,'3','60-90');
CREATE INDEX version_lookup ON program_versions(owner,"programId",date DESC,"createdAt" DESC,id DESC);
CREATE INDEX workouts_date ON workouts(owner,date,"createdAt",id);
CREATE INDEX measurements_date ON measurements(owner,date,"createdAt",id);
CREATE INDEX stages_start ON nutrition_stages(owner,start);
CREATE UNIQUE INDEX program_version_number ON program_versions(owner,"programId",number);
CREATE INDEX program_activation_date ON program_activations(owner,"programId",date DESC,position DESC);
CREATE INDEX program_activation_version ON program_activations(owner,"programId","versionId",position DESC);
CREATE INDEX periods_start ON program_periods(owner,start);
ALTER TABLE program_periods ADD COLUMN "endExclusive" INTEGER NOT NULL DEFAULT 0 CHECK("endExclusive" IN (0,1));
UPDATE program_periods SET "end"='2026-12-10',"endExclusive"=1 WHERE "end"='2026-12-09';
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-11');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-11',8,7707,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','7448c2b3-c1b1-4f94-ae84-23bda607c12f','2026-12-12','2026-12-12T18:20:00.000Z','alt-legs','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',3,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-12');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-12',6.5,7844,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1db335f7-869f-4e9b-8d01-d0f582885ae8','2026-12-12','','2026-12-12T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','1db335f7-869f-4e9b-8d01-d0f582885ae8','weight',86.3);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','a5e6a135-cc5b-4668-a0d7-b9e170c10b62','2026-12-14','2026-12-14T18:20:00.000Z','alt-torso','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',4,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-14');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-14',8.25,8118,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-15');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-15',7.5,8255,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','4607c302-8c00-4579-99ac-2dd9bd94acfd','2026-12-15','','2026-12-15T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','4607c302-8c00-4579-99ac-2dd9bd94acfd','weight',86.1);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','bc2e7cf6-6f12-4604-809d-0f4f70797fa8','2026-12-16','2026-12-16T18:20:00.000Z','alt-arms','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',4,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-16');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-16',8,8392,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-17');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-17',6.5,8529,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','03bd27f7-12e1-4015-ac4c-9934251e23d5','2026-12-18','2026-12-18T18:20:00.000Z','alt-legs','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',2,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-18');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-18',7,8666,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','570f7a44-85ac-47fa-afe1-d369345f5d78','2026-12-18','','2026-12-18T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','570f7a44-85ac-47fa-afe1-d369345f5d78','weight',86.4);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-19',8.25,8803,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','b7951289-bcc7-4eb1-8208-7f8f73a65870','2026-12-20','2026-12-20T18:20:00.000Z','alt-torso','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',3,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-20');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-20',7.5,8940,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','7d44d310-b7ba-4494-b307-7b6d2430811a','2026-12-20','','2026-12-20T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','7d44d310-b7ba-4494-b307-7b6d2430811a','weight',86.6);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-21');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-21',8,9077,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','b7f028e3-fc25-4250-8608-16d0f65e332c','2026-12-21','','2026-12-21T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','b7f028e3-fc25-4250-8608-16d0f65e332c','weight',86.5);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','9616dca0-754d-476f-b4f4-201b334a7910','2026-12-22','2026-12-22T18:20:00.000Z','alt-arms','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',3,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-22');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-22',6.5,9214,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-23');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-23',7,9351,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','9104fbfd-e870-47b2-933c-915153253703','2026-12-24','2026-12-24T18:20:00.000Z','alt-legs','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',4,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-24');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-24',8.25,9488,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ade61a75-d5fe-4f8e-8fbe-b72710d0e99b','2026-12-24','','2026-12-24T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','ade61a75-d5fe-4f8e-8fbe-b72710d0e99b','weight',86.7);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-25');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-25',7.5,9625,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','e21cb4c3-83c1-4fea-8c30-4cb0decbc5d6','2026-12-26','2026-12-26T18:20:00.000Z','alt-torso','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',4,'',NULL,0);
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-26',8,9762,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-27');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-27',6.5,9899,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','9c48d473-7de4-4550-ab5c-e4f14a1b1666','2026-12-27','','2026-12-27T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','9c48d473-7de4-4550-ab5c-e4f14a1b1666','weight',86.4);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','c7fe546a-bf75-45c7-9aeb-cc83c621ff2c','2026-12-28','2026-12-28T18:20:00.000Z','alt-arms','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',2,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-28');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-28',7,10036,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-29');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-29',8.25,6273,'',NULL,0);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','15e656ad-126a-4122-808d-b7b23c15e634','2026-12-30','2026-12-30T18:20:00.000Z','alt-legs','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',3,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-30');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-30',7.5,6410,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','45544705-57c5-47d7-86bc-a73d70f730cc','2026-12-30','','2026-12-30T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','45544705-57c5-47d7-86bc-a73d70f730cc','weight',86.8);
INSERT INTO workouts VALUES('5dd4f098-02fe-4873-9994-a52485f12436','dadb2c10-fe91-4c2d-9753-abdee96e928e','2026-12-31','2026-12-31T18:20:00.000Z','alt-torso','49cde122-f380-42cc-9126-e8f3815c10f9','5542aa27-a0b9-4116-8826-7b12df380dc5',4,'',NULL,0);
INSERT INTO nutrition_days VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-31');
INSERT INTO recovery_entries VALUES('5dd4f098-02fe-4873-9994-a52485f12436','2026-12-31',8,6547,'',NULL,0);
INSERT INTO measurements VALUES('5dd4f098-02fe-4873-9994-a52485f12436','96d49aeb-76b6-43f8-a4f0-6ffb1307d9a8','2026-12-31','','2026-12-31T07:00:00.000Z',NULL,0);
INSERT INTO measurement_values VALUES('5dd4f098-02fe-4873-9994-a52485f12436','96d49aeb-76b6-43f8-a4f0-6ffb1307d9a8','weight',86.6);
COMMIT;
PRAGMA user_version = 13;
