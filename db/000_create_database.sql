-- Pokrece se jednom, kao postgres, nad bazom postgres:
--   psql -U postgres -d postgres -v ON_ERROR_STOP=1 -v app_password=LOZINKA -f db/000_create_database.sql
CREATE ROLE mojasistent_app LOGIN PASSWORD :'app_password';
CREATE DATABASE mojasistent ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE mojasistent FROM PUBLIC;
GRANT CONNECT ON DATABASE mojasistent TO mojasistent_app;
