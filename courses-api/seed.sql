-- بيانات تجريبية: مادة BUC112 مخفية (active=0) والسعر 25 د.ك مثال فقط. السعر والمدة الحقيقيين من لوحة الإدارة.
INSERT OR IGNORE INTO courses(code,title,spec,price_fils,active,sort,final_at,access_until,blurb) VALUES('BUC112','مهارات التواصل 2','shared',25000,0,1,'2027-01-12 13:00','2027-01-13','أول محاضرة مجانية، وباقي المحاضرات والملفات والمساعد للمشتركين.');
INSERT OR IGNORE INTO lectures(course,n,title,minutes,free) VALUES('BUC112',1,'المحاضرة الأولى',30,1);
INSERT OR IGNORE INTO lectures(course,n,title,minutes,free) VALUES('BUC112',2,'المحاضرة الثانية',40,0);
INSERT OR IGNORE INTO lectures(course,n,title,minutes,free) VALUES('BUC112',3,'المحاضرة الثالثة',35,0);
