// ختم اسم الطالب على ملفات PDF (حروف لاتينية فقط: الإيميل والرقم والتاريخ). يحتاج حزمة pdf-lib. الاسم يُحمّل وقت التشغيل (متغير) عشان النشر ما ينكسر لو الحزمة مو مضافة؛ لتفعيل الختم تُضاف pdf-lib في package.json (شوف README).
const PKG = "pdf-" + "lib";
export async function stampPdf(bytes, text) {
  const {PDFDocument, StandardFonts, rgb, degrees} = await import(PKG);
  const doc = await PDFDocument.load(bytes, {ignoreEncryption: true});
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const t = String(text).replace(/[^\x20-\x7e]/g, "?").slice(0, 90);
  for (const page of doc.getPages()) {
    const {width, height} = page.getSize();
    page.drawText(t, {x: 24, y: 12, size: 8, font, color: rgb(0.35, 0.35, 0.45), opacity: 0.7});
    const big = Math.max(14, Math.min(width, height) / 22), w = font.widthOfTextAtSize(t, big), a = Math.PI / 4;
    page.drawText(t, {x: width / 2 - (w / 2) * Math.cos(a), y: height / 2 - (w / 2) * Math.sin(a), size: big, font, color: rgb(0.5, 0.5, 0.62), opacity: 0.14, rotate: degrees(45)});
  }
  return await doc.save();
}
