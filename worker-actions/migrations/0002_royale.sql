-- Royale lifetime tally per player (2026-12-22): matches finished, matches won, kills.
-- Same holder key as plays (sha256 "om-play:" + wallet). Written once per human at match end.
CREATE TABLE IF NOT EXISTS royale_stats (
  holder  TEXT PRIMARY KEY,
  matches INTEGER NOT NULL DEFAULT 0,
  wins    INTEGER NOT NULL DEFAULT 0,
  kills   INTEGER NOT NULL DEFAULT 0
);
