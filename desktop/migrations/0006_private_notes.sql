CREATE TABLE private_notes (
  owner TEXT NOT NULL REFERENCES users(id),
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  PRIMARY KEY (owner, id)
) STRICT;
