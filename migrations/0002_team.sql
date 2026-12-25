CREATE TABLE teams (
  -- Also the secret in the invite link; it can be changed.
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created INTEGER NOT NULL
);

-- One team per account. Whoever has been in it longest leads it.
CREATE TABLE members (
  user TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  team TEXT NOT NULL REFERENCES teams (code) ON UPDATE CASCADE ON DELETE CASCADE,
  nick TEXT NOT NULL,
  -- 0 until the leader lets them in; then when that was.
  joined INTEGER NOT NULL DEFAULT 0,
  -- When their answers were last counted.
  synced INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX members_team ON members (team);

-- A word someone remembered in a week: one point. Kept for this week and the last one.
CREATE TABLE points (
  week INTEGER NOT NULL,
  user TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  -- The day it was counted, for the daily limit.
  day INTEGER NOT NULL,
  PRIMARY KEY (week, user, word)
) WITHOUT ROWID;
