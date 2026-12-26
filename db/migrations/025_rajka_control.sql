-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/025_rajka_control.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Rajka sada i otkazuje, brise, menja ovaj i naredne termine stalne obaveze, i dodaje i menja navike.
-- Kad je promenjeno vise redova, `before` i `after` imaju cele redove, u listama `series` i `items`.
-- Za trajno obrisano se posle potvrde ne cuva sadrzaj, samo naziv.
ALTER TABLE rajka_changes DROP CONSTRAINT rajka_changes_kind_check;
ALTER TABLE rajka_changes ADD CONSTRAINT rajka_changes_kind_check CHECK (kind IN (
  'add', 'move', 'edit', 'finish', 'reopen', 'drop', 'delete', 'follow', 'repeat', 'stop', 'check', 'uncheck',
  'habit_add', 'habit_edit', 'habit_archive', 'habit_restore', 'habit_delete'
));

INSERT INTO schema_migrations (version) VALUES ('025_rajka_control');
COMMIT;
