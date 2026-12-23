-- The dermatoscopes (and any other kit) the team lends to pilot clinics: what we own, where each one is, and
-- where it has been. No patient information, and nothing about a clinic beyond its site code.
CREATE TABLE equipment (
  tag        TEXT PRIMARY KEY,                 -- D01, D02, ...: write it on the device
  created_at TEXT NOT NULL,
  model      TEXT NOT NULL,                    -- maker and model
  connects   TEXT NOT NULL,                    -- phone, usb, own_app
  serial     TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'ready',    -- ready, lent, check, lost, retired
  site_code  TEXT NOT NULL DEFAULT '',         -- the site that has it, while lent
  lent_at    TEXT NOT NULL DEFAULT '',
  notes      TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE equipment_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  tag       TEXT NOT NULL,
  at        TEXT NOT NULL,
  event     TEXT NOT NULL,                     -- added, lent, returned, ready, check, lost, retired
  site_code TEXT NOT NULL DEFAULT ''
);
CREATE INDEX equipment_log_tag ON equipment_log (tag, id);
CREATE INDEX equipment_site ON equipment (site_code);
