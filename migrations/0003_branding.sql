-- Add only one new table; existing participant, attendance and group data are unchanged.
CREATE TABLE app_branding (
  id INTEGER PRIMARY KEY CHECK(id=1),
  color TEXT NOT NULL DEFAULT '#065F46',
  logo_data TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO app_branding(id,color) VALUES (1,'#065F46');
