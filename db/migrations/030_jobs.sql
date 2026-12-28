-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/030_jobs.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Poslovi koje je Rajka podelila u jednom odgovoru, u kanalu ili u „Sve“. Kad se svi zavrse, nastavlja sama.
CREATE TABLE job_groups (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_id     bigint NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
  question_id bigint NOT NULL REFERENCES chat_messages (id) ON DELETE CASCADE, -- pitanje od koga je sve krenulo
  message_id  bigint REFERENCES chat_messages (id) ON DELETE SET NULL,         -- odgovor ispod kog stoji kartica
  owner_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,         -- u cije ime se radi
  state       text NOT NULL CHECK (state IN ('proposed', 'running', 'closing', 'done')),
  round       smallint NOT NULL DEFAULT 1 CHECK (round > 0), -- koji put zaredom deli poslove bez korisnika
  choice      jsonb NOT NULL,                                -- model, razmisljanje i internet izabrani u kanalu
  attempts    smallint NOT NULL DEFAULT 0,
  not_before  timestamptz,
  alive_at    timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_groups_chat_idx ON job_groups (chat_id, id);
CREATE INDEX job_groups_question_idx ON job_groups (question_id);
CREATE INDEX job_groups_message_idx ON job_groups (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX job_groups_open_idx ON job_groups (id) WHERE state IN ('running', 'closing');

CREATE TABLE jobs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id    bigint NOT NULL REFERENCES job_groups (id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (title <> ''),
  task        text NOT NULL CHECK (task <> ''), -- sta je Rajka napisala da treba da se uradi
  state       text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'running', 'done', 'failed', 'stopped')),
  steps       jsonb NOT NULL DEFAULT '[]',
  result      text NOT NULL DEFAULT '',
  sources     jsonb NOT NULL DEFAULT '[]',
  info        jsonb,
  problem     text NOT NULL DEFAULT '',
  attempts    smallint NOT NULL DEFAULT 0,
  not_before  timestamptz,
  alive_at    timestamptz, -- javlja se dok radi, pa se posao izgubljen pri gasenju servera pokrene ponovo
  started_at  timestamptz,
  finished_at timestamptz
);
CREATE INDEX jobs_group_idx ON jobs (group_id, id);
CREATE INDEX jobs_open_idx ON jobs (id) WHERE state IN ('waiting', 'running');

-- Odgovor koji je Rajka napisala sama, kad su poslovi iz te grupe zavrseni.
ALTER TABLE chat_messages ADD COLUMN job_group_id bigint REFERENCES job_groups (id) ON DELETE SET NULL;
CREATE INDEX chat_messages_job_group_idx ON chat_messages (job_group_id) WHERE job_group_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON job_groups, jobs TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('030_jobs');
COMMIT;
