-- The team's pilot pipeline: where each request stands, the team's notes, and the clinics that join a pilot.
-- Statuses for a request: new, replied, call, interested, enrolled, declined.
ALTER TABLE signups ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE signups ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
ALTER TABLE signups ADD COLUMN site_code TEXT NOT NULL DEFAULT '';
UPDATE signups SET status = 'replied' WHERE status = 'contacted';

-- A clinic that joined a pilot. The code (S01, S02, ...) labels the site's study records; the pilot app
-- never sends anything back, so this table holds only what the team needs to run the site.
-- Closed sites are deleted two years after they close (21 CFR 812.140 keeps study records that long).
CREATE TABLE sites (
  code          TEXT PRIMARY KEY,                    -- S01, S02, ...
  created_at    TEXT NOT NULL,
  signup_id     TEXT NOT NULL DEFAULT '',            -- the request it came from, if any
  clinic        TEXT NOT NULL,
  contact_name  TEXT NOT NULL,
  contact_email TEXT NOT NULL COLLATE NOCASE,
  study_ref     TEXT NOT NULL DEFAULT '',            -- the IRB's protocol number, once approved
  status        TEXT NOT NULL DEFAULT 'setup',       -- setup, active, closed
  app_users     TEXT NOT NULL DEFAULT '',            -- work emails allowed to sign in to the pilot app, one per line
  notes         TEXT NOT NULL DEFAULT '',
  updated_at    TEXT NOT NULL DEFAULT '',
  closed_at     TEXT NOT NULL DEFAULT ''
);
