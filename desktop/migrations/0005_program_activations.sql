ALTER TABLE program_versions ADD COLUMN number INTEGER NOT NULL DEFAULT 0;
WITH numbered AS (
  SELECT owner,id,row_number() OVER (
    PARTITION BY owner,"programId" ORDER BY hidden,"createdAt",id
  ) AS number
  FROM program_versions
)
UPDATE program_versions AS v
SET number=(SELECT n.number FROM numbered n WHERE n.owner=v.owner AND n.id=v.id);
CREATE UNIQUE INDEX program_version_number ON program_versions(owner,"programId",number);
CREATE TABLE program_activations (
  owner TEXT NOT NULL, "programId" TEXT NOT NULL, position INTEGER NOT NULL,
  "versionId" TEXT NOT NULL, date TEXT NOT NULL, "activatedAt" TEXT NOT NULL,
  PRIMARY KEY(owner,"programId",position),
  FOREIGN KEY(owner,"programId","versionId") REFERENCES program_versions(owner,"programId",id)
) STRICT;
INSERT INTO program_activations(owner,"programId",position,"versionId",date,"activatedAt")
SELECT owner,"programId",row_number() OVER (
  PARTITION BY owner,"programId" ORDER BY "createdAt",id
),id,date,"createdAt"
FROM program_versions;
CREATE INDEX program_activation_date ON program_activations(owner,"programId",date DESC,position DESC);
CREATE INDEX program_activation_version ON program_activations(owner,"programId","versionId",position DESC);
