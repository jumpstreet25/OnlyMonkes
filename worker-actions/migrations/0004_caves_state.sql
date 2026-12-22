-- MonkeCaves per-player state and markers (2026-12-22, phase 1 of moving off KV's 1,000-writes-a-day limit).
-- holder = the caves id (sha256 of "om-caves:" + wallet, 40 hex) or a tester key; no wallet is stored.
-- A player's caves_player row is copied from their KV keys the first time D1 sees them (src/cavesState.ts).
CREATE TABLE IF NOT EXISTS caves_player (
  holder      TEXT PRIMARY KEY,
  top_cave    INTEGER NOT NULL DEFAULT 0,
  earned      INTEGER NOT NULL DEFAULT 0,
  paid        INTEGER NOT NULL DEFAULT 0,
  streak_d    TEXT,
  streak_n    INTEGER NOT NULL DEFAULT 0,
  streak_best INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS caves_day (
  holder TEXT NOT NULL,
  day    TEXT NOT NULL,
  caves  TEXT NOT NULL,
  total  INTEGER NOT NULL,
  PRIMARY KEY (holder, day)
);
CREATE TABLE IF NOT EXISTS caves_weekly (
  week   TEXT NOT NULL,
  holder TEXT NOT NULL,
  PRIMARY KEY (week, holder)
);
CREATE TABLE IF NOT EXISTS caves_marks (
  k  TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS caves_nonce (
  k   TEXT PRIMARY KEY,
  exp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS caves_nonce_exp ON caves_nonce (exp);
