self.addEventListener('push',event => {
  let message = {};
  try { message = event.data?.json() || {}; } catch {}
  event.waitUntil(self.registration.showNotification(String(message.title || 'MEME'),{
    body:String(message.body || 'عندك إشعار جديد بالمتجر.'),
    icon:new URL('meme-icon-192.png',self.registration.scope).href,
    tag:message.tag,
    data:{admin:message.admin,route:message.route==='#account'||message.route==='#audit' || /^#(?:product|order|manage-accounts)\/[a-zA-Z0-9_-]{1,100}$/.test(message.route) ? message.route : '#notifications'}
  }));
});
self.addEventListener('notificationclick',event => {
  event.notification.close();
  const admin=event.notification.data?.admin===true;
  const url = new URL(admin?'./admin.html':'./',self.registration.scope);
  url.hash = event.notification.data?.route || '#notifications';
  event.waitUntil(self.clients.openWindow(url.href));
});
