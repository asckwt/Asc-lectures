-- عنوان للفيديو الرئيسي، وفيديوهات إضافية لكل محاضرة (كل واحد بعنوانه)
ALTER TABLE lectures ADD COLUMN video_title TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS lecture_videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lecture_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  video_ref TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lv_lec ON lecture_videos(lecture_id, sort);
