-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/023_rajka_memory.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Sta je Rajka zapamtila o korisniku. `rejected` je ono sto je korisnik ponistio ili obrisao, da ga ne upise ponovo,
-- a `merged` ono sto je spojeno sa drugom stavkom.
CREATE TABLE rajka_memories (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  content    text NOT NULL CHECK (btrim(content) <> '' AND length(content) <= 300),
  state      text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'rejected', 'merged')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rajka_memories_user_idx ON rajka_memories (user_id, state);

-- Sta je promenjeno posle kog odgovora, da pise ispod njega i da moze da se ponisti. Vidi ga samo taj nalog.
-- `offer` je pravilo koje ceka da ga korisnik potvrdi, a `problem` objasnjenje zasto trazeno nije zapamceno.
CREATE TABLE rajka_memory_changes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message_id bigint NOT NULL REFERENCES chat_messages (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('add', 'update', 'merge', 'forget', 'rule', 'offer', 'problem')),
  memory_id  bigint REFERENCES rajka_memories (id) ON DELETE CASCADE,
  other_id   bigint REFERENCES rajka_memories (id) ON DELETE SET NULL,
  old_text   text NOT NULL DEFAULT '',
  new_text   text NOT NULL,
  is_undone  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind IN ('add', 'update', 'merge', 'forget')) = (memory_id IS NOT NULL))
);
CREATE INDEX rajka_memory_changes_message_idx ON rajka_memory_changes (message_id);

INSERT INTO schema_migrations (version) VALUES ('023_rajka_memory');
COMMIT;
