// اشتراكات المواد: حسابات (إيميل + كود)، مواد ومحاضرات، أول محاضرة مجانية، واشتراك لكل مادة.
// Worker على Cloudflare + قاعدة D1 (asc-courses). يقدّم الصفحات من مجلد public/ ويجاوب /api/*.
// المرحلة 1: كل المواد مخفية (active=0) لين تتفعّل من لوحة الإدارة، والمختبرون (tester) بس يشوفونها.
// الإيميل: لو RESEND_API_KEY موجود يرسل، وإلا لو MAIL_MODE=test يرجّع الكود بالرد (للتجربة بس)، وإلا يفشل بأمان.

import {ASK_MAX_Q, ASK_TURNS, fixAr, knowledge, planFacts, buildSystem, llm, assistantOn} from "./assist.js";

const ORIGINS = ["https://www.asckwt.com", "https://asckwt.com"];
const landing = (env, origin) => (env.SITE_LANDING ? String(env.SITE_LANDING).replace(/\/?$/, "/") : origin + "/"); // وين يرجع الطالب بعد الدفع: صفحة الاشتراكات بموقعنا (asckwt.com/learn/) أو صفحة المحرّك نفسها
const CODE_MIN = 10, CODE_TRIES = 5, MAX_SESSIONS = 2, SESSION_DAYS = 60;
const START_EMAIL_HOUR = 5, START_IP_HOUR = 20, ADMIN_FAILS_HOUR = 10, VERIFY_IP_HOUR = 40;

const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const rnd = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, "0")).join("");
const ascii = s => String(s).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f‎‏‪-‮]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const sixDigits = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");

export const normPhone = s => {
  let d = ascii(s).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("965") && d.length === 11) d = d.slice(3);
  return /^[569]\d{7}$/.test(d) ? d : null;
};
export const normEmail = s => {
  const e = clean(s, 120).toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
};
const NAME_OK = w => w.length >= 2 && /^[A-Za-z؀-ۿ'’-]+$/.test(w);
const cleanName = s => { const n = clean(s, 30); return n && n.split(" ").every(NAME_OK) ? n : null; };

const cors = o => ({"Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Vary": "Origin", "Cache-Control": "no-store"});
const reply = (o, data, status = 200) => new Response(JSON.stringify(data), {status, headers: {"Content-Type": "application/json; charset=utf-8", "X-Robots-Tag": "noindex", ...(o ? cors(o) : {"Cache-Control": "no-store"})}});
const fail = (o, error, status = 400, extra = {}) => reply(o, {error, ...extra}, status);

async function bump(env, key, limit) {
  const now = Date.now();
  const r = await env.DB.prepare("INSERT INTO counters(k,n,ts) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n").bind(key, now).first();
  if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM counters WHERE ts<?").bind(now - 3 * 86400000).run();
  return r.n <= limit;
}
const hour = () => Math.floor(Date.now() / 3600000);
const ev = (env, type, uid, info) => env.DB.prepare("INSERT INTO events(ts,type,uid,info) VALUES(?,?,?,?)").bind(Date.now(), type, uid ?? null, clean(info, 300)).run();

async function readBody(req, max = 8000) {
  const t = await req.text();
  if (t.length > max) throw new Error("big");
  try { const b = JSON.parse(t || "{}"); return b && typeof b === "object" && !Array.isArray(b) ? b : {}; } catch { throw new Error("json"); }
}

async function authUser(req, env) {
  const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!/^[0-9a-f]{48}$/.test(t)) return null;
  const th = await sha(t), now = Date.now();
  const s = await env.DB.prepare("SELECT s.last_seen sl,u.* FROM sessions s JOIN users u ON u.id=s.uid WHERE s.th=? AND s.created>?").bind(th, now - SESSION_DAYS * 86400000).first();
  if (!s || s.banned) return null;
  if (now - s.sl > 600000) await env.DB.prepare("UPDATE sessions SET last_seen=? WHERE th=?").bind(now, th).run();
  return s;
}
async function adminOk(req, env, ip) {
  const k = req.headers.get("X-Admin-Key") || "";
  if (!k) return false;
  const key = `adminfail:${(await sha(ip)).slice(0, 12)}:${hour()}`;
  const fails = (await env.DB.prepare("SELECT n FROM counters WHERE k=?").bind(key).first())?.n || 0;
  if (fails > ADMIN_FAILS_HOUR) return false;
  const h = (await env.DB.prepare("SELECT v FROM settings WHERE k='admin_hash'").first())?.v;
  if (h && (await sha(k)) === h) return true;
  await bump(env, key, ADMIN_FAILS_HOUR);
  return false;
}

const money = fils => (fils / 1000).toFixed(3).replace(/\.?0+$/, "");
// أجزاء المادة: mid = الميدتيرم، final = الفاينل، full = الاثنين (سعر الكورس الكامل price_fils، وإذا ما انحدد = مجموع الجزأين)
const SCOPES = ["mid", "final", "full"], DAY = 86400000;
const scopePrice = (c, s) => s === "mid" ? c.price_mid_fils : s === "final" ? c.price_final_fils : (c.price_fils || c.price_mid_fils + c.price_final_fils);
const endOf = c => Date.parse((c?.access_until || "") + "T23:59:59+03:00");
// أدوات المادة للمشتركين: غرفة المراجعة، المساعد، روابط اختبر نفسك (روابط موقع asckwt.com فقط)
const SITE_OK = /^https:\/\/(www\.)?asckwt\.com\/[A-Za-z0-9\-_\/.?=&%#]*$/;
const readTools = raw => { let j = {}; try { j = JSON.parse(raw || "{}") || {}; } catch {} return {rooms: !!j.rooms, ai: !!j.ai, quizzes: (Array.isArray(j.quizzes) ? j.quizzes : []).filter(q => q && SITE_OK.test(String(q.u))).slice(0, 8).map(q => ({t: clean(q.t, 60) || "اختبر نفسك", u: String(q.u)}))}; };
const toolsFor = c => { const t = readTools(c.tools); return {...t, roomsUrl: t.rooms ? "https://www.asckwt.com/rooms/?c=" + encodeURIComponent(c.code) : ""}; };
const pctOf = r => r && r.dur > 0 ? Math.min(100, Math.round(r.pos * 100 / r.dur)) : 0;
const DONE_PCT = 90; // من 90% وفوق = كمّل المحاضرة
const pubCourse = c => { const prices = {mid: scopePrice(c, "mid"), final: scopePrice(c, "final"), full: scopePrice(c, "full")};
  return {code: c.code, title: c.title, spec: c.spec, price: money(prices.full || prices.mid || prices.final), priceFils: c.price_fils, priceMidFils: c.price_mid_fils, priceFinalFils: c.price_final_fils, prices, active: !!c.active, sort: c.sort, finalAt: c.final_at, accessUntil: c.access_until, blurb: c.blurb}; };
const owns = (sub, part) => !!sub && !!(part === "final" ? sub.p_final : part === "both" ? (sub.p_mid || sub.p_final) : sub.p_mid); // both = محاضرة تنفتح للميدتيرم أو الفاينل
const instCfg = async env => {
  const m = Object.fromEntries((await env.DB.prepare("SELECT k,v FROM settings WHERE k IN ('inst_on','inst_count','inst_gap','inst_min')").all()).results.map(r => [r.k, r.v]));
  const n = (v, d, lo, hi) => { const x = parseInt(v); return x >= lo && x <= hi ? x : d; };
  return {on: (m.inst_on ?? "1") === "1", count: n(m.inst_count, 3, 2, 6), gap: n(m.inst_gap, 30, 7, 90), min: n(m.inst_min, 2, 1, 5)};
};
async function visible(env, user, admin, code) {
  const c = await env.DB.prepare("SELECT * FROM courses WHERE code=?").bind(code).first();
  if (!c) return null;
  return c.active || admin || (user && user.tester) ? c : null;
}
const activeSub = (env, uid, course) => env.DB.prepare("SELECT * FROM subs WHERE uid=? AND course=? AND ends>?").bind(uid, course, Date.now()).first();

async function sendMail(env, to, code) {
  if (env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {method: "POST", headers: {"Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json"},
      body: JSON.stringify({from: env.MAIL_FROM || "الطالب الأكاديمي <noreply@asckwt.com>", to: [to], subject: `كود دخولك: ${code}`,
        html: `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:18px;line-height:1.7"><p>كود دخولك لموقع الطالب الأكاديمي:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px;direction:ltr">${code}</p><p>الكود صالح ${CODE_MIN} دقايق. إذا ما طلبته، تجاهل هالرسالة.</p></div>`})});
    if (!r.ok) throw new Error("mail");
    return null;
  }
  if (env.MAIL_MODE === "test") return code;
  throw new Error("nomail");
}

// ---------------------------------------------------------------- الدخول
async function authStart(req, env, o, ip) {
  const b = await readBody(req), email = normEmail(b.email), mode = b.mode === "login" ? "login" : "signup";
  if (!email) return fail(o, "اكتب الإيميل صح.");
  let pending = "";
  const ex = await env.DB.prepare("SELECT id,banned FROM users WHERE email=?").bind(email).first();
  if (mode === "login") {
    if (!ex || ex.banned) return fail(o, "ما لقينا حساب بهالإيميل. سجّل حساب جديد.", 404, {code: "nouser"});
  } else {
    const first = cleanName(b.first), last = cleanName(b.last), phone = normPhone(b.phone);
    if (!first) return fail(o, "اكتب الاسم الأول صح.");
    if (!last) return fail(o, "اكتب اسم العائلة صح.");
    if (!phone) return fail(o, "الرقم لازم يكون كويتي، 8 أرقام بدون +965.", 400, {code: "phone"});
    if (ex) return fail(o, "هالإيميل مسجّل عندنا. سجّل دخول بدل التسجيل.", 409, {code: "exists"});
    pending = JSON.stringify({first, last, phone});
  }
  if (!(await bump(env, `st-e:${(await sha(email)).slice(0, 14)}:${hour()}`, START_EMAIL_HOUR)) || !(await bump(env, `st-ip:${(await sha(ip)).slice(0, 12)}:${hour()}`, START_IP_HOUR))) return fail(o, "طلبات كود وايد، جرّب بعد شوي.", 429);
  const code = sixDigits(), now = Date.now();
  let dev;
  try { dev = await sendMail(env, email, code); } catch (e) { return fail(o, e.message === "nomail" ? "الإرسال بالإيميل مو مفعّل للحين." : "ما قدرنا نرسل الكود، جرّب بعد شوي.", 503); }
  await env.DB.prepare("INSERT INTO codes(email,h,exp,tries,ts,pending) VALUES(?,?,?,0,?,?) ON CONFLICT(email) DO UPDATE SET h=excluded.h,exp=excluded.exp,tries=0,ts=excluded.ts,pending=excluded.pending").bind(email, await sha(email + ":" + code), now + CODE_MIN * 60000, now, pending).run();
  return reply(o, {ok: true, ...(dev ? {devCode: dev} : {})});
}

async function authVerify(req, env, o, ip) {
  const b = await readBody(req), email = normEmail(b.email), code = ascii(String(b.code || "")).replace(/\D/g, "");
  if (!email || code.length !== 6) return fail(o, "اكتب الكود (6 أرقام).");
  // حد لكل IP ولكل إيميل: يمنع تخمين الكود بطلبات متوازية
  if (!(await bump(env, `vf-ip:${(await sha(ip)).slice(0, 12)}:${hour()}`, VERIFY_IP_HOUR))) return fail(o, "محاولات وايد، جرّب بعد شوي.", 429);
  const now = Date.now();
  // كل محاولة تنحسب بشكل ذرّي قبل المقارنة (حتى لو انرسلت 100 محاولة مرة وحدة، ما يتعدّى 5)
  const row = await env.DB.prepare("UPDATE codes SET tries=tries+1 WHERE email=? AND exp>? AND tries<? RETURNING h,pending,tries").bind(email, now, CODE_TRIES).first();
  if (!row) {
    const ex = await env.DB.prepare("SELECT exp,tries FROM codes WHERE email=?").bind(email).first();
    if (ex && ex.exp >= now && ex.tries >= CODE_TRIES) return fail(o, "محاولات وايد. اطلب كود جديد.", 429, {code: "tries"});
    return fail(o, "الكود انتهى. اطلب كود جديد.", 410, {code: "expired"});
  }
  if ((await sha(email + ":" + code)) !== row.h) return fail(o, "الكود غلط.", 401, {code: "wrong"});
  // الكود صح: نحذفه بشرط الهاش نفسه، ولو أحد سبقنا بنفس الكود ما ينقبل مرتين
  if (!(await env.DB.prepare("DELETE FROM codes WHERE email=? AND h=?").bind(email, row.h).run()).meta.changes) return fail(o, "الكود انتهى. اطلب كود جديد.", 410, {code: "expired"});
  let u = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
  if (!u) {
    if (!row.pending) return fail(o, "ما لقينا حساب بهالإيميل.", 404);
    const p = JSON.parse(row.pending);
    const r = await env.DB.prepare("INSERT INTO users(email,first,last,phone,created,last_seen) VALUES(?,?,?,?,?,?)").bind(email, p.first, p.last, p.phone, now, now).run();
    u = {id: r.meta.last_row_id, email, first: p.first, last: p.last, phone: p.phone, tester: 0, banned: 0};
  }
  if (u.banned) return fail(o, "هالحساب موقوف.", 403);
  const t = rnd();
  await env.DB.prepare("INSERT INTO sessions(th,uid,created,last_seen,ua) VALUES(?,?,?,?,?)").bind(await sha(t), u.id, now, now, clean(req.headers.get("User-Agent"), 120)).run();
  // الحساب الواحد على جهازين بس: نقفل الأقدم
  await env.DB.prepare("DELETE FROM sessions WHERE uid=? AND th NOT IN (SELECT th FROM sessions WHERE uid=? ORDER BY created DESC LIMIT ?)").bind(u.id, u.id, MAX_SESSIONS).run();
  return reply(o, {token: t, user: me(u)});
}
const me = u => ({id: u.id, email: u.email, first: u.first, last: u.last, phone: u.phone, tester: !!u.tester});

// ---------------------------------------------------------------- المواد
async function courseList(env, o, user, admin) {
  const all = !!(admin || (user && user.tester));
  const rows = (await env.DB.prepare(all ? "SELECT * FROM courses ORDER BY sort,code" : "SELECT * FROM courses WHERE active=1 ORDER BY sort,code").all()).results;
  const subs = new Map(user ? (await env.DB.prepare("SELECT course,p_mid,p_final FROM subs WHERE uid=? AND ends>?").bind(user.id, Date.now()).all()).results.map(r => [r.course, r]) : []);
  return reply(o, {courses: rows.map(c => ({...pubCourse(c), subscribed: subs.has(c.code) && (owns(subs.get(c.code), "mid") || owns(subs.get(c.code), "final")), owned: {mid: owns(subs.get(c.code), "mid"), final: owns(subs.get(c.code), "final")}}))});
}
// معلومات المساعد للصفحة: null لو مطفّى للمادة أو ما فيه نموذج. mode: sub (مشترك) أو pre (زائر يسأل عن الاشتراك)
async function assistFor(env, user, admin, c) {
  if (!(readTools(c.tools).ai && assistantOn(env))) return null;
  const sub = user && !admin ? await activeSub(env, user.id, c.code) : null;
  const isSub = !!(admin || (user && user.tester) || owns(sub, "mid") || owns(sub, "final"));
  return {mode: isSub ? "sub" : "pre", day: isSub ? ASK_DAY_SUB : ASK_DAY_PRE};
}
async function courseOne(env, o, user, admin, code) {
  const c = await visible(env, user, admin, code);
  if (!c) return fail(o, "المادة مو موجودة.", 404);
  const lec = (await env.DB.prepare("SELECT id,n,title,minutes,free,files_note,part FROM lectures WHERE course=? ORDER BY n").bind(code).all()).results;
  const sub = user ? await activeSub(env, user.id, code) : null, owned = {mid: owns(sub, "mid"), final: owns(sub, "final")};
  const prog = new Map(user ? (await env.DB.prepare("SELECT lecture_id,pos,dur FROM progress WHERE uid=? AND lecture_id IN (SELECT id FROM lectures WHERE course=?)").bind(user.id, code).all()).results.map(r => [r.lecture_id, pctOf(r)]) : []);
  return reply(o, {course: pubCourse(c), tools: (owned.mid || owned.final || admin) ? toolsFor(c) : null, assist: await assistFor(env, user, admin, c), news: (owned.mid || owned.final || admin) ? await newsFor(env, [code], 5) : [], donePct: DONE_PCT, pay: {...payInfo(env), inst: await instCfg(env)}, subscribed: owned.mid || owned.final, owned, subEnds: sub ? sub.ends : 0,
    lectures: lec.map(l => ({id: l.id, n: l.n, title: l.title, minutes: l.minutes, free: !!l.free, filesNote: l.files_note, part: l.part, pct: prog.get(l.id) || 0, locked: !l.free && !owns(sub, l.part)}))});
}
// ---------------------------------------------------------------- الفيديو والملفات
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uS = s => b64u(new TextEncoder().encode(s));
let jwkCache = {raw: "", key: null};
async function streamKey(env) {
  if (!jwkCache.key || jwkCache.raw !== env.STREAM_JWK) {
    const t = String(env.STREAM_JWK).trim(), jwk = JSON.parse(t.startsWith("{") ? t : atob(t));
    jwkCache = {raw: env.STREAM_JWK, key: await crypto.subtle.importKey("jwk", jwk, {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["sign"])};
  }
  return jwkCache.key;
}
// توكن Cloudflare Stream قصير المدة. الأفضل: ربط Stream (env.STREAM) يوقّع بمفتاح الحساب بدون ما نخزّن أي سر. وإلا نوقّع RS256 بمفتاح التوقيع (STREAM_KEY_ID + STREAM_JWK). يقدر يتقيّد بعنوان الطالب (IP).
const hasBinding = env => !!(env.STREAM && typeof env.STREAM.video === "function");
export async function streamToken(env, vid, ttlSec, ip) {
  const now = Math.floor(Date.now() / 1000), rules = ip && ip !== "0" ? [{type: "ip.src", action: "allow", ip: [ip]}, {type: "any", action: "block"}] : null;
  if (hasBinding(env)) {
    const opt = {notBefore: now - 30, expiresAt: now + Math.min(ttlSec, 86000)};
    if (rules) opt.accessRules = rules;
    return await env.STREAM.video(vid).generateToken(opt);
  }
  const payload = {sub: vid, kid: env.STREAM_KEY_ID, nbf: now - 30, exp: now + ttlSec};
  if (rules) payload.accessRules = rules;
  const data = b64uS(JSON.stringify({alg: "RS256", kid: env.STREAM_KEY_ID})) + "." + b64uS(JSON.stringify(payload));
  return data + "." + b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await streamKey(env), new TextEncoder().encode(data)));
}
const streamReady = env => /^[a-z0-9]{8,40}$/.test(env.STREAM_CUSTOMER_CODE || "") && (hasBinding(env) || !!(env.STREAM_KEY_ID && env.STREAM_JWK));
// يخلي الفيديو خاص (توكن مطلوب) ويحدد المواقع المسموح تعرضه: asckwt.com والـworkers.dev
const STREAM_ORIGINS = ["asckwt.com", "www.asckwt.com", "asc-courses.m7mdaltalab.workers.dev"];
async function streamLock(env, vid) {
  if (!vid) return "no-video";
  if (!hasBinding(env)) return "no-binding";
  try { await env.STREAM.video(vid).update({requireSignedURLs: true, allowedOrigins: STREAM_ORIGINS}); return "ok"; }
  catch (e) { console.error("streamLock", e && e.message); return "failed"; }
}
const mediaCfg = async env => {
  const m = Object.fromEntries((await env.DB.prepare("SELECT k,v FROM settings WHERE k IN ('video_ttl','video_iplock','file_limit','file_stamp')").all()).results.map(r => [r.k, r.v]));
  const n = (v, d, lo, hi) => { const x = parseInt(v); return x >= lo && x <= hi ? x : d; };
  return {ttl: n(m.video_ttl, 60, 10, 240), ipLock: m.video_iplock === "1", fileLimit: n(m.file_limit, 3, 1, 50), stamp: m.file_stamp === "1"};
};
const chaptersOf = l => { try { const a = JSON.parse(l.chapters || "[]"); return Array.isArray(a) ? a.filter(x => x && Number.isInteger(x.t) && x.t >= 0 && typeof x.title === "string").slice(0, 40).map(x => ({t: x.t, title: x.title})) : []; } catch { return []; } };
const MIME = {pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip: "application/zip", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg"};

// لوحة الإحصائيات: كل المبالغ بالفلس. طلبات التجربة والطلاب التجريبيين مستبعدين إلا إذا طُلب تضمينهم.
async function dashboardData(env, days, incl) {
  const now = Date.now(), DAY = 86400000, KW = 3 * 3600000, from = days > 0 ? now - days * DAY : 0, T = incl ? "" : " AND o.test=0", UT = incl ? "" : " AND tester=0";
  const one = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).first()) || {};
  const all = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
  const dayStart = Math.floor((now + KW) / DAY) * DAY - KW;
  const mkey = ms => new Date(ms + KW).toISOString().slice(0, 7);
  const months = []; { const d = new Date(now + KW); d.setUTCDate(1); for (let i = 5; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); months.push(x.toISOString().slice(0, 7)); } }
  const sinceMs = Date.UTC(+months[0].slice(0, 4), +months[0].slice(5, 7) - 1, 1) - KW;
  const st = {
    total: (await one("SELECT COUNT(*) n FROM users WHERE 1=1" + UT)).n,
    fresh: (await one("SELECT COUNT(*) n FROM users WHERE created>=?" + UT, from)).n,
    today: (await one("SELECT COUNT(*) n FROM users WHERE created>=?" + UT, dayStart)).n,
    active7: (await one("SELECT COUNT(*) n FROM users WHERE last_seen>=?" + UT, now - 7 * DAY)).n,
    withSub: (await one("SELECT COUNT(DISTINCT s.uid) n FROM subs s JOIN users u ON u.id=s.uid WHERE s.ends>?" + UT.replace("tester", "u.tester"), now)).n,
    paying: (await one("SELECT COUNT(DISTINCT o.uid) n FROM orders o WHERE o.status IN ('active','done')" + T)).n,
    manual: (await one("SELECT COUNT(*) n FROM subs WHERE src='manual' AND ends>?", now)).n,
    banned: (await one("SELECT COUNT(*) n FROM users WHERE banned=1")).n,
    testers: (await one("SELECT COUNT(*) n FROM users WHERE tester=1")).n,
  };
  const sales = await one("SELECT COUNT(*) n, COALESCE(SUM(subtotal_fils),0) gross, COALESCE(SUM(discount_fils),0) disc, COALESCE(SUM(total_fils),0) net FROM orders o WHERE o.status IN ('active','done') AND o.created>=?" + T, from);
  const salesAll = await one("SELECT COUNT(*) n, COALESCE(SUM(total_fils),0) net FROM orders o WHERE o.status IN ('active','done')" + T);
  const col = async f => (await one("SELECT COALESCE(SUM(i.amount_fils),0) a, COUNT(*) n FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.status='paid' AND i.paid_at>=?" + T, f));
  const colP = await col(from), colAll = await col(0);
  const rec = async cond => one(`SELECT COALESCE(SUM(i.amount_fils),0) a, COUNT(*) n FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.status='due' AND o.status='active' AND ${cond}` + T, now);
  const upcoming = await rec("i.due_at>=?"), overdue = await rec("i.due_at<?");
  const pend = await one("SELECT COUNT(*) n, COALESCE(SUM(total_fils),0) a FROM orders o WHERE o.status='pending'" + T);
  const paidRows = await all("SELECT i.paid_at t, i.amount_fils a FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.status='paid' AND i.paid_at>=?" + T + " LIMIT 20000", sinceMs);
  const userRows = await all("SELECT created t FROM users WHERE created>=?" + UT + " LIMIT 20000", sinceMs);
  const series = months.map(m => ({m, collected: paidRows.filter(r => mkey(r.t) === m).reduce((x, r) => x + r.a, 0), students: userRows.filter(r => mkey(r.t) === m).length}));
  const perCourse = await all(`SELECT c.code, c.title,
    (SELECT COUNT(DISTINCT s.uid) FROM subs s WHERE s.course=c.code AND s.ends>?) subs,
    (SELECT COUNT(*) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.course=c.code AND o.status IN ('active','done') AND o.created>=?${T}) sold,
    (SELECT COALESCE(SUM(oi.price_fils),0) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.course=c.code AND o.status IN ('active','done') AND o.created>=?${T}) revenue
    FROM courses c ORDER BY c.sort, c.code`, now, from, from);
  const codes = await all("SELECT discount_code code, COUNT(*) n, COALESCE(SUM(discount_fils),0) a FROM orders o WHERE o.status IN ('active','done') AND discount_code<>'' AND o.created>=?" + T + " GROUP BY discount_code ORDER BY a DESC LIMIT 8", from);
  const recentOrders = await all("SELECT o.id,o.created,o.status,o.total_fils,o.test,u.first||' '||u.last name,(SELECT group_concat(course||':'||scope,' ') FROM order_items WHERE order_id=o.id) items FROM orders o JOIN users u ON u.id=o.uid WHERE 1=1" + T + " ORDER BY o.created DESC LIMIT 8");
  const recentUsers = await all("SELECT first||' '||last name,email,created FROM users WHERE 1=1" + UT + " ORDER BY created DESC LIMIT 8");
  return {days, incl, now, students: st, sales: {...sales, all: salesAll}, collected: {period: colP, all: colAll}, receivable: {upcoming, overdue}, pending: pend, series, perCourse, codes, recentOrders, recentUsers};
}
async function lectureGate(env, o, user, admin, id) {
  const l = await env.DB.prepare("SELECT * FROM lectures WHERE id=?").bind(id).first();
  if (!l) return {err: fail(o, "المحاضرة مو موجودة.", 404)};
  const c = await visible(env, user, admin, l.course);
  if (!c) return {err: fail(o, "المحاضرة مو موجودة.", 404)};
  if (!l.free) {
    if (!user && !admin) return {err: fail(o, "سجّل دخول أول.", 401, {code: "login"})};
    if (!admin && !owns(await activeSub(env, user.id, l.course), l.part)) return {err: fail(o, `هالمحاضرة للمشتركين بـ${l.part === "final" ? "الفاينل" : l.part === "both" ? "الميدتيرم أو الفاينل" : "الميدتيرم"}.`, 403, {code: "subscribe", course: l.course})};
  } else if (!user && !admin) return {err: fail(o, "سجّل دخول عشان تشوف المحاضرة المجانية.", 401, {code: "login"})};
  return {l};
}
async function videoInfo(env, user, l, ip, cfg, ref = l.video_ref) {
  if (!ref) return {ready: false, has: false};
  if (!streamReady(env)) return {ready: false, has: true, why: "setup"};
  if (!(await bump(env, `vt:${user ? user.id : 0}:${hour()}`, 60))) return {ready: false, has: true, why: "limit"};
  const token = await streamToken(env, ref, cfg.ttl * 60, cfg.ipLock ? ip : null);
  return {ready: true, has: true, src: `https://customer-${env.STREAM_CUSTOMER_CODE}.cloudflarestream.com/${token}/iframe`, ttl: cfg.ttl * 60, ipLock: cfg.ipLock};
}
async function extraVideo(env, l, vid) { // فيديو إضافي تابع للمحاضرة (vid=0 يعني الرئيسي)
  if (!(vid > 0)) return {ref: l.video_ref, extra: false};
  const x = await env.DB.prepare("SELECT video_ref FROM lecture_videos WHERE id=? AND lecture_id=?").bind(vid, l.id).first();
  return x ? {ref: x.video_ref, extra: true} : null;
}
async function lectureOne(env, o, user, admin, id, ip, vid = 0) {
  const g = await lectureGate(env, o, user, admin, id);
  if (g.err) return g.err;
  const l = g.l, cfg = await mediaCfg(env), uid = user ? user.id : 0;
  if (user) await env.DB.prepare("UPDATE users SET last_seen=? WHERE id=?").bind(Date.now(), user.id).run();
  if (user && !admin) { // شبكات (IP مشفّر) كل طالب بآخر أيام: يساعدنا نكتشف مشاركة الحساب
    await env.DB.prepare("INSERT OR IGNORE INTO seen(uid,ip,day) VALUES(?,?,?)").bind(user.id, (await sha(ip)).slice(0, 12), kuwaitDay()).run();
    if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM seen WHERE day<?").bind(new Date(Date.now() - 14 * DAY).toISOString().slice(0, 10)).run();
  }
  const ev = await extraVideo(env, l, vid);
  if (!ev) return fail(o, "الفيديو مو موجود.", 404);
  const video = await videoInfo(env, user, l, ip, cfg, ev.ref);
  const vlist = !l.video_ref ? [] : [{id: 0, title: l.video_title || l.title}, ...(await env.DB.prepare("SELECT id,title FROM lecture_videos WHERE lecture_id=? ORDER BY sort,id").bind(l.id).all()).results.map(x => ({id: x.id, title: x.title}))];
  const files = (await env.DB.prepare("SELECT f.id,f.name,f.kind,f.size,COALESCE(d.n,0) used FROM files f LEFT JOIN downloads d ON d.file_id=f.id AND d.uid=? WHERE f.lecture_id=? ORDER BY f.sort,f.id").bind(uid, l.id).all()).results
    .map(f => ({id: f.id, name: f.name, kind: f.kind, size: f.size, left: Math.max(0, cfg.fileLimit - f.used)}));
  const pos = uid && !ev.extra ? (await env.DB.prepare("SELECT pos FROM progress WHERE uid=? AND lecture_id=?").bind(uid, l.id).first())?.pos || 0 : 0;
  const marks = uid && !ev.extra ? (await env.DB.prepare("SELECT id,t,note FROM marks WHERE uid=? AND lecture_id=? ORDER BY t,id").bind(uid, l.id).all()).results : [];
  return reply(o, {lecture: {id: l.id, n: l.n, course: l.course, title: l.title, minutes: l.minutes, free: !!l.free, filesNote: l.files_note, part: l.part},
    video: {...video, chapters: ev.extra ? [] : chaptersOf(l), pos, marks}, videos: vlist, cur: ev.extra ? vid : 0, extra: ev.extra, files, filesReady: !!env.FILES, assist: await assistFor(env, user, admin, await env.DB.prepare("SELECT * FROM courses WHERE code=?").bind(l.course).first())});
}
async function videoRefresh(env, o, user, admin, id, ip, vid = 0) {
  const g = await lectureGate(env, o, user, admin, id);
  if (g.err) return g.err;
  const ev = await extraVideo(env, g.l, vid);
  if (!ev) return fail(o, "الفيديو مو موجود.", 404);
  return reply(o, {video: await videoInfo(env, user, g.l, ip, await mediaCfg(env), ev.ref)});
}
async function lectureProgress(req, env, o, user, admin) {
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const b = await readBody(req, 2000), g = await lectureGate(env, o, user, admin, parseInt(b.id) || 0);
  if (g.err) return g.err;
  if (!(await bump(env, `pg:${user.id}:${hour()}`, 900))) return fail(o, "طلبات وايد، جرّب بعد شوي.", 429);
  const lim = (v, hi) => Math.max(0, Math.min(hi, Math.floor(Number(v) || 0)));
  await env.DB.prepare("INSERT INTO progress(uid,lecture_id,pos,dur,updated) VALUES(?,?,?,?,?) ON CONFLICT(uid,lecture_id) DO UPDATE SET pos=excluded.pos,dur=excluded.dur,updated=excluded.updated").bind(user.id, g.l.id, lim(b.pos, 86400), lim(b.dur, 86400), Date.now()).run();
  return reply(o, {ok: true});
}

// ---------------------------------------------------- الشكاوى والملاحظات (الطالب)
const TICKET_KINDS = {complaint: "شكوى", suggestion: "اقتراح", technical: "مشكلة تقنية", payment: "الدفع", other: "غير ذلك"};
const longText = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e]/g, "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
async function ticketAdd(req, env, o, user) {
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const b = await readBody(req, 6000), kind = TICKET_KINDS[b.kind] ? b.kind : "other", subject = clean(b.subject, 100), body = longText(b.message, 2000);
  const course = /^[A-Za-z0-9-]{2,12}$/.test(String(b.course || "")) ? String(b.course).toUpperCase() : "";
  if (subject.length < 3) return fail(o, "اكتب عنوان للرسالة.");
  if (body.length < 10) return fail(o, "اكتب تفاصيل أكثر (10 حروف على الأقل).");
  if ((await env.DB.prepare("SELECT COUNT(*) n FROM tickets WHERE uid=? AND created>?").bind(user.id, Date.now() - 864e5).first()).n >= 5) return fail(o, "وصلت الحد اليومي (5 رسائل). جرّب بكرة.", 429);
  const t = Date.now(), r = await env.DB.prepare("INSERT INTO tickets(uid,kind,course,subject,body,status,created,updated) VALUES(?,?,?,?,?,'new',?,?)").bind(user.id, kind, course, subject, body, t, t).run();
  return reply(o, {ok: true, id: r.meta.last_row_id});
}
async function ticketsMine(env, o, user) {
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const rows = (await env.DB.prepare("SELECT id,kind,course,subject,body,status,reply,replied,created FROM tickets WHERE uid=? ORDER BY created DESC LIMIT 50").bind(user.id).all()).results;
  return reply(o, {kinds: TICKET_KINDS, tickets: rows.map(t => ({id: t.id, kind: t.kind, course: t.course, subject: t.subject, message: t.body, status: t.status === "closed" ? "closed" : t.reply ? "replied" : "new", reply: t.reply, replied: t.replied, created: t.created}))});
}
async function markAdd(req, env, o, user, admin) {
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const b = await readBody(req, 2000), g = await lectureGate(env, o, user, admin, parseInt(b.id) || 0);
  if (g.err) return g.err;
  if (!(await bump(env, `mk:${user.id}:${hour()}`, 120))) return fail(o, "طلبات وايد، جرّب بعد شوي.", 429);
  const t = Math.floor(Number(b.t)), note = clean(b.note, 60);
  if (!(t >= 0 && t <= 86400)) return fail(o, "الوقت غلط.");
  if ((await env.DB.prepare("SELECT COUNT(*) n FROM marks WHERE uid=? AND lecture_id=?").bind(user.id, g.l.id).first()).n >= 40) return fail(o, "وصلت الحد الأقصى للعلامات (40) بهالمحاضرة. احذف علامة قديمة.", 400, {code: "marks"});
  const r = await env.DB.prepare("INSERT INTO marks(uid,lecture_id,t,note,created) VALUES(?,?,?,?,?)").bind(user.id, g.l.id, t, note, Date.now()).run();
  return reply(o, {ok: true, id: r.meta.last_row_id, t, note});
}
async function markDelete(req, env, o, user) {
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const b = await readBody(req, 500);
  await env.DB.prepare("DELETE FROM marks WHERE id=? AND uid=?").bind(parseInt(b.id) || 0, user.id).run();
  return reply(o, {ok: true});
}
// تسليم ملف: يتأكد من الاشتراك، يحجز مرة تنزيل (الحد لكل طالب لكل ملف)، ويختم اسم الطالب على الـPDF إذا الختم مفعّل.
async function fileGet(env, o, user, admin, id) {
  if (!env.FILES) return fail(o, "الملفات ما انفعلت للحين.", 503);
  const f = await env.DB.prepare("SELECT * FROM files WHERE id=?").bind(id).first();
  if (!f) return fail(o, "الملف مو موجود.", 404);
  const g = await lectureGate(env, o, user, admin, f.lecture_id);
  if (g.err) return g.err;
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const cfg = await mediaCfg(env);
  if (!admin) {
    const r = await env.DB.prepare("INSERT INTO downloads(uid,file_id,n,last) VALUES(?,?,1,?) ON CONFLICT(uid,file_id) DO UPDATE SET n=n+1,last=excluded.last WHERE n<? RETURNING n").bind(user.id, f.id, Date.now(), cfg.fileLimit).first();
    if (!r) return fail(o, `خلصت مرات التنزيل (${cfg.fileLimit}) لهالملف. كلّم الدعم لو تحتاج تفتحه من جديد.`, 403, {code: "limit"});
  }
  const undo = () => admin ? null : env.DB.prepare("UPDATE downloads SET n=MAX(0,n-1) WHERE uid=? AND file_id=?").bind(user.id, f.id).run();
  const obj = await env.FILES.get(f.r2_key);
  if (!obj) { await undo(); return fail(o, "الملف مو موجود.", 404); }
  let body = obj.body;
  if (f.kind === "pdf" && cfg.stamp) {
    try { body = await (await import("./pdfstamp.js")).stampPdf(await obj.arrayBuffer(), `${user.email} | ${String(user.phone || "").replace(/[^0-9+]/g, "")} | ID ${user.id} | ${new Date().toISOString().slice(0, 10)}`); }
    catch (e) { console.error("stamp", e && e.stack || e); await undo(); return fail(o, "ما قدرنا نجهّز الملف، جرّب بعد شوي.", 500); }
  }
  await ev(env, "file", user.id, `${f.id}`);
  return new Response(body, {headers: {"Content-Type": MIME[f.kind] || "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name + (/\.[a-z0-9]{2,5}$/i.test(f.name) ? "" : "." + f.kind))}`, "X-Robots-Tag": "noindex", ...(o ? cors(o) : {"Cache-Control": "no-store"})}});
}



// ---------------------------------------------------------------- إعلانات المواد
const newsOut = r => ({id: r.id, course: r.course, title: r.title, body: r.body, pinned: !!r.pinned, at: r.created});
async function newsFor(env, courses, limit = 6) { // إعلانات عامة (course='') + إعلانات المواد المذكورة
  const codes = [...new Set(courses)].filter(c => /^[A-Z0-9-]{2,12}$/.test(c)), ph = ["''", ...codes.map(() => "?")].join(",");
  return (await env.DB.prepare(`SELECT * FROM announcements WHERE course IN (${ph}) ORDER BY pinned DESC, created DESC LIMIT ?`).bind(...codes, limit).all()).results.map(newsOut);
}

// ---------------------------------------------------------------- مساعد الطالب
const ASK_DAY_SUB = 40, ASK_DAY_PRE = 10, ASK_MIN = 6;
const kuwaitDay = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
async function askAssistant(req, env, o, user, admin) {
  if (!user) return fail(o, "سجّل دخول أول عشان تسأل المساعد.", 401, {code: "login"});
  if (!assistantOn(env)) return fail(o, "المساعد مو مفعّل للحين.", 503);
  const b = await readBody(req, 12000), code = String(b.course || "").toUpperCase();
  const c = await visible(env, user, admin, code);
  if (!c) return fail(o, "المادة مو موجودة.", 404);
  if (!readTools(c.tools).ai) return fail(o, "المساعد مو مفعّل لهالمادة.", 403);
  const q = longText(b.q, ASK_MAX_Q);
  if (q.length < 2) return fail(o, "اكتب سؤالك.");
  // السجل السابق: ندخله بس إذا مرتب (طالب، مساعد، ...) وبأحجام معقولة
  let hist = Array.isArray(b.history) ? b.history.slice(-ASK_TURNS) : [];
  hist = hist.map(m => ({role: m && m.role === "assistant" ? "assistant" : "user", content: longText(m && m.content, ASK_MAX_Q * 2)})).filter(m => m.content);
  while (hist.length && hist[0].role !== "user") hist.shift();
  hist = hist.filter((m, i) => m.role === (i % 2 ? "assistant" : "user"));
  if (hist.length && hist.at(-1).role === "user") hist.pop();
  const sub = admin ? null : await activeSub(env, user.id, code);
  const isSub = !!(admin || user.tester || owns(sub, "mid") || owns(sub, "final"));
  const cap = isSub ? ASK_DAY_SUB : ASK_DAY_PRE;
  if (!(await bump(env, `askm:${user.id}:${Math.floor(Date.now() / 60000)}`, ASK_MIN))) return fail(o, "أسئلة وايد ورا بعض، انتظر دقيقة وجرّب.", 429);
  const used = await env.DB.prepare("INSERT INTO counters(k,n,ts) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n").bind(`ask:${user.id}:${kuwaitDay()}`, Date.now()).first();
  if (used.n > cap) return fail(o, isSub ? "وصلت الحد اليومي للأسئلة، يرجع لك باجر 🙏" : "وصلت الحد اليومي لأسئلة الاشتراك. اشترك وتفتح لك أسئلة أكثر 🙏", 429, {code: "cap"});
  const lectures = (await env.DB.prepare("SELECT id,n,title,free,chapters,files_note FROM lectures WHERE course=? ORDER BY n").bind(code).all()).results;
  const cl = lectures.find(l => l.id === (parseInt(b.lecture) || 0));
  const at = Math.max(0, Math.min(86400, Math.floor(Number(b.t)) || 0)), chs = cl ? chaptersOf(cl) : [], here = chs.filter(x => x.t <= at).pop();
  const mmss = x => Math.floor(x / 60) + ":" + String(x % 60).padStart(2, "0");
  const cur = cl && (isSub || cl.free) ? {n: cl.n, title: cl.title, chapters: chs.map(x => x.title).join(" ، "), note: cl.files_note, at: at > 0 ? mmss(at) : "", chapter: here ? here.title : ""} : null;
  const {kb, slides} = isSub ? await knowledge(env, code, [q, hist.at(-1)?.content || "", cur ? cur.title : ""].join(" ")) : {kb: "", slides: ""};
  const system = buildSystem({mode: isSub ? "sub" : "pre", course: c, lectures, cur, plan: planFacts(c, lectures), kb, slides, student: user.first,
    today: new Date().toLocaleDateString("ar-KW-u-nu-latn", {timeZone: "Asia/Kuwait", weekday: "long", year: "numeric", month: "long", day: "numeric"})});
  let text;
  try { text = fixAr(await llm(env, system, [...hist, {role: "user", content: q}])); }
  catch (e) { console.error("ask", e && e.message || e); return fail(o, "المساعد مشغول الحين، جرّب بعد شوي.", 503); }
  if (!text) return fail(o, "ما قدرت أجاوب، جرّب تعيد صياغة سؤالك.", 502);
  text = text.slice(0, 6000);
  const r = await env.DB.prepare("INSERT INTO ask_log(ts,uid,course,lecture_id,mode,q,a) VALUES(?,?,?,?,?,?,?)").bind(Date.now(), user.id, code, cl ? cl.id : 0, isSub ? "sub" : "pre", q.slice(0, 600), text.slice(0, 3000)).run();
  return reply(o, {answer: text, id: r.meta.last_row_id, left: Math.max(0, cap - used.n)});
}
async function askFeedback(req, env, o, user) {
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const b = await readBody(req, 300), v = b.v === 1 ? 1 : b.v === -1 ? -1 : 0;
  await env.DB.prepare("UPDATE ask_log SET fb=? WHERE id=? AND uid=?").bind(v, parseInt(b.id) || 0, user.id).run();
  return reply(o, {ok: true});
}

// ---------------------------------------------------------------- الدفع (MyFatoorah)
// MYFATOORAH_TOKEN سر يحطه صاحب الموقع بنفسه. MYFATOORAH_API_URL ما نحطه = سيرفر التجربة (apitest) ولا أحد يدفع فلوس حقيقية.
// للتشغيل الحقيقي: MYFATOORAH_API_URL=https://api.myfatoorah.com + مفتاح حقيقي. الاشتراك يتفعّل فقط بعد ما نسأل ماي فاتورة مباشرة ونتأكد إن الفاتورة Paid وبنفس المبلغ.
const payApi = env => String(env.MYFATOORAH_API_URL || "https://apitest.myfatoorah.com").replace(/\/$/, "");
const payTest = env => /apitest|apidemo|demo\./.test(payApi(env));
const payInfo = env => ({enabled: !!env.MYFATOORAH_TOKEN, test: payTest(env)});
// مفتاح ماي فاتورة الجديد يبدأ بـ SK_ ويشتغل على النسخة v3. المفتاح القديم يشتغل على v2.
const payTok = env => String(env.MYFATOORAH_TOKEN || "").trim();
const payV3 = env => /^SK_/.test(payTok(env));
async function mf(env, path, body, method = "POST") {
  const r = await fetch(payApi(env) + path, method === "GET" ? {method, headers: {"Authorization": "Bearer " + payTok(env)}} : {method, headers: {"Authorization": "Bearer " + payTok(env), "Content-Type": "application/json"}, body: JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.IsSuccess === false || !j.Data) {
    const raw = String(env.MYFATOORAH_TOKEN || ""), why = `${path} ${r.status} ${JSON.stringify(j)} | tok len=${raw.length} trimmed=${raw.trim().length} start=${raw.trim().slice(0, 7)}`.slice(0, 400);
    console.error("mf", why);
    try { await env.DB.prepare("INSERT INTO events(ts,type,uid,info) VALUES(?,?,?,?)").bind(Date.now(), "pay_error", 0, why).run(); } catch {} // سبب الرفض من البوابة (رد ماي فاتورة، بدون أي مفتاح) عشان المشرف يشوفه
    throw new Error("pay");
  }
  return j.Data;
}
// ---- التسعير والخصم والدفعات
const planOf = (total, n, gap, now) => { const base = Math.floor(total / n); return [...Array(n)].map((_, i) => ({seq: i + 1, amount: i === 0 ? total - base * (n - 1) : base, dueAt: now + i * gap * DAY})); };
async function findDiscount(env, user, raw, items) {
  const code = clean(raw, 30).toUpperCase().replace(/\s/g, "");
  if (!code) return {};
  if (!(await bump(env, `code:${user.id}:${hour()}`, 30))) return {err: "محاولات وايد، جرّب بعد شوي.", status: 429};
  const d = await env.DB.prepare("SELECT * FROM discounts WHERE code=?").bind(code).first(), bad = err => ({err, status: 400, code: "discount"});
  if (!d || !d.active) return bad("كود الخصم غير صحيح.");
  if (d.expires && Date.parse(d.expires + "T23:59:59+03:00") < Date.now()) return bad("كود الخصم انتهى.");
  if (d.max_uses > 0 && d.used >= d.max_uses) return bad("كود الخصم انتهت استخداماته.");
  if (await env.DB.prepare("SELECT 1 x FROM orders WHERE uid=? AND discount_code=? AND status IN ('active','done')").bind(user.id, code).first()) return bad("استخدمت هالكود من قبل.");
  const base = items.filter(i => (!d.course || d.course === i.course) && (!d.scope || d.scope === i.scope)).reduce((a, i) => a + i.price, 0);
  if (!base) return bad("الكود ما ينطبق على اللي اخترته.");
  return {code, amount: d.kind === "percent" ? Math.round(base * Math.min(100, d.value) / 100) : Math.min(d.value, base)};
}
// يحسب السعر النهائي من قاعدة البيانات فقط: العميل يرسل الاختيار والكود وعدد الدفعات، والمبالغ كلها من عندنا.
async function buildQuote(env, user, b) {
  const raw = Array.isArray(b.items) ? b.items.slice(0, 12) : [], now = Date.now(), items = [], seen = new Set();
  if (!raw.length) return {err: "اختار مادة أول."};
  for (const it of raw) {
    const code = String(it?.course || "").toUpperCase(), scope = String(it?.scope || "");
    if (!SCOPES.includes(scope)) return {err: "اختيارك غلط."};
    if (seen.has(code)) return {err: "اختار الجزء مرة وحدة لكل مادة."};
    seen.add(code);
    const c = await visible(env, user, false, code);
    if (!c) return {err: "المادة غير متاحة.", status: 404};
    const sub = await activeSub(env, user.id, code);
    if ((scope === "mid" && owns(sub, "mid")) || (scope === "final" && owns(sub, "final")) || (scope === "full" && (owns(sub, "mid") || owns(sub, "final"))))
      return {err: scope === "full" ? `أنت مشترك بجزء من ${code}. اختار الجزء الباقي بس.` : `أنت مشترك بهالجزء من ${code}.`, status: 409};
    const price = scopePrice(c, scope), ends = endOf(c);
    if (!(price > 0) || !(ends > now)) return {err: `سعر ${code} أو مدتها ما انحددت للحين.`, status: 409};
    items.push({course: code, title: c.title, scope, price, ends});
  }
  const subtotal = items.reduce((a, i) => a + i.price, 0), dc = await findDiscount(env, user, b.code, items);
  if (dc.err) return dc;
  const discount = dc.amount || 0, total = subtotal - discount, cfg = await instCfg(env), minEnd = Math.min(...items.map(i => i.ends));
  const courses = new Set(items.map(i => i.course)).size, offer = {allowed: false, count: cfg.count, gap: cfg.gap, plan: []};
  offer.allowed = cfg.on && courses >= cfg.min && total > 0 && now + (cfg.count - 1) * cfg.gap * DAY < minEnd;
  if (offer.allowed) offer.plan = planOf(total, cfg.count, cfg.gap, now);
  const n = parseInt(b.installments) || 1;
  if (n !== 1 && !(offer.allowed && n === cfg.count)) return {err: "التقسيط غير متاح لهالاختيار.", status: 400, code: "noinst"};
  return {items, subtotal, discount, code: dc.code || "", total, n, plan: n === 1 ? (total > 0 ? planOf(total, 1, 0, now) : []) : offer.plan, offer};
}
const quoteOut = q => ({items: q.items.map(i => ({course: i.course, title: i.title, scope: i.scope, price: i.price})), subtotal: q.subtotal, discount: q.discount, code: q.code, total: q.total, n: q.n, plan: q.plan, offer: q.offer});
async function payQuote(req, env, o, user) {
  if (!user) return fail(o, "سجّل دخول أول.", 401, {code: "login"});
  if (!(await bump(env, `quote:${user.id}:${hour()}`, 120))) return fail(o, "طلبات وايد، جرّب بعد شوي.", 429);
  const q = await buildQuote(env, user, await readBody(req));
  return q.err ? fail(o, q.err, q.status || 400, q.code ? {code: q.code} : {}) : reply(o, quoteOut(q));
}

async function invoice(env, user, order, inst, label, origin) {
  const ref = `${user.id}-o${order.id}-i${inst.seq}`, value = inst.amount_fils / 1000;
  let invoiceId, url;
  if (payV3(env)) {
    const d = await mf(env, "/v3/payments", {Order: {Amount: value, Currency: "KWD", ExternalIdentifier: ref}, Customer: {Name: `${user.first} ${user.last}`, Email: user.email, Mobile: user.phone, MobileCountryCode: "+965"},
      IntegrationUrls: {Redirection: origin + "/api/pay/return"}, Language: "AR", MetaData: {uid: String(user.id), order: String(order.id), inst: String(inst.id)}});
    invoiceId = d.InvoiceId; url = d.PaymentURL || d.PaymentUrl;
  } else {
    const d = await mf(env, "/v2/SendPayment", {NotificationOption: "LNK", InvoiceValue: value, DisplayCurrencyIso: "KWD", CustomerName: `${user.first} ${user.last}`, CustomerEmail: user.email, MobileCountryCode: "+965", CustomerMobile: user.phone,
      CustomerReference: ref, UserDefinedField: `${user.id}:${order.id}:${inst.id}`, Language: "ar", CallBackUrl: origin + "/api/pay/return", ErrorUrl: origin + "/api/pay/return"});
    invoiceId = d.InvoiceId; url = d.InvoiceURL;
  }
  if (!invoiceId || !url) { try { await env.DB.prepare("INSERT INTO events(ts,type,uid,info) VALUES(?,?,?,?)").bind(Date.now(), "pay_error", 0, "رد ماي فاتورة بدون رقم فاتورة أو رابط").run(); } catch {} throw new Error("pay"); }
  await env.DB.prepare("INSERT INTO payments(uid,course,amount_fils,invoice_id,test,created,inst_id) VALUES(?,?,?,?,?,?,?)").bind(user.id, clean(label, 60), inst.amount_fils, String(invoiceId), payTest(env) ? 1 : 0, Date.now(), inst.id).run();
  return url;
}
// حالة الدفعة من ماي فاتورة بنفس الشكل للنسختين: {InvoiceId, InvoiceStatus ("Paid" لو مدفوعة), InvoiceValue بالدينار}
async function payStatus(env, pid) {
  if (!payV3(env)) return mf(env, "/v2/GetPaymentStatus", {Key: pid, KeyType: "PaymentId"});
  const d = await mf(env, "/v3/payments/" + encodeURIComponent(pid), null, "GET"), a = d.Amount || {}, st = String(d.Invoice?.Status || "");
  const val = a.DisplayCurrency === "KWD" ? a.ValueInDisplayCurrency : a.BaseCurrency === "KWD" ? a.ValueInBaseCurrency : NaN;
  return {InvoiceId: d.Invoice?.Id, InvoiceStatus: /^paid$/i.test(st) ? "Paid" : st, InvoiceValue: val};
}
async function payStart(req, env, o, user, ip, origin) {
  if (!user) return fail(o, "سجّل دخول أول.", 401, {code: "login"});
  if (!env.MYFATOORAH_TOKEN) return fail(o, "الدفع مو مفعّل للحين.", 503);
  const b = await readBody(req);
  if (!(await bump(env, `pay:${user.id}:${hour()}`, 10))) return fail(o, "محاولات دفع وايد، جرّب بعد شوي.", 429);
  const q = await buildQuote(env, user, b);
  if (q.err) return fail(o, q.err, q.status || 400, q.code ? {code: q.code} : {});
  const now = Date.now(), r = await env.DB.prepare("INSERT INTO orders(uid,subtotal_fils,discount_fils,discount_code,total_fils,n_inst,status,test,created) VALUES(?,?,?,?,?,?,'pending',?,?)").bind(user.id, q.subtotal, q.discount, q.code, q.total, q.n, payTest(env) ? 1 : 0, now).run();
  const oid = r.meta.last_row_id;
  for (const i of q.items) await env.DB.prepare("INSERT INTO order_items(order_id,course,scope,price_fils) VALUES(?,?,?,?)").bind(oid, i.course, i.scope, i.price).run();
  const back = q.items.length === 1 && q.n === 1 ? `#/c/${q.items[0].course}` : "#/my";
  if (q.total === 0) { // خصم 100%: ما فيه شي ندفعه
    await env.DB.prepare("UPDATE orders SET status='active' WHERE id=?").bind(oid).run();
    await activateOrder(env, oid, user.id, "code", q.code);
    await env.DB.prepare("UPDATE orders SET status='done' WHERE id=?").bind(oid).run();
    return reply(o, {free: true, url: `${landing(env, origin)}?pay=ok${back}`});
  }
  for (const p of q.plan) await env.DB.prepare("INSERT INTO installments(order_id,seq,amount_fils,due_at) VALUES(?,?,?,?)").bind(oid, p.seq, p.amount, p.dueAt).run();
  const inst = await env.DB.prepare("SELECT * FROM installments WHERE order_id=? AND seq=1").bind(oid).first();
  try { return reply(o, {url: await invoice(env, user, {id: oid}, inst, q.items.map(i => i.course).join("+"), origin)}); }
  catch { return fail(o, "ما قدرنا نفتح صفحة الدفع، جرّب بعد شوي.", 502); }
}
// دفع دفعة لاحقة من صفحة "موادي"
async function payNext(req, env, o, user, origin) {
  if (!user) return fail(o, "سجّل دخول أول.", 401, {code: "login"});
  if (!env.MYFATOORAH_TOKEN) return fail(o, "الدفع مو مفعّل للحين.", 503);
  const id = parseInt((await readBody(req)).inst) || 0;
  const i = await env.DB.prepare("SELECT i.*,o.uid,o.status ostatus FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.id=?").bind(id).first();
  if (!i || i.uid !== user.id) return fail(o, "الدفعة مو موجودة.", 404);
  if (i.status === "paid") return fail(o, "هالدفعة مدفوعة.", 409);
  if (i.ostatus !== "active") return fail(o, "هالطلب مو فعّال.", 409);
  if (await env.DB.prepare("SELECT 1 x FROM installments WHERE order_id=? AND seq<? AND status<>'paid'").bind(i.order_id, i.seq).first()) return fail(o, "ادفع الدفعة اللي قبلها أول.", 409);
  if (!(await bump(env, `pay:${user.id}:${hour()}`, 10))) return fail(o, "محاولات دفع وايد، جرّب بعد شوي.", 429);
  const items = (await env.DB.prepare("SELECT course FROM order_items WHERE order_id=?").bind(i.order_id).all()).results.map(x => x.course);
  try { return reply(o, {url: await invoice(env, user, {id: i.order_id}, i, items.join("+"), origin)}); } catch { return fail(o, "ما قدرنا نفتح صفحة الدفع، جرّب بعد شوي.", 502); }
}
// يفتح الأجزاء المدفوعة. الجزء الجديد يضاف للقديم، والاشتراك المنتهي يبدأ من جديد.
async function activateOrder(env, orderId, uid, src, ref) {
  const items = (await env.DB.prepare("SELECT * FROM order_items WHERE order_id=?").bind(orderId).all()).results, now = Date.now();
  for (const it of items) {
    const ends = endOf(await env.DB.prepare("SELECT access_until FROM courses WHERE code=?").bind(it.course).first());
    if (!(ends > now)) { await ev(env, "pay-no-end", uid, `${it.course} دفع مؤكد بدون تاريخ انتهاء، طلب ${orderId}`); continue; }
    await env.DB.prepare("INSERT INTO subs(uid,course,starts,ends,src,ref,created,p_mid,p_final) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(uid,course) DO UPDATE SET ends=MAX(subs.ends,excluded.ends),src=excluded.src,ref=excluded.ref,p_mid=CASE WHEN subs.ends>? THEN MAX(subs.p_mid,excluded.p_mid) ELSE excluded.p_mid END,p_final=CASE WHEN subs.ends>? THEN MAX(subs.p_final,excluded.p_final) ELSE excluded.p_final END")
      .bind(uid, it.course, now, ends, src, clean(ref, 80), now, it.scope === "final" ? 0 : 1, it.scope === "mid" ? 0 : 1, now, now).run();
  }
  const o = await env.DB.prepare("SELECT discount_code FROM orders WHERE id=?").bind(orderId).first();
  if (o?.discount_code) await env.DB.prepare("UPDATE discounts SET used=used+1 WHERE code=?").bind(o.discount_code).run();
}
// المتصفح يرجع هنا من ماي فاتورة. ما نثق بأي شي بالرابط إلا رقم العملية، ونتحقق منها من ماي فاتورة مباشرة.
async function payReturn(env, url) {
  const pid = clean(url.searchParams.get("paymentId") || url.searchParams.get("Id"), 60);
  const go = (to, ok) => new Response(null, {status: 302, headers: {"Location": `${landing(env, url.origin)}?pay=${ok ? "ok" : "failed"}${to || ""}`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex"}});
  if (!pid || !env.MYFATOORAH_TOKEN) return go("", false);
  let d;
  try { d = await payStatus(env, pid); } catch { return go("", false); }
  const p = await env.DB.prepare("SELECT * FROM payments WHERE invoice_id=?").bind(String(d.InvoiceId)).first();
  if (!p || !p.inst_id) return go("", false);
  const inst = await env.DB.prepare("SELECT * FROM installments WHERE id=?").bind(p.inst_id).first();
  const order = inst && await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(inst.order_id).first();
  if (!order) return go("", false);
  const its = (await env.DB.prepare("SELECT course FROM order_items WHERE order_id=?").bind(order.id).all()).results;
  const to = its.length === 1 && order.n_inst === 1 ? `#/c/${its[0].course}` : "#/my";
  if (inst.status === "paid") return go(to, true);
  const paid = d.InvoiceStatus === "Paid" && Number(d.InvoiceValue) + 0.0005 >= p.amount_fils / 1000;
  if (!paid) {
    if (d.InvoiceStatus === "Paid") await ev(env, "pay-underpaid", p.uid, `${p.course} مدفوع ${d.InvoiceValue} والمطلوب ${p.amount_fils / 1000}، payment ${pid}`);
    const st = d.InvoiceStatus === "Paid" ? "underpaid" : clean(d.InvoiceStatus || "failed", 20).toLowerCase();
    if (st !== "pending") await env.DB.prepare("UPDATE payments SET status=?,payment_id=? WHERE id=?").bind(st, pid, p.id).run();
    return go(to, false);
  }
  const now = Date.now();
  await env.DB.prepare("UPDATE installments SET status='paid',paid_at=?,payment_id=? WHERE id=? AND status='due'").bind(now, pid, inst.id).run();
  await env.DB.prepare("UPDATE payments SET status='paid',payment_id=?,paid_at=? WHERE id=?").bind(pid, now, p.id).run();
  // الدفعة الأولى تفتح المواد (مرة وحدة بس، حتى لو الرجعة انعادت)
  if (inst.seq === 1 && (await env.DB.prepare("UPDATE orders SET status='active' WHERE id=? AND status='pending'").bind(order.id).run()).meta.changes) {
    await activateOrder(env, order.id, order.uid, order.test ? "test-pay" : "myfatoorah", pid);
    await ev(env, "paid", p.uid, `${p.course} ${order.total_fils / 1000} KWD${order.discount_code ? " كود " + order.discount_code : ""}${order.test ? " (تجربة)" : ""}`);
  }
  if (!(await env.DB.prepare("SELECT 1 x FROM installments WHERE order_id=? AND status<>'paid'").bind(order.id).first())) await env.DB.prepare("UPDATE orders SET status='done' WHERE id=? AND status='active'").bind(order.id).run();
  return go(to, true);
}
// موادي: الاشتراكات والدفعات (والمتأخرة)
async function myStuff(env, o, user) {
  if (!user) return fail(o, "سجّل دخول.", 401, {code: "login"});
  const now = Date.now();
  const subs = (await env.DB.prepare("SELECT s.course,s.ends,s.p_mid,s.p_final,c.title,c.final_at FROM subs s JOIN courses c ON c.code=s.course WHERE s.uid=? AND s.ends>? ORDER BY s.course").bind(user.id, now).all()).results;
  const orders = (await env.DB.prepare("SELECT * FROM orders WHERE uid=? AND status IN ('active','done') ORDER BY id DESC LIMIT 20").bind(user.id).all()).results;
  const out = [];
  for (const r of orders) {
    const items = (await env.DB.prepare("SELECT course,scope,price_fils FROM order_items WHERE order_id=?").bind(r.id).all()).results;
    const inst = (await env.DB.prepare("SELECT id,seq,amount_fils,due_at,status,paid_at FROM installments WHERE order_id=? ORDER BY seq").bind(r.id).all()).results;
    out.push({id: r.id, created: r.created, status: r.status, total: r.total_fils, discountCode: r.discount_code, items, installments: inst.map(i => ({id: i.id, seq: i.seq, amount: i.amount_fils, dueAt: i.due_at, status: i.status, paidAt: i.paid_at, overdue: i.status === "due" && i.due_at < now}))});
  }
  const subsOut = [];
  for (const s of subs) {
    const lec = (await env.DB.prepare("SELECT id,n,title,free,part FROM lectures WHERE course=? AND video_ref<>'' ORDER BY n").bind(s.course).all()).results.filter(l => l.free || owns(s, l.part));
    const pr = new Map((await env.DB.prepare("SELECT lecture_id,pos,dur,updated FROM progress WHERE uid=? AND lecture_id IN (SELECT id FROM lectures WHERE course=?)").bind(user.id, s.course).all()).results.map(r => [r.lecture_id, r]));
    const done = lec.filter(l => pctOf(pr.get(l.id)) >= DONE_PCT).length;
    const lastRow = lec.map(l => pr.get(l.id)).filter(Boolean).sort((a, b) => b.updated - a.updated)[0];
    const lastL = lastRow && lec.find(l => l.id === lastRow.lecture_id);
    // كمّل: آخر محاضرة شافها إذا ما كمّلها، وإلا أول محاضرة ما كمّلها
    const next = lastL && pctOf(lastRow) < DONE_PCT ? lastL : lec.find(l => pctOf(pr.get(l.id)) < DONE_PCT);
    subsOut.push({course: s.course, title: s.title, ends: s.ends, mid: !!s.p_mid, final: !!s.p_final, total: lec.length, done, next: next ? {id: next.id, n: next.n, title: next.title, pct: pctOf(pr.get(next.id))} : null, finalAt: s.final_at || ""});
  }
  return reply(o, {subs: subsOut, news: await newsFor(env, subs.map(s => s.course), 6), orders: out, pay: payInfo(env)});
}

// ---------------------------------------------------------------- الإدارة
async function admin(req, env, o, url) {
  const p = url.pathname.replace("/api/admin/", "");
  if (req.method === "GET" && p === "overview") {
    const q = async s => (await env.DB.prepare(s).first()).n;
    return reply(o, {newTickets: await q("SELECT COUNT(*) n FROM tickets WHERE status='new'"), overdue: await q(`SELECT COUNT(*) n FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.status='due' AND o.status='active' AND i.due_at<${Date.now()}`), users: await q("SELECT COUNT(*) n FROM users"), subs: await q(`SELECT COUNT(*) n FROM subs WHERE ends>${Date.now()}`), courses: (await env.DB.prepare("SELECT c.*,(SELECT COUNT(*) FROM lectures l WHERE l.course=c.code) lectures,(SELECT COUNT(*) FROM subs s WHERE s.course=c.code AND s.ends>?) subs FROM courses c ORDER BY sort,code").bind(Date.now()).all()).results.map(c => ({...pubCourse(c), lectures: c.lectures, subs: c.subs, tools: readTools(c.tools)}))});
  }
  if (req.method === "GET" && p === "dashboard") return reply(o, await dashboardData(env, Math.max(0, Math.min(3650, parseInt(url.searchParams.get("days")) || 0)), url.searchParams.get("test") === "1"));
  if (req.method === "GET" && p === "lectures") {
    const code = String(url.searchParams.get("course") || "").toUpperCase();
    return reply(o, {lectures: (await env.DB.prepare("SELECT id,n,title,minutes,free,video_ref,video_title,files_note,part,chapters FROM lectures WHERE course=? ORDER BY n").bind(code).all()).results});
  }
  if (req.method === "GET" && p === "video-info") { // اسم الفيديو وحجمه وحالته من Cloudflare (للعرض بس)
    const ref = String(url.searchParams.get("ref") || "");
    if (!/^[a-f0-9]{32}$/.test(ref) || !env.STREAM_API_TOKEN || !/^[a-f0-9]{32}$/.test(env.CF_ACCOUNT_ID || "")) return reply(o, {info: null});
    try {
      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/stream/${ref}`, {headers: {Authorization: `Bearer ${env.STREAM_API_TOKEN}`}});
      const j = await r.json().catch(() => null), v = j && j.result;
      if (!r.ok || !v) return reply(o, {info: null});
      return reply(o, {info: {name: String((v.meta && v.meta.name) || ""), size: Number(v.size) || 0, duration: Number(v.duration) || 0, ready: !!v.readyToStream, state: String((v.status && v.status.state) || ""), pct: String((v.status && v.status.pctComplete) || "")}});
    } catch (e) { return reply(o, {info: null}); }
  }
  if (req.method === "GET" && p === "progress") { // متابعة الطلاب: مين شاف المحاضرات ومين كمّل
    const code = String(url.searchParams.get("course") || "").toUpperCase(), withTest = url.searchParams.get("test") === "1";
    const lec = (await env.DB.prepare("SELECT id,n,title,part,free,video_ref FROM lectures WHERE course=? ORDER BY n").bind(code).all()).results;
    if (!lec.length) return reply(o, {lectures: [], students: [], donePct: DONE_PCT});
    const ids = lec.map(l => l.id), now = Date.now();
    const subs = (await env.DB.prepare("SELECT uid,p_mid,p_final,ends FROM subs WHERE course=? AND ends>?").bind(code, now).all()).results;
    const prog = (await env.DB.prepare(`SELECT uid,lecture_id,pos,dur,updated FROM progress WHERE lecture_id IN (${ids.join(",")})`).all()).results;
    const uids = [...new Set([...subs.map(x => x.uid), ...prog.map(x => x.uid)])];
    const users = uids.length ? (await env.DB.prepare(`SELECT id,first,last,email,phone,tester,last_seen FROM users WHERE id IN (${uids.join(",")})`).all()).results : [];
    const sm = new Map(subs.map(x => [x.uid, x])), pm = new Map();
    prog.forEach(r => { if (!pm.has(r.uid)) pm.set(r.uid, {}); pm.get(r.uid)[r.lecture_id] = {pct: pctOf(r), updated: r.updated}; });
    const since = new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10);
    const nets = new Map((await env.DB.prepare("SELECT uid,COUNT(DISTINCT ip) n FROM seen WHERE day>=? GROUP BY uid").bind(since).all()).results.map(r => [r.uid, r.n]));
    const students = users.filter(u => withTest || !u.tester).map(u => {
      const sub = sm.get(u.id) || null, pr = pm.get(u.id) || {};
      const elig = lec.filter(l => l.video_ref && (l.free || owns(sub, l.part)));
      const pcts = elig.map(l => (pr[l.id] || {}).pct || 0);
      return {uid: u.id, name: u.first + " " + u.last, email: u.email, phone: u.phone, tester: !!u.tester, sub: sub ? {mid: !!sub.p_mid, final: !!sub.p_final, ends: sub.ends} : null,
        lectures: pr, eligible: elig.map(l => l.id), done: pcts.filter(x => x >= DONE_PCT).length, watched: pcts.filter(x => x > 0).length, total: elig.length,
        avg: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0, last: Math.max(0, ...Object.values(pr).map(x => x.updated)), nets: nets.get(u.id) || 0};
    }).sort((a, b) => b.last - a.last);
    const lectures = lec.map(l => { const el = students.filter(st => st.eligible.includes(l.id)), vals = el.map(st => (st.lectures[l.id] || {}).pct || 0);
      return {id: l.id, n: l.n, title: l.title, part: l.part, free: !!l.free, hasVideo: !!l.video_ref, students: el.length, watched: vals.filter(x => x > 0).length, done: vals.filter(x => x >= DONE_PCT).length, avg: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0}; });
    return reply(o, {donePct: DONE_PCT, lectures, students});
  }
  if (req.method === "GET" && p === "tickets") {
    const st = ["new", "open", "closed"].includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "";
    const rows = (await env.DB.prepare(`SELECT t.*,u.first,u.last,u.email,u.phone FROM tickets t JOIN users u ON u.id=t.uid ${st ? "WHERE t.status=?" : ""} ORDER BY CASE t.status WHEN 'new' THEN 0 WHEN 'open' THEN 1 ELSE 2 END, t.created DESC LIMIT 200`).bind(...(st ? [st] : [])).all()).results;
    const cnt = Object.fromEntries((await env.DB.prepare("SELECT status,COUNT(*) n FROM tickets GROUP BY status").all()).results.map(r => [r.status, r.n]));
    return reply(o, {kinds: TICKET_KINDS, counts: {new: cnt.new || 0, open: cnt.open || 0, closed: cnt.closed || 0}, tickets: rows.map(t => ({id: t.id, kind: t.kind, course: t.course, subject: t.subject, message: t.body, status: t.status, reply: t.reply, replied: t.replied, created: t.created, name: t.first + " " + t.last, email: t.email, phone: t.phone}))});
  }
  if (req.method === "GET" && p === "news") return reply(o, {news: (await env.DB.prepare("SELECT * FROM announcements ORDER BY pinned DESC, created DESC LIMIT 100").all()).results.map(newsOut)});
  if (req.method === "GET" && p === "asks") {
    const code = String(url.searchParams.get("course") || "").toUpperCase(), fb = url.searchParams.get("fb") === "bad" ? " AND a.fb=-1" : "";
    const rows = (await env.DB.prepare(`SELECT a.id,a.ts,a.course,a.lecture_id,a.mode,a.q,a.a,a.fb,u.first,u.last,u.email FROM ask_log a JOIN users u ON u.id=a.uid WHERE (?1='' OR a.course=?1)${fb} ORDER BY a.id DESC LIMIT 200`).bind(code).all()).results;
    const st = await env.DB.prepare("SELECT COUNT(*) n, SUM(fb=-1) bad, SUM(fb=1) good, COUNT(DISTINCT uid) users FROM ask_log WHERE (?1='' OR course=?1)").bind(code).first();
    return reply(o, {total: st.n || 0, bad: st.bad || 0, good: st.good || 0, users: st.users || 0, asks: rows.map(r => ({id: r.id, ts: r.ts, course: r.course, mode: r.mode, q: r.q, a: r.a, fb: r.fb, name: r.first + " " + r.last, email: r.email, lecture: r.lecture_id}))});
  }
  if (req.method === "GET" && p === "users") {
    const s = `%${clean(url.searchParams.get("q"), 40).toLowerCase()}%`;
    const rows = (await env.DB.prepare("SELECT id,email,first,last,phone,created,tester,banned FROM users WHERE lower(email) LIKE ? OR lower(first||' '||last) LIKE ? OR phone LIKE ? ORDER BY id DESC LIMIT 50").bind(s, s, s).all()).results;
    return reply(o, {users: rows});
  }
  if (req.method === "GET" && p === "discounts") return reply(o, {discounts: (await env.DB.prepare("SELECT * FROM discounts ORDER BY rowid DESC").all()).results});
  if (req.method === "GET" && p === "settings") return reply(o, {inst: await instCfg(env)});
  if (req.method === "GET" && p === "media-settings") return reply(o, {media: await mediaCfg(env), stream: streamReady(env), binding: hasBinding(env), bigUpload: !!(env.STREAM_API_TOKEN && env.CF_ACCOUNT_ID), r2: !!env.FILES});
  if (req.method === "GET" && p === "lecture-videos") return reply(o, {videos: (await env.DB.prepare("SELECT id,title,video_ref FROM lecture_videos WHERE lecture_id=? ORDER BY sort,id").bind(parseInt(url.searchParams.get("lecture")) || 0).all()).results});
  if (req.method === "GET" && p === "files") return reply(o, {files: (await env.DB.prepare("SELECT f.id,f.name,f.kind,f.size,(SELECT COALESCE(SUM(n),0) FROM downloads d WHERE d.file_id=f.id) downloads FROM files f WHERE f.lecture_id=? ORDER BY f.sort,f.id").bind(parseInt(url.searchParams.get("lecture")) || 0).all()).results});
  if (req.method === "GET" && p === "orders") {
    const now = Date.now(), who = "u.first||' '||u.last name,u.email,u.phone";
    const overdue = (await env.DB.prepare(`SELECT i.id,i.seq,i.amount_fils,i.due_at,o.id oid,o.total_fils,${who} FROM installments i JOIN orders o ON o.id=i.order_id JOIN users u ON u.id=o.uid WHERE i.status='due' AND o.status='active' AND i.due_at<? ORDER BY i.due_at LIMIT 100`).bind(now).all()).results;
    const recent = (await env.DB.prepare(`SELECT o.id,o.created,o.status,o.total_fils,o.discount_fils,o.discount_code,o.n_inst,o.test,${who},(SELECT group_concat(course||':'||scope,' ') FROM order_items WHERE order_id=o.id) items,(SELECT COUNT(*) FROM installments WHERE order_id=o.id AND status='paid') paid FROM orders o JOIN users u ON u.id=o.uid WHERE o.status IN ('active','done') ORDER BY o.id DESC LIMIT 50`).all()).results;
    return reply(o, {overdue, recent});
  }
  if (req.method !== "POST") return fail(o, "غير موجود.", 404);
  if (p === "file-upload") { // رفع ملف خام (جسم الطلب = الملف) إلى R2 وربطه بمحاضرة
    if (!env.FILES) return fail(o, "R2 ما انفعل للحين. فعّله من لوحة Cloudflare وربطه بالاسم FILES.", 503);
    const lid = parseInt(url.searchParams.get("lecture")) || 0, fname = clean(url.searchParams.get("name"), 80), name = clean(url.searchParams.get("title"), 80) || fname, ext = (fname.match(/\.([a-z0-9]{2,5})$/i) || [])[1]?.toLowerCase(), len = parseInt(req.headers.get("Content-Length") || "0");
    if (!(await env.DB.prepare("SELECT 1 x FROM lectures WHERE id=?").bind(lid).first()) || !name || !ext || !MIME[ext]) return fail(o, "المحاضرة أو اسم/نوع الملف غلط (pdf, docx, pptx, xlsx, zip, png, jpg).");
    if (!(len > 0 && len <= 90 * 1048576)) return fail(o, "حجم الملف لازم يكون أقل من 90 ميغا.", 413);
    const key = `l${lid}/${rnd()}.${ext}`;
    await env.FILES.put(key, req.body, {httpMetadata: {contentType: MIME[ext]}});
    const r = await env.DB.prepare("INSERT INTO files(lecture_id,name,r2_key,size,kind,sort,created) VALUES(?,?,?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM files WHERE lecture_id=?),?)").bind(lid, name, key, len, ext, lid, Date.now()).run();
    return reply(o, {ok: true, id: r.meta.last_row_id});
  }
  const b = await readBody(req, 20000);
  if (p === "course") {
    const code = clean(b.code, 12).toUpperCase();
    if (!/^[A-Z0-9]{3,12}$/.test(code)) return fail(o, "كود المادة غلط.");
    const title = clean(b.title, 80), fils = v => { const x = Math.round(parseFloat(v || 0) * 1000); return x >= 0 && x <= 500000 ? x : NaN; };
    const price = fils(b.price), pm = fils(b.priceMid), pf = fils(b.priceFinal), until = clean(b.accessUntil, 10);
    if (!title || [price, pm, pf].some(Number.isNaN)) return fail(o, "العنوان أو السعر غلط.");
    if (until && !(Date.parse(until + "T23:59:59+03:00") > 0)) return fail(o, "تاريخ الانتهاء غلط (YYYY-MM-DD).");
    await env.DB.prepare("INSERT INTO courses(code,title,spec,price_fils,price_mid_fils,price_final_fils,active,sort,final_at,access_until,blurb) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET title=excluded.title,spec=excluded.spec,price_fils=excluded.price_fils,price_mid_fils=excluded.price_mid_fils,price_final_fils=excluded.price_final_fils,active=excluded.active,sort=excluded.sort,final_at=excluded.final_at,access_until=excluded.access_until,blurb=excluded.blurb")
      .bind(code, title, clean(b.spec, 40), price, pm, pf, b.active ? 1 : 0, parseInt(b.sort) || 0, clean(b.finalAt, 40), until, clean(b.blurb, 300)).run();
    if (b.tools && typeof b.tools === "object") {
      const bad = (Array.isArray(b.tools.quizzes) ? b.tools.quizzes : []).find(q => q && q.u && !SITE_OK.test(String(q.u)));
      if (bad) return fail(o, "روابط اختبر نفسك لازم تكون من موقعك asckwt.com.");
      await env.DB.prepare("UPDATE courses SET tools=? WHERE code=?").bind(JSON.stringify(readTools(JSON.stringify(b.tools))), code).run();
    }
    return reply(o, {ok: true});
  }
  if (p === "lecture") {
    const course = clean(b.course, 12).toUpperCase(), n = parseInt(b.n), title = clean(b.title, 120);
    if (!(await env.DB.prepare("SELECT 1 x FROM courses WHERE code=?").bind(course).first()) || !(n >= 1 && n <= 99) || !title) return fail(o, "بيانات المحاضرة ناقصة.");
    await env.DB.prepare("INSERT INTO lectures(course,n,title,minutes,free,video_ref,files_note,part) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(course,n) DO UPDATE SET title=excluded.title,minutes=excluded.minutes,free=excluded.free,video_ref=excluded.video_ref,files_note=excluded.files_note,part=excluded.part")
      .bind(course, n, title, Math.max(0, parseInt(b.minutes) || 0), b.free ? 1 : 0, clean(b.videoRef, 120), clean(b.filesNote, 80), b.part === "final" ? "final" : b.part === "both" ? "both" : "mid").run();
    const vref = clean(b.videoRef, 120);
    return reply(o, {ok: true, stream: vref ? await streamLock(env, vref) : "no-video"});
  }
  if (p === "video-upload-start") { // يجهّز رابط رفع (tus) لمرة وحدة لفيديو كبير؛ المتصفح يرفع مباشرة لـCloudflare والملف ما يمر على الـWorker
    if (!env.STREAM_API_TOKEN || !/^[a-f0-9]{32}$/.test(env.CF_ACCOUNT_ID || "")) return fail(o, "رفع الفيديوهات الكبيرة ما انفعّل للحين (يحتاج توكن Stream).", 503);
    const size = Math.floor(Number(b.size)), mins = Math.floor(Number(b.maxMinutes) || 180), name = clean(b.name, 100);
    if (!(size > 0 && size <= 30 * 1024 ** 3)) return fail(o, "حجم الملف غلط (الأقصى 30 جيجا).");
    if (!(mins >= 1 && mins <= 360)) return fail(o, "مدة الفيديو القصوى غلط (1-360 دقيقة).");
    const enc = v => btoa(String.fromCharCode(...new TextEncoder().encode(String(v))));
    const meta = [`maxDurationSeconds ${enc(mins * 60)}`, `name ${enc(name || "lecture")}`, "requiresignedurls", `allowedorigins ${enc(STREAM_ORIGINS.join(","))}`].join(",");
    let r;
    try {
      r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/stream?direct_user=true`, {method: "POST", headers: {Authorization: `Bearer ${env.STREAM_API_TOKEN}`, "Tus-Resumable": "1.0.0", "Upload-Length": String(size), "Upload-Metadata": meta}});
    } catch (e) { console.error("tus start", e && e.message); return fail(o, "ما قدرت أتصل بـCloudflare.", 502); }
    const loc = r.headers.get("Location"), uid = r.headers.get("stream-media-id");
    if (!r.ok || !loc) { console.error("tus start status", r.status); return fail(o, r.status === 401 || r.status === 403 ? "توكن Stream ما عنده صلاحية (لازم Stream: Edit)." : "ما قدرت أجهّز الرفع. تأكد إن رصيد التخزين يكفي مدة الفيديو.", 502); }
    return reply(o, {ok: true, uploadURL: loc, uid: uid || ""});
  }
  if (p === "news") {
    const code = clean(b.course, 12).toUpperCase(), title = clean(b.title, 90), body = longText(b.body, 1500);
    if (code && !(await env.DB.prepare("SELECT 1 x FROM courses WHERE code=?").bind(code).first())) return fail(o, "المادة مو موجودة.");
    if (title.length < 2) return fail(o, "اكتب عنوان الإعلان.");
    const id = parseInt(b.id) || 0;
    if (id) await env.DB.prepare("UPDATE announcements SET course=?,title=?,body=?,pinned=? WHERE id=?").bind(code, title, body, b.pinned ? 1 : 0, id).run();
    else await env.DB.prepare("INSERT INTO announcements(course,title,body,pinned,created) VALUES(?,?,?,?,?)").bind(code, title, body, b.pinned ? 1 : 0, Date.now()).run();
    return reply(o, {ok: true});
  }
  if (p === "news-delete") { await env.DB.prepare("DELETE FROM announcements WHERE id=?").bind(parseInt(b.id) || 0).run(); return reply(o, {ok: true}); }
  if (p === "ticket-update") {
    const id = parseInt(b.id) || 0, t = await env.DB.prepare("SELECT id,reply,replied FROM tickets WHERE id=?").bind(id).first();
    if (!t) return fail(o, "الرسالة مو موجودة.", 404);
    const st = ["new", "open", "closed"].includes(b.status) ? b.status : "open", rep = b.reply === undefined ? t.reply : longText(b.reply, 2000), now = Date.now();
    await env.DB.prepare("UPDATE tickets SET status=?,reply=?,replied=?,updated=? WHERE id=?").bind(st, rep, !rep ? 0 : rep !== t.reply ? now : t.replied, now, id).run();
    return reply(o, {ok: true});
  }
  if (p === "ticket-delete") { await env.DB.prepare("DELETE FROM tickets WHERE id=?").bind(parseInt(b.id) || 0).run(); return reply(o, {ok: true}); }
  if (p === "video-title") { // عنوان الفيديو الرئيسي
    const r = await env.DB.prepare("UPDATE lectures SET video_title=? WHERE course=? AND n=?").bind(clean(b.title, 100), clean(b.course, 12).toUpperCase(), parseInt(b.n) || 0).run();
    return r.meta.changes ? reply(o, {ok: true}) : fail(o, "المحاضرة مو موجودة.", 404);
  }
  if (p === "lecture-video-add" || p === "lecture-video-update") { // فيديو إضافي بعنوانه
    const title = clean(b.title, 100), ref = clean(b.videoRef, 120), lid = parseInt(b.lecture) || 0;
    if (!title) return fail(o, "اكتب عنوان الفيديو.");
    if (p === "lecture-video-add") {
      if (!ref) return fail(o, "حط Video UID.");
      if (!(await env.DB.prepare("SELECT 1 x FROM lectures WHERE id=?").bind(lid).first())) return fail(o, "المحاضرة مو موجودة.", 404);
      if ((await env.DB.prepare("SELECT COUNT(*) n FROM lecture_videos WHERE lecture_id=?").bind(lid).first()).n >= 20) return fail(o, "الحد الأقصى 20 فيديو إضافي للمحاضرة.");
      const r = await env.DB.prepare("INSERT INTO lecture_videos(lecture_id,title,video_ref,sort,created) VALUES(?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM lecture_videos WHERE lecture_id=?),?)").bind(lid, title, ref, lid, Date.now()).run();
      return reply(o, {ok: true, id: r.meta.last_row_id, stream: await streamLock(env, ref)});
    }
    const id = parseInt(b.id) || 0;
    const r = await env.DB.prepare("UPDATE lecture_videos SET title=?,video_ref=COALESCE(NULLIF(?,''),video_ref) WHERE id=?").bind(title, ref, id).run();
    return r.meta.changes ? reply(o, {ok: true, stream: ref ? await streamLock(env, ref) : undefined}) : fail(o, "الفيديو مو موجود.", 404);
  }
  if (p === "lecture-video-delete") {
    await env.DB.prepare("DELETE FROM lecture_videos WHERE id=?").bind(parseInt(b.id) || 0).run();
    return reply(o, {ok: true});
  }
  if (p === "file-rename") {
    const name = clean(b.name, 80);
    if (!name) return fail(o, "اكتب عنوان الملف.");
    const r = await env.DB.prepare("UPDATE files SET name=? WHERE id=?").bind(name, parseInt(b.id) || 0).run();
    return r.meta.changes ? reply(o, {ok: true}) : fail(o, "الملف مو موجود.", 404);
  }
  if (p === "lecture-delete") {
    await env.DB.prepare("DELETE FROM lectures WHERE course=? AND n=?").bind(clean(b.course, 12).toUpperCase(), parseInt(b.n) || 0).run();
    await env.DB.prepare("DELETE FROM lecture_videos WHERE lecture_id NOT IN (SELECT id FROM lectures)").run();
    return reply(o, {ok: true});
  }
  if (p === "chapters") { // مقاطع المحاضرة: [{t: ثواني, title}]
    const arr = Array.isArray(b.chapters) ? b.chapters : [];
    const ch = arr.slice(0, 40).map(x => ({t: Math.floor(Number(x && x.t)), title: clean(x && x.title, 60)}));
    if (ch.some(x => !(x.t >= 0 && x.t <= 43200) || !x.title)) return fail(o, "المقاطع: الوقت بالثواني (0-43200) والعنوان مطلوب.");
    ch.sort((a, c) => a.t - c.t);
    const r = await env.DB.prepare("UPDATE lectures SET chapters=? WHERE course=? AND n=?").bind(JSON.stringify(ch), clean(b.course, 12).toUpperCase(), parseInt(b.n) || 0).run();
    return r.meta.changes ? reply(o, {ok: true}) : fail(o, "المحاضرة مو موجودة.", 404);
  }
  if (p === "file-delete") {
    const f = await env.DB.prepare("SELECT * FROM files WHERE id=?").bind(parseInt(b.id) || 0).first();
    if (!f) return fail(o, "الملف مو موجود.", 404);
    if (env.FILES) await env.FILES.delete(f.r2_key);
    await env.DB.prepare("DELETE FROM downloads WHERE file_id=?").bind(f.id).run();
    await env.DB.prepare("DELETE FROM files WHERE id=?").bind(f.id).run();
    return reply(o, {ok: true});
  }
  if (p === "file-reset") { // يرجّع للطالب مرات التنزيل لملف
    const u = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(normEmail(b.email) || "").first();
    if (!u) return fail(o, "ما لقينا الطالب بهالإيميل.", 404);
    await env.DB.prepare("DELETE FROM downloads WHERE uid=? AND file_id=?").bind(u.id, parseInt(b.id) || 0).run();
    return reply(o, {ok: true});
  }
  if (p === "media-settings") {
    const n = (v, lo, hi) => { const x = parseInt(v); return x >= lo && x <= hi ? x : null; };
    const vals = {video_ttl: n(b.ttl, 10, 240), video_iplock: b.ipLock ? "1" : "0", file_limit: n(b.fileLimit, 1, 50), file_stamp: b.stamp ? "1" : "0"};
    if (Object.values(vals).some(v => v === null)) return fail(o, "القيم غلط (مدة رابط الفيديو 10-240 دقيقة، حد التنزيل 1-50).");
    for (const [k, v] of Object.entries(vals)) await env.DB.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, String(v)).run();
    return reply(o, {ok: true});
  }
  if (p === "discount") {
    const code = clean(b.code, 24).toUpperCase().replace(/\s/g, ""), kind = b.kind === "fixed" ? "fixed" : "percent", course = clean(b.course, 12).toUpperCase(), scope = clean(b.scope, 8), expires = clean(b.expires, 10);
    const value = kind === "percent" ? parseInt(b.value) : Math.round(parseFloat(b.value) * 1000), maxUses = Math.max(0, parseInt(b.maxUses) || 0);
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return fail(o, "الكود حروف إنجليزية وأرقام (3 إلى 24).");
    if (!(kind === "percent" ? value >= 1 && value <= 100 : value >= 1 && value <= 500000)) return fail(o, kind === "percent" ? "النسبة من 1 إلى 100." : "المبلغ غلط.");
    if (course && !(await env.DB.prepare("SELECT 1 x FROM courses WHERE code=?").bind(course).first())) return fail(o, "المادة مو موجودة.");
    if (scope && !SCOPES.includes(scope)) return fail(o, "الجزء غلط.");
    if (expires && !(Date.parse(expires + "T23:59:59+03:00") > 0)) return fail(o, "تاريخ الانتهاء غلط (YYYY-MM-DD).");
    await env.DB.prepare("INSERT INTO discounts(code,kind,value,course,scope,max_uses,expires,active,note) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET kind=excluded.kind,value=excluded.value,course=excluded.course,scope=excluded.scope,max_uses=excluded.max_uses,expires=excluded.expires,active=excluded.active,note=excluded.note")
      .bind(code, kind, value, course, scope, maxUses, expires, b.active === false ? 0 : 1, clean(b.note, 80)).run();
    return reply(o, {ok: true});
  }
  if (p === "discount-delete") { await env.DB.prepare("DELETE FROM discounts WHERE code=?").bind(clean(b.code, 24).toUpperCase()).run(); return reply(o, {ok: true}); }
  if (p === "settings") {
    const n = (v, lo, hi) => { const x = parseInt(v); return x >= lo && x <= hi ? x : null; };
    const vals = {inst_on: b.on ? "1" : "0", inst_count: n(b.count, 2, 6), inst_gap: n(b.gap, 7, 90), inst_min: n(b.min, 1, 5)};
    if (Object.values(vals).some(v => v === null)) return fail(o, "قيم التقسيط غلط (الدفعات 2-6، الفاصل 7-90 يوم، الحد الأدنى للمواد 1-5).");
    for (const [k, v] of Object.entries(vals)) await env.DB.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, String(v)).run();
    return reply(o, {ok: true});
  }
  if (p === "inst") { // دفعة انسددت خارج الموقع (تحويل/نقد) أو ترجيعها
    const i = await env.DB.prepare("SELECT i.*,o.uid FROM installments i JOIN orders o ON o.id=i.order_id WHERE i.id=? AND o.status IN ('active','done')").bind(parseInt(b.id) || 0).first();
    if (!i) return fail(o, "الدفعة مو موجودة.", 404);
    await env.DB.prepare(b.paid ? "UPDATE installments SET status='paid',paid_at=?,payment_id='manual' WHERE id=?" : "UPDATE installments SET status='due',paid_at=0,payment_id='' WHERE id=?").bind(...(b.paid ? [Date.now(), i.id] : [i.id])).run();
    const open = await env.DB.prepare("SELECT 1 x FROM installments WHERE order_id=? AND status<>'paid'").bind(i.order_id).first();
    await env.DB.prepare("UPDATE orders SET status=? WHERE id=?").bind(open ? "active" : "done", i.order_id).run();
    await ev(env, b.paid ? "inst-manual-paid" : "inst-reopened", i.uid, `طلب ${i.order_id} دفعة ${i.seq}`);
    return reply(o, {ok: true});
  }
  if (p === "grant" || p === "revoke") {
    const email = normEmail(b.email), course = clean(b.course, 12).toUpperCase();
    const u = email && await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    const c = await env.DB.prepare("SELECT * FROM courses WHERE code=?").bind(course).first();
    if (!u || !c) return fail(o, "الطالب أو المادة مو موجودة.", 404);
    if (p === "revoke") { await env.DB.prepare("DELETE FROM subs WHERE uid=? AND course=?").bind(u.id, course).run(); return reply(o, {ok: true}); }
    const endStr = clean(b.ends, 10) || c.access_until;
    const ends = Date.parse(endStr + "T23:59:59+03:00");
    if (!endStr || !(ends > Date.now())) return fail(o, "اكتب تاريخ انتهاء بالمستقبل (YYYY-MM-DD).");
    const now = Date.now();
    const scope = SCOPES.includes(b.parts) ? b.parts : "full";
    await env.DB.prepare("INSERT INTO subs(uid,course,starts,ends,src,ref,created,p_mid,p_final) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(uid,course) DO UPDATE SET ends=excluded.ends,src=excluded.src,ref=excluded.ref,p_mid=excluded.p_mid,p_final=excluded.p_final").bind(u.id, course, now, ends, "manual", clean(b.note, 80), now, scope === "final" ? 0 : 1, scope === "mid" ? 0 : 1).run();
    await ev(env, "grant", u.id, `${course} (${scope}) حتى ${endStr}`);
    return reply(o, {ok: true, ends});
  }
  if (p === "tester" || p === "ban") {
    const email = normEmail(b.email), u = email && await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if (!u) return fail(o, "الطالب مو موجود.", 404);
    await env.DB.prepare(p === "tester" ? "UPDATE users SET tester=? WHERE id=?" : "UPDATE users SET banned=? WHERE id=?").bind(b.on ? 1 : 0, u.id).run();
    if (p === "ban" && b.on) await env.DB.prepare("DELETE FROM sessions WHERE uid=?").bind(u.id).run();
    return reply(o, {ok: true});
  }
  return fail(o, "غير موجود.", 404);
}

// ترويسات الأمان على كل رد (صفحات و API)
const SEC = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self' 'unsafe-inline' https://embed.cloudflarestream.com; frame-src https://*.cloudflarestream.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://*.cloudflarestream.com https://*.videodelivery.net; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin"
};
const secure = r => { const h = new Headers(r.headers); for (const [k, v] of Object.entries(SEC)) h.set(k, v); return new Response(r.body, {status: r.status, statusText: r.statusText, headers: h}); };

export default {
  async fetch(req, env, ctx) { return secure(await handle(req, env, ctx)); }
};

async function handle(req, env, ctx) {
  {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) {
      const r = env.ASSETS ? await env.ASSETS.fetch(req) : new Response("not found", {status: 404});
      const h = new Headers(r.headers); h.set("X-Robots-Tag", "noindex"); h.set("Referrer-Policy", "no-referrer");
      return new Response(r.body, {status: r.status, headers: h});
    }
    const origin = req.headers.get("Origin");
    const same = !origin || origin === url.origin;
    const o = same ? null : (ORIGINS.includes(origin) || origin === env.EXTRA_ORIGIN ? origin : "");
    if (o === "") return reply(null, {error: "غير مسموح."}, 403);
    if (req.method === "OPTIONS") return new Response(null, {status: 204, headers: cors(o || url.origin)});
    const ip = req.headers.get("CF-Connecting-IP") || "0";
    try {
      const p = url.pathname.slice(5);
      if (p.startsWith("admin/")) { if (!(await adminOk(req, env, ip))) return fail(o, "مفتاح الإدارة غلط.", 401); return await admin(req, env, o, url); }
      if (req.method === "GET" && p === "pay/return") return await payReturn(env, url);
      if (req.method === "POST" && p === "auth/start") return await authStart(req, env, o, ip);
      if (req.method === "POST" && p === "auth/verify") return await authVerify(req, env, o, ip);
      const user = await authUser(req, env), isAdm = !!req.headers.get("X-Admin-Key") && await adminOk(req, env, ip);
      if (req.method === "POST" && p === "auth/logout") {
        const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
        if (/^[0-9a-f]{48}$/.test(t)) await env.DB.prepare("DELETE FROM sessions WHERE th=?").bind(await sha(t)).run();
        return reply(o, {ok: true});
      }
      if (req.method === "POST" && p === "pay/quote") return await payQuote(req, env, o, user);
      if (req.method === "POST" && p === "pay/start") return await payStart(req, env, o, user, ip, url.origin);
      if (req.method === "POST" && p === "pay/next") return await payNext(req, env, o, user, url.origin);
      if (req.method === "GET" && p === "my") return await myStuff(env, o, user);
      if (req.method === "GET" && p === "me") return user ? reply(o, {user: me(user)}) : fail(o, "سجّل دخول.", 401, {code: "login"});
      if (req.method === "GET" && p === "courses") return await courseList(env, o, user, isAdm);
      if (req.method === "GET" && p === "course") return await courseOne(env, o, user, isAdm, String(url.searchParams.get("c") || "").toUpperCase());
      if (req.method === "GET" && p === "lecture") return await lectureOne(env, o, user, isAdm, parseInt(url.searchParams.get("id")) || 0, ip, parseInt(url.searchParams.get("v")) || 0);
      if (req.method === "GET" && p === "video-token") return await videoRefresh(env, o, user, isAdm, parseInt(url.searchParams.get("id")) || 0, ip, parseInt(url.searchParams.get("v")) || 0);
      if (req.method === "POST" && p === "progress") return await lectureProgress(req, env, o, user, isAdm);
      if (req.method === "POST" && p === "mark") return await markAdd(req, env, o, user, isAdm);
      if (req.method === "POST" && p === "ticket") return await ticketAdd(req, env, o, user);
      if (req.method === "GET" && p === "tickets") return await ticketsMine(env, o, user);
      if (req.method === "POST" && p === "ask") return await askAssistant(req, env, o, user, isAdm);
      if (req.method === "POST" && p === "ask-feedback") return await askFeedback(req, env, o, user);
      if (req.method === "POST" && p === "mark-delete") return await markDelete(req, env, o, user);
      if (req.method === "GET" && p === "file") return await fileGet(env, o, user, isAdm, parseInt(url.searchParams.get("id")) || 0);
      return fail(o, "غير موجود.", 404);
    } catch (e) {
      if (e.message === "big") return fail(o, "الطلب كبير.", 413);
      if (e.message === "json") return fail(o, "طلب غلط.");
      console.error(e && e.stack || e);
      return fail(o, "صار خطأ عندنا، جرّب بعد شوي.", 500);
    }
  }
};
