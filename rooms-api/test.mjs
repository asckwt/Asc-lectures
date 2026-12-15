// اختبار وظيفي للـWorker على SQLite محلي (يحاكي D1): node --no-warnings rooms-api/test.mjs
import {DatabaseSync} from "node:sqlite";
import fs from "node:fs";
import worker, {normPhone, flagOf} from "./worker.js";

class Stmt { constructor(db, sql, a = []) { this.db = db; this.sql = sql; this.a = a; }
  bind(...a) { return new Stmt(this.db, this.sql, a); }
  async first() { return this.db.prepare(this.sql).get(...this.a) ?? null; }
  async all() { return {results: this.db.prepare(this.sql).all(...this.a)}; }
  async run() { const r = this.db.prepare(this.sql).run(...this.a); return {meta: {last_row_id: Number(r.lastInsertRowid), changes: r.changes}}; } }
const sql = new DatabaseSync(":memory:"); sql.exec(fs.readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const env = {DB: {prepare: s => new Stmt(sql, s)}, ANTHROPIC_API_KEY: "test"};
let bg = []; const ctx = {waitUntil: p => bg.push(p)};
const flush = async () => { await Promise.all(bg); bg = []; };
let apiCalls = 0;
globalThis.fetch = async (u, init) => {
  if (String(u).includes("api.anthropic.com")) { apiCalls++; const b = JSON.parse(init.body); return new Response(JSON.stringify({content: [{type: "text", text: "الجواب C وش السبب: لأن المعادلة جذي. " + b.messages[0].content.slice(0, 5)}]}), {status: 200}); }
  return new Response("kb text", {status: 200});
};
const ORI = "https://www.asckwt.com";
let ip = 1;
const call = async (path, {method = "GET", body, token, admin, origin = ORI, ipaddr} = {}) => {
  const h = {Origin: origin, "CF-Connecting-IP": ipaddr || `10.0.0.${ip}`};
  if (body) h["Content-Type"] = "application/json"; if (token) h.Authorization = "Bearer " + token; if (admin) h["X-Admin-Key"] = admin;
  const r = await worker.fetch(new Request("https://x.test" + path, {method, headers: h, body: body ? JSON.stringify(body) : undefined}), env, ctx);
  return {s: r.status, j: await r.json().catch(() => null), h: r.headers};
};
let pass = 0, bad = 0;
const ok = (c, m) => { if (c) pass++; else { bad++; console.log("FAIL:", m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NO_GAP = () => sql.exec("UPDATE msgs SET ts=ts-5000");   // يتجاوز فاصل الثانيتين بين الرسائل

// وحدات
ok(normPhone("+965 5551 2345") === "55512345" && normPhone("٩٩٩٩٠٠٠٠") === "99990000" && normPhone("00965 66001122") === "66001122", "normPhone ok");
ok(!normPhone("12345678") && !normPhone("555") && !normPhone("+966512345678"), "normPhone rejects");
ok(flagOf("1-A 2-C 3-B 4-D") === "answers-list" && flagOf("مين عنده الحل؟") === "answers-ask" && flagOf("الاختبار شغال دزو الجواب") !== "" && flagOf("شلون نحسب الاهلاك؟") === "", "flagOf");

// CORS ومسارات
ok((await call("/health", {origin: "https://evil.example"})).s === 403, "bad origin blocked");
ok((await call("/health")).j.ok, "health");
ok((await call("/me")).s === 401, "me needs auth");
// تسجيل
ok((await call("/join", {method: "POST", body: {name: "س تجربة", phone: "55512345"}})).s === 400, "short name");
ok((await call("/join", {method: "POST", body: {name: "سعد تجربة", phone: "12345678"}})).s === 400, "bad phone");
const a = await call("/join", {method: "POST", body: {name: "سعد العجمي", phone: "+965 5551 2345"}});
ok(a.s === 200 && /^[0-9a-f]{48}$/.test(a.j.token), "join new"); const TA = a.j.token, UA = a.j.user.id;
const row = sql.prepare("SELECT * FROM users WHERE id=?").get(UA); ok(row.phone === "55512345" && row.token_hash !== TA && row.token_hash.length === 64, "token stored hashed, phone normalised");
const same = await call("/join", {method: "POST", body: {name: "سعد تجربة", phone: "55512345", token: TA}}); ok(same.s === 200 && same.j.token === TA && same.j.user.name === "سعد تجربة", "same device re-enters, name updates");
const tk = await call("/join", {method: "POST", body: {name: "منتحل تجربة", phone: "55512345"}}); ok(tk.s === 409 && tk.j.code === "taken", "takeover blocked");
ok(sql.prepare("SELECT COUNT(*) n FROM events WHERE type='takeover'").get().n === 1, "takeover event logged");
const b = await call("/join", {method: "POST", body: {name: "نورة تجربة", phone: "66001122"}}); const TB = b.j.token, UB = b.j.user.id;
// حد التسجيل لكل شبكة
let lim = 0; for (let i = 0; i < 8; i++) { const r = await call("/join", {method: "POST", ipaddr: "9.9.9.9", body: {name: "طالب" + i + " تجربة", phone: "5000000" + i}}); if (r.s === 429) lim++; } ok(lim >= 2, "registration IP limit");
// رسائل
const R = "/r/BB293/msgs";
ok((await call("/r/ZZZ99/msgs", {token: TA})).s === 404, "unknown room");
ok((await call(R, {method: "POST", token: TA, body: {text: "شوفوا www.site.com"}})).j.code === "link", "link blocked");
ok((await call(R, {method: "POST", token: TA, body: {text: "راسلني على t.me/abc"}})).j.code === "link", "t.me blocked");
ok((await call(R, {method: "POST", token: TA, body: {text: "رقمي 55512345"}})).j.code === "phone", "phone blocked");
ok((await call(R, {method: "POST", token: TA, body: {text: "رقمي ٩٩٩٩٠٠٠٠"}})).j.code === "phone", "arabic-digit phone blocked");
ok((await call(R, {method: "POST", token: TA, body: {text: "+965 99990000"}})).j.code === "phone", "+965 blocked");
const m1 = await call(R, {method: "POST", token: TA, body: {text: "Net profit = 1,250,000 + 45,000 سنة 2024-2025"}}); ok(m1.s === 200, "accounting numbers allowed: " + JSON.stringify(m1.j));
ok((await call(R, {method: "POST", token: TA, body: {text: "ثاني"}})).s === 429, "min gap");
NO_GAP();
ok((await call(R, {method: "POST", token: TA, body: {text: "x".repeat(401)}})).s === 400, "too long");
ok((await call(R, {method: "POST", token: TA, body: {text: "Net profit = 1,250,000 + 45,000 سنة 2024-2025"}})).s === 429, "duplicate");
NO_GAP();
const fl = await call(R, {method: "POST", token: TB, body: {text: "1-A 2-C 3-B 4-D 5-A"}}); ok(fl.s === 200, "flagged msg still posts");
ok(sql.prepare("SELECT flag FROM msgs WHERE id=?").get(fl.j.id).flag === "answers-list" && sql.prepare("SELECT flags FROM users WHERE id=?").get(UB).flags === 1, "flag stored + counter");
// قراءة
const p1 = await call(R, {token: TB}); ok(p1.j.msgs.length === 2 && p1.j.msgs[0].mine === false && p1.j.msgs[1].mine === true && p1.j.online >= 1, "poll initial");
const lastId = p1.j.msgs.at(-1).id;
NO_GAP();
const m3 = await call(R, {method: "POST", token: TA, body: {text: "رسالة جديدة"}});
const p2 = await call(`${R}?after=${lastId}`, {token: TB}); ok(p2.j.msgs.length === 1 && p2.j.msgs[0].text === "رسالة جديدة", "poll after");
ok((await call("/r/ACT111/msgs", {token: TB})).j.msgs.length === 0, "rooms isolated");
// بلاغات
const dtBefore = Date.now() - 1;
ok((await call("/report", {method: "POST", token: TB, body: {mid: m3.j.id, reason: "اساءة"}})).s === 200, "report");
ok((await call("/report", {method: "POST", token: TA, body: {mid: m3.j.id}})).s === 400, "cannot report own");
for (let i = 0; i < 3; i++) { const u = await call("/join", {method: "POST", ipaddr: "7.7.7." + i, body: {name: "مراجع" + i + " تجربة", phone: "9111000" + i}}); await call("/report", {method: "POST", token: u.j.token, body: {mid: m3.j.id}}); }
ok(sql.prepare("SELECT flag FROM msgs WHERE id=?").get(m3.j.id).flag === "reported", "3 reports flag the message");
// مساعد
NO_GAP();
const ai = await call(R, {method: "POST", token: TA, body: {text: "@مساعد شنو الفرق بين النسبتين؟"}}); await flush();
const aim = sql.prepare("SELECT * FROM msgs WHERE kind='ai' ORDER BY id DESC LIMIT 1").get();
ok(aim && aim.name === "المساعد الذكي" && /شنو السبب/.test(aim.text) && !/وش السبب/.test(aim.text) && apiCalls === 1, "AI reply posted with dialect fix: " + aim?.text);
const nm = await call(R, {token: TB}); ok(nm.j.msgs.some(x => x.kind === "ai"), "AI visible to others");
// الإدارة
ok((await call("/admin/stats")).s === 401, "admin without key");
const KEY = "k".repeat(24);
const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(KEY))).toString("hex");
sql.prepare("INSERT INTO settings(k,v) VALUES('admin_hash',?)").run(hash);
const st = await call("/admin/stats", {admin: KEY}); ok(st.s === 200 && st.j.users >= 6 && st.j.msgs24 >= 4 && st.j.ai24 === 1 && st.j.openFlags >= 1 && st.j.openTakeovers === 1 && st.j.rooms[0].room === "BB293", "admin stats: " + JSON.stringify(st.j).slice(0, 200));
const al = await call("/admin/alerts", {admin: KEY}); ok(al.j.flagged.some(x => x.flag === "answers-list" && x.phone === "66001122") && al.j.reports.length === 1 && al.j.events.some(e => e.type === "takeover"), "admin alerts");
const fd = await call("/admin/feed?room=BB293", {admin: KEY}); ok(fd.j.msgs.length >= 4 && fd.j.msgs[0].phone, "admin feed with phone");
const us = await call("/admin/users?q=" + encodeURIComponent("سعد"), {admin: KEY}); ok(us.j.users.length === 1 && us.j.users[0].phone === "55512345", "admin user search");
// حذف رسالة يطلع للعميل
const t0 = Date.now() - 1;
ok((await call("/admin/act", {method: "POST", admin: KEY, body: {a: "del", id: m3.j.id}})).j.ok, "admin delete");
const pd = await call(`${R}?after=${m3.j.id}&dt=${t0}`, {token: TB}); ok(pd.j.dels.includes(m3.j.id), "deletion propagates");
ok(!(await call(R, {token: TB})).j.msgs.some(x => x.id === m3.j.id), "deleted hidden");
ok((await call("/admin/act", {method: "POST", admin: KEY, body: {a: "ok", id: fl.j.id}})).j.ok && sql.prepare("SELECT flag FROM msgs WHERE id=?").get(fl.j.id).flag === "", "dismiss flag");
// كتم / حظر / تصفير
NO_GAP();
await call("/admin/act", {method: "POST", admin: KEY, body: {a: "mute", uid: UA, mins: 30}});
const mu = await call(R, {method: "POST", token: TA, body: {text: "هلا"}}); ok(mu.s === 403 && mu.j.code === "muted", "muted can't send");
await call("/admin/act", {method: "POST", admin: KEY, body: {a: "unmute", uid: UA}}); NO_GAP();
ok((await call(R, {method: "POST", token: TA, body: {text: "هلا بعد الكتم"}})).s === 200, "unmute");
await call("/admin/act", {method: "POST", admin: KEY, body: {a: "reset", uid: UA}});
ok((await call(R, {token: TA})).s === 401, "reset invalidates old token");
const claim = await call("/join", {method: "POST", body: {name: "سعد تجربة", phone: "55512345"}}); ok(claim.s === 200 && claim.j.token !== TA, "new device claims after reset");
await call("/admin/act", {method: "POST", admin: KEY, body: {a: "ban", uid: UB}});
ok((await call(R, {token: TB})).s === 403, "banned user blocked");
ok((await call("/join", {method: "POST", body: {name: "نورة تجربة", phone: "66001122"}})).s === 403, "banned can't rejoin");
ok(sql.prepare("SELECT COUNT(*) n FROM msgs WHERE uid=? AND deleted=0").get(UB).n === 0, "ban hides user's messages");
// تخمين مفتاح الإدارة
let blocked = false; for (let i = 0; i < 12; i++) { const r = await call("/admin/stats", {admin: "wrong" + i, ipaddr: "5.5.5.5"}); if (r.s === 429) blocked = true; } ok(blocked, "admin brute-force limited");
ok((await call("/admin/stats", {admin: KEY, ipaddr: "5.5.5.5"})).s === 429, "blocked ip stays blocked even with right key");
console.log(`passed ${pass}, failed ${bad}`); process.exit(bad ? 1 : 0);
