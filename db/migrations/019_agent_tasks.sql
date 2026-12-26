-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/019_agent_tasks.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Posao agenta za jedno pitanje: plan, tabela, beleske i koraci (AgentState u src/lib/agent-state.ts).
-- Cuva se posle svakog koraka, pa posao moze da ceka korisnika i da se nastavi.
CREATE TABLE chat_tasks (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_id     bigint NOT NULL REFERENCES chats (id) ON DELETE CASCADE,
  question_id bigint NOT NULL UNIQUE REFERENCES chat_messages (id) ON DELETE CASCADE,
  status      text NOT NULL CHECK (status IN ('plan', 'running', 'review', 'limited', 'done', 'stopped', 'failed')),
  state       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_tasks_chat_idx ON chat_tasks (chat_id, question_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_tasks TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('019_agent_tasks');
COMMIT;
