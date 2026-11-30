// يبني صفحات مشاركة الأقسام: /s/<قسم>/index.html
// السبب: واتساب وغيره ما يقرا اللي بعد # من الرابط، فكل أقسام الرئيسية (#exams, #gpa...) تطلع بنفس صورة الرئيسية.
// كل صفحة هني لها عنوان ووصف وصورة (og.png) خاصة بالقسم، وتحوّل الطالب فوراً لنفس القسم بالرئيسية.
// الاستخدام: node tools/build-sections.js   (الصور og.png تنحط يدوياً بنفس المجلد، 1200×630)
const fs = require("fs"), path = require("path");
const SITE = "https://www.asckwt.com/";
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SECTIONS = [
  {id: "faq", title: "الأسئلة الشائعة", desc: "أكثر الأسئلة اللي يسألها المستجدين بقروبات الجامعة، مع أجوبتها.", color: "#4FD1C0", icon: I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8"/><path d="M12 17h.01"/>')},
  {id: "register", title: "دليل تسجيل المواد", desc: "من التقديم لين ما يتأكد جدولك، خطوة بخطوة.", color: "#F2C94C", icon: I('<path d="M9 3h6l4 4v14H5V3h4z"/><path d="M9 12l2 2 4-4"/><path d="M9 17h6"/>')},
  {id: "choose", title: "اختار شعبتك", desc: "كيف تختار الشعبة اللي تناسب جدولك ووقتك.", color: "#D9579F", icon: I('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/><path d="M9 15l2 2 4-4"/>')},
  {id: "newbies", title: "دليل المستجد", desc: "أول مرة بالجامعة؟ خطوات تمشي عليها بالترتيب.", color: "#D9579F", icon: I('<path d="M3 9l9-4 9 4-9 4z"/><path d="M7 11.2V16c0 1.2 2.2 2.5 5 2.5s5-1.3 5-2.5v-4.8"/><path d="M21 9v6"/>')},
  {id: "lectures", title: "المحاضرات المجانية", desc: "محاضرات مسجلة للفصل الأول 2026/2027، تنفتح في الزوم.", color: "#F2C94C", icon: I('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z"/>')},
  {id: "chats", title: "قروبات الطلاب", desc: "قروبات واتساب حسب الجامعة وتخصصك: أخبار واستفسارات.", color: "#D9579F", icon: I('<path d="M4 18l1.3-3.7A8 8 0 1 1 8 19z"/><path d="M9 11h.01M12 11h.01M15 11h.01"/>')},
  {id: "exams", title: "نماذج الاختبارات", desc: "نماذج الميد والفاينل لسنة 2025 و2026، تفتحها PDF.", color: "#F2C94C", icon: I('<path d="M9 3h6l4 4v14H5V3h4z"/><path d="M9 12h6M9 16h4M9 8h2"/>')},
  {id: "plans", title: "الخطط الدراسية", desc: "خطة كل تخصص صورة جاهزة تحفظها.", color: "#4FD1C0", icon: I('<path d="M4 5h16v14H4z"/><path d="M4 9h16M9 9v10"/>')},
  {id: "calendar", title: "تقويم الجامعة", desc: "مواعيد الفصل الأول 2026/2027 بالجامعة العربية المفتوحة، فرع الكويت.", color: "#F2C94C", icon: I('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/><path d="M8 14h2M14 14h2M8 17h2"/>')},
  {id: "gpa", title: "حاسبة المعدل", desc: "حط موادك وساعاتها والتقدير، وتطلع لك النتيجة على طول.", color: "#4FD1C0", icon: I('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h4"/>')},
  {id: "reviews", title: "آراء الطلاب", desc: "تجارب حقيقية من طلاب درسوا معنا بالجامعة العربية المفتوحة.", color: "#F2C94C", icon: I('<path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.8z"/>')},
];
module.exports = {SECTIONS};
if (require.main === module) {
  const esc = s => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  for (const s of SECTIONS) {
    const url = `${SITE}s/${s.id}/`, dest = `/#${s.id}`, title = `${s.title} | الطالب الأكاديمي`;
    const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(s.desc)}">
<meta name="robots" content="noindex,follow">
<meta name="theme-color" content="#07005E">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<meta property="og:type" content="website"><meta property="og:site_name" content="الطالب الأكاديمي"><meta property="og:locale" content="ar_KW">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(s.desc)}">
<meta property="og:image" content="${url}og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${dest}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07005E;color:#fff;font:16px/1.8 system-ui,Tahoma,sans-serif;text-align:center}a{color:#F2C94C}</style>
</head><body><p>جاري فتح ${esc(s.title)}…<br><a href="${dest}">إذا ما انفتحت اضغط هني</a></p>
<script>location.replace("${dest}")</script>
</body></html>
`;
    const dir = path.join(__dirname, "..", "s", s.id);
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, "index.html"), html);
  }
  console.log(SECTIONS.length + " صفحات");
}
