const mediaBucket = 'lamsa-catalog';
const mediaPrefix = '/storage/v1/object/public/' + mediaBucket + '/';
const inlinePhoto = /^data:image\/(webp|png);base64,[a-z0-9+/=]+$/i;

function isStoreMedia(value) {
  if (typeof value !== 'string' || !/^https?:\/\//.test(value)) return false;
  try {
    const url = new URL(value);
    return url.origin === new URL(cloud.apiOrigin).origin && !url.search && !url.hash &&
      !url.username && !url.password && (url.protocol==='https:' || url.hostname==='127.0.0.1') &&
      url.pathname.startsWith(mediaPrefix) &&
      /^[a-f0-9-]{36}\.(webp|png)$/.test(url.pathname.slice(mediaPrefix.length));
  } catch { return false; }
}

function productThumbnail(product,alt,css=''){
  if(!isStoreMedia(product.thumbnail))return photo(product.image,alt,css);
  return photo(product.thumbnail,alt,css).replace('<img ','<img data-full-image="'+escape(product.image)+'" ');
}
document.addEventListener('error',event=>{
  const img=event.target;
  if(!img.dataset?.fullImage)return;
  const full=img.dataset.fullImage;
  delete img.dataset.fullImage;
  if(isStoreMedia(full))img.src=full;
},true);

async function makeThumbnail(blob){
  const image=await createImageBitmap(blob);
  try{
    const scale=Math.min(1,320/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const thumb=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.76));
    if(thumb?.type!=='image/webp')throw Error('تعذّر إنشاء الصورة المصغّرة.');
    return thumb;
  }finally{image.close()}
}

async function uploadCatalogImages(catalog,{migrate=false}={}) {
  const result=await prepareCatalogMedia(catalog,{
    // Editing a title must not trigger a bulk migration of existing workspace data.
    skip:migrate?new Set():inlineCatalogPhotos(catalogLists),
    backfill:migrate,
    upload:async blob=>cloudResult(await cloud.uploadPhoto(blob)).url,
    validUrl:isStoreMedia,
    read:async url=>{
      const response=await storeFetch(url,{credentials:'omit',cache:'no-store',redirect:'error'});
      if(!response.ok)throw Error('تعذّر التحقق من الصورة المرفوعة.');
      return response.blob();
    },
    thumbnail:makeThumbnail,
    decode:async blob=>{
      const image=await createImageBitmap(blob);
      const {width,height}=image;
      image.close();
      return {width,height};
    }
  });
  return result.catalog;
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

function inlineCatalogPhotos(catalog) {
  const sources = new Set();
  const add = source => { if (inlinePhoto.test(source || '')) sources.add(source); };
  for (const section of catalog.categories) add(section[2]);
  for (const product of catalog.products) {
    add(product.image);
    add(product.detail);
    for (const image of product.gallery || []) add(image);
  }
  for (const banner of catalog.banners) {add(banner.image); for(const src of banner.gallery||[])add(src)}
  return sources;
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-optimize-catalog]');
  if (!button || !previewAsManager || !cloudReady || cloudSaving) return;
  const count = inlineCatalogPhotos(catalogLists).size + products.filter(p=>isStoreMedia(p.image)&&!isStoreMedia(p.thumbnail)).length;
  if (!count) { notify('صور الكتالوج مفصولة عن البيانات مسبقاً.'); return; }
  if (!window.confirm('ننقل ' + count + ' صورة إلى التخزين ونحدّث روابطها؟ خليك بنفس الصفحة إلى أن يكمل.')) return;

  cloudSaving = true;
  const revision = cloudRevision;
  button.disabled = true;
  const originalLabel = button.textContent;
  button.textContent = 'جاري نقل ' + count + ' صورة…';
  try {
    const filename='meme-before-images-'+revision+'.json';
    const handle=window.showSaveFilePicker?await window.showSaveFilePicker({suggestedName:filename}):null;
    const workspace=cloudResult(await cloud.from('lamsa_workspace').select('revision,catalog,accounting,settings').eq('id',true).single());
    if(workspace.revision!==revision)throw Error('حدّث الصفحة للحصول على آخر نسخة.');
    const backup=JSON.stringify(workspace);
    if(handle){
      const writer=await handle.createWritable();
      await writer.write(backup);
      await writer.close();
      if(await (await handle.getFile()).text()!==backup)throw Error('تعذّر التحقق من النسخة الاحتياطية.');
    }else{
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([backup],{type:'application/json'}));
      link.download=filename;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),10000);
      const picker=document.createElement('input');
      picker.type='file';picker.accept='.json';
      button.after(picker);
      button.textContent='اختَر ملف النسخة المحمّلة للتحقق منه قبل النقل';
      const file=await new Promise(resolve=>{
        picker.onchange=()=>resolve(picker.files[0]);
        picker.oncancel=()=>resolve(null);
      });
      picker.remove();
      if(!file || await file.text()!==backup)throw Error('تعذّر التحقق من النسخة الاحتياطية.');
    }
    const catalog = await uploadCatalogImages(workspace.catalog,{migrate:true});
    const row = cloudResult(await cloud.from('lamsa_workspace')
      .update({catalog,revision:revision+1}).eq('id',true).eq('revision',revision)
      .select('revision').maybeSingle());
    if (!row) throw new Error('البيانات تحدّثت بجهاز ثاني. حدّث الصفحة وحاول مرة ثانية.');
    cloudRevision = row.revision;
    for (const [kind,list] of Object.entries(catalogLists)) {
      list.splice(0,list.length,...catalog[kind]);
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
