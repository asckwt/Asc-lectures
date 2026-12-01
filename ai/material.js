// سلايدات المادة: نص الشباتر ينحط بـ ai/materials/<المادة>/ (tools/ingest-materials.py)، والمساعد يختار الأقرب لسؤال الطالب بدل ما ينحط كل المنهج بكل سؤال
const tok = t => (String(t).toLowerCase().match(/[a-z؀-ۿ]{3,}/g) || []);
const MAX_PICK = 2, MAX_EACH = 22000, MAX_TOTAL = 40000;

// يرجّع الشباتر المرتّبة حسب قربها من السؤال: رقم الشابتر لو ذكره الطالب (chapter 3، شابتر 3)، وبعدها تطابق الكلمات المفتاحية
export function pick(idx, query) {
  const q = new Set(tok(query));
  const nums = [...String(query).matchAll(/(?:chapter|ch|week|unit|lecture|شابتر|الشابتر|فصل|الفصل|اسبوع|الأسبوع)\s*[.:#-]?\s*(\d{1,2})/gi)].map(m => +m[1]);
  const byNum = idx.filter(c => c.n && nums.includes(c.n));
  if (byNum.length) return byNum.slice(0, MAX_PICK);
  return idx.map(c => {
    let s = 0;
    for (const w of c.k || []) if (q.has(w)) s += 1;
    for (const w of c.tk || []) if (q.has(w)) s += 3;
    if (c.n && nums.includes(c.n)) s += 100;
    return [s, c];
  }).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, MAX_PICK).map(x => x[1]);
}

export async function material(env, code, query) {
  if (!code) return "";
  const base = (env.KB_BASE || "https://www.asckwt.com/") + `ai/materials/${code}/`, opt = {cf: {cacheTtl: 600, cacheEverything: true}};
  let idx;
  try { const r = await fetch(base + "index.json", opt); if (!r.ok) return ""; idx = await r.json(); } catch { return ""; }
  if (!Array.isArray(idx) || !idx.length) return "";
  const ok = f => /^[\w.-]+\.md$/.test(f || "");
  let out = `\n\n## سلايدات المادة (المنهج)\nفهرس الشباتر: ${idx.map(c => c.n ? `${c.n}) ${c.t}` : c.t).join(" | ")}\n`;
  let left = MAX_TOTAL;
  for (const c of pick(idx.filter(c => ok(c.f)), query)) {
    if (left < 2000) break;
    try {
      const r = await fetch(base + c.f, opt); if (!r.ok) continue;
      const t = (await r.text()).slice(0, Math.min(MAX_EACH, left));
      left -= t.length; out += `\n### من سلايدات المادة: ${c.t}\n${t}\n`;
    } catch {}
  }
  return out;
}
