const mediaBucket = 'lamsa-catalog';
const mediaPrefix = '/storage/v1/object/public/' + mediaBucket + '/';
const inlinePhoto = /^data:image\/(webp|png);base64,[a-z0-9+/=]+$/i;

function isStoreMedia(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return url.origin === new URL(cloud.supabaseUrl).origin &&
      url.pathname.startsWith(mediaPrefix) &&
      /^[a-f0-9-]{36}\.(webp|png)$/.test(url.pathname.slice(mediaPrefix.length));
  } catch { return false; }
}

async function uploadCatalogImages(catalog) {
  const bucket = cloud.storage.from(mediaBucket);
  const uploads = new Map();
  async function upload(source) {
    if (!inlinePhoto.test(source || '')) return source;
    if (uploads.has(source)) return uploads.get(source);
    const extension = source.match(inlinePhoto)[1].toLowerCase();
    const path = crypto.randomUUID() + '.' + extension;
    const blob = await (await fetch(source)).blob();
    cloudResult(await bucket.upload(path,blob,{contentType:blob.type,upsert:false,cacheControl:'31536000'}));
    const url = bucket.getPublicUrl(path).data.publicUrl;
    uploads.set(source,url);
    return url;
  }
  const categories = [];
  for (const item of catalog.categories) {
    const category = [...item];
    if (category[2]) category[2] = await upload(category[2]);
    categories.push(category);
  }
  const products = [];
  for (const item of catalog.products) {
    const product = {...item};
    for (const field of ['image','detail']) if (product[field]) product[field] = await upload(product[field]);
    if (product.gallery) {
      product.gallery = [];
      for (const photo of item.gallery) product.gallery.push(await upload(photo));
    }
    products.push(product);
  }
  const banners = [];
  for (const item of catalog.banners) banners.push({...item,image:await upload(item.image)});
  return {categories,products,banners};
}

async function downloadWorkspaceBackup() {
  const workspace = cloudResult(await cloud.from('lamsa_workspace').select('revision,catalog,accounting,settings').eq('id',true).single());
  const orders = [];
  const pageSize = 200;
  for (let offset = 0;; offset += pageSize) {
    const page = cloudResult(await cloud.from('orders').select('*,order_items(*)')
      .order('id').range(offset,offset+pageSize-1));
    orders.push(...page);
    if (page.length < pageSize) break;
  }
  const json = new Blob([JSON.stringify({
    format:'lamsa-workspace-backup',version:1,exported_at:new Date().toISOString(),...workspace,orders
  })],{type:'application/json'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(json);
  link.download = 'lamsa-workspace-' + new Date().toISOString().slice(0,10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),10000);
}

function countInlineCatalogPhotos(catalog) {
  const sources = new Set();
  const add = source => { if (inlinePhoto.test(source || '')) sources.add(source); };
  for (const section of catalog.categories) add(section[2]);
  for (const product of catalog.products) {
    add(product.image);
    add(product.detail);
    for (const image of product.gallery || []) add(image);
  }
  for (const banner of catalog.banners) add(banner.image);
  return sources.size;
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-optimize-catalog]');
  if (!button || !previewAsManager || !cloudReady || cloudSaving) return;
  const count = countInlineCatalogPhotos(catalogLists);
  if (!count) { notify('صور الكتالوج مفصولة عن البيانات مسبقاً.'); return; }
  if (!window.confirm('ننقل ' + count + ' صورة إلى التخزين ونحدّث روابطها؟ خليك بنفس الصفحة إلى أن يكمل.')) return;

  cloudSaving = true;
  const revision = cloudRevision;
  button.disabled = true;
  const originalLabel = button.textContent;
  button.textContent = 'جاري نقل ' + count + ' صورة…';
  try {
    const catalog = await uploadCatalogImages(catalogLists);
    const row = cloudResult(await cloud.from('lamsa_workspace')
      .update({catalog,revision:revision+1}).eq('id',true).eq('revision',revision)
      .select('revision').maybeSingle());
    if (!row) throw new Error('البيانات تحدّثت بجهاز ثاني. حدّث الصفحة وحاول مرة ثانية.');
    cloudRevision = row.revision;
    for (const [kind,items] of Object.entries(catalog)) {
      catalogLists[kind].splice(0,catalogLists[kind].length,...items);
    }
    notify('تم نقل الصور. حدّث صفحة المتجر حتى تلاحظ الفرق.');
  } catch (error) {
    notify('تعذّر نقل الصور: ' + error.message);
  } finally {
    cloudSaving = false;
    button.disabled = false;
    button.textContent = originalLabel;
  }
});
