// يبني قائمة مواد غرف المراجعة: rooms-api/courses.js (للـWorker) و rooms/index.html (الصفحة) من COURSES في index.html
// الاستخدام: node tools/build-rooms.js
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const m = index.match(/const COURSES = \[([\s\S]*?)\n\];/);
if (!m) throw new Error("ما لقيت COURSES في index.html");
const base = [...m[1].matchAll(/\["([A-Za-z0-9-]+)",\s*\d+,\s*"([^"]*)"/g)].map(x => [x[1], x[2]]);
// موعد الفاينل من examSchedule.final في index.html (ياخذ أول فترة تظهر فيها المادة)، ونماذج المادة من مجلد exams/
const fm = index.match(/final: \{title:"الفاينل"[\s\S]*?times:(\[\[[\s\S]*?\]\]), days:\{([\s\S]*?)\}(?:, online:\{([\s\S]*?)\})?\s*\}/);
const finals = {};
if (fm) {
  const times = JSON.parse(fm[1]);
  for (const d of fm[2].matchAll(/"(\d{4}-\d\d-\d\d)":\s*\[([^\]]*)\]/g)) [...d[2].matchAll(/"([^"]*)"/g)].forEach((g, i) => g[1].split(/\s+/).filter(Boolean).forEach(c => { finals[c] ??= d[1] + "T" + (times[i] ? times[i][0] : "00:00"); }));
  for (const d of (fm[3] || "").matchAll(/"(\d{4}-\d\d-\d\d)":\s*"([^"]*)"/g)) d[2].split(/\s+/).filter(Boolean).forEach(c => { finals[c] ??= d[1] + "T00:00"; });
}
const hasEx = c => { try { return fs.readdirSync(path.join(root, "exams", c)).some(f => /\.pdf$/i.test(f)); } catch { return false; } };
const courses = base.map(([c, n]) => [c, n, finals[c] || "", hasEx(c) ? 1 : 0]);
console.log(`فاينل لـ ${courses.filter(x => x[2]).length} مادة، نماذج لـ ${courses.filter(x => x[3]).length}`);
if (courses.length < 20) throw new Error("قائمة المواد قصيرة: " + courses.length);
fs.writeFileSync(path.join(root, "rooms-api", "courses.js"), "// ينبني تلقائياً من index.html بـ tools/build-rooms.js، لا تعدله هني\nexport const COURSES = " + JSON.stringify(courses) + ";\n");
const tpl = path.join(__dirname, "rooms-template.html");
if (fs.existsSync(tpl)) {
  fs.mkdirSync(path.join(root, "rooms"), {recursive: true});
  fs.writeFileSync(path.join(root, "rooms", "index.html"), fs.readFileSync(tpl, "utf8").replace("__COURSES__", () => JSON.stringify(courses)));
}
console.log(`rooms: ${courses.length} مادة`);
