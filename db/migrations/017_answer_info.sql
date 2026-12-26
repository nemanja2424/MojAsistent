-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/017_answer_info.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Kako je Rajkin odgovor nastao: model, podesavanja, tokeni, krediti i trajanje (AnswerInfo u src/lib/answer-info.ts).
-- Prazno kod pitanja i kod odgovora pre ove migracije.
ALTER TABLE chat_messages ADD COLUMN info jsonb;

INSERT INTO schema_migrations (version) VALUES ('017_answer_info');
COMMIT;
