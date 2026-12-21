-- Invite codes for the pilot app: a clinician enters their work email and their site's code once, and
-- becomes one of the site's app users (sites.app_users). Only a hash of the code is kept; the admin shows
-- the code once, when it's made. Making a new code replaces the old one.
ALTER TABLE sites ADD COLUMN invite_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE sites ADD COLUMN invite_at TEXT NOT NULL DEFAULT '';
