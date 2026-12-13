// Store only the fields used by the public, read-only preview. No session or stock data.
const previewCache='meme-public-catalog-v1';
const previewUrl=new URL('./catalog-preview.json',location.href).href;
function previewProducts(items){
  return items.filter(p=>productVisible(p) && /^[\w-]{1,100}$/.test(p.id) &&
    typeof p.name==='string' && Number.isFinite(p.price)).map(p=>{
    const image=isStoreMedia(p.thumbnail)?p.thumbnail:p.image;
    return {
      id:String(p.id),name:p.name,nameEn:typeof p.nameEn==='string'?p.nameEn:'',
      price:p.price,image:isStoreMedia(image)||inlinePhoto.test(image)||/^[\w-]+$/.test(image)?image:'quick-product-placeholder'
    };
  });
}
async function cachePublicStore(items){
  if(managerPage || roleBlocked() || !window.caches)return;
  try{
    const visible=previewProducts(items);
    const cards=visible.slice(-6);
    const cache=await caches.open(previewCache);
    const images=[...new Set(visible.map(p=>p.image).filter(isStoreMedia))];
    await cache.put(new URL('./public-images.json',location.href),Response.json(images));
    await cache.put(previewUrl,Response.json({saved:Date.now(),cards}));
  }catch{ /* Quota limits and unavailable storage must not block shopping. */ }
}
async function showStorePreview(generation){
  if(managerPage || roleBlocked() || !window.caches)return;
  // Start the existing push worker while the storefront is in flight. No permission request here.
  navigator.serviceWorker?.register('./push-sw.js').catch(()=>{});
  if(route().path!=='home')return;
  try{
    const cache=await caches.open(previewCache);
    const response=await cache.match(previewUrl);
    if(!response)return;
    const {saved,cards}=await response.json();
    if(cloudReady || generation!==cloudGeneration || roleBlocked() || route().path!=='home' ||
       !Array.isArray(cards) || !cards.length || !(Date.now()-saved<86400000))return;
    const recent=cards.slice(-6).reverse();
    view.innerHTML='<section class="catalog-preview"><h1 class="shop-title">الرئيسية</h1>'+
      '<small role="status">جارٍ تحديث الأسعار والمخزون…</small><h2>وصل حديثاً</h2><div class="grid product-grid">'+
      recent.map(p=>'<article class="card product-card"><a href="#product/'+encodeURIComponent(p.id)+'">'+
        photo(p.image,productName(p))+'<strong>'+escape(productName(p))+'</strong></a>'+
        '<span class="price">'+money(p.price)+'</span></article>').join('')+'</div></section>';
  }catch{ /* Keep the skeleton and wait for the live catalog. */ }
}
