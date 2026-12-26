-- أدوات المادة للمشتركين (غرفة المراجعة، المساعد، اختبر نفسك): JSON، فاضي = مطفّأة
ALTER TABLE courses ADD COLUMN tools TEXT NOT NULL DEFAULT '';
