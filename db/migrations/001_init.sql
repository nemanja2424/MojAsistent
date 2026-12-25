-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/001_init.sql
SET client_encoding = 'UTF8';
BEGIN;

CREATE TABLE schema_migrations (
  version    text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE settings (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id), -- dozvoljava samo jedan red
  day_ends_at time NOT NULL DEFAULT '05:00',
  timezone    text NOT NULL DEFAULT 'Europe/Belgrade',
  theme       text NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light', 'system'))
);

CREATE TABLE areas (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE CHECK (btrim(name) <> ''),
  color       text, -- popunjava se kad se odredi dizajn
  sort_order  integer NOT NULL DEFAULT 0,
  archived_at timestamptz
);

-- Dani u nedelji: 1 = ponedeljak ... 7 = nedelja
CREATE TABLE series (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title     text NOT NULL CHECK (btrim(title) <> ''),
  area_id   bigint REFERENCES areas (id) ON DELETE SET NULL,
  freq      text NOT NULL CHECK (freq IN ('weekly', 'monthly')),
  weekdays  smallint[],
  month_day smallint CHECK (month_day BETWEEN 1 AND 31),
  "time"    time,
  starts_on date NOT NULL,
  ends_on   date CHECK (ends_on >= starts_on),
  CHECK (weekdays IS NULL OR (cardinality(weekdays) > 0 AND array_position(weekdays, NULL) IS NULL
         AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[])),
  CHECK ((freq = 'weekly') = (weekdays IS NOT NULL)),
  CHECK ((freq = 'monthly') = (month_day IS NOT NULL))
);

CREATE TABLE items (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind            text NOT NULL DEFAULT 'task' CHECK (kind IN ('task', 'decision')),
  title           text NOT NULL CHECK (btrim(title) <> ''),
  note            text NOT NULL DEFAULT '',
  area_id         bigint REFERENCES areas (id) ON DELETE SET NULL,
  due_date        date, -- uvek stvarni kalendarski datum
  due_time        time,
  end_time        time,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dropped')),
  done_at         timestamptz,
  remind_at       timestamptz,
  reminded_at     timestamptz,
  series_id       bigint REFERENCES series (id) ON DELETE SET NULL,
  occurrence_date date, -- prvobitni termin u seriji, ostaje isti i kad se obaveza pomeri
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (due_time IS NULL OR due_date IS NOT NULL),
  CHECK (end_time IS NULL OR due_time IS NOT NULL),
  CHECK ((status = 'done') = (done_at IS NOT NULL)),
  CHECK (series_id IS NULL OR occurrence_date IS NOT NULL),
  UNIQUE (series_id, occurrence_date)
);
CREATE INDEX items_open_due_idx ON items (due_date, due_time) WHERE status = 'open';
CREATE INDEX items_reminder_idx ON items (remind_at) WHERE status = 'open' AND reminded_at IS NULL;

CREATE TABLE habits (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name              text NOT NULL CHECK (btrim(name) <> ''),
  area_id           bigint REFERENCES areas (id) ON DELETE SET NULL,
  schedule          text NOT NULL CHECK (schedule IN ('daily', 'weekdays', 'weekly_count')),
  weekdays          smallint[],
  weekly_target     smallint CHECK (weekly_target BETWEEN 1 AND 7),
  remind_time       time,
  last_reminded_day date,
  sort_order        integer NOT NULL DEFAULT 0,
  started_on        date NOT NULL,
  archived_at       timestamptz,
  CHECK (weekdays IS NULL OR (cardinality(weekdays) > 0 AND array_position(weekdays, NULL) IS NULL
         AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[])),
  CHECK ((schedule = 'weekdays') = (weekdays IS NOT NULL)),
  CHECK ((schedule = 'weekly_count') = (weekly_target IS NOT NULL))
);

CREATE TABLE habit_logs (
  habit_id bigint NOT NULL REFERENCES habits (id) ON DELETE CASCADE,
  day      date NOT NULL, -- dan po pravilu "dan se zavrsava u day_ends_at"
  done_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (habit_id, day)
);

CREATE TABLE push_subscriptions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  endpoint    text NOT NULL UNIQUE,
  p256dh      text NOT NULL,
  auth        text NOT NULL,
  device_name text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER items_updated_at BEFORE UPDATE ON items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO settings DEFAULT VALUES;
INSERT INTO areas (name, sort_order) VALUES
  ('ASI Solutions', 1), ('Čuvar', 2), ('Fakultet', 3), ('Kuća', 4), ('Lično', 5);

-- Aplikacija cita i menja podatke, ali ne menja strukturu baze.
GRANT USAGE ON SCHEMA public TO mojasistent_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mojasistent_app;
REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM mojasistent_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('001_init');
COMMIT;
