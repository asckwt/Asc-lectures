// يسوي صورة معاينة (واتساب وغيره) لكل مادة: og/c/<رمز>.jpg  (1200×630)
// (مو داخل c/ لأن build-courses.js يمسح مجلد c/ كل مرة يشتغل)
// الاستخدام (على جهازك، مو على GitHub):  FONT_DIR=/مسار/الخطوط node tools/og-courses.js [رمز1 رمز2 ...]
// يحتاج playwright، وخطي Tajawal-ExtraBold.ttf و Tajawal-Bold.ttf بمجلد FONT_DIR، وخط Fira Sans منصّب بالجهاز.
// ياخذ الرمز والاسم من og:title بصفحة المادة (اللي يبنيها build-courses.js)، وشنو متوفر (محاضرات/نماذج/قروب) من محتوى الصفحة.
// المواد الجديدة بدون og.jpg تطلع بصورة الموقع العامة لين تشغّل هالسكربت.
const fs = require("fs"), path = require("path"), os = require("os");
const {chromium} = require("playwright");
const root = path.resolve(__dirname, ".."), fonts = process.env.FONT_DIR || path.join(__dirname, "fonts");
const outDir = path.join(root, "og", "c"); fs.mkdirSync(outDir, {recursive: true});
const only = process.argv.slice(2).map(s => s.toLowerCase());
const LOGO = "data:image/svg+xml;base64," + fs.readFileSync(path.join(__dirname, "logo-horizontal-color-on-navy.svg")).toString("base64"), TMP = path.join(os.tmpdir(), "og-course.html");
const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const page = (code, name, chips) => `<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>
@font-face{font-family:Alex;src:url("file://${fonts}/Tajawal-ExtraBold.ttf");font-weight:100 900}
@font-face{font-family:Plex;src:url("file://${fonts}/Tajawal-Bold.ttf");font-weight:600}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#07005E;position:relative;overflow:hidden;color:#fff;font-family:Plex,Alex,sans-serif}
.pill{position:absolute;left:90px;top:56px;background:#F2C94C;color:#07005E;font:800 26px "Fira Sans","DejaVu Sans",sans-serif;padding:10px 24px;border-radius:999px;direction:ltr}
.logo{position:absolute;right:90px;top:56px;height:92px}
.code{position:absolute;right:90px;left:90px;top:196px;text-align:right;direction:ltr;font:800 ${code.length > 7 ? 120 : 150}px/1.05 "Fira Sans","DejaVu Sans",sans-serif;color:#7DE6D5;letter-spacing:-2px}
.bar{position:absolute;right:90px;top:372px;width:150px;height:10px;border-radius:6px;background:#F2C94C}
.name{position:absolute;right:90px;left:90px;top:400px;text-align:right;direction:ltr;font:600 ${name.length > 38 ? 40 : 48}px/1.3 "Fira Sans","DejaVu Sans",sans-serif;color:#fff}
.chips{position:absolute;right:90px;bottom:48px;display:flex;gap:14px}
.chips span{border:2px solid rgba(255,255,255,.28);border-radius:999px;padding:8px 22px;font:600 26px Plex,"DejaVu Sans",sans-serif;color:#D8D5F5}
</style><body><div class="pill">asckwt.com</div><img class="logo" src="${LOGO}">
<div class="code">${esc(code)}</div><div class="bar"></div><div class="name">${esc(name)}</div>
<div class="chips">${chips.map(c => `<span>${c}</span>`).join("")}</div></body></html>`;
(async () => {
  const b = await chromium.launch(), p = await b.newPage({viewport: {width: 1200, height: 630}});
  let n = 0;
  for (const dir of fs.readdirSync(path.join(root, "c")).sort()) {
    if (only.length && !only.includes(dir)) continue;
    const f = path.join(root, "c", dir, "index.html");
    if (!fs.existsSync(f)) continue;
    const h = fs.readFileSync(f, "utf8"), t = (h.match(/og:title" content="([^"]*)"/) || [])[1];
    if (!t) continue;
    const [code, ...rest] = t.replace(/&amp;/g, "&").split(" · ");
    const chips = [/zoom\.us/.test(h) && "محاضرات مجانية", /\.pdf/.test(h) && "نماذج اختبارات", /chat\.whatsapp/.test(h) && "قروب الطلاب"].filter(Boolean);
    fs.writeFileSync(TMP, page(code, rest.join(" · "), chips));
    await p.goto("file://" + TMP);
    await p.waitForTimeout(200);
    await p.screenshot({path: path.join(outDir, dir + ".jpg"), type: "jpeg", quality: 82});
    n++;
  }
  await b.close(); console.log(n + " صورة");
})();
