CREATE TABLE programs_new (
  owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(owner,id)
) STRICT;
INSERT INTO programs_new SELECT p.owner,p.id,t.name FROM programs p JOIN program_templates t ON t.id=p.id;

CREATE TABLE program_days_new (
  owner TEXT NOT NULL, "programId" TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY(owner,id), UNIQUE(owner,"programId",id),
  FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id)
) STRICT;
INSERT INTO program_days_new SELECT d.owner,d."programId",d.id,t.name
  FROM program_days d JOIN program_template_days t ON t.id=d.id AND t."programId"=d."programId";

DROP TABLE program_days;
DROP TABLE programs;
ALTER TABLE programs_new RENAME TO programs;
ALTER TABLE program_days_new RENAME TO program_days;

CREATE TEMP TABLE deleted_versions AS
SELECT v.owner,v.id,v."programId" FROM program_versions v JOIN program_templates p ON p.id=v."programId"
WHERE v.hidden=1 OR p.hidden=1;
UPDATE workouts SET "versionId"=NULL WHERE EXISTS (
  SELECT 1 FROM deleted_versions v WHERE v.owner=workouts.owner AND v.id=workouts."versionId"
);
DELETE FROM program_activations WHERE EXISTS (
  SELECT 1 FROM deleted_versions v WHERE v.owner=program_activations.owner AND v.id=program_activations."versionId"
);
DELETE FROM program_versions WHERE EXISTS (
  SELECT 1 FROM deleted_versions v WHERE v.owner=program_versions.owner AND v.id=program_versions.id
);
DROP TABLE deleted_versions;

CREATE TEMP TABLE deleted_days AS
SELECT d.id,d."programId" FROM program_template_days d JOIN program_templates p ON p.id=d."programId"
WHERE (d.hidden=1 OR p.hidden=1) AND d.id<>'accessory-routine';
UPDATE program_versions AS v SET days=(
  SELECT coalesce(json_group_object(j.key,j.value),'{}') FROM json_each(v.days) j
  WHERE NOT EXISTS (SELECT 1 FROM deleted_days d WHERE d.id=j.key AND d."programId"=v."programId")
)
WHERE EXISTS (SELECT 1 FROM deleted_days d WHERE d."programId"=v."programId");
DELETE FROM program_template_days WHERE id IN (SELECT id FROM deleted_days);
DELETE FROM program_templates WHERE hidden=1 AND id<>'accessory-routine';
DELETE FROM program_days AS d WHERE NOT EXISTS (SELECT 1 FROM program_template_days t WHERE t.id=d.id)
  AND NOT EXISTS (SELECT 1 FROM workouts w WHERE w.owner=d.owner AND w."dayId"=d.id);
DELETE FROM programs AS p WHERE NOT EXISTS (SELECT 1 FROM program_templates t WHERE t.id=p.id)
  AND NOT EXISTS (SELECT 1 FROM program_days d WHERE d.owner=p.owner AND d."programId"=p.id)
  AND NOT EXISTS (SELECT 1 FROM program_periods t WHERE t.owner=p.owner AND t."programId"=p.id);
DROP TABLE deleted_days;
