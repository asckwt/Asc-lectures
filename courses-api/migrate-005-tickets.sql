-- الشكاوى والملاحظات: الطالب يرسل، والإدارة ترد من اللوحة
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT,uid INTEGER NOT NULL,kind TEXT NOT NULL DEFAULT 'other',course TEXT NOT NULL DEFAULT '',subject TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'new',reply TEXT NOT NULL DEFAULT '',replied INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_tickets_uid ON tickets(uid,created);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status,created);
