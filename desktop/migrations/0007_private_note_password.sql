CREATE TABLE private_note_credentials (
  owner TEXT PRIMARY KEY REFERENCES users(id),
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL
) STRICT;
