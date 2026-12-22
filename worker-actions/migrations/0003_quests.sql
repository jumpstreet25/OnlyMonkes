-- Weekly quest claims (2026-12-22): one row per player per ISO week per quest, so a claim can never
-- pay twice. holder = the same sha256("om-play:" + wallet) key as plays. quest = quest id or "bonus".
CREATE TABLE IF NOT EXISTS quest_claims (
  holder  TEXT NOT NULL,
  week    TEXT NOT NULL,
  quest   TEXT NOT NULL,
  bananas INTEGER NOT NULL,
  at      INTEGER NOT NULL,
  PRIMARY KEY (holder, week, quest)
);
