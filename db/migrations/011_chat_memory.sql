-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/011_chat_memory.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Sazetak starijeg dela razgovora. Poruke do summary_until Rajka vidi samo kroz njega.
ALTER TABLE chats
  ADD COLUMN summary        text NOT NULL DEFAULT '',
  ADD COLUMN summary_until  bigint NOT NULL DEFAULT 0,
  ADD COLUMN context_tokens integer NOT NULL DEFAULT 0 CHECK (context_tokens >= 0); -- posle poslednjeg odgovora

-- Uz fajl pitanje moze biti i bez teksta; to proverava aplikacija.
ALTER TABLE chat_messages DROP CONSTRAINT chat_messages_content_check;

CREATE TABLE chat_files (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id bigint NOT NULL REFERENCES chat_messages (id) ON DELETE CASCADE,
  name       text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('image', 'text')),
  image      bytea, -- uvek JPEG
  text       text,  -- izvucen tekst; sam fajl se ne cuva
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'image') = (image IS NOT NULL) AND (kind = 'text') = (text IS NOT NULL))
);
CREATE INDEX chat_files_message_idx ON chat_files (message_id, id);

GRANT SELECT, INSERT, UPDATE, DELETE ON chat_files TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('011_chat_memory');
COMMIT;
