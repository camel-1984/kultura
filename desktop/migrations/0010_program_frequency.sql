ALTER TABLE program_periods RENAME TO program_periods_old;
CREATE TABLE program_periods (
  owner TEXT NOT NULL, id TEXT NOT NULL, "programId" TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT,
  days TEXT NOT NULL, minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
  PRIMARY KEY(owner,id), FOREIGN KEY(owner,"programId") REFERENCES programs(owner,id), CHECK("end">=start)
) STRICT;
INSERT INTO program_periods (owner,id,"programId",start,"end",days,minutes)
  SELECT owner,id,"programId",start,"end",CAST(days AS TEXT),minutes FROM program_periods_old;
DROP TABLE program_periods_old;
CREATE INDEX periods_start ON program_periods(owner,start);
