// يبني صفحة قسم حل Quiz أو Activity: quiz/index.html
// القائمة تنقرا من COURSES في index.html، وماركداون الجواب ينسحب من ai/chat.js عشان يطلع نفس الشكل بالمساعد
// الاستخدام: node tools/build-quiz.js
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const m = index.match(/const COURSES = \[([\s\S]*?)\n\];/);
if (!m) throw new Error("ما لقيت COURSES في index.html");
const courses = [...m[1].matchAll(/\["([A-Za-z0-9-]+)",\s*\d+,\s*"([^"]*)"/g)].map(x => [x[1], x[2]]);
if (courses.length < 20) throw new Error("قائمة المواد قصيرة: " + courses.length);
const chat = fs.readFileSync(path.join(root, "ai", "chat.js"), "utf8");
const a = chat.indexOf("const parse = raw"), b = chat.indexOf("const bubble = ");
if (a < 0 || b < a) throw new Error("ما لقيت parse/fmt في ai/chat.js");
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const tpl = fs.readFileSync(path.join(__dirname, "quiz-template.html"), "utf8");
const html = tpl.replace("__COURSES__", courses.map(([c, t]) => `<option value="${c}">${c} · ${esc(t)}</option>`).join("")).replace("__FMT__", () => chat.slice(a, b).trim());
fs.mkdirSync(path.join(root, "quiz"), {recursive: true});
fs.writeFileSync(path.join(root, "quiz", "index.html"), html);
console.log(`quiz/index.html: ${courses.length} مادة`);
