/* تثبيت الموقع كتطبيق: آيفون، آيباد، ماك (سفاري وكروم)، وأندرويد. يُستعمل بالرئيسية وبصفحة الغرف */
(function () {
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(function () {});
  var ua = navigator.userAgent, standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  var touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;              // آيباد (iPadOS يعرّف نفسه كماك)
  var ios = /iPhone|iPod/.test(ua), ipad = /iPad/.test(ua) || touchMac;
  var mac = /Macintosh/.test(ua) && !touchMac;
  var inApp = /Instagram|FBAN|FBAV|WhatsApp|Snapchat|TikTok|Line\//i.test(ua);       // متصفحات التطبيقات ما تقدر تثبّت
  var safari = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS|Edg\/|OPR\//.test(ua);
  var evt = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); evt = e; render(); });
  var box, txt, btn, track = function () {};
  function show(msg, withBtn) { txt.textContent = msg; btn.hidden = !withBtn; box.classList.add("on"); }
  function render() {
    if (!box || standalone) return;
    if (evt) return show("يفتح مثل التطبيق بأيقونة باسمك، والنماذج اللي فتحتها تشتغل بدون نت.", true);
    if (inApp && (ios || ipad)) return show("افتح الرابط من سفاري (من قائمة ⋯ اختر «فتح في المتصفح») وبعدها ثبّته.", false);
    if (ios) return show("من سفاري اضغط زر المشاركة ⬆️ وبعدها «إضافة إلى الشاشة الرئيسية».", false);
    if (ipad) return show("من سفاري اضغط زر المشاركة ⬆️ (فوق) وبعدها «إضافة إلى الشاشة الرئيسية».", false);
    if (mac && safari) return show("من سفاري اضغط «ملف» ثم «إضافة إلى Dock» (يحتاج macOS سونوما 14 أو أحدث).", false);
  }
  window.ascInstall = function (b, t, x, tr) {
    box = b; txt = t; btn = x; if (tr) track = tr;
    btn.onclick = async function () { if (!evt) return; evt.prompt(); var r = await evt.userChoice; track("pwa_install", { outcome: r.outcome }); evt = null; box.classList.remove("on"); };
    render();
  };
})();
