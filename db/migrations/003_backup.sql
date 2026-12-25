-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/003_backup.sql
SET client_encoding = 'UTF8';
BEGIN;

-- pg_dump cita i brojace. Bez ovoga aplikacijski nalog ne moze da napravi backup.
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO mojasistent_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('003_backup');
COMMIT;
