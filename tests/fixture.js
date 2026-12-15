async function testPushWelcome({q,check,wait,report,user,page}){
  const welcome=()=>q('#push-welcome[open]');
  const activate=()=>welcome().querySelector('[data-push=add]');
  async function settle(){
    for(let i=0;i<200&&pushBusy;i++)await wait(20);
    check(!pushBusy,'push timeout');
  }
  for(let i=0;i<100&&!welcome();i++)await wait(20);
  check(welcome()?.dir==='rtl'&&q('#push-heading').textContent==='فعّل الإشعارات','Arabic welcome');
  check(q('#push-description').textContent===(previewAsManager?'حتى توصلك الطلبات الجديدة وطلبات إنشاء الحساب وتنبيهات الإدارة.':'حتى توصلك تحديثات طلباتك وأحدث العروض والمنتجات.'),'audience copy');
  check(welcome().scrollWidth===welcome().clientWidth && activate().offsetHeight>=44,'mobile dialog width and tap target');
  const oldNow=Date.now;
  const start=oldNow();
  Date.now=()=>start;
  welcome().querySelector('.secondary').click();
  Date.now=()=>start+72*3600000-1;
  await checkNotificationOnboarding();
  check(!welcome(),'reminded too soon');
  Date.now=()=>start+72*3600000;
  await checkNotificationOnboarding();
  Date.now=oldNow;
  check(welcome(),'no reminder at three days');
  const requests=[];
  let permission='denied',prompts=0,sub=null,created=0,fail=false;
  Object.defineProperty(Notification,'permission',{configurable:true,get:()=>permission});
  Notification.requestPermission=async()=>{prompts++;return permission='granted'};
  PushManager.prototype.getSubscription=async()=>sub;
  PushManager.prototype.subscribe=async options=>{
    created++;
    return sub={endpoint:'https://fcm.googleapis.com/fcm/send/mock',options,unsubscribe:async()=>{sub=null;return true}};
  };
  const key=btoa('a'.repeat(65)).replaceAll('=','');
  cloud.push=async data=>{
    if(data.op==='unread')return {data:{count:0}};
    requests.push(data);
    if(fail&&data.op==='add')return {error:{message:'offline'}};
    return {data:data.op==='key'?{key}:{ok:true}};
  };
  activate().click();
  check(!prompts && !requests.length && welcome().textContent.includes('إعدادات الجهاز')&&inboxPage().includes('Chrome'),'blocked permission guidance');
  welcome().dispatchEvent(new Event('cancel',{cancelable:true}));
  await checkNotificationOnboarding();
  check(!welcome(),'blocked permission should not prompt repeatedly');
  permission='default';
  await checkNotificationOnboarding();
  check(welcome(),'permission reset');
  if(!previewAsManager){
    welcome().close();
    cloud.auth.getSession=async()=>({data:{session:null}});
    await loadCloud();
    await checkNotificationOnboarding();
    check(welcome() && !verifiedUser && q('#push-description').textContent.includes('العروض'),'guest launch');
  }
  fail=true;
  activate().click();
  check(prompts===1&&!requests.length,'permission must be synchronous and before key request');
  await settle();
  check(!sub && welcome() && created===1,'failed registration cleanup');
  fail=false;
  requests.length=0;
  activate().click();activate().click();
  await settle();
  check(!welcome() && sub && created===2 && prompts===1 && requests.map(r=>r.op).join()==='key,add' &&
    requests.every(r=>r.admin===previewAsManager),'retry, deduplication and role');
  await checkNotificationOnboarding();
  check(!welcome() && requests.length===2,'existing subscription');
  const previousOwner=localStorage.getItem(pushOwnerKey);
  localStorage.removeItem(pushOwnerKey);
  await checkNotificationOnboarding();
  check(!welcome() && requests.length===2,'subscription predating onboarding');
  localStorage.setItem(pushOwnerKey,previousOwner);
  if(!previewAsManager){
    cloud.auth.getSession=async()=>({data:{session:{user}}});
    await loadCloud();
    await checkNotificationOnboarding();
    check(!welcome() && requests.length===3 && requests[2].subscription===sub && requests[2].admin===false,'guest sign-in reuses endpoint');
  }
  page('notifications');
  q('#view [data-push=remove]').click();await settle();
  await checkNotificationOnboarding();
  check(!sub && !welcome() && requests.at(-1).op==='remove','explicit opt-out');
  q('#view [data-push=add]').click();await settle();
  check(sub && !pushPostponed(),'explicit re-enable');
  await detachDevice();
  check(!sub,'logout detach');
  const realBlocked=roleBlocked;
  roleBlocked=()=>true;
  await checkNotificationOnboarding();
  check(!welcome() && !inboxPage().includes('data-push='),'no device controls in preview');
  roleBlocked=realBlocked;
  localStorage.setItem(pushChoiceKey,'off');
  page(previewAsManager?'manage':'home');
  await report('PASS '+user.id+' onboarding, 72h reminder, blocked settings, gesture, retry, existing subscription, opt-out and logout');
}

(async()=>{
 const report=msg=>fetch('/result',{method:'POST',body:msg});
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 const q=s=>document.querySelector(s);
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const page=hash=>{history.replaceState({},'','#'+hash);render()};
 const upload=async(input,file)=>{
   const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
   for(let i=0;i<100&&(productPhotoRequests.get(input.form)?.busy||mediaDrafts.get(input.form)?.busy);i++)await wait(20);
 };
 try{
   const original={session:cloud.auth.getSession,rpc:cloud.rpc,from:cloud.from,push:cloud.push};
   const sample={products:[],categories:[],banners:[],settings:{name:'MEME'},reservations:[]};
   const user={id:previewAsManager?'admin':'customer',email:'sample@example.invalid'};
   cloud.auth.getSession=async()=>({data:{session:{user,access_token:'fixture'}}});
   cloud.storefront=async()=>({data:sample});
   cloud.rpc=async name=>({data:name==='is_store_admin'?previewAsManager:name==='lamsa_storefront'?sample:[]});
   cloud.from=table=>({select(){return this},eq(){return this},order(){return this},limit(){return {data:[]}},
     maybeSingle(){return {data:null}},single(){return {data:{revision:1,accounting:{entries:[],batches:[],campaigns:[]},catalog:sample,settings:sample.settings}}}});
   cloud.push=async()=>({data:{count:2}});
   await loadCloud();
   check(cloudReady&&verifiedUser.id===user.id&&state.profile.name===user.email,'role load '+view.textContent);
   check(q('#meme-unread')?.textContent.includes('2'),'unread count');
   if(previewAsManager){
     const originalFrom=cloud.from;
     let reads=0;
     accountingLoaded=false;
     cloud.from=table=>({select(fields){
       check(table==='lamsa_workspace' && fields==='revision,accounting','lazy ledger projection');
       return this;
     },eq(){return this},single(){reads++;return {data:{revision:1,accounting:{entries:[],batches:[],campaigns:[]}}}}});
     await ensureAccounting();await ensureAccounting();
     check(reads===1 && accountingLoaded,'accounting once on demand');
     cloud.from=originalFrom;
     await cachePublicStore([{id:'admin',name:'Private',price:1}]);
     check(!(await caches.has(previewCache)),'admin cannot populate storefront cache');
   }else{
     const card={id:'safe',name:'Public',image:'skin',stock:10,price:1,purchaseCost:999,customer:'secret',accountingOpening:{qty:5}};
     await cachePublicStore([card,{...card,id:'hidden',hidden:true},{...card,id:'deleted',deleted:true}]);
     const cache=await caches.open(previewCache);
     const stored=await (await cache.match(previewUrl)).json();
     check(stored.cards.length===1 && Object.keys(stored.cards[0]).sort().join()==='id,image,name,nameEn,price','strict public cache projection');
     cloudReady=false;
     history.replaceState({},'','#home');
     await showStorePreview(cloudGeneration);
     check(q('.catalog-preview .product-card') && !q('[data-add],[data-quick-add],#checkout'),'cached prices never permit checkout');
     cloudReady=true;render();
   }
   await report('PASS '+user.id+' private data isolation and startup gates');
   if(!previewAsManager){
     page('manage');check(!q('[data-catalog-delete]')&&!view.querySelector('[href="#manage/products"]'),'customer admin page denied');
   }
   await report('PASS '+user.id+' session bootstrap and unread badge');
   await testPushWelcome({q,check,wait,report,user,page});
   cloud.auth.getSession=original.session;cloud.rpc=original.rpc;cloud.from=original.from;cloud.push=original.push;
   state.profile=null;verifiedUser=null;accountReview=null;
   cloudReady=true;cloudRevision=1;
   if(!previewAsManager){
     check(!inboxPage().includes('send-notice'),'customer composer');
     products.push({id:'p',price:7,name:'Sample',image:'skin',stock:10});
     products[0].videos=[location.origin+'/api/meme/videos/'+crypto.randomUUID()+'.webm'];
     check(haAnswer('اريد Sample تحت ١٠',false).links[0]?.path==='product/p','Arabic budget');
     check(haAnswer('compare sample',false).links[0]?.text.includes('7 IQD'),'comparison');
     check(!JSON.stringify(haAnswer('profit report',true)).includes('Net profit'),'role isolation');
     check(haAnswer('my orders',false).links[0]?.path==='login','private orders require login');
     await report('PASS customer Arabic budget, product comparison, private report and order restrictions');
     page('product/p');
     check(q('[data-play-video] img')&&!q('#product-photos video'),'customer poster');
     banners.push({title:'First',image:'eyes',gallery:['skin'],route:'shop/a',copy:'Go'});
     page('home');q('[data-slide="1"]').click();
     check(q('[data-strip] .hero:not([hidden]) img').src.endsWith('skin.webp'),'customer banner switch');
     loadCloud=async()=>render();
     refreshCloudOrders=async()=>{};
     for(const guest of [true,false]){
       state.cart=[{id:'p',qty:1,shade:''}];state.profile=guest?null:{name:'Buyer'};
       accountReview=guest?null:{status:'approved'};
       checkoutDraft={name:'Sample',address:'Street',province:'بغداد',phone:'07701234567',token:'abc'};
       state.orders=[{id:'77',status:'pending',total:7,items:[],province:'بغداد'}];
       page('review');
       let name;
       cloud.rpc=async key=>{name=key;return {error:{message:'test failure'}}};
       q('#confirm-order').requestSubmit();await wait(30);
       check(notice.textContent.includes('test failure')&&state.cart.length,'checkout error');
       cloud.rpc=async()=>({data:'77'});
       q('#confirm-order').requestSubmit();await wait(80);
       check(name===(guest?'lamsa_guest_checkout':'lamsa_checkout')&&!state.cart.length&&view.textContent.includes('77')&&q('nav').hidden,'checkout '+guest+' '+view.textContent);
     }
     await report('PASS customer composer hidden, guest and signed-in checkout errors and successful order numbers');
     let requested=0;
     cloud.push=async body=>{if(body.op==='requestCancellation'&&body.order==='77')requested++;return {data:{ok:true}}};
     page('order/77');
     window.confirm=()=>false;q('[data-request-cancel]').click();check(!requested,'cancel declined');
     window.confirm=()=>true;q('[data-request-cancel]').click();await wait(20);
     check(requested===1&&q('[data-request-cancel]').disabled&&state.orders[0].status==='pending','cancellation request');
     await report('PASS customer cancellation request requires confirmation and preserves status');
     await report('DONE');return;
   }
   state.profile={name:'Admin'};
   categories.push(['a','قسم'],['b','قسم ثاني']);
   products.push({id:'p',name:'Sample',image:'lips',category:'a',gallery:['eyes','skin'],stock:12,purchaseCost:4,price:10});
   const historyLine={id:'p',name:'Old name',price:7,qty:2};
   state.orders=[{id:'77',province:'Baghdad',name:'Layla',phone:'07701234567',status:'pending',total:14,items:[historyLine]}];
   let stored,fail=false,calls=0;
   saveWorkspace=async({catalog})=>{
     calls++;
     if(fail){fail=false;throw Error('mock failure')}
     stored=structuredClone(catalog);return structuredClone(stored);
   };
   const canvas=document.createElement('canvas');canvas.width=canvas.height=100;
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,100,100);ctx.fillStyle='red';ctx.fillRect(30,15,40,70);
   const file=new File([await new Promise(r=>canvas.toBlob(r))],'photo.png',{type:'image/png'});
   const editor=()=>q('#view form[data-content]');
   const saveEditor=async()=>{const before=calls;await saveCatalogItem(editor(),new FormData(editor()));check(calls===before+1,'save failed '+notice.textContent)};
   page('manage/products:p');
   await upload(q('[data-add=photos]'),file);
   await saveEditor();
   const added=stored.products[0].gallery[2];
   check(added.startsWith('data:image/')&&stored.products[0].gallery.slice(0,2).join()==='eyes,skin','append');
   page('manage/products:p');
   check(q('[data-list=photos]').children.length===4,'reopen');
   ctx.fillStyle='blue';ctx.fillRect(30,15,40,70);
   const blue=new File([await new Promise(r=>canvas.toBlob(r))],'blue.png',{type:'image/png'});
   await upload(q('[data-row="1"] input[type=file]'),blue);
   await saveEditor();
   const changed=stored.products[0];
   check(changed.gallery[0]!==added&&changed.gallery[0]!=='eyes'&&changed.gallery[1]==='skin'&&changed.gallery[2]===added&&changed.image==='lips','individual replace');
   await saveEditor();
   check(JSON.stringify(stored.products[0].gallery)===JSON.stringify(changed.gallery),'unchanged reopen');
   q('[data-row="2"] [data-act=main]').click();
   q('[data-row="1"] [data-act=down]').click();
   q('[data-row="1"] [data-act=remove]').click();
   await saveEditor();
   check(stored.products[0].image==='skin'&&stored.products[0].gallery.join()===['lips',added].join(),'reorder/remove');
   await report('PASS saved and reopened gallery, append, replace, main, reorder, delete');
   const stream=canvas.captureStream(12),rec=new MediaRecorder(stream,{mimeType:'video/webm'});
   const chunks=[];rec.ondataavailable=e=>chunks.push(e.data);
   rec.start();for(let i=0;i<8;i++){ctx.fillRect(i,1,1,1);await wait(50)}
   const done=new Promise(r=>rec.onstop=r);rec.stop();await done;
   const clip=new File(chunks,'demo.webm',{type:'video/webm'});
   check(clip.size>100,'recording');
   const url=location.origin+'/api/meme/videos/'+crypto.randomUUID()+'.webm';
   cloud.uploadVideo=async f=>{check(f.size===clip.size,'video size');return {data:{url}}};
   await upload(q('[data-add=videos]'),clip);await saveEditor();
   check(stored.products[0].videos[0]===url,'stored video');
   const other=location.origin+'/api/meme/videos/'+crypto.randomUUID()+'.webm';
   cloud.uploadVideo=async()=>({data:{url:other}});
   await upload(q('[data-add=videos]'),clip);
   q('[data-list=videos] [data-act=down]').click();
   await saveEditor();
   check(stored.products[0].videos.join()===[other,url].join(),'multiple video order');
   q('[data-list=videos] [data-act=remove]').click();
   await saveEditor();
   check(stored.products[0].videos.join()===url,'individual video removal');
   page('product/p');
   check(!q('#product-photos video')&&q('[data-play-video] img'),'lazy poster');
   const setter=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'src');
   Object.defineProperty(HTMLMediaElement.prototype,'src',{...setter,set(value){check(value===url,'play url');setter.set.call(this,URL.createObjectURL(clip))}});
   q('[data-play-video]').click();
   const player=q('#product-photos video');
   for(let i=0;i<100&&!player.currentTime;i++)await wait(25);
   check(player.currentTime>0,'video playback '+[player.readyState,player.paused,player.error?.message,clip.size]);
   page('manage/products:p');
   const secondUrl=location.origin+'/api/meme/videos/'+crypto.randomUUID()+'.webm';
   cloud.uploadVideo=async()=>({data:{url:secondUrl}});
   await upload(q('[data-list=videos] input'),clip);
   await saveEditor();
   check(stored.products[0].videos[0]===secondUrl,'replacement video');
   cloud.uploadVideo=async()=>({data:{url}});
   await upload(q('[data-add=videos]'),clip);
   q('[data-list=videos] [data-row="1"] [data-act=up]').click();
   await saveEditor();
   check(stored.products[0].videos.join()===[url,secondUrl].join(),'video reorder');
   q('[data-list=videos] [data-act=remove]').click();await saveEditor();
   q('[data-list=videos] [data-act=remove]').click();await saveEditor();
   check(!stored.products[0].videos.length,'video deletion');
   await report('PASS Chrome WebM recording, mocked upload, cover, click-to-play with advancing time, replacement and removal');
   banners.push({title:'Top',copy:'Shop',image:'lips',route:'shop/a'},{title:'Other',copy:'Shop',image:'eyes',route:'shop/b'});
   page('manage/banners:0');
   editor().elements.placement.value='sections';
   await upload(q('[data-add=photos]'),file);await saveEditor();await wait(80);
   check(bannerStrip('sections').includes('Top')&&bannerStrip('sections').includes(added.slice(0,14)),'banner add');
   await moveCatalogItem('banners/0/1');check(banners[1].title==='Top','banner move');
   page('manage/banners:1');editor().elements.hidden.checked=true;await saveEditor();await wait(80);
   check(!bannerStrip('sections'),'banner visibility');
   window.confirm=()=>true;
   await deleteCatalogItem('banners','1');check(banners.length===1,'delete banner');
   await report('PASS banner images, placement, reordering, visibility and deletion');
   await more({page,q,check,report,wait,file,upload,editor,saveEditor,failOnce:()=>fail=true});
 }catch(err){await report('FAIL '+err.stack+' '+notice.textContent)}
})();
async function more({page,q,check,report,wait,file,upload,editor,saveEditor,failOnce}){
 const inline=await new Promise(resolve=>{
   const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(file);
 });
 const uploads=new Map(),originalFetch=storeFetch;
 cloud.uploadPhoto=async blob=>{
   const url=location.origin+'/storage/v1/object/public/lamsa-catalog/'+crypto.randomUUID()+'.'+blob.type.split('/')[1];
   uploads.set(url,blob);
   return {data:{url}};
 };
 const source={categories:[],products:[{image:inline,gallery:['skin',inline]}],banners:[{image:'eyes',gallery:[inline]}]};
 storeFetch=async url=>new Response(uploads.get(url));
 const migrated=await uploadCatalogImages(source,{migrate:true});
 const item=migrated.products[0];
 check(uploads.size===2 && item.image===migrated.banners[0].gallery[0] && item.gallery[0]==='skin' &&
   source.products[0].image===inline && uploads.get(item.thumbnail).type==='image/webp','verified thumbnail and deduplication');
 check(productThumbnail(item,'').includes(item.thumbnail) && productThumbnail(item,'').includes('loading="lazy"'),'lazy thumbnail');
 storeFetch=async()=>new Response('corrupt');
 let rejected=false;
 try{await uploadCatalogImages(source,{migrate:true})}catch{rejected=true}
 storeFetch=originalFetch;
 check(rejected && source.products[0].image===inline,'corruption aborts migration');
 await report('PASS WebP thumbnail, lazy loading, upload deduplication, verified readback and corruption rejection');
 const order=orderContent('77');
 check(order.includes('tel:07701234567')&&decodeURIComponent(order).includes('Layla about order 77')&&order.includes('wa.me/9647701234567'),'order contacts');
 reviewAccounts=[{account:{user_id:'u',phone:'07701234567',full_name:'Layla',username:'<b>',status:'pending'}}];
 check(accountManagement().includes('&lt;b&gt;')&&accountManagement().includes('wa.me/'),'account contacts');
 page('manage');
 check(view.textContent.includes('1 حساب معلّق')&&view.textContent.includes('1 طلب جديد'),'counts');
 await report('PASS order and account manual contacts, escaping and counters');
 page('manage/products:p');
 await upload(q('[data-camera-image]'),file);
 check(q('[data-photo-preview-image]').src.startsWith('data:')&&q('[data-photo-preview-status]').textContent.includes('تمت إزالة'),'automatic background removal');
 q('[data-photo-original]').click();
 check(editor().elements.image.files[0].name==='photo.png','original photo');
 await saveEditor();
 check(products[0].gallery.length===2,'primary replacement');
 await report('PASS simulated camera input, real canvas background removal, original selection and save');
 verifiedUser={id:'admin'};reviewAccounts=[];cloud.rpc=async name=>({data:name==='is_store_admin'?true:[]});
 cloud.auth.getSession=async()=>({data:{session:{access_token:'sample',user:verifiedUser}}});
 const ledger=[{kind:'sale',day:localDay(),product:'p',name:'Sample',qty:2,revenue:20,cost:8},{kind:'expense',day:localDay(),expense:4}];
 operations.entries=ledger;
 for(const period of ['daily','weekly','monthly',localDay()+' to '+localDay()]){
   const lines=haAnswer(period+' report',true).lines.join(' ');
   check(lines.includes('Net profit 8 IQD')&&lines.includes('Sample × 2'),'report '+lines);
 }
 check(haAnswer('افتح الاقسام',true).links[0]?.path==='manage/categories','navigate');
 const rows=[{...state.orders[0],created_at:localDay()+'T09:00:00Z'}];
 check(haOrders('orders today pending baghdad layla between 10 and 20',rows,true).length===1,'order query');
 check(!haOrders('orders shipped baghdad',rows,true).length,'order status');
 check(!haOrders('orders from 2020-01-01 to 2020-01-05',rows,true).length,'date filter');
 await report('PASS ledger profit, best sellers, daily, weekly, monthly and custom dates, order filters, navigation');
 const realFetch=window.fetch;
 window.fetch=async(url,...args)=>String(url).endsWith('/api/meme/assistant')?Response.json({name:'AI sample',price:999,stock:7,purchaseCost:300}):realFetch(url,...args);
 for(const type of ['new','quick']){
   page('manage/products:'+type);
   editor().elements.category.value='b';
   await upload(editor().elements.image,file);
   q('[data-ha-product]').click();q('.ha-assistant textarea').value='sample';
   await q('[data-ha-send]').onclick();
   const submit=q('[data-ha-results] button');
   check(submit,'preview '+q('[data-ha-status]').textContent);
   const count=products.length;
   const price=q('[data-ha-field=price]');price.value='';
   await submit.onclick();
   check(!submit.disabled && products.length===count && q('dialog.ha-assistant').open,'validation');
   price.value='999';failOnce();
   await submit.onclick();
   check(products.length===count&&!submit.disabled&&!q('[data-ha-results] a'),'failed save');
   await Promise.all([submit.onclick(),submit.onclick()]);
   check(products.length===count+1&&products.at(-1).image.startsWith('data:')&&q('[data-ha-results] a')?.href.endsWith(products.at(-1).id),'AI retry '+q('[data-ha-status]').textContent);
   q('dialog.ha-assistant').close();await wait(80);
 }
 await report('PASS full and quick AI preview validation, failed save, double-click retry, image and product link');
 page('manage');
 q('#menu-main ul li button').click();
 const picker=q('[data-ha-photo] input');
 const transfer=new DataTransfer();transfer.items.add(file);picker.files=transfer.files;
 await q('[data-ha-send]').onclick();
 check(q('[data-ha-field=name]')?.value==='AI sample','image-only '+q('[data-ha-status]').textContent);
 q('[data-ha-field=category]').value='b';
 await q('[data-ha-results] button').onclick();
 check(q('[data-ha-results] a')&&products.at(-1).category==='b','detached save '+q('[data-ha-status]').textContent);
 q('dialog.ha-assistant').close();await wait(80);
 await report('PASS dashboard image-only editable draft and direct save');
 let broadcasts=0;
 cloud.push=async data=>{if(data.op==='send'){broadcasts++;return {data:{accepted:2,total:3}}}return {data:[]}};
 cloud.from=()=>({select(){return this},order(){return this},limit(){return {data:[]}}});
 page('notifications');
 const form=q('#send-notice');form.elements.title.value='Example';form.elements.body.value='Hello';
 form.requestSubmit();await wait(20);
 check(q('[data-confirm]').textContent.includes('Hello')&&!broadcasts,'preview');
 window.confirm=()=>false;form.requestSubmit();await wait(20);check(!broadcasts,'cancel');
 window.confirm=()=>true;form.requestSubmit();await wait(50);
 check(broadcasts===1&&q('[data-send-result]').textContent.includes('2 من 3'),'confirmation');
 await report('PASS preview, cancellation, explicit confirmation and accepted-device count');
 let legacy=0;
 cloud.push=async()=>({error:{status:404}});
 cloud.from=()=>({insert:async()=>{legacy++;return {data:true}},select(){return this},order(){return this},limit(){return {data:[]}}});
 const fallback=q('#send-notice');
 fallback.elements.title.value='In app';fallback.elements.body.value='Test';
 fallback.requestSubmit();await wait(25);fallback.requestSubmit();await wait(60);
 check(legacy===1&&q('[data-send-result]').textContent.includes('داخل التطبيق فقط'),'legacy in app');
 await report('PASS in-app fallback only when push endpoint is missing');
 page('manage/categories:b');
 editor().elements.namedItem('name').value='Renamed';
 await saveEditor();await wait(70);
 check(categories[1][1]==='Renamed','category edit');
 const pending=deleteCatalogItem('categories','a');
 const modal=q('dialog[open]');
 modal.querySelector('select').value='b';modal.close('ok');await pending;
 check(products[0].category==='b'&&categories.length===1,'category transfer');
 await deleteCatalogItem('products','p');
 check(products[0].deleted&&orderContent('77').includes('Old name')&&state.orders[0].items[0].price===7,'history');
 await report('PASS transfer, soft delete and historical order snapshot');
 localStorage.setItem('meme-site-role','customer');
 location.href='/index.html?launch=1#home';
}
