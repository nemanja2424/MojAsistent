-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/012_chat_media.sql
SET client_encoding = 'UTF8';
BEGIN;

-- PDF se modelu salje kao slike strana, a video kao umanjen MP4.
ALTER TABLE chat_files DROP CONSTRAINT chat_files_kind_check, DROP CONSTRAINT chat_files_check;
ALTER TABLE chat_files
  ADD COLUMN video bytea,
  ADD CONSTRAINT chat_files_kind_check CHECK (kind IN ('image', 'text', 'pdf', 'video')),
  ADD CONSTRAINT chat_files_content_check CHECK (
    (kind = 'image') = (image IS NOT NULL) AND (kind = 'text') = (text IS NOT NULL) AND (kind = 'video') = (video IS NOT NULL)
  );

CREATE TABLE chat_pages (
  file_id bigint NOT NULL REFERENCES chat_files (id) ON DELETE CASCADE,
  number  integer NOT NULL CHECK (number > 0),
  image   bytea,         -- JPEG; samo prve strane
  text    text NOT NULL, -- salje se samo ako slika strane ne moze
  PRIMARY KEY (file_id, number)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON chat_pages TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('012_chat_media');
COMMIT;
