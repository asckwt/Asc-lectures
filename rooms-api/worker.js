// غرف مراجعة الاختبارات: غرفة لكل مادة. وسيط صغير على Cloudflare Workers + قاعدة D1.
// الدخول بالاسم والعائلة + رقم (+965) (بدون كود تحقق): أول جهاز يستخدم الرقم يملكه، وأي محاولة من جهاز ثاني تنسجل كتنبيه للإدارة.
// ينرفع تلقائياً من GitHub (.github/workflows/deploy-rooms.yml) كل ما تغيّر شي بمجلد rooms-api/.
import {COURSES} from "./courses.js";

const ORIGINS = ["https://www.asckwt.com", "https://asckwt.com"];
const MAX_TEXT = 400, ONLINE_MS = 90000, TOUCH_MS = 30000, MIN_GAP_MS = 2000, PER_MIN = 15;
const REG_IP_HOUR = 6, ADMIN_FAILS_HOUR = 10;
// حساب "مشرف": الإدارة ترد منه من لوحة الإدارة، ورسائله kind='mod'. والطلاب ما يقدرون يسجلون بهالاسم أو ما يشبهه.
const MOD_NAME = "مشرف";
const RESERVED = /(مشرف|مشرفه|مشرفة|المشرف|الإدارة|الادارة|ادارة|إدارة|admin|moderator|mod\b|الطالب الأكاديمي|الطالب الاكاديمي)/i;
// المرفقات: صور (JPG/PNG/WebP) و PDF بس. تنخزّن بقاعدة D1 على قطع (بدون R2)، وتنحذف بعد FILE_KEEP_DAYS يوم.
const MAX_FILE = 4 * 1024 * 1024, PART = 600000, FILE_HOUR = 6, FILE_DAY = 15, FILE_DAY_ALL = 400, FILE_KEEP_DAYS = 21;

const cors = origin => ({"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Vary": "Origin", "Cache-Control": "no-store"});
const reply = (o, data, status = 200) => new Response(JSON.stringify(data), {status, headers: {"Content-Type": "application/json; charset=utf-8", ...cors(o)}});
const fail = (o, error, status = 400, extra = {}) => reply(o, {error, ...extra}, status);

const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const rnd = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, "0")).join("");
const ascii = s => String(s).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f‎‏‪-‮]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

const sniff = b => {
  const s = (a, z) => String.fromCharCode(...b.subarray(a, z));
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return "image/jpeg";
  if (b[0] === 0x89 && s(1, 4) === "PNG") return "image/png";
  if (b.length > 12 && s(0, 4) === "RIFF" && s(8, 12) === "WEBP") return "image/webp";
  if (s(0, 5) === "%PDF-") return "application/pdf";
  return "";
};
const toB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const parseAtt = r => ({...r, att: r.att ? JSON.parse(r.att) : null});
const fileB64 = async (env, id) => (await env.DB.prepare("SELECT d FROM fparts WHERE fid=? ORDER BY i").bind(id).all()).results.map(r => r.d).join("");

export const normPhone = s => {
  let d = ascii(s).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("965") && d.length === 11) d = d.slice(3);
  return /^[569]\d{7}$/.test(d) ? d : null;
};
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|net|org|me|ly|io|app|kw|co|info|xyz|link|gl|be|tv|cc)\b|t\.me|wa\.me|bit\.ly)/i;
const PHONE = /((\+|00)?965[\s-]?\d{8}|(?<![\d,.])\d{8}(?![\d]|[,.]\d))/;
// تنبيهات الغش: ما نمنع الرسالة، بس نعلّمها وتطلع للإدارة
export const flagOf = raw => {
  const t = ascii(raw);
  const list = t.match(/(^|\s)\d{1,2}\s*[-:.)]\s*[a-dA-D](?=\s|$|[,،])/g);
  if (list && list.length >= 3) return "answers-list";
  if (/(دز(وا|ّوا)?|ارسل(وا)?|ابي|ابغى|أبي|مين عنده|وين|عطوني|عطني)\s+(لي\s+|لنا\s+)?(الحل|الاجابات|الإجابات|اجابات|الجواب|الاجابة|الإجابة)/.test(t)) return "answers-ask";
  if (/(الاختبار|الإختبار|الكويز|الفاينل|الميد|exam|quiz)\s+(شغال|مفتوح|الحين|الان|الآن|started)/i.test(t) && /(جواب|اجابة|إجابة|حل|answer|سؤال\s*\d)/i.test(t)) return "live-exam";
  return "";
};

async function bump(env, key, limit) {
  const now = Date.now();
  const r = await env.DB.prepare("INSERT INTO counters(k,n,ts) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n").bind(key, now).first();
  if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM counters WHERE ts<?").bind(now - 3 * 86400000).run();
  return r.n <= limit;
}
const ev = (env, type, uid, room, info) => env.DB.prepare("INSERT INTO events(ts,type,uid,room,info) VALUES(?,?,?,?,?)").bind(Date.now(), type, uid ?? null, room ?? null, clean(info, 300)).run();

async function authUser(req, env) {
  const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!/^[0-9a-f]{48}$/.test(t)) return null;
  return env.DB.prepare("SELECT * FROM users WHERE token_hash=?").bind(await sha(t)).first();
}
async function isAdmin(req, env, ip) {
  const k = req.headers.get("X-Admin-Key") || "";
  if (!k) return false;
  const h = (await env.DB.prepare("SELECT v FROM settings WHERE k='admin_hash'").first())?.v;
  if (h && (await sha(k)) === h) return true;
  await failAdmin(env, ip);
  return false;
}
const MOD_PHONE = "mod"; // يوزر المشرف: رقمه "mod" (ما يمرّ على تسجيل الطلاب لأن normPhone يرفضه)
const isMod = u => !!u && /^mod(:\d+)?$/.test(u.phone); // "mod" = المشرف الرئيسي (مفتاح الإدارة)، و"mod:<id>" = مشرف من جدول mods
const MOD_LIKE = "mod%";
const failAdmin = async (env, ip) => bump(env, `adminfail:${(await sha(ip)).slice(0, 12)}:${Math.floor(Date.now() / 3600000)}`, ADMIN_FAILS_HOUR);
const adminBlocked = async (env, ip) => ((await env.DB.prepare("SELECT n FROM counters WHERE k=?").bind(`adminfail:${(await sha(ip)).slice(0, 12)}:${Math.floor(Date.now() / 3600000)}`).first())?.n || 0) > ADMIN_FAILS_HOUR;

async function readBody(req, max = 8000) {
  const t = await req.text();
  if (t.length > max) throw new Error("big");
  try { const b = JSON.parse(t || "{}"); return b && typeof b === "object" && !Array.isArray(b) ? b : {}; } catch { throw new Error("json"); }
}

// كم واحد أونلاين بكل مادة (يتحدث كل 15 ثانية بالأكثر، ويتخزن بذاكرة الـWorker)
let onlineCache = {ts: 0, data: {}};
async function onlineByRoom(env) {
  const now = Date.now();
  if (now - onlineCache.ts < 15000) return onlineCache.data;
  const rs = (await env.DB.prepare("SELECT room,COUNT(*) c FROM users WHERE last_seen>? AND room IS NOT NULL AND phone NOT LIKE ? GROUP BY room").bind(now - ONLINE_MS, MOD_LIKE).all()).results;
  onlineCache = {ts: now, data: Object.fromEntries(rs.map(r => [r.room, r.c]))};
  return onlineCache.data;
}

// صلاحيات المشرف من داخل الغرفة (يوزر المشرف بس): حذف رسالة، كتم، فك كتم، حظر
async function modAct(req, env, o) {
  const b = await readBody(req), now = Date.now(), id = parseInt(b.id), uid = parseInt(b.uid), a = String(b.a);
  const run = (sql, ...x) => env.DB.prepare(sql).bind(...x).run();
  if (uid) { const t = await env.DB.prepare("SELECT phone FROM users WHERE id=?").bind(uid).first(); if (!t || isMod(t)) return fail(o, "ما يصير."); }
  if (a === "del" && id) await run("UPDATE msgs SET deleted=1,del_ts=? WHERE id=?", now, id);
  else if (a === "pin" && id) {
    const m = await env.DB.prepare("SELECT room FROM msgs WHERE id=? AND deleted=0").bind(id).first();
    if (!m) return fail(o, "الرسالة مو موجودة.");
    await run("UPDATE msgs SET pin=0 WHERE room=? AND pin=1", m.room); await run("UPDATE msgs SET pin=1 WHERE id=?", id);
  }
  else if (a === "unpin") { const r = String(b.room || "").toUpperCase(); if (!COURSES.some(c => c[0] === r)) return fail(o, "كود المادة غلط."); await run("UPDATE msgs SET pin=0 WHERE room=? AND pin=1", r); }
  else if (a === "mute" && uid) await run("UPDATE users SET muted_until=? WHERE id=?", now + Math.min(Math.max(parseInt(b.mins) || 60, 1), 60 * 24) * 60000, uid);
  else if (a === "unmute" && uid) await run("UPDATE users SET muted_until=0 WHERE id=?", uid);
  else if (a === "ban" && uid) { await run("UPDATE users SET banned=1 WHERE id=?", uid); await run("UPDATE msgs SET deleted=1,del_ts=? WHERE uid=? AND deleted=0", now, uid); }
  else return fail(o, "أمر غير معروف.");
  return reply(o, {ok: true});
}

// ---------------------------------------------------------------- مسارات الطلاب
async function join(req, env, o, ip) {
  const b = await readBody(req);
  if (b.modkey !== undefined) { // دخول المشرف بمفتاح الإدارة (نفس مفتاح الداشبورد)، والتوكن ثابت من المفتاح فيشتغل على أكثر من جهاز
    if (await adminBlocked(env, ip)) return fail(o, "محاولات وايد، جرّب بعد ساعة.", 429);
    const h = (await env.DB.prepare("SELECT v FROM settings WHERE k='admin_hash'").first())?.v;
    const key = String(b.modkey).trim();
    let seed, phone = MOD_PHONE, uname = MOD_NAME;
    if (h && (await sha(key)) === h) seed = h; // المشرف الرئيسي: مفتاح الإدارة
    else {
      const ch = await sha(key.toUpperCase()), m = await env.DB.prepare("SELECT id,name FROM mods WHERE code_hash=? AND active=1").bind(ch).first();
      if (!m) { await failAdmin(env, ip); return fail(o, "المفتاح غلط.", 401); }
      seed = ch; phone = "mod:" + m.id; uname = "مشرف " + m.name;
    }
    const t = (await sha(seed + ":mod-token")).slice(0, 48), th = await sha(t), now = Date.now();
    let u = await env.DB.prepare("SELECT id FROM users WHERE phone=?").bind(phone).first();
    if (!u) { const r = await env.DB.prepare("INSERT INTO users(name,phone,token_hash,created,last_seen) VALUES(?,?,?,?,?)").bind(uname, phone, th, now, now).run(); u = {id: r.meta.last_row_id}; }
    else await env.DB.prepare("UPDATE users SET token_hash=?,name=?,banned=0,muted_until=0 WHERE id=?").bind(th, uname, u.id).run();
    return reply(o, {token: t, user: {id: u.id, name: uname, mod: true}});
  }
  const name = clean(b.name, 30), phone = normPhone(b.phone);
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length < 2 || parts.some(w => w.length < 2 || !/[A-Za-z؀-ۿ]/.test(w))) return fail(o, "اكتب اسمك واسم عائلتك (مثال: سعد العجمي).");
  if (RESERVED.test(name)) return fail(o, "هالاسم محجوز للإدارة، اكتب اسمك الحقيقي.", 400, {code: "reserved"});
  if (!phone) return fail(o, "اكتب الرقم صحيح، 8 أرقام بعد +965.");
  const ex = await env.DB.prepare("SELECT * FROM users WHERE phone=?").bind(phone).first();
  if (ex) {
    if (ex.banned) return fail(o, "هالحساب موقوف.", 403);
    const t = String(b.token || "");
    if (/^[0-9a-f]{48}$/.test(t) && ex.token_hash && (await sha(t)) === ex.token_hash) {
      if (name !== ex.name) await env.DB.prepare("UPDATE users SET name=? WHERE id=?").bind(name, ex.id).run();
      return reply(o, {token: t, user: {id: ex.id, name}});
    }
    if (!ex.token_hash) { // الإدارة صفّرت الرقم: أول جهاز يستلمه
      const nt = rnd();
      await env.DB.prepare("UPDATE users SET token_hash=?,name=? WHERE id=?").bind(await sha(nt), name, ex.id).run();
      return reply(o, {token: nt, user: {id: ex.id, name}});
    }
    await ev(env, "takeover", ex.id, null, `محاولة دخول برقم مسجّل بجهاز ثاني، الاسم المكتوب: ${name}`);
    return fail(o, "هالرقم مسجّل بجهاز ثاني. إذا هذا رقمك وغيّرت جهازك، راسلنا واتساب ونفعّله لك.", 409, {code: "taken"});
  }
  if (!(await bump(env, `reg:${(await sha(ip)).slice(0, 12)}:${Math.floor(Date.now() / 3600000)}`, REG_IP_HOUR))) return fail(o, "تسجيلات وايد من نفس الشبكة، جرّب بعد شوي.", 429);
  const t = rnd(), now = Date.now();
  const r = await env.DB.prepare("INSERT INTO users(name,phone,token_hash,created,last_seen) VALUES(?,?,?,?,?)").bind(name, phone, await sha(t), now, now).run();
  return reply(o, {token: t, user: {id: r.meta.last_row_id, name}});
}

async function poll(env, o, user, room, url) {
  const after = Math.max(0, parseInt(url.searchParams.get("after")) || 0), dt = Math.max(0, parseInt(url.searchParams.get("dt")) || 0), now = Date.now();
  if (now - user.last_seen > TOUCH_MS || user.room !== room) await env.DB.prepare("UPDATE users SET last_seen=?,room=? WHERE id=?").bind(now, room, user.id).run();
  const rows = after
    ? (await env.DB.prepare("SELECT id,uid,name,text,ts,kind,att,reply FROM msgs WHERE room=? AND id>? AND deleted=0 ORDER BY id LIMIT 100").bind(room, after).all()).results
    : (await env.DB.prepare("SELECT id,uid,name,text,ts,kind,att,reply FROM msgs WHERE room=? AND deleted=0 ORDER BY id DESC LIMIT 60").bind(room).all()).results.reverse();
  const dels = dt ? (await env.DB.prepare("SELECT id FROM msgs WHERE room=? AND deleted>0 AND del_ts>?").bind(room, dt).all()).results.map(r => r.id) : [];
  const online = (await env.DB.prepare("SELECT COUNT(*) n FROM users WHERE room=? AND last_seen>? AND phone NOT LIKE ?").bind(room, now - ONLINE_MS, MOD_LIKE).first()).n;
  const mod = isMod(user);
  const rids = [...new Set(rows.map(r => r.reply).filter(Boolean))];
  const quotes = {};
  if (rids.length) for (const q of (await env.DB.prepare(`SELECT id,name,text,att FROM msgs WHERE room=? AND deleted=0 AND id IN (${rids.map(() => "?").join(",")})`).bind(room, ...rids).all()).results) quotes[q.id] = {id: q.id, name: q.name, text: (q.text || (q.att ? "📎 مرفق" : "")).slice(0, 90)};
  const pinned = (await env.DB.prepare("SELECT id,name,text,att FROM msgs WHERE room=? AND pin=1 AND deleted=0 LIMIT 1").bind(room).first());
  return reply(o, {msgs: rows.map(r => ({id: r.id, name: r.name, text: r.text, ts: r.ts, kind: r.kind, att: r.att ? JSON.parse(r.att) : null, mine: r.uid === user.id, ...(r.reply && quotes[r.reply] ? {rp: quotes[r.reply]} : {}), ...(mod && r.kind === "user" ? {uid: r.uid} : {})})), dels, online, now,
    pinned: pinned ? {id: pinned.id, name: pinned.name, text: (pinned.text || "📎 مرفق").slice(0, 300)} : null});
}

// فحوصات مشتركة لنص الرسالة أو تعليق المرفق. ترجع Response عند الرفض أو null.
async function guard(env, o, user, room, text, now, optional) {
  if (isMod(user)) return text || optional ? null : fail(o, "اكتب رسالة.");
  if (user.muted_until > now) return fail(o, "انكتمت مؤقتاً من الإدارة، ترجع تكتب بعد شوي.", 403, {code: "muted"});
  if (!text && !optional) return fail(o, "اكتب رسالة.");
  if (text.length > MAX_TEXT) return fail(o, `الرسالة طويلة (الحد ${MAX_TEXT} حرف).`);
  if (LINK.test(text)) { await ev(env, "blocked-link", user.id, room, text); return fail(o, "الروابط ممنوعة بالغرفة.", 422, {code: "link"}); }
  if (PHONE.test(ascii(text))) { await ev(env, "blocked-phone", user.id, room, "رقم تلفون"); return fail(o, "ممنوع نشر أرقام التلفون.", 422, {code: "phone"}); }
  const last = await env.DB.prepare("SELECT text,ts FROM msgs WHERE uid=? ORDER BY id DESC LIMIT 1").bind(user.id).first();
  if (last && now - last.ts < MIN_GAP_MS) return fail(o, "شوي شوي، انتظر ثانيتين.", 429);
  if (text && last && last.text === text && now - last.ts < 60000) return fail(o, "نفس الرسالة توّك كاتبها.", 429);
  const n = (await env.DB.prepare("SELECT COUNT(*) n FROM msgs WHERE uid=? AND ts>?").bind(user.id, now - 60000).first()).n;
  if (n >= PER_MIN) return fail(o, "رسائل وايد بالدقيقة، هدّي شوي.", 429);
  return null;
}
async function addMsg(env, ctx, o, user, room, text, att, replyTo = 0) {
  const now = Date.now(), mod = isMod(user), flag = mod ? "" : flagOf(text);
  const r = await env.DB.prepare("INSERT INTO msgs(room,uid,name,text,ts,flag,att,kind,reply) VALUES(?,?,?,?,?,?,?,?,?)").bind(room, user.id, user.name, text, now, flag, att ? JSON.stringify(att) : "", mod ? "mod" : "user", replyTo).run();
  const id = r.meta.last_row_id;
  if (att) await env.DB.prepare("UPDATE files SET mid=? WHERE id=?").bind(id, att.id).run();
  if (flag) { await env.DB.prepare("UPDATE users SET flags=flags+1 WHERE id=?").bind(user.id).run(); await ev(env, "flag", user.id, room, `${flag} #${id}`); }
  return id;
}
async function send(req, env, ctx, o, user, room) {
  const b = await readBody(req), now = Date.now();
  const text = clean(b.text, MAX_TEXT + 1);
  const bad = await guard(env, o, user, room, text, now, false);
  if (bad) return bad;
  let rid = parseInt(b.reply) || 0;
  if (rid && !(await env.DB.prepare("SELECT 1 x FROM msgs WHERE id=? AND room=? AND deleted=0").bind(rid, room).first())) rid = 0;
  return reply(o, {id: await addMsg(env, ctx, o, user, room, text, null, rid)});
}

async function upload(req, env, ctx, o, user, room, url) {
  const now = Date.now();
  if (user.muted_until > now) return fail(o, "انكتمت مؤقتاً من الإدارة، ترجع تكتب بعد شوي.", 403, {code: "muted"});
  if (parseInt(req.headers.get("Content-Length") || "0") > MAX_FILE + 2000) return fail(o, "الملف كبير، الحد 4 ميجا.", 413);
  const buf = new Uint8Array(await req.arrayBuffer());
  if (!buf.length) return fail(o, "الملف فاضي.");
  if (buf.length > MAX_FILE) return fail(o, "الملف كبير، الحد 4 ميجا.", 413);
  const mime = sniff(buf);
  if (!mime) return fail(o, "المسموح صور (JPG أو PNG أو WebP) وملفات PDF بس.", 415);
  const cap = clean(url.searchParams.get("cap"), MAX_TEXT + 1);
  const bad = await guard(env, o, user, room, cap, now, true);
  if (bad) return bad;
  const hour = Math.floor(now / 3600000), day = new Date(now).toISOString().slice(0, 10);
  if (!(await bump(env, `up:u${user.id}:${hour}`, FILE_HOUR)) || !(await bump(env, `up:d${user.id}:${day}`, FILE_DAY))) return fail(o, "رفعت مرفقات وايد، جرّب بعد شوي.", 429);
  if (!(await bump(env, `up:all:${day}`, FILE_DAY_ALL))) return fail(o, "وصلنا الحد اليومي للمرفقات، يرجع باجر.", 429);
  const isPdf = mime === "application/pdf", t = isPdf ? "pdf" : "img";
  let name = clean(url.searchParams.get("name"), 60).replace(/[\\/:*?"<>|]/g, "_");
  if (!name) name = isPdf ? "ملف.pdf" : "صورة";
  const id = rnd().slice(0, 24), data = toB64(buf), parts = Math.ceil(data.length / PART);
  await env.DB.prepare("INSERT INTO files(id,mid,uid,room,mime,name,size,parts,ts) VALUES(?,0,?,?,?,?,?,?,?)").bind(id, user.id, room, mime, name, buf.length, parts, now).run();
  for (let i = 0; i < parts; i++) await env.DB.prepare("INSERT INTO fparts(fid,i,d) VALUES(?,?,?)").bind(id, i, data.slice(i * PART, (i + 1) * PART)).run();
  if (Math.random() < 0.05) {
    const old = now - FILE_KEEP_DAYS * 86400000;
    await env.DB.prepare("DELETE FROM fparts WHERE fid IN (SELECT id FROM files WHERE ts<?)").bind(old).run();
    await env.DB.prepare("DELETE FROM files WHERE ts<?").bind(old).run();
  }
  const mid = await addMsg(env, ctx, o, user, room, cap, {id, t, m: mime, n: name, s: buf.length});
  return reply(o, {id: mid, file: id});
}

async function getFile(env, o, id, isAdm) {
  if (!/^[0-9a-f]{24}$/.test(id)) return fail(o, "مو موجود.", 404);
  const f = await env.DB.prepare("SELECT f.mime,f.name,m.deleted FROM files f LEFT JOIN msgs m ON m.id=f.mid WHERE f.id=?").bind(id).first();
  if (!f || (f.deleted && !isAdm)) return fail(o, "الملف مو موجود أو انحذف.", 404);
  const bytes = fromB64(await fileB64(env, id));
  return new Response(bytes, {headers: {...cors(o), "Cache-Control": "private, max-age=3600", "Content-Type": f.mime, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Disposition": `${f.mime === "application/pdf" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.name)}`}});
}

async function report(req, env, o, user) {
  const b = await readBody(req), mid = parseInt(b.mid);
  const m = mid ? await env.DB.prepare("SELECT id,uid,room FROM msgs WHERE id=?").bind(mid).first() : null;
  if (!m || m.uid === user.id) return fail(o, "ما أقدر أبلّغ عن هالرسالة.");
  await env.DB.prepare("INSERT OR IGNORE INTO reports(mid,uid,ts,reason) VALUES(?,?,?,?)").bind(mid, user.id, Date.now(), clean(b.reason, 100)).run();
  const n = (await env.DB.prepare("SELECT COUNT(*) n FROM reports WHERE mid=? AND status='open'").bind(mid).first()).n;
  if (n >= 3) await env.DB.prepare("UPDATE msgs SET flag=CASE WHEN flag='' THEN 'reported' ELSE flag END WHERE id=?").bind(mid).run();
  return reply(o, {ok: true});
}

// ---------------------------------------------------------------- الإدارة
async function admin(req, env, o, url, ip) {
  if (await adminBlocked(env, ip)) return fail(o, "محاولات وايد، جرّب بعد ساعة.", 429);
  if (!(await isAdmin(req, env, ip))) return fail(o, "مفتاح الإدارة غلط.", 401);
  const now = Date.now(), p = url.pathname, day = now - 86400000;
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const af = p.match(/^\/admin\/file\/([0-9a-f]{24})$/);
  if (af) return await getFile(env, o, af[1], true);
  if (p === "/admin/stats") {
    const [users, act24, online, m24, mAll, rooms, onl, hourly, flagged, reports, events, reg7] = await Promise.all([
      q("SELECT COUNT(*) n FROM users WHERE phone NOT LIKE ?", MOD_LIKE).first(), q("SELECT COUNT(*) n FROM users WHERE last_seen>? AND phone NOT LIKE ?", day, MOD_LIKE).first(), q("SELECT COUNT(*) n FROM users WHERE last_seen>? AND phone NOT LIKE ?", now - ONLINE_MS, MOD_LIKE).first(),
      q("SELECT COUNT(*) n FROM msgs WHERE ts>? AND kind='user'", day).first(), q("SELECT COUNT(*) n FROM msgs WHERE kind='user'").first(),
      q("SELECT room,COUNT(*) c,COUNT(DISTINCT uid) u FROM msgs WHERE ts>? AND kind='user' GROUP BY room ORDER BY c DESC LIMIT 20", day).all(),
      q("SELECT room,COUNT(*) c FROM users WHERE last_seen>? AND room IS NOT NULL AND phone NOT LIKE ? GROUP BY room", now - ONLINE_MS, MOD_LIKE).all(),
      q("SELECT ts/3600000 h,COUNT(*) c FROM msgs WHERE ts>? AND kind='user' GROUP BY h", now - 24 * 3600000).all(),
      q("SELECT COUNT(*) n FROM msgs WHERE flag!='' AND deleted=0").first(), q("SELECT COUNT(DISTINCT mid) n FROM reports WHERE status='open'").first(), q("SELECT COUNT(*) n FROM events WHERE status='open' AND type='takeover'").first(),
      q("SELECT COUNT(*) n FROM users WHERE created>? AND phone NOT LIKE ?", now - 7 * 86400000, MOD_LIKE).first()]);
    return reply(o, {now, users: users.n, new7: reg7.n, active24: act24.n, online: online.n, msgs24: m24.n, msgsAll: mAll.n, rooms: rooms.results, onlineRooms: onl.results, hourly: hourly.results, openFlags: flagged.n, openReports: reports.n, openTakeovers: events.n});
  }
  if (p === "/admin/alerts") {
    const flagged = (await q("SELECT m.id,m.room,m.uid,m.name,m.text,m.att,m.ts,m.flag,u.phone,u.flags,u.banned,u.muted_until FROM msgs m LEFT JOIN users u ON u.id=m.uid WHERE m.flag!='' AND m.deleted=0 ORDER BY m.id DESC LIMIT 60").all()).results;
    const reports = (await q("SELECT r.mid,COUNT(*) n,MAX(r.reason) reason,m.room,m.uid,m.name,m.text,m.att,m.ts,u.phone FROM reports r JOIN msgs m ON m.id=r.mid LEFT JOIN users u ON u.id=m.uid WHERE r.status='open' AND m.deleted=0 GROUP BY r.mid ORDER BY n DESC LIMIT 40").all()).results;
    const events = (await q("SELECT e.id,e.ts,e.type,e.uid,e.room,e.info,u.name,u.phone FROM events e LEFT JOIN users u ON u.id=e.uid WHERE e.status='open' AND e.type IN ('takeover') ORDER BY e.id DESC LIMIT 40").all()).results;
    return reply(o, {flagged: flagged.map(parseAtt), reports: reports.map(parseAtt), events});
  }
  if (p === "/admin/feed") {
    const room = String(url.searchParams.get("room") || "").toUpperCase();
    const after = Math.max(0, parseInt(url.searchParams.get("after")) || 0);
    const rows = room
      ? (after ? (await q("SELECT m.id,m.room,m.uid,m.name,m.text,m.att,m.ts,m.kind,m.flag,m.deleted,u.phone FROM msgs m LEFT JOIN users u ON u.id=m.uid WHERE m.room=? AND m.id>? ORDER BY m.id LIMIT 200", room, after).all()).results
        : (await q("SELECT m.id,m.room,m.uid,m.name,m.text,m.att,m.ts,m.kind,m.flag,m.deleted,u.phone FROM msgs m LEFT JOIN users u ON u.id=m.uid WHERE m.room=? ORDER BY m.id DESC LIMIT 80", room).all()).results.reverse())
      : (await q("SELECT m.id,m.room,m.uid,m.name,m.text,m.att,m.ts,m.kind,m.flag,m.deleted,u.phone FROM msgs m LEFT JOIN users u ON u.id=m.uid ORDER BY m.id DESC LIMIT 80").all()).results.reverse();
    return reply(o, {msgs: rows.map(parseAtt)});
  }
  if (p === "/admin/mods") {
    const rows = (await q("SELECT m.id,m.name,m.created,m.active,u.last_seen FROM mods m LEFT JOIN users u ON u.phone='mod:'||m.id ORDER BY m.id DESC").all()).results;
    return reply(o, {mods: rows});
  }
  if (p === "/admin/users") {
    const s = clean(url.searchParams.get("q"), 30), like = `%${s}%`;
    const rows = (await (s ? q("SELECT id,name,phone,created,last_seen,room,muted_until,banned,flags,token_hash IS NULL AS free FROM users WHERE phone NOT LIKE 'mod%' AND (name LIKE ? OR phone LIKE ?) ORDER BY last_seen DESC LIMIT 50", like, like) : q("SELECT id,name,phone,created,last_seen,room,muted_until,banned,flags,token_hash IS NULL AS free FROM users WHERE phone NOT LIKE 'mod%' ORDER BY last_seen DESC LIMIT 50")).all()).results;
    return reply(o, {users: rows});
  }
  if (p === "/admin/act" && req.method === "POST") {
    const b = await readBody(req), id = parseInt(b.id), uid = parseInt(b.uid), a = String(b.a);
    const run = s => s.run();
    if (a === "del" && id) await run(q("UPDATE msgs SET deleted=1,del_ts=? WHERE id=?", now, id));
    else if (a === "restore" && id) await run(q("UPDATE msgs SET deleted=0,del_ts=? WHERE id=?", now, id));
    else if (a === "ok" && id) { await run(q("UPDATE msgs SET flag='' WHERE id=?", id)); await run(q("UPDATE reports SET status='closed' WHERE mid=?", id)); }
    else if (a === "ok-event" && id) await run(q("UPDATE events SET status='closed' WHERE id=?", id));
    else if (a === "mute" && uid) await run(q("UPDATE users SET muted_until=? WHERE id=?", now + Math.min(Math.max(parseInt(b.mins) || 60, 1), 60 * 24 * 30) * 60000, uid));
    else if (a === "unmute" && uid) await run(q("UPDATE users SET muted_until=0 WHERE id=?", uid));
    else if (a === "ban" && uid) { await run(q("UPDATE users SET banned=1 WHERE id=?", uid)); await run(q("UPDATE msgs SET deleted=1,del_ts=? WHERE uid=? AND deleted=0", now, uid)); }
    else if (a === "unban" && uid) await run(q("UPDATE users SET banned=0 WHERE id=?", uid));
    else if (a === "reset" && uid) await run(q("UPDATE users SET token_hash=NULL WHERE id=?", uid));
    else if (a === "say") {
      const room = String(b.room || "").toUpperCase(), text = clean(b.text, 600);
      if (!COURSES.some(c => c[0] === room)) return fail(o, "اكتب كود المادة صح.");
      if (!text) return fail(o, "اكتب الرسالة.");
      const r = await run(q("INSERT INTO msgs(room,uid,name,text,ts,kind) VALUES(?,0,?,?,?,'mod')", room, MOD_NAME, text, now));
      return reply(o, {ok: true, id: r.meta.last_row_id});
    }
    else if (a === "purge" && uid) await run(q("UPDATE msgs SET deleted=1,del_ts=? WHERE uid=? AND deleted=0", now, uid));
    else if (a === "mod-add") {
      const mname = clean(b.name, 20);
      if (mname.length < 2) return fail(o, "اكتب اسم المشرف (حرفين أو أكثر).");
      if ((await q("SELECT COUNT(*) n FROM mods WHERE active=1").first()).n >= 30) return fail(o, "وصلت الحد (30 مشرف).");
      const AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", code = [...crypto.getRandomValues(new Uint8Array(10))].map(x => AL[x % AL.length]).join("");
      const r = await run(q("INSERT INTO mods(name,code_hash,created) VALUES(?,?,?)", mname, await sha(code), now));
      return reply(o, {ok: true, id: r.meta.last_row_id, code});
    }
    else if (a === "mod-del" && id) {
      await run(q("UPDATE mods SET active=0 WHERE id=?", id));
      await run(q("UPDATE users SET token_hash=NULL WHERE phone=?", "mod:" + id));
    }
    else return fail(o, "أمر غير معروف.");
    return reply(o, {ok: true});
  }
  return fail(o, "مو موجود.", 404);
}

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get("Origin") || "";
    const allowed = ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    const o = allowed ? origin : ORIGINS[0];
    if (req.method === "OPTIONS") return new Response(null, {status: 204, headers: cors(o)});
    if (!allowed) return fail(o, "غير مسموح.", 403);
    const url = new URL(req.url), ip = req.headers.get("CF-Connecting-IP") || "x";
    try {
      if (url.pathname === "/health") return reply(o, {ok: true});
      if (url.pathname.startsWith("/admin/")) return await admin(req, env, o, url, ip);
      if (url.pathname === "/join" && req.method === "POST") return await join(req, env, o, ip);
      const user = await authUser(req, env);
      if (!user) return fail(o, "سجّل دخولك أول.", 401, {code: "auth"});
      if (user.banned) return fail(o, "هالحساب موقوف.", 403, {code: "banned"});
      if (url.pathname === "/me") return reply(o, {user: {id: user.id, name: user.name, ...(isMod(user) ? {mod: true} : {})}});
      if (url.pathname === "/rooms/online") return reply(o, {rooms: await onlineByRoom(env), now: Date.now()});
      if (url.pathname === "/mod/act" && req.method === "POST") return isMod(user) ? await modAct(req, env, o) : fail(o, "مو مسموح.", 403);
      if (url.pathname === "/report" && req.method === "POST") return await report(req, env, o, user);
      const fm = url.pathname.match(/^\/f\/([0-9a-f]{24})$/);
      if (fm && req.method === "GET") return await getFile(env, o, fm[1], false);
      const um = url.pathname.match(/^\/r\/([A-Z0-9-]{2,12})\/upload$/);
      if (um && req.method === "POST") {
        if (!COURSES.some(c => c[0] === um[1])) return fail(o, "هالغرفة مو موجودة.", 404);
        return await upload(req, env, ctx, o, user, um[1], url);
      }
      const m = url.pathname.match(/^\/r\/([A-Z0-9-]{2,12})\/msgs$/);
      if (m) {
        if (!COURSES.some(c => c[0] === m[1])) return fail(o, "هالغرفة مو موجودة.", 404);
        return req.method === "POST" ? await send(req, env, ctx, o, user, m[1]) : await poll(env, o, user, m[1], url);
      }
      return fail(o, "مو موجود.", 404);
    } catch (e) {
      if (e && (e.message === "big" || e.message === "json")) return fail(o, "طلب غير صالح.");
      console.error(e);
      return fail(o, "صار خطأ عندنا، جرّب بعدين.", 500);
    }
  },
};
