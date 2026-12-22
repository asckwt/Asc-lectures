-- بيانات تجريبية: مادة BUC112 مخفية (active=0). الأسعار أمثلة فقط (كامل 25، ميدتيرم 15، فاينل 15)؛ الأسعار والمدة الحقيقية من لوحة التحكم.
INSERT OR IGNORE INTO courses(code,title,spec,price_fils,price_mid_fils,price_final_fils,active,sort,final_at,access_until,blurb) VALUES('BUC112','مهارات التواصل 2','shared',25000,15000,15000,0,1,'2027-01-12 13:00','2027-01-13','أول محاضرة مجانية، وباقي المحاضرات والملفات والمساعد للمشتركين.');
INSERT OR IGNORE INTO lectures(course,n,title,minutes,free,part) VALUES('BUC112',1,'المحاضرة الأولى',30,1,'mid');
INSERT OR IGNORE INTO lectures(course,n,title,minutes,free,part) VALUES('BUC112',2,'المحاضرة الثانية',40,0,'mid');
INSERT OR IGNORE INTO lectures(course,n,title,minutes,free,part) VALUES('BUC112',3,'المحاضرة الثالثة',35,0,'final');
