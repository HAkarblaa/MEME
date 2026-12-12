const productPublicationPlatforms = {tiktok:'تيك توك',instagram:'إنستغرام',facebook:'فيسبوك'};
function publicationBadges(product) {
  return '<div class="chips">' + Object.entries(productPublicationPlatforms).map(([key,label]) =>
    '<span class="status">' + label + ' · ' + (product.publishedOn?.includes(key) ? 'منشور' : 'غير منشور') + '</span>'
  ).join('') + '</div>';
}
const contentKey = 'lamsa-custom-content-v2';
const catalogLists = {categories, products, banners};
function withoutDemoItems(kind, items, accountingProductIds = new Set()) {
  if (kind === 'categories') {
    return items.filter(item => !demoCategories.some(([id,name]) =>
      item[0] === id && item[1] === name && (!item[2] || item[2] === id) && !item[3]));
  }
  if (kind === 'products') {
    return items.filter(item => accountingProductIds.has(item.id) ||
      !demoProducts.some(seed => seed.id === item.id && Object.keys(item).length === Object.keys(seed).length &&
        Object.keys(seed).every(key => JSON.stringify(item[key]) === JSON.stringify(seed[key]))));
  }
  if (kind === 'banners') {
    return items.filter(item => !demoBanners.some(seed => Object.keys(item).length === Object.keys(seed).length &&
      Object.keys(seed).every(key => item[key] === seed[key])));
  }
  return items;
}
try {
  const saved = JSON.parse(localStorage.getItem(contentKey));
  const previous = saved ? null : JSON.parse(localStorage.getItem('lamsa-custom-content-v1'));
  const book = JSON.parse(localStorage.getItem('lamsa-operations-v1'));
  const inventoryIds = new Set((book?.batches || []).map(batch => batch.product));
  for (const [kind, list] of Object.entries(catalogLists)) {
    if (Array.isArray(saved?.[kind])) list.splice(0, list.length, ...withoutDemoItems(kind,saved[kind],inventoryIds));
    else if (Array.isArray(previous?.[kind])) list.push(...withoutDemoItems(kind,previous[kind],inventoryIds));
  }
} catch {
  // Start with an empty catalog if saved content cannot be read.
}
const managementLabels = {categories:'الأقسام', products:'المنتجات', banners:'أشرطة الإعلانات'};
const imageTypes = 'image/jpeg,image/png,image/webp,image/avif';

function managementPage(param = '') {
  if (!previewAsManager) return '<h1>لوحة الإدارة</h1><a href="#home">الرئيسية</a>';
  const [kind, edit] = param.split(':');
  if (Object.hasOwn(managementLabels,kind)) return catalogManagement(kind,edit);
  const pending = state.orders.filter(order => !['delivered','cancelled'].includes(order.status)).length;
  const low = products.filter(p => !p.deleted && productAlerts(p).includes('low')).length;
  const expiry = products.filter(p => !p.deleted && productAlerts(p).includes('expiry')).length;
  const tiles = [
    ['manage/categories','الأقسام',categories.length + ' قسم'],
    ['manage/products','المنتجات',products.filter(p => !p.deleted).length + ' منتج'],
    ['manage/banners','أشرطة الإعلانات',banners.length + ' إعلان'],
    ['audit','سجل الإدارة والبلاغات','مراجعة القرارات والتعديلات'],
    ['manage-accounts','إدارة الحسابات','الموافقة على حسابات الزبائن'],
    ['orders','الطلبات',pending + ' طلب قيد المتابعة'],
    ['operations','المحاسبة وإدارة المخازن','فواتير ومخزون وصندوق وأرباح'],
    ['operations/marketing','تجهيز المنشورات','صور الإعلان ورابط الطلب'],
    ['settings','إعدادات المتجر','الاسم والتواصل والتوصيل']
  ];
  const preview = customerStoreUrl();
  preview.hash = 'home';
  return `<section class="admin-dashboard"><div class="row admin-heading"><h1>لوحة إدارة ${escape(state.settings.name)}</h1>
    <a class="button secondary" href="${escape(preview.href)}" target="_blank" rel="noopener">معاينة المتجر</a></div>
    <h2>نظرة عامة</h2><div class="chips">
    <a class="button secondary" href="#manage/products:low"><span>مخزون قليل</span> · ${low}</a>
    <a class="button secondary" href="#expiry-notifications"><span>تنبيه الصلاحية</span> · ${expiry}</a>
    </div><div class="admin-grid">${tiles.map(([path,title,summary]) =>
      `<a class="panel admin-tile" href="#${path}"><strong>${title}</strong><span>${summary}</span></a>`
    ).join('')}</div><div class="chips"><button class="secondary" data-workspace-backup>تصدير نسخة بيانات المتجر</button><button class="secondary" type="button" data-optimize-catalog>تسريع تحميل صور الكتالوج</button></div>${cloudRevision === 0 && (localStoreBackup.catalog.products.length || localStoreBackup.catalog.categories.length ||
    localStoreBackup.catalog.banners.length || localStoreBackup.accounting.entries.length || localStoreBackup.accounting.batches.length)
    ? '<p><button data-import-local-store>نقل بيانات هذا المتصفح إلى المتجر</button></p>' : ''}</section>`;
}

function categoryOptions(selected = '', placeholder = '') {
  return placeholder + categories.map(([id,name]) =>
    `<option value="${id}"${selected === id ? ' selected' : ''}>${escape(name)}</option>`
  ).join('');
}

function productPhotoPreview() {
  return `<div data-photo-preview hidden style="margin-block:10px">
    <strong>معاينة الصورة النهائية</strong>
    <p data-photo-preview-status role="status"></p>
    <img data-photo-preview-image alt="معاينة صورة المنتج بعد الترتيب" hidden
      style="width:min(100%,260px);height:auto;border-radius:12px">
  </div>`;
}

const productPhotoRequests = new WeakMap();
async function previewProductPhoto(form) {
  const box = form.querySelector('[data-photo-preview]');
  if (!box) return;
  const request = {};
  productPhotoRequests.set(form,request);
  const file = form.elements.image.files[0];
  const status = box.querySelector('[data-photo-preview-status]');
  const image = box.querySelector('[data-photo-preview-image]');
  box.hidden = !file;
  image.hidden = true;
  image.removeAttribute('src');
  if (!file) return;
  status.textContent = 'جاري ترتيب الصورة…';
  try {
    const enhance = !form.elements.keepOriginalPhoto?.checked;
    const {src,backgroundRemoved} = await readCatalogImage(file,enhance,true);
    if (!form.isConnected || productPhotoRequests.get(form) !== request) return;
    image.src = src;
    image.hidden = false;
    status.textContent = backgroundRemoved ? 'تمت إزالة الخلفية وترتيب الصورة.' :
      enhance ? 'تعذّر فصل الخلفية، فبقيت خلفية الصورة كما هي.' : 'تم اختيار إبقاء الخلفية الأصلية.';
  } catch (error) {
    if (form.isConnected && productPhotoRequests.get(form) === request) status.textContent = error.message;
  }
}

document.addEventListener('change', event => {
  const {form,name} = event.target;
  if (form && ['products','quick-product'].includes(form.dataset.content) &&
      ['image','keepOriginalPhoto'].includes(name)) previewProductPhoto(form);
});

function newProductCategoryFields() {
  return `<details class="panel">
      <summary>إضافة قسم جديد</summary>
      <label>اسم القسم الجديد<input name="newCategoryName" maxlength="80"></label>
      <label>صورة القسم (اختياري)<input name="newCategoryImage" type="file" accept="${imageTypes}"></label>
      <p class="muted">إذا كتبت اسم قسم جديد، ينحفظ المنتج بهذا القسم عند الضغط على حفظ.</p>
    </details>`;
}

function quickProductForm() {
  return `<form class="panel narrow" data-content="quick-product">
    <h2>إضافة منتج سريع</h2>
    <button type="button" class="secondary" data-ha-product>HA مساعد</button>
    <label>صورة المنتج (اختياري)<input name="image" type="file" accept="${imageTypes}"></label>
    ${productPhotoPreview()}
    <label>الرقم التسلسلي (اختياري)<input name="serialNumber" dir="ltr" maxlength="128" autocomplete="off"></label>
    <button class="secondary" type="button" data-scan-barcode>مسح الرقم التسلسلي بالكاميرا</button>
    <p data-barcode-status role="status" class="muted" hidden></p>
    <div data-barcode-camera hidden>
      <video muted playsinline aria-label="معاينة كاميرا المسح" style="width:100%;max-height:240px"></video>
      <button class="secondary" type="button" data-stop-barcode>إغلاق الكاميرا</button>
    </div>
    <label>اسم المنتج<input name="name" maxlength="80" required></label>
    <label>كلفة الشراء للأدمن<input name="purchaseCost" type="number" min="0" max="1000000000" step="1" required></label>
    <label>سعر البيع للزبون<input name="price" type="number" min="1" max="1000000000" step="1" required></label>
    <label>العدد<input name="stock" type="number" min="0" max="1000000" step="1" required></label>
    <label>القسم<select name="category">${categoryOptions('', '<option value="">بدون قسم</option>')}</select></label>
    ${newProductCategoryFields()}
    <div class="chips"><button type="submit">حفظ</button><a class="button secondary" href="#manage/products">إلغاء</a></div>
  </form>`;
}

async function saveQuickProduct(form,data) {
  const name = String(data.get('name') || '').trim();
  const fields = [['purchaseCost',0,1000000000],['price',1,1000000000],['stock',0,1000000]];
  const product = {name,category:'',image:'quick-product-placeholder',quickAdded:true,publishedOn:[]};
  for (const [key,min,max] of fields) {
    const raw = data.get(key);
    const value = Number(raw);
    if (raw == null || raw === '' || !Number.isInteger(value) || value < min || value > max) {
      notify('راجع الكلفة والسعر والعدد.');
      return;
    }
    product[key] = value;
  }
  if (!name || name.length > 80) { notify('اكتب اسم المنتج.'); return; }
  const serialNumber = (data.get('serialNumber') || '').trim();
  if (serialNumber.length > 128) { notify('الرقم التسلسلي طويل جداً.'); return; }
  const category = data.get('category') || '';
  const newCategoryName = (data.get('newCategoryName') || '').trim();
  const newCategoryImage = data.get('newCategoryImage');
  if ((newCategoryImage?.size && !newCategoryName) || newCategoryName.length > 80) {
    notify('اكتب اسم القسم الجديد.');
    return;
  }
  if (!newCategoryName && category && !categories.some(([id]) => id === category)) {
    notify('اختار قسم موجود.');
    return;
  }
  const submit = form.querySelector('button[type=submit]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const file = data.get('image');
    if (file?.size) product.image = await readCatalogImage(file, form.elements.image.files[0] !== haApprovedPhoto.get(form));
    const categoryImage = newCategoryName && newCategoryImage?.size ?
      await readCatalogImage(newCategoryImage) : 'quick-product-placeholder';
    if (!form.isConnected) return;
    let nextCategories;
    if (newCategoryName) {
      product.category = 'custom-' + crypto.randomUUID();
      nextCategories = [...categories,[product.category,newCategoryName,categoryImage]];
    } else product.category = category;
    product.serialNumber = serialNumber;
    product.id = 'custom-' + crypto.randomUUID();
    recordProductOpening(product,product.stock);
    try { await persistCatalog('products',[...products,product],nextCategories); }
    catch (error) { throw new Error(error.message || 'تعذّر الحفظ في Supabase.'); }
    location.hash = 'manage/products';
    notify('تمت إضافة المنتج.');
  } catch (error) {
    notify(error.message || 'تعذّر الحفظ.');
  } finally {
    submit.disabled = false;
  }
}

function catalogManagement(kind, edit) {
  const list = catalogLists[kind];
  const copyId = kind === 'products' && edit?.startsWith('copy-') ? edit.slice(5) : '';
  const index = kind === 'banners' ? Number(edit) : list.findIndex(item => (item.id || item[0]) === edit);
  const item = edit === undefined || edit === 'new' ? undefined : list[index];
  const base = '#manage/' + kind;
  const heading = `<a class="button secondary" href="#manage">‹ لوحة الإدارة</a><h1>${managementLabels[kind]}</h1>`;
  if (kind === 'products' && edit === 'backup') return heading + catalogBackupPanel();
  if (kind === 'products' && edit === 'quick') return heading + quickProductForm();
  const alert = kind === 'products' && ['low','expiry','soon','expired'].includes(edit) ? edit : '';
  if (copyId) {
    const source = products.find(product => product.id === copyId && !product.deleted);
    if (!source) return heading + '<p>العنصر غير موجود.</p>';
    const draft = {...source,id:'',barcode:'',serialNumber:'',expiry:'',stock:0,hidden:true,publishedOn:[],
      variants:source.variants?.map(variant => ({...variant,stock:0}))};
    return heading + '<a class="button secondary" href="#manage/products">رجوع</a>' + catalogForm(kind,draft,-1,copyId);
  }
  if (edit !== undefined && !alert) {
    if (edit !== 'new' && (!item || item.deleted)) return heading + '<p>العنصر غير موجود.</p>';
    return heading + '<a class="button secondary" href="' + base + '">رجوع</a>' + catalogForm(kind,item,index);
  }
  const filter = kind === 'products' ? `<div class="admin-filters"><label>بحث بالاسم أو الباركود أو الرقم التسلسلي<input id="admin-search" type="search"></label>
    <label>القسم<select id="admin-category-filter">${categoryOptions('', '<option value="">كل الأقسام</option>')}</select></label>
    <label>البراند<select id="admin-brand"><option value="">كل البراندات</option>${brandOptions(products)}</select></label>
    <label>تنبيهات المنتجات<select id="admin-alert"><option value="">كل المنتجات</option>
    <option value="low"${alert === 'low' ? ' selected' : ''}>مخزون قليل</option>
    <option value="expiry"${alert === 'expiry' ? ' selected' : ''}>تنبيه الصلاحية</option>
    <option value="soon"${alert === 'soon' ? ' selected' : ''}>قريب من انتهاء الصلاحية</option>
    <option value="expired"${alert === 'expired' ? ' selected' : ''}>منتهي الصلاحية</option></select></label></div>` : '';
  return heading + `<a class="button" href="${base}:new">إضافة ${{categories:'قسم',products:'منتج',banners:'إعلان'}[kind]}</a>` +
    (kind === 'products' ? ' <a class="button secondary" href="#manage/products:quick">إضافة منتج سريع</a> <a class="button secondary" href="#manage/products:backup">نسخة المنتجات</a>' : '') + filter +
    '<div id="admin-list">' + catalogRows(kind,'','',alert) + '</div>';
}

function catalogRows(kind, query = '', category = '', alert = '', brand = '') {
  const list = catalogLists[kind];
  const rows = list.map((item,index) => {
    if (kind === 'products' && item.deleted) return '';
    const isCategory = kind === 'categories';
    const id = isCategory ? item[0] : item.id ?? index;
    const name = isCategory ? item[1] : item.name ?? item.title;
    const terms = kind === 'products' ? [name,item.nameEn,item.barcode,item.serialNumber,translate(name)] : [name];
    if (!terms.some(value => value?.toLowerCase().includes(query.toLowerCase())) ||
      (category && item.category !== category) || (brand && brandKey(item.brand) !== brand) ||
      (alert && !productAlerts(item).includes(alert) && expiryStatus(item.expiry) !== alert)) return '';
    const image = isCategory ? item[2] || id : item.image;
    const summary = kind === 'products' ? money(item.price) + ' · ' + (Number.isFinite(availableStock(item)) ? 'الكمية ' + format.format(availableStock(item)) : 'الكمية غير محددة')
      : kind === 'banners' ? 'الترتيب ' + format.format(index + 1) : '';
    const moves = kind === 'products' ? '' : `
      <button class="secondary" type="button" data-move="${kind}/${index}/-1" aria-label="تحريك للأعلى" ${index === 0 ? 'disabled' : ''}>↑</button>
      <button class="secondary" type="button" data-move="${kind}/${index}/1" aria-label="تحريك للأسفل" ${index === list.length - 1 ? 'disabled' : ''}>↓</button>`;
    return `<article class="panel row admin-row">${photo(image,'','thumb')}<div class="grow"><strong>${escape(name)}</strong>
      <div class="muted">${summary}</div>
      ${kind === 'products' ? `<small>${item.hidden ? 'مخفي' : 'ظاهر'}${item.barcode ? ' · ' + escape(item.barcode) : ''}</small>
        ${item.serialNumber ? `<div>الرقم التسلسلي <bdi>${escape(item.serialNumber)}</bdi></div>` : ''}
        ${item.brand ? `<div class="muted">${escape(item.brand)}</div>` : ''}
        ${productAlerts(item).includes('low') ? '<div class="muted">مخزون قليل</div>' : ''}
        ${item.purchaseCost == null ? '' : `<div><span>كلفة الشراء</span> · ${money(item.purchaseCost)}</div>`}
        ${item.quickAdded ? '<span class="status">إضافة سريعة</span>' : ''}${expiryBadge(item)}${publicationBadges(item)}` : ''}
      </div><div class="admin-actions">
      <a class="button secondary" href="#manage/${kind}:${id}">${['soon','expired'].includes(alert) ? 'تعديل الصلاحية' : 'تعديل'}</a>
      ${kind === 'products' ? `<a class="button secondary" href="#manage/products:copy-${id}">نسخ المنتج</a> <a class="button secondary" href="#operations/marketing:${id}">تجهيز للنشر</a>` : ''}
      ${kind === 'products' && ['soon','expired'].includes(alert) ? `<button type="button" class="secondary" data-expiry-hide="${id}">${item.hidden ? 'إظهار المنتج' : 'إخفاء المنتج'}</button>` : ''}${moves}
      ${['products','categories'].includes(kind) ? `<button type="button" class="secondary" data-catalog-delete="${kind}" data-catalog-id="${escape(id)}">حذف</button>` : ''}
      </div></article>`;
  }).join('');
  return rows || '<p class="panel">ماكو عناصر للعرض.</p>';
}

function catalogForm(kind, item, index, copyId = '') {
  const isCategory = kind === 'categories';
  const isBanner = kind === 'banners';
  const name = isCategory ? item?.[1] : item?.name ?? item?.title;
  const image = isCategory ? item?.[2] || item?.[0] : item?.image;
  const selected = isBanner ? item?.route.split('/')[1] : item?.category;
  const allowUnassigned = item && !item.category;
  const category = isCategory ? '' : `<label>القسم<select name="category" ${isBanner ? 'required' : ''}>${categoryOptions(selected,
    allowUnassigned ? '<option value="">بدون قسم</option>' : '<option value="">اختار القسم</option>')}</select></label>
    ${kind === 'products' ? newProductCategoryFields() : ''}`;
  const extra = isCategory ? '' : isBanner ? `<label>نص زر الإعلان<input name="copy" maxlength="40" required value="${escape(item?.copy || '')}"></label>` :
    `<label>سعر البيع للزبون بالدينار العراقي<input name="price" type="number" min="1" max="1000000000" value="${item?.price ?? ''}" required></label>
    <label>السعر قبل الخصم (اختياري)<input name="oldPrice" type="number" min="1" max="1000000000" value="${item?.old > item?.price ? item.old : ''}"></label>
    <label>كلفة شراء المنتج للأدمن بالدينار العراقي<input name="purchaseCost" type="number" min="0" max="1000000000" value="${item?.purchaseCost ?? ''}" required></label>
    <label>الكمية المتوفرة<input name="stock" type="number" min="0" max="1000000" value="${item && Number.isFinite(availableStock(item)) ? availableStock(item) : ''}" required></label>
    <label>الدرجة (اختياري)<input name="shadeName" maxlength="60" value="${escape(item?.shadeName || '')}"></label>
    <label>البراند (اختياري)<input name="brand" list="brand-suggestions" maxlength="80" value="${escape(item?.brand || '')}"></label>
    <datalist id="brand-suggestions">${[...new Set(products.map(p => p.brand).filter(Boolean))].map(brand =>
      `<option value="${escape(brand)}"></option>`).join('')}</datalist>
    <label>الحجم<input name="size" maxlength="60" value="${escape(item?.size || '')}"></label>
    <label>نوع البشرة<input name="skin" maxlength="80" value="${escape(item?.skin || '')}"></label>
    <label>درجة التغطية<input name="coverage" maxlength="60" value="${escape(item?.coverage || '')}"></label>
    <label>طريقة الاستخدام<textarea name="usage" maxlength="600">${escape(item?.usage || '')}</textarea></label>
    <label><input type="checkbox" name="hidden"${item?.hidden ? ' checked' : ''}> إخفاء المنتج من المتجر</label>
    <label>درجات الألوان ومخزونها<textarea name="variants" rows="5" dir="auto" placeholder="وردي | #b35470 | 8">${escape(
      (item?.variants || []).map(v => [v.name,v.color,availableStock(item,v.name),v.nameEn || ''].join(' | ')).join('\n')
    )}</textarea></label><p class="muted">كل سطر درجة واحدة بصيغة الاسم | اللون HEX | الكمية | الاسم بالإنجليزية (اختياري). إذا أضفت أكثر من درجة، خلّي العدد يساوي مجموع كمياتها.</p>
    <label>الوصف بالإنجليزية<textarea name="descriptionEn" maxlength="600" dir="ltr">${escape(item?.descriptionEn || '')}</textarea></label>
    <label>نوع المنتج<input name="type" maxlength="60" value="${escape(item ? productType(item) : '')}"></label>
    <label>الرقم التسلسلي (اختياري)<input name="serialNumber" dir="ltr" maxlength="128" autocomplete="off" value="${escape(item?.serialNumber || '')}"></label>
    <button class="secondary" type="button" data-scan-serial>مسح الرقم التسلسلي بالكاميرا</button>
    <label>الباركود<input name="barcode" dir="ltr" autocomplete="off" maxlength="128" value="${escape(item?.barcode || '')}"></label>
    <button class="secondary" type="button" data-scan-barcode>مسح الباركود بالكاميرا</button>
    <p data-barcode-status role="status" class="muted" hidden></p>
    <div data-barcode-camera hidden>
      <video muted playsinline aria-label="معاينة كاميرا الباركود" style="width:100%;max-height:240px"></video>
      <button class="secondary" type="button" data-stop-barcode>إغلاق الكاميرا</button>
    </div>
    <label>تاريخ انتهاء الصلاحية (اختياري)<input name="expiry" type="text" dir="ltr" maxlength="10" placeholder="DD/MM/YYYY" aria-describedby="expiry-format" value="${escape(displayExpiry(item?.expiry))}"></label>
    <small id="expiry-format">يوم / شهر / سنة</small>
    <label>الوصف<textarea name="description" maxlength="600">${escape(item?.description || '')}</textarea></label>
    <label>صور إضافية للمنتج <small>اختياري، حتى 3 صور</small><input type="file" name="gallery" accept="${imageTypes}" multiple></label>
    ${item?.gallery?.length ? `<small>${item.gallery.length} صور إضافية محفوظة. اختيار صور جديدة يستبدلها.</small>` : ''}`;
  return `<form class="panel narrow" data-content="${kind}" data-index="${item && !copyId ? index : ''}" data-copy-id="${escape(copyId)}">
    <h2>${copyId ? 'نسخ المنتج' : item ? 'تعديل' : 'إضافة'}</h2>
    <label>${isBanner ? 'عنوان الإعلان' : kind === 'products' ? 'الاسم بالعربي' : 'الاسم'}<input name="name" maxlength="80" required value="${escape(name || '')}"></label>
    ${!isBanner ? `<label>الاسم بالإنجليزية (اختياري)<input name="nameEn" maxlength="80" dir="ltr" value="${escape(isCategory ? item?.[3] || '' : item?.nameEn || '')}"></label>` : ''}
    ${category}${extra}${image ? photo(image,'الصورة الحالية','thumb') : ''}
    <label>${image ? 'استبدال الصورة' : 'الصورة الرئيسية'}<input name="image" type="file" accept="${imageTypes}" ${item ? '' : 'required'}></label>
    ${kind === 'products' ? '<button type="button" class="secondary" data-ha-product>HA مساعد</button>' + productPhotoPreview() : ''}
    ${kind === 'products' ? `<section class="panel" data-product-post-art="${escape(image || '')}">
      <h3>صور النشر التلقائية</h3>
      <label><input type="checkbox" name="keepOriginalPhoto"> إبقاء خلفية الصور المرفوعة</label><p data-post-art-message role="status"></p>
      <div class="product-post-formats">${[['square','مربعة','1080 × 1080'],['vertical','عمودية','1080 × 1920']].map(([key,label,size]) =>
        `<div><strong>${label} · <bdi>${size}</bdi></strong><canvas data-post-format="${key}" hidden></canvas>
        <button type="button" class="secondary" data-post-download="${key}" disabled>تنزيل الصورة</button></div>`
      ).join('')}</div></section>
      <fieldset class="panel"><legend>حالة النشر على المنصات</legend>
      <p class="muted">علّم المنصة بعد ما تتأكد أن المنتج اننشر بحسابك.</p>
      ${Object.entries(productPublicationPlatforms).map(([key,label]) =>
        `<label><input name="publishedOn" type="checkbox" value="${key}" ${item?.publishedOn?.includes(key) ? 'checked' : ''}> ${label}</label>`
      ).join('')}</fieldset>
      ${item?.id ? `<a class="button secondary" href="#operations/marketing:${item.id}">تجهيز للنشر</a>` : ''}` : ''}
    <div class="chips"><button type="submit">حفظ</button><a class="button secondary" href="#manage/${kind}">إلغاء</a></div></form>`;
}

async function writeCatalogSnapshot(changes) {
  const catalog = await saveWorkspace({catalog:{...catalogLists,...changes}});
  for (const [kind,items] of Object.entries(catalog)) {
    const current = catalogLists[kind];
    current.splice(0,current.length,...items);
  }
}
async function persistCatalog(kind, next, nextCategories) {
  const changes = {[kind]:next};
  if (nextCategories) changes.categories = nextCategories;
  await writeCatalogSnapshot(changes);
}

async function deleteCatalogItem(kind,id) {
  if (!previewAsManager) return;
  if (kind === 'products') {
    const item = products.find(p => p.id === id && !p.deleted);
    if (!item || !window.confirm('تحذف «' + item.name + '» من المتجر؟ تبقى حركات المخزون والفواتير محفوظة.')) return;
    await writeCatalogSnapshot({products:products.map(p => p === item ? {...p,deleted:true,hidden:true} : p)});
  } else if (kind === 'categories') {
    const section = categories.find(([key]) => key === id);
    if (!section || !window.confirm('تحذف قسم «' + section[1] + '»؟ منتجاته تبقى بالمتجر بدون قسم.')) return;
    await writeCatalogSnapshot({
      categories:categories.filter(([key]) => key !== id),
      products:products.map(product => product.category === id ? {...product,category:''} : product),
      banners:banners.map(banner => banner.route === 'shop/' + id ? {...banner,route:'shop'} : banner)
    });
  } else return;
  render();
  notify('تم الحذف.');
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-catalog-delete]');
  if (!button) return;
  try { await deleteCatalogItem(button.dataset.catalogDelete,button.dataset.catalogId); }
  catch { notify('تعذّر حفظ الحذف.'); }
});

function catalogBackupPanel() {
  return `<section class="panel narrow">
    <h2>نسخة المنتجات والأقسام</h2>
    <p>الملف يحتوي صور المنتجات والأقسام وكلفة الشراء. احتفظ به بمكان خاص.</p>
    <button type="button" data-catalog-export>تصدير نسخة</button>
    <hr>
    <label>اختار ملف النسخة<input type="file" id="catalog-backup-file" accept=".json,application/json"></label>
    <button type="button" class="secondary" data-catalog-import>استيراد نسخة</button>
    <p class="muted">الاستيراد يضيف العناصر الجديدة. العناصر الموجودة تبقى بنسختها الحالية.</p>
    <p id="catalog-backup-status" role="status"></p>
    <a class="button secondary" href="#manage/products">رجوع للمنتجات</a>
  </section>`;
}

function catalogBackupData() {
  return {format:'lamsa-beauty-catalog',version:1,categories,
    products:products.filter(product => !product.deleted).map(product => {
      const {accountingOpening,stock,variants,...fields} = product;
      const available = availableStock(product);
      return {...fields,stock:Number.isFinite(available) ? available : null,
        variants:variants?.map(variant => ({...variant,stock:availableStock(product,variant.name)}))};
    })};
}

function catalogBackupImage(value) {
  if (isStoreMedia(value)) return value;
  if (typeof value !== 'string' || !/^(?:[a-z0-9_-]+|data:image\/(?:webp|png);base64,[a-z0-9+/=]+)$/i.test(value)) {
    throw new Error('ملف النسخة يحتوي على مسار صورة غير صالح.');
  }
  return value;
}

async function mergeCatalogBackup(backup) {
  if (backup?.format !== 'lamsa-beauty-catalog' || backup.version !== 1 ||
      !Array.isArray(backup.categories) || !Array.isArray(backup.products)) {
    throw new Error('اختار ملف نسخة منتجات لمسة بيوتي.');
  }
  const validId = value => typeof value === 'string' && /^[a-z0-9_-]{1,100}$/i.test(value);
  const integer = value => Number.isSafeInteger(value) && value >= 0;
  const nextCategories = [...categories];
  const nextProducts = [...products];
  const sectionIds = new Set(categories.map(([id]) => id));
  const productIds = new Set(products.map(product => product.id));
  for (const section of backup.categories) {
    if (!Array.isArray(section) || !validId(section[0]) || typeof section[1] !== 'string' || !section[1].trim()) {
      throw new Error('ملف النسخة يحتوي على قسم غير صالح.');
    }
    const [id,name,image,english] = section;
    if (sectionIds.has(id)) continue;
    nextCategories.push([id,name.trim().slice(0,80),catalogBackupImage(image || id),typeof english === 'string' ? english.slice(0,80) : '']);
    sectionIds.add(id);
  }
  for (const item of backup.products) {
    if (!validId(item?.id) || typeof item.name !== 'string' || !item.name.trim() ||
      !integer(item.price) || item.price === 0 || (item.stock != null && !integer(item.stock))) {
      throw new Error('ملف النسخة يحتوي على منتج غير صالح.');
    }
    if (productIds.has(item.id)) continue;
    const product = {id:item.id,name:item.name.trim().slice(0,80),price:item.price,
      category:sectionIds.has(item.category) ? item.category : '',image:catalogBackupImage(item.image),
      stock:item.stock == null ? null : item.stock + soldQuantity(item.id),
      hidden:item.hidden === true,quickAdded:item.quickAdded === true};
    for (const key of ['nameEn','description','descriptionEn','brand','size','skin','coverage','usage','shadeName','type','barcode','serialNumber']) {
      if (typeof item[key] === 'string') product[key] = item[key].slice(0,600);
    }
    if (typeof item.expiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.expiry)) product.expiry = item.expiry;
    if (integer(item.purchaseCost)) product.purchaseCost = item.purchaseCost;
    if (integer(item.old) && item.old > item.price) product.old = item.old;
    if (item.detail) product.detail = catalogBackupImage(item.detail);
    if (Array.isArray(item.gallery)) product.gallery = item.gallery.slice(0,3).map(catalogBackupImage);
    if (Array.isArray(item.shades)) product.shades = item.shades.filter(shade => typeof shade === 'string' && !/[<>"&]/.test(shade)).slice(0,30);
    if (Array.isArray(item.variants)) {
      const names = new Set();
      product.variants = item.variants.slice(0,30).map(variant => {
        if (typeof variant?.name !== 'string' || !variant.name.trim() || names.has(variant.name) ||
          typeof variant.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(variant.color) || !integer(variant.stock)) {
          throw new Error('ملف النسخة يحتوي على درجة غير صالحة.');
        }
        names.add(variant.name);
        return {name:variant.name,color:variant.color,nameEn:typeof variant.nameEn === 'string' ? variant.nameEn : '',
          stock:variant.stock + soldQuantity(item.id,variant.name)};
      });
    }
    product.publishedOn = Array.isArray(item.publishedOn) ?
      item.publishedOn.filter(key => typeof key === 'string' && Object.hasOwn(productPublicationPlatforms,key)) : [];
    nextProducts.push(product);
    productIds.add(product.id);
  }
  const addedProducts = nextProducts.length - products.length;
  const addedCategories = nextCategories.length - categories.length;
  if (addedProducts || addedCategories) await writeCatalogSnapshot({categories:nextCategories,products:nextProducts});
  return {addedProducts,addedCategories};
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-catalog-export],[data-catalog-import]');
  if (!button || !previewAsManager || button.disabled) return;
  const status = document.querySelector('#catalog-backup-status');
  if (!status) return;
  if (button.hasAttribute('data-catalog-export')) {
    const file = new Blob([JSON.stringify(catalogBackupData())],{type:'application/json'});
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lamsa-beauty-catalog-' + new Date().toISOString().slice(0,10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),10000);
    status.textContent = 'تم تجهيز ملف النسخة للتنزيل.';
    return;
  }
  const file = document.querySelector('#catalog-backup-file').files[0];
  if (!file || file.size > 16 * 1024 * 1024) { status.textContent = 'اختار ملف JSON بحجم أقل من 16 MB.'; return; }
  button.disabled = true;
  try {
    const backup = JSON.parse(await file.text());
    if (!status.isConnected) return;
    const {addedProducts,addedCategories} = await mergeCatalogBackup(backup);
    status.textContent = 'تم الاستيراد. المنتجات الجديدة: ' + addedProducts + '، الأقسام الجديدة: ' + addedCategories + '.';
  } catch (error) {
    status.textContent = error.name === 'QuotaExceededError' ? 'مساحة المتصفح ما تكفي للنسخة.' :
      error instanceof SyntaxError ? 'ملف JSON غير صالح.' : error.message;
  } finally { button.disabled = false; }
});

async function moveCatalogItem(value) {
  if (!previewAsManager) return;
  const [kind, rawIndex, rawDelta] = value.split('/');
  if (!['categories','banners'].includes(kind)) return;
  const index = Number(rawIndex), target = index + Number(rawDelta);
  const next = [...catalogLists[kind]];
  if (!next[index] || !next[target]) return;
  [next[index],next[target]] = [next[target],next[index]];
  try { await persistCatalog(kind,next); }
  catch { notify('تعذّر حفظ الترتيب.'); return; }
  render();
}
function cleanProductBackground(pixels,width,height) {
  const size = width * height;
  if (width < 20 || height < 20) return null;
  const corners = [0,width-1,size-width,size-1];
  const color = [0,1,2].map(channel => corners.reduce((sum,i) => sum + pixels[i*4+channel],0)/4);
  const close = i => pixels[i*4+3] < 20 || color.every((value,channel) => Math.abs(value-pixels[i*4+channel]) <= 32);
  if (!corners.every(close)) return null;
  const visited = new Uint8Array(size);
  const queue = new Int32Array(size);
  let end = 0;
  function enqueue(i) {
    if (!visited[i] && close(i)) {
      visited[i] = 1;
      queue[end++] = i;
    }
  }
  for (let x=0;x<width;x++) { enqueue(x); enqueue(size-width+x); }
  for (let y=1;y<height-1;y++) { enqueue(y*width); enqueue(y*width+width-1); }
  for (let start=0;start<end;start++) {
    const i = queue[start], x = i % width;
    if (x > 0) enqueue(i-1);
    if (x < width-1) enqueue(i+1);
    if (i >= width) enqueue(i-width);
    if (i < size-width) enqueue(i+width);
  }
  if (end < size * .12 || end > size * .93) return null;
  let left = width, top = height, right = -1, bottom = -1;
  for (let i=0;i<size;i++) {
    if (visited[i] || pixels[i*4+3] < 20) continue;
    const x = i % width, y = Math.floor(i/width);
    left = Math.min(left,x); right = Math.max(right,x);
    top = Math.min(top,y); bottom = Math.max(bottom,y);
  }
  if (right-left < width*.08 || bottom-top < height*.08) return null;
  for (let i=0;i<end;i++) pixels[queue[i]*4+3] = 0;
  return [left,top,right-left+1,bottom-top+1];
}

function finishProductPhoto(source) {
  const ctx = source.getContext('2d');
  const pixels = ctx.getImageData(0,0,source.width,source.height);
  const bounds = cleanProductBackground(pixels.data,source.width,source.height);
  if (!bounds) return source;
  ctx.putImageData(pixels,0,0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 900;
  const target = canvas.getContext('2d');
  const background = target.createLinearGradient(0,0,900,900);
  background.addColorStop(0,'#fffaf7');
  background.addColorStop(1,'#f5e5e8');
  target.fillStyle = background;
  target.fillRect(0,0,900,900);
  const scale = 736 / Math.max(bounds[2],bounds[3]);
  const width = bounds[2]*scale, height = bounds[3]*scale;
  target.drawImage(source,...bounds,(900-width)/2,(900-height)/2,width,height);
  return canvas;
}

async function readCatalogImage(file, enhance = false, includePreviewStatus = false) {
  const allowed = ['image/jpeg','image/png','image/webp','image/avif'];
  if (!allowed.includes(file?.type) || file.size > 10000000) {
    throw new Error('اختار صورة JPG أو PNG أو WebP أو AVIF بحجم أقصى 10 MB.');
  }
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('تعذّر فتح الصورة. اختار صورة ثانية.'); }
  try {
    const scale = Math.min(1,1000 / Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(bitmap.width * scale));
    canvas.height = Math.max(1,Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const finalCanvas = enhance ? finishProductPhoto(canvas) : canvas;
    const src = finalCanvas.toDataURL('image/webp',0.82);
    return includePreviewStatus ? {src,backgroundRemoved:finalCanvas !== canvas} : src;
  } finally {
    bitmap.close();
  }
}

async function saveCatalogItem(form, data) {
  if (!previewAsManager) return;
  const kind = form.dataset.content;
  if (kind === 'quick-product') { return saveQuickProduct(form,data); }
  const index = form.dataset.index === '' ? -1 : Number(form.dataset.index);
  const list = catalogLists[kind];
  const previous = list[index];
  const source = previous || (kind === 'products' && form.dataset.copyId ? products.find(p => p.id === form.dataset.copyId) : undefined);
  const name = data.get('name').trim();
  let category = data.get('category');
  const copy = data.get('copy')?.trim();
  if (!name || (kind === 'banners' && !copy)) {
    notify('اكتب الاسم والبيانات المطلوبة.');
    return;
  }
  const button = form.querySelector('button[type=submit]');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const file = data.get('image');
    const isCategory = kind === 'categories';
    const enhance = kind === 'products' && !data.has('keepOriginalPhoto') &&
      form.elements.image.files[0] !== haApprovedPhoto.get(form);
    const image = file?.size ? await readCatalogImage(file,enhance)
      : isCategory ? source?.[2] || source?.[0] : source?.image;
    if (!image) throw new Error('اختار صورة رئيسية.');
    const id = 'custom-' + crypto.randomUUID();
    let item, nextCategories;
    if (isCategory) {
      item = [previous?.[0] || id,name,image,data.get('nameEn')?.trim() || ''];
    } else if (kind === 'products') {
      const newCategoryName = (data.get('newCategoryName') || '').trim();
      const newCategoryImage = data.get('newCategoryImage');
      if ((newCategoryImage?.size && !newCategoryName) || newCategoryName.length > 80) {
        throw new Error('اكتب اسم القسم الجديد.');
      }
      if (newCategoryName) {
        const image = newCategoryImage?.size ? await readCatalogImage(newCategoryImage) : 'quick-product-placeholder';
        category = 'custom-' + crypto.randomUUID();
        nextCategories = [...categories,[category,newCategoryName,image]];
      } else if (!(source && !source.category && !category) && !categories.some(([id]) => id === category)) {
        throw new Error('اختار قسم موجود أو أضف قسم جديد.');
      }
      const files = data.getAll('gallery').filter(file => file.size);
      if (files.length > 3) throw new Error('اختار 3 صور إضافية كحد أقصى.');
      const gallery = files.length ? await Promise.all(files.map(file => readCatalogImage(file,enhance))) : source?.gallery;
      const price = Number(data.get('price'));
      const cost = Number(data.get('purchaseCost'));
      const stock = Number(data.get('stock'));
      const oldPrice = Number(data.get('oldPrice'));
      if (!data.get('purchaseCost') || !data.get('stock') || !Number.isInteger(cost) || cost < 0 ||
        !Number.isInteger(stock) || stock < 0 || !Number.isInteger(price) || price < 1) {
        throw new Error('أدخل كلفة الشراء وسعر البيع والعدد.');
      }
      if (data.get('oldPrice') && (!Number.isInteger(oldPrice) || oldPrice <= price)) {
        throw new Error('السعر قبل الخصم لازم يكون أعلى من سعر البيع.');
      }
      item = {...source,id:previous?.id || id,name,category,image,gallery,price,old:oldPrice || null,purchaseCost:cost,
        stock:stock + soldQuantity(previous?.id),description:data.get('description').trim(),
        type:data.get('type')?.trim() || '',barcode:data.get('barcode')?.trim() || '',expiry:parseExpiry(data.get('expiry'))};
      for (const field of ['nameEn','descriptionEn','brand','size','skin','coverage','usage']) item[field] = data.get(field)?.trim() || '';
      item.serialNumber = (data.get('serialNumber') || '').trim();
      item.shadeName = data.get('shadeName')?.trim() || '';
      item.publishedOn = data.getAll('publishedOn').filter(key => Object.hasOwn(productPublicationPlatforms,key));
      item.hidden = data.has('hidden');
      item.variants = parseVariants(data.get('variants'),previous?.id);
      if (previous?.variants?.length) {
        const reserved = new Set([
          ...state.cart.filter(line => line.id === previous.id).map(line => line.shade),
          ...state.orders.filter(order => order.status !== 'cancelled').flatMap(order =>
            (order.items || []).filter(line => line.id === previous.id).map(line => line.shade))
        ]);
        if (item.variants.length && previous.variants.some(v => reserved.has(v.name) && !item.variants.some(next => next.name === v.name))) {
          throw new Error('درجة مرتبطة بسلة أو طلب. خلي اسمها وحدد كميتها بصفر لإيقافها.');
        }
      }
      if (item.variants.length && availableStock(item) !== stock) throw new Error('العدد لازم يساوي مجموع الكميات المتوفرة بالدرجات.');
      if (item.variants.length && state.cart.some(line => line.id === item.id && availableStock(item,line.shade) < cartQuantity(item.id,line.shade))) {
        throw new Error('كمية الدرجة أقل من الكمية الموجودة بالسلة.');
      }
      if (!previous) recordProductOpening(item,stock);
      if (file?.size) delete item.detail;
    } else {
      item = {title:name,copy,image,route:'shop/' + category};
    }
    const next = [...list];
    if (previous && list[index] !== previous) throw new Error('تغيّر ترتيب العناصر. افتح العنصر من جديد.');
    if (previous) next[index] = item;
    else next.push(item);
    try { await persistCatalog(kind,next,nextCategories); }
    catch (error) { throw new Error(error.message || 'تعذّر الحفظ في Supabase.'); }
    if (form.isConnected) {
      if (kind === 'products' && !previous) location.hash = 'manage/products:' + item.id;
      else if (kind === 'products') render();
      else location.hash = 'manage/' + kind;
    }
    notify('تم الحفظ');
  } catch (error) {
    notify(error.message || 'تعذّر الحفظ.');
  } finally {
    button.disabled = false;
  }
}

let stopProductBarcodeScan;

document.addEventListener('click', event => {
  const button = event.target.closest('[data-scan-serial]');
  if (button) scanProductBarcode(button.form,true);
});

async function scanProductBarcode(form, serialRequested = false) {
  const kind = form?.dataset.content;
  if (!previewAsManager || !['products','quick-product'].includes(kind) || stopProductBarcodeScan) return;
  const serial = serialRequested || kind === 'quick-product';
  const input = serial ? form.elements.serialNumber : form.elements.barcode;
  const status = form.querySelector('[data-barcode-status]');
  const camera = form.querySelector('[data-barcode-camera]');
  const video = camera.querySelector('video');
  const show = message => {
    status.hidden = false;
    status.textContent = translate(message);
  };
  if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) {
    show('المسح بالكاميرا غير متاح بهالمتصفح. تگدر تكتب الباركود أو تستخدم قارئ باركود خارجي.');
    input.focus();
    return;
  }

  let stream;
  let active = true;
  let scanTimer;
  function stop() {
    active = false;
    clearTimeout(scanTimer);
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    camera.hidden = true;
    status.hidden = true;
    if (stopProductBarcodeScan === stop) stopProductBarcodeScan = undefined;
  }
  stopProductBarcodeScan = stop;

  try {
    camera.hidden = false;
    show('انتظر إذن الكاميرا…');
    const detector = new BarcodeDetector();
    stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if (!active || !form.isConnected) { stop(); return; }
    video.srcObject = stream;
    await video.play();
    if (!active || !form.isConnected) { stop(); return; }
    show('قرّب الباركود للكاميرا وخليه واضح.');
    async function readFrame() {
      if (!active || !form.isConnected) { stop(); return; }
      try {
        const codes = await detector.detect(video);
        if (!active || !form.isConnected) { stop(); return; }
        const value = codes.find(code => code.rawValue && code.rawValue.length <= input.maxLength)?.rawValue;
        if (value) {
          input.value = value;
          stop();
          show(serial ? 'تمت تعبئة الرقم التسلسلي من الكود.' : 'تمت قراءة الباركود.');
          input.focus();
          return;
        }
        scanTimer = setTimeout(readFrame,180);
      } catch {
        if (!active) return;
        stop();
        show('تعذّرت قراءة الباركود. جرّب الإضاءة أو اكتبه يدوياً.');
      }
    }
    await readFrame();
  } catch (error) {
    if (!active) return;
    stop();
    show(error.name === 'NotAllowedError' ? 'اسمح للمتصفح باستخدام الكاميرا أو اكتب الباركود يدوياً.'
      : 'تعذّر فتح الكاميرا. تگدر تكتب الباركود يدوياً.');
  }
}

function parseVariants(value, id) {
  const rows = (value || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (rows.length > 30) throw new Error('الحد الأقصى 30 درجة.');
  const names = new Set();
  return rows.map(row => {
    const [name,color,quantity,nameEn = '',...extra] = row.split('|').map(part => part.trim());
    const stock = Number(quantity);
    if (!name || name.length > 60 || nameEn.length > 60 || !/^#[0-9a-f]{6}$/i.test(color || '') ||
      !/^\d+$/.test(quantity || '') || stock > 1000000 || names.has(name) || extra.length) {
      throw new Error('راجع أسماء الدرجات والألوان والكميات. كل اسم لازم يكون مختلف.');
    }
    names.add(name);
    return {name,color,nameEn,stock:stock + soldQuantity(id,name)};
  });
}
function displayExpiry(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : '';
}
function parseExpiry(value) {
  const text = (value || '').trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
  if (!text) return '';
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (parts) {
    const [,day,month,year] = parts;
    const iso = year + '-' + month.padStart(2,'0') + '-' + day.padStart(2,'0');
    const date = new Date(iso + 'T00:00:00Z');
    if (year !== '0000' && Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso + 'T')) return iso;
  }
  throw new Error('اكتب تاريخ صحيح بترتيب يوم / شهر / سنة.');
}
function expiryStatus(iso, now = new Date()) {
  if (!displayExpiry(iso)) return '';
  const today = Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
  const days = (Date.parse(iso) - today) / 86400000;
  return days < 0 ? 'expired' : days <= 30 ? 'soon' : '';
}
const expiryLabels = {soon:'قريب من انتهاء الصلاحية',expired:'منتهي الصلاحية'};
function expiryBadge(product) {
  const status = expiryStatus(product.expiry);
  const date = displayExpiry(product.expiry);
  if (!date) return '';
  return `<div class="expiry-meta"><bdi>${date}</bdi> ${status ?
    `<span class="expiry-badge expiry-${status}">${expiryLabels[status]}</span>` : ''}</div>`;
}
function expiryNotifications() {
  if (!previewAsManager) return '<h1>الرئيسية</h1><a href="#home">الرئيسية</a>';
  return '<a class="button secondary" href="#manage">رجوع</a><h1>إشعارات الصلاحية</h1><p>القريب من الانتهاء يعني خلال 30 يوم.</p>' +
    Object.entries(expiryLabels).reverse().map(([status,label]) =>
      `<h2><span class="expiry-badge expiry-${status}">${label}</span></h2>` + catalogRows('products','','',status)
    ).join('');
}
function updateExpiryBell() {
  if (!previewAsManager) return;
  const count = products.filter(product => !product.deleted && expiryStatus(product.expiry)).length;
  document.querySelector('#expiry-notice-count').textContent = count ? format.format(count) : '';
}
function productAlerts(product) {
  return [availableStock(product) <= 5 || product.variants?.some(v => availableStock(product,v.name) <= 5) ? 'low' : '',
    expiryStatus(product.expiry) ? 'expiry' : ''].filter(Boolean);
}

async function toggleExpiryProduct(id) {
  if (!previewAsManager) return;
  const item = products.find(product => product.id === id);
  if (!item || !expiryStatus(item.expiry)) return;
  try { await persistCatalog('products',products.map(product => product === item ? {...product,hidden:!item.hidden} : product)); }
  catch { notify('تعذّر الحفظ.'); return; }
  render();
}
