-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/024_rajka_changes.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Sta je Rajka promenila u obavezama i navikama, da pise ispod odgovora i da moze da se ponisti. Vidi ga samo taj nalog.
-- Vezano je za pitanje, a ne za odgovor: ostaje i kad se odgovor zaustavi, i nov odgovor na isto pitanje ga ne ponavlja.
-- `request` je proveren obrazac, a `before` i `after` samo polja koja se menjaju. Dok je `pending`, nista nije upisano.
CREATE TABLE rajka_changes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  question_id bigint NOT NULL REFERENCES chat_messages (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('add', 'move', 'edit', 'finish', 'reopen', 'check', 'uncheck')),
  item_id     bigint REFERENCES items (id) ON DELETE SET NULL,
  series_id   bigint REFERENCES series (id) ON DELETE SET NULL,
  habit_id    bigint REFERENCES habits (id) ON DELETE SET NULL,
  title       text NOT NULL,
  details     text NOT NULL DEFAULT '',
  request     jsonb NOT NULL,
  before      jsonb NOT NULL DEFAULT '{}',
  after       jsonb NOT NULL DEFAULT '{}',
  state       text NOT NULL CHECK (state IN ('done', 'pending', 'undone', 'cancelled')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rajka_changes_question_idx ON rajka_changes (question_id);

INSERT INTO schema_migrations (version) VALUES ('024_rajka_changes');
COMMIT;
