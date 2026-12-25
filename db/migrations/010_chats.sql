-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/010_chats.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Razgovori sa Rajkom. Privatan vidi samo vlasnik, a u ostalima svi nalozi citaju i pisu.
CREATE TABLE chats (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id   bigint NOT NULL REFERENCES users (id),
  title      text NOT NULL DEFAULT '', -- prazno dok AI ne prepozna temu; upisano ime se vise ne menja samo
  is_private boolean NOT NULL DEFAULT true,
  pinned_at  timestamptz,
  busy_until timestamptz, -- dok Rajka odgovara; istice samo ako se server u medjuvremenu ugasi
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now() -- poslednja poruka
);
CREATE INDEX chats_owner_idx ON chats (owner_id, updated_at DESC);

CREATE TABLE chat_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_id    bigint NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('user', 'assistant')),
  author_id  bigint REFERENCES users (id),
  content    text NOT NULL CHECK (content <> ''),
  is_partial boolean NOT NULL DEFAULT false, -- odgovor je zaustavljen ili prekinut
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'user') = (author_id IS NOT NULL))
);
CREATE INDEX chat_messages_chat_idx ON chat_messages (chat_id, id);

GRANT SELECT, INSERT, UPDATE, DELETE ON chats, chat_messages TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('010_chats');
COMMIT;
