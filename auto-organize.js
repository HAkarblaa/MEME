// Admin only: suggest a section and brand for every product from its name, flag duplicate
// names, and save only what the admin reviewed, in one catalog write after confirmation.

// Built-in section ids reuse the store's existing artwork (face.webp, eyes.webp, ...).
const organizeSections = [
  {id:'nails', name:'الأظافر', words:['اظافر','اضافر','مناكير','مزيل صبغ']},
  {id:'hair', name:'الشعر', words:['شعر']},
  {id:'lips', name:'الشفاه', words:['حمر','روج','كلوس','كلوز','لب ','تنت','مورد','شفا']},
  {id:'eyes', name:'العيون', words:['كحل','مسكار','ماسكار','حواجب','عدسات','ايلاينر','رموش','ظلال']},
  {id:'face', name:'مكياج الوجه', words:['اساس','فاونديشن','كونسيلر','باودر','بودر','بلشر','اضاء','هايلايتر','مثبت','برايمر','كونتور']},
  {id:'skin', name:'العناية بالبشرة', words:['غسول','مرطب','تونر','سيروم','ريتينول','كريم','واقي','ماسك']},
  {id:'brushes', name:'الأدوات', words:['بلندر','فرش','اسفنج']}
];
const organizeBrands = ['شيكلام','هدى بيوتي','فلورما','كوزركس','ديور','فارمسي','ميلانو','كولدن روز','روز بيري',
  'ريري بيوتي','جورجينا','كاهي','اورندري','جوتا','كيوفي','نوت','فيني'];
const organizeText = value => haText(value).replace(/ة/g,'ه').replace(/ى/g,'ي');

function organizeSuggestion(product) {
  const name = ' ' + organizeText(product.name) + ' ';
  const section = organizeSections.find(s => s.words.some(w => name.includes(w)));
  const known = [...new Set([...products.map(p => p.brand).filter(Boolean), ...organizeBrands])];
  const brand = known.find(b => name.includes(' ' + organizeText(b) + ' ') || name.includes(' ' + organizeText(b)));
  return {category: section?.id || '', brand: brand || ''};
}

function autoOrganizePage() {
  if (!previewAsManager) return '';
  const live = products.filter(p => !p.deleted);
  const counts = new Map();
  for (const p of live) counts.set(organizeText(p.name), (counts.get(organizeText(p.name)) || 0) + 1);
  const options = [...categories.map(([id,name]) => [id,name]),
    ...organizeSections.filter(s => !categories.some(([id]) => id === s.id)).map(s => [s.id, s.name + ' (جديد)'])];
  const rows = live.map(p => {
    const guess = organizeSuggestion(p);
    const category = p.category && categories.some(([id]) => id === p.category) ? p.category : guess.category;
    const brand = p.brand || guess.brand;
    const repeats = counts.get(organizeText(p.name));
    return `<tr data-product="${escape(p.id)}">
      <td><a href="#manage/products:${encodeURIComponent(p.id)}">${escape(p.name)}</a>${repeats > 1 ? ` <span class="status organize-dup">مكرر ×${repeats}</span>` : ''}</td>
      <td><select name="category" aria-label="قسم ${escape(p.name)}"><option value="">بدون قسم</option>${options.map(([id,name]) =>
        `<option value="${escape(id)}"${id === category ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></td>
      <td><input name="brand" maxlength="80" value="${escape(brand)}" aria-label="ماركة ${escape(p.name)}"></td></tr>`;
  }).join('');
  const unsorted = live.filter(p => !organizeSuggestion(p).category && !p.category).length;
  const dups = [...counts.values()].filter(n => n > 1).length;
  return `<a class="button secondary" href="#manage">‹ لوحة الإدارة</a><h1>ترتيب الأقسام والماركات</h1>
    <p class="panel">اقترحت قسم وماركة لكل منتج من اسمه. راجعها وغيّر اللي تريده، وبعدين اضغط حفظ.
    ما يتغيّر أي شي بالمتجر قبل الحفظ. الأقسام المكتوب يمها «جديد» تنضاف بس إذا اخترتها لمنتج.</p>
    <div class="chips"><span class="status">${live.length} منتج</span><span class="status">${unsorted} بدون اقتراح قسم</span>
    <span class="status">${dups} اسم مكرر</span></div>
    ${dups ? '<p>المنتجات المكتوب يمها «مكرر» لها نفس الاسم. إذا نفس المنتج بدرجات مختلفة، الأحسن تخليه منتج واحد بدرجات؛ وإذا مختلفة، فرّق أسماءها.</p>' : ''}
    <form id="auto-organize"><div class="organize-table"><table>
    <thead><tr><th>المنتج</th><th>القسم</th><th>الماركة</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p data-organize-status role="status"></p>
    <div class="purchase-bar"><button type="submit" class="full">حفظ الترتيب</button></div></form>`;
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id !== 'auto-organize' || !previewAsManager) return;
  event.preventDefault();
  const button = form.querySelector('[type=submit]');
  const status = form.querySelector('[data-organize-status]');
  if (button.disabled) return;
  const changes = new Map();
  for (const row of form.querySelectorAll('tr[data-product]')) {
    const product = products.find(p => p.id === row.dataset.product);
    if (!product) continue;
    const category = row.querySelector('[name=category]').value;
    const brand = row.querySelector('[name=brand]').value.trim();
    if (category !== (product.category || '') || brand !== (product.brand || '')) changes.set(product.id, {category, brand});
  }
  const used = new Set([...changes.values()].map(c => c.category));
  const order = ['face','eyes','lips','skin','nails','hair','brushes'];
  const added = organizeSections.filter(s => used.has(s.id) && !categories.some(([id]) => id === s.id))
    .sort((a,b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (!changes.size) { status.textContent = 'ماكو تغييرات للحفظ.'; return; }
  if (!confirm('راح ينضاف ' + added.length + ' قسم ويتحدّث ' + changes.size + ' منتج. نحفظ؟')) return;
  button.disabled = true;
  status.textContent = 'جاري الحفظ…';
  try {
    if ((await verifyRole())?.id !== verifiedUser?.id) throw Error('سجّل الدخول مجدداً.');
    const nextProducts = products.map(p => {
      const change = changes.get(p.id);
      if (!change) return p;
      const next = {...p, category: change.category};
      if (change.brand) next.brand = change.brand; else delete next.brand;
      return next;
    });
    // Built-in ids show the store's own section artwork; others start with a placeholder image.
    const builtIn = ['face','eyes','lips','skin','brushes'];
    const nextCategories = added.length
      ? [...categories, ...added.map(s => [s.id, s.name, builtIn.includes(s.id) ? s.id : 'quick-product-placeholder'])]
      : undefined;
    await persistCatalog('products', nextProducts, nextCategories);
    notify('تم حفظ الترتيب.');
    render();
  } catch (error) {
    status.textContent = error.message || 'تعذّر الحفظ.';
    button.disabled = false;
  }
});
