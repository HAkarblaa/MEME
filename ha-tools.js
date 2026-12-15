// Only return plain text and links to existing screens. Actions stay in their
// original forms so a search can never modify stock, payments or orders.
function haText(value){
  return String(value??'').toLowerCase().replace(/[٠-٩۰-۹]/g,c=>String(c.codePointAt(0)%16))
    .replace(/[أإآ]/g,'ا').replace(/[ً-ْ]/g,'').replace(/[٬,]/g,'').trim();
}
function haPeriod(query,today=localDay()){
  const days=query.match(/\d{4}-\d{2}-\d{2}/g);
  if(days){
    if(days.some(d=>!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)||days[0]>days.at(-1))throw Error('Use YYYY-MM-DD → YYYY-MM-DD');
    return [days[0],days.at(-1)];
  }
  if(/yesterday|امس|البارح/.test(query)){
    const d=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);return [d,d];
  }
  if(/today|daily|اليوم|يومي/.test(query))return [today,today];
  if(/week|اسبوع/.test(query))return [new Date(Date.parse(today)-6*86400000).toISOString().slice(0,10),today];
  if(/month|شهر/.test(query))return [today.slice(0,8)+'01',today];
  return ['0000-01-01',today];
}
function haLimits(query){
  const value=re=>{const m=query.match(re);return m?Number(m[1])*(m[2]?1000:1):undefined};
  const range=query.match(/(?:between|بين|من)\s*(\d+)\s*(?:and|الى|و)\s*(\d+)/);
  return [Number(range?.[1])||value(/(?:above|over|from|min|اكثر من|فوك|فوق)\s*(\d+)\s*(الف|k)?/)||0,
    Number(range?.[2])||value(/(?:under|below|budget|max|حتى|اقل من|بحدود|ميزانيتي|لحد|ما يتجاوز|تحت|(?:^|\s)بـ?)\s*(\d+)\s*(الف|k)?/)||Infinity];
}
function haOrders(query,rows,admin){
  const [from,to]=haPeriod(query),[min,max]=haLimits(query.replace(/\d{4}-\d{2}-\d{2}/g,''));
  const statuses={pending:/pending|معلق|انتظار/,confirmed:/confirmed|مؤكد/,preparing:/preparing|تجهيز/,shipped:/shipped|توصيل/,delivered:/delivered|تسليم|مستلم/,cancelled:/cancel|ملغ/};
  const status=Object.keys(statuses).find(k=>statuses[k].test(query));
  const words=query.replace(/(?:between|بين|من)\s*\d+\s*(?:and|الى|و)\s*\d+/g,'').replace(/\d{4}-\d{2}-\d{2}/g,'').replace(/(?:above|over|under|below|budget|min|max|from|حتى|اقل من|اكثر من|فوك|فوق)\s*\d+\s*(?:الف|k)?/g,'')
    .split(/[\s،:]+/).filter(w=>w.length>1&&!/^(orders?|my|me|please|where|is|what|all|list|from|this|of|with|amount|over|last|track|show|find|customer|in|for|location|status|by|today|yesterday|week|month|between|and|to|the|طلبات.*|الطلبات|الطلب|طلب|طلبي|شنو|وصل|اريد|كل|شوف|شوفلي|عرضلي|طلعلي|وين|عرض|اعرض|شلون|حالة|زبون|الزبون|من|الى|في|اليوم|الشهر|الاسبوع|هذا|البارحة|امس|حسب|مبلغ|رقم|بحث)$/.test(w)&&!Object.values(statuses).some(s=>s.test(w)));
  return rows.filter(o=>{
    const date=o.created_at?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baghdad'}).format(new Date(o.created_at)):null;
    const text=haText([o.id,...(admin?[o.name,o.phone,o.province,o.address]:[])].join(' '));
    return (date?date>=from&&date<=to:from==='0000-01-01')&&(!status||o.status===status)&&o.total>=min&&o.total<=max&&words.every(w=>text.includes(w.replace(/^#/,'')));
  });
}
function haReport(query,entries,catalog,stock,today=localDay()){
  const [from,to]=haPeriod(query,today);
  const period=entries.filter(e=>e.day>=from&&e.day<=to);
  const t=operationTotals(period),sold=new Map(),names=new Map();
  for(const e of period){
    if(!['sale','return'].includes(e.kind)||!e.product)continue;
    names.set(e.product,e.name||e.product);
    sold.set(e.product,(sold.get(e.product)||0)+(e.kind==='sale'?1:-1)*Number(e.qty||0));
  }
  const active=catalog.filter(p=>!p.deleted);
  const best=[...sold].filter(([,qty])=>qty>0).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([id,qty])=>names.get(id)+' × '+qty);
  const low=active.filter(p=>stock(p)<=5);
  const slow=active.filter(p=>stock(p)>0&&!(sold.get(p.id)>0));
  const expiring=value=>['soon','expired'].includes(expiryStatus(value));
  const due=new Set((operations.batches||[]).filter(b=>b.qty>0&&expiring(b.expiry)).map(b=>b.product));
  const soon=active.filter(p=>expiring(p.expiry)||due.has(p.id));
  const list=items=>items.slice(0,8).map(p=>p.name+(Number.isFinite(stock(p))?' ('+stock(p)+')':'')).join('، ')||'—';
  const en=/[a-z]/i.test(query)&&!/[ء-ي]/.test(query);
  const lines=[(en?'Recorded ledger':'دفتر الحسابات')+' · '+(from==='0000-01-01'?'…':from)+' → '+to,
    (en?'Net sales':'صافي المبيعات')+' '+t.revenue+' IQD · '+(en?'Cost':'الكلفة')+' '+t.cost,
    (en?'Expenses':'المصاريف')+' '+t.expense+' · '+(en?'Net profit':'صافي الربح')+' '+(t.revenue-t.cost-t.expense)+' IQD',
    (en?'Best sellers':'الأكثر مبيعاً')+' · '+(best.join('، ')||'—'),
    (en?'In stock without net sales':'متوفر بلا مبيعات صافية')+' · '+list(slow),
    (en?'Low stock (≤5)':'مخزون قليل')+' · '+list(low),
    (en?'Expired or due within 30 days':'منتهي أو ينتهي خلال 30 يوم')+' · '+list(soon)];
  if(!period.length)lines.push(en?'No ledger entries in this period.':'لا توجد حركات مالية مسجلة للفترة.');
  if(soon.length)lines.push(en?'Review expiry dates before restocking these products.':'راجع صلاحية هذه المنتجات قبل إعادة الطلب.');
  if(slow.length&&period.length)lines.push((en?'Review demand before reordering ':'راجع الطلب قبل شراء كمية جديدة من ')+slow[0].name);
  if(t.expense>t.revenue-t.cost&&t.expense>0)lines.push(en?'Expenses exceed gross profit. Review the cash ledger.':'المصاريف أعلى من الربح الإجمالي. راجع الصندوق.');
  return lines;
}
const haReportQuery=/تقرير|تقارير|ربح|ارباح|مصاري|مبيعات|مبيعا|بطي|راكد|مخزون|صلاحية|نصيحة|نصيحه|report|profit|expense|sales|best.sell|slow|low stock|expir|advice|inventory/;
const haOrderQuery=/\borders?\b|track|طلباتي|طلبي|الطلبات|طلبات|طلب رقم/;
function haAnswer(raw,admin){
  admin=Boolean(admin&&previewAsManager&&verifiedUser&&cloudReady);
  const query=haText(raw),en=/[a-z]/.test(query)&&!/[ء-ي]/.test(query);
  const lines=[],links=[];
  const add=(text,path)=>links.push({text,path});
  if(admin&&haReportQuery.test(query)){
    lines.push(...haReport(query,operations.entries,products,availableStock));
    add(en?'Reports':'التقارير','operations/reports');
    add(en?'Stock':'المخازن','operations/stock');
  }else if(haOrderQuery.test(query)){
    if(!admin&&(!state.profile||!verifiedUser||previewAsManager))add(en?'Sign in to track orders':'سجّل الدخول لمتابعة طلباتك','login');
    else{
      const rows=haOrders(query,state.orders,admin);
      lines.push((en?'Matching loaded orders':'الطلبات المطابقة المحمّلة')+' · '+rows.length);
      for(const o of rows.slice(0,50))add('#'+o.id+' · '+(admin?o.name+' · ':'')+(en?o.status:orderStatuses[o.status])+' · '+o.total+' IQD','order/'+encodeURIComponent(o.id));
      add(en?'Orders':'الطلبات','orders');
    }
  }else if(!admin&&/delivery|contact|توصيل|تواصل|رقم المتجر/.test(query)){
    lines.push(state.settings.name,(en?'Delivery ':'التوصيل ')+state.settings.delivery+' IQD',state.settings.contact||'');
  }else{
    const modules=[
      [/ادارة الحسابات|الحسابات|accounts/,'manage-accounts','الحسابات'],[/الاقسام|categories/,'manage/categories','الأقسام'],
      [/اعلان|banner/,'manage/banners','الإعلانات'],[/اشعار|notification/,'notifications','الإشعارات'],
      [/اعداد|setting/,'settings','الإعدادات'],[/بلاغ|audit/,'audit','البلاغات'],
      [/مخازن|warehouse/,'operations/stock','المخازن'],[/صندوق|cash/,'operations/cash','الصندوق'],
      [/حسابات|محاسب|accounting/,'operations','المحاسبة'],[/تسويق|marketing/,'operations/marketing','التسويق'],
      [/فاتورة شراء|purchase/,'operations/purchase','فاتورة شراء'],[/فاتورة بيع|invoice/,'operations/sale','فاتورة بيع'],
      [/جرد|count stock/,'operations/count','الجرد'],[/ذمم|debts/,'operations/debts','الذمم'],
      [/نقل مخزني|transfer/,'operations/transfer','تحويل مخزني'],[/مرتجع|return/,'operations/return','مرتجع'],
      [/لوحة|dashboard/,'manage','الإدارة']
    ];
    const target=admin&&modules.find(([re])=>re.test(query));
    if(target)add(en?'Open '+target[1]:target[2],target[1]);
    else {
      const [min,max]=haLimits(query);
      const terms=query.replace(/\b(under|budget|compare|with|for|find|search|about|show|recommend|edit|products?|the|and)\b/g,' ').split(/[\s،+]+/).filter(w=>w.length>=2&&!/^\d+$/.test(w));
      const compare=/compare|قارن|فرق/.test(query);
      const hits=products.filter(p=>!p.deleted&&(admin||productVisible(p)&&availableStock(p)>0)&&p.price>=min&&p.price<=max).map(p=>{
        const text=haText([p.name,p.nameEn,p.brand,p.description,p.descriptionEn,p.skin,p.coverage,p.type,p.shadeName,p.usage,categories.find(c=>c[0]===p.category)?.[1]].join(' '));
        return {p,score:terms.filter(w=>text.includes(w)).length};
      }).sort((a,b)=>b.score-a.score);
      const found=hits.some(h=>h.score)?hits.filter(h=>h.score):hits.filter(()=>max<Infinity||/recommend|اريد|رشح|منتجات|products|available/.test(query));
      if(compare&&found.length>1){
        const [a,b]=found.map(h=>h.p);
        const difference=Math.abs(a.price-b.price);
        lines.push(difference?(a.price<b.price?a.name:b.name)+(en?' costs less by ':' أرخص بفارق ')+difference+' IQD':(en?'Both have the same price.':'السعر متساوٍ.'));
      }
      for(const {p} of found.slice(0,compare?3:12)){
        const label=[p.name,p.brand,p.price+' IQD',Number.isFinite(availableStock(p))?(en?'Available ':'المتوفر ')+availableStock(p):'',p.size,p.skin,p.coverage,p.shadeName,compare||/details|usage|how|استخدام|تفاصيل/.test(query)?[p.description,p.usage].filter(Boolean).join(' · '):''].filter(Boolean).join(' · ');
        add(label,(admin?'manage/products:':'product/')+encodeURIComponent(p.id));
      }
      if(!links.length)lines.push(en?'No matching available products.':'ماكو منتجات مطابقة حالياً.');
      if(admin)add(en?'Organize products':'ترتيب وتعديل المنتجات','manage/products');
    }
  }
  return {lines,links};
}

// Speech-to-text writes Iraqi prices as words ("ثلاث تالاف ونص"). The server only accepts
// numbers that appear as digits in the request, so turn spoken numbers into digits first.
const haNumberWords=(()=>{
  const words={};
  const set=(value,...names)=>{for(const name of names)words[name]=value};
  set(1,'واحد','وحده','وحدة');set(2,'اثنين','اثنان','ثنين','اثنتين');
  set(3,'ثلاث','ثلاثه','ثلاثة','تلاث','تلاثه','تلاثة');set(4,'اربع','اربعه','اربعة');
  set(5,'خمس','خمسه','خمسة');set(6,'ست','سته','ستة');set(7,'سبع','سبعه','سبعة');
  set(8,'ثمان','ثماني','ثمانيه','ثمانية','ثمن','ثمنيه','ثمنية','تمن','تمنيه','تمنية');
  set(9,'تسع','تسعه','تسعة');set(10,'عشر','عشره','عشرة');
  set(11,'احدعش','حدعش','احدى عشر');set(12,'اثنعش','ثنعش','اطنعش');set(13,'ثلثطعش','ثلطعش','تلطعش','ثلاثطعش','ثلثعش');
  set(14,'اربعطعش','اربعتعش');set(15,'خمسطعش','خمستعش');set(16,'سطعش','ستطعش','ستعش');
  set(17,'سبعطعش','سبعتعش');set(18,'ثمنطعش','ثمنتعش','تمنطعش');set(19,'تسعطعش','تسعتعش');
  set(20,'عشرين','عشرون');set(30,'ثلاثين','تلاثين','ثلاثون');set(40,'اربعين','اربعون');
  set(50,'خمسين','خمسون');set(60,'ستين','ستون');set(70,'سبعين','سبعون');
  set(80,'ثمانين','ثمنين','تمانين','ثمانون');set(90,'تسعين','تسعون');
  set(100,'مية','ميه','مئة','مئه','مائة','ماية');set(200,'ميتين','مئتين','مائتين','ميتان');
  for(const [n,stems] of [[3,['ثلاث','ثلث','تلث']],[4,['اربع','ربع']],[5,['خمس']],[6,['ست']],[7,['سبع']],[8,['ثمان','ثمن','تمن']],[9,['تسع']]])
    for(const stem of stems)set(n*100,stem+'مية',stem+'ميه',stem+'مئة',stem+'مئه',stem+'مائة');
  return words;
})();
function haNumbersToDigits(raw){
  const parts=String(raw??'').replace(/[٠-٩۰-۹]/g,c=>String(c.codePointAt(0)%16)).replace(/(\d)[٬,](?=\d{3}(?!\d))/g,'$1')
    .replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').split(/(\s+)/);
  const out=[];
  let run=null;
  const finish=()=>{
    if(!run)return;
    out.splice(run.start,run.end-run.start,String(Math.round(run.total+run.group)));
    run=null;
  };
  for(const part of parts){
    if(!part)continue;
    if(/^\s+$/.test(part)){out.push(part);continue}
    const [,lead,core,trail]=/^([«"'(]*)(.*?)([»"'),.،؛:!؟?]*)$/.exec(part);
    let word=core.replace(/ة/g,'ه');
    if(run&&word==='و'){out.push(part);continue}
    if(run&&word.length>1&&word.startsWith('و'))word=word.slice(1);
    // "بخمس تالاف", "بألفين": a price said with the preposition attached.
    if(word.length>2&&word.startsWith('ب')&&(haNumberWords[word.slice(1)]||/^(?:الف|الفين|\d+)$/.test(word.slice(1))))word=word.slice(1);
    const digits=/^\d+$/.test(word)?Number(word):null;
    const value=digits??haNumberWords[word];
    const thousands=/^(?:الف|الاف|الفات|تالاف|لاف)$/.test(word)&&(run||word==='الف');
    const million=/^(?:مليون|ملايين)$/.test(word);
    const fraction=run&&run.last>=100&&(word==='نص'||word==='نصف'?0.5:word==='ربع'?0.25:0);
    if(value==null&&word!=='الفين'&&!thousands&&!million&&!fraction){finish();out.push(part);continue}
    if(digits!=null&&run)finish();
    if(lead)out.push(lead);
    if(!run)run={start:out.length,end:0,total:0,group:0,last:0};
    if(fraction)run.group+=(run.last>=1000?1000:100)*fraction;
    else if(word==='الفين'){run.total+=(run.group||0)+2000;run.group=0;run.last=1000}
    else if(thousands||million){const scale=million?1000000:1000;run.total+=(run.group||1)*scale;run.group=0;run.last=scale}
    else{run.group+=value;run.last=value}
    out.push(core);
    run.end=out.length;
    if(trail){finish();out.push(trail)}
  }
  finish();
  return out.join('');
}

// Read price, purchase cost and quantity from the request itself, so the draft still fills
// when the AI service leaves a number out or does not answer.
function haLocalDraft(raw){
  const text=haText(haNumbersToDigits(raw)).replace(/ة/g,'ه');
  const take=(pattern,source)=>{const m=pattern.exec(source);return m?Number(m[1]):undefined};
  const costPattern=/(?:كلفه(?:\s*ال)?\s*شراء|سعر\s*ال?شراء|سعر\s*ال?كلفه|راس\s*ال?مال|ال?كلفه|ال?شراء|اشتريت(?:ه|ها)?)\s*(?:ب|=|:|هي|هو)?\s*(\d+)/;
  const draft={};
  const cost=take(costPattern,text);
  const rest=text.replace(costPattern,' ');
  const price=take(/(?:سعر\s*ال?بيع|ال?سعر|ال?بيع|نبيع(?:ه|ها)?|يتباع|بيعه|بيعها)\s*(?:ب|=|:|هي|هو)?\s*(\d+)/,rest);
  const stock=take(/(?:ال?كميه|ال?عدد|عدد(?:ه|ها)|ال?قطع)\s*(?:=|:|هي|هو)?\s*(\d+)/,rest)??take(/(\d+)\s*(?:قطعه|قطع|حبه|حبات|علبه|علب)(?![\u0600-\u06ff])/,rest);
  if(Number.isSafeInteger(cost))draft.purchaseCost=cost;
  if(Number.isSafeInteger(price)&&price>0)draft.price=price;
  if(Number.isSafeInteger(stock))draft.stock=stock;
  const name=text.replace(/^(?:رجاء\s*)?(?:اضف|اضيف|ضيف|اضافه|زيد|سجل|حط|نزل|ارفع|سوي|انشئ)\s*(?:لي\s*)?(?:منتج(?:\s*جديد)?)?\s*/,'')
    .split(/[،,.]|\s(?:كلفه|سعر|ال?بيع|ال?شراء|ال?كميه|ال?عدد|راس\s*ال?مال|اشتريت|نبيع)/)[0].trim();
  if(name&&name.length>=2&&name.length<=80&&!/^\d+$/.test(name))draft.name=name;
  return draft;
}
