CREATE TABLE users (
  id TEXT PRIMARY KEY,
  -- Google's own id for the account. Its name and email are never stored.
  google TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL
);

CREATE TABLE sessions (
  -- SHA-256 of the cookie, so a copy of this table signs nobody in.
  hash TEXT PRIMARY KEY,
  user TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user);
CREATE INDEX sessions_expires ON sessions (expires);
