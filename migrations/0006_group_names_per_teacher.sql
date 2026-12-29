-- Preserve the groups table and its foreign keys. The old globally unique
-- name column becomes an internal legacy key; the visible name is unique per teacher.
ALTER TABLE groups RENAME COLUMN name TO legacy_name;
ALTER TABLE groups ADD COLUMN name TEXT NOT NULL DEFAULT '' COLLATE NOCASE;
UPDATE groups SET name=legacy_name;
CREATE UNIQUE INDEX unique_group_name_teacher ON groups(teacher_id,name COLLATE NOCASE);
CREATE TRIGGER groups_name_required_insert BEFORE INSERT ON groups
WHEN length(trim(NEW.name))=0
BEGIN SELECT RAISE(ABORT,'Nama kelompok wajib diisi'); END;
CREATE TRIGGER groups_name_required_update BEFORE UPDATE OF name ON groups
WHEN length(trim(NEW.name))=0
BEGIN SELECT RAISE(ABORT,'Nama kelompok wajib diisi'); END;
