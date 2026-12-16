-- يوزرات المشرفين (كل مشرف باسم ورمز دخول خاص، وتنوقف لحالها)
CREATE TABLE IF NOT EXISTS mods(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,code_hash TEXT NOT NULL UNIQUE,created INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1);
