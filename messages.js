// Messages between customers (signed in or visitors without an account) and the admin (server/chat.cjs).
// A visitor is identified by a random key kept on this device; it is created on their first message.
// #messages: the customer's own conversation, or the admin's list of conversations.
// #messages/<customer id>: one conversation, for the admin.
let chatTimer = null;
let chatGeneration = 0;
let chatRecorder = null;
let chatThreads = [];
const chatGuestKey = 'meme-chat-guest';
function chatGuest(create = false) {
  if (previewAsManager || state.profile) return '';
  try {
    let key = localStorage.getItem(chatGuestKey) || '';
    if (!/^g-[a-f0-9]{32}$/.test(key) && create) {
      key = 'g-' + [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(chatGuestKey, key);
    }
    return /^g-[a-f0-9]{32}$/.test(key) ? key : '';
  } catch { return ''; }
}
// Who is asking: a visitor adds their device key to every request.
function chatAsk(data) {
  const guest = chatGuest(data.op === 'send');
  return cloud.chat(guest ? {...data, guest} : data);
}
async function chatEndpoint() {
  try { return (await (await memeRegistration())?.pushManager.getSubscription())?.endpoint || ''; } catch { return ''; }
}
const chatMediaUrl = url => {
  // Only files served by the store's own chat storage are shown.
  try { const u = new URL(url); return u.origin === new URL(cloud.apiOrigin).origin && u.pathname.startsWith('/api/meme/chat-files/') ? u.href : ''; }
  catch { return ''; }
};

function messagesPage(param = '') {
  return '<section class="narrow chat-page" data-chat="' + escape(param) + '"><p class="muted">جاري تحميل الرسائل…</p></section>';
}

function stopMessages() {
  clearInterval(chatTimer);
  chatTimer = null;
  chatGeneration++;
}

function chatCustomer(id) {
  const thread = chatThreads.find(t => t.customer === id);
  if (/^g-/.test(id)) return {name: thread?.guestName || 'زائر', phone: thread?.guestPhone || '', guest: true};
  const account = reviewAccounts.find(({account}) => String(account.user_id) === String(id))?.account;
  return account ? {name: account.full_name || account.username || 'زبون', phone: account.phone || ''} : {name: 'زبون', phone: ''};
}

function chatTime(iso) {
  try { return new Date(iso).toLocaleString('ar-IQ', {dateStyle: 'short', timeStyle: 'short'}); } catch { return ''; }
}

function chatBubbles(list) {
  if (!list.length) return '<p class="panel muted">ماكو رسائل بعد. اكتب رسالتك وراح نرد عليك بأقرب وقت.</p>';
  const mineIsAdmin = previewAsManager;
  return '<div class="chat-thread">' + list.map(m => {
    const mine = m.fromAdmin === mineIsAdmin;
    const url = m.attachment ? chatMediaUrl(m.attachment.url) : '';
    const media = !url ? '' : m.attachment.kind === 'image'
      ? '<a href="' + escape(url) + '" target="_blank" rel="noopener"><img class="chat-media" src="' + escape(url) + '" alt="صورة" loading="lazy"></a>'
      : m.attachment.kind === 'audio' ? '<audio class="chat-media" controls preload="none" src="' + escape(url) + '"></audio>'
      : '<video class="chat-media" controls preload="metadata" playsinline src="' + escape(url) + '"></video>';
    const item = m.product && products.find(p => p.id === m.product && !p.deleted);
    const card = !m.product ? '' : item
      ? '<a class="chat-product" href="#product/' + encodeURIComponent(item.id) + '">' + productThumbnail(item, productName(item)) +
        '<span><strong>' + escape(productName(item)) + '</strong><br>' + money(item.price) + '</span></a>'
      : '<p class="muted">المنتج مو متوفر حالياً.</p>';
    return '<div class="chat-bubble ' + (mine ? 'mine' : 'theirs') + '">' + card + media + (m.body ? '<p>' + escape(m.body) + '</p>' : '') + '<small>' +
      (m.fromAdmin ? 'المتجر' : mineIsAdmin ? 'الزبون' : 'إنت') + ' · ' + chatTime(m.createdAt) + '</small></div>';
  }).join('') + '</div>';
}

function chatForm(customer = '', askContact = false) {
  const contact = askContact ? '<p class="muted">اكتب اسمك ورقمك حتى نگدر نرد عليك. ما يحتاج حساب.</p>' +
    '<label>الاسم<input name="name" maxlength="60" autocomplete="name" required></label>' +
    '<label>رقم الموبايل<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required></label>' : '';
  const productPicker = previewAsManager ? '<label class="chat-product-pick">إرسال منتج<select data-chat-product><option value="">اختار منتج…</option>' +
    products.filter(p => !p.deleted && productVisible(p)).map(p => '<option value="' + escape(p.id) + '">' + escape(productName(p)) + ' · ' +
      format.format(p.price) + '</option>').join('') + '</select></label>' : '';
  return '<form id="chat-send" class="panel chat-form"' + (customer ? ' data-customer="' + escape(customer) + '"' : '') + '>' +
    contact + '<label>رسالتك<textarea name="body" rows="3" maxlength="1000"></textarea></label>' +
    '<div class="chips chat-tools">' +
    '<label class="button secondary">صورة<input type="file" accept="image/jpeg,image/png,image/webp" data-chat-file="image" hidden></label>' +
    '<button type="button" class="secondary" data-chat-record>رسالة صوتية</button>' +
    '<label class="button secondary">فيديو<input type="file" accept="video/mp4,video/webm,video/quicktime" data-chat-file="video" hidden></label>' +
    '</div>' + productPicker +
    '<p data-chat-status role="status"></p><button type="submit">إرسال</button></form>';
}

// Upload one file and send it as its own message. Photos are resized like catalog photos first.
async function sendChatFile(form, blob) {
  const status = form.querySelector('[data-chat-status]');
  const customer = form.dataset.customer;
  status.textContent = 'جاري الإرسال…';
  form.querySelectorAll('button,input,select').forEach(el => el.disabled = true);
  try {
    if (form.elements.name && !form.reportValidity()) throw Error('اكتب اسمك ورقمك أول.');
    const up = cloudResult(await cloud.chatFile(blob, chatGuest(true)));
    const body = form.elements.body.value.trim();
    cloudResult(await chatAsk({op: 'send', file: up.file, body, ...(await chatContact(form)), ...(customer ? {customer} : {})}));
    form.elements.body.value = '';
    status.textContent = '';
    await loadMessages(customer || '');
  } catch (error) {
    status.textContent = error.message || 'تعذّر إرسال الملف.';
  } finally { form.querySelectorAll('button,input,select').forEach(el => el.disabled = false); }
}

// A visitor's name and phone go with their first message; their device can then get replies.
async function chatContact(form) {
  if (!chatGuest(true)) return {};
  const out = {endpoint: await chatEndpoint()};
  if (form.elements.name) { out.name = form.elements.name.value.trim(); out.phone = form.elements.phone.value.trim(); }
  if (!out.endpoint) delete out.endpoint;
  return out;
}

document.addEventListener('change', async event => {
  const input = event.target;
  const form = input.closest?.('#chat-send');
  if (!form) return;
  if (input.matches('[data-chat-product]') && input.value) {
    const customer = form.dataset.customer, product = input.value;
    const status = form.querySelector('[data-chat-status]');
    if (!confirm('نرسل هذا المنتج للزبون؟')) { input.value = ''; return; }
    try {
      cloudResult(await cloud.chat({op: 'send', product, body: form.elements.body.value.trim(), customer}));
      form.elements.body.value = '';
      await loadMessages(customer);
    } catch (error) { status.textContent = error.message || 'تعذّر إرسال المنتج.'; input.value = ''; }
    return;
  }
  if (!input.matches('[data-chat-file]') || !input.files[0]) return;
  const file = input.files[0];
  input.value = '';
  const status = form.querySelector('[data-chat-status]');
  try {
    if (input.dataset.chatFile === 'image') {
      const src = await readCatalogImage(file);
      return void sendChatFile(form, await (await fetch(src)).blob());
    }
    if (file.size > 30e6) throw Error('الفيديو لازم يكون أقل من 30 ميغابايت. صوّر مقطع أقصر.');
    const type = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : '');
    void sendChatFile(form, type === file.type ? file : new Blob([file], {type}));
  } catch (error) { status.textContent = error.message; }
});

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-chat-record]');
  if (!button) return;
  const form = button.closest('#chat-send');
  const status = form.querySelector('[data-chat-status]');
  if (chatRecorder?.state === 'recording') { chatRecorder.stop(); return; }
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error();
    const stream = await navigator.mediaDevices.getUserMedia({audio: true});
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    const recorder = chatRecorder = new MediaRecorder(stream, {...(mimeType ? {mimeType} : {}), audioBitsPerSecond: 32000});
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      clearTimeout(limit);
      stream.getTracks().forEach(t => t.stop());
      button.textContent = 'رسالة صوتية';
      chatRecorder = null;
      if (!form.isConnected || !chunks.length) return;
      void sendChatFile(form, new Blob(chunks, {type: recorder.mimeType.split(';')[0]}));
    };
    recorder.start();
    // Two minutes at most, so voice notes stay well under the upload limit.
    const limit = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 120000);
    button.textContent = 'إيقاف وإرسال';
    status.textContent = 'جاري التسجيل… اضغط «إيقاف وإرسال» من تخلص.';
  } catch { status.textContent = 'تعذّر فتح المايك. اسمح للموقع باستخدام المايك من إعدادات المتصفح.'; }
});

async function loadMessages(param = '') {
  stopMessages();
  const generation = chatGeneration;
  const box = () => generation === chatGeneration ? view.querySelector('[data-chat]') : null;
  // Visitors without an account can chat too, so only the store must be ready.
  if (!box() || !cloudReady || (previewAsManager && !verifiedUser)) return;
  async function draw(first) {
    try {
      if (previewAsManager && !param) {
        if (!accountsLoaded) await refreshAccountList().catch(() => {});
        const rows = cloudResult(await cloud.chat({op: 'threads'}));
        chatThreads = rows;
        if (!box()) return;
        box().innerHTML = '<a class="button secondary" href="#manage">‹ لوحة الإدارة</a><h1>الرسائل</h1>' +
          (rows.length ? '<p class="muted">' + rows.length + ' زبون راسلوا المتجر. الأحدث فوق.</p>' : '') + (rows.length
          ? '<div class="panel chat-list">' + rows.map(t => {
              const who = chatCustomer(t.customer);
              return '<a class="line row chat-row" href="#messages/' + encodeURIComponent(t.customer) + '"><span><strong>' + escape(who.name) +
                '</strong>' + (who.guest ? ' <span class="status">زائر</span>' : '') + (t.unread ? ' <b class="chat-unread">' + t.unread + ' جديدة</b>' : '') +
                (who.phone ? '<br><small dir="ltr">' + escape(who.phone) + '</small>' : '') +
                '<br><small>' + escape(t.body || '') + '</small></span><small>آخر رسالة ' + chatTime(t.createdAt) +
                '<br>' + (t.total || 0) + ' رسالة · من ' + chatTime(t.firstAt) + '</small></a>';
            }).join('') + '</div>'
          : '<p class="panel">ماكو رسائل من الزبائن بعد.</p>');
        return;
      }
      const customer = previewAsManager ? param : '';
      if (previewAsManager && !accountsLoaded) await refreshAccountList().catch(() => {});
      if (previewAsManager && !chatThreads.some(t => t.customer === customer)) chatThreads = cloudResult(await cloud.chat({op: 'threads'}));
      const guest = chatGuest();
      const list = guest || previewAsManager || state.profile
        ? cloudResult(await (customer ? cloud.chat({op: 'thread', customer}) : chatAsk({op: 'thread'}))) : [];
      const askContact = !previewAsManager && !state.profile && !(guest && cloudResult(await chatAsk({op: 'profile'})));
      if (!box()) return;
      const draft = box().querySelector('textarea')?.value || '';
      const who = customer ? chatCustomer(customer) : null;
      const blocked = !previewAsManager && state.profile && accountReview?.status !== 'approved';
      const pushHint = !previewAsManager && list.length && !(await chatEndpoint())
        ? '<p class="panel">حتى يوصلك ردّنا كإشعار، <button type="button" data-push="add">فعّل الإشعارات</button> <span id="push-status" role="status"></span></p>' : '';
      if (!box()) return;
      box().innerHTML = (customer
          ? '<a class="button secondary" href="#messages">‹ الرسائل</a><h1>' + escape(who.name) + '</h1>' +
            (who.guest ? '<p><span class="status">زائر بدون حساب</span></p>' : '') +
            (who.phone ? '<p><a href="tel:' + escape(who.phone) + '">' + escape(who.phone) + '</a></p>' : '')
          : '<h1>راسلنا</h1>') +
        chatBubbles(list) + pushHint +
        (blocked ? '<p class="panel">تگدر تراسلنا بعد الموافقة على حسابك.</p>' : chatForm(customer, askContact));
      const area = box().querySelector('textarea');
      if (area) area.value = draft;
      if (first) box().querySelector('.chat-thread')?.lastElementChild?.scrollIntoView({block: 'nearest'});
    } catch (error) {
      if (box() && first) box().innerHTML = '<h1>' + (previewAsManager ? 'الرسائل' : 'راسلنا') + '</h1><p class="panel">' +
        escape(error.message || 'تعذّر تحميل الرسائل.') + '</p>';
    }
  }
  await draw(true);
  // Check for new messages while the page stays open, without disturbing a message being typed.
  if (generation === chatGeneration) chatTimer = setInterval(() => { if (!document.hidden) void draw(false); }, 15000);
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id !== 'chat-send') return;
  event.preventDefault();
  const button = form.querySelector('[type=submit]');
  const status = form.querySelector('[data-chat-status]');
  const body = form.elements.body.value.trim();
  if (!body || button.disabled) return;
  button.disabled = true;
  status.textContent = 'جاري الإرسال…';
  try {
    const customer = form.dataset.customer;
    cloudResult(await (customer ? cloud.chat({op: 'send', body, customer}) : chatAsk({op: 'send', body, ...(await chatContact(form))})));
    form.elements.body.value = '';
    void refreshChatUnread();
    status.textContent = '';
    await loadMessages(customer || '');
  } catch (error) {
    status.textContent = error.message || 'تعذّر إرسال الرسالة.';
  } finally { button.disabled = false; }
});

// Header icon next to the notifications bell, for visitors, customers and the admin.
function chatIcon() {
  let link = document.querySelector('#messages-link');
  if (!link) {
    link = document.createElement('a');
    link.id = 'messages-link';
    link.className = 'button secondary';
    link.href = '#messages';
    link.setAttribute('aria-label', 'الرسائل');
    link.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.2-4.4A8 8 0 1 1 21 12Z"/></svg><b id="messages-count"></b>';
    const actions = document.querySelector('.header-actions');
    actions?.insertBefore(link, document.querySelector('#menu-toggle'));
  }
  return link;
}
async function refreshChatUnread() {
  const badge = chatIcon().querySelector('#messages-count');
  if (!cloudReady || (!verifiedUser && !chatGuest()) || !cloud.chat) { badge.textContent = ''; return; }
  try {
    const {count} = cloudResult(await chatAsk({op: 'unread'}));
    badge.textContent = count && route().path !== 'messages' ? format.format(count) : '';
  } catch { badge.textContent = ''; }
}
chatIcon();
setInterval(() => { if (!document.hidden) void refreshChatUnread(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshChatUnread(); });
