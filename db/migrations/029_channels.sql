-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/029_channels.sql
SET client_encoding = 'UTF8';
BEGIN;

-- `main` je „Sve“, glavni razgovor koji svaki nalog ima jedan i samo za sebe. `channel` je stalan razgovor o jednoj temi.
-- U kanalu `summary` nisu poruke koje se vise ne salju, nego beleske o celom kanalu, do poruke notes_until.
ALTER TABLE chats
  ADD COLUMN kind        text NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat', 'channel', 'main')),
  ADD COLUMN icon        text NOT NULL DEFAULT '',
  ADD COLUMN purpose     text NOT NULL DEFAULT '' CHECK (length(purpose) <= 2000), -- sta Rajka u kanalu treba da zna
  ADD COLUMN notes_until bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT chats_main_private CHECK (kind <> 'main' OR is_private),
  ADD CONSTRAINT chats_incognito_plain CHECK (kind = 'chat' OR NOT is_incognito);
CREATE UNIQUE INDEX chats_main_idx ON chats (owner_id) WHERE kind = 'main';

-- Odgovor iz „Sve“ koji po temi lici na neki kanal, dok ga korisnik ne premesti ili ne odbije.
ALTER TABLE chat_messages ADD COLUMN fits_chat_id bigint REFERENCES chats (id) ON DELETE SET NULL;
CREATE INDEX chat_messages_fits_idx ON chat_messages (fits_chat_id) WHERE fits_chat_id IS NOT NULL;

-- Dokle je ko procitao kanal.
CREATE TABLE chat_reads (
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  chat_id    bigint NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
  message_id bigint NOT NULL,
  PRIMARY KEY (user_id, chat_id)
);
CREATE INDEX chat_reads_chat_idx ON chat_reads (chat_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_reads TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('029_channels');
COMMIT;
