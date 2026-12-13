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
  const result=await cloud.push({op:'unread',admin:previewAsManager});
  if(route().path!=='notifications')showUnread(result.data?.count||0);
}
async function detachDevice(){
  try{
    const reg=await navigator.serviceWorker?.getRegistration('./');
    if(!reg?.active?.scriptURL.endsWith('/push-sw.js'))return;
    const sub=await reg.pushManager.getSubscription();
    if(sub){
      await cloud.push({op:'remove',subscription:sub,admin:previewAsManager});
      await sub.unsubscribe();
    }
  }catch{ /* Logout must still invalidate the server session. */ }
}
async function loadInbox() {
  inbox = state.profile ? cloudResult(await cloud.from('lamsa_notifications').select('title,body,created_at')
    .order('created_at',{ascending:false}).limit(50)) : [];
  pushError='';
  try{
    const notes=cloudResult(await cloud.push({op:'inbox',admin:previewAsManager,markRead:route().path==='notifications'}));
    if(route().path==='notifications')showUnread(0);
    inbox=[...notes,...inbox].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,100);
  }catch{pushError='تعذّر تحديث إشعارات الخلفية.'}
}
function inboxPage() {
  const composer = previewAsManager && state.profile ? `<form class="panel" id="send-notice"><h2>إرسال إشعار للمستخدمين</h2>
    <label>عنوان الإشعار<input name="title" maxlength="100" required></label>
    <label>نص الإشعار<textarea name="body" maxlength="500" required></textarea></label>
    <button>معاينة</button><div data-confirm></div><p role="status" data-send-result>${escape(sendResult)}</p></form>` : '';
  const controls='<div class="panel"><div class="chips"><button data-push="add">تفعيل إشعارات هذا الجهاز</button><button class="secondary" data-push="remove">إيقاف الإشعارات</button></div><p role="status" id="push-status">'+escape(pushError)+'</p></div>';
  const pilot = new URLSearchParams(location.search).has('push-test')
    ? '<div class="panel"><input type="password" id="pilot-code" placeholder="رمز تجربة ميمي" autocomplete="off"><button data-pilot="add">تفعيل إشعارات التجربة</button><button data-pilot="remove">إيقاف التجربة</button><p id="pilot-status" role="status"></p></div>' : '';
  return '<h1>الإشعارات</h1>' + (pilot||controls) + composer + (inbox.map(note =>
    '<article class="panel"><h2>' + escape(note.title) + '</h2><p>' + escape(note.body) + '</p><time>' +
    escape(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baghdad'}).format(new Date(note.created_at))) +
    '</time>'+((previewAsManager?note.route==='#audit'||/^#(order|manage-accounts)\/[\w-]+$/.test(note.route):note.route==='#account'||/^#order\/[\w-]+$/.test(note.route))?'<p><a class="button" href="'+escape(note.route)+'">عرض التفاصيل</a></p>':'')+'</article>').join('') || '<p>ماكو إشعارات حالياً.</p>');
}
async function sendStoreNotice(data,form){
  const title=data.get('title').trim(),body=data.get('body').trim();
  const result=form.querySelector('[data-send-result]');
  const preview=form.querySelector('[data-confirm]');
  if(!title||!body){result.textContent='أكمل العنوان والنص.';return}
  const payload=JSON.stringify([title,body]);
  if(form.dataset.preview!==payload){
    form.dataset.preview=payload;
    form.dataset.request=crypto.randomUUID();
    preview.innerHTML='<article class="panel"><strong>'+escape(title)+'</strong><p>'+escape(body)+'</p></article>';
    form.querySelector('button').textContent='إرسال الإشعار';
    result.textContent='راجع المعاينة ثم أكّد الإرسال.';
    form.oninput=()=>{delete form.dataset.preview;preview.replaceChildren();form.querySelector('button').textContent='معاينة';result.textContent=''};
    return;
  }
  if(!confirm('تأكيد إرسال الإشعار للأجهزة المشتركة؟'))return;
  result.textContent='جارٍ الإرسال…';
  form.elements.title.readOnly=form.elements.body.readOnly=true;
  try{
    const reply=await cloud.push({op:'send',title,body,id:form.dataset.request});
    if(reply.error?.status===404){
      if(!verifiedUser||(await verifyRole())?.id!==verifiedUser.id)throw Error('سجّل الدخول مجدداً.');
      cloudResult(await cloud.from('lamsa_notifications').insert({title,body}));
      sendResult='تم الحفظ داخل التطبيق فقط. خدمة الإشعارات غير منشورة. لم يتم الإرسال لأي جهاز.';
    }else{
      const response=cloudResult(reply);
      sendResult='تم الحفظ. قبلت خدمة الإشعارات الإرسال إلى '+response.accepted+' من '+response.total+' جهاز.';
    }
    await loadInbox().catch(()=>{sendResult+=' تعذّر تحديث القائمة.'});
    if(form.isConnected)render();
  }catch(error){result.textContent=error.message;form.elements.title.readOnly=form.elements.body.readOnly=false}
}

document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-pilot],[data-push]');
  if(!button)return;
  const status=document.getElementById('pilot-status')||document.getElementById('push-status');
  const input=document.getElementById('pilot-code');
  const token=input?.value.trim();
  const op=button.dataset.pilot||button.dataset.push;
  if(input&&!token){status.textContent='أدخل رمز التجربة';return}
  if(!window.isSecureContext || !('serviceWorker' in navigator) || !window.PushManager || !window.Notification){
    status.textContent='هذا المتصفح لا يدعم إشعارات الخلفية';return;
  }
  async function api(op,subscription){
    if(!input)return cloudResult(await cloud.push({op,subscription,admin:previewAsManager}));
    const r=await storeFetch(new URL('/api/meme-push',adamApiOrigin),{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({op,subscription})
    });
    if(!r.ok)throw Error();
    return r.json();
  }
  button.disabled=true;
  try {
    if(op==='add' && await Notification.requestPermission()!=='granted'){
      status.textContent='لم يتم منح إذن الإشعارات';return;
    }
    const {key}=await api('key');
    await navigator.serviceWorker.register('./push-sw.js');
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    if(sub && String(new Uint8Array(sub.options.applicationServerKey))!==String(bytes)){
      status.textContent='يوجد اشتراك آخر على هذا الجهاز';return;
    }
    if(op==='add'){
      sub ||= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
      await api('add',sub);
      status.textContent='تم تسجيل هذا الجهاز للتجربة';
    }else{
      if(sub){await api('remove',sub);await sub.unsubscribe()}
      status.textContent='تم إيقاف التجربة';
    }
    if(input)input.value='';
    else status.textContent=op==='add'?'تم تفعيل الإشعارات على هذا الجهاز.':'تم إيقاف الإشعارات.';
  }catch{status.textContent=input?'تعذّر إكمال العملية. تحقق من الرمز والاتصال.':'تعذّر تفعيل الخدمة. تحقق من إذن الإشعارات واتصال الخادم.'}
  finally{button.disabled=false}
});
