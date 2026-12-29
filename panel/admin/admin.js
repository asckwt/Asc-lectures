const API=((document.querySelector("meta[name=asc-api]")||{}).content||"").replace(/\/$/,"");
(()=>{
const $=(t,a={},...k)=>{const e=document.createElement(t);for(const[n,v]of Object.entries(a)){if(n==="class")e.className=v;else if(n==="value")e.value=v;else if(n.startsWith("on"))e.addEventListener(n.slice(2),v);else if(v===true)e.setAttribute(n,"");else if(v!==false&&v!=null)e.setAttribute(n,v)}for(const c of k.flat())if(c!=null)e.append(c.nodeType?c:document.createTextNode(c));return e};
const KEY={get(){try{return sessionStorage.getItem("asc_admin")||""}catch{return""}},set(v){try{v?sessionStorage.setItem("asc_admin",v):sessionStorage.removeItem("asc_admin")}catch{}}};
const app=document.getElementById("app"),who=document.getElementById("who");
async function A(path,body){
  const r=await fetch(API+"/api/admin/"+path,{method:body?"POST":"GET",headers:{"X-Admin-Key":KEY.get(),...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({error:"صار خطأ"}));
  if(r.status===401){KEY.set("");login("مفتاح الإدارة غلط.");throw new Error("auth")}
  if(!r.ok)throw new Error(j.error||"صار خطأ");
  return j;
}
const kd=f=>(f/1000).toFixed(3).replace(/\.?0+$/,"")||"0";
const day=ts=>new Date(ts).toLocaleDateString("en-GB");
const SC={mid:"الميدتيرم",final:"الفاينل",full:"الكورس كامل"};
const msg=()=>$("p",{class:"msg",role:"status"});
const say=(m,t,ok=true)=>{m.className="msg "+(ok?"ok":"bad");m.textContent=t};
async function run(m,fn,after){try{const x=await fn();say(m,"تم الحفظ.");if(after)await after(x)}catch(e){if(e.message!=="auth")say(m,e.message,false)}}
let tab="home",courses=[];

// ---------------------------------------------------- الدخول
function login(note){
  who.replaceChildren();document.body.classList.add("anon");
  const k=$("input",{type:"password",class:"ltr",autocomplete:"off","aria-label":"مفتاح الإدارة"}),m=msg();if(note)say(m,note,false);
  const go=async()=>{KEY.set(k.value.trim());try{await A("overview");shell()}catch{}};
  app.replaceChildren($("div",{class:"card"},$("h2",{},"مفتاح الإدارة"),$("p",{class:"hint"},"اكتبه بنفسك هنا. ما ينحفظ إلا بهالتبويب وينمسح لما تسكره."),k,$("div",{class:"row",style:"margin-top:12px"},$("button",{class:"btn",onclick:go},"دخول")),m));
  k.addEventListener("keydown",e=>{if(e.key==="Enter")go()});
}
const NAV=[["",[["home","📊","نظرة عامة"]]],["الأكاديمي",[["majors","🎓","التخصصات"],["courses","📚","المواد"],["progress","📈","تقدّم الطلاب"],["news","📢","الإعلانات"]]],["المبيعات",[["pay","💳","الدفعات والتقسيط"],["disc","🏷️","أكواد الخصم"]]],["الدعم",[["tickets","💬","الشكاوى والملاحظات"],["asks","🤖","أسئلة المساعد"]]],["الإدارة",[["users","👥","الطلاب"],["settings","⚙️","الإعدادات"]]]];
const nav={spec:"",course:"",lec:0},SPECS=["إدارة","محاسبة","تسويق","اقتصاد","نظم معلومات","لغة إنجليزية","متطلبات عامة"];
const QUIZ={ACC204:["acc204-mk-fc16ee5ac4"],ACC300:["acc300-mk-0aebf51609"],ACC302:["acc302-mk-02906dee5c"],ACT111:["act111-mk-b0577843fd"],ACT112:["act112-mk-a790c0b6cc"],B207A:["b207a-mk-acb932cd1d"],B207B:["b207b-mk-1c727734b8"],BB293:["bb293-h6dq","b293-mk-699dcbe297"],B294:["b294-mk-4449509ab2"],B326:["b326-mk-8360ae297e"],B391:["b391-mk-376acde971"],BUS310:["bus310-mk-b32c1b1b93"],BUC111:["buc111-m5q8","buc111-u3v6"],BUC112:["buc112-r8n2","buc112-ue4v"],GT101:["gt101-x7k2"],MGT111:["mgt111-zbnp"],MGT112:["mgt112-k7x3"],MKT111:["mkt111-a2rt"],MKT112:["mkt112-pasf"]};
const specOf=c=>c.spec&&c.spec!=="shared"?c.spec:"بدون تخصص";
function go(t,p={}){tab=t;Object.assign(nav,{spec:"",course:"",lec:0},p);document.body.classList.remove("nav-open");shell();window.scrollTo(0,0)}
function crumbs(list){const out=[];list.forEach(([t,f],i)=>{if(i)out.push($("span",{},"‹"));out.push(f?$("button",{class:"cr",onclick:f},t):$("b",{},t))});return $("nav",{class:"crumbs","aria-label":"المسار"},...out)}
function shell(){
  document.body.classList.remove("anon");
  who.replaceChildren($("button",{class:"btn alt sm",onclick:()=>{KEY.set("");login()}},"خروج"));
  const side=document.getElementById("side");
  side.replaceChildren($("span",{class:"brand"},"الطالب الأكاديمي"),...NAV.flatMap(([h,items])=>[h?$("div",{class:"grp"},h):null,...items.map(([k,ic,l])=>$("button",{class:"nv",...(tab===k?{"aria-current":"page"}:{}),onclick:()=>go(k)},$("span",{class:"ic"},ic),l,k==="tickets"?$("span",{class:"tag warn",id:"tbadge",hidden:true,style:"margin-inline-start:auto"}):null))]).filter(Boolean));
  A("overview").then(r=>{const x=document.getElementById("tbadge");if(x&&r.newTickets){x.textContent=r.newTickets;x.hidden=false}}).catch(()=>{});
  const body=$("div");app.replaceChildren(body);
  ({home:vHome,majors:vMajors,courses:vCourses,disc:vDisc,pay:vPay,users:vUsers,settings:vSettings,tickets:vTickets,progress:vProgress,asks:vAsks,news:vNews})[tab](body).catch(e=>{if(e.message!=="auth")body.replaceChildren($("div",{class:"card"},e.message))});
}
document.getElementById("menu").addEventListener("click",()=>document.body.classList.toggle("nav-open"));
document.addEventListener("click",e=>{if(document.body.classList.contains("nav-open")&&!e.target.closest("#side,#menu"))document.body.classList.remove("nav-open")});

// ---------------------------------------------------- نظرة عامة (لوحة الإحصائيات)
let dash={days:30,test:false};
const money=f=>kd(f)+" د.ك",nf=n=>Number(n||0).toLocaleString("en-US"),dmy=ms=>new Date(ms).toLocaleDateString("en-GB",{day:"2-digit",month:"2-digit",year:"numeric"});
const OS={pending:"بانتظار الدفع",active:"فعّال",done:"مكتمل"};
const MN=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
const itemsTxt=t=>(t||"").split(" ").filter(Boolean).map(x=>{const[c,sc]=x.split(":");return c+" "+(SC[sc]||sc)}).join("، ");
function kpi(icon,label,val,sub,tone){return $("div",{class:"kpi "+(tone||"")},$("div",{class:"ki"},icon),$("div",{},$("small",{},label),$("b",{},val),sub?$("span",{},sub):null))}
function rowsCard(title,rows,note){return $("div",{class:"card"},$("h2",{},title),...rows.map(([l,v,cls])=>$("div",{class:"fr "+(cls||"")},$("span",{},l),$("b",{},v))),note?$("p",{class:"hint",style:"margin:8px 0 0"},note):null)}
async function vHome(b){
  const [o,d]=await Promise.all([A("overview"),A(`dashboard?days=${dash.days}&test=${dash.test?1:0}`)]);courses=o.courses;
  const st=d.students,sa=d.sales,cl=d.collected,rc=d.receivable,per=d.days?["آخر "+d.days+" يوم"]:["كل الفترة"];
  const chip=(l,v)=>$("button",{class:"chipb","aria-pressed":String(dash.days===v),onclick:()=>{dash.days=v;shell()}},l);
  const outstanding=rc.upcoming.a+rc.overdue.a,rate=sa.all.net?Math.round(cl.all.a/sa.all.net*100):0;
  const csv=()=>{
    const q=v=>'"'+String(v).replace(/"/g,'""')+'"',rows=[["القائمة المالية — الطالب الأكاديمي","","الفترة: "+per[0]],[],["البند","المبلغ (د.ك)"],
      ["المبيعات قبل الخصم",kd(sa.gross)],["الخصومات",kd(sa.disc)],["صافي المبيعات",kd(sa.net)],["المحصّل خلال الفترة",kd(cl.period.a)],["المحصّل (إجمالي)",kd(cl.all.a)],["مستحق قادم",kd(rc.upcoming.a)],["متأخر",kd(rc.overdue.a)],["طلبات بانتظار الدفع",kd(d.pending.a)],[],
      ["المادة","اشتراكات فعّالة","عدد المبيعات","المبيعات (د.ك)"],...d.perCourse.map(c=>[c.code,c.subs,c.sold,kd(c.revenue)]),[],["الشهر","المحصّل (د.ك)","طلاب جدد"],...d.series.map(m=>[m.m,kd(m.collected),m.students])];
    const blob=new Blob(["\ufeff"+rows.map(r=>r.map(q).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),a=$("a",{href:URL.createObjectURL(blob),download:"asc-financial-"+new Date().toISOString().slice(0,10)+".csv"});document.body.append(a);a.click();a.remove();
  };
  const mx=Math.max(1,...d.series.map(m=>m.collected)),mxs=Math.max(1,...d.series.map(m=>m.students));
  const chart=$("div",{class:"bars",role:"img","aria-label":"المحصّل وعدد الطلاب الجدد لآخر 6 أشهر"},...d.series.map(m=>$("div",{class:"bcol"},$("small",{class:"bv"},kd(m.collected)),$("div",{class:"bbar",style:`height:${Math.max(3,Math.round(m.collected/mx*100))}px`}),$("div",{class:"bst",style:`height:${Math.max(3,Math.round(m.students/mxs*34))}px`,title:m.students+" طالب جديد"}),$("small",{},MN[+m.m.slice(5)-1]),$("small",{class:"bs"},m.students+" طالب"))));
  const maxSubs=Math.max(1,...d.perCourse.map(c=>c.subs));
  const hb=(c,e,t,s,f)=>f.href?$("a",{class:"hb "+c,href:f.href,rel:"noopener"},$("span",{class:"e"},e),$("b",{},t),$("small",{},s)):$("button",{class:"hb "+c,onclick:f.go},$("span",{class:"e"},e),$("b",{},t),$("small",{},s));
  b.append($("div",{class:"hub"},
    hb("n","📚","المواد والمحاضرات","أضف وعدّل وفعّل المواد",{go:()=>go("courses")}),
    hb("t","💳","المدفوعات والطلبات","الطلبات والتحصيل",{go:()=>go("pay")}),
    hb("p","📈","تقدّم الطلاب","مين يتابع ومين وقف",{go:()=>go("progress")}),
    hb("y","🏕️","إدارة معسكر المراجعة","غرف الطلاب والبلاغات",{href:"https://www.asckwt.com/rooms/admin/"}),
    hb("n","🧭","اللوحة الموحدة","أرقام الاشتراكات والمعسكر مع بعض",{href:"https://www.asckwt.com/panel/"})));
  b.append(
    $("div",{class:"dh"},$("div",{},$("h2",{style:"margin:0"},"نظرة عامة"),$("small",{class:"hint"},"آخر تحديث "+new Date(d.now).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})+" · المبالغ بالدينار الكويتي")),
      $("div",{class:"row nop"},$("div",{class:"chips",role:"group","aria-label":"الفترة"},chip("اليوم",1),chip("7 أيام",7),chip("30 يوم",30),chip("90 يوم",90),chip("الكل",0)),
        $("button",{class:"btn alt sm",onclick:()=>shell()},"تحديث"),$("button",{class:"btn alt sm",onclick:csv},"تصدير Excel"),$("button",{class:"btn alt sm",onclick:()=>window.print()},"طباعة"))),
    $("label",{class:"nop",style:"display:flex;gap:8px;align-items:center;font-weight:500;margin:0 0 12px"},$("input",{type:"checkbox",checked:dash.test,onchange:e=>{dash.test=e.target.checked;shell()}}),"أضمّن طلبات وطلاب التجربة"),
    o.overdue>0||rc.overdue.n>0?$("div",{class:"alert"},$("b",{},"تنبيه: "),`${nf(rc.overdue.n)} دفعة متأخرة بمبلغ ${money(rc.overdue.a)}. `,$("a",{href:"#",onclick:e=>{e.preventDefault();tab="pay";shell()}},"افتح الدفعات والتقسيط")):"",
    $("div",{class:"kgrid"},
      kpi("💰","صافي المبيعات",money(sa.net),`${nf(sa.n)} طلب · ${per[0]}`,"navy"),
      kpi("✅","المحصّل فعلياً",money(cl.period.a),`${nf(cl.period.n)} دفعة · ${per[0]}`,"ok"),
      kpi("⏳","المتبقي تحصيله",money(outstanding),`متأخر ${money(rc.overdue.a)}`,rc.overdue.a?"warn":""),
      kpi("🎓","إجمالي الطلاب",nf(st.total),`+${nf(st.fresh)} جديد · ${per[0]}`,"")),
    $("div",{class:"kgrid small"},
      kpi("🟢","اشتراكات فعّالة",nf(st.withSub),"طلاب لهم اشتراك ساري"),
      kpi("💳","طلاب دفعوا",nf(st.paying),`${nf(st.manual)} اشتراك يدوي بدون دفع`),
      kpi("🧾","متوسط الطلب",money(sa.n?Math.round(sa.net/sa.n):0),`خصومات ${money(sa.disc)}`),
      kpi("📈","نسبة التحصيل",rate+"%","من صافي مبيعات كل الفترات")),
    $("div",{class:"two"},
      $("div",{class:"card"},$("h2",{},"المحصّل وعدد الطلاب الجدد (آخر 6 أشهر)"),chart,$("p",{class:"hint",style:"margin:8px 0 0"},"العمود الأزرق: المحصّل بالدينار. الأصفر: طلاب جدد.")),
      rowsCard("القائمة المالية · "+per[0],[["المبيعات قبل الخصم",money(sa.gross)],["الخصومات","− "+money(sa.disc),"neg"],["صافي المبيعات",money(sa.net),"tot"],["المحصّل خلال الفترة",money(cl.period.a),"pos"],["المحصّل (إجمالي كل الفترات)",money(cl.all.a)],["مستحق قادم",money(rc.upcoming.a)],["متأخر",money(rc.overdue.a),rc.overdue.a?"neg":""],["طلبات بانتظار الدفع الأولى",money(d.pending.a)+` (${nf(d.pending.n)})`],["إجمالي المتبقي",money(outstanding),"tot"]],"المحصّل = دفعات انسددت فعلاً. المستحق = أقساط مجدولة ما انسددت.")),
    $("div",{class:"two"},
      rowsCard("الطلاب",[["إجمالي الطلاب",nf(st.total),"tot"],["جدد اليوم",nf(st.today)],["جدد · "+per[0],nf(st.fresh)],["نشطين آخر 7 أيام",nf(st.active7)],["لهم اشتراك فعّال",nf(st.withSub)],["دفعوا فعلاً",nf(st.paying)],["محظورين",nf(st.banned)],["حسابات تجربة",nf(st.testers)]]),
      $("div",{class:"card"},$("h2",{},"الاشتراكات حسب المادة"),...(d.perCourse.length?d.perCourse.map(c=>$("div",{class:"pc"},$("div",{class:"row",style:"justify-content:space-between;gap:6px"},$("b",{},c.code),$("span",{},nf(c.subs)+" مشترك")),$("div",{class:"pbar"},$("i",{style:`width:${Math.round(c.subs/maxSubs*100)}%`})))):[$("p",{class:"hint"},"ما فيه مواد.")]))),
    $("div",{class:"card"},$("h2",{},"أداء المواد · "+per[0]),$("div",{class:"tw"},$("table",{},$("thead",{},$("tr",{},...["المادة","مشتركين فعّالين","مبيعات","الإيراد قبل الخصم"].map(h=>$("th",{},h)))),$("tbody",{},...(d.perCourse.length?d.perCourse.map(c=>$("tr",{},$("td",{},$("b",{},c.code),$("br"),$("small",{},c.title)),$("td",{},nf(c.subs)),$("td",{},nf(c.sold)),$("td",{},money(c.revenue)))):[$("tr",{},$("td",{colspan:4},"ما فيه بيانات."))]))))),
    $("div",{class:"two"},
      $("div",{class:"card"},$("h2",{},"آخر الطلبات"),...(d.recentOrders.length?d.recentOrders.map(r=>$("div",{class:"item"},$("div",{class:"t"},$("b",{},r.name+(r.test?" (تجربة)":"")),$("small",{},itemsTxt(r.items)+" · "+dmy(r.created))),$("div",{style:"text-align:end"},$("b",{},money(r.total_fils)),$("br"),$("span",{class:"tag "+(r.status==="pending"?"warn":"on")},OS[r.status]||r.status)))):[$("p",{class:"hint"},"ما فيه طلبات للحين.")])),
      $("div",{class:"card"},$("h2",{},"آخر الطلاب المسجلين"),...(d.recentUsers.length?d.recentUsers.map(r=>$("div",{class:"item"},$("div",{class:"t"},$("b",{},r.name),$("small",{class:"ltr"},r.email)),$("small",{},dmy(r.created)))):[$("p",{class:"hint"},"ما فيه طلاب.")]))),
    $("details",{class:"card guide nop"},$("summary",{},"شرح كل شي في هالصفحة (اضغط)"),$("dl",{},
      ...[["صافي المبيعات","مجموع أسعار الطلبات بعد الخصم، الطلبات اللي دفع الطالب دفعتها الأولى بس. يعني الفلوس اللي «انباعت» حتى لو لسا مو كلها وصلت."],
      ["المحصّل فعلياً","الفلوس اللي وصلتك فعلاً (دفعات انسددت). أهم رقم للكاش."],
      ["المتبقي تحصيله","أقساط الطلاب اللي باقي يسددونها: قادمة + متأخرة."],
      ["متأخر","قسط موعده عدّى وما انسدد. تلقاه بالتبويب «الدفعات والتقسيط»."],
      ["نسبة التحصيل","كم من كل مبيعاتك وصل فعلاً. 80% يعني باقي 20% أقساط."],
      ["اشتراكات فعّالة","عدد الطلاب اللي اشتراكهم ساري الحين ويشوفون المحاضرات."],
      ["اشتراك يدوي بدون دفع","طالب فتحت له المادة من «الطلاب» بدون دفع (هدية، تجربة، أو دفع خارج الموقع)."],
      ["طلاب دفعوا","طلاب لهم طلب واحد على الأقل مدفوع دفعته الأولى."],
      ["متوسط الطلب","صافي المبيعات ÷ عدد الطلبات."],
      ["حسابات تجربة","حسابات سويتها للتجربة. ما تنحسب بالأرقام إلا إذا فعّلت «أضمّن طلبات وطلاب التجربة»."],
      ["الفترة (اليوم / 7 / 30 / 90 / الكل)","تغيّر أرقام المبيعات والمحصّل والطلاب الجدد. أما «المتبقي» و«المتأخر» فهي الحالة الحالية دايماً."],
      ["تصدير Excel / طباعة","ينزّل القائمة المالية والمواد والأشهر كملف يفتح بإكسل، أو يطبعها."]].map(([t,x])=>[$("dt",{},t),$("dd",{},x)]).flat())),
    d.codes.length?$("div",{class:"card"},$("h2",{},"أكثر أكواد الخصم استخداماً · "+per[0]),...d.codes.map(c=>$("div",{class:"fr"},$("span",{},$("b",{class:"ltr"},c.code)," · "+nf(c.n)+" استخدام"),$("b",{},"− "+money(c.a))))):"");
}

// ---------------------------------------------------- الشكاوى والملاحظات
const tfmt=t=>new Date(t).toLocaleString("ar-KW",{timeZone:"Asia/Kuwait",dateStyle:"medium",timeStyle:"short"});
async function vTickets(b){
  const f=nav.tstatus||"",r=await A("tickets"+(f?"?status="+f:"")),m=msg();
  const chip=(k,l,n)=>$("button",{class:"btn "+(f===k?"":"alt")+" sm",onclick:()=>{nav.tstatus=k;shell()}},l+(n!==undefined?" ("+n+")":""));
  b.append($("div",{class:"dh"},$("div",{},$("h2",{},"الشكاوى والملاحظات"),$("p",{class:"hint",style:"margin:0"},"رسائل الطلاب. ردّك يظهر للطالب في صفحة «تواصل معنا».")),
    $("div",{class:"row"},chip("","الكل",r.counts.new+r.counts.open+r.counts.closed),chip("new","جديدة",r.counts.new),chip("open","مفتوحة",r.counts.open),chip("closed","مغلقة",r.counts.closed))),m);
  if(!r.tickets.length)b.append($("div",{class:"card"},$("p",{class:"hint",style:"margin:0"},"ما فيه رسائل.")));
  r.tickets.forEach(t=>{
    const rep=$("textarea",{rows:3,maxlength:2000,placeholder:"اكتب ردك للطالب…",style:"width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px"});rep.value=t.reply||"";
    const upd=(status,done)=>run(m,()=>A("ticket-update",{id:t.id,status,reply:rep.value}),()=>shell());
    b.append($("div",{class:"card"},
      $("div",{class:"row",style:"justify-content:space-between"},$("b",{},t.subject),$("span",{class:"tags"},$("span",{class:"tag "+(t.status==="closed"?"on":t.status==="new"?"warn":"")},t.status==="closed"?"مغلقة":t.status==="new"?"جديدة":"مفتوحة"),$("span",{class:"tag"},r.kinds[t.kind]||t.kind),t.course?$("span",{class:"tag"},t.course):null)),
      $("p",{class:"hint",style:"margin:4px 0"},t.name+" · "+t.email+" · "+t.phone+" · "+tfmt(t.created)),
      $("p",{style:"white-space:pre-wrap;margin:8px 0 12px"},t.message),
      rep,
      $("div",{class:"row",style:"margin-top:10px"},
        $("button",{class:"btn sm",onclick:()=>upd("closed")},"رد وإغلاق"),$("button",{class:"btn alt sm",onclick:()=>upd("open")},"حفظ كمفتوحة"),
        t.status==="closed"?$("button",{class:"btn alt sm",onclick:()=>upd("open")},"أعد فتحها"):null,
        $("a",{class:"btn alt sm",style:"text-decoration:none",href:"https://wa.me/965"+String(t.phone).replace(/\D/g,"").slice(-8),target:"_blank",rel:"noopener"},"واتساب"),
        $("button",{class:"btn bad sm",onclick:()=>{if(confirm("تحذف هالرسالة؟"))run(m,()=>A("ticket-delete",{id:t.id}),()=>shell())}},"حذف"))));
  });
}

// ---------------------------------------------------- تقدّم الطلاب
async function vProgress(b){
  courses=(await A("overview")).courses;
  const withLec=courses.filter(c=>c.lectures>0);
  if(!nav.pcourse||!withLec.some(c=>c.code===nav.pcourse))nav.pcourse=(withLec[0]||{}).code||"";
  const sel=$("select",{onchange:()=>{nav.pcourse=sel.value;shell()}},...withLec.map(c=>$("option",{value:c.code},c.code+" — "+c.title)));sel.value=nav.pcourse;
  b.append($("div",{class:"dh"},$("div",{},$("h2",{},"تقدّم الطلاب"),$("p",{class:"hint",style:"margin:0"},"مين شاف المحاضرات ومين كمّل. «أكمل» = شاف 90% أو أكثر من الفيديو.")),sel));
  if(!nav.pcourse)return b.append($("div",{class:"card"},$("p",{class:"hint",style:"margin:0"},"ما فيه مواد فيها محاضرات للحين.")));
  const r=await A("progress?course="+nav.pcourse),done=x=>x>=r.donePct;
  const tot=r.students.reduce((a,s)=>a+s.total,0),dn=r.students.reduce((a,s)=>a+s.done,0);
  b.append($("div",{class:"kgrid"},kpi("👥","الطلاب",nf(r.students.length)),kpi("📈","متوسط إكمال المادة",tot?Math.round(r.students.reduce((a,s)=>a+s.avg*s.total,0)/tot)+"%":"—"),kpi("✅","محاضرات مكتملة",nf(dn)+(tot?" من "+nf(tot):"")),kpi("⚠️","ما شاف شي",nf(r.students.filter(s=>s.total&&!s.watched).length))));
  b.append($("div",{class:"card"},$("h3",{},"حسب المحاضرة"),$("div",{class:"tw"},$("table",{},$("thead",{},$("tr",{},...["المحاضرة","الطلاب","شافوها","أكملوها","متوسط المشاهدة"].map(h=>$("th",{},h)))),
    $("tbody",{},...r.lectures.map(l=>$("tr",{},$("td",{},l.n+". "+l.title+(l.hasVideo?"":" (بدون فيديو)")),$("td",{},nf(l.students)),$("td",{},nf(l.watched)),$("td",{},nf(l.done)),$("td",{},l.hasVideo?l.avg+"%":"—"))))))));
  const q=$("input",{placeholder:"ابحث بالاسم أو الإيميل أو الرقم…",style:"margin:10px 0"}),rows=$("div"),flt=$("select",{},$("option",{value:""},"كل الطلاب"),$("option",{value:"none"},"ما شاف شي"),$("option",{value:"part"},"شاف جزء"),$("option",{value:"all"},"أكمل كل شي"));
  const draw=()=>{const t=q.value.trim().toLowerCase(),f=flt.value;
    const list=r.students.filter(s=>(!t||(s.name+" "+s.email+" "+s.phone).toLowerCase().includes(t))&&(!f||(f==="none"?s.total&&!s.watched:f==="all"?s.total&&s.done===s.total:s.watched&&s.done<s.total)));
    rows.replaceChildren(...(list.length?list.map(s=>$("div",{class:"item",style:"flex-wrap:wrap"},
      $("div",{class:"t",style:"flex:1 1 240px"},$("b",{},s.name)," ",s.sub?typeTags(s.sub.mid&&s.sub.final?"both":s.sub.final?"final":"mid"):$("span",{class:"tag"},"بدون اشتراك"),s.tester?$("span",{class:"tag on"},"مختبر"):null,s.nets>=4?$("span",{class:"tag warn",title:"عدد الشبكات (IP) المختلفة بآخر 3 أيام. الرقم العالي ممكن يعني إن الحساب مشترك بين أشخاص"},"⚠️ "+s.nets+" شبكات"):null,
        $("small",{class:"ltr",style:"direction:ltr;text-align:start"},s.email+" · "+s.phone),$("small",{},s.total?"أكمل "+s.done+" من "+s.total+" · شاف "+s.watched+" · متوسط "+s.avg+"%":"ما عنده محاضرات متاحة"+(s.last?"":"")),s.last?$("small",{},"آخر مشاهدة: "+tfmt(s.last)):null),
      $("div",{class:"tags",style:"flex:1 1 260px"},...r.lectures.filter(l=>s.eligible.includes(l.id)).map(l=>{const p=(s.lectures[l.id]||{}).pct||0;return $("span",{class:"tag "+(done(p)?"on":p>0?"warn":""),title:l.title},l.n+": "+(done(p)?"✔":p>0?p+"%":"—"))})),
      $("a",{class:"btn alt sm",style:"text-decoration:none",href:"https://wa.me/965"+String(s.phone).replace(/\D/g,"").slice(-8),target:"_blank",rel:"noopener"},"واتساب"))):[$("p",{class:"hint"},"ما فيه طلاب.")]))};
  q.oninput=draw;flt.onchange=draw;draw();
  b.append($("div",{class:"card"},$("h3",{},"حسب الطالب"),$("div",{class:"row"},$("div",{style:"flex:1;min-width:200px"},q),flt),rows));
}

// ---------------------------------------------------- أسئلة المساعد
async function vAsks(b){
  courses=(await A("overview")).courses;
  const f=nav.acourse||"",bad=nav.abad?"&fb=bad":"",r=await A("asks?course="+encodeURIComponent(f)+bad);
  const sel=$("select",{onchange:()=>{nav.acourse=sel.value;shell()}},$("option",{value:""},"كل المواد"),...courses.map(c=>$("option",{value:c.code},c.code+" — "+c.title)));sel.value=f;
  const chk=$("input",{type:"checkbox",checked:!!nav.abad,onchange:()=>{nav.abad=chk.checked;shell()}});
  b.append($("div",{class:"dh"},$("div",{},$("h2",{},"أسئلة المساعد"),$("p",{class:"hint",style:"margin:0"},"شنو يسأل الطلاب وشلون جاوب المساعد. تقييم 👎 يعني الطالب ما عجبه الجواب.")),sel));
  b.append($("div",{class:"kgrid"},kpi("🤖","الأسئلة",nf(r.total)),kpi("👥","طلاب سألوا",nf(r.users)),kpi("👍","جواب مفيد",nf(r.good),"","ok"),kpi("👎","جواب مو مفيد",nf(r.bad),"","warn")));
  b.append($("div",{class:"card"},$("label",{class:"chip"},chk,"بس الأجوبة اللي انرفضت 👎"),...(r.asks.length?r.asks.map(x=>$("details",{class:"item",style:"display:block"},
    $("summary",{style:"cursor:pointer"},$("b",{},x.q.slice(0,90)+(x.q.length>90?"…":""))," ",$("span",{class:"tag"},x.course),$("span",{class:"tag "+(x.mode==="sub"?"on":"")},x.mode==="sub"?"مشترك":"زائر"),x.fb===-1?$("span",{class:"tag warn"},"👎"):x.fb===1?$("span",{class:"tag on"},"👍"):null,$("small",{style:"display:block;color:var(--grey)"},x.name+" · "+tfmt(x.ts))),
    $("p",{style:"white-space:pre-wrap;margin:10px 0 0"},$("b",{},"السؤال: "),x.q),$("p",{style:"white-space:pre-wrap;margin:6px 0 0;background:var(--mist);padding:10px;border-radius:10px"},x.a))):[$("p",{class:"hint"},"ما فيه أسئلة للحين.")])));
}

// ---------------------------------------------------- الإعلانات
async function vNews(b){
  courses=(await A("overview")).courses;const r=await A("news"),m=msg();
  const ed=nav.nedit&&r.news.find(x=>x.id===nav.nedit)||null;
  const f={course:$("select",{},$("option",{value:""},"كل المواد (إعلان عام)"),...courses.map(c=>$("option",{value:c.code},c.code+" — "+c.title))),title:$("input",{maxlength:90,placeholder:"مثال: تغيّر موعد جلسة المراجعة"}),body:$("textarea",{rows:4,maxlength:1500,placeholder:"نص الإعلان (اختياري)",style:"width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px"}),pin:$("input",{type:"checkbox"})};
  if(ed){f.course.value=ed.course;f.title.value=ed.title;f.body.value=ed.body;f.pin.checked=ed.pinned}
  b.append($("div",{class:"dh"},$("div",{},$("h2",{},"الإعلانات"),$("p",{class:"hint",style:"margin:0"},"يشوفها الطلاب المشتركين بصفحة المادة وبصفحة «موادي». الإعلان العام يطلع لكل المشتركين.")),null));
  b.append($("div",{class:"card"},$("h3",{},ed?"تعديل إعلان":"إعلان جديد"),$("label",{},"المادة"),f.course,$("label",{},"العنوان"),f.title,$("label",{},"النص"),f.body,
    $("label",{class:"chip",style:"margin-top:10px"},f.pin,"📌 تثبيت فوق"),
    $("div",{class:"row",style:"margin-top:12px"},$("button",{class:"btn",onclick:()=>run(m,async()=>{await A("news",{id:ed?ed.id:0,course:f.course.value,title:f.title.value,body:f.body.value,pinned:f.pin.checked});nav.nedit=0;shell()})},ed?"حفظ":"نشر الإعلان"),ed?$("button",{class:"btn alt",onclick:()=>{nav.nedit=0;shell()}},"إلغاء"):null),m));
  b.append($("div",{class:"card"},...(r.news.length?r.news.map(x=>$("div",{class:"item",style:"flex-wrap:wrap"},$("div",{class:"t",style:"flex:1 1 260px"},$("b",{},(x.pinned?"📌 ":"")+x.title)," ",$("span",{class:"tag"},x.course||"عام"),$("small",{style:"white-space:pre-wrap"},x.body),$("small",{},tfmt(x.at))),
    $("button",{class:"btn alt sm",onclick:()=>{nav.nedit=x.id;shell()}},"تعديل"),$("button",{class:"btn alt sm",onclick:()=>{if(confirm("حذف هالإعلان؟"))run(m,async()=>{await A("news-delete",{id:x.id});shell()})}},"حذف"))):[$("p",{class:"hint"},"ما فيه إعلانات للحين.")])));
}

// ---------------------------------------------------- التخصصات
async function vMajors(b){
  courses=(await A("overview")).courses;
  const by=new Map(SPECS.map(k=>[k,[]]));courses.forEach(c=>{const k=specOf(c);(by.get(k)||by.set(k,[]).get(k)).push(c)});
  b.append($("div",{class:"dh"},$("div",{},$("h2",{},"التخصصات"),$("p",{class:"hint",style:"margin:0"},"كل تخصص وعدد مواده. اضغط «المواد» تفتح مواد التخصص."))),
    $("div",{class:"card"},$("div",{class:"tw"},$("table",{},$("thead",{},$("tr",{},...["التخصص","عدد المواد","ظاهرة للطلاب","مخفية",""].map(h=>$("th",{},h)))),
      $("tbody",{},...[...by].filter(([k,v])=>v.length||SPECS.includes(k)).map(([k,v])=>{const on=v.filter(c=>c.active).length;
        return $("tr",{},$("td",{},$("b",{},k)),$("td",{},String(v.length)),$("td",{},String(on)),$("td",{},String(v.length-on)),$("td",{},$("button",{class:"btn alt sm",onclick:()=>go("courses",{spec:k})},"المواد")))}))))));
}

// ---------------------------------------------------- المواد ← المحاضرات ← الفيديو
const typeTags=p=>$("span",{class:"tags"},...(p==="both"?["الميدتيرم","الفاينل"]:p==="final"?["الفاينل"]:["الميدتيرم"]).map(x=>$("span",{class:"tag on"},x)));
async function vCourses(b){
  courses=(await A("overview")).courses;
  const c=nav.course&&courses.find(x=>x.code===nav.course);
  if(!c){nav.course="";nav.lec=0;return coursesList(b)}
  return nav.lec?lecturePage(b,c):coursePage(b,c);
}
function coursesList(b){
  const q=$("input",{placeholder:"ابحث بالكود أو الاسم…",style:"margin:10px 0"}),groups=$("div"),box=$("div");
  const shown=courses.filter(c=>!nav.spec||specOf(c)===nav.spec);
  const head=$("div",{class:"dh"},$("div",{},$("h2",{},"المواد · "+shown.length),$("p",{class:"hint",style:"margin:0"},"المخفية ما تظهر للطلاب لين تفعّلها.")),
    $("div",{class:"row"},nav.spec?$("button",{class:"btn alt sm",onclick:()=>go("courses")},"التخصص: "+nav.spec+" ✕"):null,$("button",{class:"btn sm",onclick:()=>{box.replaceChildren(courseForm(null))}},"+ مادة جديدة")));
  const list=$("div",{class:"card"},q,groups);
  function draw(){
    const t=q.value.trim().toLowerCase(),by=new Map();
    shown.filter(c=>!t||(c.code+" "+c.title).toLowerCase().includes(t)).forEach(c=>{const k=specOf(c);(by.get(k)||by.set(k,[]).get(k)).push(c)});
    const keys=[...by.keys()].sort((a,z)=>(SPECS.indexOf(a)+1||99)-(SPECS.indexOf(z)+1||99));
    groups.replaceChildren(...keys.map(k=>{const cs=by.get(k),on=cs.filter(c=>c.active).length;
      return $("div",{style:"margin-top:14px"},$("h3",{},k+" · "+cs.length+" مادة"+(on?" · "+on+" ظاهرة":"")),
        ...cs.map(c=>$("div",{class:"item"},$("div",{class:"t"},$("b",{},c.code+" — "+c.title),$("small",{},(c.active?"ظاهرة للطلاب":"مخفية")+(c.priceFils||c.priceMidFils||c.priceFinalFils?"":" · بدون سعر"))),$("button",{class:"btn alt sm",onclick:()=>go("courses",{course:c.code})},"فتح"))))}));
    if(!keys.length)groups.replaceChildren($("p",{class:"hint"},"ما لقيت مادة."));
  }
  q.oninput=draw;draw();b.append(head,box,list);
}
function courseForm(c){
  const tl=c?.tools||{rooms:false,ai:false,quizzes:[]};
  const tf={rooms:$("input",{type:"checkbox",checked:!!tl.rooms}),ai:$("input",{type:"checkbox",checked:!!tl.ai}),quiz:$("textarea",{rows:3,placeholder:"العنوان | الرابط  (سطر لكل رابط)",style:"width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px;direction:ltr"})};
  tf.quiz.value=(tl.quizzes||[]).map(x=>x.t+" | "+x.u).join("\n");
  const f={code:$("input",{class:"ltr",value:c?.code||"",disabled:!!c,maxlength:12}),title:$("input",{value:c?.title||""}),blurb:$("input",{value:c?.blurb||""}),
    spec:(()=>{const sel=$("select",{},$("option",{value:""},"بدون تخصص"),...SPECS.concat(c&&c.spec&&!SPECS.includes(c.spec)&&c.spec!=="shared"?[c.spec]:[]).map(x=>$("option",{value:x},x)));sel.value=c&&c.spec&&c.spec!=="shared"?c.spec:(nav.spec||"");return sel})(),
    mid:$("input",{class:"ltr",inputmode:"decimal",value:c?kd(c.priceMidFils):""}),fin:$("input",{class:"ltr",inputmode:"decimal",value:c?kd(c.priceFinalFils):""}),full:$("input",{class:"ltr",inputmode:"decimal",value:c?kd(c.priceFils):"",placeholder:"فاضي = مجموع الجزأين"}),
    until:$("input",{type:"date",class:"ltr",value:c?.accessUntil||""}),finalAt:$("input",{value:c?.finalAt||"",placeholder:"2027-01-12 13:00"}),sort:$("input",{type:"number",value:c?.sort??0}),active:$("input",{type:"checkbox",checked:!!c?.active})};
  const m=msg();
  return $("div",{class:"card"},$("h2",{},c?"تعديل المادة":"مادة جديدة"),
    $("div",{class:"grid"},$("div",{},$("label",{},"كود المادة"),f.code),$("div",{style:"grid-column:span 2"},$("label",{},"اسم المادة"),f.title),$("div",{},$("label",{},"التخصص"),f.spec)),
    $("label",{},"وصف قصير"),f.blurb,
    $("h3",{},"الأسعار (دينار كويتي)"),
    $("div",{class:"grid"},$("div",{},$("label",{},"الميدتيرم"),f.mid),$("div",{},$("label",{},"الفاينل"),f.fin),$("div",{},$("label",{},"الكورس كامل"),f.full)),
    $("p",{class:"hint"},"خل السعر 0 لو الجزء ما ينباع. الكورس الكامل يفتح الجزأين."),
    $("div",{class:"grid"},$("div",{},$("label",{},"الاشتراك ينتهي بتاريخ"),f.until),$("div",{},$("label",{},"موعد الفاينل (للعرض)"),f.finalAt),$("div",{},$("label",{},"الترتيب"),f.sort)),
    $("h3",{},"أدوات المادة للمشتركين"),$("p",{class:"hint"},"تظهر بس للي مشترك بالمادة. مطفّأة لين تفعّلها."),
    $("div",{class:"chk"},$("label",{class:"chip"},tf.rooms,"🏕️ غرفة المراجعة"),$("label",{class:"chip"},tf.ai,"🤖 المساعد الذكي (سؤال وجواب بصفحة المادة والمحاضرة)")),
    $("label",{},"روابط «اختبر نفسك» (من موقعك asckwt.com)"),tf.quiz,
    $("div",{class:"row",style:"margin-top:6px"},$("button",{class:"btn alt sm",onclick:()=>{const code=(c?c.code:f.code.value).trim().toUpperCase(),k=(QUIZ[code]||[]).map((u,i,l)=>(l.length>1?"اختبر نفسك "+(i+1):"اختبر نفسك")+" | https://www.asckwt.com/q/"+u+"/");if(!k.length)return say(m,"ما عندي روابط جاهزة لهالمادة. الصقها يدوياً.",false);tf.quiz.value=k.join("\n")}},"املأ من موقعك")),
    $("label",{class:"chip",style:"margin-top:12px"},f.active,"المادة ظاهرة للطلاب"),
    $("div",{class:"row",style:"margin-top:14px"},$("button",{class:"btn",onclick:()=>run(m,()=>A("course",{code:f.code.value,title:f.title.value,blurb:f.blurb.value,price:f.full.value,priceMid:f.mid.value,priceFinal:f.fin.value,accessUntil:f.until.value,finalAt:f.finalAt.value,sort:f.sort.value,active:f.active.checked,spec:f.spec.value,tools:{rooms:tf.rooms.checked,ai:tf.ai.checked,quizzes:tf.quiz.value.split("\n").map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf("|");return i<0?{t:"اختبر نفسك",u:x}:{t:x.slice(0,i).trim(),u:x.slice(i+1).trim()}})}}),()=>go("courses",{course:(c?c.code:f.code.value).trim().toUpperCase()}))},"حفظ التغييرات")),m);
}
async function coursePage(b,c){
  b.append(crumbs([["المواد",()=>go("courses")],[specOf(c),()=>go("courses",{spec:specOf(c)})],[c.code]]),$("div",{class:"dh"},$("h2",{},c.code+" — "+c.title)),courseForm(c));
  const card=$("div",{class:"card"},$("h2",{},"المحاضرات"),$("p",{class:"hint"},"كل محاضرة لها نوع اشتراك (ميدتيرم / فاينل) وفيديوهاتها وملفاتها. اضغط «فتح» تعدّل المحاضرة."));
  const rows=$("div"),m=msg(),n=$("input",{class:"ltr",type:"number",min:1,max:99,style:"width:90px"}),t=$("input",{placeholder:"عنوان المحاضرة الجديدة"});
  card.append(rows,$("h3",{},"محاضرة جديدة"),$("div",{class:"row"},n,$("div",{style:"flex:1;min-width:200px"},t),$("button",{class:"btn sm",onclick:()=>run(m,()=>A("lecture",{course:c.code,n:n.value,title:t.value,minutes:0,part:"mid",free:false,videoRef:"",filesNote:""}),()=>go("courses",{course:c.code,lec:parseInt(n.value)}))},"إضافة")),m);
  b.append(card);
  const r=await A("lectures?course="+c.code);n.value=(r.lectures.at(-1)?.n||0)+1;
  rows.replaceChildren(...(r.lectures.length?r.lectures.map(l=>$("div",{class:"item"},$("div",{class:"t"},$("b",{},l.n+". "+l.title),$("div",{class:"tags",style:"margin-top:4px"},typeTags(l.part),l.free?$("span",{class:"tag warn"},"مجانية"):null,$("span",{class:"tag"},l.video_ref?"🎬 فيه فيديو":"بدون فيديو"),l.minutes?$("span",{class:"tag"},l.minutes+" دقيقة"):null)),
    $("button",{class:"btn alt sm",onclick:()=>go("courses",{course:c.code,lec:l.n})},"فتح"))):[$("p",{class:"hint"},"ما فيه محاضرات للحين.")]));
}
async function lecturePage(b,c){
  const l=(await A("lectures?course="+c.code)).lectures.find(x=>x.n===nav.lec);
  if(!l){nav.lec=0;return coursePage(b,c)}
  const m=msg(),t=$("input",{value:l.title,maxlength:120}),mi=$("input",{class:"ltr",type:"number",min:0,value:l.minutes}),
    cm=$("input",{type:"checkbox",checked:l.part!=="final"}),cf=$("input",{type:"checkbox",checked:l.part==="final"||l.part==="both"}),fr=$("input",{type:"checkbox",checked:!!l.free});
  const save=()=>{if(!cm.checked&&!cf.checked)return say(m,"اختر نوع اشتراك واحد على الأقل.",false);
    const part=cm.checked&&cf.checked?"both":cf.checked?"final":"mid";
    run(m,()=>A("lecture",{course:c.code,n:l.n,title:t.value,minutes:mi.value,part,free:fr.checked,videoRef:l.video_ref||"",filesNote:l.files_note||""}),()=>{l.title=t.value;l.minutes=parseInt(mi.value)||0;l.part=part;l.free=fr.checked?1:0})};
  b.append(crumbs([["المواد",()=>go("courses")],[specOf(c),()=>go("courses",{spec:specOf(c)})],[c.code,()=>go("courses",{course:c.code})],["محاضرة "+l.n]]),
    $("div",{class:"dh"},$("h2",{},"تعديل محاضرة "+l.n+" — "+c.code),$("button",{class:"btn bad sm",onclick:()=>{if(confirm("تحذف المحاضرة "+l.n+" بفيديوهاتها وملفاتها؟"))run(m,()=>A("lecture-delete",{course:c.code,n:l.n}),()=>go("courses",{course:c.code}))}},"حذف المحاضرة")),
    $("div",{class:"card"},
      $("div",{class:"grid2"},$("div",{},$("label",{},"العنوان"),t),$("div",{},$("label",{},"نوع الاشتراك"),$("div",{class:"chk"},$("label",{class:"chip"},cm,"الميدتيرم"),$("label",{class:"chip"},cf,"الفاينل")),$("p",{class:"hint",style:"margin:6px 0 0"},"لو اخترت الاثنين، المحاضرة تنفتح لصاحب الميدتيرم أو الفاينل."))),
      $("div",{class:"grid2"},$("div",{},$("label",{},"المدة (بالدقايق)"),mi),$("div",{},$("label",{},"مجانية؟"),$("label",{class:"chip"},fr,"مجانية لأي طالب مسجّل"))),
      $("div",{class:"row",style:"margin-top:14px"},$("button",{class:"btn",onclick:save},"حفظ التغييرات")),m),
    mediaPanel(l,c.code,m,()=>shell()));
}
async function vSettings(b){b.append($("div",{class:"dh"},$("h2",{},"الإعدادات")),await mediaSettings())}

// ---------------------------------------------------- فيديو وملفات المحاضرة
const parseT=x=>{const m=/^\s*(?:(\d+):)?(\d{1,2}):(\d{2})\s+(.+?)\s*$/.exec(x);return m?{t:(+m[1]||0)*3600+(+m[2])*60+(+m[3]),title:m[4]}:null};
const fmtT=x=>{const h=Math.floor(x/3600),m=Math.floor(x%3600/60),c=x%60;return (h?h+":"+String(m).padStart(2,"0"):m)+":"+String(c).padStart(2,"0")};
// رفع tus (يدعم الملفات الكبيرة ويكمل لو انقطع النت): قطع 50MB، كل قطعة تنعاد لين 6 مرات
const TUS_CHUNK=50*1024*1024;
function tusPatch(url,offset,blob,onBytes){return new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open("PATCH",url);x.setRequestHeader("Tus-Resumable","1.0.0");x.setRequestHeader("Upload-Offset",String(offset));x.setRequestHeader("Content-Type","application/offset+octet-stream");
  x.upload.onprogress=e=>{if(e.lengthComputable)onBytes(e.loaded)};x.onload=()=>x.status>=200&&x.status<300?ok(parseInt(x.getResponseHeader("Upload-Offset"))||offset+blob.size):no(new Error("HTTP "+x.status));x.onerror=()=>no(new Error("net"));x.ontimeout=()=>no(new Error("net"));x.send(blob)})}
async function tusOffset(url){try{const r=await fetch(url,{method:"HEAD",headers:{"Tus-Resumable":"1.0.0"}});const n=parseInt(r.headers.get("Upload-Offset"));return Number.isFinite(n)?n:null}catch{return null}}
async function tusUpload(file,url,onProgress){
  let off=0;
  while(off<file.size){
    const blob=file.slice(off,Math.min(off+TUS_CHUNK,file.size));let done=false;
    for(let t=0;t<6&&!done;t++){
      try{off=await tusPatch(url,off,blob,b=>onProgress(Math.min(1,(off+b)/file.size)));done=true}
      catch(e){await new Promise(r=>setTimeout(r,1000*(t+1)));const s=await tusOffset(url);if(s!==null&&s>off){off=s;done=true}else if(t===5)throw new Error("انقطع الرفع. أعد المحاولة.")}
    }
    onProgress(off/file.size);
  }
}
function mediaPanel(l,code,m,reload){
  const vinfo=$("p",{class:"hint"}),showInfo=async(el,ref)=>{el.textContent="";if(!/^[a-f0-9]{32}$/.test(ref||""))return;try{const i=(await A("video-info?ref="+ref)).info;if(!i)return;el.textContent="الملف: "+(i.name||"—")+(i.size?" · "+Math.round(i.size/1048576)+" MB":"")+(i.duration?" · "+fmtT(Math.round(i.duration)):"")+" · "+(i.ready?"✔ جاهز":"⏳ يتجهز"+(i.pct?" "+Math.round(i.pct)+"%":""))}catch{}};
  const vid=$("input",{class:"ltr",value:l.video_ref||"",placeholder:"Video UID من Cloudflare Stream",dir:"ltr"}),vt0=$("input",{value:l.video_title||"",placeholder:"عنوان الفيديو الرئيسي (مثال: الجزء الأول: المقدمة)",maxlength:100});
  const xlist=$("div"),xt=$("input",{placeholder:"مثال: الجزء الثاني: الأمثلة",maxlength:100}),xu=$("input",{class:"ltr",dir:"ltr",placeholder:"Video UID"});
  const loadX=async()=>{const r=await A("lecture-videos?lecture="+l.id);xlist.replaceChildren(...(r.videos.length?r.videos.map(v=>{const t=$("input",{value:v.title,"aria-label":"عنوان الفيديو",maxlength:100}),u=$("input",{class:"ltr",dir:"ltr",value:v.video_ref,"aria-label":"Video UID"});return $("div",{class:"item",style:"flex-wrap:wrap;gap:8px"},$("div",{class:"t",style:"flex:1 1 220px"},t,u),$("button",{class:"btn alt sm",onclick:()=>run(pm,()=>A("lecture-video-update",{id:v.id,title:t.value,videoRef:u.value}))},"حفظ"),$("button",{class:"btn bad sm",onclick:()=>{if(confirm("تحذف هالفيديو من المحاضرة؟"))run(pm,()=>A("lecture-video-delete",{id:v.id}),loadX)}},"حذف"))}):[$("p",{class:"hint"},"ما فيه فيديوهات إضافية.")]))};loadX().catch(()=>{});
  let chs=[];try{chs=JSON.parse(l.chapters||"[]")}catch{}
  const ch=$("textarea",{rows:5,class:"ltr",dir:"ltr",placeholder:"0:00 المقدمة\n12:30 المثال الأول\n1:05:00 الخلاصة"},chs.map(c=>fmtT(c.t)+" "+c.title).join("\n"));
  const files=$("div"),pm=msg(),ftitle=$("input",{placeholder:"عنوان الملف (مثال: ملخص الفصل الأول)",maxlength:80}),fin=$("input",{type:"file",accept:".pdf,.docx,.pptx,.xlsx,.zip,.png,.jpg,.jpeg"});
  const loadFiles=async()=>{const r=await A("files?lecture="+l.id);files.replaceChildren(...(r.files.length?r.files.map(f=>{const nm=$("input",{value:f.name,"aria-label":"عنوان الملف",maxlength:80});return $("div",{class:"item",style:"flex-wrap:wrap;gap:8px"},$("div",{class:"t",style:"flex:1 1 220px"},nm,$("small",{},f.kind+" · "+Math.max(1,Math.round(f.size/1024))+" KB · تنزيلات: "+f.downloads)),$("button",{class:"btn alt sm",onclick:()=>run(pm,()=>A("file-rename",{id:f.id,name:nm.value}),async()=>{await loadFiles();await loadRs()})},"حفظ العنوان"),$("button",{class:"btn bad sm",onclick:()=>{if(confirm("تحذف الملف "+f.name+"؟"))run(pm,()=>A("file-delete",{id:f.id}),loadFiles)}},"حذف"))}):[$("p",{class:"hint"},"ما فيه ملفات.")]))};
  const em=$("input",{class:"ltr",dir:"ltr",type:"email",placeholder:"إيميل الطالب"});
  const upload=async()=>{const f=fin.files[0];if(!f)return say(pm,"اختر ملف أول.",false);
    try{say(pm,"جاري الرفع…");const r=await fetch(API+"/api/admin/file-upload?lecture="+l.id+"&name="+encodeURIComponent(f.name)+"&title="+encodeURIComponent(ftitle.value.trim()),{method:"POST",headers:{"X-Admin-Key":KEY.get()},body:f});const j=await r.json().catch(()=>({error:"صار خطأ"}));if(!r.ok)throw new Error(j.error);say(pm,"انرفع الملف.");fin.value="";ftitle.value="";await loadFiles()}catch(e){say(pm,e.message,false)}};
  const vfile=$("input",{type:"file",accept:"video/*,.mp4,.mov,.mkv,.avi,.webm"}),vmin=$("input",{type:"number",class:"ltr",min:1,max:360,value:180,style:"width:90px"}),vprog=$("p",{class:"hint",role:"status"});
  const vtu=$("input",{placeholder:"مثال: الجزء الأول: المقدمة",maxlength:100});
  let busy=false;
  const uploadVideo=async()=>{
    const f=vfile.files[0];if(!f)return say(pm,"اختر ملف الفيديو أول.",false);if(busy)return;busy=true;
    try{
      say(pm,"جاري التجهيز…");const st=await A("video-upload-start",{size:f.size,maxMinutes:vmin.value,name:l.title||f.name});
      say(pm,"جاري الرفع…");const t0=Date.now();
      await tusUpload(f,st.uploadURL,p=>{const mb=Math.round(p*f.size/1048576),tot=Math.round(f.size/1048576),sp=mb/Math.max(1,(Date.now()-t0)/1000);vprog.textContent=`${Math.round(p*100)}% (${mb} من ${tot} ميجا) · ${sp.toFixed(1)} ميجا/ثانية`});
      vprog.textContent="انرفع. جاري الحفظ…";let r;
      if(!l.video_ref){vid.value=st.uid;r=await A("lecture",{course:code,n:l.n,title:l.title,minutes:l.minutes,part:l.part,free:!!l.free,videoRef:st.uid,filesNote:l.files_note||""});l.video_ref=st.uid;if(vtu.value.trim()){await A("video-title",{course:code,n:l.n,title:vtu.value});l.video_title=vtu.value;vt0.value=vtu.value}}
      else{r=await A("lecture-video-add",{lecture:l.id,title:vtu.value.trim()||("فيديو "+f.name),videoRef:st.uid});await loadX()}
      vtu.value="";showInfo(vinfo,vid.value);
      say(pm,"انرفع الفيديو وانحفظ. Cloudflare تجهّزه الحين (ممكن ياخذ دقايق قبل ما يشتغل بالمشغل)."+(r.stream==="ok"?"":" ملاحظة: قفل الفيديو التلقائي ما تأكد."));vprog.textContent="";vfile.value="";
    }catch(e){if(e.message!=="auth")say(pm,e.message,false)}finally{busy=false}
  };
  loadFiles().catch(()=>{});showInfo(vinfo,l.video_ref);
  const rsel=$("select",{id:"rsel"});
  const loadRs=async()=>{const r=await A("files?lecture="+l.id);rsel.replaceChildren(...r.files.map(f=>$("option",{value:f.id},f.name)))};loadRs().catch(()=>{});
  return $("div",{class:"card",style:"margin:6px 0 14px;background:var(--mist)"},
    $("div",{class:"help"},$("b",{},"شنو في هالصفحة؟"),$("ol",{},$("li",{},"الفيديو الرئيسي: عنوانه + رقمه (Video UID) من Cloudflare، أو ترفعه مباشرة من جهازك."),$("li",{},"فيديوهات إضافية: إذا المحاضرة فيها أكثر من فيديو، كل واحد بعنوانه."),$("li",{},"مقاطع المحاضرة: عناوين بوقت تطلع للطالب يقفز لها (مثل 12:30 المثال الأول)."),$("li",{},"الملفات: ملخصات وتمارين للتنزيل، لكل ملف عنوانه."),$("li",{},"إعطاء فرصة تنزيل: بس لو طالب خلّص مرات التنزيل."))),$("h3",{},"الفيديو الرئيسي"),$("label",{},"عنوان الفيديو"),vt0,$("label",{},"Video UID (Cloudflare Stream)"),vid,vinfo,
    $("h3",{style:"margin-top:16px"},"رفع فيديو من جهازك (يدعم الملفات الكبيرة)"),
    $("p",{class:"hint"},"اترك هالصفحة مفتوحة لين يخلص. لو انقطع النت يكمل لحاله. «أقصى طول» ما يغيّر الجودة ولا يقصّ الفيديو: بس يحجز رصيد من Cloudflare بالدقايق، فاكتب رقم أكبر من طول الفيديو بشوي. مثال: فيديو ساعة ونص (90 دقيقة) اكتب 100."),
    $("label",{},"عنوان الفيديو اللي بترفعه"),vtu,vfile,$("div",{class:"row",style:"margin-top:8px;align-items:center"},$("label",{style:"margin:0"},"أقصى طول للفيديو (بالدقايق)"),vmin,$("button",{class:"btn sm",onclick:uploadVideo},"ارفع الفيديو")),vprog,
    $("div",{class:"row",style:"margin-top:8px"},$("button",{class:"btn sm",onclick:()=>run(pm,async()=>{const x=await A("lecture",{course:code,n:l.n,title:l.title,minutes:l.minutes,part:l.part,free:!!l.free,videoRef:vid.value,filesNote:l.files_note||""});await A("video-title",{course:code,n:l.n,title:vt0.value});l.video_title=vt0.value;return x},x=>{l.video_ref=vid.value;showInfo(vinfo,vid.value);if(vid.value)say(pm,x.stream==="ok"?"تم الحفظ. الفيديو صار خاص (يحتاج توكن) ومقيّد بمواقعك.":x.stream==="no-binding"?"تم الحفظ، لكن ما أقدر أقفل الفيديو تلقائياً (ربط Stream غير مفعّل). فعّل Require signed URLs يدوياً.":"تم الحفظ، لكن قفل الفيديو فشل. تأكد إن الـUID صحيح وفعّل Require signed URLs يدوياً.",x.stream==="ok")})},"حفظ الفيديو")),
    $("h3",{style:"margin-top:16px"},"فيديوهات إضافية لنفس المحاضرة"),$("p",{class:"hint"},"كل فيديو له عنوانه ويطلع للطالب في قايمة تحت المشغّل. المقاطع والعلامات وتكملة المكان للفيديو الرئيسي بس."),xlist,
    $("div",{class:"grid"},$("div",{},$("label",{},"عنوان الفيديو الجديد"),xt),$("div",{},$("label",{},"Video UID"),xu)),
    $("div",{class:"row",style:"margin-top:8px"},$("button",{class:"btn sm",onclick:()=>run(pm,()=>A("lecture-video-add",{lecture:l.id,title:xt.value,videoRef:xu.value}),async()=>{xt.value="";xu.value="";await loadX()})},"أضف الفيديو")),
    $("h3",{style:"margin-top:16px"},"مقاطع المحاضرة"),$("p",{class:"hint"},"كل سطر: الوقت ثم العنوان. مثال: 12:30 المثال الأول"),ch,
    $("div",{class:"row",style:"margin-top:8px"},$("button",{class:"btn sm",onclick:()=>{const rows=ch.value.split("\n").filter(x=>x.trim());const parsed=rows.map(parseT);if(parsed.some(x=>!x))return say(pm,"فيه سطر غلط. الصيغة: 12:30 العنوان",false);run(pm,()=>A("chapters",{course:code,n:l.n,chapters:parsed}),()=>{l.chapters=JSON.stringify(parsed)})}},"حفظ المقاطع")),
    $("h3",{style:"margin-top:16px"},"الملفات"),files,
    $("label",{style:"margin-top:8px"},"عنوان الملف"),ftitle,$("div",{class:"row",style:"margin-top:8px"},fin,$("button",{class:"btn sm",onclick:upload},"رفع")),
    $("h3",{style:"margin-top:16px"},"إعطاء طالب فرصة تنزيل ثانية"),
    $("p",{class:"hint"},"كل طالب ينزّل كل ملف 3 مرات بس (تقدر تغيّر الرقم من الإعدادات فوق). إذا خلّصها وطلب منك فرصة ثانية: اختر الملف، اكتب إيميل الطالب، واضغط «إرجاع». هذا ما يلزمك إلا بهالحالة."),
    $("div",{class:"grid"},$("div",{},$("label",{},"الملف"),rsel),$("div",{},$("label",{},"إيميل الطالب"),em)),
    $("div",{class:"row",style:"margin-top:8px"},$("button",{class:"btn alt sm",onclick:()=>run(pm,()=>A("file-reset",{email:em.value,id:rsel.value}))},"إرجاع")),pm);
}
async function mediaSettings(){
  const r=await A("media-settings"),m=msg();
  const ttl=$("input",{class:"ltr",type:"number",min:10,max:240,value:r.media.ttl}),lim=$("input",{class:"ltr",type:"number",min:1,max:50,value:r.media.fileLimit}),ip=$("input",{type:"checkbox",checked:r.media.ipLock}),st=$("input",{type:"checkbox",checked:r.media.stamp});
  return $("div",{class:"card",style:"margin-bottom:14px"},$("h2",{},"إعدادات الفيديو والملفات"),
    $("p",{class:"hint"},"Stream: "+(r.stream?"مجهّز ✔":"مو مجهّز")+" · رفع الفيديو الكبير: "+(r.bigUpload?"مجهّز ✔":"مو مجهّز (يحتاج توكن Stream)")+" · R2 الملفات: "+(r.r2?"مجهّز ✔":"مو مجهّز")),
    $("div",{class:"grid"},$("div",{},$("label",{},"مدة رابط الفيديو (دقيقة)"),ttl),$("div",{},$("label",{},"حد تنزيل الملف لكل طالب"),lim)),
    $("label",{style:"display:flex;gap:8px;align-items:center"},ip,"اربط رابط الفيديو بشبكة الطالب (IP). فعّله بعد التجربة، لأن بعض الجوالات تبدّل الشبكة."),
    $("label",{style:"display:flex;gap:8px;align-items:center"},st,"اختم اسم الطالب على ملفات PDF (يحتاج Workers Paid)"),
    $("div",{class:"row",style:"margin-top:12px"},$("button",{class:"btn sm",onclick:()=>run(m,()=>A("media-settings",{ttl:ttl.value,fileLimit:lim.value,ipLock:ip.checked,stamp:st.checked}))},"حفظ الإعدادات")),m);
}

// ---------------------------------------------------- أكواد الخصم
async function vDisc(b){
  courses=(await A("overview")).courses;const box=$("div"),list=$("div",{class:"card"},$("h2",{},"أكواد الخصم"),$("button",{class:"btn alt sm",onclick:()=>edit(null)},"+ كود جديد")),m0=msg();
  const ds=(await A("discounts")).discounts;
  ds.forEach(d=>{const exp=d.expires&&new Date(d.expires+"T23:59:59+03:00")<new Date(),full=d.max_uses>0&&d.used>=d.max_uses;
    list.append($("div",{class:"item"},$("div",{class:"t"},$("b",{class:"ltr",style:"direction:ltr;display:inline-block"},d.code)," ",$("span",{class:"tag "+(d.active&&!exp&&!full?"on":"warn")},!d.active?"موقوف":exp?"منتهي":full?"مكتمل":"شغّال"),
      $("small",{},`${d.kind==="percent"?d.value+"%":kd(d.value)+" د.ك"} · ${d.course||"كل المواد"} · ${d.scope?SC[d.scope]:"أي جزء"} · استخدام ${d.used}${d.max_uses?" من "+d.max_uses:""}${d.expires?" · ينتهي "+d.expires:""}${d.note?" · "+d.note:""}`)),
      $("div",{class:"row"},$("button",{class:"btn alt sm",onclick:()=>edit(d)},"تعديل"),$("button",{class:"btn bad sm",onclick:()=>{if(confirm("تحذف الكود "+d.code+"؟"))run(m0,()=>A("discount-delete",{code:d.code}),()=>shell())}},"حذف"))))});
  if(!ds.length)list.append($("p",{class:"hint"},"ما فيه أكواد."));
  b.append(list,m0,box);
  function edit(d){
    const f={code:$("input",{class:"ltr",value:d?.code||"",disabled:!!d,maxlength:24,placeholder:"RAMADAN20"}),kind:$("select",{},$("option",{value:"percent"},"نسبة %"),$("option",{value:"fixed"},"مبلغ ثابت (د.ك)")),
      value:$("input",{class:"ltr",inputmode:"decimal",value:d?(d.kind==="percent"?d.value:kd(d.value)):""}),
      course:$("select",{},$("option",{value:""},"كل المواد"),courses.map(c=>$("option",{value:c.code},c.code))),
      scope:$("select",{},$("option",{value:""},"أي جزء"),Object.entries(SC).map(([k,v])=>$("option",{value:k},v))),
      max:$("input",{class:"ltr",type:"number",min:"0",value:d?.max_uses??0}),exp:$("input",{type:"date",class:"ltr",value:d?.expires||""}),note:$("input",{value:d?.note||""}),active:$("input",{type:"checkbox",checked:d?!!d.active:true})};
    if(d){f.kind.value=d.kind;f.course.value=d.course;f.scope.value=d.scope}
    const m=msg();
    box.replaceChildren($("div",{class:"card"},$("h2",{},d?"تعديل "+d.code:"كود جديد"),
      $("div",{class:"grid"},$("div",{},$("label",{},"الكود (إنجليزي)"),f.code),$("div",{},$("label",{},"نوع الخصم"),f.kind),$("div",{},$("label",{},"القيمة"),f.value)),
      $("div",{class:"grid"},$("div",{},$("label",{},"المادة"),f.course),$("div",{},$("label",{},"الجزء"),f.scope),$("div",{},$("label",{},"عدد الاستخدامات (0 = بدون حد)"),f.max),$("div",{},$("label",{},"ينتهي بتاريخ"),f.exp)),
      $("label",{},"ملاحظة لنفسك"),f.note,$("label",{},$("span",{},"الكود شغّال  "),f.active),
      $("p",{class:"hint"},"كل طالب يستخدم الكود مرة وحدة. الاستخدام ينحسب لما يدفع، مو لما يكتب الكود."),
      $("div",{class:"row",style:"margin-top:12px"},$("button",{class:"btn",onclick:()=>run(m,()=>A("discount",{code:f.code.value,kind:f.kind.value,value:f.value.value,course:f.course.value,scope:f.scope.value,maxUses:f.max.value,expires:f.exp.value,note:f.note.value,active:f.active.checked}),()=>shell())},"حفظ")),m));
  }
}

// ---------------------------------------------------- الدفعات والتقسيط
async function vPay(b){
  const s=(await A("settings")).inst,o=await A("orders");
  const f={on:$("input",{type:"checkbox",checked:s.on}),count:$("input",{class:"ltr",type:"number",min:"2",max:"6",value:s.count}),gap:$("input",{class:"ltr",type:"number",min:"7",max:"90",value:s.gap}),min:$("input",{class:"ltr",type:"number",min:"1",max:"5",value:s.min})},m=msg();
  b.append($("div",{class:"card"},$("h2",{},"إعدادات التقسيط"),
    $("label",{},$("span",{},"التقسيط شغّال  "),f.on),
    $("div",{class:"grid"},$("div",{},$("label",{},"عدد الدفعات"),f.count),$("div",{},$("label",{},"كل كم يوم"),f.gap),$("div",{},$("label",{},"أقل عدد مواد للتقسيط"),f.min)),
    $("p",{class:"hint"},"الدفعة الأولى وقت الاشتراك وتفتح المواد، والباقي تنسدد من صفحة موادي. لو الدفعة تأخرت يبقى الاشتراك مفتوح، وتطلع هنا بالمتأخرين."),
    $("div",{class:"row",style:"margin-top:10px"},$("button",{class:"btn",onclick:()=>run(m,()=>A("settings",{on:f.on.checked,count:f.count.value,gap:f.gap.value,min:f.min.value}))},"حفظ")),m));
  const mm=msg(),od=$("div",{class:"card"},$("h2",{},"دفعات متأخرة ("+o.overdue.length+")"));
  if(!o.overdue.length)od.append($("p",{class:"hint"},"ما فيه متأخرين."));
  o.overdue.forEach(i=>od.append($("div",{class:"item"},$("div",{class:"t"},$("b",{},i.name),$("small",{},`دفعة ${i.seq} · ${kd(i.amount_fils)} د.ك · كانت بتاريخ ${day(i.due_at)} · ${i.email}`)),
    $("div",{class:"row"},$("a",{class:"btn alt sm",style:"text-decoration:none",href:"https://wa.me/965"+i.phone,target:"_blank",rel:"noopener"},"واتساب"),$("button",{class:"btn sm",onclick:()=>run(mm,()=>A("inst",{id:i.id,paid:true}),()=>shell())},"تم الدفع")))));
  od.append(mm);
  const rc=$("div",{class:"card"},$("h2",{},"آخر الطلبات"));
  if(!o.recent.length)rc.append($("p",{class:"hint"},"ما فيه طلبات للحين."));
  o.recent.forEach(r=>rc.append($("div",{class:"item"},$("div",{class:"t"},$("b",{},r.name),$("small",{},`${r.items.split(" ").map(x=>{const[c,s]=x.split(":");return c+" "+SC[s]}).join(" + ")} · ${day(r.created)}${r.discount_code?" · كود "+r.discount_code:""}${r.test?" · تجربة":""}`)),
    $("div",{class:"row"},$("b",{},kd(r.total_fils)+" د.ك"),$("span",{class:"tag "+(r.status==="done"?"on":"")},r.n_inst>1?`${r.paid} من ${r.n_inst} دفعات`:"دفعة وحدة")))));
  b.append(od,rc);
}

// ---------------------------------------------------- الطلاب
async function vUsers(b){
  courses=(await A("overview")).courses;
  const q=$("input",{placeholder:"ابحث بالاسم أو الإيميل أو الرقم"}),res=$("div"),m=msg();
  const g={email:$("input",{class:"ltr",type:"email",placeholder:"إيميل الطالب"}),course:$("select",{},courses.map(c=>$("option",{value:c.code},c.code))),parts:$("select",{},Object.entries(SC).reverse().map(([k,v])=>$("option",{value:k},v))),ends:$("input",{type:"date",class:"ltr"})};
  g.parts.value="full";
  async function search(){const r=await A("users?q="+encodeURIComponent(q.value));res.replaceChildren(...r.users.map(u=>$("div",{class:"item"},
    $("div",{class:"t"},$("b",{},u.first+" "+u.last)," ",u.tester?$("span",{class:"tag on"},"مختبر"):null," ",u.banned?$("span",{class:"tag warn"},"موقوف"):null,$("small",{class:"ltr",style:"direction:ltr;text-align:right"},u.email+" · "+u.phone)),
    $("div",{class:"row"},$("button",{class:"btn alt sm",onclick:()=>{g.email.value=u.email;g.email.scrollIntoView({block:"center"})}},"اختاره"),
      $("button",{class:"btn alt sm",onclick:()=>run(m,()=>A("tester",{email:u.email,on:!u.tester}),search)},u.tester?"شيل مختبر":"خله مختبر"),
      $("button",{class:"btn bad sm",onclick:()=>run(m,()=>A("ban",{email:u.email,on:!u.banned}),search)},u.banned?"فك الإيقاف":"أوقف")))))}
  b.append($("div",{class:"card"},$("h2",{},"منح أو إلغاء اشتراك"),$("p",{class:"hint"},"للطالب اللي دفع تحويل أو نقد، أو للتجربة. التاريخ فاضي = نهاية المادة."),
    $("div",{class:"grid"},$("div",{},$("label",{},"الطالب"),g.email),$("div",{},$("label",{},"المادة"),g.course),$("div",{},$("label",{},"الجزء"),g.parts),$("div",{},$("label",{},"ينتهي"),g.ends)),
    $("div",{class:"row",style:"margin-top:12px"},$("button",{class:"btn",onclick:()=>run(m,()=>A("grant",{email:g.email.value,course:g.course.value,parts:g.parts.value,ends:g.ends.value}))},"امنح"),
      $("button",{class:"btn bad",onclick:()=>{if(confirm("تلغي اشتراك "+g.email.value+" بـ"+g.course.value+"؟"))run(m,()=>A("revoke",{email:g.email.value,course:g.course.value}))}},"ألغِ الاشتراك")),m),
    $("div",{class:"card"},$("h2",{},"الطلاب"),$("div",{class:"row"},q,$("button",{class:"btn",onclick:search},"بحث")),res));
  q.addEventListener("keydown",e=>{if(e.key==="Enter")search()});search();
}

if(KEY.get())A("overview").then(shell).catch(()=>{});else login();
})();
