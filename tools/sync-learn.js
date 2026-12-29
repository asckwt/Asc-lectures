// ينسخ صفحة الاشتراكات من courses-api/public إلى learn/ (تظهر على asckwt.com/learn/) ويربطها بمحرّك الاشتراكات على Cloudflare.
// التشغيل من جذر المستودع:  node tools/sync-learn.js
// المصدر الوحيد للواجهة هو courses-api/public/app.js و index.html؛ لا تعدّل learn/ بيدك.
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "..");
const API = "https://asc-courses.m7mdaltalab.workers.dev";
const src = f => fs.readFileSync(path.join(root, "courses-api/public", f), "utf8");
const out = path.join(root, "learn");
fs.mkdirSync(out, {recursive: true});
let h = src("index.html");
const csp = `default-src 'none'; script-src 'self' https://embed.cloudflarestream.com; frame-src https://*.cloudflarestream.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' ${API} https://*.cloudflarestream.com https://*.videodelivery.net; object-src 'none'; base-uri 'none'; form-action 'self'`;
h = h.replace('<meta name="theme-color" content="#07005E">', `<meta name="theme-color" content="#07005E">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="asc-api" content="${API}">\n<meta name="asc-site" content="..">`);
h = h.replace(/<link rel="manifest"[^>]*>\n?/, "").replace('<script src="/app.js" defer>', '<script src="/learn/app.js" defer>');
h = h.replace(/https:\/\/www\.asckwt\.com\//g, "../");
if (!h.includes('name="asc-api"')) throw new Error("meta لم تنضف");
fs.writeFileSync(path.join(out, "index.html"), h);
fs.writeFileSync(path.join(out, "app.js"), src("app.js"));

// لوحة إدارة الاشتراكات على نفس الدومين: asckwt.com/panel/admin/
const ad = path.join(root, "panel/admin");
fs.mkdirSync(ad, {recursive: true});
let a = src("admin.html");
const acsp = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' ${API} https://*.cloudflarestream.com https://*.videodelivery.net; object-src 'none'; base-uri 'none'; form-action 'none'`;
a = a.replace('<meta name="theme-color" content="#07005E">', `<meta name="theme-color" content="#07005E">\n<meta http-equiv="Content-Security-Policy" content="${acsp}">\n<meta name="asc-api" content="${API}">`);
a = a.replace('<script src="/admin.js" defer>', '<script src="/panel/admin/admin.js" defer>');
if (!a.includes('name="asc-api"') || !a.includes("/panel/admin/admin.js")) throw new Error("admin لم يتعدل");
fs.writeFileSync(path.join(ad, "index.html"), a);
fs.writeFileSync(path.join(ad, "admin.js"), src("admin.js"));
console.log("learn/ و panel/admin/ جاهزين");
