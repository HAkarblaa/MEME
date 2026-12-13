self.addEventListener('push',event => {
  let message = {};
  try { message = event.data?.json() || {}; } catch {}
  event.waitUntil(self.registration.showNotification(String(message.title || 'MEME'),{
    body:String(message.body || 'عندك إشعار جديد بالمتجر.')
  }));
});
self.addEventListener('notificationclick',event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL('./#notifications',self.registration.scope).href));
});
