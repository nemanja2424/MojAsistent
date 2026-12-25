-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/004_users.sql
SET client_encoding = 'UTF8';
BEGIN;

CREATE TABLE users (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name              text NOT NULL CHECK (btrim(name) <> ''),
  is_admin          boolean NOT NULL DEFAULT false, -- dodaje naloge i ukida pristup
  password_hash     text,
  invite_hash       text, -- jednokratni kod kojim se bira lozinka
  invite_expires_at timestamptz,
  day_ends_at       time NOT NULL DEFAULT '05:00',
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK ((invite_hash IS NULL) = (invite_expires_at IS NULL))
);
CREATE UNIQUE INDEX users_name_idx ON users (lower(name));

-- Dosadasnja lozinka i kraj dana postaju Nemanjini.
INSERT INTO users (name, is_admin, password_hash, day_ends_at)
  SELECT 'Nemanja', true, password_hash, day_ends_at FROM settings;
ALTER TABLE settings DROP COLUMN password_hash, DROP COLUMN day_ends_at;

ALTER TABLE sessions ADD COLUMN user_id bigint REFERENCES users (id) ON DELETE CASCADE;
UPDATE sessions SET user_id = (SELECT id FROM users);
ALTER TABLE sessions ALTER COLUMN user_id SET NOT NULL;

DELETE FROM login_attempts;
ALTER TABLE login_attempts ADD COLUMN user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE;

-- owner_id NULL: oblast je zajednicka. Inace je vidi samo vlasnik.
ALTER TABLE areas ADD COLUMN owner_id bigint REFERENCES users (id);
UPDATE areas SET owner_id = (SELECT id FROM users) WHERE name <> 'ASI Solutions';
ALTER TABLE areas DROP CONSTRAINT areas_name_key;
CREATE UNIQUE INDEX areas_owner_name_idx ON areas (coalesce(owner_id, 0), name);

ALTER TABLE items
  ADD COLUMN owner_id   bigint REFERENCES users (id),
  ADD COLUMN is_private boolean NOT NULL DEFAULT false,
  ADD COLUMN closed_by  bigint REFERENCES users (id) ON DELETE SET NULL;
-- Sve upisano pre uvodjenja naloga ostaje privatno. updated_at se ne dira.
ALTER TABLE items DISABLE TRIGGER items_updated_at;
UPDATE items SET owner_id = u.id, is_private = true, closed_by = CASE WHEN status <> 'open' THEN u.id END
  FROM users u;
ALTER TABLE items ENABLE TRIGGER items_updated_at;
ALTER TABLE items ALTER COLUMN owner_id SET NOT NULL;

ALTER TABLE habits ADD COLUMN owner_id bigint REFERENCES users (id);
UPDATE habits SET owner_id = (SELECT id FROM users);
ALTER TABLE habits ALTER COLUMN owner_id SET NOT NULL;

INSERT INTO schema_migrations (version) VALUES ('004_users');
COMMIT;
