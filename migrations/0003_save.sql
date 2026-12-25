-- One learner's progress, the same on all their devices: gzipped JSON in base64.
CREATE TABLE saves (
  user TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  -- Goes up with every change; a device that has not seen the latest one must merge it first.
  rev INTEGER NOT NULL,
  data TEXT NOT NULL
);
