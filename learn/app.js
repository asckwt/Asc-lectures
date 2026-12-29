(()=>{
const $=(t,a={},...k)=>{const e=document.createElement(t);for(const[n,v]of Object.entries(a)){if(n==="class")e.className=v;else if(n.startsWith("on"))e.addEventListener(n.slice(2),v);else if(v===true)e.setAttribute(n,"");else if(v!==false&&v!=null)e.setAttribute(n,v)}for(const c of k.flat())if(c!=null)e.append(c.nodeType?c:document.createTextNode(c));return e};
const store={get(){try{return localStorage.getItem("asc_tok")||""}catch{return""}},set(v){try{v?localStorage.setItem("asc_tok",v):localStorage.removeItem("asc_tok")}catch{}}};
let me=null;
const API=((document.querySelector("meta[name=asc-api]")||{}).content||"").replace(/\/$/,"");
async function api(path,opt={}){
  const h={};if(opt.body)h["Content-Type"]="application/json";const t=store.get();if(t)h.Authorization="Bearer "+t;
  const r=await fetch(API+"/api/"+path,{method:opt.body?"POST":"GET",headers:h,body:opt.body?JSON.stringify(opt.body):undefined});
  const j=await r.json().catch(()=>({error:"صار خطأ، جرّب بعد شوي."}));
  if(!r.ok){const e=new Error(j.error||"صار خطأ");e.status=r.status;e.code=j.code;e.course=j.course;throw e}
  return j;
}
const app=document.getElementById("app"),who=document.getElementById("who");
let teardown=null;
const show=(...n)=>{if(teardown){try{teardown()}catch{}teardown=null}const b=n.filter(x=>x&&x.classList&&x.classList.contains("bleed")),r=n.filter(x=>x&&!b.includes(x));app.replaceChildren(...b,$("div",{class:"wrap"},...r));window.scrollTo(0,0)};
const cartGet=()=>{try{const a=JSON.parse(sessionStorage.getItem("asc_cart")||"[]");return Array.isArray(a)?a:[]}catch{return[]}};
const cartSet=a=>{try{sessionStorage.setItem("asc_cart",JSON.stringify(a))}catch{}};
const kd=f=>(f/1000).toFixed(3).replace(/\.?0+$/,"")||"0";
const SC={mid:"الميدتيرم",final:"الفاينل",both:"الميدتيرم والفاينل",full:"الكورس كامل"};
const dayAr=ts=>new Date(ts).toLocaleDateString("ar-KW");
function renderWho(){who.replaceChildren();if(!me){const n0=cartGet().length;who.append($("nav",{class:"links"},n0?$("a",{href:"#/cart"},"السلة ("+n0+")"):null),$("button",{class:"btn",style:"padding:6px 14px;min-height:34px",onclick:()=>go("#/login")},"دخول / تسجيل"));return}
  const n=cartGet().length;
  who.append($("nav",{class:"links"},$("a",{href:"#/my"},"موادي"),$("a",{href:"#/help"},"تواصل معنا"),n?$("a",{href:"#/cart"},"السلة ("+n+")"):null),$("span",{},me.first+" "+me.last),$("button",{class:"btn alt",style:"padding:6px 14px;min-height:34px",onclick:async()=>{try{await api("auth/logout",{body:{}})}catch{}store.set("");me=null;renderWho();go("#/login")}},"خروج"))}

// ------------------------------------------------ الدخول والتسجيل
function authView(mode="signup"){
  let step=mode,email="",busy=false;
  const err=$("p",{class:"err",role:"alert"});
  const box=$("div",{class:"card"});
  const f={first:$("input",{autocomplete:"given-name",required:true}),last:$("input",{autocomplete:"family-name",required:true}),
    email:$("input",{type:"email",class:"ltr",autocomplete:"email",inputmode:"email",required:true}),
    phone:$("input",{inputmode:"numeric",autocomplete:"tel-national",maxlength:"8",placeholder:"55512345"})};
  const codeBoxes=[...Array(6)].map((_,i)=>$("input",{inputmode:"numeric",maxlength:"1",autocomplete:i?"off":"one-time-code","aria-label":"الرقم "+(i+1)}));
  codeBoxes.forEach((b,i)=>{b.addEventListener("input",()=>{b.value=b.value.replace(/\D/g,"").slice(-1);if(b.value&&codeBoxes[i+1])codeBoxes[i+1].focus()});b.addEventListener("keydown",e=>{if(e.key==="Backspace"&&!b.value&&codeBoxes[i-1])codeBoxes[i-1].focus()});
    b.addEventListener("paste",e=>{const d=(e.clipboardData.getData("text")||"").replace(/\D/g,"").slice(0,6);if(d.length>1){e.preventDefault();d.split("").forEach((c,j)=>codeBoxes[j]&&(codeBoxes[j].value=c));codeBoxes[Math.min(d.length,5)].focus()}})});
  function draw(){
    err.textContent="";box.replaceChildren();
    if(step==="code"){
      box.append($("h2",{},"اكتب الكود"),$("p",{class:"hint"},"أرسلنا كود من 6 أرقام على "+email+". صالح 10 دقايق."),$("div",{class:"code"},codeBoxes),
        $("div",{class:"row"},$("button",{class:"btn",onclick:verify},"تأكيد ودخول"),$("button",{class:"btn alt",onclick:()=>{step=mode0;draw()}},"غيّر الإيميل")),err);
      setTimeout(()=>codeBoxes[0].focus(),50);return}
    const t=$("div",{class:"tabs",role:"tablist"},["signup","login"].map(m=>$("button",{role:"tab","aria-selected":String(step===m),onclick:()=>{step=m;mode0=m;draw()}},m==="signup"?"تسجيل جديد":"دخول")));
    box.append(t);
    if(step==="signup")box.append($("div",{class:"grid"},$("div",{},$("label",{},"الاسم الأول"),f.first),$("div",{},$("label",{},"اسم العائلة"),f.last)),
      $("label",{},"الإيميل"),f.email,$("label",{},"رقم الجوال (كويتي)"),$("div",{class:"phone"},$("span",{},"+965"),f.phone),
      $("p",{class:"hint"},"اكتب 8 أرقام بدون +965. نستخدمه للتواصل معك بخصوص اشتراكك فقط."));
    else box.append($("label",{},"الإيميل"),f.email);
    box.append($("div",{class:"row",style:"margin-top:18px"},$("button",{class:"btn",id:"go",onclick:start},step==="signup"?"أنشئ الحساب":"أرسل الكود")),err,
      $("p",{class:"hint"},"بدون كلمة سر: نرسل لك كود على إيميلك كل ما دخلت."));
  }
  let mode0=mode;
  async function start(){
    if(busy)return;busy=true;err.textContent="";
    try{
      email=f.email.value.trim().toLowerCase();
      const body={email,mode:step};if(step==="signup")Object.assign(body,{first:f.first.value,last:f.last.value,phone:f.phone.value});
      const r=await api("auth/start",{body});mode0=step;step="code";draw();
      if(r.devCode){const n=$("div",{class:"banner"},"وضع التجربة: الكود ",$("b",{},r.devCode));box.prepend(n);r.devCode.split("").forEach((c,i)=>codeBoxes[i].value=c)}
    }catch(e){err.textContent=e.message;if(e.code==="exists"){step="login";mode0="login";setTimeout(draw,1200)}}finally{busy=false}
  }
  async function verify(){
    if(busy)return;busy=true;err.textContent="";
    try{const r=await api("auth/verify",{body:{email,code:codeBoxes.map(b=>b.value).join("")}});store.set(r.token);me=r.user;renderWho();const back=sessionStorage.getItem("asc_back");go(back||"#/")}
    catch(e){err.textContent=e.message;if(e.code==="expired"||e.code==="tries"){step=mode0;setTimeout(draw,1500)}}finally{busy=false}
  }
  draw();return box;
}

// ------------------------------------------------ قائمة المواد
const ICON={book:'<svg viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 016.5 3H20v16H6.5A2.5 2.5 0 004 21.5z"/><path d="M4 21.5V5.5M8 7h8"/></svg>',
  plan:'<svg viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v14H4z"/><path d="M4 9h16M9 9v10"/></svg>',
  cal:'<svg viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  doc:'<svg viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l4 4v14H5V3h4z"/><path d="M9 12h6M9 16h4M9 8h2"/></svg>',
  chat:'<svg viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18l1.3-3.7A8 8 0 1 1 8 19z"/><path d="M8 10h8M8 13h5"/></svg>',
  quiz:'<svg viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M12 17h.01"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z"/></svg>',
  arrow:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#07005E" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>'};
const ico=(k)=>{const s=document.createElement("span");s.innerHTML=ICON[k];return s.firstChild};
const ACC=["#F2C94C","#4FD1C0","#D9579F"];
const fdate=s=>{const t=kwDate(s);if(!t)return"";const d=new Date(t);return d.toLocaleDateString("ar-KW",{weekday:"long",day:"numeric",month:"long",timeZone:"Asia/Kuwait"})+(/\d{2}:\d{2}/.test(String(s))?" · "+d.toLocaleTimeString("ar-KW",{hour:"numeric",minute:"2-digit",timeZone:"Asia/Kuwait"}):"")};
const specOf=c=>(c.spec||"").trim()||"مواد أخرى";
const SITE=(document.querySelector("meta[name=asc-site]")||{}).content||"https://www.asckwt.com";
async function home(){
  show($("p",{class:"hint"},"لحظة…"));
  let r;try{r=await api("courses")}catch(e){return show($("div",{class:"card"},e.message))}
  const list=r.courses,now=Date.now();
  const soon=list.map(c=>({c,t:kwDate(c.finalAt)})).filter(x=>x.t>now).sort((x,y)=>x.t-y.t);
  const nx=soon[0];
  const cd=nx?$("div",{class:"cdown"},$("small",{},"أقرب اختبار فاينل"),$("div",{class:"n"},$("b",{},String(Math.max(0,daysLeft(nx.t)))),$("span",{},"يوم")),$("span",{class:"dt"},fdate(nx.c.finalAt)),$("span",{class:"hint"},"موعد فاينل مادتك تلقاه بصفحة المادة. ابدأ المراجعة من الحين.")):null;
  const hero=$("section",{class:"bleed hhero"},$("div",{class:"in"},
    $("div",{class:"txt"},$("span",{class:"pill"},"من 2017 مع طلاب الكويت"),
      $("h1",{},"لا تشيل هم ",$("em",{},"الفاينل"),$("br"),"نراجعها معاك"),
      $("p",{class:"lead"},"محاضرات مسجلة وملفات وملخصات ومساعد ذكي وغرفة مراجعة لكل مادة. نشرح ونعلّم خطوة خطوة، وأول محاضرة مجانية."),
      $("div",{class:"ctas"},$("a",{class:"btn big y",href:"#specs",onclick:e=>{e.preventDefault();const t=document.getElementById("specs");t&&t.scrollIntoView({behavior:"smooth"})}},"تصفح المواد"),$("a",{class:"btn big o",href:SITE+"/rooms/",rel:"noopener"},"معسكر المراجعة"))),
    cd));
  const nodes=[hero];
  const sec=(small,h,id)=>$("div",{class:"sech",id},$("small",{},small),$("h2",{},h));
  if(!list.length)nodes.push($("div",{class:"card",style:"margin-top:28px"},$("h2",{},"المواد قريب"),$("p",{class:"hint"},"المواد بتنفتح هنا أول ما تجهز. تابعنا على انستغرام @asc_kwt.")));
  else{
    const q=$("input",{type:"search",placeholder:"ابحث بكود المادة أو اسمها…","aria-label":"بحث عن مادة",style:"max-width:440px;margin-top:14px"});
    const out=$("div");
    const draw=()=>{
      const s=q.value.trim().toLowerCase(),res=[];
      const f=list.filter(c=>!s||(c.code+" "+c.title+" "+(c.spec||"")).toLowerCase().includes(s));
      const mine=f.filter(c=>c.subscribed);
      if(mine.length)res.push($("h2",{class:"sec-h"},"موادك"),$("div",{class:"cards3"},mine.map(courseCard)));
      if(s){if(f.length)res.push($("div",{class:"cards3",style:"margin-top:16px"},f.filter(c=>!c.subscribed).map(courseCard)));else res.push($("p",{class:"hint"},"ما لقينا مادة بهالاسم."))}
      else{const by=new Map();list.forEach(c=>{const k=specOf(c);if(!by.has(k))by.set(k,[]);by.get(k).push(c)});
        const sp=$("div",{class:"specs"},[...by.entries()].sort((x,y)=>(x[0]==="مواد أخرى")-(y[0]==="مواد أخرى")).map(([k,v],i)=>
          $("a",{class:"spec",href:"#/s/"+encodeURIComponent(k)},$("span",{class:"ic",style:"background:"+ACC[i%3]},ico("book")),$("h3",{},k),$("span",{class:"cnt"},v.length+" "+(v.length>2&&v.length<11?"مواد":"مادة")),
            $("div",{class:"chips2"},v.slice(0,3).map(c=>$("span",{},c.code))),$("span",{class:"go"},"عرض المواد ",ico("arrow")))));
        res.push(sp)}
      out.replaceChildren(...res);
    };
    q.addEventListener("input",draw);draw();
    nodes.push(sec("التخصصات","اختر تخصصك وابدأ","specs"),q,$("div",{style:"margin-top:18px"},out));
  }
  const tl=(i,t,d,u)=>$("a",{class:"tool",href:SITE+u,rel:"noopener"},$("span",{class:"ic"},ico(i)),$("span",{},$("b",{},t),$("small",{},d)));
  const big=(i,t,d,u,cls,go)=>$("a",{class:"bigbox "+cls,href:SITE+u,rel:"noopener"},$("span",{class:"ic"},ico(i)),$("b",{},t),$("small",{},d),$("span",{class:"go"},go));
  nodes.push(sec("أدوات الطالب","كل شي تحتاجه بمكان واحد","tools"),
    $("div",{class:"bentoL"},big("chat","معسكر المراجعة","غرفة مراجعة لكل مادة مع زملائك: اسأل وجاوب وشارك ملخصاتك.","/rooms/","navyb","ادخل المعسكر ←"),big("play","خطة الفاينل","جدول مذاكرة يومي لفاينلك، تحفظه PDF ومساعد يجاوب أسئلتك.","/final-plan/","tealb","سوّ خطتك ←")),
    $("div",{class:"grph"},$("h3",{},"🎯 جهّز للاختبار"),$("span",{},"قبل الميد والفاينل")),$("div",{class:"tools"},[tl("quiz","حل كويز","ارفع الكويز وتجيك الإجابة","/quiz/"),tl("doc","نماذج الاختبارات","نماذج الميد والفاينل بصيغة PDF","/exams/")]),
    $("div",{class:"grph"},$("h3",{},"🗓️ نظّم دراستك"),$("span",{},"مواعيد وخطط")),$("div",{class:"tools"},[tl("plan","الخطط الدراسية","خطة كل تخصص جاهزة تحفظها","/plans/"),tl("cal","تقويم الجامعة","مواعيد الفصل الدراسي","/ics/")]));
  nodes.push(sec("البداية","كيف تبدأ؟"),$("div",{class:"steps"},[["1","اختار مادتك","من تخصصك، وشوف موعد الفاينل ومحتوى المادة."],["2","اشترك","ادفع بكي نت أو فيزا/ماستر، وتنفتح لك المادة على طول."],["3","ذاكر","شوف المحاضرات المسجلة، نزّل الملفات، واسأل المساعد."]].map(([n,t,d])=>$("div",{class:"step"},$("span",{class:"no"},n),$("b",{},t),$("span",{},d)))));
  if(soon.length)nodes.push(sec("المواعيد","فاينلها قريب"),$("div",{class:"soonrow"},soon.slice(0,6).map(({c})=>$("a",{class:"sn",href:"#/c/"+c.code},$("span",{class:"c"},c.code),$("span",{class:"t"},c.title),$("span",{class:"d"},fdate(c.finalAt))))));
  show(...nodes);
}
function courseCard(c){
  const st=c.subscribed?(c.owned.mid&&c.owned.final?"أنت مشترك":"مشترك بـ"+(c.owned.mid?"الميدتيرم":"الفاينل")):"";
  return $("div",{class:"cc"},$("div",{class:"top2"},$("span",{class:"code"},c.code),st?$("span",{class:"tag free"},st):null),$("span",{class:"nm"},c.title),c.finalAt?$("span",{class:"fn"},"الفاينل: "+fdate(c.finalAt)):null,
    $("div",{class:"bot"},$("span",{class:"pr"},c.subscribed?"":c.price+" د.ك"),$("a",{class:"btn "+(c.subscribed?"":"yellow"),style:"min-height:42px;padding:8px 22px",href:"#/c/"+c.code},c.subscribed?"افتح":"عرض المادة")));
}
async function specPage(name){
  show($("p",{class:"hint"},"لحظة…"));
  let r;try{r=await api("courses")}catch(e){return show($("div",{class:"card"},e.message))}
  const v=r.courses.filter(c=>specOf(c)===name);
  const hero=$("section",{class:"bleed phero"},$("div",{class:"in"},$("div",{class:"crumb"},$("a",{href:"#/"},"الرئيسية"),$("span",{},"‹"),$("span",{},"التخصصات"),$("span",{},"‹"),$("span",{},name)),$("h1",{},name),$("p",{},"اختار مادتك وشوف موعد فاينلها ومحتواها.")));
  if(!v.length)return show(hero,$("div",{class:"card"},"ما فيه مواد بهالتخصص حالياً. ",$("a",{href:"#/"},"ارجع للرئيسية")));
  const s=$("input",{type:"search",placeholder:"ابحث بهالتخصص…","aria-label":"بحث",style:"max-width:420px"}),out=$("div");
  const draw=()=>{const t=s.value.trim().toLowerCase(),f=v.filter(c=>!t||(c.code+" "+c.title).toLowerCase().includes(t));out.replaceChildren(f.length?$("div",{class:"cards3"},f.map(courseCard)):$("p",{class:"hint"},"ما لقينا مادة بهالاسم."))};
  s.addEventListener("input",draw);draw();
  show(hero,$("div",{style:"margin:0 0 18px"},s,$("span",{class:"hint",style:"margin-inline-start:12px"},v.length+" مادة")),out);
}

// ------------------------------------------------ صفحة المادة
function payBanner(nodes){
  const q=new URLSearchParams(location.search).get("pay");
  if(!q)return;history.replaceState(null,"",location.pathname+location.hash);
  if(q==="ok"){cartSet([]);renderWho()}
  nodes.push($("div",{class:"banner"},q==="ok"?"تم الدفع وانفتحت لك المادة. بالتوفيق!":"ما تم الدفع. إذا انخصم منك مبلغ، راسلنا واتساب ونتأكد."));
}
const newsCard=list=>$("section",{class:"card",style:"margin:16px 0"},$("h2",{style:"margin-bottom:8px"},"📢 إعلانات"),...list.map(n=>$("div",{style:"padding:10px 0;border-top:1px solid var(--line)"},$("b",{},(n.pinned?"📌 ":"")+n.title),n.course?null:$("span",{class:"tag",style:"margin-inline-start:8px"},"عام"),n.body?$("p",{style:"margin:4px 0 0;white-space:pre-wrap"},n.body):null,$("small",{class:"hint",style:"display:block"},dayAr(n.at)))));
const kwDate=s=>{const m=String(s||"").match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);return m?Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]||"23"}:${m[5]||"59"}:00+03:00`):0};
const daysLeft=ts=>Math.ceil((ts-Date.now())/864e5);
async function course(code){
  show($("p",{class:"hint"},"لحظة…"));
  let r;try{r=await api("course?c="+encodeURIComponent(code))}catch(e){return show($("div",{class:"card"},e.status===404?"المادة غير متاحة حالياً.":e.message))}
  const c=r.course,o=r.owned,nodes=[],payMsg=$("p",{class:"err",role:"alert"});
  setAssist({course:c.code,lecture:0,info:r.assist});
  payBanner(nodes);
  if(r.pay&&r.pay.test)nodes.push($("div",{class:"banner"},"وضع تجربة الدفع: ما ينخصم فلوس حقيقية. استخدم بطاقة تجريبية من ماي فاتورة."));
  if(!c.active)nodes.push($("div",{class:"banner"},"المادة مخفية عن الطلاب (وضع التجربة)."));
  const avail=[];
  if(c.prices.mid>0&&!o.mid)avail.push("mid");
  if(c.prices.final>0&&!o.final)avail.push("final");
  if(c.prices.full>0&&!o.mid&&!o.final)avail.push("full");
  let pick=avail.includes("full")?"full":avail[0]||"";
  const ft=kwDate(c.finalAt),fl=ft?daysLeft(ft):null;
  const info=$("div",{class:"cinfo"},$("div",{class:"crumb"},$("span",{class:"code"},c.code),$("a",{href:"#/"},"المواد"),$("span",{},"‹"),$("a",{href:"#/s/"+encodeURIComponent(specOf(c))},specOf(c))),
    $("h1",{dir:"auto"},c.title),c.blurb?$("p",{style:"color:#d9d6f5;margin:0;font-size:18px;line-height:1.8"},c.blurb):$("p",{style:"color:#d9d6f5;margin:0;font-size:18px;line-height:1.8"},"نشرح ونعلّمك المادة خطوة خطوة: محاضرات مسجلة، ملفات وملخصات، مساعد يجاوب أسئلتك، وغرفة مراجعة مع طلاب المادة."),
    ft?$("div",{class:"fchip"},$("span",{class:"a"},"الفاينل: "+fdate(c.finalAt)),fl>=0?$("span",{class:"b"},fl===0?"اليوم":"باقي "+fl+" يوم"):null):null);
  const hero=$("aside",{class:"caside"});
  const freeL=r.lectures.find(l=>l.free);
  const owned=[o.mid?"الميدتيرم":null,o.final?"الفاينل":null].filter(Boolean);
  if(!owned.length&&freeL)hero.append($("a",{class:"free",href:"#/l/"+freeL.id},$("span",{"aria-hidden":"true"},"▶"),"أول محاضرة مجانية، جرّبها قبل ما تشترك"));
  if(owned.length)hero.append($("div",{class:"row",style:"margin-top:14px"},$("span",{class:"tag free"},"أنت مشترك بـ"+owned.join(" و")+(r.subEnds?" حتى "+dayAr(r.subEnds):""))));
  if(avail.length){
    const grid=$("div",{class:"opts",role:"radiogroup","aria-label":"اختار اللي تبيه"});
    const save=c.prices.mid+c.prices.final-c.prices.full;
    const draw=()=>grid.replaceChildren(...avail.map(k=>{
      const inp=$("input",{type:"radio",name:"scope",value:k,checked:pick===k,onchange:()=>{pick=k;draw()}});
      return $("label",{class:"opt"+(pick===k?" on":"")},inp,$("b",{},SC[k]),$("span",{class:"p"},kd(c.prices[k])+" د.ك"),
        k==="full"&&save>0?$("small",{},"توفّر "+kd(save)+" د.ك"):$("small",{},k==="mid"?"محاضرات وملفات الميدتيرم":"محاضرات وملفات الفاينل"))}));
    draw();
    const btn=$("button",{class:"btn yellow",disabled:!r.pay.enabled,onclick:()=>{const cart=cartGet().filter(i=>i.course!==c.code);cart.push({course:c.code,scope:pick});cartSet(cart);renderWho();if(!me){sessionStorage.setItem("asc_back","#/cart");return go("#/login")}go("#/cart")}},me?"أكمل للدفع":"سجّل واشترك");
    hero.append($("span",{class:"hint",style:"font-weight:700"},"اشتراك المادة"),grid,btn,$("span",{class:"note"},r.pay.enabled?(me?"الدفع: كي نت · فيزا · ماستر · تقدر تضيف مواد ثانية قبل الدفع":"بتسوي حسابك بدقيقة (إيميل ورقم جوال) وتكمل الدفع. الدفع: كي نت · فيزا · ماستر"):"الدفع ما تفعّل للحين"));
  }else if(!owned.length)hero.append($("p",{style:"margin-top:14px"},"الأسعار ما انحددت للحين."));
  if(!r.subscribed&&avail.length)hero.append($("div",{style:"border-top:1px solid var(--line);padding-top:14px"},$("b",{style:"display:block;margin-bottom:8px;color:var(--navy)"},"اللي تحصل عليه بعد الاشتراك"),$("ul",{},["محاضرات مسجلة بجودة عالية","ملفات وملخصات المادة",r.assist?"مساعد ذكي يجاوب أسئلتك":null,"اختبر نفسك وغرفة مراجعة مع طلاب المادة"].filter(Boolean).map(t=>$("li",{},t)))));
  if(r.subscribed){const nl=r.lectures.find(l=>!l.locked&&l.pct<r.donePct)||r.lectures.find(l=>!l.locked);if(nl)hero.append($("a",{class:"btn yellow",href:"#/l/"+nl.id},"كمّل من آخر محاضرة"))}
  const lec=$("section",{class:"card",style:"margin-top:16px"},$("h2",{style:"margin-bottom:6px"},"المحاضرات"));
  if(!r.lectures.length)lec.append($("p",{class:"hint"},"المحاضرات ما انضافت للحين."));
  r.lectures.forEach(l=>{
    const lab=l.free?"مجانية":l.locked?"للمشتركين بـ"+SC[l.part]:SC[l.part];
    const inner=[$("span",{class:"num"},String(l.n)),$("span",{class:"t"},$("b",{},l.title),$("small",{},(l.free?"":SC[l.part]+" · ")+(l.minutes?l.minutes+" دقيقة":""))),$("span",{class:"tag"+(l.free||!l.locked?" free":"")},lab)];
    if(!l.locked&&r.subscribed&&l.pct>0)inner.push($("span",{class:"tag free"},l.pct>=r.donePct?"✔ أكملتها":"شاهدت "+l.pct+"%"));
    lec.append($("div",{class:"lec "+(l.locked?"lock":"open")},l.locked?$("button",{disabled:true,"aria-disabled":"true"},inner):$("button",{onclick:()=>go("#/l/"+l.id)},inner)));
  });
  if(r.subscribed){const open=r.lectures.filter(l=>!l.locked),done=open.filter(l=>l.pct>=r.donePct).length;
    if(open.length)lec.children[0].after($("p",{class:"hint",style:"margin:0 0 8px"},"تقدمك: أكملت "+done+" من "+open.length+" محاضرة"),$("div",{style:"height:8px;border-radius:99px;background:var(--line);overflow:hidden;margin-bottom:12px"},$("div",{style:"height:100%;width:"+Math.round(done*100/open.length)+"%;background:var(--turq)"})))}
  nodes.unshift($("section",{class:"bleed phero chero"},$("div",{class:"in"},info,hero)));
  nodes.push(payMsg);
  if(r.news&&r.news.length)nodes.push(newsCard(r.news));
  nodes.push(lec);
  const T=r.tools;
  if(r.subscribed&&T){
    const bs=[];
    if(T.rooms)bs.push($("a",{class:"btn alt",href:T.roomsUrl,target:"_blank",rel:"noopener",style:"text-decoration:none"},"🏕️ غرفة المراجعة"));
    T.quizzes.forEach(q=>bs.push($("a",{class:"btn alt",href:q.u,target:"_blank",rel:"noopener",style:"text-decoration:none"},"📝 "+q.t)));
    if(bs.length)nodes.push($("section",{class:"card",style:"margin-top:16px"},$("h2",{style:"margin-bottom:10px"},"أدوات المادة"),$("div",{class:"row",style:"flex-wrap:wrap;gap:10px"},...bs)));
  }else if(!r.subscribed)nodes.push($("div",{class:"soon"},["الملفات والملخصات","مساعد المادة","اختبر نفسك","غرفة المراجعة"].map(t=>$("span",{},"🔒 "+t+" — بعد الاشتراك"))));
  show(...nodes);
}

// ------------------------------------------------ السلة والدفع
async function cart(){
  let items=cartGet(),code=sessionStorage.getItem("asc_code")||"",n=1,q=null,busy=false;
  const err=$("p",{class:"err",role:"alert"}),box=$("div");
  if(!items.length)return show($("div",{class:"card"},$("h2",{},"السلة فاضية"),$("p",{},$("a",{href:"#/"},"اختار مادة"))));
  const codeIn=$("input",{class:"ltr",value:code,placeholder:"كود الخصم",autocomplete:"off",autocapitalize:"characters"});
  async function load(){
    err.textContent="";
    try{q=await api("pay/quote",{body:{items,code,installments:n}})}
    catch(e){
      if(e.code==="discount"){err.textContent=e.message;code="";sessionStorage.removeItem("asc_code");return load()}
      if(e.code==="noinst"&&n!==1){n=1;return load()}
      if(e.status===404||e.status===409){items=items.filter(()=>false);cartSet([]);renderWho();return show($("div",{class:"card"},e.message,$("p",{},$("a",{href:"#/"},"ارجع للمواد"))))}
      q=null;err.textContent=e.message;
    }
    draw();
  }
  function draw(){
    box.replaceChildren();if(!q)return;
    const list=$("div",{class:"card"},$("h2",{style:"margin-bottom:8px"},"سلتك"));
    q.items.forEach(i=>list.append($("div",{class:"sum"},$("span",{},$("b",{},i.course)," — "+SC[i.scope],$("br"),$("small",{class:"hint"},i.title)),
      $("span",{class:"row"},kd(i.price)+" د.ك",$("button",{class:"btn alt",style:"padding:2px 10px;min-height:30px",onclick:()=>{items=items.filter(x=>x.course!==i.course);cartSet(items);renderWho();items.length?load():cart()}},"حذف")))));
    list.append($("p",{},$("a",{href:"#/"},"+ أضف مادة ثانية")));
    const cd=$("div",{class:"card",style:"margin-top:14px"},$("h3",{},"عندك كود خصم؟"),$("div",{class:"row"},$("div",{style:"flex:1;min-width:160px"},codeIn),$("button",{class:"btn alt",onclick:()=>{code=codeIn.value.trim();code?sessionStorage.setItem("asc_code",code):sessionStorage.removeItem("asc_code");load()}},"طبّق")),
      q.code?$("p",{class:"hint",style:"color:#0b6b5f"},"انطبق الكود "+q.code):null);
    const sm=$("div",{class:"card",style:"margin-top:14px"},$("div",{class:"sum"},$("span",{},"المجموع"),$("span",{},kd(q.subtotal)+" د.ك")),
      q.discount?$("div",{class:"sum"},$("span",{},"الخصم"),$("span",{},kd(q.discount)+" د.ك")):null,
      $("div",{class:"sum tot"},$("span",{},"الإجمالي"),$("span",{},kd(q.total)+" د.ك")));
    if(q.offer.allowed){
      const mk=(v,title,sub)=>{const inp=$("input",{type:"radio",name:"inst",checked:n===v,onchange:()=>{n=v;load()}});return $("label",{class:"choice"+(n===v?" on":"")},inp,$("span",{},$("b",{},title),$("br"),$("small",{class:"hint"},sub)))};
      const pl=q.offer.plan;
      sm.append($("h3",{style:"margin-top:16px"},"طريقة الدفع"),mk(1,"دفعة وحدة",kd(q.total)+" د.ك الحين"),
        mk(q.offer.count,q.offer.count+" دفعات",pl.map((p,i)=>kd(p.amount)+" د.ك "+(i?"بعد "+Math.round((p.dueAt-pl[0].dueAt)/864e5)+" يوم":"الحين")).join(" · ")),
        $("p",{class:"hint"},"المواد تنفتح كلها بعد الدفعة الأولى. الدفعات الباقية تدفعها من صفحة موادي قبل موعدها."));
    }
    const first=q.plan[0]?q.plan[0].amount:0;
    sm.append($("div",{class:"row",style:"margin-top:16px"},$("button",{class:"btn yellow",id:"paybtn",onclick:pay},q.total===0?"فعّل الاشتراك":"ادفع "+kd(first)+" د.ك")),err,$("p",{class:"hint"},"الدفع عن طريق ماي فاتورة: كي نت · فيزا · ماستر."));
    box.append(list,cd,sm);
  }
  async function pay(e){
    if(busy)return;busy=true;const b=e.currentTarget;b.disabled=true;b.textContent="لحظة…";err.textContent="";
    try{const x=await api("pay/start",{body:{items,code,installments:n}});location.href=x.url}
    catch(er){err.textContent=er.message;b.disabled=false;b.textContent="حاول مرة ثانية";busy=false;if(er.code==="discount"||er.code==="noinst")load()}
  }
  show($("h1",{style:"margin-bottom:14px"},"إتمام الاشتراك"),box);
  load();
}

// ------------------------------------------------ موادي والدفعات
async function mine(){
  show($("p",{class:"hint"},"لحظة…"));
  let r;try{r=await api("my")}catch(e){return show($("div",{class:"card"},e.message))}
  const nodes=[];payBanner(nodes);
  const late=r.orders.flatMap(o=>o.installments).filter(i=>i.overdue);
  if(late.length)nodes.push($("div",{class:"warn"},"عندك "+(late.length>1?late.length+" دفعات متأخرة":"دفعة متأخرة")+". مواديك للحين مفتوحة، بس سدّدها بأقرب وقت."));
  nodes.push($("h1",{style:"margin-bottom:14px"},"موادي"));
  const subs=$("div",{class:"grid"});
  r.subs.forEach(s=>{const pct=s.total?Math.round(s.done*100/s.total):0,fin=kwDate(s.finalAt),dl=fin?daysLeft(fin):0;
    subs.append($("div",{class:"card"},$("a",{href:"#/c/"+s.course,style:"text-decoration:none;color:inherit;display:block"},$("h3",{},s.course),$("p",{style:"margin:4px 0 10px"},s.title)),
    $("div",{class:"row"},s.mid?$("span",{class:"tag free"},"الميدتيرم"):null,s.final?$("span",{class:"tag free"},"الفاينل"):null,dl>0&&dl<=60?$("span",{class:"tag",style:"background:#fff3cd;color:#7a5b00"},"باقي "+dl+" يوم على الفاينل"):null),
    s.total?$("div",{style:"margin-top:12px"},$("div",{class:"hint"},"أكملت "+s.done+" من "+s.total+" محاضرة"),$("div",{style:"height:8px;border-radius:99px;background:var(--line);overflow:hidden;margin-top:4px"},$("div",{style:"height:100%;width:"+pct+"%;background:var(--turq)"}))):null,
    s.next?$("a",{class:"btn yellow",style:"display:block;text-align:center;text-decoration:none;margin-top:12px",href:"#/l/"+s.next.id},(s.next.pct>0?"كمّل من حيث وقفت: ":"ابدأ: ")+"المحاضرة "+s.next.n):null,
    $("p",{class:"hint",style:"margin:8px 0 0"},"ينتهي "+dayAr(s.ends))))});
  if(r.news&&r.news.length)nodes.push(newsCard(r.news));
  nodes.push(r.subs.length?subs:$("div",{class:"card"},"ما اشتركت بأي مادة للحين. ",$("a",{href:"#/"},"شوف المواد")));
  const pm=$("p",{class:"err",role:"alert"});
  const open=r.orders.filter(o=>o.installments.length>1);
  if(open.length){
    nodes.push($("h2",{style:"margin:22px 0 10px"},"الدفعات"));
    open.forEach(o=>{
      const nextId=(o.installments.find(i=>i.status!=="paid")||{}).id;
      nodes.push($("div",{class:"card",style:"margin-bottom:12px"},$("b",{},o.items.map(i=>i.course+" "+SC[i.scope]).join(" + ")),o.discountCode?$("small",{class:"hint"}," · كود "+o.discountCode):null,
        ...o.installments.map(i=>$("div",{class:"sum"},$("span",{},"الدفعة "+i.seq+" · "+kd(i.amount)+" د.ك",$("br"),$("small",{class:"hint"},i.status==="paid"?"انسددت "+dayAr(i.paidAt):"موعدها "+dayAr(i.dueAt)+(i.overdue?" (متأخرة)":""))),
          i.status==="paid"?$("span",{class:"tag free"},"مدفوعة"):i.id===nextId?$("button",{class:"btn"+(i.overdue?" yellow":""),disabled:!r.pay.enabled,onclick:async e=>{const b=e.currentTarget;b.disabled=true;b.textContent="لحظة…";try{const x=await api("pay/next",{body:{inst:i.id}});location.href=x.url}catch(er){b.disabled=false;b.textContent="ادفع";pm.textContent=er.message}}},"ادفع"):$("span",{class:"tag"},"لاحقاً")))));
    });
    nodes.push(pm);
  }
  show(...nodes);
}

// ------------------------------------------------ المحاضرة
const fmtT=x=>{x=Math.max(0,Math.floor(x||0));const h=Math.floor(x/3600),m=Math.floor(x%3600/60),c=x%60;return (h?h+":"+String(m).padStart(2,"0"):m)+":"+String(c).padStart(2,"0")};
const fmtSize=b=>b>=1048576?(b/1048576).toFixed(1)+" MB":Math.max(1,Math.round(b/1024))+" KB";
let sdkP=null;
const loadSdk=()=>window.Stream?Promise.resolve():(sdkP||(sdkP=new Promise((ok,no)=>{const s=document.createElement("script");s.src="https://embed.cloudflarestream.com/embed/sdk.latest.js";s.onload=()=>window.Stream?ok():no(new Error("sdk"));s.onerror=()=>no(new Error("sdk"));document.head.append(s)}).catch(e=>{sdkP=null;throw e})));
const RATES=[0.75,1,1.25,1.5,1.75,2];
const IC={play:'<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',pause:'<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',fs:'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'};

async function lecture(id,vid){
  show($("p",{class:"hint"},"لحظة…"));
  let r;try{r=await api("lecture?id="+id+(vid?"&v="+vid:""))}catch(e){
    if(e.code==="login"){sessionStorage.setItem("asc_back",location.hash);return go("#/login")}
    return show($("div",{class:"card"},e.message,e.code==="subscribe"?$("p",{},$("a",{href:"#/c/"+(e.course||"")},"ارجع لصفحة المادة")):null))}
  setAssist({course:r.lecture.course,lecture:r.lecture.id,info:r.assist});
  const l=r.lecture,v=r.video,wmText=me?(me.first+" "+me.last+" · "+me.phone+" · "+me.email):"";
  const cleanups=[];let player=null;
  const head=[$("p",{},$("a",{href:"#/c/"+l.course},"← "+l.course)),$("h1",{style:"margin:8px 0 14px"},"المحاضرة "+l.n+": "+l.title)];
  const vl=r.videos||[],vcur=vl.find(x=>x.id===r.cur);
  if(vl.length>1&&vcur)head.push($("h2",{style:"margin:0 0 10px;font-size:1.05rem"},vcur.title));
  let stageEl;
  if(!v.ready){
    stageEl=$("div",{class:"video"},$("div",{},!v.has?"الفيديو ما انرفع للحين.":v.why==="limit"?"طلبت الفيديو مرات وايد. جرّب بعد شوي.":"الفيديو قيد التجهيز، يفتح قريب."),$("span",{class:"wm"},wmText));
  }else{
    const st={t:0,dur:0,playing:false,rate:1,tries:0};
    if(AS&&AS.lecture===l.id)AS.getT=()=>st.t;
    const wrap=$("div",{class:"vwrap",tabindex:"0"});
    const big=$("div",{class:"vbig"}),click=$("div",{class:"vclick"},big);
    const wm=$("div",{class:"vwm"},wmText);
    const bPlay=$("button",{class:"vb",title:"تشغيل / إيقاف","aria-label":"تشغيل أو إيقاف"});bPlay.innerHTML=IC.play;big.innerHTML=IC.play.replace(/22/g,"34");
    const bBack=$("button",{class:"vb",title:"رجوع 10 ثواني","aria-label":"رجوع 10 ثواني"},"−10");
    const bFwd=$("button",{class:"vb",title:"تقديم 10 ثواني","aria-label":"تقديم 10 ثواني"},"+10");
    const seek=$("input",{type:"range",min:0,max:1000,value:0,class:"seek",dir:"ltr","aria-label":"شريط الفيديو"});
    const tm=$("span",{class:"tm"},"0:00 / 0:00");
    const bRate=$("button",{class:"vb txt",title:"سرعة التشغيل"},"1x");
    const bMark=$("button",{class:"vb txt",title:"علامة عند هالنقطة","aria-label":"علامة عند هالنقطة"},"🔖",$("span",{class:"lbl"}," علامة"));
    const bFs=$("button",{class:"vb",title:"ملء الشاشة","aria-label":"ملء الشاشة"});bFs.innerHTML=IC.fs;
    const canFs=!!(wrap.requestFullscreen||wrap.webkitRequestFullscreen);
    const bar=$("div",{class:"vbar"},seek,$("div",{class:"vrow"},bPlay,bBack,bFwd,tm,$("span",{class:"sp"}),bRate,bMark,canFs?bFs:null));
    const resume=v.pos>=10?$("div",{class:"vresume"},$("span",{},"كملنا من "+fmtT(v.pos),$("button",{onclick:e=>{e.stopPropagation();resume.remove();st.startAt=0;mount(0,true)}},"ابدأ من الأول"))):null;
    wrap.append(click,wm,bar);if(resume)wrap.append(resume);
    stageEl=wrap;
    st.startAt=v.pos>=10?v.pos:0;
    // مقاطع وعلامات
    const chapBox=$("div",{}),marksBox=$("div",{}),markForm=$("div",{class:"row",style:"margin-top:8px",hidden:true});
    let marks=v.marks.slice();
    const seekTo=(t,play)=>{if(!player)return;try{player.currentTime=t}catch{}if(play)player.play&&player.play().catch(()=>{});st.t=t;upd()};
    const renderChap=()=>{chapBox.replaceChildren(...v.chapters.map((c,i)=>{const n=v.chapters[i+1];const on=st.t>=c.t&&(!n||st.t<n.t);return $("button",{class:"chap"+(on?" on":""),onclick:()=>seekTo(c.t,true)},$("span",{class:"at"},fmtT(c.t)),$("span",{},c.title))}))};
    const renderMarks=()=>{marksBox.replaceChildren(...marks.map(m=>$("span",{class:"mk"},$("button",{onclick:()=>seekTo(m.t,true)},$("b",{},fmtT(m.t))," ",m.note||"علامة"),$("button",{class:"x",title:"احذف","aria-label":"احذف العلامة",onclick:async()=>{try{await api("mark-delete",{body:{id:m.id}});marks=marks.filter(x=>x.id!==m.id);renderMarks()}catch(e){alert(e.message)}}},"×"))))};
    const noteIn=$("input",{type:"text",maxlength:60,placeholder:"اكتب ملاحظة (اختياري)",style:"flex:1;min-width:160px"});
    const okMark=$("button",{class:"btn sm",onclick:async()=>{okMark.disabled=true;try{const j=await api("mark",{body:{id:l.id,t:Math.floor(st.t),note:noteIn.value}});marks.push({id:j.id,t:j.t,note:j.note});marks.sort((a,b)=>a.t-b.t);renderMarks();noteIn.value="";markForm.hidden=true}catch(e){alert(e.message)}okMark.disabled=false}},"احفظ العلامة");
    markForm.append(noteIn,okMark,$("button",{class:"btn alt sm",onclick:()=>{markForm.hidden=true}},"إلغاء"));
    if(r.extra)bMark.style.display="none";
    bMark.onclick=e=>{e.stopPropagation();markForm.hidden=!markForm.hidden;if(!markForm.hidden)noteIn.focus()};
    renderMarks();renderChap();
    // التحكم
    const upd=()=>{
      wrap.classList.toggle("playing",st.playing);bPlay.innerHTML=st.playing?IC.pause:IC.play;
      if(!seek.matches(":active"))seek.value=st.dur?Math.round(st.t/st.dur*1000):0;
      tm.textContent=fmtT(st.t)+" / "+fmtT(st.dur);
      if(v.chapters.length){const ci=v.chapters.reduce((a,c,i)=>st.t>=c.t?i:a,-1);if(ci!==st.ch){st.ch=ci;renderChap()}}
    };
    const toggle=()=>{if(!player)return;if(resume&&resume.isConnected)resume.remove();(st.playing?player.pause():player.play())};
    const save=()=>{if(!r.extra&&st.dur&&st.t>=0)api("progress",{body:{id:l.id,pos:st.t,dur:st.dur}}).catch(()=>{})};
    click.onclick=toggle;bPlay.onclick=e=>{e.stopPropagation();toggle()};
    bBack.onclick=e=>{e.stopPropagation();seekTo(Math.max(0,st.t-10))};
    bFwd.onclick=e=>{e.stopPropagation();seekTo(Math.min(st.dur||1e9,st.t+10))};
    seek.oninput=()=>{if(st.dur){st.t=seek.value/1000*st.dur;upd();tm.textContent=fmtT(st.t)+" / "+fmtT(st.dur)}};
    seek.onchange=()=>{if(st.dur)seekTo(seek.value/1000*st.dur)};
    bRate.onclick=e=>{e.stopPropagation();const i=(RATES.indexOf(st.rate)+1)%RATES.length;st.rate=RATES[i];bRate.textContent=st.rate+"x";if(player)player.playbackRate=st.rate};
    bFs.onclick=e=>{e.stopPropagation();if(document.fullscreenElement||document.webkitFullscreenElement)(document.exitFullscreen||document.webkitExitFullscreen).call(document);else(wrap.requestFullscreen||wrap.webkitRequestFullscreen).call(wrap)};
    click.addEventListener("contextmenu",e=>e.preventDefault());
    wrap.addEventListener("keydown",e=>{if(e.target.tagName==="INPUT"&&e.target.type==="text")return;
      if(e.key===" "||e.key==="k"){e.preventDefault();toggle()}else if(e.key==="ArrowLeft"||e.key==="j"){e.preventDefault();bBack.click()}else if(e.key==="ArrowRight"||e.key==="l"){e.preventDefault();bFwd.click()}else if(e.key==="f"&&canFs)bFs.click()});
    // إخفاء الأزرار أثناء التشغيل
    let idleT=0;const wake=()=>{wrap.classList.remove("idle");clearTimeout(idleT);idleT=setTimeout(()=>{if(st.playing&&!markForm.contains(document.activeElement))wrap.classList.add("idle")},3000)};
    ["pointermove","pointerdown","keydown","touchstart"].forEach(ev=>wrap.addEventListener(ev,wake,{passive:true}));
    // علامة الاسم: تتحرك، ولو انشالت أو انخفت الفيديو يوقف
    const moveWm=()=>{wm.style.left=(3+Math.random()*58)+"%";wm.style.top=(6+Math.random()*78)+"%"};moveWm();
    const wmT=setInterval(moveWm,6500);
    const guard=setInterval(()=>{
      if(!wm.isConnected){wrap.append(wm)}
      const cs=getComputedStyle(wm);
      if(cs.display==="none"||cs.visibility!=="visible"||parseFloat(cs.opacity)<.25||wm.textContent!==wmText||wm.getBoundingClientRect().width<20){
        wm.removeAttribute("style");wm.textContent=wmText;moveWm();
        if(player&&st.playing)player.pause();
        if(!wrap.querySelector(".vmsg"))wrap.append($("div",{class:"vmsg"},$("div",{},$("p",{},"علامة حسابك لازم تبقى ظاهرة فوق الفيديو."),$("button",{class:"btn yellow",onclick:e=>e.currentTarget.closest(".vmsg").remove()},"تمام"))));
      }
    },2500);
    // تركيب المشغّل
    let refreshT=0,saveT=0;
    function mount(startAt,autoplay){
      wrap.querySelectorAll("iframe").forEach(x=>x.remove());
      const q="?controls=false&preload=auto&primaryColor=%23F2C94C&letterboxColor=%23000000&startTime="+Math.floor(startAt)+"s"+(autoplay?"&autoplay=true":"");
      const f=$("iframe",{class:"vframe",src:v.src+q,allow:"autoplay; fullscreen; picture-in-picture; encrypted-media",allowfullscreen:true,referrerpolicy:"origin",title:l.title});
      wrap.prepend(f);st.dur=0;st.t=startAt;st.playing=false;player=null;upd();
      loadSdk().then(()=>{
        const p=window.Stream(f);player=p;
        const ev=(n,fn)=>p.addEventListener(n,fn);
        const meta=()=>{const d=Number(p.duration);if(d>0&&isFinite(d)){st.dur=d;upd()}};
        ev("loadedmetadata",()=>{meta();try{p.playbackRate=st.rate}catch{}});ev("durationchange",meta);
        ev("timeupdate",()=>{st.t=Number(p.currentTime)||0;meta();upd()});
        ev("play",()=>{st.playing=true;upd();wake()});
        ev("pause",()=>{st.playing=false;upd();wrap.classList.remove("idle");save()});
        ev("ended",()=>{st.playing=false;upd();save()});
        ev("error",()=>{wrap.append($("div",{class:"vmsg"},$("div",{},$("p",{},"ما قدرنا نشغّل الفيديو."),$("button",{class:"btn yellow",onclick:()=>location.reload()},"حدّث الصفحة"))))});
      }).catch(()=>{wrap.append($("div",{class:"vmsg"},$("div",{},$("p",{},"المشغّل ما انحمّل. تأكد من النت وحدّث الصفحة."),$("button",{class:"btn yellow",onclick:()=>location.reload()},"حدّث الصفحة"))))});
      // تجديد الرابط قبل ما ينتهي ويكمل من نفس المكان
      clearTimeout(refreshT);refreshT=setTimeout(async()=>{
        try{const j=await api("video-token?id="+l.id+(r.extra?"&v="+r.cur:""));if(j.video.ready){v.src=j.video.src;const was=st.playing,at=st.t;mount(at,was)}}catch{}
      },Math.max(60,(v.ttl||3600)-300)*1000);
    }
    st.mount=mount;
    mount(st.startAt,false);
    saveT=setInterval(()=>{if(st.playing)save()},15000);
    const vis=()=>{if(document.hidden)save()};document.addEventListener("visibilitychange",vis);
    cleanups.push(()=>{save();clearInterval(wmT);clearInterval(guard);clearInterval(saveT);clearTimeout(refreshT);clearTimeout(idleT);document.removeEventListener("visibilitychange",vis)});
    wrap._extras={chapBox,marksBox,markForm};
  }
  const secs=[];
  if(stageEl._extras&&!r.extra){
    const {chapBox,marksBox,markForm}=stageEl._extras;
    secs.push($("div",{class:"card sec"},$("h2",{},"علاماتي"),marksBox,$("p",{class:"hint",style:"margin:0"},"اضغط 🔖 علامة داخل الفيديو عشان تحفظ نقطة ترجع لها."),markForm));
    if(v.chapters.length)secs.push($("div",{class:"card sec"},$("h2",{},"مقاطع المحاضرة"),chapBox));
  }
  if(r.files.length||l.filesNote){
    const rows=r.files.map(f=>{
      const left=$("small",{},"باقي "+f.left+" من مرات التنزيل");
      const b=$("button",{class:"btn sm",disabled:f.left<1||!r.filesReady,onclick:async()=>{
        b.disabled=true;
        try{
          const h={},t=store.get();if(t)h.Authorization="Bearer "+t;
          const res=await fetch(API+"/api/file?id="+f.id,{headers:h});
          if(!res.ok){const j=await res.json().catch(()=>({}));throw new Error(j.error||"ما قدرنا ننزّل الملف.")}
          const blob=await res.blob(),u=URL.createObjectURL(blob),a=document.createElement("a");
          a.href=u;a.download="ASC-"+l.course+"-L"+l.n+"-"+f.id+"."+f.kind;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
          f.left=Math.max(0,f.left-1);left.textContent="باقي "+f.left+" من مرات التنزيل";
        }catch(e){alert(e.message)}
        b.disabled=f.left<1;
      }},"تنزيل");
      return $("div",{class:"fil"},$("div",{class:"ext"},f.kind),$("div",{class:"t"},$("b",{},f.name),$("br"),$("small",{},fmtSize(f.size)+" · "),left),b);
    });
    secs.push($("div",{class:"card sec"},$("h2",{},"ملفات المحاضرة"),...rows,r.files.length&&!r.filesReady?$("p",{class:"hint"},"التنزيل يفتح قريب."):null,!r.files.length?$("p",{class:"hint",style:"margin:0"},l.filesNote):null,r.files.length?$("p",{class:"hint",style:"margin:10px 0 0"},"كل ملف عليه اسم حسابك، وله عدد محدود من مرات التنزيل."):null));
  }
  if(vl.length>1)secs.unshift($("div",{class:"card sec"},$("h2",{},"فيديوهات المحاضرة"),...vl.map((x,i)=>$("button",{class:"btn sm "+(x.id===r.cur?"":"alt"),style:"display:block;width:100%;text-align:right;margin:6px 0","aria-current":x.id===r.cur?"true":null,onclick:()=>go("#/l/"+l.id+(x.id?"/v"+x.id:""))},(i+1)+". "+x.title))));
  show(...head,stageEl,...secs);
  teardown=()=>cleanups.forEach(f=>f());
}

// ------------------------------------------------ التوجيه

// ---------------- مساعد الطالب
let AS=null,askBusy=false;
const askStore={get(c){try{const a=JSON.parse(sessionStorage.getItem("asc_ask_"+c)||"[]");return Array.isArray(a)?a.slice(-24):[]}catch{return[]}},set(c,a){try{sessionStorage.setItem("asc_ask_"+c,JSON.stringify(a.slice(-24)))}catch{}}};
function md(t){const box=$("div"),inl=s=>{const f=document.createDocumentFragment();String(s).split(/(\*\*[^*]+\*\*)/).forEach(p=>{/^\*\*[^*]+\*\*$/.test(p)?f.append($("b",{},p.slice(2,-2))):f.append(p)});return f};let list=null;
  for(const raw of String(t).split("\n")){const l=raw.trimEnd();let m;if(!l.trim()){list=null;continue}
    if((m=l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/))){const ord=/^\s*\d/.test(l);if(!list||list.tagName!==(ord?"OL":"UL")){list=$(ord?"ol":"ul");box.append(list)}list.append($("li",{},inl(m[1])));continue}
    list=null;if((m=l.match(/^#{1,4}\s+(.*)/)))box.append($("h4",{},inl(m[1])));else box.append($("p",{},inl(l)))}
  return box}
function setAssist(a){AS=a&&a.info?a:null;const f=document.getElementById("askfab"),p=document.getElementById("askpanel");
  if(!AS){f&&f.remove();p&&p.remove();return}
  if(!f)document.body.append($("button",{id:"askfab",class:"fab","aria-expanded":"false","aria-controls":"askpanel",onclick:()=>document.getElementById("askpanel")?closeAsk():openAsk()},"🤖 اسأل المساعد"))}
function closeAsk(){const p=document.getElementById("askpanel"),f=document.getElementById("askfab");p&&p.remove();if(f){f.setAttribute("aria-expanded","false");f.focus()}}
function openAsk(){
  if(!AS||document.getElementById("askpanel"))return;
  const {course:cc,lecture:lec,info}=AS,sub=info.mode==="sub",hist=askStore.get(cc),log=$("div",{class:"alog",role:"log","aria-live":"polite"});
  const sugg=sub?(lec?["لخّص لي هالمحاضرة","اشرح لي أهم المفاهيم فيها","اختبرني بسؤال"]:["شنو أهم مواضيع المادة؟","اختبرني بسؤال","كيف أذاكر للميدتيرم؟"]):["شنو يشمل الاشتراك؟","كم السعر وهل فيه تقسيط؟","شنو بالمحاضرة المجانية؟"];
  const ta=$("textarea",{rows:1,maxlength:1200,placeholder:"اكتب سؤالك…","aria-label":"سؤالك للمساعد"}),send=$("button",{class:"btn",type:"submit"},"أرسل");
  const note=$("div",{class:"anote"},"المساعد ممكن يغلط، تأكد من المعلومات المهمة. الأسئلة تنحفظ لتحسين الخدمة.");
  const add=(role,text,id)=>{const b=$("div",{class:"msg "+(role==="user"?"u":role==="assistant"?"a":"e")});if(role==="assistant"){b.append(md(text));if(id){const up=$("button",{type:"button","aria-label":"جواب مفيد","aria-pressed":"false"},"👍"),dn=$("button",{type:"button","aria-label":"جواب مو مفيد","aria-pressed":"false"},"👎");
      const rate=(v,btn)=>{api("ask-feedback",{body:{id,v}}).catch(()=>{});up.setAttribute("aria-pressed",String(v===1));dn.setAttribute("aria-pressed",String(v===-1))};up.onclick=()=>rate(1);dn.onclick=()=>rate(-1);b.append($("div",{class:"fbk"},up,dn))}}else b.append(text);log.append(b);log.scrollTop=log.scrollHeight;return b};
  if(!hist.length)log.append($("div",{class:"msg a"},md(sub?"هلا "+(me?me.first:"")+"! اسألني أي شي عن المادة والمحاضرات، أشرح لك وألخّص وأختبرك.":"هلا "+(me?me.first:"")+"! اسألني عن الاشتراك بالمادة: الأسعار والتقسيط وشنو يحصل الطالب.")),$("div",{class:"chips"},...sugg.map(t=>$("button",{type:"button",onclick:()=>{ta.value=t;form.requestSubmit()}},t))));
  hist.forEach(m=>add(m.role,m.content,m.id));
  async function ask(q){
    if(askBusy||!q.trim())return;askBusy=true;send.disabled=true;
    log.querySelectorAll(".chips").forEach(x=>x.remove());add("user",q);const wait=$("div",{class:"msg a"},$("span",{class:"dots","aria-label":"المساعد يكتب"},$("span"),$("span"),$("span")));log.append(wait);log.scrollTop=log.scrollHeight;
    const prior=hist.filter(m=>m.role==="user"||m.role==="assistant").map(m=>({role:m.role,content:m.content}));
    try{const r=await api("ask",{body:{course:cc,lecture:lec||0,t:AS&&AS.getT?Math.floor(AS.getT()||0):0,q,history:prior.slice(-8)}});wait.remove();hist.push({role:"user",content:q},{role:"assistant",content:r.answer,id:r.id});askStore.set(cc,hist);add("assistant",r.answer,r.id);note.textContent="باقي لك اليوم "+r.left+" أسئلة. المساعد ممكن يغلط، تأكد من المعلومات المهمة.";}
    catch(e){wait.remove();add("error",e.message||"صار خطأ، جرّب بعد شوي.");if(e.code==="login")log.append($("button",{class:"btn",type:"button",style:"margin:6px 0",onclick:()=>{sessionStorage.setItem("asc_back",location.hash);closeAsk();go("#/login")}},"سجّل حساب (مجاني) وكمّل"))}
    askBusy=false;send.disabled=false;ta.focus();
  }
  const form=$("form",{class:"aform",onsubmit:e=>{e.preventDefault();const q=ta.value;ta.value="";ta.style.height="";ask(q)}},ta,send);
  ta.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit()}});
  ta.addEventListener("input",()=>{ta.style.height="46px";ta.style.height=Math.min(110,ta.scrollHeight)+"px"});
  const panel=$("section",{id:"askpanel",class:"apanel",role:"dialog","aria-label":"مساعد المادة"},$("header",{},$("b",{},"🤖 مساعد المادة",$("small",{},sub?"للمشتركين: اسأل عن المادة والمحاضرات":"اسأل عن الاشتراك بالمادة")),$("button",{type:"button","aria-label":"إغلاق",onclick:closeAsk},"✕")),log,form,note);
  panel.addEventListener("keydown",e=>{if(e.key==="Escape")closeAsk()});
  document.body.append(panel);document.getElementById("askfab").setAttribute("aria-expanded","true");ta.focus();
}
function go(h){if(location.hash===h)route();else location.hash=h}

// ------------------------------------------------ تواصل معنا (شكاوى وملاحظات)
async function help(){
  show($("p",{class:"hint"},"لحظة…"));
  let t,mine;try{[t,mine]=await Promise.all([api("tickets"),api("my")])}catch(e){return show($("div",{class:"card"},e.message))}
  const kind=$("select",{},...Object.entries(t.kinds).map(([k,v])=>$("option",{value:k},v))),
    course=$("select",{},$("option",{value:""},"بدون مادة معينة"),...mine.subs.map(x=>$("option",{value:x.course},x.course+" — "+x.title))),
    subj=$("input",{maxlength:100,placeholder:"عنوان قصير"}),text=$("textarea",{rows:5,maxlength:2000,placeholder:"اكتب التفاصيل هنا…",style:"width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line,#ddd);border-radius:12px"}),
    msgEl=$("p",{class:"hint",role:"status"}),btn=$("button",{class:"btn"},"إرسال");
  btn.onclick=async()=>{btn.disabled=true;msgEl.textContent="";
    try{await api("ticket",{body:{kind:kind.value,course:course.value,subject:subj.value,message:text.value}});help()}
    catch(e){msgEl.textContent=e.message;btn.disabled=false}};
  const ST={new:"قيد المراجعة",replied:"تم الرد",closed:"مغلقة"};
  const list=t.tickets.length?t.tickets.map(x=>$("div",{class:"card",style:"margin-top:12px"},
    $("div",{class:"row",style:"justify-content:space-between"},$("b",{},x.subject),$("span",{class:"tag "+(x.status==="new"?"":"free")},ST[x.status])),
    $("p",{class:"hint",style:"margin:4px 0"},(t.kinds[x.kind]||"")+(x.course?" · "+x.course:"")+" · "+dayAr(x.created)),
    $("p",{style:"white-space:pre-wrap;margin:6px 0"},x.message),
    x.reply?$("div",{class:"ok",style:"white-space:pre-wrap"},$("b",{},"رد الإدارة: "),x.reply):null)):[$("p",{class:"hint"},"ما أرسلت أي رسالة للحين.")];
  show($("h1",{style:"margin-bottom:6px"},"تواصل معنا"),$("p",{class:"hint"},"عندك شكوى أو ملاحظة أو مشكلة؟ اكتبها وبنرد عليك هنا."),
    $("div",{class:"card"},$("label",{},"نوع الرسالة"),kind,$("label",{},"المادة (اختياري)"),course,$("label",{},"العنوان"),subj,$("label",{},"التفاصيل"),text,$("div",{class:"row",style:"margin-top:12px"},btn),msgEl),
    $("h2",{style:"margin:22px 0 0"},"رسائلك"),...list);
}
async function route(){
  const h=location.hash||"#/";
  setAssist(null);
  document.getElementById("homebtn").hidden=(h==="#/"||h==="#"||h==="");
  if(!me&&store.get()){try{me=(await api("me")).user}catch{store.set("")}}
  renderWho();
  if(h==="#/login"){if(me)return go("#/");return show($("div",{class:"authw"},authView("signup")))}
  let m;
  if((m=h.match(/^#\/c\/([A-Za-z0-9]{3,12})$/)))return course(m[1].toUpperCase());
  if((m=h.match(/^#\/s\/(.+)$/)))return specPage(decodeURIComponent(m[1]));
  if(!me&&h!=="#/"&&h!==""&&h!=="#"){sessionStorage.setItem("asc_back",h);return go("#/login")}
  if((m=h.match(/^#\/l\/(\d+)(?:\/v(\d+))?$/)))return lecture(m[1],m[2]);
  if(h==="#/cart")return cart();
  if(h==="#/my")return mine();
  if(h==="#/help")return help();
  return home();
}
addEventListener("hashchange",route);route();
})();
