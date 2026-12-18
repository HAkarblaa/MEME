let inbox = [], pushError='', sendResult='';
function showUnread(count){
  let badge=document.querySelector('#meme-unread');
  if(!badge){
    badge=document.createElement('a');
    badge.id='meme-unread';
    badge.className='button secondary';
    badge.href='#notifications';
    document.querySelector('.header-actions')?.prepend(badge);
  }
  badge.hidden=!count;
  badge.textContent='الإشعارات ('+count+')';
}
async function refreshUnread(){
  if(!verifiedUser||!cloud.push)return showUnread(0);
  const owner=verifiedUser;
  const result=await cloud.push({op:'unread',admin:previewAsManager});
  if(owner===verifiedUser && route().path!=='notifications')showUnread(result.data?.count||0);
}
async function detachDevice(){
  try{
    await withPushLock(async()=>{
      const reg=await memeRegistration();
      const sub=await reg?.pushManager.getSubscription();
      if(!sub)return;
      const result=await cloud.push({op:'remove',subscription:sub,admin:previewAsManager});
      if(result.error?.status===409)return;
      await sub.unsubscribe();
      localStorage.removeItem(pushOwnerKey);
    });
  }catch{ /* Logout must still invalidate the server session. */ }
}
async function loadInbox() {
  const owner=verifiedUser;
  const [legacy,reply]=await Promise.all([
    state.profile?cloud.from('lamsa_notifications').select('title,body,created_at')
      .order('created_at',{ascending:false}).limit(50):{data:[]},
    cloud.push({op:'inbox',admin:previewAsManager,markRead:route().path==='notifications'})
  ]);
  if(owner!==verifiedUser)return;
  inbox=cloudResult(legacy);
  pushError='';
  try{
    const notes=cloudResult(reply);
    if(route().path==='notifications')showUnread(0);
    inbox=[...notes,...inbox].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,100);
  }catch{pushError='تعذّر تحديث إشعارات الخلفية.'}
}
function inboxPage() {
  const composer = previewAsManager && state.profile ? `<form class="panel" id="send-notice"><h2>إرسال إشعار للمستخدمين</h2>
    <label>عنوان الإشعار<input name="title" maxlength="100" required></label>
    <label>نص الإشعار<textarea name="body" maxlength="500" required></textarea></label>
    ${noticeRecipients()}
    <button>معاينة</button><div data-confirm></div><p role="status" data-send-result>${escape(sendResult)}</p></form>` : '';
  const pushStatus=window.Notification?.permission==='denied'?pushBlockedHelp:pushError;
  const controls=roleBlocked()?'':'<div class="panel"><div class="chips"><button data-push="add">تفعيل إشعارات هذا الجهاز</button><button class="secondary" data-push="remove">إيقاف الإشعارات</button></div><p role="status" id="push-status">'+escape(pushStatus)+'</p></div>';
  const pilot = new URLSearchParams(location.search).has('push-test')
    ? '<div class="panel"><input type="password" id="pilot-code" placeholder="رمز تجربة ميمي" autocomplete="off"><button data-pilot="add">تفعيل إشعارات التجربة</button><button data-pilot="remove">إيقاف التجربة</button><p id="pilot-status" role="status"></p></div>' : '';
  return '<h1>الإشعارات</h1>' + (pilot||controls) + composer + (inbox.map(note =>
    '<article class="panel"><h2>' + escape(note.title) + '</h2><p>' + escape(note.body) + '</p><time>' +
    escape(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baghdad'}).format(new Date(note.created_at))) +
    '</time>'+((previewAsManager?note.route==='#audit'||/^#(order|manage-accounts)\/[\w-]+$/.test(note.route):note.route==='#account'||/^#order\/[\w-]+$/.test(note.route))?'<p><a class="button" href="'+escape(note.route)+'">عرض التفاصيل</a></p>':'')+'</article>').join('') || '<p>ماكو إشعارات حالياً.</p>');
}
// Recipients: everyone (all subscribed devices, guests included) or chosen customer accounts.
function noticeRecipients(){
  const people=(typeof reviewAccounts==='undefined'?[]:reviewAccounts).filter(row=>!row.is_admin&&row.account.status==='approved');
  return '<fieldset class="notice-to"><legend>إرسال إلى</legend>'+
    '<label><input type="radio" name="to" value="all" checked> الكل (كل الأجهزة المشتركة)</label>'+
    '<label><input type="radio" name="to" value="chosen"'+(people.length?'':' disabled')+'> زبائن أختارهم'+(people.length?'':' (ماكو حسابات موافق عليها)')+'</label>'+
    (people.length?'<div class="notice-people" data-notice-people><input type="search" placeholder="بحث بالاسم أو الرقم" data-notice-search>'+
      people.map(({account:a})=>'<label data-person="'+escape(((a.full_name||'')+' '+(a.username||'')+' '+(a.phone||'')).toLowerCase())+'"><input type="checkbox" name="person" value="'+escape(a.user_id)+'"> '+
        escape(a.full_name||a.username||'بدون اسم')+(a.phone?' · <bdi>'+escape(a.phone)+'</bdi>':'')+'</label>').join('')+'</div>':'')+
    '<p class="muted">الزبون بدون حساب يوصله بس إشعار "الكل".</p></fieldset>';
}
document.addEventListener('input',event=>{
  const search=event.target.closest('[data-notice-search]');
  if(!search)return;
  const term=search.value.trim().toLowerCase();
  for(const row of search.parentElement.querySelectorAll('[data-person]'))row.hidden=Boolean(term)&&!row.dataset.person.includes(term);
});
async function sendStoreNotice(data,form){
  const title=data.get('title').trim(),body=data.get('body').trim();
  const chosen=data.get('to')==='chosen'?data.getAll('person'):null;
  const result=form.querySelector('[data-send-result]');
  const preview=form.querySelector('[data-confirm]');
  if(!title||!body){result.textContent='أكمل العنوان والنص.';return}
  if(chosen&&!chosen.length){result.textContent='اختار زبون واحد على الأقل.';return}
  const payload=JSON.stringify([title,body,chosen]);
  if(form.dataset.preview!==payload){
    form.dataset.preview=payload;
    form.dataset.request=crypto.randomUUID();
    preview.innerHTML='<article class="panel"><strong>'+escape(title)+'</strong><p>'+escape(body)+'</p><p class="muted">'+(chosen?'إلى '+chosen.length+' زبون مختار':'إلى الكل')+'</p></article>';
    form.querySelector('button').textContent='إرسال الإشعار';
    result.textContent='راجع المعاينة ثم أكّد الإرسال.';
    form.oninput=()=>{delete form.dataset.preview;preview.replaceChildren();form.querySelector('button').textContent='معاينة';result.textContent=''};
    return;
  }
  if(!confirm(chosen?'تأكيد إرسال الإشعار إلى '+chosen.length+' زبون مختار؟':'تأكيد إرسال الإشعار لكل الأجهزة المشتركة؟'))return;
  result.textContent='جارٍ الإرسال…';
  form.elements.title.readOnly=form.elements.body.readOnly=true;
  try{
    const reply=await cloud.push(chosen?{op:'send',title,body,id:form.dataset.request,to:chosen}:{op:'send',title,body,id:form.dataset.request});
    if(reply.error?.status===404&&!chosen){
      if(!verifiedUser||(await verifyRole())?.id!==verifiedUser.id)throw Error('سجّل الدخول مجدداً.');
      cloudResult(await cloud.from('lamsa_notifications').insert({title,body}));
      sendResult='تم الحفظ داخل التطبيق فقط. خدمة الإشعارات غير منشورة. لم يتم الإرسال لأي جهاز.';
    }else{
      const response=cloudResult(reply);
      sendResult='تم الحفظ. قبلت خدمة الإشعارات الإرسال إلى '+response.accepted+' من '+response.total+' جهاز'+(chosen?' لـ '+chosen.length+' زبون مختار. الزبون اللي ما مفعّل الإشعارات يلگاه بصفحة الإشعارات.':'.');
    }
    await loadInbox().catch(()=>{sendResult+=' تعذّر تحديث القائمة.'});
    if(form.isConnected)render();
  }catch(error){result.textContent=error.message;form.elements.title.readOnly=form.elements.body.readOnly=false}
}

const pushBlockedHelp='الإشعارات محظورة. من إعدادات الجهاز، افتح التطبيقات ثم MEME أو Chrome ثم الإشعارات واسمح بها. في Chrome، افتح إعدادات الموقع واسمح بالإشعارات ثم أعد فتح MEME.';
// v2: ask everyone once more, including devices that chose "لاحقاً" or turned it off before guests
// could subscribe. The browser's own block still wins; the prompt then explains how to allow it.
const pushChoiceKey='meme-push-choice-v2-'+(managerPage?'admin':'customer');
try{localStorage.removeItem('meme-push-choice-'+(managerPage?'admin':'customer'))}catch{}
const pushOwnerKey='meme-push-owner';
const pushDelay=3*24*60*60*1000;
const pushConflict='يوجد اشتراك آخر على هذا الجهاز';
let pushBusy=false;

function pushSupported(){
  return window.isSecureContext && navigator.serviceWorker && window.PushManager && window.Notification;
}
function pushOwner(){
  if(!cloudReady || roleBlocked() || (managerPage && !verifiedUser))return null;
  return managerPage?'admin:'+verifiedUser.id:verifiedUser?'customer:'+verifiedUser.id:'guest';
}
function pushPostponed(){
  const choice=localStorage.getItem(pushChoiceKey);
  return choice==='off' || Number(choice)>Date.now() || (choice==='denied' && Notification.permission==='denied');
}
function withPushLock(task){
  return navigator.locks?navigator.locks.request('meme-push-device',task):task();
}
async function memeRegistration(){
  const reg=await navigator.serviceWorker.getRegistration('./');
  if(reg?.active?.scriptURL===new URL('./push-sw.js',location.href).href)return reg;
}

// The store moved from /lamsa-beauty/ to /MEME/ on the same domain. A device that turned on notifications
// at the old address has its subscription on the old service worker. Move it here once, without asking
// again: the browser's permission belongs to the domain, so a new subscription needs no prompt.
const oldStorePaths=['/lamsa-beauty/'];
let pushMoveTried=false;
async function moveOldPushRegistration(owner){
  if(pushMoveTried||!pushSupported()||Notification.permission!=='granted')return;
  pushMoveTried=true;
  const here=new URL('./',location.href).href;
  const old=(await navigator.serviceWorker.getRegistrations()).filter(reg=>reg.scope!==here&&
    oldStorePaths.some(path=>new URL(reg.scope).pathname.toLowerCase()===path));
  if(!old.length)return;
  await withPushLock(async()=>{
    let moved=false;
    for(const reg of old){
      const sub=await reg.pushManager.getSubscription().catch(()=>null);
      if(sub){
        await cloud.push({op:'remove',subscription:sub,admin:previewAsManager}).catch(()=>{});
        await sub.unsubscribe().catch(()=>{});
        moved=true;
      }
      await reg.unregister().catch(()=>{});
    }
    if(!moved||owner!==pushOwner())return;
    const {key}=cloudResult(await cloud.push({op:'key'}));
    await navigator.serviceWorker.register('./push-sw.js');
    const reg=await navigator.serviceWorker.ready;
    const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
    cloudResult(await cloud.push({op:'add',subscription:sub,admin:previewAsManager}));
    localStorage.setItem(pushOwnerKey,owner);
    localStorage.removeItem(pushChoiceKey);
  });
}

async function checkNotificationOnboarding(){
  const owner=pushOwner();
  if(owner)await moveOldPushRegistration(owner).catch(()=>{});
  if(!owner || !pushSupported() || pushBusy || pushPostponed() ||
      new URLSearchParams(location.search).has('push-test'))return;
  const existing=document.querySelector('#push-welcome');
  if(existing?.dataset.owner===owner && existing.open){
    existing.querySelector('[role=status]').textContent=Notification.permission==='denied'?pushBlockedHelp:'';
    return;
  }
  existing?.remove();
  try{
    const reg=await memeRegistration();
    const sub=await reg?.pushManager.getSubscription();
    if(owner!==pushOwner() || pushBusy || pushPostponed() || document.querySelector('dialog[open]'))return;
    if(sub && Notification.permission==='granted'){
      const prior=localStorage.getItem(pushOwnerKey);
      if(!prior || prior===owner)return;
      // A guest who signs in keeps the same customer endpoint for private order updates, and an
      // admin who signs in on a phone that subscribed as a visitor or customer moves it to admin
      // alerts (new orders, sign-ups), since the browser already allowed notifications.
      if((prior==='guest' && !managerPage && verifiedUser) || (managerPage && verifiedUser && !prior.startsWith('admin:'))){
        await withPushLock(async()=>{
          if(owner!==pushOwner() || pushPostponed() || localStorage.getItem(pushOwnerKey)!==prior)return;
          const current=await reg.pushManager.getSubscription();
          if(current && current.endpoint===sub.endpoint && owner===pushOwner()){
            cloudResult(await cloud.push({op:'add',subscription:current,admin:managerPage}));
            localStorage.setItem(pushOwnerKey,owner);
          }
        });
        return;
      }
    }
    showNotificationWelcome(owner);
  }catch{ /* Leave the store usable if the browser cannot inspect push state. */ }
}

function showNotificationWelcome(owner){
  const dialog=document.createElement('dialog');
  dialog.id='push-welcome';
  dialog.dataset.owner=owner;
  dialog.dir='rtl';
  dialog.lang='ar-IQ';
  dialog.setAttribute('aria-labelledby','push-heading');
  dialog.setAttribute('aria-describedby','push-description');
  dialog.innerHTML=`
    <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
    <h2 id="push-heading">فعّل الإشعارات</h2>
    <p id="push-description">${managerPage?'حتى توصلك الطلبات الجديدة وطلبات إنشاء الحساب وتنبيهات الإدارة.':'حتى توصلك تحديثات طلباتك وأحدث العروض والمنتجات.'}</p>
    <p role="status">${Notification.permission==='denied'?pushBlockedHelp:''}</p>
    <button type="button" data-push="add">تفعيل الإشعارات</button>
    <button type="button" class="secondary">لاحقاً</button>`;
  function later(event){
    event.preventDefault();
    if(pushBusy)return;
    if(!pushPostponed())localStorage.setItem(pushChoiceKey,String(Date.now()+pushDelay));
    dialog.close();
  }
  dialog.querySelector('.secondary').onclick=later;
  dialog.oncancel=later;
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

window.addEventListener('storage',event=>{
  if(event.key===pushChoiceKey || event.key===pushOwnerKey)document.querySelector('#push-welcome')?.close();
});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && !pushBusy)void checkNotificationOnboarding();
});

document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-pilot],[data-push]');
  if(!button || pushBusy)return;
  const dialog=button.closest('#push-welcome');
  const input=button.dataset.pilot?document.getElementById('pilot-code'):null;
  const status=dialog?.querySelector('[role=status]')||document.getElementById(input?'pilot-status':'push-status');
  const owner=pushOwner();
  if(!owner || (dialog && owner!==dialog.dataset.owner)){
    status.textContent='افتح حسابك لتغيير إعدادات الإشعارات.';return;
  }
  const token=input?.value.trim();
  const op=button.dataset.pilot||button.dataset.push;
  if(input&&!token){status.textContent='أدخل رمز التجربة';return}
  if(!pushSupported()){
    status.textContent='هذا المتصفح لا يدعم إشعارات الخلفية';return;
  }
  async function api(op,subscription){
    if(owner!==pushOwner())throw Error();
    if(!input)return cloudResult(await cloud.push({op,subscription,admin:previewAsManager}));
    const r=await storeFetch(new URL('/api/meme-push',adamApiOrigin),{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({op,subscription})
    });
    if(!r.ok)throw Error();
    return r.json();
  }
  pushBusy=true;
  button.disabled=true;
  const later=dialog?.querySelector('.secondary');
  if(later)later.disabled=true;
  try {
    // Keep the native prompt in the click gesture, before any lock, fetch or worker lookup.
    if(op==='add' && Notification.permission!=='granted'){
      const permission=Notification.permission==='denied'?'denied':await Notification.requestPermission();
      if(permission!=='granted'){
        status.textContent=permission==='denied'?pushBlockedHelp:'لم يتم منح إذن الإشعارات';
        if(!input && permission==='denied' && localStorage.getItem(pushChoiceKey)!=='off'){
          localStorage.setItem(pushChoiceKey,'denied');
        }
        return;
      }
    }
    if(!input && op==='remove')localStorage.setItem(pushChoiceKey,'off');
    status.textContent='جارٍ تحديث الإشعارات…';
    await withPushLock(async()=>{
      let reg=await memeRegistration();
      if(op==='remove' && !reg)return;
      const {key}=await api('key');
      if(!reg){
        await navigator.serviceWorker.register('./push-sw.js');
        reg=await navigator.serviceWorker.ready;
      }
      const sub=await reg.pushManager.getSubscription();
      const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      if(sub && String(new Uint8Array(sub.options.applicationServerKey))!==String(bytes)){
        throw new Error(pushConflict);
      }
      if(op==='add'){
        const device=sub || await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
        try{
          await api('add',device);
        }catch(error){
          // A local subscription alone would suppress onboarding on the next launch.
          if(!sub)await device.unsubscribe();
          throw error;
        }
        if(!input){
          localStorage.setItem(pushOwnerKey,owner);
          localStorage.removeItem(pushChoiceKey);
        }
      }else{
        if(sub){await api('remove',sub);await sub.unsubscribe()}
        if(!input)localStorage.removeItem(pushOwnerKey);
      }
    });
    if(input){
      input.value='';
      status.textContent=op==='add'?'تم تسجيل هذا الجهاز للتجربة':'تم إيقاف التجربة';
    }else{
      status.textContent=op==='add'?'تم تفعيل الإشعارات على هذا الجهاز.':'تم إيقاف الإشعارات.';
      if(dialog){dialog.close();notify(status.textContent)}
    }
  }catch(error){
    if(error.message===pushConflict)status.textContent=pushConflict;
    else if(Notification.permission==='denied')status.textContent=pushBlockedHelp;
    else status.textContent=input?'تعذّر إكمال العملية. تحقق من الرمز والاتصال.':'تعذّر تحديث الإشعارات. تحقق من اتصال الخادم وحاول مجدداً.';
  }finally{
    pushBusy=false;
    button.disabled=false;
    if(later)later.disabled=false;
  }
});
