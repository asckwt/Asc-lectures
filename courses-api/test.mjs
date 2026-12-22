// اختبار وظيفي للـWorker على SQLite محلي (يحاكي D1): node --no-warnings courses-api/test.mjs
import {DatabaseSync} from "node:sqlite";
import fs from "node:fs";
import crypto from "node:crypto";
import worker, {normPhone, normEmail} from "./worker.js";

class Stmt { constructor(db, sql, a = []) { this.db = db; this.sql = sql; this.a = a; }
  bind(...a) { return new Stmt(this.db, this.sql, a); }
  async first() { return this.db.prepare(this.sql).get(...this.a) ?? null; }
  async all() { return {results: this.db.prepare(this.sql).all(...this.a)}; }
  async run() { const r = this.db.prepare(this.sql).run(...this.a); return {meta: {last_row_id: Number(r.lastInsertRowid), changes: r.changes}}; } }
const sql = new DatabaseSync(":memory:"); sql.exec(fs.readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const ADMIN = "test-admin-key";
const h = s => crypto.createHash("sha256").update(s).digest("hex");
sql.prepare("INSERT INTO settings(k,v) VALUES('admin_hash',?)").run(h(ADMIN));
const env = {DB: {prepare: s => new Stmt(sql, s)}, MAIL_MODE: "test"};
const ctx = {waitUntil() {}};
let ip = 1;
const call = async (path, {method = "GET", body, token, admin, ipaddr} = {}) => {
  const hd = {Origin: "https://www.asckwt.com", "CF-Connecting-IP": ipaddr || `10.0.0.${ip}`};
  if (body) hd["Content-Type"] = "application/json"; if (token) hd.Authorization = "Bearer " + token; if (admin) hd["X-Admin-Key"] = admin;
  const r = await worker.fetch(new Request("https://x.test" + path, {method, headers: hd, body: body ? JSON.stringify(body) : undefined}), env, ctx);
  return {s: r.status, j: await r.json().catch(() => null)};
};
let pass = 0, bad = 0;
const ok = (c, m) => { if (c) pass++; else { bad++; console.log("FAIL:", m); } };

ok(normPhone("+965 5551 2345") === "55512345" && normPhone("٩٩٩٩٠٠٠٠") === "99990000" && normPhone("12345678") === null && normPhone("5555") === null, "normPhone");
ok(normEmail(" Ali@Example.COM ") === "ali@example.com" && normEmail("bad@") === null && normEmail("a b@c.com") === null, "normEmail");

// الإدارة: مفتاح غلط ما يدخل
ok((await call("/api/admin/overview", {admin: "wrong"})).s === 401, "admin wrong key");
// مادة (مخفية) + محاضرتين
ok((await call("/api/admin/course", {method: "POST", admin: ADMIN, body: {code: "buc112", title: "BUC112 مهارات التواصل", price: "25", active: false, accessUntil: "2027-02-01"}})).s === 200, "create course");
ok((await call("/api/admin/lecture", {method: "POST", admin: ADMIN, body: {course: "BUC112", n: 1, title: "المحاضرة الأولى", minutes: 30, free: true}})).s === 200, "lecture 1 free");
ok((await call("/api/admin/lecture", {method: "POST", admin: ADMIN, body: {course: "BUC112", n: 2, title: "المحاضرة الثانية", minutes: 40}})).s === 200, "lecture 2 paid");

// المادة المعطّلة ما تظهر للطلاب
let r = await call("/api/courses"); ok(r.s === 200 && r.j.courses.length === 0, "inactive course hidden from list");
ok((await call("/api/course?c=BUC112")).s === 404, "inactive course 404");

// التسجيل
const sign = {email: "Ali@Test.com", first: "علي", last: "العجمي", phone: "5551 2345", mode: "signup"};
ok((await call("/api/auth/start", {method: "POST", body: {...sign, phone: "123"}})).s === 400, "bad phone rejected");
ok((await call("/api/auth/start", {method: "POST", body: {...sign, first: "ع"}})).s === 400, "bad name rejected");
r = await call("/api/auth/start", {method: "POST", body: sign}); ok(r.s === 200 && /^\d{6}$/.test(r.j.devCode), "start returns dev code in test mode");
const code = r.j.devCode;
ok((await call("/api/auth/verify", {method: "POST", body: {email: sign.email, code: code === "000000" ? "111111" : "000000"}})).s === 401, "wrong code");
r = await call("/api/auth/verify", {method: "POST", body: {email: sign.email, code}});
ok(r.s === 200 && /^[0-9a-f]{48}$/.test(r.j.token) && r.j.user.email === "ali@test.com" && r.j.user.phone === "55512345", "verify creates account");
const tok = r.j.token;
ok((await call("/api/auth/verify", {method: "POST", body: {email: sign.email, code}})).s === 410, "code single-use");
ok((await call("/api/me", {token: tok})).j.user.first === "علي", "me");
ok((await call("/api/me")).s === 401, "me needs login");
// نفس الإيميل ما يتسجل مرتين
ok((await call("/api/auth/start", {method: "POST", body: sign})).s === 409, "duplicate signup blocked");
// دخول بدون حساب
ok((await call("/api/auth/start", {method: "POST", body: {email: "no@one.com", mode: "login"}})).s === 404, "login unknown email");
// دخول
r = await call("/api/auth/start", {method: "POST", body: {email: "ali@test.com", mode: "login"}});
const r2 = await call("/api/auth/verify", {method: "POST", body: {email: "ali@test.com", code: r.j.devCode}});
ok(r2.s === 200 && r2.j.token !== tok, "login new session");
// جهاز ثالث يقفل الأقدم
const r3 = await call("/api/auth/start", {method: "POST", body: {email: "ali@test.com", mode: "login"}});
const t3 = (await call("/api/auth/verify", {method: "POST", body: {email: "ali@test.com", code: r3.j.devCode}})).j.token;
ok((await call("/api/me", {token: tok})).s === 401 && (await call("/api/me", {token: t3})).s === 200, "max 2 sessions");
// محاولات الكود
await call("/api/auth/start", {method: "POST", body: {email: "ali@test.com", mode: "login"}}); let last;
for (let i = 0; i < 6; i++) last = await call("/api/auth/verify", {method: "POST", body: {email: "ali@test.com", code: "123456"}});
ok(last.s === 429 || last.s === 401, "code tries limited"); ok(last.s === 429, "6th wrong try -> 429");

// المختبر يشوف المادة المعطّلة، والطالب العادي لا
ok((await call("/api/course?c=BUC112", {token: t3})).s === 404, "non-tester still 404");
ok((await call("/api/admin/tester", {method: "POST", admin: ADMIN, body: {email: "ali@test.com", on: true}})).s === 200, "set tester");
r = await call("/api/courses", {token: t3}); ok(r.s === 200 && r.j.courses.length === 1, "tester sees inactive course in list");
r = await call("/api/course?c=BUC112", {token: t3});
ok(r.s === 200 && r.j.lectures.length === 2 && r.j.lectures[0].locked === false && r.j.lectures[1].locked === true && r.j.subscribed === false, "tester sees course with lock state");
// المحاضرة المجانية تحتاج تسجيل، المدفوعة تحتاج اشتراك
const lecs = (await call("/api/admin/lectures?course=BUC112", {admin: ADMIN})).j.lectures;
ok((await call(`/api/lecture?id=${lecs[0].id}`, {token: t3})).s === 200, "free lecture for logged in");
ok((await call(`/api/lecture?id=${lecs[0].id}`)).s === 404, "inactive course lecture hidden from anonymous");
r = await call(`/api/lecture?id=${lecs[1].id}`, {token: t3}); ok(r.s === 403 && r.j.code === "subscribe", "paid lecture blocked without sub");
// منح اشتراك
ok((await call("/api/admin/grant", {method: "POST", admin: ADMIN, body: {email: "ali@test.com", course: "BUC112", ends: "2000-01-01"}})).s === 400, "grant past date rejected");
ok((await call("/api/admin/grant", {method: "POST", admin: ADMIN, body: {email: "ali@test.com", course: "BUC112"}})).s === 200, "grant uses course access_until");
ok((await call(`/api/lecture?id=${lecs[1].id}`, {token: t3})).s === 200, "paid lecture after sub");
r = await call("/api/course?c=BUC112", {token: t3}); ok(r.j.subscribed === true && r.j.lectures.every(l => !l.locked), "course unlocked after sub");
ok((await call("/api/admin/revoke", {method: "POST", admin: ADMIN, body: {email: "ali@test.com", course: "BUC112"}})).s === 200 && (await call(`/api/lecture?id=${lecs[1].id}`, {token: t3})).s === 403, "revoke");
// تفعيل المادة للجميع
await call("/api/admin/course", {method: "POST", admin: ADMIN, body: {code: "BUC112", title: "BUC112 مهارات التواصل", price: "25", active: true, accessUntil: "2027-02-01"}});
r = await call("/api/courses"); ok(r.j.courses.length === 1 && r.j.courses[0].price === "25", "active course listed with price");
ok((await call(`/api/lecture?id=${lecs[0].id}`)).s === 401, "free lecture needs login once active");
// حظر
await call("/api/admin/ban", {method: "POST", admin: ADMIN, body: {email: "ali@test.com", on: true}});
ok((await call("/api/me", {token: t3})).s === 401, "banned loses sessions");
// CORS: أصل غريب
const bad1 = await worker.fetch(new Request("https://x.test/api/courses", {headers: {Origin: "https://evil.example"}}), env, ctx); ok(bad1.status === 403, "foreign origin blocked");
console.log(`passed ${pass}, failed ${bad}`); process.exit(bad ? 1 : 0);
