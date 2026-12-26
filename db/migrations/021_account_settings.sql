-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/021_account_settings.sql
SET client_encoding = 'UTF8';
BEGIN;

ALTER TABLE users
  ADD COLUMN start_page       text NOT NULL DEFAULT 'danas' CHECK (start_page IN ('danas', 'plan', 'rajka')),
  ADD COLUMN new_items_private boolean NOT NULL DEFAULT true,
  ADD COLUMN default_area_id  bigint REFERENCES areas (id) ON DELETE SET NULL;

-- Spisak prijavljenih uredjaja. `device` je kratak opis, npr. "Chrome, Android"; prazan je dok se uredjaj ne javi.
ALTER TABLE sessions
  ADD COLUMN id           bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  ADD COLUMN device       text,
  ADD COLUMN last_used_at timestamptz NOT NULL DEFAULT now();
UPDATE sessions SET last_used_at = created_at;

INSERT INTO schema_migrations (version) VALUES ('021_account_settings');
COMMIT;
