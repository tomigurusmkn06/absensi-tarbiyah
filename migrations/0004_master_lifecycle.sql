-- Additive lifecycle fields: preserve all existing IDs, data and history.
ALTER TABLE teachers ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1));
ALTER TABLE members ADD COLUMN archived_on TEXT;
ALTER TABLE memberships ADD COLUMN removed_on TEXT;
ALTER TABLE meetings ADD COLUMN deleted_at TEXT;
ALTER TABLE meetings ADD COLUMN deleted_reason TEXT;
CREATE INDEX members_archived ON members(archived_on);
CREATE INDEX meetings_active_date ON meetings(group_id,deleted_at,meeting_date);
CREATE TRIGGER teachers_archive_guard BEFORE UPDATE OF active ON teachers
WHEN NEW.active=0 AND EXISTS(SELECT 1 FROM groups WHERE teacher_id=OLD.id AND active=1)
BEGIN SELECT RAISE(ABORT,'Pengajar masih membina kelompok aktif'); END;
CREATE TRIGGER groups_archive_guard BEFORE UPDATE OF active ON groups
WHEN NEW.active=0 AND EXISTS(SELECT 1 FROM memberships x JOIN members m ON m.id=x.member_id WHERE x.group_id=OLD.id AND x.ended_on IS NULL AND m.archived_on IS NULL)
BEGIN SELECT RAISE(ABORT,'Kelompok masih memiliki anggota aktif'); END;
CREATE TRIGGER groups_teacher_active_insert BEFORE INSERT ON groups
WHEN NEW.active=1 AND NOT EXISTS(SELECT 1 FROM teachers WHERE id=NEW.teacher_id AND active=1)
BEGIN SELECT RAISE(ABORT,'Pengajar tidak aktif'); END;
CREATE TRIGGER groups_teacher_active_update BEFORE UPDATE OF active,teacher_id ON groups
WHEN NEW.active=1 AND NOT EXISTS(SELECT 1 FROM teachers WHERE id=NEW.teacher_id AND active=1)
BEGIN SELECT RAISE(ABORT,'Pengajar tidak aktif'); END;
CREATE TRIGGER memberships_active_insert BEFORE INSERT ON memberships
WHEN NOT EXISTS(SELECT 1 FROM groups WHERE id=NEW.group_id AND active=1)
 OR NOT EXISTS(SELECT 1 FROM members WHERE id=NEW.member_id AND archived_on IS NULL)
BEGIN SELECT RAISE(ABORT,'Anggota atau kelompok tidak aktif'); END;
