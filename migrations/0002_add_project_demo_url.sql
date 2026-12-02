-- 0002_add_project_demo_url.sql
--
-- SUPERSEDED — intentionally a no-op.
--
-- `projects.demo_url` is now declared directly in migrations/0001_init.sql
-- (line 28: `demo_url TEXT NOT NULL DEFAULT ''`). SQLite has no
-- "ALTER TABLE ... ADD COLUMN IF NOT EXISTS" form, so the original
-- ALTER below would fail with "duplicate column name: demo_url" on any
-- database created from the current 0001, blocking the whole chain.
--
-- This file is kept as a harmless no-op so that the documented
-- 0001 -> 0002 -> 0003 -> 0004 order stays applicable end to end on a
-- fresh database. Databases that predate the current 0001 already have
-- the column (added at runtime by the previous ensureProjectSchema code).
--
-- Do not re-add the ALTER here.

SELECT 1;
