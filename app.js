const view = document.querySelector('#view');
const notice = document.querySelector('#notice');
const format = new Intl.NumberFormat('ar-IQ', {numberingSystem:'latn'});
const money = amount => '<bdi dir="ltr">' + format.format(amount) + '</bdi> د.ع';
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[char]);
const photo = (name, alt = '', css = '', eager = false) => {
  const remote = isStoreMedia(name);
  const src = remote || inlinePhoto.test(name) ? name : './' + name + '.webp';
  return '<img decoding="async" ' + (eager ? '' : 'loading="lazy" ') +
    (remote ? 'crossorigin="anonymous" ' : '') + 'class="' + css + '" src="' + escape(src) + '" alt="' + escape(alt) + '">';
};
const previewAsManager = document.body.dataset.siteRole === 'manager';
function customerStoreUrl() {
  const url = new URL('./',location.href);
  url.searchParams.set('view','customer');
  return url;
}
const orderLabel = previewAsManager ? 'إدارة الطلبات' : 'طلباتي';
const defaultSettings = {name:'MEME', contact:'', delivery:4000};
function storeSettings(settings) {
  const current = {...defaultSettings,...settings};
  const name = String(current.name ?? '').trim();
  const legacyNames = ['لمسة بيوتي','lamsa beauty','آدم ستور','ادم ستور','adam store','آدم ستور | adam store'];
  current.name = name && !legacyNames.includes(name.toLowerCase()) ? name : defaultSettings.name;
  return current;
}
const orderStatuses = {
  pending:'بانتظار التأكيد',
  confirmed:'تم تأكيد الطلب', preparing:'قيد التجهيز', shipped:'خرج للتوصيل',
  delivered:'تم التسليم', cancelled:'ملغي'
};
const key = 'lamsa-cart-v2';
const legacyStoreKey = 'lamsa-demo-v1';
const initial = {cart:[], favorites:[], orders:[], profile:null, coupon:false, settings:defaultSettings};
let state;
try { state = {...initial, ...JSON.parse(localStorage.getItem(key) || localStorage.getItem(legacyStoreKey))}; }
catch { state = {...initial}; }
state.settings = storeSettings(state.settings);
let checkoutDraft = null;
// Delivery details from the last successful order on this device, offered on the next checkout.
const savedCheckoutKey = 'meme-checkout-info-v1';
function savedCheckoutInfo() {
  try {
    const saved = JSON.parse(localStorage.getItem(savedCheckoutKey)) || {};
    return Object.fromEntries(['name','phone','province','address'].filter(field => typeof saved[field] === 'string').map(field => [field,saved[field]]));
  } catch { return {}; }
}
let guestOrderId = "";
try { guestOrderId = sessionStorage.getItem("meme-guest-order") || ""; } catch {}
state.coupon = false;

let timer;
let noticeTimer;

function save() {
  localStorage.setItem(key, JSON.stringify({cart:state.cart,favorites:guestFavorites || state.favorites}));
  updateNavigation();
}
function notify(message, cartLink = false) {
  notice.textContent = translate(message);
  if (cartLink) {
    const link = document.createElement('a');
    link.href = '#cart';
    link.textContent = translate('عرض السلة');
    notice.append(link);
  }
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, cartLink ? 6000 : 2400);
}
function route() {
  const [path, param] = (location.hash.slice(1) || (previewAsManager ? 'manage' : 'home')).split('/');
  return {path, param};
}
function updateNavigation() {
  const {path} = route();
  const tab = ({shop:'categories',product:'categories',checkout:'cart',review:'cart',login:'account',signup:'account',
    orders:'account',manage:'account',operations:'account','expiry-notifications':'account',profile:'account',settings:'account',order:'account'})[path] || path;
  document.querySelectorAll('nav a').forEach(link => {
    const {param} = route();
    const active = previewAsManager ? (path === 'manage' && param?.startsWith('products') ? 'manage/products' :
      path === 'order' ? 'orders' : path === 'operations' ? 'operations' : path === 'orders' ? 'orders' : 'manage') : tab;
    if (link.hash === '#' + active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  const count = state.cart.reduce((total,line) => total + line.qty,0);
  const badge = document.querySelector('#count');
  if (badge) badge.textContent = count ? format.format(count) : '';
}
function productName(product) {
  return language === 'en' && product.nameEn ? product.nameEn : product.name;
}
function categoryName(category) {
  return language === 'en' && category?.[3] ? category[3] : category?.[1];
}
function productVisible(product) {
  return !product.deleted && !product.hidden && !(state.settings.hideExpired && expiryStatus(product.expiry) === 'expired');
}
function searchKey(value) {
  return (value || '').normalize('NFKD').replace(/[ً-ٟـ]/g,'').replace(/[أإآ]/g,'ا').toLowerCase();
}
function cards(items) {
  items = items.filter(product => productVisible(product));
  return items.length ? '<div class="grid product-grid">' + items.map(p =>
    '<article class="card product-card"><a href="#product/' + p.id + '">' +
    '<span class="depth-photo">' + productThumbnail(p,productName(p)) + '</span>' +
    '<strong>' + escape(productName(p)) + '</strong></a>' +
    (p.quickAdded ? '<small class="status">إضافة سريعة</small>' : '') + '<span class="price">' + money(p.price) +
    (p.old > p.price ? '<del>' + money(p.old) + '</del><small class="product-discount">−' + Math.round((1-p.price/p.old)*100) + '%</small>' : '') +
    '</span>' + ((p.variants?.length || p.shades?.length) && availableStock(p) > 0
      ? '<button type="button" class="card-action" data-quick-add="' + p.id + '">اختاري الدرجة</button>'
      : '<button data-add="' + p.id + '"' + (availableStock(p) === 0 ? ' disabled>نفد المخزون' : '>أضيفي للسلة') + '</button>') +
    '</article>').join('') +
    '</div>' : '<p class="panel">ماكو منتجات للعرض حالياً.</p>';
}
function categoryCards() {
  return '<div class="grid categories">' + categories.map(category => {
    const [id,,image] = category;
    const useDepthArt = (!image || image === id) && ['face','eyes','lips','skin','brushes','offers'].includes(id);
    const art = useDepthArt ? '<span class="category-depth-art" aria-hidden="true" data-art="' + id + '"></span>' : photo(image || id);
    return '<a class="card category-card" href="#shop/' + id + '">' +
      '<span class="depth-photo">' + art + '</span>' +
      '<strong>' + escape(categoryName(category)) + '</strong></a>';
  }).join('') + '</div>';
}
function searchBox() {
  return '<label class="search">بحث المنتجات<input id="search" type="search" placeholder="ابحثي عن منتج…"></label>';
}
function homeCategoryRail() {
  return '<div class="cat-rail">' + categories.map(category => {
    const [id,,image] = category;
    return '<a href="#shop/' + id + '">' + photo(image || id) +
      '<span>' + escape(categoryName(category)) + '</span></a>';
  }).join('') + '</div>';
}
function home() {
  const recent = products.filter(p => productVisible(p)).reverse().slice(0,6);
  return '<h1 class="shop-title">الرئيسية</h1>' + searchBox() + '<div id="home-content">' + bannerStrip('home') + '<div class="strip home-delivery">توصيل لكل المحافظات</div>' +
    (categories.length ? '<div class="row"><h2>الأقسام</h2><a href="#categories">عرض الكل</a></div>' + homeCategoryRail() : '') +
    bannerStrip('sections') + '<div class="row"><h2>وصل حديثاً</h2><a href="#shop">عرض الكل</a></div>' + cards(recent) +
    '<div class="row"><h2>عروض مميزة</h2><a href="#shop/offers">عرض الكل</a></div>' +
    cards(products.filter(p => p.old || p.category === 'offers')) + '</div><div id="results" hidden></div>';
}
function brandKey(name) {
  return (name || '').trim().replace(/\s+/g,' ').toLowerCase();
}
function brandOptions(items) {
  const names = new Map();
  for (const item of items) {
    const key = brandKey(item.brand);
    if (key && !names.has(key)) names.set(key,item.brand);
  }
  return [...names].sort(([,left],[,right]) => left.localeCompare(right)).map(([key,name]) =>
    '<option value="' + escape(key) + '">' + escape(name) + '</option>').join('');
}
function shop(id) {
  const category = categories.find(row => row[0] === id);
  const types = [...new Set([...(Object.hasOwn(categoryTypes,id) ? categoryTypes[id] : []),
    ...products.filter(p => p.category === id).map(productType).filter(Boolean)])];
  const filter = types.length ? '<label>نوع المنتج<select id="type-filter"><option value="">كل الأنواع</option>' +
    types.map(type => '<option value="' + escape(type) + '">' + escape(type) + '</option>').join('') + '</select></label>' : '';
  const candidates = products.filter(p => productVisible(p) && (!id || p.category === id || (id === 'offers' && p.old)));
  const options = values => [...new Set(values.filter(Boolean))].map(value =>
    '<option value="' + escape(value) + '">' + escape(value) + '</option>').join('');
  const brands = brandOptions(candidates);
  const shades = options(candidates.flatMap(p => p.variants?.length ? p.variants.map(v => language === 'en' && v.nameEn ? v.nameEn : v.name) : p.shades?.length ? p.shades : [p.shadeName]));
  const filters = (brands ? '<label>الماركة<select id="brand-filter"><option value="">كل الماركات</option>' + brands + '</select></label>' : '') +
    (shades ? '<label>الدرجة<select id="shade-filter"><option value="">كل الدرجات</option>' + shades + '</select></label>' : '') +
    '<label>أقل سعر<input id="price-min" type="number" min="0"></label><label>أعلى سعر<input id="price-max" type="number" min="0"></label>';
  return '<h1>' + escape(categoryName(category) || 'كل المنتجات') + '</h1>' + searchBox() +
    (accountReview?.status === 'approved' ? '<button class="secondary" data-save-search>حفظ البحث</button>' : '') +
    '<div class="admin-filters">' + filter + filters + '<label>ترتيب المنتجات<select id="sort"><option value="">الافتراضي</option>' +
    '<option value="low">السعر من الأقل</option><option value="high">السعر من الأعلى</option></select></label></div><div id="results"></div>';
}
function updateResults() {
  const results = document.querySelector('#results');
  if (!results) return;
  const {path,param} = route();
  const query = searchKey(document.querySelector('#search').value.trim());
  const type = document.querySelector('#type-filter')?.value;
  if (path === 'home') {
    document.querySelector('#home-content').hidden = Boolean(query);
    results.hidden = !query;
    if (!query) return;
  }
  const value = id => document.querySelector('#' + id)?.value || '';
  const brand = value('brand-filter'), shade = value('shade-filter');
  const min = value('price-min'), max = value('price-max');
  const list = products.filter(p => productVisible(p) && (!brand || brandKey(p.brand) === brand) &&
    (!min || p.price >= Number(min)) && (!max || p.price <= Number(max)) &&
    (!shade || (p.variants?.length ? p.variants.some(v => (language === 'en' && v.nameEn ? v.nameEn : v.name) === shade) : p.shades?.includes(shade) || p.shadeName === shade)) &&
    (!param || (p.category === param || (param === 'offers' && p.old))) && (!type || productType(p) === type) &&
    [p.name,p.nameEn,english[p.name],p.brand].some(name => searchKey(name).includes(query)));
  const sort = document.querySelector('#sort')?.value;
  if (sort) list.sort((a,b) => sort === 'low' ? a.price-b.price : b.price-a.price);
  const selected = ['type-filter','brand-filter','shade-filter','price-min','price-max','sort'].flatMap(id => {
    const control = document.querySelector('#' + id);
    if (!control?.value) return [];
    return [control.selectedOptions?.[0]?.textContent || control.parentElement.firstChild.textContent.trim() + ' ' + control.value];
  });
  results.innerHTML = (selected.length || query ?
    '<div class="chips filter-summary">' + selected.map(label => '<span class="status">' + escape(label) + '</span>').join('') +
    '<button type="button" class="secondary" data-clear-filters>مسح الفلاتر</button></div>' : '') + cards(list);
  localize(results);
}
function detail(id) {
  const p = products.find(item => item.id === id);
  const storeLink = '<a class="button secondary" href="#home">' +
    (language === 'en' ? 'Browse the full store' : 'عرض المتجر كامل') + '</a>';
  if (!p || !productVisible(p)) return '<h1>المنتج غير موجود</h1>' + storeLink;
  const colors = ['#a3283f','#b35470','#97594e','#c58d7a'];
  const shades = p.variants?.length ? p.variants : (p.shades || []).map((name,i) => ({name,color:colors[i]}));
  const firstAvailable = shades.findIndex(v => availableStock(p,v.name) > 0);
  const description = language === 'en' && p.descriptionEn ? p.descriptionEn : p.description;
  const specs = [['الماركة',p.brand],['الدرجة',p.shadeName],['الحجم',p.size],['نوع البشرة',p.skin],['درجة التغطية',p.coverage],['طريقة الاستخدام',p.usage]]
    .filter(([,value]) => value).map(([key,value]) => '<div class="line"><strong>' + key + '</strong> · <span>' + escape(value) + '</span></div>').join('');
  const images = [...new Set([p.detail || p.image,p.image,...(p.gallery || [])])];
  const videos=videoSlides(p);
  const gallery = '<div class="product-photos" id="product-photos" tabindex="0" aria-label="صور المنتج">' +
    images.map((src,index) => '<div class="depth-slide">' + photo(src,productName(p),'detail',index === 0) + '</div>').join('') + videos + '</div>' +
    (images.length > 1 || videos ? '<div class="row gallery-controls"><button type="button" class="secondary" data-photo-step="-1" aria-label="الصورة السابقة">‹</button>' +
      '<button type="button" class="secondary" data-photo-step="1" aria-label="الصورة التالية">›</button></div>' : '');
  return '<section class="narrow"><div class="chips"><a class="button secondary" href="#shop' + (categories.some(([id]) => id === p.category) ? '/' + p.category : '') +
    '">رجوع</a>' + storeLink + '</div><h1>' + escape(productName(p)) + '</h1>' + gallery +
    '<div class="row"><h2>' + money(p.price) + (p.old > p.price ? ' <del>' + money(p.old) +
      '</del> <small class="product-discount">−' + Math.round((1-p.price/p.old)*100) + '%</small>' : '') + '</h2><button class="secondary" data-favorite="' + p.id +
    '">' + (state.favorites.includes(p.id) ? '♥ إزالة من المفضلة' : '♡ إضافة للمفضلة') + '</button></div>' +
    (p.stock == null ? '' : '<p>المتوفر ' + format.format(availableStock(p)) + '</p>') +
    (description ? '<p class="panel">' + escape(description) + '</p>' : '') + (specs ? '<div class="panel">' + specs + '</div>' : '') +
    '<form id="add-form" data-product="' + p.id + '">' +
    (shades.length ? '<fieldset class="panel"><legend>اختاري الدرجة</legend>' + shades.map((shade,i) => {
      const stock = availableStock(p,shade.name);
      return '<label><input type="radio" name="shade" required value="' + escape(shade.name) + '"' +
        (i === firstAvailable ? ' checked' : '') + (stock === 0 ? ' disabled' : '') +
        '><span class="swatch" style="background:' + shade.color + '"></span><span>' +
        escape(language === 'en' && shade.nameEn ? shade.nameEn : shade.name) +
        '</span>' + (stock === 0 ? ' · <small>نفد المخزون</small>' : p.variants?.length ?
          ' · <small>المتوفر ' + format.format(stock) + '</small>' : '') + '</label>';
    }).join('') + '</fieldset>' : '') +
    '<label>الكمية<input name="qty" type="number" min="1" max="99" value="1" required></label>' +
    '<div class="purchase-bar"><button class="full"' + (availableStock(p) === 0 ? ' disabled>نفد المخزون' : '>أضيفي للسلة') + '</button></div></form>' +
    (accountReview?.status === 'approved' && !previewAsManager ? '<p><a href="#report/' + encodeURIComponent(p.id) + '">إبلاغ عن المنتج</a></p>' : '') + '</section>';
}
function totals() {
  const subtotal = state.cart.reduce((sum,line) => sum + products.find(p => p.id === line.id).price * line.qty,0);
  const discount = state.coupon ? Math.round(subtotal * 0.1) : 0;
  return {subtotal, discount, total:subtotal + state.settings.delivery - discount};
}
function summary() {
  const {subtotal,discount,total} = totals();
  return '<div class="panel"><div class="row line"><span>مجموع المنتجات</span><b>' + money(subtotal) +
    '</b></div><div class="row line"><span>رسوم التوصيل</span><b>' + money(state.settings.delivery) +
    '</b></div>' + (discount ? '<div class="row line"><span>الخصم</span><b>− ' + money(discount) + '</b></div>' : '') +
    '<div class="row"><strong>الإجمالي</strong><strong>' + money(total) + '</strong></div></div>';
}
function cart() {
  if (!state.cart.length) return '<h1>السلة</h1><p class="panel">سلتك فارغة.</p><a class="button" href="#categories">تسوّقي الآن</a>';
  const lines = state.cart.map((line,i) => {
    const p = products.find(item => item.id === line.id);
    return '<div class="panel row cart-product">' + productThumbnail(p,p.name,'thumb') + '<div class="grow"><strong>' + escape(productName(p)) +
      '</strong><br>' + escape(line.shade) + '<br>' + money(p.price*line.qty) + '</div><div>' +
      '<button class="secondary" data-quantity="' + i + '/1" aria-label="زيادة الكمية">+</button> ' + format.format(line.qty) +
      ' <button class="secondary" data-quantity="' + i + '/-1" aria-label="تقليل الكمية">−</button><br>' +
      '<button class="secondary" data-remove="' + i + '">حذف</button></div></div>';
  }).join('');
  return '<a class="button secondary" href="#home">رجوع</a><h1>السلة</h1>' + lines + summary() +
    '<div class="purchase-bar row"><div><strong>الإجمالي</strong><br>' + money(totals().total) +
    '</div><a class="button" href="#checkout">إكمال الطلب</a></div>';
}
const provinces = ['بغداد','البصرة','نينوى','أربيل','السليمانية','دهوك','كركوك','الأنبار','صلاح الدين','ديالى','واسط','بابل','كربلاء','النجف','القادسية','المثنى','ذي قار','ميسان','حلبجة'];
function checkout() {
  if (!state.cart.length) return cart();
  if (state.profile && accountReviewMessage()) return accountReviewMessage() + '<a href="#account">حسابي</a>';
  const saved = checkoutDraft ? {} : savedCheckoutInfo();
  const draft = checkoutDraft || {...saved, ...Object.fromEntries(Object.entries(state.profile || {}).filter(([,value]) => value))};
  return '<section class="narrow"><a class="button secondary" href="#cart">رجوع</a><h1>إتمام الطلب</h1>' +
    (state.profile ? '' : '<p>شراء بدون حساب</p>') +
    (Object.keys(saved).length ? '<p class="muted saved-checkout">عبّينا معلوماتك من طلبك السابق، تأكد منها. <button type="button" class="secondary" data-forget-checkout>مسح المعلومات</button></p>' : '') +
    '<form id="checkout"><div class="panel"><h2>بيانات الاستلام</h2>' +
    '<label>الاسم الكامل<input name="name" required maxlength="80" value="' + escape(draft.name || '') + '"></label>' +
    '<label>رقم الهاتف<input name="phone" type="tel" inputmode="tel" pattern="[+0-9٠-٩ ]{8,16}" value="' + escape(draft.phone || '') + '" required></label>' +
    '<label>المحافظة<select name="province" required><option value="">اختاري المحافظة</option>' +
    provinces.map(p => '<option value="' + escape(p) + '"' + (draft.province === p ? ' selected' : '') + '>' + p + '</option>').join('') + '</select></label>' +
    '<label>المنطقة والعنوان<textarea name="address" required maxlength="200">' +
    escape(draft.address ?? state.profile?.address ?? '') + '</textarea></label></div>' +
    '<div class="panel"><h2>طريقة الدفع</h2>الدفع عند الاستلام</div>' +
    (state.settings.contact ? '<p><span>تواصل المتجر:</span> ' + escape(state.settings.contact) + '</p>' : '') + summary() +
    '<div class="chips"><button>مراجعة الطلب</button><button type="button" class="secondary" data-cancel-checkout>إلغاء</button></div></form></section>';
}
function guestOrder() {
  if (!guestOrderId) return cart();
  return '<section class="panel narrow"><h1>تم استلام طلبك</h1><p>احتفظ برقم الطلب للتواصل مع المتجر.</p>' +
    '<p><bdi>' + escape(guestOrderId) + '</bdi></p><a class="button" href="#home">الرئيسية</a></section>';
}
function reviewOrder() {
  if (!checkoutDraft || !state.cart.length) return checkout();
  const draft = checkoutDraft;
  const lines = state.cart.map(line => {
    const product = products.find(p => p.id === line.id);
    const shade = product.variants?.find(v => v.name === line.shade);
    return '<div class="row line"><span>' + escape(productName(product)) +
      (line.shade ? ' · ' + escape(language === 'en' && shade?.nameEn ? shade.nameEn : line.shade) : '') +
      ' × ' + format.format(line.qty) + '</span><b>' + money(product.price * line.qty) + '</b></div>';
  }).join('');
  return '<section class="narrow"><a class="button secondary" href="#checkout">رجوع</a><h1>مراجعة الطلب</h1>' +
    '<div class="panel"><h2>محتويات الطلب</h2>' + lines + '<a href="#cart" class="button secondary">تعديل السلة</a></div>' +
    '<div class="panel"><h2>بيانات الاستلام</h2><p>' + escape(draft.name) + '<br><bdi>' + escape(draft.phone) +
    '</bdi><br>' + escape(translate(draft.province)) + ' · ' + escape(draft.address) +
    '</p><a href="#checkout" class="button secondary">تعديل العنوان</a></div>' + summary() +
    '<form id="confirm-order" class="chips"><button>تأكيد الطلب</button><button type="button" class="secondary" data-cancel-checkout>إلغاء</button></form></section>';
}
function login(signup = false) {
  return accountForm(signup);
}
function settings() {
  if (!previewAsManager) return profile();
  const {name,contact,delivery} = state.settings;
  const background = storeBackground();
  return '<a class="button secondary" href="#manage">‹ لوحة الإدارة</a><h1>إعدادات المتجر</h1><form class="panel narrow" id="store-settings">' +
    '<label>اسم المتجر<input name="name" value="' + escape(name) + '" maxlength="60" required></label>' +
    '<label>معلومات التواصل<input name="contact" value="' + escape(contact) + '" maxlength="120"></label>' +
    '<label>رسوم التوصيل بالدينار العراقي<input name="delivery" type="number" min="0" max="1000000" value="' +
    delivery + '" required></label><label>لون خلفية المتجر<input name="background" type="color" value="' +
    background + '"></label><label><input type="checkbox" name="hideExpired"' +
    (state.settings.hideExpired ? ' checked' : '') + '> إخفاء المنتجات المنتهية تلقائياً</label><div class="chips"><button>حفظ</button><a class="button secondary" href="#manage">إلغاء</a></div></form>';
}
const storePreviewTab = typeof roleBlocked === 'function' && roleBlocked();
// Admins view store pages in place: same tab, still signed in as admin, purchases stay disabled.
const storePages = ['home','categories','shop','product','search','favorites','cart'];
function updateAdminPreviewBar(path) {
  let bar = document.querySelector('#admin-preview-bar');
  const show = previewAsManager && storePages.includes(path);
  if (!show) { bar?.remove(); return; }
  if (bar) return;
  bar = document.createElement('div');
  bar.id = 'admin-preview-bar';
  bar.className = 'preview-bar';
  bar.setAttribute('role', 'note');
  bar.innerHTML = '<span>' + translate('معاينة المتجر · إنت مدير المتجر') + '</span><a class="button secondary" href="#manage">' + translate('رجوع للوحة الإدارة') + '</a>';
  document.querySelector('body > header').after(bar);
}
function account() {
  if (storePreviewTab) return '<h1>معاينة المتجر</h1><div class="panel"><p>هذي الصفحة تعرض المتجر مثل ما يشوفه الزائر. ' +
    'إنت بعدك مسجّل دخول كأدمن، وما تغيّر شي بحسابك.</p><a class="button" href="./#manage">رجوع للوحة الإدارة</a></div>';
  if (previewAsManager) return '<h1>حسابي</h1><div class="panel"><h2>' +
    escape(state.settings.name) + '</h2><span class="status">مدير المتجر</span></div>' +
    '<a class="button" href="#manage">لوحة الإدارة</a> <button class="secondary" data-logout>تسجيل الخروج</button>';
  if (!state.profile) return '<h1>حسابي</h1><div class="panel"><a class="button" href="#login">تسجيل الدخول</a> ' +
    '<a class="button secondary" href="#signup">إنشاء حساب</a></div><a href="#orders">طلباتي</a>';
  return '<h1>حسابي</h1><div class="panel"><h2>' + escape(state.profile.name) + '</h2>' +
    escape(state.profile.identifier || '') + '</div>' + accountReviewMessage() + '<div class="panel"><a class="line row" href="#orders">طلباتي <span>‹</span></a>' +
    '<a class="line row" href="#messages">راسلنا <span>‹</span></a><a class="line row" href="#favorites">المفضلة <span>‹</span></a><a class="line row" href="#profile">تعديل الحساب والعنوان <span>‹</span></a><a class="line row" href="#saved-searches">البحث المحفوظ <span>‹</span></a></div>' +
    '<button class="secondary" data-logout>تسجيل الخروج</button>';
}
function profile() {
  return '<h1>تعديل الحساب والعنوان</h1><form class="panel narrow" id="profile">' +
    '<label>الاسم<input name="name" required maxlength="80" value="' + escape(state.profile?.name || '') + '"></label>' +
    '<label>العنوان المفضل<textarea name="address" maxlength="200">' + escape(state.profile?.address || '') +
    '</textarea></label><button>حفظ</button></form>';
}
// Horizontal filter bar for admin lists: one tab per group that has items, plus "الكل".
// The chosen tab is remembered per list until the page reloads.
const listTabs = {};
function tabbedList(key, groups, items, groupOf, row, empty = '<p>ماكو عناصر بهذا القسم.</p>') {
  const counts = {};
  for (const item of items) counts[groupOf(item)] = (counts[groupOf(item)] || 0) + 1;
  const tabs = groups.filter(([value]) => counts[value]);
  if (!tabs.some(([value]) => value === listTabs[key]) && listTabs[key] !== 'all') listTabs[key] = tabs[0]?.[0] || 'all';
  const active = listTabs[key];
  const tab = (value,label,count) => '<button type="button" role="tab" class="list-tab" aria-selected="' + (value === active) +
    '" data-list-tab="' + escape(key) + '" data-value="' + escape(value) + '">' + escape(label) +
    ' <span class="tab-count">' + format.format(count) + '</span></button>';
  const shown = active === 'all' ? items : items.filter(item => groupOf(item) === active);
  return '<div class="list-tabs" role="tablist">' + tabs.map(([value,label]) => tab(value,label,counts[value])).join('') +
    (tabs.length > 1 ? tab('all','الكل',items.length) : '') + '</div>' + (shown.map(row).join('') || empty);
}
document.addEventListener('change', async event => {
  const pick = event.target.closest('[data-order-status]');
  if (!pick || !previewAsManager) return;
  const order = state.orders.find(item => String(item.id) === pick.dataset.orderStatus);
  const status = pick.value;
  const reset = () => { pick.value = order?.status || 'pending'; };
  if (!order || !Object.hasOwn(orderStatuses,status) || status === order.status) return reset();
  if (!confirm('تغيير حالة الطلب إلى "' + orderStatuses[status] + '"؟' + (status === 'cancelled' || status === 'delivered' ? '\nبعدها ما تگدر تغيّر حالته مرة ثانية.' : ''))) return reset();
  pick.disabled = true;
  try {
    cloudResult(await cloud.rpc('lamsa_order_status',{target_order:order.id,next_status:status}));
    order.status = status;
    notify('تم تغيير الحالة إلى ' + orderStatuses[status] + '. الزبون اللي عنده حساب يوصله إشعار.');
    render();
    void refreshCloudOrders().then(() => { if (route().path === 'orders') render(); }).catch(() => {});
  } catch (error) { reset(); pick.disabled = false; notify(error.message); }
});
document.addEventListener('click', event => {
  const button = event.target.closest('[data-list-tab]');
  if (!button) return;
  listTabs[button.dataset.listTab] = button.dataset.value;
  render();
});
function orderContent(id) {
  if (!id) {
    const statusOf = order => orderStatuses[order.status] ? order.status : 'confirmed';
    // Admin: open orders get a status menu right in the list (the server only allows moving forward from pending).
    const statusPick = order => previewAsManager && !['delivered','cancelled'].includes(statusOf(order)) ?
      '<select class="order-status-pick" data-order-status="' + escape(order.id) + '" aria-label="حالة الطلب">' +
      Object.entries(orderStatuses).map(([value,label]) => '<option value="' + value + '"' + (value === statusOf(order) ? ' selected' : '') +
        (value === 'pending' ? ' disabled' : '') + '>' + label + '</option>').join('') + '</select>' :
      '<span class="status">' + orderStatuses[statusOf(order)] + '</span>';
    const row = order => '<div class="panel row order-list-row"><a class="order-link" href="#order/' + escape(order.id) + '"><span>طلب <bdi>#' + escape(order.id) +
      '</bdi></span><span>' + money(order.total) + '</span></a>' + statusPick(order) + '</div>';
    return (previewAsManager ? '<a class="button secondary" href="#manage">‹ لوحة الإدارة</a>' : '') + '<h1>' + orderLabel + '</h1>' +
      (state.orders.length ? tabbedList('orders',Object.entries(orderStatuses),state.orders,statusOf,row) : '<p>ماكو طلبات حالياً.</p>');
  }
  const order = state.orders.find(item => String(item.id) === String(id));
  if (!order) return '<h1>الطلب غير موجود</h1>';
  const status = order.status || 'confirmed';
  const editor = previewAsManager && !['cancelled','delivered'].includes(status) ? '<form class="panel" id="order-status" data-order="' + escape(id) +
    '"><label>حالة الطلب<select name="status">' + Object.entries(orderStatuses).map(([value,label]) =>
      '<option value="' + value + '"' + (value === status ? ' selected' : '') + '>' + label + '</option>'
    ).join('') + '</select></label><div class="chips"><button>حفظ الحالة</button><a class="button secondary" href="#orders">إلغاء</a></div></form>' : '';
  const items = order.items?.length ? '<div class="panel"><h2>محتويات الطلب</h2>' + order.items.map(item =>
    '<div class="row line"><span>' + escape(item.name) + (item.shade ? ' · ' + escape(item.shade) : '') +
    ' × ' + format.format(item.qty) + '</span><span>' + money(item.price * item.qty) + '</span></div>'
  ).join('') + '</div>' : '';
  return '<h1>' + orderStatuses[status] + '</h1><div class="panel"><p>رقم الطلب <bdi>#' + escape(order.id) + '</bdi></p>' +
    '<p><span>المحافظة</span> ' + escape(translate(order.province)) + '</p><p><span>الإجمالي</span> ' + money(order.total) +
    '</p><p>الدفع عند الاستلام</p>' + (previewAsManager ? '<p>' + escape(order.name) + ' · ' + adminCustomerContact(order.phone,order.name,order.id) + '</p><p>' + escape(order.address) + '</p>' : '') + '</div>' +
    items + editor + (!previewAsManager&&state.profile&&status==='pending'&&cloud.push?
      '<button class="secondary" data-request-cancel="'+escape(id)+'">طلب إلغاء الطلب</button><p data-cancel-result role="status"></p>':'')+
    '<a class="button" href="#orders">' + orderLabel + '</a>';
}
function storeBackground() {
  const color = state.settings.background;
  return /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#fff9f6';
}
function render(scroll = false) {
  if (!cloudReady) return;
  const {path,param} = route();
  view.dataset.page = path;
  const bottomNavigation = document.querySelector('body > nav');
  if (bottomNavigation) bottomNavigation.hidden = ['order','guest-order'].includes(path);
  const deletedIds = new Set(products.filter(p => p.deleted).map(p => p.id));
  state.cart = state.cart.filter(line => !deletedIds.has(line.id));
  state.favorites = state.favorites.filter(id => !deletedIds.has(id));
  clearInterval(timer);
  const pages = {home, categories:() => '<h1>الأقسام</h1>' + (categories.length ? categoryCards() : '<p class="panel">ماكو أقسام مضافة حالياً.</p>'),
    shop:() => shop(param), product:() => detail(param), cart, checkout, review:reviewOrder, "guest-order":guestOrder, login:() => login(), signup:() => login(true),
    account, profile, settings, manage:() => managementPage(param), favorites:() => '<h1>المفضلة</h1>' + cards(products.filter(p => productVisible(p) && state.favorites.includes(p.id))),
    orders:() => orderContent(), order:() => orderContent(param)};
  pages['expiry-notifications'] = expiryNotifications;
  pages.audit = auditPage;
  pages.report = () => productReportPage(param);
  pages.notifications = inboxPage;
  pages.messages = () => messagesPage(param);
  pages['saved-searches'] = savedSearchPage;
  pages['manage-accounts'] = accountManagement;
  pages.customers = () => customersPage();
  pages.visitors = () => visitorsPage();
  pages.operations = () => operationsPage(param);
  if(!previewAsManager)for(const page of ['manage','operations','settings','manage-accounts','audit','expiry-notifications','customers','visitors'])delete pages[page];
  view.innerHTML = Object.hasOwn(pages,path) ? pages[path]() : '<h1>الصفحة غير موجودة</h1><a href="#home">الرئيسية</a>';
  if(['shop','categories'].includes(path))view.insertAdjacentHTML('afterbegin',bannerStrip(path));
  const strips=view.querySelectorAll('[data-strip]');
  if(strips.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches) timer=setInterval(()=>{
    for(const strip of strips)if(!document.hidden&&!strip.matches(':focus-within'))rotateStrip(strip);
  },6500);
  const mediaForm=view.querySelector('form[data-content]');
  if(mediaForm)startMediaEditor(mediaForm);
  if (path === 'shop') {
    if (searchToRestore) document.querySelector('#search').value = searchToRestore;
    searchToRestore = '';
    updateResults();
  }
  document.documentElement.style.setProperty('--store-bg',storeBackground());
  view.classList.toggle('has-purchase-bar',Boolean(view.querySelector('.purchase-bar')));
  updateExpiryBell();
  localize(view);
  const productEditor = view.querySelector('form[data-content=products]');
  if (productEditor) renderProductPostArt(productEditor);
  document.title = (previewAsManager ? translate('لوحة الإدارة') + ' | ' : '') + translate(state.settings.name);
  updateAdminPreviewBar(path);
  if (path === 'messages') void loadMessages(param || ''); else stopMessages();
  void refreshChatUnread();
  document.querySelector('#store-brand').lastChild.textContent = ' ' + translate(state.settings.name);
  updateNavigation();
  if (scroll) window.scrollTo(0,0);
}
function soldQuantity(id, shade) {
  return cloudReservations.reduce((sum,line) =>
    sum + (line.id === id && (shade === undefined || line.shade === shade) ? line.qty : 0),0);
}
function availableStock(product, shade) {
  if (product.variants?.length) {
    if (shade === undefined) return product.variants.reduce((sum,v) => sum + availableStock(product,v.name),0);
    const variant = product.variants.find(v => v.name === shade);
    return variant ? Math.max(0,variant.stock - soldQuantity(product.id,shade)) : 0;
  }
  return product.stock == null ? 0 : Math.max(0,product.stock - soldQuantity(product.id));
}
function cartQuantity(id, shade) {
  return state.cart.reduce((count,line) => count + (line.id === id && (shade === undefined || line.shade === shade) ? line.qty : 0),0);
}
function stockScope(product,line) {
  return product.variants?.length ? line.shade : undefined;
}
function addProduct(id, shade, qty) {
  const p = products.find(product => product.id === id);
  if (!p || !productVisible(p)) return;
  const chosen = shade || p.variants?.[0]?.name || p.shades?.[0] || '';
  const scope = stockScope(p,{shade:chosen});
  if (cartQuantity(id,scope) + qty > availableStock(p,scope)) { notify('الكمية المطلوبة تتجاوز المخزون.'); return; }
  const line = state.cart.find(item => item.id === id && item.shade === chosen);
  if (line) line.qty = Math.min(99,line.qty + qty);
  else state.cart.push({id,shade:chosen,qty});
  save();
  notify('تمت إضافة المنتج للسلة',true);
  return true;
}
view.addEventListener('input', event => {
  if (['admin-search','admin-category-filter','admin-alert','admin-brand'].includes(event.target.id)) {
    document.querySelector('#admin-list').innerHTML = catalogRows('products',
      document.querySelector('#admin-search').value.trim(),document.querySelector('#admin-category-filter').value,document.querySelector('#admin-alert').value,document.querySelector('#admin-brand').value);
    localize(document.querySelector('#admin-list'));
  }
  if (['search','sort','type-filter','brand-filter','shade-filter','price-min','price-max'].includes(event.target.id)) updateResults();
});
view.addEventListener('click', async event => {
  if (!cloudReady) return;
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-scan-barcode')) { scanProductBarcode(button.form); return; }
  if (button.hasAttribute('data-stop-barcode')) { stopProductBarcodeScan?.(); return; }
  const data = button.dataset;
  if (button.hasAttribute('data-cancel-checkout')) { checkoutDraft = null; location.hash = 'cart'; return; }
  if (button.hasAttribute('data-forget-checkout')) { try { localStorage.removeItem(savedCheckoutKey); } catch {} render(); return; }
  if(data.requestCancel&&!previewAsManager&&state.profile){
    if(button.disabled||!confirm('إرسال طلب الإلغاء للإدارة؟ يبقى الطلب فعالاً لحين موافقتهم.'))return;
    const result=view.querySelector('[data-cancel-result]');
    button.disabled=true;
    try{
      cloudResult(await cloud.push({op:'requestCancellation',order:data.requestCancel}));
      result.textContent='تم إبلاغ الإدارة. الطلب بانتظار قرار الإلغاء.';
    }catch(error){button.disabled=false;result.textContent='لم يُرسل طلب الإلغاء. '+error.message}
    return;
  }
  if (data.workspaceBackup !== undefined && previewAsManager) {
    if (button.disabled) return;
    button.disabled = true;
    try { await downloadWorkspaceBackup(); notify('تم تجهيز النسخة.'); }
    catch (error) { notify(error.message); }
    finally { button.disabled = false; }
    return;
  }
  if (data.reviewReport && previewAsManager) {
    if (button.disabled) return;
    button.disabled = true;
    try {
      cloudResult(await cloud.from('lamsa_reports').update({reviewed:true}).eq('id',data.reviewReport).eq('reviewed',false));
      await refreshAudit();
      render();
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
    return;
  }
  if (data.openSearch !== undefined) {
    searchToRestore = data.openSearch;
    location.hash = 'shop';
    return;
  }
  if (data.saveSearch !== undefined || data.removeSearch !== undefined) {
    const term = (data.removeSearch ?? document.querySelector('#search')?.value ?? '').trim().slice(0,100);
    if (!term || button.disabled) return;
    button.disabled = true;
    try {
      await saveSearch(term,data.removeSearch !== undefined);
      if (data.removeSearch !== undefined) render();
      notify(data.removeSearch === undefined ? 'تم حفظ البحث.' : 'تم حذف البحث.');
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
    return;
  }
  if (data.importLocalStore !== undefined) {
    if (!previewAsManager || cloudRevision !== 0) return;
    if (!confirm('تنقل المنتجات والأقسام وحركات المحاسبة من هذا المتصفح إلى قاعدة المتجر؟')) return;
    try {
      await saveWorkspace(localStoreBackup);
      await loadCloud();
      notify('تم نقل بيانات المتجر.');
    } catch (error) { notify(error.message); }
    return;
  }
  if (data.quickAdd) { openQuickAdd(data.quickAdd); return; }
  if (button.hasAttribute('data-clear-filters')) {
    for (const id of ['search','type-filter','brand-filter','shade-filter','price-min','price-max','sort']) {
      const control = document.querySelector('#' + id);
      if (control) control.value = '';
    }
    updateResults();
    document.querySelector('#search').focus();
    return;
  }
  if (data.expiryHide) { toggleExpiryProduct(data.expiryHide); return; }
  if (data.photoStep) {
    const gallery = document.querySelector('#product-photos');
    gallery.scrollBy({left:Number(data.photoStep) * gallery.clientWidth * (language === 'en' ? 1 : -1),behavior:'auto'});
    return;
  }
  if (data.move) { moveCatalogItem(data.move); return; }
  if (data.add) addProduct(data.add,'',1);
  if (data.slide !== undefined) rotateStrip(button.closest('[data-strip]'),Number(data.slide));
  if(data.playVideo){playProductVideo(button);return;}
  if (data.favorite) {
    const id = data.favorite;
    if (button.disabled) return;
    button.disabled = true;
    try { await toggleSyncedFavorite(id); }
    catch (error) { notify(error.message); return; }
    finally { button.disabled = false; }
  } else if (data.quantity) {
    const [index,delta] = data.quantity.split('/').map(Number);
    const id = state.cart[index].id;
    const product = products.find(p => p.id === id);
    const scope = stockScope(product,state.cart[index]);
    if (delta > 0 && (!productVisible(product) || cartQuantity(id,scope) + delta > availableStock(product,scope))) {
      notify('الكمية المطلوبة تتجاوز المخزون.');
      return;
    }
    state.cart[index].qty = Math.max(1,Math.min(99,state.cart[index].qty + delta));
  } else if (data.remove !== undefined) {
    state.cart.splice(Number(data.remove),1);
    if (!state.cart.length) state.coupon = false;
  } else if (data.logout !== undefined) {
    await detachDevice();
    try { cloudResult(await cloud.auth.signOut()); }
    catch { notify('تعذّر تسجيل الخروج.'); return; }
    checkoutDraft = null;
    location.hash = 'account';
    await loadCloud();
    return;
  } else return;
  save();
  render();
});
view.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.id === 'login' || form.id === 'signup') {
    if(previewAsManager && form.id==='signup')return;
    const button = form.querySelector('[type=submit]');
    const message = form.querySelector('[data-auth-message]');
    if (button.disabled) return;
    button.disabled = true;
    try {
      location.hash = await authenticateStore(form,data);
      await loadCloud();
    } catch (error) {
      message.textContent = error.message === 'Invalid login credentials' ? 'تأكّد من المعرّف أو الهاتف وكلمة المرور.' : error.message;
    } finally { button.disabled = false; }
    return;
  }
  if (!cloudReady) return;
  if (form.dataset.productReport && accountReview?.status === 'approved') {
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      cloudResult(await cloud.from('lamsa_reports').insert({product_id:form.dataset.productReport,reason:data.get('reason').trim()}));
      location.hash = 'product/' + form.dataset.productReport;
      notify('تم إرسال البلاغ.');
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  } else if (form.id === 'send-notice' && previewAsManager) {
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try { await sendStoreNotice(data,form); }
    catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  } else if (form.dataset.reviewAccount && previewAsManager) {
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      cloudResult(await cloud.rpc('lamsa_review_account',{
        target:form.dataset.reviewAccount,decision:data.get('decision'),explanation:data.get('reason')
      }));
      await refreshAccountList();
      render();
      notify('تم حفظ القرار.');
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  } else if (form.dataset.content) {
    saveCatalogItem(form,data);
  } else if (form.id === 'add-form') {
    addProduct(form.dataset.product,data.get('shade'),Number(data.get('qty')));
  } else if (form.id === 'checkout' && state.cart.length) {
    if((typeof roleBlocked==='function'&&roleBlocked())||previewAsManager){notify('معاينة فقط. سجّل الخروج من الإدارة قبل الطلب.');return}
    checkoutDraft = Object.fromEntries(['name','phone','province','address'].map(field => [field,data.get(field).trim()]));
    checkoutDraft.token = crypto.randomUUID();
    if (!checkoutDraft.name || !checkoutDraft.address) { notify('أكمل الاسم والعنوان.'); return; }
    location.hash = 'review';
    if (route().path === 'review') render(true);
  } else if (form.id === 'confirm-order' && checkoutDraft && state.cart.length) {
    if((typeof roleBlocked==='function'&&roleBlocked())||previewAsManager)return;
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const draft = checkoutDraft;
      const guest = !state.profile;
      const id = cloudResult(await cloud.rpc(guest ? 'lamsa_guest_checkout' : 'lamsa_checkout',{
        token:draft.token,customer:draft.name,telephone:draft.phone,district:draft.province,
        address:draft.address,lines:state.cart
      }));
      try { localStorage.setItem(savedCheckoutKey, JSON.stringify({name:draft.name,phone:draft.phone,province:draft.province,address:draft.address})); } catch {}
      checkoutDraft = null;
      state.cart = [];
      try { save(); } catch {}
      if (guest) {
        guestOrderId = id;
        try { sessionStorage.setItem("meme-guest-order", id); } catch {}
        location.hash = 'guest-order';
      } else {
        location.hash = 'order/' + id;
        await loadCloud();
      }
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  } else if (form.id === 'store-settings' && previewAsManager) {
    const name = data.get('name').trim();
    if (!name) { notify('اكتب اسم المتجر'); return; }
    const nextSettings = storeSettings({name, contact:data.get('contact').trim(), delivery:Number(data.get('delivery')),background:data.get('background'),hideExpired:data.has('hideExpired')});
    try { await saveWorkspace({settings:nextSettings}); }
    catch (error) { notify(error.message); return; }
    state.settings = nextSettings;
    render();
    notify('تم حفظ إعدادات المتجر');
  } else if (form.id === 'order-status' && previewAsManager) {
    const order = state.orders.find(item => String(item.id) === form.dataset.order);
    const status = data.get('status');
    if (!order || !Object.hasOwn(orderStatuses,status)) return;
    if(status!==order.status&&!confirm('تأكيد تغيير حالة الطلب إلى '+orderStatuses[status]+'؟'))return;
    try {
      cloudResult(await cloud.rpc('lamsa_order_status',{target_order:order.id,next_status:status}));
      await loadCloud();
      notify('تم تحديث حالة الطلب');
    } catch (error) { notify(error.message); }
  } else if (form.id === 'profile') {
    const name = data.get('name').trim();
    if (!name) { notify('اكتب الاسم'); return; }
    const address = data.get('address').trim();
    try { cloudResult(await cloud.auth.updateUser({data:{name,address}})); }
    catch (error) { notify(error.message); return; }
    state.profile = {...state.profile,name,address};
    location.hash = 'account';
    notify('تم حفظ التعديلات');
  }
});
const quickAddDialog = document.querySelector('#quick-add');
const quickAddForm = document.querySelector('#quick-add-form');
function openQuickAdd(id) {
  const product = products.find(p => p.id === id);
  if (!product || !productVisible(product)) return;
  const variants = product.variants?.length ? product.variants : (product.shades || []).map(name => ({name}));
  const choices = variants.map(variant => {
    const stock = availableStock(product,stockScope(product,{shade:variant.name})) -
      cartQuantity(id,stockScope(product,{shade:variant.name}));
    return {variant,stock};
  });
  const first = choices.findIndex(choice => choice.stock > 0);
  quickAddForm.dataset.product = id;
  quickAddForm.innerHTML = `<h2 id="quick-add-title">${escape(productName(product))}</h2>
    <p>${money(product.price)}</p><fieldset class="panel"><legend>اختاري الدرجة</legend>${choices.map(({variant,stock},i) =>
      `<label><input type="radio" name="shade" value="${escape(variant.name)}" required ${i === first ? 'checked' : ''}
        ${stock <= 0 ? 'disabled' : ''}> <span>${escape(language === 'en' && variant.nameEn ? variant.nameEn : variant.name)}</span>
        ${stock <= 0 ? '<small>نفد المخزون</small>' : ''}</label>`).join('')}</fieldset>
    <label>الكمية<input type="number" name="qty" min="1" max="99" value="1" required></label>
    <p id="quick-add-error" role="status"></p><div class="chips"><button ${first < 0 ? 'disabled' : ''}>أضيفي للسلة</button>
    <button type="button" class="secondary" data-quick-close>إلغاء</button></div>`;
  localize(quickAddForm);
  if (!quickAddDialog.open) quickAddDialog.showModal();
}
quickAddDialog.addEventListener('click',event => {
  if (event.target === quickAddDialog || event.target.closest('[data-quick-close]')) quickAddDialog.close();
});
quickAddForm.addEventListener('submit',event => {
  event.preventDefault();
  const data = new FormData(quickAddForm);
  if (addProduct(quickAddForm.dataset.product,data.get('shade'),Number(data.get('qty')))) quickAddDialog.close();
  else document.querySelector('#quick-add-error').textContent = translate('الكمية المطلوبة تتجاوز المخزون.');
});
const menuToggle = document.querySelector('#menu-toggle');
const quickMenu = document.querySelector('#quick-menu');
const menuSectionLinks = document.querySelector('#menu-section-links');
const menuCategories = document.querySelector('#menu-categories');
document.querySelector('#menu-manage').hidden = !previewAsManager;
// Visitors without an account are "زائر"; only a signed-in customer is "زبون".
const menuRole = () => translate(previewAsManager ? 'مدير المتجر' : storePreviewTab ? 'معاينة كزائر' : state.profile ? 'زبون' : 'زائر');
document.querySelector('#menu-role').textContent = menuRole();
if (storePreviewTab) {
  // The admin's preview tab browses as a guest; say so on every page and offer the way back.
  const bar = document.createElement('div');
  bar.className = 'preview-bar';
  bar.setAttribute('role', 'note');
  bar.innerHTML = '<span>معاينة المتجر كزائر · إنت مسجّل كأدمن</span><a class="button secondary" href="./#manage">رجوع للوحة الإدارة</a>';
  document.querySelector('body > header').after(bar);
}
document.querySelector('#menu-orders').textContent = orderLabel;

function showMenuSections(show) {
  menuSectionLinks.hidden = !show;
  menuCategories.setAttribute('aria-expanded',String(show));
  if (!show) return;
  menuSectionLinks.innerHTML = categories.map(category =>
    '<li><a href="#' + (previewAsManager ? 'manage/categories:' : 'shop/') + category[0] + '">' + escape(categoryName(category)) + '</a></li>'
  ).join('');
  if (!categories.length) menuSectionLinks.innerHTML = '<li>' +
    (language === 'en' ? 'No categories yet.' : 'ماكو أقسام مضافة حالياً.') + '</li>';
  localize(menuSectionLinks);
}
menuCategories.addEventListener('click', () => showMenuSections(menuSectionLinks.hidden));
menuToggle.addEventListener('click', () => {
  showMenuSections(false);
  document.querySelector('#menu-role').textContent = menuRole();
  document.querySelector('#menu-name').textContent = previewAsManager
    ? translate(state.settings.name) : state.profile?.name || '';
  quickMenu.showModal();
  quickMenu.scrollTop = 0;
  menuToggle.setAttribute('aria-expanded','true');
});
quickMenu.addEventListener('click', event => {
  if (event.target.closest('a') || event.target === quickMenu) quickMenu.close();
});
quickMenu.addEventListener('close', () => {
  menuToggle.setAttribute('aria-expanded','false');
});
window.addEventListener('pagehide', () => stopProductBarcodeScan?.());
window.addEventListener('hashchange', async () => {
  if (!cloudReady) return;
  stopProductBarcodeScan?.();
  if (quickAddDialog.open) quickAddDialog.close();
  if (quickMenu.open) quickMenu.close();
  await renderCloudRoute(true);
});
document.querySelector('#expiry-bell').hidden = !previewAsManager;
if (previewAsManager) setInterval(updateExpiryBell,60000);
const languageSelect = document.querySelector('#store-language');
languageSelect.value = language;
document.documentElement.lang = language === 'ar' ? 'ar-IQ' : language;
document.documentElement.dir = language === 'en' ? 'ltr' : 'rtl';
localize(document.body);
languageSelect.addEventListener('change', () => {
  try {
    localStorage.setItem('lamsa-language',languageSelect.value);
    location.reload();
  } catch {
    languageSelect.value = language;
  }
});
startOperations();
loadCloud();
