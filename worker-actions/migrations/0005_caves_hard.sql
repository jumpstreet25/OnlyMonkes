-- MonkeCaves HARD mode (2026-12-30): which caves a player has beaten on Hard. One row per player per cave, ever:
-- it pays the first-clear bonus once and, with all ten, earns the Crown gun finish (src/caves.ts, src/cavesState.ts).
-- holder = the same id as caves_player (0004); no wallet is stored.
CREATE TABLE IF NOT EXISTS caves_hard (
  holder TEXT NOT NULL,
  cave   INTEGER NOT NULL,
  at     INTEGER NOT NULL,
  PRIMARY KEY (holder, cave)
);
