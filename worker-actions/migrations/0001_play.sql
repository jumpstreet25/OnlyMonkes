-- Play counts across the four games (2026-12-22). One row per player per game per UTC day; the
-- worker writes it from inside each game's verified run submit, never from a client call.
-- holder = sha256("om-play:" + wallet) (40 hex), or a tester key; no wallet or inbox is stored.
CREATE TABLE IF NOT EXISTS plays (
  holder TEXT NOT NULL,
  game   TEXT NOT NULL,
  day    TEXT NOT NULL,
  n      INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (holder, game, day)
);
CREATE INDEX IF NOT EXISTS plays_day ON plays (day);
CREATE TABLE IF NOT EXISTS players (
  holder TEXT PRIMARY KEY,
  name   TEXT,
  monke  INTEGER,
  tester INTEGER NOT NULL DEFAULT 0,
  seen   TEXT NOT NULL
);
