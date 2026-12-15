// يبني قائمة مواد غرف المراجعة: rooms-api/courses.js (للـWorker) و rooms/index.html (الصفحة) من COURSES في index.html
// الاستخدام: node tools/build-rooms.js
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const m = index.match(/const COURSES = \[([\s\S]*?)\n\];/);
if (!m) throw new Error("ما لقيت COURSES في index.html");
const courses = [...m[1].matchAll(/\["([A-Za-z0-9-]+)",\s*\d+,\s*"([^"]*)"/g)].map(x => [x[1], x[2]]);
if (courses.length < 20) throw new Error("قائمة المواد قصيرة: " + courses.length);
fs.writeFileSync(path.join(root, "rooms-api", "courses.js"), "// ينبني تلقائياً من index.html بـ tools/build-rooms.js، لا تعدله هني\nexport const COURSES = " + JSON.stringify(courses) + ";\n");
const tpl = path.join(__dirname, "rooms-template.html");
if (fs.existsSync(tpl)) {
  fs.mkdirSync(path.join(root, "rooms"), {recursive: true});
  fs.writeFileSync(path.join(root, "rooms", "index.html"), fs.readFileSync(tpl, "utf8").replace("__COURSES__", () => JSON.stringify(courses)));
}
console.log(`rooms: ${courses.length} مادة`);
