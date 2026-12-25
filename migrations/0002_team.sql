CREATE TABLE teams (
  -- Also the secret in the invite link.
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created INTEGER NOT NULL
);

-- One team per account.
CREATE TABLE members (
  user TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  team TEXT NOT NULL REFERENCES teams (code) ON DELETE CASCADE,
  nick TEXT NOT NULL,
  joined INTEGER NOT NULL
);
CREATE INDEX members_team ON members (team);

-- A word someone remembered in a week: one point. Kept for this week and the last one.
CREATE TABLE points (
  week INTEGER NOT NULL,
  user TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  PRIMARY KEY (week, user, word)
) WITHOUT ROWID;
