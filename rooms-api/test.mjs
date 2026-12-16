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
const env = {DB: {prepare: s => new Stmt(sql, s)}};
let bg = []; const ctx = {waitUntil: p => bg.push(p)};
const flush = async () => { await Promise.all(bg); bg = []; };
globalThis.fetch = async () => { throw new Error("no outbound calls expected"); };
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
// رسالة فيها @مساعد ما تشغّل أي شي (المساعد انشال) وتنعامل رسالة عادية
NO_GAP(); const noai = await call(R, {method: "POST", token: TA, body: {text: "@مساعد شنو الفرق بين النسبتين؟"}}); await flush();
ok(noai.s === 200 && !sql.prepare("SELECT 1 FROM msgs WHERE kind='ai'").get(), "no AI reply anymore");
// الاسم المحجوز
for (const n of ["مشرف النظام", "ادارة الموقع", "Admin Ahmad", "سعد المشرف"]) ok((await call("/join", {method: "POST", ipaddr: "8.8." + (ip++) + ".1", body: {name: n, phone: "5" + String(1000000 + ip)}})).j.code === "reserved", "reserved name blocked: " + n);
// الإدارة
ok((await call("/admin/stats")).s === 401, "admin without key");
const KEY = "k".repeat(24);
const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(KEY))).toString("hex");
sql.prepare("INSERT INTO settings(k,v) VALUES('admin_hash',?)").run(hash);
const st = await call("/admin/stats", {admin: KEY}); ok(st.s === 200 && st.j.users >= 6 && st.j.msgs24 >= 4 && st.j.openFlags >= 1 && st.j.openTakeovers === 1 && st.j.rooms[0].room === "BB293", "admin stats: " + JSON.stringify(st.j).slice(0, 200));
const al = await call("/admin/alerts", {admin: KEY}); ok(al.j.flagged.some(x => x.flag === "answers-list" && x.phone === "66001122") && al.j.reports.length === 1 && al.j.events.some(e => e.type === "takeover"), "admin alerts");
const fd = await call("/admin/feed?room=BB293", {admin: KEY}); ok(fd.j.msgs.length >= 4 && fd.j.msgs[0].phone, "admin feed with phone");
const us = await call("/admin/users?q=" + encodeURIComponent("سعد"), {admin: KEY}); ok(us.j.users.length === 1 && us.j.users[0].phone === "55512345", "admin user search");
// المشرف: الإدارة ترد باسم "مشرف"
ok((await call("/admin/act", {method: "POST", body: {a: "say", room: "BB293", text: "هلا"}})).s === 401, "say needs admin key");
ok((await call("/admin/act", {method: "POST", admin: KEY, body: {a: "say", room: "NOPE1", text: "هلا"}})).s === 400, "say unknown room");
ok((await call("/admin/act", {method: "POST", admin: KEY, body: {a: "say", room: "BB293", text: "   "}})).s === 400, "say empty");
const sy = await call("/admin/act", {method: "POST", admin: KEY, body: {a: "say", room: "bb293", text: "أنا المشرف، اسألوا هنا وأتابع معكم https://x.com"}});
ok(sy.s === 200 && sy.j.id, "mod can post (links allowed for staff)");
const pmod = await call(R, {token: TB}); const mm = pmod.j.msgs.find(x => x.id === sy.j.id);
ok(mm && mm.kind === "mod" && mm.name === "مشرف" && mm.mine === false, "mod message visible to students as مشرف");
ok((await call("/admin/feed?room=BB293", {admin: KEY})).j.msgs.some(x => x.kind === "mod" && x.id === sy.j.id), "mod in admin feed");
ok((await call("/admin/act", {method: "POST", admin: KEY, body: {a: "del", id: sy.j.id}})).j.ok && !(await call(R, {token: TB})).j.msgs.some(x => x.id === sy.j.id), "mod message deletable");
// يوزر المشرف (يدخل بمفتاح الإدارة ويكتب ويشرف من الغرفة)
ok((await call("/join", {method: "POST", ipaddr: "6.6.6.6", body: {modkey: "wrong"}})).s === 401, "mod login wrong key");
const ml = await call("/join", {method: "POST", ipaddr: "6.6.6.7", body: {modkey: KEY}}); const TM = ml.j.token;
ok(ml.s === 200 && TM && ml.j.user.mod === true && ml.j.user.name === "مشرف", "mod login");
const ml2 = await call("/join", {method: "POST", ipaddr: "6.6.6.8", body: {modkey: KEY}}); ok(ml2.j.token === TM, "mod token same across devices");
ok((await call("/me", {token: TM})).j.user.mod === true, "me says mod");
ok((await call("/me", {token: TB})).j.user.mod === undefined, "student is not mod");
NO_GAP(); const mp = await call(R, {method: "POST", token: TM, body: {text: "أهلاً، تفضلوا https://asckwt.com/q/ وأي سؤال اكتبوه"}}); ok(mp.s === 200, "mod can post links");
const sp = await call(R, {token: TB}); const mrow = sp.j.msgs.find(x => x.id === mp.j.id);
ok(mrow && mrow.kind === "mod" && mrow.name === "مشرف" && sp.j.msgs.every(x => x.uid === undefined), "student sees mod msg, no uids leaked");
const mpoll = await call(R, {token: TM}); const urow = mpoll.j.msgs.find(x => x.kind === "user");
ok(urow && typeof urow.uid === "number" && mpoll.j.msgs.find(x => x.id === mp.j.id).mine === true, "mod poll has uids and mine");
ok((await call("/mod/act", {method: "POST", token: TB, body: {a: "del", id: urow.id}})).s === 403, "student cannot use mod actions");
ok((await call("/mod/act", {method: "POST", body: {a: "del", id: urow.id}})).s === 401, "anon cannot use mod actions");
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "del", id: urow.id}})).j.ok && !(await call(R, {token: TB})).j.msgs.some(x => x.id === urow.id), "mod deletes a message");
const vict = await call("/join", {method: "POST", ipaddr: "6.6.7.1", body: {name: "فهد المطيري", phone: "69990001"}}); const VT = vict.j.token, VU = vict.j.user.id;
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "mute", uid: VU, mins: 30}})).j.ok && (await call(R, {method: "POST", token: VT, body: {text: "هلا"}})).j.code === "muted", "mod mutes a student");
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "unmute", uid: VU}})).j.ok, "mod unmutes");
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "ban", uid: VU}})).j.ok && (await call(R, {token: VT})).s === 403, "mod bans a student");
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "ban", uid: ml.j.user.id}})).s === 400, "mod cannot ban himself");
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "purge", uid: VU}})).s === 400, "unknown mod action refused");
ok(!(await call("/admin/users?q=" + encodeURIComponent("مشرف"), {admin: KEY})).j.users.some(u => u.phone === "mod"), "mod hidden from admin users list");
// رد باقتباس
NO_GAP(); const q1 = await call(R, {method: "POST", token: TA, body: {text: "شنو الفرق بين الإيراد والدخل؟"}}); NO_GAP();
const q2 = await call(R, {method: "POST", token: TB, body: {text: "الإيراد قبل المصاريف", reply: q1.j.id}});
const qp = await call(R, {token: TA}); const qm = qp.j.msgs.find(x => x.id === q2.j.id);
ok(qm && qm.rp && qm.rp.id === q1.j.id && qm.rp.name && qm.rp.text.startsWith("شنو الفرق"), "reply carries quote");
NO_GAP(); const q3 = await call(R, {method: "POST", token: TB, body: {text: "رد على رسالة مو موجودة", reply: 99999}});
ok((await call(R, {token: TA})).j.msgs.find(x => x.id === q3.j.id).rp === undefined, "reply to unknown msg ignored");
// تثبيت رسالة
ok((await call("/mod/act", {method: "POST", token: TB, body: {a: "pin", id: q1.j.id}})).s === 403, "student cannot pin");
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "pin", id: q1.j.id}})).j.ok, "mod pins");
const pp = await call(R, {token: TA}); ok(pp.j.pinned && pp.j.pinned.id === q1.j.id, "poll returns pinned");
const q4 = await call(R, {method: "POST", token: TM, body: {text: "قواعد الغرفة: احترموا بعض"}});
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "pin", id: q4.j.id}})).j.ok && (await call(R, {token: TA})).j.pinned.id === q4.j.id, "new pin replaces old");
ok((await call("/mod/act", {method: "POST", token: TM, body: {a: "unpin", room: "BB293"}})).j.ok && (await call(R, {token: TA})).j.pinned === null, "unpin");
await call("/mod/act", {method: "POST", token: TM, body: {a: "pin", id: q4.j.id}});
await call("/mod/act", {method: "POST", token: TM, body: {a: "del", id: q4.j.id}});
ok((await call(R, {token: TA})).j.pinned === null, "deleted pinned message disappears");
// أونلاين لكل مادة
const ol = await call("/rooms/online", {token: TA}); ok(ol.s === 200 && ol.j.rooms.BB293 >= 1 && !("mod" in ol.j.rooms), "online per room");
ok((await call("/rooms/online", {})).s === 401, "online per room needs login");
// مشرفين متعددين (كل واحد باسم ورمز خاص)
ok((await call("/admin/act", {method: "POST", body: {a: "mod-add", name: "أحمد"}})).s === 401, "mod-add needs admin key");
ok((await call("/admin/act", {method: "POST", admin: KEY, body: {a: "mod-add", name: "ا"}})).s === 400, "mod-add short name refused");
const ma = await call("/admin/act", {method: "POST", admin: KEY, body: {a: "mod-add", name: "أحمد"}});
ok(ma.s === 200 && /^[A-Z2-9]{10}$/.test(ma.j.code) && ma.j.id, "mod-add returns one-time code");
const jm = await call("/join", {method: "POST", ipaddr: "6.6.8.1", body: {modkey: ma.j.code.toLowerCase()}}); const TM2 = jm.j.token;
ok(jm.s === 200 && jm.j.user.mod === true && jm.j.user.name === "مشرف أحمد" && TM2 && TM2 !== TM, "sub-mod logs in with own code (case-insensitive)");
NO_GAP(); const m2p = await call(R, {method: "POST", token: TM2, body: {text: "أنا مشرف أحمد، اسألوا"}});
const m2v = (await call(R, {token: TA})).j.msgs.find(x => x.id === m2p.j.id);
ok(m2v && m2v.kind === "mod" && m2v.name === "مشرف أحمد", "sub-mod message shows his name");
ok((await call("/mod/act", {method: "POST", token: TM2, body: {a: "del", id: m2p.j.id}})).j.ok, "sub-mod has powers");
ok((await call("/mod/act", {method: "POST", token: TM2, body: {a: "ban", uid: ml.j.user.id}})).s === 400, "sub-mod cannot ban main mod");
ok((await call("/admin/mods", {admin: KEY})).j.mods.some(x => x.id === ma.j.id && x.name === "أحمد" && x.active === 1), "admin lists mods");
ok(!(await call("/admin/users?q=" + encodeURIComponent("أحمد"), {admin: KEY})).j.users.some(u => String(u.phone).startsWith("mod")), "sub-mods hidden from students list");
ok((await call("/admin/stats", {admin: KEY})).j.users === (await call("/admin/stats", {admin: KEY})).j.users, "stats still fine");
ok((await call("/admin/act", {method: "POST", admin: KEY, body: {a: "mod-del", id: ma.j.id}})).j.ok, "mod-del revokes");
ok((await call("/me", {token: TM2})).s === 401, "revoked mod token stops working");
ok((await call("/join", {method: "POST", ipaddr: "6.6.8.2", body: {modkey: ma.j.code}})).s === 401, "revoked mod code refused");
ok((await call("/me", {token: TM})).j.user.mod === true, "main mod unaffected");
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
// مرفقات
const up = async (path, bytes, {token, qs = "", admin, ct = "application/octet-stream"} = {}) => {
  const h = {Origin: ORI, "CF-Connecting-IP": "10.9.9.9", "Content-Type": ct, "Content-Length": String(bytes.length)}; if (token) h.Authorization = "Bearer " + token; if (admin) h["X-Admin-Key"] = admin;
  const r = await worker.fetch(new Request("https://x.test" + path + qs, {method: "POST", headers: h, body: bytes}), env, ctx);
  return {s: r.status, j: await r.json().catch(() => null)};
};
const getF = async (path, {token, admin} = {}) => { const h = {Origin: ORI, "CF-Connecting-IP": "10.9.9.9"}; if (token) h.Authorization = "Bearer " + token; if (admin) h["X-Admin-Key"] = admin; const r = await worker.fetch(new Request("https://x.test" + path, {headers: h}), env, ctx); return {s: r.status, h: r.headers, b: new Uint8Array(await r.arrayBuffer())}; };
const mk = (head, n) => { const b = new Uint8Array(n); b.set(head); for (let i = head.length; i < n; i++) b[i] = (i * 31) & 255; return b; };
const PNG = n => mk([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], n), PDF = n => mk([...new TextEncoder().encode("%PDF-1.4\n")], n), JPG = n => mk([0xFF, 0xD8, 0xFF, 0xE0], n);
const fu = await call("/join", {method: "POST", ipaddr: "6.6.6.6", body: {name: "فاطمة المرفقات", phone: "51112223"}}); const FT = fu.j.token;
sql.exec("UPDATE users SET muted_until=0");
const U = "/r/BB293/upload";
NO_GAP(); const big = PNG(1500000);   // يتقسم لعدة قطع
const u1 = await up(U, big, {token: FT, qs: "?name=" + encodeURIComponent("سؤال 3.png") + "&cap=" + encodeURIComponent("شنو الحل؟")});
ok(u1.s === 200 && u1.j.file, "upload png ok");
const pl = await call("/r/BB293/msgs?after=0&dt=0", {token: FT}); const am = pl.j.msgs.find(m => m.att);
ok(am && am.att.t === "img" && am.att.n === "سؤال 3.png" && am.att.s === 1500000 && am.text === "شنو الحل؟" && am.mine, "poll shows attachment meta");
const g1 = await getF("/f/" + am.att.id, {token: FT});
ok(g1.s === 200 && g1.h.get("Content-Type") === "image/png" && g1.b.length === 1500000 && g1.b[777777] === big[777777] && g1.b.every((v, i) => v === big[i]), "download returns identical bytes (multi-part)");
ok(g1.h.get("X-Content-Type-Options") === "nosniff" && /sandbox/.test(g1.h.get("Content-Security-Policy")) && /^inline/.test(g1.h.get("Content-Disposition")), "safe headers on image");
ok((await getF("/f/" + am.att.id)).s === 401, "file needs login");
ok((await getF("/f/" + "0".repeat(24), {token: FT})).s === 404 && (await getF("/f/abc", {token: FT})).s === 404, "unknown file 404");
NO_GAP(); ok((await up(U, new TextEncoder().encode("MZ\x90\x00 exe"), {token: FT, qs: "?name=a.png"})).s === 415, "exe renamed .png rejected");
NO_GAP(); ok((await up(U, new TextEncoder().encode("<html><script>alert(1)</script>"), {token: FT, qs: "?name=a.jpg"})).s === 415, "html rejected");
NO_GAP(); ok((await up(U, PNG(4 * 1024 * 1024 + 10), {token: FT})).s === 413, "too big rejected");
NO_GAP(); ok((await up(U, new Uint8Array(0), {token: FT})).s === 400, "empty rejected");
NO_GAP(); ok((await up(U, PNG(500), {token: FT, qs: "?cap=" + encodeURIComponent("شوفوا www.test.com")})).s === 422, "link in caption blocked");
NO_GAP(); ok((await up(U, PNG(500), {token: FT, qs: "?cap=" + encodeURIComponent("كلمني 55512345")})).s === 422, "phone in caption blocked");
ok((await up("/r/ZZZ99/upload", PNG(500), {token: FT})).s === 404, "unknown room");
ok((await up(U, PNG(500))).s === 401, "upload needs login");
NO_GAP(); const u2 = await up(U, PDF(30000), {token: FT, qs: "?name=" + encodeURIComponent("ملخص الوحدة 4.pdf")});
ok(u2.s === 200, "pdf ok");
const pl2 = await call("/r/BB293/msgs?after=0&dt=0", {token: FT}); const pm = pl2.j.msgs.find(m => m.att && m.att.t === "pdf");
const g2 = await getF("/f/" + pm.att.id, {token: FT}); ok(g2.h.get("Content-Type") === "application/pdf" && /^attachment/.test(g2.h.get("Content-Disposition")) && /UTF-8''/.test(g2.h.get("Content-Disposition")), "pdf served as attachment");
NO_GAP(); ok((await up(U, JPG(2000), {token: FT, qs: "?name=x"})).s === 200, "jpg ok");
// الإدارة تشوف وتحذف
const feed = await call("/admin/feed?room=BB293", {admin: KEY}); const fm = feed.j.msgs.filter(m => m.att);
ok(fm.length >= 2 && fm[0].phone === "51112223", "admin feed lists attachments with phone");
ok((await getF("/admin/file/" + fm[0].att.id, {admin: KEY})).s === 200 && (await getF("/admin/file/" + fm[0].att.id)).s === 401, "admin file download needs key");
await call("/admin/act", {method: "POST", admin: KEY, body: {a: "del", id: fm[0].id}});
ok((await getF("/f/" + fm[0].att.id, {token: FT})).s === 404 && (await getF("/admin/file/" + fm[0].att.id, {admin: KEY})).s === 200, "deleted message hides file from students, admin still sees it");
// حد المرفقات بالساعة
let lim2 = 0; for (let i = 0; i < 8; i++) { NO_GAP(); const r = await up(U, PNG(300), {token: FT}); if (r.s === 429) lim2++; } ok(lim2 >= 3, "upload rate limit");
// تنظيف القديم
sql.exec("UPDATE files SET ts=ts-30*86400000"); let cleaned = false; for (let i = 0; i < 400 && !cleaned; i++) { sql.exec("DELETE FROM counters WHERE k LIKE 'up:%'"); NO_GAP(); await up(U, PNG(300), {token: FT}); cleaned = sql.prepare("SELECT COUNT(*) n FROM files WHERE ts<?").get(Date.now() - 21 * 86400000).n === 0 && sql.prepare("SELECT COUNT(*) n FROM fparts WHERE fid NOT IN (SELECT id FROM files)").get().n === 0; } ok(cleaned, "old files cleaned up");
// تخمين مفتاح الإدارة
let blocked = false; for (let i = 0; i < 12; i++) { const r = await call("/admin/stats", {admin: "wrong" + i, ipaddr: "5.5.5.5"}); if (r.s === 429) blocked = true; } ok(blocked, "admin brute-force limited");
ok((await call("/admin/stats", {admin: KEY, ipaddr: "5.5.5.5"})).s === 429, "blocked ip stays blocked even with right key");
console.log(`passed ${pass}, failed ${bad}`); process.exit(bad ? 1 : 0);
