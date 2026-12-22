// اشتراكات المواد: حسابات (إيميل + كود)، مواد ومحاضرات، أول محاضرة مجانية، واشتراك لكل مادة.
// Worker على Cloudflare + قاعدة D1 (asc-courses). يقدّم الصفحات من مجلد public/ ويجاوب /api/*.
// المرحلة 1: كل المواد مخفية (active=0) لين تتفعّل من لوحة الإدارة، والمختبرون (tester) بس يشوفونها.
// الإيميل: لو RESEND_API_KEY موجود يرسل، وإلا لو MAIL_MODE=test يرجّع الكود بالرد (للتجربة بس)، وإلا يفشل بأمان.

const ORIGINS = ["https://www.asckwt.com", "https://asckwt.com"];
const CODE_MIN = 10, CODE_TRIES = 5, MAX_SESSIONS = 2, SESSION_DAYS = 60;
const START_EMAIL_HOUR = 5, START_IP_HOUR = 20, ADMIN_FAILS_HOUR = 10;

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
const pubCourse = c => ({code: c.code, title: c.title, spec: c.spec, price: money(c.price_fils), priceFils: c.price_fils, active: !!c.active, finalAt: c.final_at, accessUntil: c.access_until, blurb: c.blurb});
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
  const row = await env.DB.prepare("SELECT * FROM codes WHERE email=?").bind(email).first(), now = Date.now();
  if (!row || row.exp < now) return fail(o, "الكود انتهى. اطلب كود جديد.", 410, {code: "expired"});
  if (row.tries >= CODE_TRIES) return fail(o, "محاولات وايد. اطلب كود جديد.", 429, {code: "tries"});
  if ((await sha(email + ":" + code)) !== row.h) {
    await env.DB.prepare("UPDATE codes SET tries=tries+1 WHERE email=?").bind(email).run();
    return fail(o, "الكود غلط.", 401, {code: "wrong"});
  }
  await env.DB.prepare("DELETE FROM codes WHERE email=?").bind(email).run();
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
  const subs = user ? new Set((await env.DB.prepare("SELECT course FROM subs WHERE uid=? AND ends>?").bind(user.id, Date.now()).all()).results.map(r => r.course)) : new Set();
  return reply(o, {courses: rows.map(c => ({...pubCourse(c), subscribed: subs.has(c.code)}))});
}
async function courseOne(env, o, user, admin, code) {
  const c = await visible(env, user, admin, code);
  if (!c) return fail(o, "المادة مو موجودة.", 404);
  const lec = (await env.DB.prepare("SELECT id,n,title,minutes,free,files_note FROM lectures WHERE course=? ORDER BY n").bind(code).all()).results;
  const sub = user ? await activeSub(env, user.id, code) : null;
  return reply(o, {course: pubCourse(c), pay: payInfo(env), subscribed: !!sub, subEnds: sub ? sub.ends : 0,
    lectures: lec.map(l => ({id: l.id, n: l.n, title: l.title, minutes: l.minutes, free: !!l.free, filesNote: l.files_note, locked: !l.free && !sub}))});
}
async function lectureOne(env, o, user, admin, id) {
  const l = await env.DB.prepare("SELECT * FROM lectures WHERE id=?").bind(id).first();
  if (!l) return fail(o, "المحاضرة مو موجودة.", 404);
  const c = await visible(env, user, admin, l.course);
  if (!c) return fail(o, "المحاضرة مو موجودة.", 404);
  if (!l.free) {
    if (!user && !admin) return fail(o, "سجّل دخول أول.", 401, {code: "login"});
    if (!admin && !(await activeSub(env, user.id, l.course))) return fail(o, "هالمحاضرة للمشتركين بالمادة.", 403, {code: "subscribe", course: l.course});
  } else if (!user && !admin) return fail(o, "سجّل دخول عشان تشوف المحاضرة المجانية.", 401, {code: "login"});
  if (user) await env.DB.prepare("UPDATE users SET last_seen=? WHERE id=?").bind(Date.now(), user.id).run();
  // المرحلة 1: بدون فيديو حقيقي. المرحلة 3 تصدر هنا رابط Stream موقّع ومؤقت.
  return reply(o, {lecture: {id: l.id, n: l.n, course: l.course, title: l.title, minutes: l.minutes, free: !!l.free, filesNote: l.files_note}, video: {ready: !!l.video_ref}});
}


// ---------------------------------------------------------------- الدفع (MyFatoorah)
// MYFATOORAH_TOKEN سر يحطه صاحب الموقع بنفسه. MYFATOORAH_API_URL ما نحطه = سيرفر التجربة (apitest) ولا أحد يدفع فلوس حقيقية.
// للتشغيل الحقيقي: MYFATOORAH_API_URL=https://api.myfatoorah.com + مفتاح حقيقي. الاشتراك يتفعّل فقط بعد ما نسأل ماي فاتورة مباشرة ونتأكد إن الفاتورة Paid وبنفس المبلغ.
const payApi = env => String(env.MYFATOORAH_API_URL || "https://apitest.myfatoorah.com").replace(/\/$/, "");
const payTest = env => /apitest|apidemo|demo\./.test(payApi(env));
const payInfo = env => ({enabled: !!env.MYFATOORAH_TOKEN, test: payTest(env)});
async function mf(env, path, body) {
  const r = await fetch(payApi(env) + path, {method: "POST", headers: {"Authorization": "Bearer " + env.MYFATOORAH_TOKEN, "Content-Type": "application/json"}, body: JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.IsSuccess === false || !j.Data) { console.error("mf", path, r.status, JSON.stringify(j).slice(0, 300)); throw new Error("pay"); }
  return j.Data;
}
async function payStart(req, env, o, user, ip, origin) {
  if (!user) return fail(o, "سجّل دخول أول.", 401, {code: "login"});
  if (!env.MYFATOORAH_TOKEN) return fail(o, "الدفع مو مفعّل للحين.", 503);
  const b = await readBody(req), code = String(b.course || "").toUpperCase();
  const c = await visible(env, user, false, code);
  if (!c) return fail(o, "المادة غير متاحة.", 404);
  if (await activeSub(env, user.id, code)) return fail(o, "أنت مشترك بهالمادة.", 409);
  const ends = Date.parse(c.access_until + "T23:59:59+03:00");
  if (!(c.price_fils > 0) || !(ends > Date.now())) return fail(o, "سعر المادة أو مدتها ما انحددت للحين.", 409);
  if (!(await bump(env, `pay:${user.id}:${hour()}`, 10))) return fail(o, "محاولات دفع وايد، جرّب بعد شوي.", 429);
  let d;
  try {
    d = await mf(env, "/v2/SendPayment", {NotificationOption: "LNK", InvoiceValue: c.price_fils / 1000, DisplayCurrencyIso: "KWD", CustomerName: `${user.first} ${user.last}`, CustomerEmail: user.email, MobileCountryCode: "+965", CustomerMobile: user.phone,
      CustomerReference: `${user.id}-${code}`, UserDefinedField: `${user.id}:${code}`, Language: "ar", CallBackUrl: origin + "/api/pay/return", ErrorUrl: origin + "/api/pay/return"});
  } catch { return fail(o, "ما قدرنا نفتح صفحة الدفع، جرّب بعد شوي.", 502); }
  await env.DB.prepare("INSERT INTO payments(uid,course,amount_fils,invoice_id,test,created) VALUES(?,?,?,?,?,?)").bind(user.id, code, c.price_fils, String(d.InvoiceId), payTest(env) ? 1 : 0, Date.now()).run();
  return reply(o, {url: d.InvoiceURL});
}
// المتصفح يرجع هنا من ماي فاتورة. ما نثق بأي شي بالرابط إلا رقم العملية، ونتحقق منها من ماي فاتورة مباشرة.
async function payReturn(env, url) {
  const pid = clean(url.searchParams.get("paymentId") || url.searchParams.get("Id"), 60);
  const go = (course, ok) => new Response(null, {status: 302, headers: {"Location": `${url.origin}/?pay=${ok ? "ok" : "failed"}#/c/${course || ""}`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex"}});
  if (!pid || !env.MYFATOORAH_TOKEN) return go("", false);
  let d;
  try { d = await mf(env, "/v2/GetPaymentStatus", {Key: pid, KeyType: "PaymentId"}); } catch { return go("", false); }
  const p = await env.DB.prepare("SELECT * FROM payments WHERE invoice_id=?").bind(String(d.InvoiceId)).first();
  if (!p) return go("", false);
  if (p.status === "paid") return go(p.course, true);
  const paid = d.InvoiceStatus === "Paid" && Number(d.InvoiceValue) + 0.0005 >= p.amount_fils / 1000;
  if (!paid) {
    if (d.InvoiceStatus === "Paid") await ev(env, "pay-underpaid", p.uid, `${p.course} مدفوع ${d.InvoiceValue} والمطلوب ${p.amount_fils / 1000}، payment ${pid}`);
    const st = d.InvoiceStatus === "Paid" ? "underpaid" : clean(d.InvoiceStatus || "failed", 20).toLowerCase();
    if (st !== "pending") await env.DB.prepare("UPDATE payments SET status=?,payment_id=? WHERE id=?").bind(st, pid, p.id).run();
    return go(p.course, false);
  }
  const c = await env.DB.prepare("SELECT access_until FROM courses WHERE code=?").bind(p.course).first();
  const ends = Date.parse((c?.access_until || "") + "T23:59:59+03:00"), now = Date.now();
  if (!(ends > now)) { await ev(env, "pay-no-end", p.uid, `${p.course} دفع مؤكد بدون تاريخ انتهاء، payment ${pid}`); return go(p.course, false); }
  await env.DB.prepare("INSERT INTO subs(uid,course,starts,ends,src,ref,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(uid,course) DO UPDATE SET ends=MAX(subs.ends,excluded.ends),src=excluded.src,ref=excluded.ref").bind(p.uid, p.course, now, ends, p.test ? "test-pay" : "myfatoorah", pid, now).run();
  await env.DB.prepare("UPDATE payments SET status='paid',payment_id=?,paid_at=? WHERE id=?").bind(pid, now, p.id).run();
  await ev(env, "paid", p.uid, `${p.course} ${p.amount_fils / 1000} KWD${p.test ? " (تجربة)" : ""}`);
  return go(p.course, true);
}

// ---------------------------------------------------------------- الإدارة
async function admin(req, env, o, url) {
  const p = url.pathname.replace("/api/admin/", "");
  if (req.method === "GET" && p === "overview") {
    const q = async s => (await env.DB.prepare(s).first()).n;
    return reply(o, {users: await q("SELECT COUNT(*) n FROM users"), subs: await q(`SELECT COUNT(*) n FROM subs WHERE ends>${Date.now()}`), courses: (await env.DB.prepare("SELECT c.*,(SELECT COUNT(*) FROM lectures l WHERE l.course=c.code) lectures,(SELECT COUNT(*) FROM subs s WHERE s.course=c.code AND s.ends>?) subs FROM courses c ORDER BY sort,code").bind(Date.now()).all()).results.map(c => ({...pubCourse(c), lectures: c.lectures, subs: c.subs}))});
  }
  if (req.method === "GET" && p === "lectures") {
    const code = String(url.searchParams.get("course") || "").toUpperCase();
    return reply(o, {lectures: (await env.DB.prepare("SELECT id,n,title,minutes,free,video_ref,files_note FROM lectures WHERE course=? ORDER BY n").bind(code).all()).results});
  }
  if (req.method === "GET" && p === "users") {
    const s = `%${clean(url.searchParams.get("q"), 40).toLowerCase()}%`;
    const rows = (await env.DB.prepare("SELECT id,email,first,last,phone,created,tester,banned FROM users WHERE lower(email) LIKE ? OR lower(first||' '||last) LIKE ? OR phone LIKE ? ORDER BY id DESC LIMIT 50").bind(s, s, s).all()).results;
    return reply(o, {users: rows});
  }
  if (req.method !== "POST") return fail(o, "غير موجود.", 404);
  const b = await readBody(req, 20000);
  if (p === "course") {
    const code = clean(b.code, 12).toUpperCase();
    if (!/^[A-Z0-9]{3,12}$/.test(code)) return fail(o, "كود المادة غلط.");
    const title = clean(b.title, 80), price = Math.round(parseFloat(b.price) * 1000);
    if (!title || !(price >= 0 && price <= 500000)) return fail(o, "العنوان أو السعر غلط.");
    await env.DB.prepare("INSERT INTO courses(code,title,spec,price_fils,active,sort,final_at,access_until,blurb) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET title=excluded.title,spec=excluded.spec,price_fils=excluded.price_fils,active=excluded.active,sort=excluded.sort,final_at=excluded.final_at,access_until=excluded.access_until,blurb=excluded.blurb")
      .bind(code, title, clean(b.spec, 40), price, b.active ? 1 : 0, parseInt(b.sort) || 0, clean(b.finalAt, 40), clean(b.accessUntil, 10), clean(b.blurb, 300)).run();
    return reply(o, {ok: true});
  }
  if (p === "lecture") {
    const course = clean(b.course, 12).toUpperCase(), n = parseInt(b.n), title = clean(b.title, 120);
    if (!(await env.DB.prepare("SELECT 1 x FROM courses WHERE code=?").bind(course).first()) || !(n >= 1 && n <= 99) || !title) return fail(o, "بيانات المحاضرة ناقصة.");
    await env.DB.prepare("INSERT INTO lectures(course,n,title,minutes,free,video_ref,files_note) VALUES(?,?,?,?,?,?,?) ON CONFLICT(course,n) DO UPDATE SET title=excluded.title,minutes=excluded.minutes,free=excluded.free,video_ref=excluded.video_ref,files_note=excluded.files_note")
      .bind(course, n, title, Math.max(0, parseInt(b.minutes) || 0), b.free ? 1 : 0, clean(b.videoRef, 120), clean(b.filesNote, 80)).run();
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
    await env.DB.prepare("INSERT INTO subs(uid,course,starts,ends,src,ref,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(uid,course) DO UPDATE SET ends=excluded.ends,src=excluded.src,ref=excluded.ref").bind(u.id, course, now, ends, "manual", clean(b.note, 80), now).run();
    await ev(env, "grant", u.id, `${course} حتى ${endStr}`);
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

export default {
  async fetch(req, env, ctx) {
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
      if (req.method === "POST" && p === "pay/start") return await payStart(req, env, o, user, ip, url.origin);
      if (req.method === "GET" && p === "me") return user ? reply(o, {user: me(user)}) : fail(o, "سجّل دخول.", 401, {code: "login"});
      if (req.method === "GET" && p === "courses") return await courseList(env, o, user, isAdm);
      if (req.method === "GET" && p === "course") return await courseOne(env, o, user, isAdm, String(url.searchParams.get("c") || "").toUpperCase());
      if (req.method === "GET" && p === "lecture") return await lectureOne(env, o, user, isAdm, parseInt(url.searchParams.get("id")) || 0);
      return fail(o, "غير موجود.", 404);
    } catch (e) {
      if (e.message === "big") return fail(o, "الطلب كبير.", 413);
      if (e.message === "json") return fail(o, "طلب غلط.");
      console.error(e && e.stack || e);
      return fail(o, "صار خطأ عندنا، جرّب بعد شوي.", 500);
    }
  }
};
