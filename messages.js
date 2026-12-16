// Messages between customers (signed in or visitors without an account) and the admin (server/chat.cjs).
// A visitor is identified by a random key kept on this device; it is created on their first message.
// #messages: the customer's own conversation, or the admin's list of conversations.
// #messages/<customer id>: one conversation, for the admin.
let chatTimer = null;
let chatGeneration = 0;
let chatRecorder = null;
let chatThreads = [];
let chatRefresh = null;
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
  chatRefresh = null;
  chatGeneration++;
  document.body.classList.remove('chat-mode');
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

const chatIcons = {
  attach: '<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  send: '<path d="M20 4 3 11l7 2 2 7 8-16ZM10 13l10-9"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4Z"/><circle cx="12" cy="13" r="3.5"/>',
  back: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 8"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  bag: '<path d="M5 8h14l-1 13H6L5 8Z"/><path d="M9 8a3 3 0 0 1 6 0"/>'
};
const chatSvg = name => '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + chatIcons[name] + '</svg>';

function chatBubbles(list) {
  if (!list.length) return '<p class="chat-empty">ماكو رسائل بعد. اكتب رسالتك وراح نرد عليك بأقرب وقت.</p>';
  const mineIsAdmin = previewAsManager;
  let day = '';
  return list.map(m => {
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
    // A date line between days, and only the time inside each bubble, like a phone chat.
    const date = chatDay(m.createdAt);
    const divider = date !== day ? '<div class="chat-day"><span>' + escape(date) + '</span></div>' : '';
    day = date;
    return divider + '<div class="chat-bubble ' + (mine ? 'mine' : 'theirs') + '">' + card + media +
      (m.body ? '<p>' + escape(m.body) + '</p>' : '') + '<small>' + chatClock(m.createdAt) + '</small></div>';
  }).join('');
}
function chatDay(iso) {
  try {
    const d = new Date(iso), today = new Date();
    const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'اليوم';
    if (d.toDateString() === yesterday.toDateString()) return 'أمس';
    return d.toLocaleDateString('ar-IQ', {day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric'});
  } catch { return ''; }
}
function chatClock(iso) {
  try { return new Date(iso).toLocaleTimeString('ar-IQ', {hour: 'numeric', minute: '2-digit'}); } catch { return ''; }
}

// The conversation list, like a phone messenger: picture, name, last message and time, newest first.
function chatListTime(iso) {
  try {
    const d = new Date(iso), today = new Date(), yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return chatClock(iso);
    if (d.toDateString() === yesterday.toDateString()) return 'أمس';
    return d.toLocaleDateString('ar-IQ', {day: 'numeric', month: 'numeric', year: 'numeric'});
  } catch { return ''; }
}
function chatDrawList() {
  const list = view.querySelector('.chat-list');
  if (!list) return;
  const term = haText(view.querySelector('[data-chat-search]')?.value || '');
  const rows = chatThreads.filter(t => {
    const who = chatCustomer(t.customer);
    return !term || haText(who.name + ' ' + who.phone).includes(term);
  });
  const kinds = {'صورة': 'image', 'رسالة صوتية': 'mic', 'فيديو': 'video', 'منتج': 'bag'};
  list.innerHTML = rows.length ? rows.map(t => {
    const who = chatCustomer(t.customer);
    const kind = kinds[t.body];
    return '<a class="chat-item' + (t.unread ? ' unread' : '') + '" href="#messages/' + encodeURIComponent(t.customer) + '">' +
      '<span class="chat-avatar">' + chatSvg('person') + '</span>' +
      '<span class="chat-item-main"><span class="chat-item-row"><strong>' + escape(who.name) + '</strong>' +
      '<small class="chat-item-time">' + escape(chatListTime(t.createdAt)) + '</small></span>' +
      '<span class="chat-item-row"><span class="chat-item-last">' + (kind ? chatSvg(kind) : '') + escape(t.body || '') + '</span>' +
      (t.unread ? '<b class="chat-item-badge">' + format.format(t.unread) + '</b>' : '') + '</span>' +
      '<small class="chat-item-meta">' + (who.guest ? 'زائر' : 'زبون') + (who.phone ? ' · <bdi dir="ltr">' + escape(who.phone) + '</bdi>' : '') + '</small>' +
      '</span></a>';
  }).join('') : '<p class="chat-empty">' + (term ? 'ماكو نتائج.' : 'ماكو رسائل من الزبائن بعد.') + '</p>';
}
document.addEventListener('input', event => { if (event.target.matches?.('[data-chat-search]')) chatDrawList(); });

// Fit the conversation above the on-screen keyboard, so the top bar and the newest message stay in view.
function chatFitViewport() {
  const page = view.querySelector('.chat-page');
  const vv = window.visualViewport;
  if (!page || !document.body.classList.contains('chat-mode') || !vv) return;
  document.documentElement.style.setProperty('--chat-h', vv.height + 'px');
  document.documentElement.style.setProperty('--chat-y', vv.offsetTop + 'px');
  const thread = page.querySelector('.chat-thread');
  if (thread && document.activeElement?.closest?.('#chat-send')) thread.scrollTop = thread.scrollHeight;
}
window.visualViewport?.addEventListener('resize', chatFitViewport);
window.visualViewport?.addEventListener('scroll', chatFitViewport);

// The composer stays at the bottom: attach, a growing text box, and mic or send.
function chatForm(customer = '', askContact = false) {
  const contact = askContact ? '<div class="chat-contact"><small>اكتب اسمك ورقمك حتى نرد عليك. ما يحتاج حساب.</small>' +
    '<input name="name" maxlength="60" autocomplete="name" placeholder="الاسم" aria-label="الاسم" required>' +
    '<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="رقم الموبايل" aria-label="رقم الموبايل" required></div>' : '';
  const productPicker = previewAsManager ? '<label class="chat-menu-item">إرسال منتج<select data-chat-product><option value="">اختار منتج…</option>' +
    products.filter(p => !p.deleted && productVisible(p)).map(p => '<option value="' + escape(p.id) + '">' + escape(productName(p)) + ' · ' +
      format.format(p.price) + '</option>').join('') + '</select></label>' : '';
  return '<form id="chat-send" class="chat-composer"' + (customer ? ' data-customer="' + escape(customer) + '"' : '') + '>' + contact +
    '<div class="chat-menu" hidden>' +
    '<label class="chat-menu-item">صورة من المعرض<input type="file" accept="image/jpeg,image/png,image/webp" data-chat-file="image" hidden></label>' +
    '<label class="chat-menu-item">فيديو<input type="file" accept="video/mp4,video/webm,video/quicktime" data-chat-file="video" hidden></label>' +
    productPicker + '</div>' +
    '<p data-chat-status role="status"></p>' +
    '<div class="chat-bar"><div class="chat-pill">' +
    '<textarea name="body" rows="1" maxlength="1000" placeholder="الرسالة" aria-label="رسالتك"></textarea>' +
    '<button type="button" class="chat-pill-button" data-chat-attach aria-label="إرفاق" aria-expanded="false">' + chatSvg('attach') + '</button>' +
    '<label class="chat-pill-button" aria-label="كاميرا">' + chatSvg('camera') +
    '<input type="file" accept="image/*" capture="environment" data-chat-file="image" hidden></label>' +
    '</div>' +
    '<button type="button" class="chat-round" data-chat-record aria-label="رسالة صوتية">' + chatSvg('mic') + '</button>' +
    '<button type="submit" class="chat-round chat-send" aria-label="إرسال" hidden>' + chatSvg('send') + '</button>' +
    '</div></form>';
}
// Show send while there is text, the mic otherwise, and grow the box up to five lines.
function chatComposerState(form) {
  const area = form?.elements.body;
  if (!area) return;
  const typed = Boolean(area.value.trim());
  form.querySelector('.chat-send').hidden = !typed;
  form.querySelector('[data-chat-record]').hidden = typed && chatRecorder?.state !== 'recording';
  area.style.height = 'auto';
  area.style.height = Math.min(area.scrollHeight, 120) + 'px';
}
document.addEventListener('input', event => {
  if (event.target.matches?.('#chat-send textarea')) chatComposerState(event.target.form);
});
document.addEventListener('keydown', event => {
  // Enter sends on a computer; on phones the keyboard's Enter adds a line.
  if (event.key === 'Enter' && !event.shiftKey && event.target.matches?.('#chat-send textarea') && matchMedia('(hover: hover)').matches) {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
});
document.addEventListener('click', event => {
  const toggle = event.target.closest('[data-chat-attach]');
  const menu = document.querySelector('#chat-send .chat-menu');
  if (toggle) { menu.hidden = !menu.hidden; toggle.setAttribute('aria-expanded', String(!menu.hidden)); return; }
  if (menu && !menu.hidden && !event.target.closest('.chat-menu')) {
    menu.hidden = true;
    document.querySelector('[data-chat-attach]')?.setAttribute('aria-expanded', 'false');
  }
});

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
    form.querySelector('.chat-menu').hidden = true;
    form.querySelector('.chat-contact')?.remove();
    chatComposerState(form);
    await chatRefresh?.(true);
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
      input.value = '';
      form.querySelector('.chat-menu').hidden = true;
      chatComposerState(form);
      await chatRefresh?.(true);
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
      button.innerHTML = chatSvg('mic');
      button.classList.remove('recording');
      button.setAttribute('aria-label', 'رسالة صوتية');
      status.textContent = '';
      chatRecorder = null;
      chatComposerState(form);
      if (!form.isConnected || !chunks.length) return;
      void sendChatFile(form, new Blob(chunks, {type: recorder.mimeType.split(';')[0]}));
    };
    recorder.start();
    // Two minutes at most, so voice notes stay well under the upload limit.
    const limit = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 120000);
    button.innerHTML = chatSvg('stop');
    button.classList.add('recording');
    button.setAttribute('aria-label', 'إيقاف وإرسال');
    status.textContent = 'جاري التسجيل… اضغط ■ حتى ترسل.';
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
        const search = box().querySelector('[data-chat-search]')?.value || '';
        if (!box().querySelector('.chat-list')) {
          box().innerHTML = '<div class="chat-list-top"><a class="chat-back" href="#manage" aria-label="رجوع">' + chatSvg('back') + '</a><h1>الرسائل</h1></div>' +
            '<label class="chat-search">' + chatSvg('search') + '<input type="search" data-chat-search placeholder="بحث…" aria-label="بحث بالاسم أو الرقم"></label>' +
            '<div class="chat-list"></div>';
          box().querySelector('[data-chat-search]').value = search;
        }
        chatDrawList();
        return;
      }
      const customer = previewAsManager ? param : '';
      if (previewAsManager && !accountsLoaded) await refreshAccountList().catch(() => {});
      if (previewAsManager && !chatThreads.some(t => t.customer === customer)) chatThreads = cloudResult(await cloud.chat({op: 'threads'}));
      const guest = chatGuest();
      const list = guest || previewAsManager || state.profile
        ? cloudResult(await (customer ? cloud.chat({op: 'thread', customer}) : chatAsk({op: 'thread'}))) : [];
      if (!box()) return;
      // Later checks only update the messages, so typing and the keyboard are never interrupted.
      const scroller = box().querySelector('.chat-thread');
      if (scroller) {
        const signature = list.map(m => m.id).join(',');
        if (scroller.dataset.signature === signature) return;
        const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
        scroller.innerHTML = chatBubbles(list);
        scroller.dataset.signature = signature;
        if (atBottom || first) scroller.scrollTop = scroller.scrollHeight;
        return;
      }
      const askContact = !previewAsManager && !state.profile && !(guest && cloudResult(await chatAsk({op: 'profile'})));
      const who = customer ? chatCustomer(customer) : null;
      const blocked = !previewAsManager && state.profile && accountReview?.status !== 'approved';
      const pushHint = !previewAsManager && list.length && !(await chatEndpoint())
        ? '<p class="chat-hint">حتى يوصلك ردّنا كإشعار <button type="button" class="link-button" data-push="add">فعّل الإشعارات</button> <span id="push-status" role="status"></span></p>' : '';
      if (!box()) return;
      const back = customer ? '#messages' : state.profile ? '#account' : '#home';
      const avatar = customer
        ? '<span class="chat-avatar">' + chatSvg('person') + '</span>'
        : '<img class="chat-avatar" src="./meme-icon-192.png" alt="">';
      box().innerHTML = '<div class="chat-top"><a class="chat-back" href="' + back + '" aria-label="رجوع">' + chatSvg('back') + '</a>' + avatar +
          '<div class="chat-who"><strong>' + escape(customer ? who.name : state.settings.name || 'MEME') + '</strong><small>' +
          (customer ? (who.guest ? 'زائر بدون حساب' : 'زبون') + (who.phone ? ' · <bdi dir="ltr">' + escape(who.phone) + '</bdi>' : '') : 'نرد عليك بأقرب وقت') +
          '</small></div>' +
        '</div><div class="chat-thread" data-signature="' + list.map(m => m.id).join(',') + '">' + chatBubbles(list) + '</div>' + pushHint +
        (blocked ? '<p class="chat-hint">تگدر تراسلنا بعد الموافقة على حسابك.</p>' : chatForm(customer, askContact));
      const thread = box().querySelector('.chat-thread');
      thread.scrollTop = thread.scrollHeight;
      // Photos load after the first paint; keep the newest message in view.
      thread.querySelectorAll('img').forEach(img => img.addEventListener('load', () => { thread.scrollTop = thread.scrollHeight; }, {once: true}));
    } catch (error) {
      if (box() && first) box().innerHTML = '<h1>' + (previewAsManager ? 'الرسائل' : 'راسلنا') + '</h1><p class="panel">' +
        escape(error.message || 'تعذّر تحميل الرسائل.') + '</p>';
    }
  }
  chatRefresh = force => generation === chatGeneration ? draw(Boolean(force)) : null;
  document.body.classList.toggle('chat-mode', Boolean(param) || !previewAsManager);
  view.querySelector('[data-chat]')?.classList.toggle('chat-list-page', previewAsManager && !param);
  chatFitViewport();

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
  if (form.elements.name && !form.reportValidity()) return;
  button.disabled = true;
  status.textContent = 'جاري الإرسال…';
  try {
    const customer = form.dataset.customer;
    cloudResult(await (customer ? cloud.chat({op: 'send', body, customer}) : chatAsk({op: 'send', body, ...(await chatContact(form))})));
    form.elements.body.value = '';
    chatComposerState(form);
    void refreshChatUnread();
    status.textContent = '';
    // The first message from a visitor saves their name, so hide those fields afterwards.
    form.querySelector('.chat-contact')?.remove();
    await chatRefresh?.(true);
    form.elements.body.focus();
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
