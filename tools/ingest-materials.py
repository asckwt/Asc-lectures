#!/usr/bin/env python3
"""يحوّل سلايدات ومنهج مادة (pptx / pdf / docx) لنصوص ينقرا منها المساعد.

الاستخدام:
  python3 tools/ingest-materials.py ACT111 /path/to/folder-or-files...
الناتج: ai/materials/ACT111/<رقم>-<اسم>.md لكل ملف (شابتر) + index.json (العناوين والكلمات المفتاحية).
المساعد (ai/worker.js) يختار الشابتر الأقرب لسؤال الطالب ويقراه، فما ينحط كل المنهج بكل سؤال.
شغّله مرة ثانية لنفس المادة وينبني الفهرس من جديد من الملفات الموجودة بالمجلد.
المتطلبات: python-pptx, python-docx, وpdftotext (poppler).
"""
import json, os, re, subprocess, sys
from collections import Counter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MAX_CHARS = 60000  # الحد الأعلى لنص الشابتر الواحد
STOP = set("""the and for that with this from are was were will have has had not but you your can all any our their they them his her its into than then also such may one two more most other use used using per via
chapter slide slides page part week unit lecture which when where what who whom how why about over under between each both should would could does did done these those there here been being out off per new""".split())
tok = lambda t: re.findall(r"[a-z؀-ۿ]{3,}", t.lower())

def clean(t):
    t = re.sub(r"[ \t ]+", " ", t)
    return re.sub(r"\n{3,}", "\n\n", t).strip()

def from_pptx(path):
    from pptx import Presentation
    out = []
    for i, s in enumerate(Presentation(path).slides, 1):
        parts = []
        def walk(shapes):
            for sh in shapes:
                if sh.shape_type == 6: walk(sh.shapes); continue  # مجموعة
                if sh.has_text_frame:
                    t = "\n".join(p.text.strip() for p in sh.text_frame.paragraphs if p.text.strip())
                    if t: parts.append(t)
                if getattr(sh, "has_table", False) and sh.has_table:
                    for r in sh.table.rows: parts.append(" | ".join(c.text.strip() for c in r.cells))
        walk(s.shapes)
        if s.has_notes_slide and s.notes_slide.notes_text_frame.text.strip(): parts.append("ملاحظات: " + s.notes_slide.notes_text_frame.text.strip())
        if parts: out.append(f"### Slide {i}\n" + "\n".join(parts))
    return "\n\n".join(out)

def from_docx(path):
    import docx
    d = docx.Document(path)
    t = [p.text.strip() for p in d.paragraphs if p.text.strip()]
    for tb in d.tables:
        for r in tb.rows: t.append(" | ".join(c.text.strip() for c in r.cells))
    return "\n".join(t)

def from_pdf(path):
    r = subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True)
    pages = r.stdout.split("\f")
    return "\n\n".join(f"### Page {i}\n{p.strip()}" for i, p in enumerate(pages, 1) if p.strip())

READ = {".pptx": from_pptx, ".docx": from_docx, ".pdf": from_pdf}

def slug(n):
    s = re.sub(r"[^A-Za-z0-9]+", "-", os.path.splitext(n)[0]).strip("-").lower()
    return s[:50] or "file"

def num_of(name):
    m = re.search(r"(?:chapter|ch|week|unit|lecture|الفصل|شابتر)[\s._-]*(\d+)", name, re.I) or re.search(r"(\d+)", name)
    return int(m.group(1)) if m else 0

def files(args):
    for a in args:
        if os.path.isdir(a):
            for d, _, fs in os.walk(a):
                for f in sorted(fs):
                    if os.path.splitext(f)[1].lower() in READ and not f.startswith("~$"): yield os.path.join(d, f)
        elif os.path.splitext(a)[1].lower() in READ: yield a

def main():
    if len(sys.argv) < 3: sys.exit(__doc__)
    code = sys.argv[1].upper()
    if not re.fullmatch(r"[A-Z0-9-]{2,12}", code): sys.exit("رمز مادة غير صحيح")
    out = os.path.join(ROOT, "ai", "materials", code); os.makedirs(out, exist_ok=True)
    src = sorted(files(sys.argv[2:]), key=lambda p: (num_of(os.path.basename(p)), os.path.basename(p).lower()))
    if not src: sys.exit("ما لقيت ملفات pptx أو pdf أو docx")
    for old in os.listdir(out):
        if old.endswith(".md") or old == "index.json": os.remove(os.path.join(out, old))
    idx = []
    for n, p in enumerate(src, 1):
        base = os.path.basename(p)
        try: text = clean(READ[os.path.splitext(p)[1].lower()](p))
        except Exception as e: print("تخطيت", base, e); continue
        if len(text) < 200: print("تخطيت (نص قليل، يمكن صور)", base); continue
        title = re.sub(r"\s+", " ", os.path.splitext(base)[0]).strip()
        words = Counter(w for w in tok(text) if w not in STOP)
        kw = [w for w, _ in words.most_common(160)]
        fname = f"{n:02d}-{slug(base)}.md"
        body = f"# {title}\n\n" + text[:MAX_CHARS]
        open(os.path.join(out, fname), "w", encoding="utf-8").write(body)
        idx.append({"f": fname, "t": title, "n": num_of(base), "c": len(body), "k": kw, "tk": sorted(set(tok(title)) - STOP)})
        print(f"{fname}: {len(body):,} حرف")
    json.dump(idx, open(os.path.join(out, "index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"{code}: {len(idx)} ملف، المجموع {sum(i['c'] for i in idx):,} حرف")

if __name__ == "__main__": main()
