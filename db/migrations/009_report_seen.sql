-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/009_report_seen.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Dan u kome je nalog poslednji put otvorio ili sklonio jucerasnji izvestaj. Podsetnik se vidi jednom dnevno.
ALTER TABLE users ADD COLUMN report_seen_on date;

INSERT INTO schema_migrations (version) VALUES ('009_report_seen');
COMMIT;
