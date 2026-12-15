// Shared by the storefront (index.html) and the admin page (admin.html).
// Admin-only code stays in admin.js and operations.js, which customers no longer download.
const catalogLists = {categories, products, banners};
function adminCustomerContact(phone,name,orderId='') {
  if (!previewAsManager || !phone) return escape(phone || '');
  const digits=normalizePhone(String(phone)).replace(/\D/g,'').replace(/^0/,'964');
  if(!/^\d{8,15}$/.test(digits))return escape(phone);
  const message=encodeURIComponent('Hello ' + (name || '') + (orderId ? ' about order ' + orderId : '') + ' from MEME.');
  const safePhone=escape(String(phone));
  return '<a href="tel:' + safePhone + '">' + safePhone + '</a><div class="chips">' +
    '<a class="button secondary" href="tel:' + safePhone + '">Phone call</a>' +
    '<a class="button secondary" href="https://wa.me/' + digits + '?text=' + message + '" target="_blank" rel="noopener">WhatsApp chat</a>' +
    '<a class="button secondary" href="https://wa.me/' + digits + '" target="_blank" rel="noopener" title="If WhatsApp calling is unavailable, call from the chat">WhatsApp call (from chat)</a></div>';
}
const imageTypes = 'image/jpeg,image/png,image/webp,image/avif';

const localDay = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0,10);
function operationTotals(entries) {
  return entries.reduce((totals,e) => {
    for (const key of Object.keys(totals)) totals[key] += e[key] || 0;
    return totals;
  },{cash:0,revenue:0,cost:0,expense:0,withdrawal:0});
}

function displayExpiry(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : '';
}
function expiryStatus(iso, now = new Date()) {
  if (!displayExpiry(iso)) return '';
  const today = Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
  const days = (Date.parse(iso) - today) / 86400000;
  return days < 0 ? 'expired' : days <= 30 ? 'soon' : '';
}
async function readCatalogImage(file, enhance = false, includePreviewStatus = false, white = false) {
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
    const finalCanvas = enhance ? finishProductPhoto(canvas,white) : canvas;
    const src = finalCanvas.toDataURL('image/webp',white ? 0.94 : 0.82);
    return includePreviewStatus ? {src,backgroundRemoved:finalCanvas !== canvas} : src;
  } finally {
    bitmap.close();
  }
}

