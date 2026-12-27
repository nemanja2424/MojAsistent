-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/026_reminders.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Svi podsetnici, i samostalni i oni uz obaveze. Server svakog minuta gleda samo ovu tabelu.
-- `remind_at` je vreme sa sata u zoni iz `settings`, pa """petkom u 18h""" ostaje u 18h i kad se pomera sat.
CREATE TABLE reminders (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id   bigint NOT NULL REFERENCES users (id),
  is_private boolean NOT NULL DEFAULT false, -- zajednicki stize svima
  item_id    bigint UNIQUE REFERENCES items (id) ON DELETE CASCADE, -- prazno: samostalan
  title      text NOT NULL CHECK (btrim(title) <> ''),
  note       text NOT NULL DEFAULT '',
  remind_at  timestamp NOT NULL, -- kod ponavljanja sledeci put
  sent_at    timestamptz,
  -- Pravilo ima samo samostalan podsetnik koji se ponavlja. Stalna obaveza ima podsetnik za svaki termin.
  freq       text CHECK (freq IN ('weekly', 'monthly')),
  weekdays   smallint[],
  month_day  smallint CHECK (month_day BETWEEN 1 AND 31),
  ends_on    date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (item_id IS NULL OR freq IS NULL),
  CHECK (freq IS NOT NULL OR ends_on IS NULL),
  CHECK (weekdays IS NULL OR (cardinality(weekdays) > 0 AND array_position(weekdays, NULL) IS NULL
         AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[])),
  CHECK ((freq IS NOT DISTINCT FROM 'weekly') = (weekdays IS NOT NULL)),
  CHECK ((freq IS NOT DISTINCT FROM 'monthly') = (month_day IS NOT NULL))
);
CREATE INDEX reminders_due_idx ON reminders (remind_at) WHERE sent_at IS NULL;
CREATE TRIGGER reminders_updated_at BEFORE UPDATE ON reminders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Kolone za podsetnike iz 001 jos nisu koriscene. Podsetnik obaveze se menja ovde, a red u `reminders` pravi okidac ispod.
DROP INDEX items_reminder_idx;
ALTER TABLE items DROP COLUMN reminded_at;
ALTER TABLE items ALTER COLUMN remind_at TYPE timestamp USING remind_at AT TIME ZONE 'Europe/Belgrade';

-- Podsetnik za svaki termin stalne obaveze: koliko dana posle njenog datuma (-1 je dan ranije) i u koliko sati.
ALTER TABLE series
  ADD COLUMN remind_days integer,
  ADD COLUMN remind_time time,
  ADD CHECK ((remind_days IS NULL) = (remind_time IS NULL));

-- Drzi podsetnik u skladu sa obavezom, ma odakle ona bila promenjena: iz aplikacije, od Rajke ili kad se izmena ponisti.
CREATE FUNCTION sync_item_reminder() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Zatvorena obaveza ne podseca, a ne pravi se ni podsetnik za vreme koje je vec proslo.
  IF NEW.remind_at IS NULL OR NEW.status <> 'open'
     OR (NEW.remind_at <= now() AT TIME ZONE (SELECT timezone FROM settings)
         AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.item_id = NEW.id AND r.remind_at = NEW.remind_at)) THEN
    DELETE FROM reminders WHERE item_id = NEW.id AND sent_at IS NULL;
    RETURN NULL;
  END IF;
  INSERT INTO reminders AS r (owner_id, is_private, item_id, title, remind_at)
  VALUES (NEW.owner_id, NEW.is_private, NEW.id, NEW.title, NEW.remind_at)
  ON CONFLICT (item_id) DO UPDATE SET
    owner_id = excluded.owner_id, is_private = excluded.is_private, title = excluded.title, remind_at = excluded.remind_at,
    -- Na novo vreme se salje ponovo, a zbog novog naziva ne.
    sent_at = CASE WHEN r.remind_at = excluded.remind_at THEN r.sent_at END;
  RETURN NULL;
END $$;
CREATE TRIGGER items_reminder_added AFTER INSERT ON items
  FOR EACH ROW WHEN (NEW.remind_at IS NOT NULL) EXECUTE FUNCTION sync_item_reminder();
CREATE TRIGGER items_reminder_changed AFTER UPDATE ON items
  FOR EACH ROW WHEN ((OLD.remind_at, OLD.status, OLD.title, OLD.owner_id, OLD.is_private)
                     IS DISTINCT FROM (NEW.remind_at, NEW.status, NEW.title, NEW.owner_id, NEW.is_private))
  EXECUTE FUNCTION sync_item_reminder();

-- Rajka dodaje, menja i brise i samostalne podsetnike.
ALTER TABLE rajka_changes ADD COLUMN reminder_id bigint REFERENCES reminders (id) ON DELETE SET NULL;
ALTER TABLE rajka_changes DROP CONSTRAINT rajka_changes_kind_check;
ALTER TABLE rajka_changes ADD CONSTRAINT rajka_changes_kind_check CHECK (kind IN (
  'add', 'move', 'edit', 'finish', 'reopen', 'drop', 'delete', 'follow', 'repeat', 'stop', 'check', 'uncheck',
  'habit_add', 'habit_edit', 'habit_archive', 'habit_restore', 'habit_delete',
  'reminder_add', 'reminder_edit', 'reminder_delete'
));
-- Raniji zapisi celih redova pominju sklonjenu kolonu, pa bi """Ponisti""" mislio da je obaveza promenjena.
UPDATE rajka_changes SET before = jsonb_set(before, '{items}', (SELECT coalesce(jsonb_agg(e - 'reminded_at'), '[]') FROM jsonb_array_elements(before->'items') e))
  WHERE jsonb_typeof(before->'items') = 'array';
UPDATE rajka_changes SET after = jsonb_set(after, '{items}', (SELECT coalesce(jsonb_agg(e - 'reminded_at'), '[]') FROM jsonb_array_elements(after->'items') e))
  WHERE jsonb_typeof(after->'items') = 'array';

INSERT INTO schema_migrations (version) VALUES ('026_reminders');
COMMIT;
