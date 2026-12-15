self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

// Only UUID images listed by the anonymous storefront are eligible. Never intercept API calls.
const imageCache='meme-public-images-v1';
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||req.destination!=='image'||req.mode!=='cors'||req.headers.has('authorization'))return;
  const url=new URL(req.url);
  if((url.origin!=='https://adam.hakrb.cc' && url.origin!==self.location.origin) ||
    url.search || !/^\/storage\/v1\/object\/public\/lamsa-catalog\/[a-f0-9-]{36}\.(webp|png)$/.test(url.pathname))return;
  event.respondWith(publicImage(req).catch(()=>fetch(req)));
});
async function publicImage(req){
  const catalog=await caches.open('meme-public-catalog-v1');
  const list=await catalog.match(new URL('./public-images.json',self.registration.scope));
  if(!list || !(await list.json()).includes(req.url))return fetch(req);
  const cache=await caches.open(imageCache);
  const cached=await cache.match(req.url);
  if(cached)return cached;
  const response=await fetch(req,{credentials:'omit',redirect:'error'});
  if(response.ok && /^image\/(webp|png)\b/.test(response.headers.get('Content-Type')) &&
     !/private|no-store/i.test(response.headers.get('Cache-Control')||'')){
    try{
      await cache.put(req.url,response.clone());
      const keys=await cache.keys();
      for(const key of keys.slice(0,Math.max(0,keys.length-160)))await cache.delete(key);
    }catch{ /* Storage is optional. */ }
  }
  return response;
}

self.addEventListener('push',event => {
  let message = {};
  try { message = event.data?.json() || {}; } catch {}
  event.waitUntil(self.registration.showNotification(String(message.title || 'MEME'),{
    body:String(message.body || 'عندك إشعار جديد بالمتجر.'),
    icon:new URL('meme-icon-192.png',self.registration.scope).href,
    badge:new URL('meme-icon-192.png',self.registration.scope).href,
    tag:message.tag,
    // Web push cannot choose a sound file; these ask the phone to alert with its normal
    // notification sound and vibration instead of arriving quietly.
    silent:false,
    renotify:Boolean(message.tag),
    vibrate:[250,120,250],
    requireInteraction:message.admin===true,
    data:{admin:message.admin,route:message.route==='#account'||message.route==='#audit' || /^#(?:(?:product|order|manage-accounts|messages)\/[a-zA-Z0-9_-]{1,100}|messages)$/.test(message.route) ? message.route : '#notifications'}
  }));
});
self.addEventListener('notificationclick',event => {
  event.notification.close();
  // Admin and customer share one page; it opens in the signed-in account's mode.
  const url = new URL('./',self.registration.scope);
  url.hash = event.notification.data?.route || '#notifications';
  event.waitUntil(self.clients.openWindow(url.href));
});
