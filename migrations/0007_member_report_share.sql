-- A single, revocable live-report link. Store a random key id and optional PIN
-- HMAC, not the link credential itself. No existing tables are modified.
CREATE TABLE member_report_share (
  id INTEGER PRIMARY KEY CHECK(id=1),
  key_id TEXT,
  pin_hash TEXT,
  expires_on TEXT,
  show_attendance INTEGER NOT NULL DEFAULT 1 CHECK(show_attendance IN(0,1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO member_report_share(id) VALUES (1);
