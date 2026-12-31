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
let mfCalls = [], mfStatus = "Paid", mfValue = null, invSeq = 5550;
globalThis.fetch = async (u, init) => { const b = JSON.parse(init.body); const send = u.endsWith("/v2/SendPayment"); const id = send ? ++invSeq : parseInt(String(b.Key).slice(1));
  if (send) mfCalls.push({u, b, auth: init.headers.Authorization, id});
  const inv = mfCalls.find(c => c.id === id);
  return new Response(JSON.stringify({IsSuccess: true, Data: send ? {InvoiceId: id, InvoiceURL: "https://demo.myfatoorah.com/pay/" + id} : {InvoiceId: id, InvoiceStatus: mfStatus, InvoiceValue: mfValue ?? inv?.b.InvoiceValue}}), {status: 200}); };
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

// ---- الأجزاء + الدفع + الخصم + الدفعات (ماي فاتورة بوضع التجربة)
{
  const far = new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10), near = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
  const A = {method: "POST", admin: ADMIN};
  const reg = async (email) => { const a = await call("/api/auth/start", {method: "POST", body: {email, first: "سعد", last: "الراشد", phone: "66001122", mode: "signup"}}); return (await call("/api/auth/verify", {method: "POST", body: {email, code: a.j.devCode}})).j.token; };
  const subOf = email => sql.prepare("SELECT s.* FROM subs s JOIN users u ON u.id=s.uid WHERE u.email=? AND s.course='BUC112'").get(email);
  const ret = async id => worker.fetch(new Request(`https://x.test/api/pay/return?paymentId=P${id}`), env, ctx);
  const lastInv = () => mfCalls.at(-1);
  const pay = async (tok, body) => { const r = await call("/api/pay/start", {method: "POST", token: tok, body}); return r; };
  const payAndReturn = async (tok, body) => { const r = await pay(tok, body); ok(r.s === 200, "pay/start ok " + JSON.stringify(r.j)); const inv = lastInv(); const rr = await ret(inv.id); return {r, inv, rr}; };
  // مواد: BUC112 (ميدتيرم 15، فاينل 15، كامل 25) وBUC113 (12، 12، 20) بتواريخ بعيدة
  await call("/api/admin/course", {...A, body: {code: "BUC112", title: "BUC112 مهارات التواصل", price: "25", priceMid: "15", priceFinal: "15", active: true, accessUntil: far}});
  await call("/api/admin/course", {...A, body: {code: "BUC113", title: "BUC113 مادة ثانية", price: "20", priceMid: "12", priceFinal: "12", active: true, accessUntil: far}});
  await call("/api/admin/course", {...A, body: {code: "BUC114", title: "BUC114 مادة قريبة الانتهاء", price: "10", priceMid: "6", priceFinal: "6", active: true, accessUntil: near}});
  await call("/api/admin/lecture", {...A, body: {course: "BUC112", n: 3, title: "المحاضرة الثالثة (فاينل)", minutes: 30, part: "final"}});
  const lecs2 = (await call("/api/admin/lectures?course=BUC112", {admin: ADMIN})).j.lectures;
  const L = n => lecs2.find(l => l.n === n).id;
  ok(lecs2.find(l => l.n === 2).part === "mid" && lecs2.find(l => l.n === 3).part === "final", "lecture parts saved");
  ok((await call("/api/admin/course", {...A, body: {code: "BAD", title: "x", price: "-5"}})).s === 400, "negative price rejected");
  ok((await call("/api/admin/course", {...A, body: {code: "BADD", title: "x", price: "5", accessUntil: "soon"}})).s === 400, "bad access date rejected");

  const t = await reg("pay@test.com");
  ok((await call("/api/pay/start", {method: "POST", token: t, body: {items: [{course: "BUC112", scope: "mid"}]}})).s === 503, "pay disabled without token");
  env.MYFATOORAH_TOKEN = "test-token";
  ok((await call("/api/pay/start", {method: "POST", body: {items: [{course: "BUC112", scope: "mid"}]}})).s === 401, "pay needs login");
  ok((await call("/api/pay/quote", {method: "POST", body: {items: [{course: "BUC112", scope: "mid"}]}})).s === 401, "quote needs login");
  const Q = (token, body) => call("/api/pay/quote", {method: "POST", token, body});
  ok((await Q(t, {items: []})).s === 400, "empty cart rejected");
  ok((await Q(t, {items: [{course: "BUC112", scope: "half"}]})).s === 400, "bad scope rejected");
  ok((await Q(t, {items: [{course: "NOPE1", scope: "mid"}]})).s === 404, "unknown course");
  ok((await Q(t, {items: [{course: "BUC112", scope: "mid"}, {course: "BUC112", scope: "final"}]})).s === 400, "same course twice rejected");
  let q = await Q(t, {items: [{course: "BUC112", scope: "mid"}]});
  ok(q.s === 200 && q.j.total === 15000 && q.j.n === 1 && q.j.plan.length === 1 && q.j.offer.allowed === false, "quote midterm 15 KWD, no installments for one course");
  q = await Q(t, {items: [{course: "BUC112", scope: "full"}]}); ok(q.j.total === 25000, "full cheaper than sum");
  ok((await Q(t, {items: [{course: "BUC112", scope: "mid"}], installments: 3})).j.code === "noinst", "installments refused for one course");
  // مبلغ العميل ما يأثر: أي مبلغ يرسله يتجاهله
  q = await Q(t, {items: [{course: "BUC112", scope: "mid", price: 1, amount: 1}], total: 1}); ok(q.j.total === 15000, "client amounts ignored");

  // ميدتيرم بس: يفتح محاضرات الميدتيرم، والفاينل يبقى مقفول
  let x = await payAndReturn(t, {items: [{course: "BUC112", scope: "mid"}]});
  ok(x.inv.b.InvoiceValue === 15 && x.inv.u === "https://apitest.myfatoorah.com/v2/SendPayment" && x.inv.auth === "Bearer test-token", "invoice = midterm price on test server");
  ok(x.rr.headers.get("Location").endsWith("?pay=ok#/c/BUC112"), "single course returns to course page");
  let sb = subOf("pay@test.com"); ok(sb.p_mid === 1 && sb.p_final === 0 && sb.src === "test-pay", "midterm-only sub flags");
  ok((await call(`/api/lecture?id=${L(2)}`, {token: t})).s === 200, "midterm lecture opens");
  r = await call(`/api/lecture?id=${L(3)}`, {token: t}); ok(r.s === 403 && r.j.code === "subscribe", "final lecture still locked");
  r = await call("/api/course?c=BUC112", {token: t}); ok(r.j.owned.mid === true && r.j.owned.final === false && r.j.lectures.find(l => l.n === 3).locked === true && r.j.lectures.find(l => l.n === 2).locked === false, "course shows owned parts");
  // نوع اشتراك "both": المحاضرة تنفتح لصاحب الميدتيرم أو الفاينل
  await call("/api/admin/lecture", {...A, body: {course: "BUC112", n: 77, title: "مشتركة", minutes: 5, part: "both", free: false, videoRef: ""}});
  const L77 = sql.prepare("SELECT id,part FROM lectures WHERE course='BUC112' AND n=77").get(); ok(L77.part === "both", "lecture saved with both types");
  ok((await call(`/api/lecture?id=${L77.id}`, {token: t})).s === 200 && (await call("/api/course?c=BUC112", {token: t})).j.lectures.find(l => l.n === 77).locked === false, "both-type lecture opens for midterm owner");
  sql.prepare("DELETE FROM lectures WHERE id=?").run(L77.id);
  let rr = await ret(x.inv.id); ok(rr.headers.get("Location").includes("pay=ok"), "return is idempotent");
  ok(sql.prepare("SELECT COUNT(*) n FROM subs s JOIN users u ON u.id=s.uid WHERE u.email='pay@test.com'").get().n === 1, "no duplicate subs");
  // ما تشتري نفس الجزء مرتين، ولا الكامل بعد جزء
  ok((await Q(t, {items: [{course: "BUC112", scope: "mid"}]})).s === 409, "no double midterm");
  ok((await Q(t, {items: [{course: "BUC112", scope: "full"}]})).s === 409, "no full after a part");
  // الفاينل بعدين
  x = await payAndReturn(t, {items: [{course: "BUC112", scope: "final"}]});
  sb = subOf("pay@test.com"); ok(sb.p_mid === 1 && sb.p_final === 1, "final added keeps midterm");
  ok((await call(`/api/lecture?id=${L(3)}`, {token: t})).s === 200, "final lecture opens after paying final");

  // حالات الدفع الفاشلة
  const t2 = await reg("pay2@test.com");
  r = await pay(t2, {items: [{course: "BUC112", scope: "mid"}]}); let inv = lastInv();
  mfStatus = "Pending"; rr = await ret(inv.id); ok(rr.headers.get("Location").includes("pay=failed") && !subOf("pay2@test.com"), "pending payment gives no access");
  mfStatus = "Paid"; mfValue = 10; rr = await ret(inv.id); ok(rr.headers.get("Location").includes("pay=failed") && !subOf("pay2@test.com"), "underpaid invoice gives no access");
  mfValue = null; rr = await ret(inv.id); ok(rr.headers.get("Location").includes("pay=ok") && subOf("pay2@test.com")?.p_mid === 1, "paid invoice grants access");
  ok((await worker.fetch(new Request("https://x.test/api/pay/return?paymentId=PZZ"), env, ctx)).headers.get("Location").includes("pay=failed"), "unknown payment safe");
  // مفتاح ماي فاتورة الجديد (SK_) يستخدم v3: فاتورة بـ POST /v3/payments والتحقق بـ GET /v3/payments/{id}
  {
    const keepFetch = globalThis.fetch, keepTok = env.MYFATOORAH_TOKEN, keepUrl = env.MYFATOORAH_API_URL; let created = null, seq3 = 7770, paid3 = true, amt3 = null;
    env.MYFATOORAH_TOKEN = "SK_KWT_test"; env.MYFATOORAH_API_URL = "https://api.myfatoorah.com";
    globalThis.fetch = async (u, init) => {
      u = String(u);
      if (u.endsWith("/v3/payments") && init.method === "POST") { created = {u, b: JSON.parse(init.body), auth: init.headers.Authorization}; return new Response(JSON.stringify({IsSuccess: true, Data: {InvoiceId: ++seq3, PaymentId: null, PaymentURL: "https://pay.myfatoorah.com/x/" + seq3}}), {status: 201}); }
      const m = u.match(/\/v3\/payments\/P(\d+)$/);
      if (m && init.method === "GET") return new Response(JSON.stringify({IsSuccess: true, Data: {Invoice: {Id: Number(m[1]), Status: paid3 ? "PAID" : "PENDING"}, Amount: {DisplayCurrency: "KWD", ValueInDisplayCurrency: amt3 ?? created.b.Order.Amount}}}), {status: 200});
      return new Response("{}", {status: 404});
    };
    const t3 = await reg("pay3@test.com");
    const r3 = await pay(t3, {items: [{course: "BUC112", scope: "mid"}]});
    ok(r3.s === 200 && r3.j.url.startsWith("https://pay.myfatoorah.com/") && created.u === "https://api.myfatoorah.com/v3/payments" && created.auth === "Bearer SK_KWT_test" && created.b.Order.Amount === 15 && created.b.Order.Currency === "KWD" && created.b.IntegrationUrls.Redirection === "https://x.test/api/pay/return", "v3 invoice created on live server with SK key");
    paid3 = false; let rr3 = await ret(seq3); ok(rr3.headers.get("Location").includes("pay=failed") && !subOf("pay3@test.com"), "v3 pending gives no access");
    paid3 = true; amt3 = 5; rr3 = await ret(seq3); ok(rr3.headers.get("Location").includes("pay=failed") && !subOf("pay3@test.com"), "v3 underpaid gives no access");
    amt3 = null; rr3 = await ret(seq3); ok(rr3.headers.get("Location").includes("pay=ok") && subOf("pay3@test.com")?.p_mid === 1, "v3 paid grants access");
    globalThis.fetch = keepFetch; env.MYFATOORAH_TOKEN = keepTok; if (keepUrl === undefined) delete env.MYFATOORAH_API_URL; else env.MYFATOORAH_API_URL = keepUrl;
  }
  sql.prepare("INSERT INTO payments(uid,course,amount_fils,invoice_id,created) VALUES(1,'OLD',1000,'999',1)").run();
  ok((await ret(999)).headers.get("Location").includes("pay=failed"), "legacy payment row safe");
  r = await call("/api/course?c=BUC112", {token: t}); ok(r.j.pay.enabled === true && r.j.pay.test === true && r.j.pay.inst.count === 3, "course reports test mode and installment settings");

  // ---- أكواد الخصم
  ok((await call("/api/admin/discount", {...A, body: {code: "x", kind: "percent", value: 10}})).s === 400, "bad discount code name");
  ok((await call("/api/admin/discount", {...A, body: {code: "OVER", kind: "percent", value: 150}})).s === 400, "percent over 100 rejected");
  ok((await call("/api/admin/discount", {...A, body: {code: "NOCRS", kind: "percent", value: 10, course: "ZZZ"}})).s === 400, "discount unknown course rejected");
  for (const d of [{code: "pct10", kind: "percent", value: 10}, {code: "FIX5", kind: "fixed", value: "5"}, {code: "FINAL50", kind: "percent", value: 50, scope: "final", course: "BUC112"}, {code: "OLD", kind: "percent", value: 10, expires: "2020-01-01"}, {code: "ONCE", kind: "percent", value: 20, maxUses: 1}, {code: "OFF", kind: "percent", value: 20, active: false}, {code: "FREE100", kind: "percent", value: 100, maxUses: 1}])
    ok((await call("/api/admin/discount", {...A, body: d})).s === 200, "create discount " + d.code);
  ok((await call("/api/admin/discounts", {admin: ADMIN})).j.discounts.length === 7, "list discounts");
  const t3 = await reg("disc@test.com");
  const full = {course: "BUC112", scope: "full"};
  q = await Q(t3, {items: [full], code: "pct10"}); ok(q.s === 200 && q.j.discount === 2500 && q.j.total === 22500 && q.j.code === "PCT10", "10% code (case-insensitive)");
  q = await Q(t3, {items: [full], code: "FIX5"}); ok(q.j.total === 20000, "fixed 5 KWD code");
  ok((await Q(t3, {items: [full], code: "FINAL50"})).j.code === "discount", "scope-limited code doesn't match full");
  q = await Q(t3, {items: [{course: "BUC112", scope: "final"}], code: "FINAL50"}); ok(q.j.total === 7500, "50% on final only");
  ok((await Q(t3, {items: [{course: "BUC113", scope: "final"}], code: "FINAL50"})).s === 400, "course-limited code doesn't match another course");
  ok((await Q(t3, {items: [full], code: "OLD"})).j.error === "كود الخصم انتهى.", "expired code");
  ok((await Q(t3, {items: [full], code: "OFF"})).s === 400 && (await Q(t3, {items: [full], code: "NOPE"})).s === 400, "inactive/unknown code");
  q = await Q(t3, {items: [{course: "BUC112", scope: "mid"}], code: "FIX5"}); ok(q.j.total === 10000, "fixed code on midterm");
  await call("/api/admin/discount", {...A, body: {code: "BIG", kind: "fixed", value: "100"}});
  ok((await Q(t3, {items: [{course: "BUC112", scope: "mid"}], code: "BIG"})).j.total === 0, "fixed discount capped at price (total 0)");
  // دفع بكود: الاستخدام ينحسب بعد الدفع بس
  r = await pay(t3, {items: [full], code: "ONCE"}); inv = lastInv();
  ok(inv.b.InvoiceValue === 20 && sql.prepare("SELECT used FROM discounts WHERE code='ONCE'").get().used === 0, "invoice has discounted price, use not counted before payment");
  await ret(inv.id); await ret(inv.id);
  ok(sql.prepare("SELECT used FROM discounts WHERE code='ONCE'").get().used === 1, "use counted once even if return repeats");
  const t4 = await reg("disc2@test.com");
  ok((await Q(t4, {items: [full], code: "ONCE"})).j.error === "كود الخصم انتهت استخداماته.", "usage limit reached");
  // نفس الطالب ما يعيد نفس الكود
  const t5 = await reg("disc3@test.com"); await payAndReturn(t5, {items: [{course: "BUC113", scope: "mid"}], code: "pct10"});
  ok((await Q(t5, {items: [{course: "BUC113", scope: "final"}], code: "pct10"})).j.error === "استخدمت هالكود من قبل.", "same student can't reuse a code");
  // خصم 100% يفتح بدون فاتورة
  const nCalls = mfCalls.length; r = await pay(t4, {items: [full], code: "FREE100"});
  ok(r.s === 200 && r.j.free === true && mfCalls.length === nCalls && subOf("disc2@test.com")?.p_final === 1 && subOf("disc2@test.com")?.src === "code", "100% code opens without payment");
  ok((await Q(t4, {items: [{course: "BUC113", scope: "mid"}], code: "FREE100"})).j.error === "كود الخصم انتهت استخداماته.", "free code single use");

  // ---- التقسيط (مادتين أو أكثر، 3 دفعات كل 30 يوم)
  const t6 = await reg("inst@test.com"), two = [{course: "BUC112", scope: "full"}, {course: "BUC113", scope: "full"}];
  q = await Q(t6, {items: two}); ok(q.j.total === 45000 && q.j.offer.allowed === true && q.j.offer.plan.length === 3 && q.j.n === 1, "two courses offer installments");
  q = await Q(t6, {items: two, installments: 3});
  ok(q.s === 200 && q.j.plan.length === 3 && q.j.plan.reduce((a, p) => a + p.amount, 0) === 45000 && q.j.plan[0].amount === 15000 && Math.round((q.j.plan[1].dueAt - q.j.plan[0].dueAt) / 864e5) === 30 && Math.round((q.j.plan[2].dueAt - q.j.plan[0].dueAt) / 864e5) === 60, "3 equal installments, 30 days apart");
  q = await Q(t6, {items: two, installments: 3, code: "FIX5"}); ok(q.j.total === 40000 && q.j.plan.reduce((a, p) => a + p.amount, 0) === 40000, "discount applies before splitting");
  ok((await Q(t6, {items: two, installments: 4})).j.code === "noinst", "only configured installment count");
  ok((await Q(t6, {items: [{course: "BUC112", scope: "full"}, {course: "BUC114", scope: "full"}], installments: 3})).j.code === "noinst", "no installments past access end");
  await call("/api/admin/discount", {...A, body: {code: "ODD", kind: "fixed", value: "0.001"}});
  q = await Q(t6, {items: two, installments: 3, code: "ODD"}); ok(q.j.total === 44999 && q.j.plan.map(p => p.amount).join() === "15001,14999,14999", "remainder fils go in first installment");
  r = await pay(t6, {items: two, installments: 3}); inv = lastInv();
  ok(r.s === 200 && inv.b.InvoiceValue === 15, "first installment invoice = one third");
  ok(!subOf("inst@test.com"), "no access before first installment is paid");
  rr = await ret(inv.id); ok(rr.headers.get("Location").endsWith("?pay=ok#/my") && subOf("inst@test.com")?.p_final === 1, "first installment opens both courses, goes to my page");
  let my = (await call("/api/my", {token: t6})).j; const ord = my.orders[0];
  ok(my.subs.length === 2 && ord.status === "active" && ord.installments.map(i => i.status).join() === "paid,due,due" && ord.installments.every(i => !i.overdue), "my page shows installments, none overdue");
  ok((await call("/api/my")).s === 401, "my needs login");
  const i2 = ord.installments[1].id, i3 = ord.installments[2].id;
  ok((await call("/api/pay/next", {method: "POST", token: t6, body: {inst: i3}})).s === 409, "must pay installments in order");
  ok((await call("/api/pay/next", {method: "POST", token: t, body: {inst: i2}})).s === 404, "can't pay someone else's installment");
  ok((await call("/api/pay/next", {method: "POST", token: t6, body: {inst: ord.installments[0].id}})).s === 409, "paid installment can't be paid again");
  sql.prepare("UPDATE installments SET due_at=? WHERE id=?").run(Date.now() - 864e5, i2);
  my = (await call("/api/my", {token: t6})).j; ok(my.orders[0].installments[1].overdue === true, "late installment flagged overdue but access stays");
  ok((await call(`/api/lecture?id=${L(2)}`, {token: t6})).s === 200, "overdue student keeps access");
  let od = (await call("/api/admin/orders", {admin: ADMIN})).j; ok(od.overdue.length === 1 && od.overdue[0].email === "inst@test.com" && od.recent.length >= 1, "admin sees overdue list");
  ok((await call("/api/admin/overview", {admin: ADMIN})).j.overdue === 1, "overview counts overdue");
  r = await call("/api/pay/next", {method: "POST", token: t6, body: {inst: i2}}); inv = lastInv();
  ok(r.s === 200 && inv.b.InvoiceValue === 15, "next installment invoice"); await ret(inv.id);
  ok((await call("/api/admin/orders", {admin: ADMIN})).j.overdue.length === 0, "paid installment leaves overdue list");
  // الثالثة تنسدد يدوي من اللوحة (تحويل بنكي)
  ok((await call("/api/admin/inst", {...A, body: {id: i3, paid: true}})).s === 200, "admin marks installment paid");
  my = (await call("/api/my", {token: t6})).j; ok(my.orders[0].status === "done" && my.orders[0].installments.every(i => i.status === "paid"), "order done when all paid");
  ok((await call("/api/admin/inst", {...A, body: {id: i3, paid: false}})).s === 200 && (await call("/api/my", {token: t6})).j.orders[0].status === "active", "admin can reopen installment");
  // التقسيط ينقفل من الإعدادات
  ok((await call("/api/admin/settings", {...A, body: {on: false, count: 3, gap: 30, min: 2}})).s === 200, "admin turns installments off");
  ok((await Q(await reg("off@test.com"), {items: two})).j.offer.allowed === false, "installments off from settings");
  ok((await call("/api/admin/settings", {...A, body: {on: true, count: 9, gap: 30, min: 2}})).s === 400, "bad settings rejected");
  await call("/api/admin/settings", {...A, body: {on: true, count: 2, gap: 15, min: 1}});
  q = await Q(await reg("two@test.com"), {items: [full], installments: 2}); ok(q.s === 200 && q.j.plan.length === 2 && q.j.plan[1].amount === 12500, "settings change count/gap/min (2 installments, one course)");
  await call("/api/admin/settings", {...A, body: {on: true, count: 3, gap: 30, min: 2}});
  // منح يدوي بجزء
  ok((await call("/api/admin/grant", {...A, body: {email: "off@test.com", course: "BUC112", parts: "final"}})).s === 200 && subOf("off@test.com").p_mid === 0 && subOf("off@test.com").p_final === 1, "manual grant of one part");
  // الاشتراك المنتهي ما يرجّع أجزاءه القديمة
  sql.prepare("UPDATE subs SET ends=1 WHERE uid=(SELECT id FROM users WHERE email='off@test.com') AND course='BUC112'").run();
  await payAndReturn(await (async () => { const a = await call("/api/auth/start", {method: "POST", body: {email: "off@test.com", mode: "login"}}); return (await call("/api/auth/verify", {method: "POST", body: {email: "off@test.com", code: a.j.devCode}})).j.token; })(), {items: [{course: "BUC112", scope: "mid"}]});
  ok(subOf("off@test.com").p_mid === 1 && subOf("off@test.com").p_final === 0, "expired sub restarts with only the newly paid part");
  ok((await call("/api/admin/lecture-delete", {...A, body: {course: "BUC112", n: 3}})).s === 200 && (await call("/api/admin/lectures?course=BUC112", {admin: ADMIN})).j.lectures.length === 2, "lecture delete");
  ok((await call("/api/admin/discount-delete", {...A, body: {code: "OFF"}})).s === 200, "discount delete");
}
{
  const raw = await worker.fetch(new Request("https://x.test/api/courses"), env, ctx), h = raw.headers;
  ok(/frame-ancestors 'none'/.test(h.get("Content-Security-Policy") || "") && h.get("X-Frame-Options") === "DENY" && h.get("X-Content-Type-Options") === "nosniff" && /max-age=\d+/.test(h.get("Strict-Transport-Security") || ""), "security headers on API");
  const bad404 = await worker.fetch(new Request("https://x.test/api/nope"), env, ctx);
  ok(bad404.headers.get("X-Frame-Options") === "DENY", "security headers on errors");
}
{
  // ---- الفيديو (توكن Stream موقّع) + المقاطع + المكان + العلامات + الملفات
  sql.prepare("UPDATE courses SET active=1 WHERE code='BUC112'").run();
  const A = {admin: ADMIN, method: "POST"};
  const reg = async email => { const a = await call("/api/auth/start", {method: "POST", body: {email, first: "سالم", last: "الراشد", phone: "55500011", mode: "signup"}}); return (await call("/api/auth/verify", {method: "POST", body: {email, code: a.j.devCode}})).j.token; };
  const kp = crypto.generateKeyPairSync("rsa", {modulusLength: 2048}), jwk = kp.privateKey.export({format: "jwk"}); jwk.alg = "RS256";
  const ids = (await call("/api/admin/lectures?course=BUC112", {admin: ADMIN})).j.lectures, L1 = ids.find(x => x.n === 1).id, L2 = ids.find(x => x.n === 2).id;
  ok((await call("/api/admin/lecture", {...A, body: {course: "BUC112", n: 1, title: "المحاضرة الأولى", minutes: 30, free: true, videoRef: "vidABC"}})).s === 200 && (await call("/api/admin/lecture", {...A, body: {course: "BUC112", n: 2, title: "المحاضرة الثانية", minutes: 40, videoRef: "vidPAID"}})).s === 200, "set video refs");
  const stu = await reg("vid@test.com"), stu2 = await reg("vid2@test.com");
  // بدون إعداد Stream: ما يطلع توكن
  let g = await call("/api/lecture?id=" + L1, {token: stu}); ok(g.s === 200 && g.j.video.ready === false && g.j.video.has === true && !("src" in g.j.video), "no Stream config -> not ready, no src");
  env.STREAM_KEY_ID = "k1"; env.STREAM_JWK = Buffer.from(JSON.stringify(jwk)).toString("base64"); env.STREAM_CUSTOMER_CODE = "abcdef1234567890";
  g = await call("/api/lecture?id=" + L1, {token: stu, ipaddr: "9.9.9.9"});
  const m = /^https:\/\/customer-abcdef1234567890\.cloudflarestream\.com\/([\w-]+)\.([\w-]+)\.([\w-]+)\/iframe$/.exec(g.j.video.src || "");
  ok(g.j.video.ready && m && g.j.video.ttl === 3600, "ready with signed iframe src");
  const dec = x => JSON.parse(Buffer.from(x, "base64url").toString()), hd = m && dec(m[1]), pl = m && dec(m[2]);
  ok(hd?.alg === "RS256" && hd?.kid === "k1" && pl?.sub === "vidABC" && pl?.kid === "k1" && pl.exp - pl.nbf >= 3600 && pl.exp - pl.nbf <= 3700 && !pl.accessRules, "token header/payload, 1h ttl, no IP rule by default");
  ok(m && crypto.verify("RSA-SHA256", Buffer.from(m[1] + "." + m[2]), kp.publicKey, Buffer.from(m[3], "base64url")), "token signature verifies with public key");
  // الأدمن: تقييد بالـIP ومدة أقصر
  ok((await call("/api/admin/media-settings", {...A, body: {ttl: 5, ipLock: false, fileLimit: 3, stamp: false}})).s === 400, "bad ttl rejected");
  ok((await call("/api/admin/media-settings", {...A, body: {ttl: 30, ipLock: true, fileLimit: 3, stamp: false}})).s === 200, "media settings saved");
  g = await call("/api/lecture?id=" + L1, {token: stu, ipaddr: "9.9.9.9"}); const pl2 = dec(g.j.video.src.split("/")[3].split(".")[1]);
  ok(g.j.video.ttl === 1800 && pl2.accessRules?.[0]?.type === "ip.src" && pl2.accessRules[0].ip[0] === "9.9.9.9" && pl2.accessRules[1].type === "any" && pl2.accessRules[1].action === "block", "IP lock rule + 30 min ttl");
  await call("/api/admin/media-settings", {...A, body: {ttl: 60, ipLock: false, fileLimit: 3, stamp: false}});
  // المحاضرة المدفوعة: بدون اشتراك لا توكن
  ok((await call("/api/lecture?id=" + L2, {token: stu})).s === 403 && (await call("/api/video-token?id=" + L2, {token: stu})).s === 403, "paid lecture video blocked without sub");
  ok((await call("/api/video-token?id=" + L1)).s === 401, "video-token needs login");
  r = await call("/api/video-token?id=" + L1, {token: stu}); ok(r.s === 200 && r.j.video.ready && r.j.video.src.includes("/iframe"), "video-token refresh");
  // مقاطع
  ok((await call("/api/admin/chapters", {...A, body: {course: "BUC112", n: 1, chapters: [{t: -5, title: "x"}]}})).s === 400 && (await call("/api/admin/chapters", {...A, body: {course: "BUC112", n: 1, chapters: [{t: 60, title: "ثاني"}, {t: 0, title: "أول"}]}})).s === 200, "chapters validated + saved");
  g = await call("/api/lecture?id=" + L1, {token: stu}); ok(g.j.video.chapters.length === 2 && g.j.video.chapters[0].t === 0 && g.j.video.chapters[1].title === "ثاني", "chapters sorted in lecture response");
  // مكان التوقف
  ok((await call("/api/progress", {method: "POST", body: {id: L1, pos: 77.9, dur: 300}})).s === 401, "progress needs login");
  ok((await call("/api/progress", {method: "POST", token: stu, body: {id: L1, pos: 77.9, dur: 300}})).s === 200, "progress saved");
  ok((await call("/api/lecture?id=" + L1, {token: stu})).j.video.pos === 77, "resume position returned");
  ok((await call("/api/lecture?id=" + L1, {token: stu2})).j.video.pos === 0, "progress is per student");
  await call("/api/progress", {method: "POST", token: stu, body: {id: L1, pos: 99999999, dur: -4}}); ok((await call("/api/lecture?id=" + L1, {token: stu})).j.video.pos === 86400, "progress clamped");
  ok((await call("/api/progress", {method: "POST", token: stu, body: {id: L2, pos: 5, dur: 10}})).s === 403, "no progress on locked lecture");
  // علامات
  r = await call("/api/mark", {method: "POST", token: stu, body: {id: L1, t: 61.7, note: "  سؤال مهم  "}}); const mid = r.j.id;
  ok(r.s === 200 && r.j.t === 61 && r.j.note === "سؤال مهم", "mark added");
  ok((await call("/api/mark", {method: "POST", token: stu, body: {id: L1, t: -1}})).s === 400, "bad mark time");
  ok((await call("/api/lecture?id=" + L1, {token: stu})).j.video.marks.length === 1 && (await call("/api/lecture?id=" + L1, {token: stu2})).j.video.marks.length === 0, "marks are private");
  await call("/api/mark-delete", {method: "POST", token: stu2, body: {id: mid}}); ok((await call("/api/lecture?id=" + L1, {token: stu})).j.video.marks.length === 1, "other student can't delete my mark");
  for (let i = 0; i < 39; i++) await call("/api/mark", {method: "POST", token: stu, body: {id: L1, t: i, note: "n"}});
  ok((await call("/api/mark", {method: "POST", token: stu, body: {id: L1, t: 5}})).s === 400, "marks capped at 40");
  await call("/api/mark-delete", {method: "POST", token: stu, body: {id: mid}}); ok((await call("/api/lecture?id=" + L1, {token: stu})).j.video.marks.length === 39, "mark deleted by owner");
  // الملفات (R2 وهمي)
  const bucket = new Map();
  const up = (lec, name, bytes) => worker.fetch(new Request(`https://x.test/api/admin/file-upload?lecture=${lec}&name=${encodeURIComponent(name)}`, {method: "POST", headers: {"X-Admin-Key": ADMIN, "Content-Length": String(bytes.length), "CF-Connecting-IP": "10.9.9.9"}, body: bytes}), env, ctx);
  ok((await up(L1, "a.pdf", Buffer.from("%PDF-1.4 x"))).status === 503, "upload refused when R2 not bound");
  env.FILES = {put: async (k, body) => bucket.set(k, Buffer.from(await new Response(body).arrayBuffer())), get: async k => bucket.has(k) ? {body: bucket.get(k), arrayBuffer: async () => bucket.get(k)} : null, delete: async k => bucket.delete(k)};
  const raw = Buffer.from("%PDF-1.4 fake pdf bytes for test");
  ok((await up(L1, "evil.exe", raw)).status === 400 && (await up(999, "a.pdf", raw)).status === 400, "bad type / lecture rejected");
  let ur = await up(L1, "ملخص.pdf", raw), fid = (await ur.json()).id; ok(ur.status === 200 && fid > 0 && bucket.size === 1, "file uploaded to R2");
  const getF = (id, token) => worker.fetch(new Request("https://x.test/api/file?id=" + id, {headers: {...(token ? {Authorization: "Bearer " + token} : {}), "CF-Connecting-IP": "10.8.8.8"}}), env, ctx);
  g = await call("/api/lecture?id=" + L1, {token: stu}); ok(g.j.files.length === 1 && g.j.files[0].left === 3 && g.j.filesReady, "file listed with 3 downloads left");
  ok((await getF(fid)).status === 401, "file needs login");
  let fr = await getF(fid, stu); ok(fr.status === 200 && Buffer.from(await fr.arrayBuffer()).equals(raw) && /attachment/.test(fr.headers.get("Content-Disposition")) && fr.headers.get("Content-Type") === "application/pdf" && fr.headers.get("Cache-Control") === "no-store", "file delivered as attachment (unstamped by default)");
  await getF(fid, stu); await getF(fid, stu);
  fr = await getF(fid, stu); ok(fr.status === 403 && (await fr.json()).code === "limit", "4th download blocked (limit 3)");
  ok((await call("/api/lecture?id=" + L1, {token: stu})).j.files[0].left === 0 && (await call("/api/lecture?id=" + L1, {token: stu2})).j.files[0].left === 3, "limit is per student");
  ok((await call("/api/admin/file-reset", {...A, body: {email: "vid@test.com", id: fid}})).s === 200 && (await getF(fid, stu)).status === 200, "admin can reset a student's downloads");
  // ملف بمحاضرة مدفوعة
  const fid2 = (await (await up(L2, "paid.pdf", raw)).json()).id;
  ok((await getF(fid2, stu)).status === 403 && sql.prepare("SELECT COUNT(*) n FROM downloads WHERE file_id=?").get(fid2).n === 0, "paid lecture file blocked and no download counted");
  ok((await call("/api/admin/files?lecture=" + L1, {admin: ADMIN})).j.files.length === 1, "admin lists files");
  // ختم PDF (يحتاج pdf-lib)
  let lib = null; try { lib = await import("pdf-lib"); } catch {}
  if (lib) {
    const d = await lib.PDFDocument.create(); d.addPage([300, 300]); const real = Buffer.from(await d.save());
    const fid3 = (await (await up(L1, "real.pdf", real)).json()).id;
    ok((await call("/api/admin/media-settings", {...A, body: {ttl: 60, ipLock: false, fileLimit: 3, stamp: true}})).s === 200, "stamp on");
    fr = await getF(fid3, stu); const out = Buffer.from(await fr.arrayBuffer());
    ok(fr.status === 200 && out.subarray(0, 4).toString() === "%PDF" && !out.equals(real) && (await lib.PDFDocument.load(out)).getPageCount() === 1, "PDF stamped with student identity");
    // ملف غير PDF ما ينختم، وملف خربان ما يستهلك مرة تنزيل
    const fid4 = (await (await up(L1, "bad.pdf", Buffer.from("not a pdf at all"))).json()).id;
    fr = await getF(fid4, stu); ok(fr.status === 500 && sql.prepare("SELECT n FROM downloads WHERE file_id=? AND uid=(SELECT id FROM users WHERE email='vid@test.com')").get(fid4)?.n === 0, "stamp failure refunds the download");
    await call("/api/admin/media-settings", {...A, body: {ttl: 60, ipLock: false, fileLimit: 3, stamp: false}});
  } else console.log("note: pdf-lib not installed here, PDF stamp test skipped");
  const nBefore = bucket.size; ok((await call("/api/admin/file-delete", {...A, body: {id: fid}})).s === 200 && bucket.size === nBefore - 1 && (await getF(fid, stu)).status === 404, "file deleted from DB and R2");
  // ربط Stream (بدون مفتاح توقيع): التوكن يجي من Cloudflare
  {
    const keepKid = env.STREAM_KEY_ID, keepJwk = env.STREAM_JWK; delete env.STREAM_KEY_ID; delete env.STREAM_JWK;
    ok((await call("/api/lecture?id=" + L1, {token: stu})).j.video.ready === false, "no key and no binding -> not ready");
    const calls = [], upd = [];
    env.STREAM = {video: id => ({generateToken: async o => { calls.push({id, o}); return "BT" + calls.length; }, update: async p => { upd.push({id, p}); if (id === "vidBAD") throw new Error("nope"); return {}; }})};
    let gb = await call("/api/lecture?id=" + L1, {token: stu, ipaddr: "8.8.8.8"});
    const now = Math.floor(Date.now() / 1000), c0 = calls[0];
    ok(gb.j.video.ready && gb.j.video.src === "https://customer-abcdef1234567890.cloudflarestream.com/BT1/iframe" && c0.id === "vidABC" && c0.o.expiresAt - now >= 3590 && c0.o.expiresAt - now <= 3610 && c0.o.notBefore < now && !c0.o.accessRules, "binding token: iframe src, 1h, no IP rule");
    await call("/api/admin/media-settings", {...A, body: {ttl: 240, ipLock: true, fileLimit: 3, stamp: false}});
    await call("/api/lecture?id=" + L1, {token: stu, ipaddr: "8.8.8.8"}); const c1 = calls.at(-1);
    ok(c1.o.expiresAt - now <= 14410 && c1.o.accessRules?.[0]?.ip?.[0] === "8.8.8.8" && c1.o.accessRules[1].type === "any", "binding token: ttl in range + IP rule");
    await call("/api/admin/media-settings", {...A, body: {ttl: 60, ipLock: false, fileLimit: 3, stamp: false}});
    ok((await call("/api/admin/media-settings", {admin: ADMIN})).j.binding === true, "media-settings reports binding");
    let sv = await call("/api/admin/lecture", {...A, body: {course: "BUC112", n: 1, title: "المحاضرة الأولى", minutes: 30, free: true, videoRef: "vidABC"}});
    ok(sv.j.stream === "ok" && upd.at(-1).id === "vidABC" && upd.at(-1).p.requireSignedURLs === true && upd.at(-1).p.allowedOrigins.includes("asckwt.com") && upd.at(-1).p.allowedOrigins.includes("asc-courses.m7mdaltalab.workers.dev"), "saving a video locks it (signed URLs + origins)");
    sv = await call("/api/admin/lecture", {...A, body: {course: "BUC112", n: 1, title: "المحاضرة الأولى", minutes: 30, free: true, videoRef: "vidBAD"}});
    ok(sv.s === 200 && sv.j.stream === "failed", "lock failure is reported, lecture still saved");
    await call("/api/admin/lecture", {...A, body: {course: "BUC112", n: 1, title: "المحاضرة الأولى", minutes: 30, free: true, videoRef: "vidABC"}});
    delete env.STREAM; env.STREAM_KEY_ID = keepKid; env.STREAM_JWK = keepJwk;
    ok((await call("/api/lecture?id=" + L1, {token: stu})).j.video.src.split("/")[3].split(".").length === 3, "falls back to signing key when no binding");
  }
  // رفع الفيديو الكبير (tus): الـWorker يجهّز الرابط والمتصفح يرفع مباشرة
  {
    const keepFetch = globalThis.fetch; let seen = null;
    globalThis.fetch = async (u, init) => { seen = {u: String(u), init}; return new Response(null, {status: 201, headers: {Location: "https://upload.cloudflarestream.com/tus/abc123", "stream-media-id": "uidXYZ"}}); };
    const start = body => call("/api/admin/video-upload-start", {...A, body});
    ok((await start({size: 1e9, maxMinutes: 120, name: "x"})).s === 503, "big upload off without API token");
    env.STREAM_API_TOKEN = "tok"; env.CF_ACCOUNT_ID = "9143af4725a4287ee5ec05a11c6b9dcd";
    ok((await call("/api/admin/video-upload-start", {method: "POST", body: {size: 5}})).s === 401, "upload-start needs admin key");
    ok((await start({size: 0, maxMinutes: 60})).s === 400 && (await start({size: 31 * 1024 ** 3, maxMinutes: 60})).s === 400 && (await start({size: 1e6, maxMinutes: 999})).s === 400, "upload-start validates size and duration");
    const r1 = await start({size: 3e9, maxMinutes: 150, name: "محاضرة 1"});
    const md = Object.fromEntries(seen.init.headers["Upload-Metadata"].split(",").map(x => { const [k, v] = x.split(" "); return [k, v ? Buffer.from(v, "base64").toString() : true]; }));
    ok(r1.s === 200 && r1.j.uploadURL === "https://upload.cloudflarestream.com/tus/abc123" && r1.j.uid === "uidXYZ", "upload-start returns tus URL and uid");
    ok(seen.u === "https://api.cloudflare.com/client/v4/accounts/9143af4725a4287ee5ec05a11c6b9dcd/stream?direct_user=true" && seen.init.headers.Authorization === "Bearer tok" && seen.init.headers["Upload-Length"] === "3000000000" && seen.init.headers["Tus-Resumable"] === "1.0.0", "calls Stream tus endpoint with token and length");
    ok(md.maxDurationSeconds === "9000" && md.requiresignedurls === true && md.allowedorigins.includes("asckwt.com") && md.name === "محاضرة 1", "metadata: duration, signed URLs, origins, name");
    ok(!JSON.stringify(r1.j).includes("tok"), "token never returned to the browser");
    globalThis.fetch = async () => new Response("{}", {status: 403});
    ok((await start({size: 1e6, maxMinutes: 60})).s === 502, "Stream refusal reported");
    ok((await call("/api/admin/media-settings", {admin: ADMIN})).j.bigUpload === true, "media-settings reports big upload ready");
    globalThis.fetch = keepFetch; delete env.STREAM_API_TOKEN; delete env.CF_ACCOUNT_ID;
  }
  // الشكاوى والملاحظات
  {
    const login = async email => { const s0 = await call("/api/auth/start", {method: "POST", body: {email, first: "سارة", last: "الكندري", phone: "5551 7777", mode: "signup"}}); return (await call("/api/auth/verify", {method: "POST", body: {email, code: s0.j.devCode}})).j.token; };
    const tk = await login("tk@test.com"), post = (b, tok = tk) => call("/api/ticket", {method: "POST", body: b, token: tok});
    ok((await call("/api/ticket", {method: "POST", body: {subject: "مشكلة", message: "تفاصيل المشكلة هنا"}})).s === 401, "ticket needs login");
    ok((await post({subject: "", message: "تفاصيل المشكلة هنا"})).s === 400, "ticket needs subject");
    ok((await post({subject: "مشكلة", message: "قصيرة"})).s === 400, "ticket needs details");
    const r = await post({kind: "payment", course: "buc112", subject: "الدفع ما اشتغل", message: "دفعت وما انفتحت المادة\nالرجاء المراجعة"});
    ok(r.s === 200 && r.j.id > 0, "ticket sent");
    const mine = (await call("/api/tickets", {token: tk})).j.tickets;
    ok(mine.length === 1 && mine[0].kind === "payment" && mine[0].course === "BUC112" && mine[0].status === "new" && mine[0].message.includes("\n"), "student sees own ticket");
    ok((await call("/api/tickets", {token: await login("other-tk@test.com")})).j.tickets.length === 0, "tickets are private");
    const adm = (await call("/api/admin/tickets", {admin: ADMIN})).j;
    ok(adm.counts.new === 1 && adm.tickets[0].email === "tk@test.com" && adm.tickets[0].subject === "الدفع ما اشتغل", "admin sees ticket with student");
    ok((await call("/api/admin/overview", {admin: ADMIN})).j.newTickets === 1, "overview counts new tickets");
    ok((await call("/api/admin/tickets")).s === 401, "tickets need admin key");
    ok((await call("/api/admin/ticket-update", {method: "POST", admin: ADMIN, body: {id: r.j.id, status: "closed", reply: "تم حل المشكلة"}})).s === 200, "admin replies");
    const after = (await call("/api/tickets", {token: tk})).j.tickets[0];
    ok(after.status === "closed" && after.reply === "تم حل المشكلة" && after.replied > 0, "student sees reply and status");
    ok((await call("/api/admin/tickets?status=new", {admin: ADMIN})).j.tickets.length === 0, "status filter works");
    for (let i = 0; i < 4; i++) await post({subject: "رسالة " + i, message: "نص الرسالة رقم " + i + " كامل"});
    ok((await post({subject: "السادسة", message: "هذي فوق الحد اليومي"})).s === 429, "daily ticket limit");
    await call("/api/admin/ticket-delete", {method: "POST", admin: ADMIN, body: {id: r.j.id}});
    ok((await call("/api/admin/tickets", {admin: ADMIN})).j.tickets.every(x => x.id !== r.j.id), "admin deletes ticket");
  }
  // أدوات المادة + متابعة تقدّم الطلاب
  {
    const mk = async (email, parts) => { const id = sql.prepare("INSERT INTO users(email,first,last,phone,created) VALUES(?,?,?,?,?)").run(email, "طالب", email.split("@")[0], "55512345", Date.now()).lastInsertRowid;
      if (parts) sql.prepare("INSERT INTO subs(uid,course,starts,ends,created,p_mid,p_final) VALUES(?,?,?,?,?,?,?)").run(id, "BUC112", Date.now(), Date.now() + 864e5, Date.now(), parts.mid ? 1 : 0, parts.final ? 1 : 0);
      const tokn = "ab".repeat(24).slice(0, 46) + String(id).padStart(2, "0"); sql.prepare("INSERT INTO sessions(th,uid,created,last_seen) VALUES(?,?,?,?)").run(h(tokn), id, Date.now(), Date.now()); return {id, tok: tokn}; };
    const L = sql.prepare("SELECT id,n,part,video_ref FROM lectures WHERE course='BUC112' ORDER BY n").all();
    for (const l of L) sql.prepare("UPDATE lectures SET video_ref=? WHERE id=?").run(l.video_ref || "f".repeat(32), l.id);
    const sub = await mk("prog-a@test.com", {mid: 1, final: 0}), none = await mk("prog-b@test.com", null);
    const l1 = L.find(l => l.n === 1), l2 = L.find(l => l.n === 2);
    sql.prepare("INSERT INTO progress(uid,lecture_id,pos,dur,updated) VALUES(?,?,?,?,?)").run(sub.id, l1.id, 1700, 1800, Date.now());
    sql.prepare("INSERT INTO progress(uid,lecture_id,pos,dur,updated) VALUES(?,?,?,?,?)").run(sub.id, l2.id, 600, 2400, Date.now());
    // الأدوات
    const T = tools => call("/api/admin/course", {method: "POST", admin: ADMIN, body: {code: "BUC112", title: "Business Communication 2", price: "10", priceMid: "6", priceFinal: "6", active: true, sort: 1, tools}});
    ok((await T({rooms: true, ai: true, quizzes: [{t: "اختبر نفسك 1", u: "https://www.asckwt.com/q/buc112-r8n2/"}]})).s === 200, "course tools saved");
    ok((await T({quizzes: [{t: "x", u: "https://evil.com/q/"}]})).s === 400, "quiz link must be asckwt.com");
    ok((await T({quizzes: [{t: "x", u: "javascript:alert(1)"}]})).s === 400, "quiz js link rejected");
    let c = (await call("/api/course?c=BUC112", {token: sub.tok})).j;
    ok(c.tools && c.tools.rooms && c.tools.ai && c.tools.roomsUrl === "https://www.asckwt.com/rooms/?c=BUC112" && c.tools.quizzes.length === 1, "subscriber gets tools");
    ok((await call("/api/course?c=BUC112", {token: none.tok})).j.tools === null && (await call("/api/course?c=BUC112")).j.tools === null, "non-subscriber gets no tools");
    ok((await call("/api/courses", {token: sub.tok})).j.courses.every(x => x.tools === undefined), "tools not in public list");
    // نسبة المشاهدة للطالب
    ok(c.lectures.find(l => l.n === 1).pct === 94 && c.lectures.find(l => l.n === 2).pct === 25 && c.donePct === 90, "student sees own watch percent");
    // تقرير الإدارة
    const pr = (await call("/api/admin/progress?course=BUC112", {admin: ADMIN})).j, st = pr.students.find(x => x.email === "prog-a@test.com");
    ok(st && st.done === 1 && st.watched === 2 && st.avg > 0 && st.sub.mid && !st.sub.final, "admin progress per student");
    ok(pr.lectures.find(l => l.n === 1).done >= 1 && pr.lectures.find(l => l.n === 1).watched >= 1, "admin progress per lecture");
    ok((await call("/api/admin/progress?course=BUC112")).s === 401, "progress needs admin key");
    ok((await call("/api/admin/progress?course=NOPE", {admin: ADMIN})).j.students.length === 0, "progress for unknown course is empty");
  }
  // مساعد الطالب + أمان الدخول
  {
    const mk = async (email, parts) => { const id = sql.prepare("INSERT INTO users(email,first,last,phone,created) VALUES(?,?,?,?,?)").run(email, "سالم", "الراشد", "55599911", Date.now()).lastInsertRowid;
      if (parts) sql.prepare("INSERT INTO subs(uid,course,starts,ends,created,p_mid,p_final) VALUES(?,?,?,?,?,?,?)").run(id, "BUC112", Date.now(), Date.now() + 864e5, Date.now(), 1, 0);
      const tk = "cd".repeat(22) + String(id).padStart(4, "0"); sql.prepare("INSERT INTO sessions(th,uid,created,last_seen) VALUES(?,?,?,?)").run(h(tk), id, Date.now(), Date.now()); return {id, tok: tk}; };
    const setTools = tools => call("/api/admin/course", {method: "POST", admin: ADMIN, body: {code: "BUC112", title: "Business Communication 2", price: "10", priceMid: "6", priceFinal: "6", active: true, sort: 1, accessUntil: "2027-02-01", tools}});
    const subU = await mk("as-sub@test.com", true), preU = await mk("as-pre@test.com", false);
    const ask = (u, q, extra = {}) => call("/api/ask", {method: "POST", token: u && u.tok, body: {course: "BUC112", q, ...extra}, ipaddr: "9.9.9." + (u ? u.id : 1)});
    ok((await setTools({rooms: false, ai: true, quizzes: []})).s === 200, "enable assistant flag");
    ok((await ask(null, "سؤال")).s === 401, "assistant needs login");
    ok((await ask(subU, "شنو الاتصال؟")).s === 503, "assistant off when no model bound");
    ok((await call("/api/course?c=BUC112", {token: subU.tok})).j.assist === null, "no assist info when model missing");
    const prompts = []; let nextAnswer = "الاتصال هو تبادل المعلومات.";
    env.AI = {run: async (m, input) => { prompts.push({m, input}); return {choices: [{message: {content: nextAnswer}}]}; }};
    const keepF = globalThis.fetch;
    globalThis.fetch = async u => String(u).endsWith("ai/kb/BUC112.md") ? new Response("SECRET_KB_TEXT مواعيد المادة") : new Response("", {status: 404});
    ok((await call("/api/course?c=BUC112", {token: subU.tok})).j.assist.mode === "sub" && (await call("/api/course?c=BUC112", {token: preU.tok})).j.assist.mode === "pre", "assist mode per student");
    let a = await ask(subU, "اشرح لي ما هو الاتصال؟", {lecture: 1});
    ok(a.s === 200 && a.j.answer === "الاتصال هو تبادل المعلومات." && a.j.left === 39 && a.j.id > 0, "subscriber gets answer");
    const sys = prompts.at(-1).input.messages[0].content;
    ok(prompts.at(-1).input.messages[0].role === "system" && sys.includes("SECRET_KB_TEXT") && sys.includes("المحاضرة الأولى") && sys.includes("سالم"), "subscriber prompt has course knowledge, lecture and name");
    a = await ask(preU, "كم سعر الاشتراك؟");
    ok(a.s === 200 && !prompts.at(-1).input.messages[0].content.includes("SECRET_KB_TEXT") && prompts.at(-1).input.messages[0].content.includes("الميدتيرم: 6 د.ك"), "visitor gets prices only, no course knowledge");
    ok(prompts.at(-1).input.messages[0].content.includes("وضع الزائر") && !prompts.at(-1).input.messages[0].content.includes("وضع الطالب المشترك"), "visitor mode prompt");
    // لهجة + إزالة التفكير
    nextAnswer = "<think>تحليل داخلي</think>وش رايك كذا زين"; a = await ask(subU, "سؤال لهجة");
    ok(a.j.answer === "شنو رايك جذي زين" && !a.j.answer.includes("think"), "dialect fix and reasoning stripped");
    nextAnswer = "ok";
    // السجل: لازم يتبدّل طالب/مساعد، ويُقصّ
    await ask(subU, "سؤال بسجل", {history: [{role: "assistant", content: "x"}, {role: "user", content: "سؤال قديم"}, {role: "assistant", content: "جواب قديم"}, {role: "user", content: "معلّق"}]});
    const msgs = prompts.at(-1).input.messages.slice(1);
    ok(msgs.length === 3 && msgs.map(m => m.role).join() === "user,assistant,user" && msgs[0].content === "سؤال قديم" && msgs.at(-1).content === "سؤال بسجل", "history normalised");
    ok((await ask(subU, "x")).s === 400, "too short question rejected");
    a = await ask(subU, "ن".repeat(5000)); ok(a.s === 200 && prompts.at(-1).input.messages.at(-1).content.length <= 1200, "question truncated");
    // حد الدقيقة
    let lim = 0; for (let i = 0; i < 8; i++) if ((await ask(subU, "سؤال سريع " + i)).s === 429) lim++;
    ok(lim >= 1, "per-minute limit");
    // الحد اليومي: الزائر 10
    const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
    sql.prepare("INSERT OR REPLACE INTO counters(k,n,ts) VALUES(?,?,?)").run(`ask:${preU.id}:${day}`, 10, Date.now());
    a = await ask(preU, "سؤال زيادة"); ok(a.s === 429 && a.j.code === "cap", "daily cap for visitors");
    // تسجيل + تقييم + لوحة الإدارة
    const row = sql.prepare("SELECT * FROM ask_log WHERE uid=? ORDER BY id DESC LIMIT 1").get(subU.id);
    ok(row && row.course === "BUC112" && row.mode === "sub", "ask logged");
    ok((await call("/api/ask-feedback", {method: "POST", token: subU.tok, body: {id: row.id, v: -1}})).s === 200 && sql.prepare("SELECT fb FROM ask_log WHERE id=?").get(row.id).fb === -1, "feedback stored");
    ok((await call("/api/ask-feedback", {method: "POST", token: preU.tok, body: {id: row.id, v: 1}})).s === 200 && sql.prepare("SELECT fb FROM ask_log WHERE id=?").get(row.id).fb === -1, "cannot rate others' answers");
    ok((await call("/api/admin/asks?course=BUC112")).s === 401, "asks list needs admin");
    const al = (await call("/api/admin/asks?course=BUC112", {admin: ADMIN})).j; ok(al.total >= 5 && al.bad === 1 && al.asks[0].email && al.asks.every(x => x.course === "BUC112"), "admin sees asks");
    // المساعد مطفّى للمادة
    ok((await setTools({rooms: false, ai: false, quizzes: []})).s === 200 && (await ask(subU, "سؤال مطفّى")).s === 403, "assistant per-course switch");
    await setTools({rooms: false, ai: true, quizzes: []});
    // مسار Claude لو فيه مفتاح
    env.ANTHROPIC_API_KEY = "sk-test"; let seenReq = null;
    globalThis.fetch = async (u, init) => { if (String(u).includes("anthropic")) { seenReq = {u: String(u), init}; return new Response(JSON.stringify({content: [{type: "text", text: "جواب من كلود"}]})); } return new Response("", {status: 404}); };
    sql.prepare("DELETE FROM counters WHERE k LIKE 'askm:%'").run();
    a = await ask(subU, "سؤال لكلود"); ok(a.s === 200 && a.j.answer === "جواب من كلود" && seenReq.init.headers["x-api-key"] === "sk-test" && JSON.parse(seenReq.init.body).system.includes("مساعد الطالب"), "claude path");
    delete env.ANTHROPIC_API_KEY; delete env.AI; globalThis.fetch = keepF;
    // أمان كود الدخول: تخمين متوازي ما يتعدى 5 محاولات
    const sg = {email: "brute@test.com", first: "نايف", last: "العتيبي", phone: "55577711", mode: "signup"}, rs = await call("/api/auth/start", {method: "POST", body: sg}), good = rs.j.devCode;
    const bad = c => c === good ? "999999" : c;
    const burst = await Promise.all(Array.from({length: 30}, (_, i) => call("/api/auth/verify", {method: "POST", body: {email: sg.email, code: bad(String(100000 + i))}, ipaddr: "7.7.7." + i})));
    ok(sql.prepare("SELECT tries FROM codes WHERE email=?").get(sg.email).tries === 5 && burst.filter(x => x.s === 401).length === 5, "parallel code guesses capped at 5");
    ok((await call("/api/auth/verify", {method: "POST", body: {email: sg.email, code: good}, ipaddr: "7.7.7.99"})).s === 429, "correct code refused after too many tries");
    const rs2 = await call("/api/auth/start", {method: "POST", body: sg}); ok((await call("/api/auth/verify", {method: "POST", body: {email: sg.email, code: rs2.j.devCode}, ipaddr: "7.7.7.98"})).s === 200, "new code works");
    // حد IP للتحقق
    let ipLim = 0; for (let i = 0; i < 45; i++) if ((await call("/api/auth/verify", {method: "POST", body: {email: "nobody@test.com", code: "123456"}, ipaddr: "6.6.6.6"})).s === 429) ipLim++;
    ok(ipLim >= 4, "verify per-IP limit");
  }
  // إعلانات + موادي (كمّل من حيث وقفت) + مشاركة الحساب + وقت الفيديو للمساعد
  {
    const mk = async (email, sub) => { const id = sql.prepare("INSERT INTO users(email,first,last,phone,created) VALUES(?,?,?,?,?)").run(email, "ماجد", "الحربي", "55588822", Date.now()).lastInsertRowid;
      if (sub) sql.prepare("INSERT INTO subs(uid,course,starts,ends,created,p_mid,p_final) VALUES(?,?,?,?,?,1,1)").run(id, "BUC112", Date.now(), Date.now() + 864e5, Date.now());
      const tk = "ef".repeat(22) + String(id).padStart(4, "0"); sql.prepare("INSERT INTO sessions(th,uid,created,last_seen) VALUES(?,?,?,?)").run(h(tk), id, Date.now(), Date.now()); return {id, tok: tk}; };
    const u = await mk("news-sub@test.com", true), v = await mk("news-no@test.com", false);
    ok((await call("/api/admin/news", {method: "POST", body: {title: "x"}})).s === 401, "news admin only");
    ok((await call("/api/admin/news", {method: "POST", admin: ADMIN, body: {course: "BUC112", title: "تغيّر موعد الجلسة", body: "الجلسة الخميس", pinned: true}})).s === 200, "course news");
    ok((await call("/api/admin/news", {method: "POST", admin: ADMIN, body: {course: "", title: "إعلان عام للكل"}})).s === 200, "global news");
    ok((await call("/api/admin/news", {method: "POST", admin: ADMIN, body: {course: "NOPE", title: "إعلان"}})).s === 400, "news for unknown course rejected");
    ok((await call("/api/admin/news", {method: "POST", admin: ADMIN, body: {course: "", title: "ا"}})).s === 400, "news needs title");
    let c = (await call("/api/course?c=BUC112", {token: u.tok})).j;
    ok(c.news.length === 2 && c.news[0].pinned && c.news[0].title === "تغيّر موعد الجلسة", "subscriber sees pinned first");
    ok((await call("/api/course?c=BUC112", {token: v.tok})).j.news.length === 0, "non-subscriber gets no news");
    const my = (await call("/api/my", {token: u.tok})).j; ok(my.news.length === 2 && my.subs[0].course === "BUC112" && my.subs[0].total >= 1, "my page has news and progress");
    const nid = (await call("/api/admin/news", {admin: ADMIN})).j.news[0].id;
    ok((await call("/api/admin/news-delete", {method: "POST", admin: ADMIN, body: {id: nid}})).s === 200 && (await call("/api/course?c=BUC112", {token: u.tok})).j.news.length === 1, "news delete");
    // كمّل من حيث وقفت
    const lecs = sql.prepare("SELECT id,n,video_ref FROM lectures WHERE course='BUC112' AND video_ref<>'' ORDER BY n").all();
    sql.prepare("INSERT INTO progress(uid,lecture_id,pos,dur,updated) VALUES(?,?,?,?,?)").run(u.id, lecs[0].id, 600, 1800, Date.now());
    let sb = (await call("/api/my", {token: u.tok})).j.subs[0]; ok(sb.next && sb.next.id === lecs[0].id && sb.next.pct === 33 && sb.done === 0, "continue where you stopped");
    sql.prepare("UPDATE progress SET pos=1790 WHERE uid=? AND lecture_id=?").run(u.id, lecs[0].id);
    sb = (await call("/api/my", {token: u.tok})).j.subs[0]; ok(sb.done === 1 && (lecs.length < 2 || (sb.next && sb.next.id === lecs[1].id)), "next lecture after finishing one");
    // مشاركة الحساب: شبكات مختلفة
    for (let i = 0; i < 5; i++) await call("/api/lecture?id=" + lecs[0].id, {token: u.tok, ipaddr: "55.1.1." + i});
    const st = (await call("/api/admin/progress?course=BUC112", {admin: ADMIN})).j.students.find(x => x.uid === u.id); ok(st && st.nets === 5, "distinct networks counted");
    // وقت الفيديو للمساعد
    sql.prepare("UPDATE lectures SET chapters=? WHERE id=?").run(JSON.stringify([{t: 0, title: "مقدمة"}, {t: 600, title: "أنواع الاتصال"}]), lecs[0].id);
    await call("/api/admin/course", {method: "POST", admin: ADMIN, body: {code: "BUC112", title: "Business Communication 2", price: "10", priceMid: "6", priceFinal: "6", active: true, sort: 1, accessUntil: "2027-02-01", tools: {ai: true}}});
    let seen = ""; env.AI = {run: async (m, input) => { seen = input.messages[0].content; return {choices: [{message: {content: "تمام"}}]}; }};
    const kf = globalThis.fetch; globalThis.fetch = async () => new Response("", {status: 404});
    const r1 = await call("/api/ask", {method: "POST", token: u.tok, body: {course: "BUC112", lecture: lecs[0].id, t: 725, q: "اشرح لي هالجزء"}, ipaddr: "44.4.4.4"});
    ok(r1.s === 200 && seen.includes("12:05") && seen.includes("أنواع الاتصال"), "assistant knows video position and chapter");
    delete env.AI; globalThis.fetch = kf;
  }
  // معلومات الفيديو (الاسم والحجم) للعرض في اللوحة
  {
    const keepFetch = globalThis.fetch; let seen = null; const U = "a".repeat(32);
    const info = ref => call("/api/admin/video-info?ref=" + ref, {admin: ADMIN});
    ok((await info(U)).j.info === null, "video-info empty without token");
    env.STREAM_API_TOKEN = "tok"; env.CF_ACCOUNT_ID = "9143af4725a4287ee5ec05a11c6b9dcd";
    globalThis.fetch = async (u, init) => { seen = {u: String(u), init}; return new Response(JSON.stringify({result: {size: 316669952, duration: 1800.5, readyToStream: true, meta: {name: "محاضرة 1"}, status: {state: "ready"}}}), {status: 200}); };
    const r = await info(U);
    ok(r.j.info.name === "محاضرة 1" && r.j.info.size === 316669952 && r.j.info.ready === true && seen.u.endsWith("/stream/" + U) && seen.init.headers.Authorization === "Bearer tok", "video-info returns name, size, state");
    ok((await info("not-a-uid")).j.info === null, "video-info rejects bad id");
    ok((await call("/api/admin/video-info?ref=" + U, {})).s === 401, "video-info needs admin key");
    globalThis.fetch = async () => new Response("{}", {status: 404});
    ok((await info(U)).j.info === null, "video-info tolerates Stream error");
    globalThis.fetch = keepFetch; delete env.STREAM_API_TOKEN; delete env.CF_ACCOUNT_ID;
  }
  // عناوين الملفات وفيديوهات متعددة بعناوين
  {
    const lec = (await call("/api/admin/lectures?course=" + "BUC112", {admin: ADMIN})).j.lectures.find(x => x.n === 1);
    const free = lec;
    const add = await call("/api/admin/lecture-video-add", {...A, body: {lecture: lec.id, title: "الجزء الثاني: الأمثلة", videoRef: "extraVid0000000000000000000000001"}});
    ok(add.s === 200 && add.j.id > 0, "extra video added with its own title");
    ok((await call("/api/admin/lecture-video-add", {...A, body: {lecture: lec.id, title: "", videoRef: "x"}})).s === 400, "extra video needs a title");
    ok((await call("/api/admin/video-title", {...A, body: {course: "BUC112", n: lec.n, title: "الجزء الأول: المقدمة"}})).s === 200, "main video title saved");
    const lst = (await call("/api/admin/lecture-videos?lecture=" + lec.id, {admin: ADMIN})).j.videos;
    ok(lst.length === 1 && lst[0].title === "الجزء الثاني: الأمثلة", "lecture-videos lists extras");
    ok((await call("/api/admin/lecture-video-update", {...A, body: {id: add.j.id, title: "الجزء 2"}})).s === 200 && (await call("/api/admin/lecture-videos?lecture=" + lec.id, {admin: ADMIN})).j.videos[0].title === "الجزء 2", "extra video renamed");
    const nov = await call("/api/lecture?id=" + lec.id + "&v=99999", {admin: ADMIN});
    ok(nov.s === 404, "unknown extra video id is 404");
    const main = await call("/api/lecture?id=" + lec.id, {admin: ADMIN}), ex = await call("/api/lecture?id=" + lec.id + "&v=" + add.j.id, {admin: ADMIN});
    ok(main.j.videos.length === 2 && main.j.videos[0].id === 0 && main.j.videos[0].title === "الجزء الأول: المقدمة" && main.j.videos[1].title === "الجزء 2", "student sees video list with titles");
    ok(ex.s === 200 && ex.j.extra === true && ex.j.cur === add.j.id && ex.j.video.chapters.length === 0 && ex.j.video.pos === 0 && ex.j.video.marks.length === 0, "extra video: no chapters/progress/marks");
    ok(ex.j.video.ready ? ex.j.video.src.includes("/iframe") : true, "extra video src is an iframe link");
    ok((await call("/api/video-token?id=" + lec.id + "&v=" + add.j.id, {admin: ADMIN})).s === 200, "token refresh for extra video");
    // عنوان الملف
    const fid = (await call("/api/admin/files?lecture=" + lec.id, {admin: ADMIN})).j.files[0]?.id;
    if (fid) { ok((await call("/api/admin/file-rename", {...A, body: {id: fid, name: "ملخص الفصل الأول"}})).s === 200 && (await call("/api/admin/files?lecture=" + lec.id, {admin: ADMIN})).j.files[0].name === "ملخص الفصل الأول", "file renamed with custom title"); }
    ok((await call("/api/admin/file-rename", {...A, body: {id: 999999, name: "x"}})).s === 404, "rename unknown file is 404");
    ok((await call("/api/admin/lecture-video-delete", {...A, body: {id: add.j.id}})).s === 200 && (await call("/api/admin/lecture-videos?lecture=" + lec.id, {admin: ADMIN})).j.videos.length === 0, "extra video deleted");
  }
  // لوحة الإحصائيات
  {
    ok((await call("/api/admin/dashboard")).s === 401, "dashboard needs admin key");
    const d = (await call("/api/admin/dashboard?days=0", {admin: ADMIN})).j, dt = (await call("/api/admin/dashboard?days=0&test=1", {admin: ADMIN})).j;
    ok(d.students && d.sales && d.collected && d.receivable && Array.isArray(d.series) && d.series.length === 6 && Array.isArray(d.perCourse), "dashboard shape");
    const paid = sql.prepare("SELECT COALESCE(SUM(i.amount_fils),0) a FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.status='paid' AND o.test=0").get().a;
    const paidT = sql.prepare("SELECT COALESCE(SUM(i.amount_fils),0) a FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.status='paid'").get().a;
    ok(d.collected.all.a === paid && dt.collected.all.a === paidT && paidT >= paid, `collected matches DB (${paid}/${paidT})`);
    const netAll = sql.prepare("SELECT COALESCE(SUM(total_fils),0) a FROM orders WHERE status IN ('active','done') AND test=0").get().a;
    ok(d.sales.all.net === netAll && d.sales.net === d.sales.gross - d.sales.disc, "net sales = gross - discounts and matches DB");
    ok(d.students.total === sql.prepare("SELECT COUNT(*) n FROM users WHERE tester=0").get().n && dt.students.total >= d.students.total, "student counts exclude testers unless asked");
    ok((await call("/api/admin/dashboard?days=7", {admin: ADMIN})).j.days === 7 && Array.isArray(d.recentOrders) && Array.isArray(d.recentUsers), "period filter and recent lists");
  }
}
console.log(`passed ${pass}, failed ${bad}`); process.exit(bad ? 1 : 0);
