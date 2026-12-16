-- رد باقتباس + تثبيت رسالة (يتطبق مرة وحدة على قاعدة الإنتاج)
ALTER TABLE msgs ADD COLUMN reply INTEGER NOT NULL DEFAULT 0;
ALTER TABLE msgs ADD COLUMN pin INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS msgs_pin ON msgs(room,pin);
