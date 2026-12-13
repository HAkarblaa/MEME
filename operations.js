const operationsKey = 'lamsa-operations-v1';
let operations = {batches:[], entries:[], campaigns:[]};
try { if(document.body.dataset.siteRole==='manager')operations = JSON.parse(localStorage.getItem(operationsKey)) || operations; } catch {}
const warehouseNames = {main:'المخزن الرئيسي', branch:'الفرع'};
const entryNames = {
  opening:'رصيد افتتاحي للصندوق', stockOpening:'رصيد افتتاحي للمخزن', purchase:'شراء', sale:'بيع', transfer:'تحويل مخزني', count:'تسوية جرد',
  return:'مرتجع بيع', expense:'مصروف', withdrawal:'سحب المالك', receipt:'وصل قبض', payment:'وصل دفع'
};
const localDay = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0,10);
const operationsId = () => crypto.randomUUID();

// The opening snapshot commits with the product. Ledger writes retain the entry
// as its idempotency marker even if the original batch is sold or transferred.
function recordProductOpening(product, qty) {
  product.accountingOpening = {qty,cost:product.purchaseCost,expiry:product.expiry || '',day:localDay()};
}

function includeProductOpenings(book, catalog = products) {
  const recorded = new Set(book.entries.map(entry => entry.id));
  for (const product of catalog) {
    const opening = product.accountingOpening;
    const id = 'stock-opening:' + product.id;
    if (!opening || recorded.has(id)) continue;
    const {qty,cost,expiry,day} = opening;
    if (qty > 0) book.batches.push({product:product.id,warehouse:'main',qty,cost,expiry,date:day});
    book.entries.unshift({id,kind:'stockOpening',day,product:product.id,name:product.name,warehouse:'main',qty});
    recorded.add(id);
  }
  return book;
}

function operationTotals(entries) {
  return entries.reduce((totals,e) => {
    for (const key of Object.keys(totals)) totals[key] += e[key] || 0;
    return totals;
  },{cash:0,revenue:0,cost:0,expense:0,withdrawal:0});
}

function partyBalance(entries, party, side) {
  return entries.filter(e => e.party === party).reduce((sum,e) => sum + (e[side] || 0),0);
}

function operationQuantity(batches, product, warehouse) {
  return batches.filter(b => b.product === product && (!warehouse || b.warehouse === warehouse))
    .reduce((sum,b) => sum + b.qty,0);
}

function takeBatches(batches, product, warehouse, qty, day, includeExpired = false) {
  const ordered = batches.filter(b => b.qty > 0 && b.product === product && b.warehouse === warehouse &&
    (includeExpired || !b.expiry || b.expiry >= day));
  ordered.sort((a,b) => (a.expiry || '9999-12-31').localeCompare(b.expiry || '9999-12-31') || a.date.localeCompare(b.date));
  const used = [];
  for (const batch of ordered) {
    if (!qty) break;
    const amount = Math.min(qty,batch.qty);
    used.push({...batch,qty:amount});
    batch.qty -= amount;
    qty -= amount;
  }
  if (qty) throw new Error('الكمية المتوفرة بالمخزن ما تكفي.');
  return used;
}

function applyOperation(book, kind, data, id = operationsId(), day = localDay()) {
  if (!Object.hasOwn(entryNames,kind) || kind === 'stockOpening') throw new Error('العملية غير معروفة.');
  const product = products.find(p => p.id === data.get('product'));
  if (product?.deleted && ['purchase','sale'].includes(kind)) throw new Error('هذا المنتج محذوف من الكتالوج.');
  const party = (data.get('party') || '').trim();
  const warehouse = data.get('warehouse');
  const destination = data.get('destination');
  const onCredit = data.get('method') === 'credit';
  const numeric = (name, min = 1) => {
    const raw = data.get(name);
    const value = Number(raw);
    if (raw == null || raw === '' || !Number.isSafeInteger(value) || value < min || value > 1000000000) {
      throw new Error('راجع الكمية والمبلغ المدخل.');
    }
    return value;
  };
  const e = {id,kind,day,party,method:onCredit ? 'credit' : 'cash',note:(data.get('note') || '').trim()};
  const inventory = ['purchase','sale','transfer','count'].includes(kind);
  if (inventory && (!product || !Object.hasOwn(warehouseNames,warehouse))) throw new Error('اختار المنتج والمخزن.');
  if (inventory) Object.assign(e,{product:product.id,name:product.name,warehouse});
  if (inventory) e.qty = numeric('qty',kind === 'count' ? 0 : 1);
  if (['purchase','sale'].includes(kind) && onCredit && !party) throw new Error('اكتب اسم الزبون أو المورد للبيع أو الشراء الآجل.');

  if (kind === 'purchase') {
    const unitCost = numeric('unit',0);
    const expiry = parseExpiry(data.get('expiry'));
    book.batches.push({product:product.id,warehouse,qty:e.qty,cost:unitCost,expiry,date:day});
    e.amount = unitCost * e.qty;
    if (onCredit) e.payable = e.amount;
    else e.cash = -e.amount;
  } else if (kind === 'sale') {
    e.unit = numeric('unit');
    e.allocations = takeBatches(book.batches,product.id,warehouse,e.qty,day);
    e.revenue = e.unit * e.qty;
    e.cost = e.allocations.reduce((sum,b) => sum + b.cost * b.qty,0);
    if (onCredit) e.receivable = e.revenue;
    else e.cash = e.revenue;
  } else if (kind === 'transfer') {
    if (!Object.hasOwn(warehouseNames,destination) || destination === warehouse) throw new Error('اختار مخزن ثاني للتحويل.');
    const moved = takeBatches(book.batches,product.id,warehouse,e.qty,day,true);
    book.batches.push(...moved.map(b => ({...b,warehouse:destination})));
    e.destination = destination;
  } else if (kind === 'count') {
    if (!e.note) throw new Error('اكتب سبب فرق الجرد.');
    const difference = e.qty - operationQuantity(book.batches,product.id,warehouse);
    e.difference = difference;
    if (!difference) throw new Error('العدد الفعلي يطابق رصيد المخزن.');
    if (difference < 0) {
      const used = takeBatches(book.batches,product.id,warehouse,-difference,day,true);
      e.expense = used.reduce((sum,b) => sum + b.qty * b.cost,0);
    } else {
      book.batches.push({product:product.id,warehouse,qty:difference,cost:numeric('unit',0),expiry:parseExpiry(data.get('expiry')),date:day});
    }
  } else if (kind === 'return') {
    const sale = book.entries.find(entry => entry.id === data.get('invoice') && entry.kind === 'sale');
    if (!sale) throw new Error('اختار فاتورة البيع.');
    const returned = book.entries.filter(entry => entry.sale === sale.id).reduce((sum,entry) => sum + entry.qty,0);
    e.qty = numeric('qty');
    if (returned + e.qty > sale.qty) throw new Error('الكمية أكبر من المتبقي للإرجاع.');
    Object.assign(e,{sale:sale.id,name:sale.name,party:sale.party,warehouse:sale.warehouse,revenue:-sale.unit * e.qty});
    if (sale.receivable) {
      const credit = Math.min(-e.revenue,Math.max(0,partyBalance(book.entries,sale.party,'receivable')));
      e.receivable = -credit;
      e.cash = e.revenue + credit;
    } else e.cash = e.revenue;
    let skip = returned;
    let remaining = e.qty;
    for (const batch of sale.allocations) {
      const available = batch.qty - Math.min(skip,batch.qty);
      skip = Math.max(0,skip-batch.qty);
      const qty = Math.min(remaining,available);
      if (!qty) continue;
      if (data.has('restock') && (!batch.expiry || batch.expiry >= day)) {
        book.batches.push({...batch,qty});
        e.cost = (e.cost || 0) - qty * batch.cost;
      }
      remaining -= qty;
    }
  } else {
    const amount = numeric('amount');
    if (['receipt','payment'].includes(kind)) {
      const side = kind === 'receipt' ? 'receivable' : 'payable';
      if (!party || partyBalance(book.entries,party,side) < amount) throw new Error('المبلغ أكبر من الذمة المسجلة لهذا الاسم.');
      e[side] = -amount;
    }
    e.cash = ['opening','receipt'].includes(kind) ? amount : -amount;
    if (kind === 'expense') e.expense = amount;
    if (kind === 'withdrawal') e.withdrawal = amount;
  }
  for (const key of ['cash','revenue','cost','expense','amount','payable','receivable']) {
    if (e[key] !== undefined && !Number.isSafeInteger(e[key])) throw new Error('مبلغ العملية أكبر من الحد المدعوم.');
  }
  book.entries.unshift(e);
  return e;
}

function operationRows(entries) {
  if (!entries.length) return '<p class="panel">ماكو حركات مسجلة.</p>';
  return entries.map(e => `<article class="panel operation-entry"><div class="row">
    <strong>${entryNames[e.kind]} · <bdi>${escape(e.id.slice(0,8))}</bdi></strong><bdi>${displayExpiry(e.day)}</bdi></div>
    <p>${escape(e.name || e.party || e.note || '')}${e.qty == null ? '' : ' · <bdi>' + format.format(e.qty) + '</bdi>'}
    ${e.warehouse ? ' · ' + warehouseNames[e.warehouse] : ''}${e.destination ? ' ← ' + warehouseNames[e.destination] : ''}</p>
    ${e.difference == null ? '' : '<p>فرق الجرد <bdi>' + format.format(e.difference) + '</bdi> · ' + escape(e.note) + '</p>'}
    ${(e.revenue ?? e.amount ?? e.cash) == null ? '' : '<div>' + money(e.revenue ?? e.amount ?? e.cash) + '</div>'}
    ${['purchase','sale'].includes(e.kind) ? '<a href="#operations/invoice:' + e.id + '">فتح الفاتورة</a>' : ''}
    ${e.kind === 'sale' ? '<small>كلفة المباع ' + money(e.cost) + ' · الربح الإجمالي ' + money(e.revenue - e.cost) + '</small><br><a href="#operations/return:' + e.id + '">مرتجع بيع</a>' : ''}
    </article>`).join('');
}

const operationsLinks = [
  ['purchase','فاتورة شراء','وارد المخزن والدفعات'],['sale','فاتورة بيع','نقداً أو آجل'],
  ['stock','المخازن','الأرصدة والدفعات والصلاحية'],['transfer','تحويل بين المخازن','الرئيسي والفرع'],
  ['count','جرد المخزن','العدد الفعلي وفروقات الجرد'],['return','مرتجع بيع','مرتبط بفاتورة'],
  ['cash','الصندوق','قبض ودفع ومصروف وسحب مالك'],['debts','الذمم','الزبائن والموردون'],
  ['reports','التقارير والأرباح','المبيعات والمصاريف والطباعة'],['marketing','تجهيز المنشورات','صورة وسعر ورابط الطلب']
];
function operationsPage(param = '') {
  if (!previewAsManager) return '<a href="#home">الرئيسية</a>';
  includeProductOpenings(operations);
  const [kind, invoice] = param.split(':');
  const totals = operationTotals(operations.entries);
  const heading = '<a class="button secondary no-print" href="#' + (kind ? 'operations' : 'manage') + '">رجوع</a>';
  if (!kind) return heading + '<h1 class="operations-heading">المحاسبة وإدارة المخازن</h1><div class="admin-grid">' +
    operationsLinks.map(([id,label,description]) => `<a class="panel admin-tile" href="#operations/${id}"><strong>${label}</strong><span>${description}</span></a>`).join('') +
    '</div><p class="muted">سجل محلي تجريبي. رصيد المنتج الجديد يدخل المخزن الرئيسي كرصيد افتتاحي. طلبات الموقع تبقى في إدارة الطلبات.</p>';
  if (kind === 'invoice') {
    const entry = operations.entries.find(e => e.id === invoice && ['purchase','sale'].includes(e.kind));
    if (!entry) return heading + '<p>الفاتورة غير موجودة.</p>';
    return heading + '<h1 class="operations-heading">' + (entry.kind === 'purchase' ? 'فاتورة شراء' : 'فاتورة بيع') + '</h1>' +
      operationRows([entry]) + '<div class="panel"><p>طريقة الدفع · ' + (entry.method === 'credit' ? 'آجل' : 'نقداً') +
      '</p><p>الطرف · ' + escape(entry.party || '—') + '</p><p>' + escape(entry.note) + '</p></div>';
  }
  if (kind === 'stock') return heading + stockPage();
  if (kind === 'marketing') return heading + marketingPage(invoice);
  if (kind === 'cash') return heading + '<h1 class="operations-heading">الصندوق</h1><div class="panel">رصيد الصندوق · ' + money(totals.cash) +
    '</div><div class="chips">' + ['opening','expense','withdrawal','receipt','payment'].map(id => `<a class="button secondary" href="#operations/${id}">${entryNames[id]}</a>`).join('') +
    '</div>' + operationRows(operations.entries.filter(e => e.cash));
  if (kind === 'debts') {
    const parties = [...new Set(operations.entries.map(e => e.party).filter(Boolean))];
    const balanceRows = (side,title,action) => '<div class="panel"><h2>' + title + '</h2>' + parties.map(p => {
      const balance = partyBalance(operations.entries,p,side);
      return balance ? '<div class="row line"><span>' + escape(p) + '</span>' + money(balance) + '</div>' : '';
    }).join('') + '<p><a class="button secondary" href="#operations/' + action + '">' + entryNames[action] + '</a></p></div>';
    return heading + '<h1 class="operations-heading">الزبائن والموردون</h1>' +
      balanceRows('receivable','ذمم الزبائن','receipt') + balanceRows('payable','ذمم الموردين','payment');
  }
  if (kind === 'reports') return heading + '<h1 class="operations-heading">التقارير والأرباح</h1>' +
    '<label class="no-print">الفترة <select id="operations-period"><option value="all">كل الفترات</option><option value="today">اليوم</option></select></label>' +
    '<button class="no-print" type="button" data-operation-print>طباعة / حفظ PDF</button><div id="operations-report">' + operationsReport('all') + '</div>';
  if (!Object.hasOwn(entryNames,kind) || kind === 'stockOpening') return heading;
  return heading + '<h1 class="operations-heading">' + entryNames[kind] + '</h1>' + operationForm(kind,invoice);
}

function operationsReport(period) {
  const entries = operations.entries.filter(e => period !== 'today' || e.day === localDay());
  const t = operationTotals(entries);
  const purchases = entries.filter(e => e.kind === 'purchase').reduce((sum,e) => sum + e.amount,0);
  return '<div class="panel">' + [
    ['صافي المبيعات',t.revenue],['المشتريات',purchases],['كلفة المباع',t.cost],['الربح الإجمالي',t.revenue-t.cost],
    ['المصاريف',t.expense],['صافي الربح',t.revenue-t.cost-t.expense],['مسحوبات المالك',t.withdrawal],
    ['حركة الصندوق للفترة',t.cash]
  ].map(([name,amount]) => '<div class="row line"><strong>' + name + '</strong>' + money(amount) + '</div>').join('') +
    '</div><h2>سجل الحركات والفواتير</h2>' + operationRows(entries);
}

function stockPage() {
  const batches = operations.batches.filter(b => b.qty > 0);
  const value = batches.reduce((sum,b) => sum + b.qty*b.cost,0);
  const items = products.filter(p => operations.batches.some(b => b.product === p.id));
  const day = localDay();
  const expiryLimit = new Date(Date.parse(day) + 30 * 86400000).toISOString().slice(0,10);
  const alertSummary = [
    ['منتهي الصلاحية',batches.filter(b => b.expiry && b.expiry < day).length,'expired'],
    ['قرب انتهاء الصلاحية',batches.filter(b => b.expiry && b.expiry >= day && b.expiry <= expiryLimit).length,'soon'],
    ['كمية منخفضة',items.filter(p => operationQuantity(batches,p.id) <= 5).length,'soon']
  ].map(([label,count,style]) => `<span class="expiry-badge expiry-${style}">${label} · ${count}</span>`).join('');
  return '<h1 class="operations-heading">المخزون والدفعات</h1><div class="chips">' + alertSummary + '</div><div class="panel">قيمة المخزون · ' + money(value) +
    '</div><div class="chips"><a class="button" href="#operations/purchase">فاتورة شراء</a><a class="button secondary" href="#operations/count">جرد المخزن</a></div>' +
    (items.length ? items.map(p => `<section class="panel"><div class="row"><h2>${escape(p.name)}</h2>
      <span>${p.barcode ? '<bdi>' + escape(p.barcode) + '</bdi>' : ''}</span></div>
      <p>الرئيسي ${operationQuantity(batches,p.id,'main')} · الفرع ${operationQuantity(batches,p.id,'branch')}</p>
      ${operationQuantity(batches,p.id) <= 5 ? '<span class="expiry-badge expiry-soon">كمية منخفضة</span>' : ''}
      ${batches.filter(b => b.product === p.id).map(b => `<div class="row line">
        <span>${warehouseNames[b.warehouse]} · ${b.qty} قطعة<br><small>استلام ${displayExpiry(b.date)}</small></span><span>${money(b.cost)}</span>
        <bdi class="${!b.expiry ? '' : b.expiry < day ? 'expiry-badge expiry-expired' : b.expiry <= expiryLimit ? 'expiry-badge expiry-soon' : ''}">
        ${b.expiry ? displayExpiry(b.expiry) : 'بدون تاريخ انتهاء'}</bdi></div>`).join('')}</section>`).join('') :
      '<p class="panel">أضف فاتورة شراء حتى يظهر المخزون هنا.</p>');
}

function productSelect(selected = '',includeDeleted = false) {
  return '<label>المنتج<select name="product" required><option value="">اختار المنتج</option>' +
    products.filter(p => includeDeleted || !p.deleted).map(p => `<option value="${escape(p.id)}" ${p.id === selected ? 'selected' : ''}>${escape(p.name)}${p.barcode ? ' · ' + escape(p.barcode) : ''}</option>`).join('') + '</select></label>';
}

function operationForm(kind, invoice) {
  const inventory = ['purchase','sale','transfer','count'].includes(kind);
  const warehouse = name => `<select name="${name}" required>` + Object.entries(warehouseNames).map(([key,label]) =>
    `<option value="${key}">${label}</option>`).join('') + '</select>';
  const number = (name,label,min = 1) => `<label>${label}<input type="number" name="${name}" min="${min}" max="1000000000" step="1" required></label>`;
  const expiry = '<label>تاريخ انتهاء الدفعة<input name="expiry" placeholder="DD/MM/YYYY" maxlength="10" dir="ltr"></label>';
  let fields = '';
  if (inventory) fields += productSelect('',kind === 'count' || kind === 'transfer') + '<label>المخزن' + warehouse('warehouse') + '</label>' +
    (kind === 'count' ? '<p id="count-on-hand">الرصيد بالنظام · 0</p>' : '') +
    number('qty',kind === 'count' ? 'العدد الفعلي' : 'الكمية',kind === 'count' ? 0 : 1);
  if (kind === 'transfer') fields += '<label>إلى المخزن' + warehouse('destination') + '</label>';
  if (['purchase','sale'].includes(kind)) fields += number('unit',kind === 'purchase' ? 'كلفة الوحدة بالدينار' : 'سعر بيع الوحدة بالدينار',kind === 'purchase' ? 0 : 1) +
    '<label>طريقة الدفع<select name="method"><option value="cash">نقداً</option><option value="credit">آجل</option></select></label>' +
    '<label>' + (kind === 'purchase' ? 'المورد' : 'الزبون') + '<input name="party" maxlength="80"></label><p id="invoice-total"></p>';
  if (kind === 'purchase') fields += expiry;
  if (kind === 'count') fields += '<label>كلفة الوحدة للزيادة فقط<input name="unit" type="number" min="0" max="1000000000" step="1"></label>' + expiry;
  if (kind === 'return') fields += '<label>فاتورة البيع<select name="invoice" required><option value="">اختار فاتورة</option>' +
    operations.entries.filter(e => e.kind === 'sale').map(e => `<option value="${e.id}" ${e.id === invoice ? 'selected' : ''}>
    #${e.id.slice(0,8)} · ${escape(e.name)} · ${format.format(e.qty)}</option>`).join('') +
    '</select></label>' + number('qty','الكمية المرتجعة') + '<label><input type="checkbox" name="restock"> إرجاع للمخزن إذا صالحة للبيع</label>';
  if (['opening','expense','withdrawal','receipt','payment'].includes(kind)) fields += number('amount','المبلغ بالدينار');
  if (['receipt','payment'].includes(kind)) fields += '<label>الاسم<input name="party" maxlength="80" required></label>';
  return `<form class="panel narrow" data-operation="${kind}">${fields}<label>${kind === 'count' ? 'سبب الفرق' : 'ملاحظة'}
    <textarea name="note" maxlength="200" ${kind === 'count' ? 'required' : ''}></textarea></label>
    <p data-operation-error role="status"></p><div class="chips"><button>حفظ ${entryNames[kind]}</button>
    <a href="#operations" class="button secondary">إلغاء</a></div></form>`;
}

const campaignPlatforms = ['تيك توك','إنستغرام','فيسبوك'];
function campaignDetails(id) {
  const product = products.find(p => p.id === id && productVisible(p));
  if (!product) throw new Error('اختار منتج ظاهر بالمتجر.');
  const url = customerStoreUrl();
  url.hash = 'product/' + id;
  return {product,url:url.href,text:product.name + '\n' + format.format(product.price) + ' د.ع\nاطلبي من MEME\n' + url.href};
}
function marketingPage(productId) {
  return `<h1 class="operations-heading">من المنتج إلى المنشور</h1>
  <form class="panel narrow" id="campaign-form">${productSelect(productId)}
    <label>المنصة<select name="platform" required>${campaignPlatforms.map(name => '<option>' + name + '</option>').join('')}</select></label>
    <label>التنسيق<select name="format"><option value="post">منشور مربع</option><option value="story">ستوري عمودي</option></select></label>
    <label>موعد النشر المقترح<input type="datetime-local" name="schedule"></label>
    <button>جهّز المعاينة</button> <button type="button" class="secondary" data-campaign-save>حفظ مسودة</button>
    <p class="muted">المواعيد تُحفظ للتذكير داخل القائمة. نزّل الصورة وانسخ النص للنشر من حسابك.</p></form>
    <div id="campaign-preview"></div><h2>المسودات</h2>${operations.campaigns.map(c => `<div class="panel row">
      <span>${escape(products.find(p => p.id === c.product)?.name || '')} · ${escape(c.platform)}
      ${c.schedule ? '<br><bdi>' + escape(c.schedule.replace('T',' ')) + '</bdi>' : ''}</span>
      <button type="button" class="secondary" data-campaign-open="${c.id}">فتح المسودة</button></div>`).join('') || '<p>ماكو مسودات.</p>'}`;
}
let campaignShareFile = null;

function campaignCoverRect(imageWidth,imageHeight,width,height) {
  const scale = Math.max(width / imageWidth,height / imageHeight);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  return [(imageWidth - cropWidth) / 2,(imageHeight - cropHeight) / 2,cropWidth,cropHeight];
}

function tiktokCaption(productUrl) {
  return productUrl + '\n\n#مكياج #مكياج_عراقي #مستحضرات_تجميل #عناية_بالبشرة #لمسة_بيوتي';
}

function drawProductPost(canvas,art,product) {
  const ctx = canvas.getContext('2d');
  const {width,height} = canvas;
  const crop = campaignCoverRect(art.naturalWidth,art.naturalHeight,width,height);
  ctx.drawImage(art,...crop,0,0,width,height);
  const shade = ctx.createLinearGradient(0,height * .60,0,height);
  shade.addColorStop(0,'rgba(43,16,28,0)');
  shade.addColorStop(1,'rgba(43,16,28,.88)');
  ctx.fillStyle = shade;
  ctx.fillRect(0,height * .60,width,height * .40);
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px Arial';
  ctx.fillText(state.settings.name,width / 2,height - 258,960);
  ctx.font = 'bold 65px Arial';
  ctx.fillText(product.name,width / 2,height - 174,960);
  if (product.old > product.price) {
    const percent = Math.round((1-product.price/product.old)*100);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9c204b';
    ctx.fillRect(width - 290,48,240,74);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 40px Arial';
    ctx.fillText('خصم ' + percent + '%',width - 70,99,200);
    ctx.textAlign = 'center';
  }
  ctx.font = 'bold 58px Arial';
  ctx.fillText(format.format(product.price) + ' د.ع',width / 2,height - 94,960);
}
async function renderProductPostArt(form) {
  const panel = form.querySelector('[data-product-post-art]');
  if (!panel) return;
  const message = panel.querySelector('[data-post-art-message]');
  const file = form.elements.image.files[0];
  const image = panel.dataset.productPostArt;
  const token = String(Number(panel.dataset.renderToken || '0') + 1);
  panel.dataset.renderToken = token;
  panel.querySelectorAll('[data-post-download]').forEach(button => { button.disabled = true; });
  if (!file && !image) {
    message.textContent = 'اختار صورة حتى تتولّد النسختين.';
    return;
  }
  let uploaded = '';
  if (file) {
    message.textContent = 'جاري تجهيز الصورة…';
    try { uploaded = await readCatalogImage(file,!form.elements.keepOriginalPhoto.checked); }
    catch (error) {
      if (panel.dataset.renderToken === token) message.textContent = error.message;
      return;
    }
    if (!form.isConnected || panel.dataset.renderToken !== token) return;
  }
  const art = new Image();
  art.onload = () => {
    if (!form.isConnected || panel.dataset.renderToken !== token) return;
    const product = {name:form.elements.name.value.trim(),price:Number(form.elements.price.value),old:Number(form.elements.oldPrice.value)};
    for (const canvas of panel.querySelectorAll('[data-post-format]')) {
      canvas.width = 1080;
      canvas.height = canvas.dataset.postFormat === 'vertical' ? 1920 : 1080;
      drawProductPost(canvas,art,product);
      canvas.hidden = false;
    }
    panel.querySelectorAll('[data-post-download]').forEach(button => { button.disabled = false; });
    message.textContent = '';
  };
  art.onerror = () => {
    if (panel.dataset.renderToken === token) message.textContent = 'تعذّر فتح الصورة.';
  };
  if (uploaded) art.src = uploaded;
  else {
    const template = document.createElement('template');
    template.innerHTML = photo(image);
    art.src = template.content.querySelector('img').src;
  }
}

function displayCampaign(data, draft = {}) {
  campaignShareFile = null;
  const {product,url,text} = campaignDetails(data.get('product'));
  const host = document.querySelector('#campaign-preview');
  const tiktok = data.get('platform') === 'تيك توك';
  const caption = tiktok ? draft.caption ?? tiktokCaption(url) : text;
  const title = draft.title ?? (product.name + ' | ' + state.settings.name);
  host.dataset.product = product.id;
  host.innerHTML = `<div class="panel narrow"><div class="row"><h2>معاينة الإعلان</h2><button type="button" class="secondary" data-campaign-download disabled>تنزيل الصورة</button></div>
    <canvas id="campaign-art" aria-label="صورة الإعلان"></canvas>
    ${tiktok ? `<label>عنوان تيك توك<input id="tiktok-title" value="${escape(title)}" dir="auto"></label>
      <button type="button" class="secondary" data-campaign-copy="tiktok-title">نسخ العنوان</button>
      <label>وصف تيك توك<textarea rows="4" id="campaign-caption" dir="auto">${escape(caption)}</textarea></label>
      <button type="button" class="secondary" data-campaign-copy="campaign-caption">نسخ الوصف</button>`
      : `<label>نص المنشور<textarea rows="5" readonly id="campaign-caption">${escape(caption)}</textarea></label>`}
    <div class="chips">
    ${tiktok ? '<button type="button" class="full" data-tiktok-share hidden>مشاركة الصورة ونسخ العنوان والوصف</button>'
      : '<button type="button" class="secondary" data-campaign-copy="campaign-caption">نسخ النص</button>'}</div></div>`;
  const canvas = host.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const story = data.get('format') === 'story';
  canvas.width = 1080;
  canvas.height = story ? 1920 : 1080;
  const art = new Image();
  art.onload = () => {
    if (tiktok) {
      drawProductPost(canvas,art,product);
    } else {
      const background = ctx.createLinearGradient(0,0,canvas.width,canvas.height);
      background.addColorStop(0,'#fff0f0');background.addColorStop(1,'#eebcc8');
      ctx.fillStyle = background;ctx.fillRect(0,0,canvas.width,canvas.height);
      const size = Math.min(860,canvas.height * .59);
      const scale = Math.min(size/art.width,size/art.height);
      const width = art.width*scale,height = art.height*scale;
      ctx.drawImage(art,(1080-width)/2,canvas.height*.43-height/2,width,height);
      ctx.textAlign = 'center';ctx.direction = 'rtl';ctx.fillStyle = '#781939';
      ctx.font = 'bold 62px Arial';ctx.fillText(state.settings.name,540,110,960);
      ctx.font = 'bold 65px Arial';ctx.fillText(product.name,540,canvas.height-180,960);
      ctx.font = 'bold 61px Arial';ctx.fillText(format.format(product.price) + ' د.ع',540,canvas.height-88,960);
    }
    const download = host.querySelector('[data-campaign-download]');
    if (!canvas.isConnected || !download) return;
    download.disabled = false;
    if (!tiktok || !navigator.share || !navigator.canShare) return;
    canvas.toBlob(blob => {
      if (!blob || !canvas.isConnected) return;
      const file = new File([blob],'lamsa-beauty-tiktok.png',{type:'image/png'});
      if (!navigator.canShare({files:[file]})) return;
      campaignShareFile = file;
      host.querySelector('[data-tiktok-share]').hidden = false;
    },'image/png');
  };
  art.onerror = () => notify('تعذّر فتح صورة المنتج.');
  const img = document.createElement('template');
  img.innerHTML = photo(tiktok ? product.detail || product.image : product.image);
  art.src = img.content.querySelector('img').getAttribute('src');
}

async function saveOperations(next) {
  await saveWorkspace({accounting:next});
  operations = next;
}
function startOperations() {
  view.addEventListener('submit', async event => {
    if (!previewAsManager) return;
    const form = event.target;
    if (form.id === 'campaign-form') {
      try { displayCampaign(new FormData(form)); } catch (error) { notify(error.message); }
      return;
    }
    if (!form.dataset.operation) return;
    try {
      const next = includeProductOpenings(structuredClone(operations));
      const entry = applyOperation(next,form.dataset.operation,new FormData(form));
      if(!confirm('تأكيد حفظ الحركة المالية أو المخزنية؟'))return;
      await saveOperations(next);
      location.hash = 'operations/' + (['receipt','payment','opening','expense','withdrawal'].includes(entry.kind) ? 'cash' : 'reports');
      notify('تم الحفظ');
    } catch (error) {
      form.querySelector('[data-operation-error]').textContent = error.message;
    }
  });
  view.addEventListener('change', event => {
    const field = event.target;
    if (previewAsManager && field.form?.dataset.content === 'products' &&
      ['image','name','price','oldPrice','keepOriginalPhoto'].includes(field.name)) renderProductPostArt(field.form);
  });
  view.addEventListener('input', event => {
    if (!previewAsManager) return;
    if (event.target.id === 'operations-period') {
      document.querySelector('#operations-report').innerHTML = operationsReport(event.target.value);
      return;
    }
    const form = event.target.form;
    if (!form?.dataset.operation) return;
    const data = new FormData(form);
    const balance = form.querySelector('#count-on-hand');
    if (balance) balance.textContent = 'الرصيد بالنظام · ' + operationQuantity(operations.batches,data.get('product'),data.get('warehouse'));
    const total = form.querySelector('#invoice-total');
    if (total) total.innerHTML = 'الإجمالي · ' + money(Number(data.get('qty')) * Number(data.get('unit')));
    if (event.target.name === 'product' && ['purchase','sale'].includes(form.dataset.operation)) {
      const product = products.find(p => p.id === event.target.value);
      const unit = form.dataset.operation === 'purchase' ? product?.purchaseCost : product?.price;
      form.elements.unit.value = unit ?? '';
      total.innerHTML = 'الإجمالي · ' + money(Number(data.get('qty')) * Number(unit ?? 0));
    }
  });
  view.addEventListener('click', async event => {
    if (!previewAsManager) return;
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.postDownload) {
      const canvas = button.parentElement.querySelector('canvas');
      const link = document.createElement('a');
      link.download = 'lamsa-beauty-' + canvas.dataset.postFormat + '.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
      return;
    }
    if (button.hasAttribute('data-operation-print')) window.print();
    if (button.hasAttribute('data-campaign-copy')) {
      const field = document.getElementById(button.dataset.campaignCopy);
      if (!field) return;
      try { await navigator.clipboard.writeText(field.value);notify('تم نسخ النص.'); }
      catch { field.focus();field.select(); }
      return;
    }
    if (button.hasAttribute('data-tiktok-share') && campaignShareFile) {
      if (button.disabled) return;
      const caption = document.querySelector('#campaign-caption').value;
      const title = document.querySelector('#tiktok-title').value.trim();
      const contents = [title,caption].filter(Boolean).join('\n\n');
      button.disabled = true;
      let copied = false;
      try {
        if (button.dataset.copiedText !== contents || !contents) {
          await navigator.clipboard.writeText(contents);
          button.dataset.copiedText = contents;
        }
        copied = true;
      } catch {
        notify('تعذّر النسخ. استخدم نسخ العنوان أو نسخ الوصف.');
      }
      try {
        if (navigator.userActivation?.isActive === false) {
          if (copied) notify('اننسخ العنوان والوصف. اضغط المشاركة مرة ثانية لإرسال الصورة.');
          return;
        }
        await navigator.share({files:[campaignShareFile]});
        delete button.dataset.copiedText;
        if (copied) notify('تم نسخ العنوان والوصف سوا.');
      } catch (error) {
        if (error.name !== 'AbortError') notify(copied ?
          'اننسخ النص. جرّب المشاركة مرة ثانية أو نزّل الصورة.' : 'تعذّرت المشاركة. نزّل الصورة.');
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (button.hasAttribute('data-campaign-download')) {
      const link = document.createElement('a');
      link.download = 'lamsa-beauty-post.png';
      link.href = document.querySelector('#campaign-art').toDataURL('image/png');
      link.click();
    }
    const form = document.querySelector('#campaign-form');
    if (!form) return;
    try {
      if (button.hasAttribute('data-campaign-save')) {
        if (!form.reportValidity()) return;
        const data = new FormData(form);
        campaignDetails(data.get('product'));
        const draft = {...Object.fromEntries(data),id:operationsId()};
        const preview = document.querySelector('#campaign-preview');
        const title = preview.querySelector('#tiktok-title');
        if (draft.platform === 'تيك توك' && title && preview.dataset.product === draft.product) {
          draft.title = title.value;
          draft.caption = preview.querySelector('#campaign-caption').value;
        }
        await saveOperations({...operations,campaigns:[draft,...operations.campaigns]});
        render();
        notify('تم حفظ المسودة.');
      }
      if (button.dataset.campaignOpen) {
        const draft = operations.campaigns.find(c => c.id === button.dataset.campaignOpen);
        if (!draft) return;
        for (const field of ['product','format','schedule']) form.elements[field].value = draft[field];
        form.elements.platform.value = campaignPlatforms.includes(draft.platform) ? draft.platform : '';
        if (!form.elements.platform.value) {
          form.elements.platform.focus();
          notify('اختار منصة جديدة لهالمسودة.');
          return;
        }
        displayCampaign(new FormData(form),draft);
      }
    } catch (error) { notify(error.message); }
  });
}
