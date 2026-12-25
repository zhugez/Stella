-- Which paper animal a member chose, from 0 to 19; -1 leaves it to the app. No two people let into a team have chosen the same.
ALTER TABLE members ADD COLUMN animal INTEGER NOT NULL DEFAULT -1;
