ALTER TABLE program_versions ADD COLUMN number INTEGER;
WITH numbered AS (
  SELECT owner,id,row_number() OVER (
    PARTITION BY owner,"programId" ORDER BY hidden,"createdAt",id
  ) AS number
  FROM program_versions
)
UPDATE program_versions AS v
SET number=(SELECT n.number FROM numbered n WHERE n.owner=v.owner AND n.id=v.id);
CREATE UNIQUE INDEX program_version_number ON program_versions(owner,"programId",number);
ALTER TABLE program_versions ALTER COLUMN number SET NOT NULL;
CREATE TABLE program_activations (
  owner UUID NOT NULL, "programId" TEXT NOT NULL, position INTEGER NOT NULL,
  "versionId" UUID NOT NULL, date DATE NOT NULL, "activatedAt" TIMESTAMPTZ NOT NULL,
  PRIMARY KEY(owner,"programId",position),
  FOREIGN KEY(owner,"programId","versionId") REFERENCES program_versions(owner,"programId",id)
);
INSERT INTO program_activations(owner,"programId",position,"versionId",date,"activatedAt")
SELECT owner,"programId",row_number() OVER (
  PARTITION BY owner,"programId" ORDER BY "createdAt",id
),id,date,"createdAt"
FROM program_versions;
CREATE INDEX program_activation_date ON program_activations(owner,"programId",date DESC,position DESC);
CREATE INDEX program_activation_version ON program_activations(owner,"programId","versionId",position DESC);
