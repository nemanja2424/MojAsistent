-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/013_chat_model.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Svaki chat pamti svoj model i razmisljanje. Prazno je dok se u starom chatu ne izabere ili ne posalje pitanje.
ALTER TABLE chats
  ADD COLUMN model  text NOT NULL DEFAULT '',         -- id iz chat-models.ts ili gpt:...
  ADD COLUMN effort text NOT NULL DEFAULT '',         -- nivo razmisljanja ChatGPT modela
  ADD COLUMN think  boolean NOT NULL DEFAULT false;   -- razmisljanje NVIDIA modela

INSERT INTO schema_migrations (version) VALUES ('013_chat_model');
COMMIT;
