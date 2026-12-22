# اشتراكات المواد (asc-courses)

Worker + D1 (`asc-courses`) + صفحات في `public/`. مخفي عن الطلاب: كل المواد `active=0` والصفحات `noindex` وما فيه رابط من الموقع.

- الدخول: إيميل + كود 6 أرقام (بدون كلمة سر). التسجيل: الاسم الأول، اسم العائلة، الإيميل، جوال كويتي (8 أرقام).
- أول محاضرة مجانية (`lectures.free=1`)، والباقي للمشتركين. المختبر (`users.tester=1`) يشوف المواد المعطّلة.
- الإدارة بمفتاح الإدارة (`X-Admin-Key`): `/api/admin/{overview,course,lecture,grant,revoke,tester,ban,users,lectures}`.
- إرسال الكود: `RESEND_API_KEY` (سر Cloudflare) أو `MAIL_MODE=test` للتجربة فقط (يرجّع الكود بالرد، لا يُفعّل أبداً بالإنتاج).
- اختبار: `node --no-warnings courses-api/test.mjs`
- الجداول: `schema.sql` (تتطبق قبل الدمج)، بيانات تجريبية: `seed.sql`.
- مراحل جاية: الدفع (وضع تجربة أولاً)، الفيديو (Stream) والملفات (R2)، المساعد والتقييم وغرفة المراجعة.
