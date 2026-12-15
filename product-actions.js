// Only loaded in admin mode. Selection is scoped to the current rendered list.
function productBulkActions(){
  // Compact bar: the actions for selected products appear only once something is selected.
  return `<section class="panel product-bulk" data-picked="false" aria-label="إدارة المنتجات المحددة">
    <div class="bulk-row"><label><input type="checkbox" data-pick-all> تحديد الكل</label>
    <span data-picked-count role="status">المحدد 0</span>
    <button type="button" class="bulk-danger" data-bulk="all">حذف الكل</button></div>
    <div class="bulk-row bulk-picked"><button type="button" data-bulk="photos" disabled>استوديو الصور</button>
    <button type="button" class="secondary" data-bulk="remove" disabled>حذف المحدد</button>
    <button type="button" class="secondary" data-bulk="clear" disabled>إلغاء التحديد</button></div>
    <small class="bulk-picked">التحديد يشمل نتائج البحث الظاهرة فقط. تغيير الفلاتر يلغي التحديد.</small>
  </section>`;
}

function productDialog(title,body){
  const d=document.createElement('dialog');
  d.className='product-dialog';
  d.innerHTML='<div class="row"><h2>'+title+'</h2><button type="button" class="secondary" data-dismiss>إغلاق</button></div>'+body+
    '<p data-message role="status"></p>';
  const close=()=>{if(!d.dataset.busy)d.close()};
  d.querySelector('[data-dismiss]').onclick=close;
  d.oncancel=e=>{if(d.dataset.busy)e.preventDefault()};
  window.addEventListener('hashchange',close);
  window.addEventListener('pagehide',close);
  d.addEventListener('close',()=>{
    window.removeEventListener('hashchange',close);
    window.removeEventListener('pagehide',close);
    d.remove();
  },{once:true});
  document.body.append(d);
  d.showModal();
  return d;
}

async function openProductCamera(form){
  const native=form.querySelector('[data-camera-image]');
  if(!navigator.mediaDevices?.getUserMedia){native.click();return}
  const d=productDialog('التقاط صورة المنتج',`
    <video playsinline autoplay muted></video><canvas hidden></canvas>
    <div class="chips">
    <button type="button" data-shot disabled>التقاط صورة</button>
    <button type="button" data-use hidden>استخدام الصورة</button>
    <button type="button" class="secondary" data-again hidden>إعادة التصوير</button>
    <button type="button" class="secondary" data-native>كاميرا الجهاز أو ملف</button>
    </div>`);
  const find=s=>d.querySelector(s),video=find('video'),canvas=find('canvas'),msg=find('[data-message]');
  let stream;
  function stop(){stream?.getTracks().forEach(t=>t.stop());video.srcObject=null}
  d.addEventListener('close',stop);
  find('[data-native]').onclick=()=>{stop();d.close();native.click()};
  async function start(){
    find('[data-again]').hidden=find('[data-use]').hidden=canvas.hidden=true;
    find('[data-shot]').hidden=video.hidden=false;
    find('[data-shot]').disabled=true;
    msg.textContent='انتظر فتح الكاميرا…';
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1600},height:{ideal:1200}},audio:false});
      if(!d.open||!form.isConnected){stop();return}
      video.srcObject=stream;
      await video.play();
      find('[data-shot]').disabled=false;
      msg.textContent='خلّي المنتج بوسط الصورة، ويفضّل على خلفية سادة.';
    }catch{
      stop();video.hidden=find('[data-shot]').hidden=true;
      find('[data-again]').hidden=false;
      msg.textContent='تعذّر فتح الكاميرا. اسمح باستخدامها أو اختَر صورة من جهازك.';
    }
  }
  find('[data-again]').onclick=start;
  find('[data-shot]').onclick=()=>{
    if(!video.videoWidth||!video.videoHeight)return;
    canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    canvas.getContext('2d').drawImage(video,0,0);
    stop();video.hidden=find('[data-shot]').hidden=true;
    canvas.hidden=find('[data-again]').hidden=find('[data-use]').hidden=false;
    msg.textContent='راجع الصورة قبل استخدامها.';
  };
  find('[data-use]').onclick=async()=>{
    const use=find('[data-use]'),again=find('[data-again]');
    use.disabled=again.disabled=true;
    try{
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.96));
      if(!d.open||!form.isConnected)return;
      if(!blob)throw Error();
      const transfer=new DataTransfer();
      transfer.items.add(new File([blob],'product.jpg',{type:blob.type}));
      form.elements.image.files=transfer.files;
      d.close();await previewProductPhoto(form);
    }catch{msg.textContent='تعذّر تجهيز الصورة. حاول مرة ثانية.'}
    finally{use.disabled=again.disabled=false}
  };
  await start();
}

(()=>{
  const boxes=()=>[...document.querySelectorAll('#admin-list [data-pick-product]')];
  const active=()=>products.filter(p=>!p.deleted);
  function sync(){
    const bar=document.querySelector('.product-bulk');
    if(!bar)return;
    const items=boxes(),n=items.filter(x=>x.checked).length;
    const all=bar.querySelector('[data-pick-all]');
    all.indeterminate=n>0&&n<items.length;
    all.checked=!!n&&n===items.length;
    all.disabled=!items.length;
    bar.querySelector('[data-picked-count]').textContent='المحدد '+n+' من '+items.length;
    bar.dataset.picked=String(n>0);
    for(const b of bar.querySelectorAll('[data-bulk]')){
      const global=b.dataset.bulk==='all';
      b.disabled=global?!items.length||items.length!==active().length:!n;
      if(global)b.hidden=items.length!==active().length;
    }
  }
  document.addEventListener('change',e=>{
    if(e.target.matches('[data-pick-all]'))for(const x of boxes())x.checked=e.target.checked;
    if(e.target.matches('[data-pick-all],[data-pick-product]'))sync();
  });
  document.addEventListener('input',e=>{
    if(e.target.closest('.admin-filters'))sync();
  });
  const root=document.getElementById('view');
  new MutationObserver(sync).observe(root,{childList:true});
  document.addEventListener('click',e=>{
    const single=e.target.closest('[data-one-studio]');
    if(single && cloudReady && previewAsManager && verifiedUser){
      const row=active().find(p=>String(p.id)===single.dataset.oneStudio);
      if(row)reviewPhotos([row]);
      return;
    }
    const button=e.target.closest('.product-bulk [data-bulk]');
    if(!button||!cloudReady||!previewAsManager||!verifiedUser||button.disabled)return;
    const action=button.dataset.bulk;
    if(action==='clear'){for(const x of boxes())x.checked=false;sync();return}
    const ids=new Set(boxes().filter(x=>action==='all'||x.checked).map(x=>x.dataset.pickProduct));
    const rows=active().filter(p=>ids.has(String(p.id)));
    if(!rows.length||rows.length!==ids.size||action==='all'&&rows.length!==active().length)return;
    if(action==='photos')reviewPhotos(rows);
    else if(['all','remove'].includes(action))remove(rows);
  });

  function bindSave(d,makeChanges){
    const rev=cloudRevision,uid=verifiedUser.id,save=d.querySelector('[data-save]');
    const msg=d.querySelector('[data-message]');
    save.onclick=async()=>{
      if(save.disabled||d.dataset.busy)return;
      d.dataset.busy='1';
      const controls=[...d.querySelectorAll('button,input')].filter(x=>!x.disabled);
      controls.forEach(x=>x.disabled=true);
      try{
        if(!cloudReady||!previewAsManager||verifiedUser?.id!==uid||(await verifyRole())?.id!==uid)
          throw Error('سجّل الدخول كأدمن من جديد.');
        if(cloudRevision!==rev||!d.open)throw Error('تغيّرت البيانات. أغلق النافذة وحدّث الصفحة.');
        const next=makeChanges();
        msg.textContent='جاري الحفظ…';
        await persistCatalog('products',next);
        d.close();render();notify('تم حفظ التغييرات.');
      }catch(err){
        msg.textContent=err.message||'تعذّر الحفظ.';
        controls.forEach(x=>x.disabled=false);
      }finally{delete d.dataset.busy}
    };
  }
  function remove(rows){
    const all=rows.length===active().length;
    const d=productDialog(all?'حذف كل المنتجات؟':'حذف المنتجات المحددة؟',
      '<p>سيُحذف '+rows.length+' من قائمة المنتجات. تبقى تفاصيل الطلبات السابقة محفوظة.</p>'+
      '<ul>'+rows.slice(0,5).map(p=>'<li>'+escape(p.name)+'</li>').join('')+'</ul>'+
      (rows.length>5?'<p>و '+(rows.length-5)+' منتجات أخرى</p>':'')+
      (all?'<label>للتأكيد اكتب عدد المنتجات ('+rows.length+')<input inputmode="numeric" autocomplete="off"></label>':'')+
      '<button class="bulk-danger" data-save type="button">تأكيد الحذف</button>');
    if(all){
      const field=d.querySelector('input'),save=d.querySelector('[data-save]');
      save.disabled=true;
      field.oninput=()=>{save.disabled=field.value.trim().replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632)!==String(rows.length)};
    }
    const selected=new Set(rows);
    bindSave(d,()=>products.map(p=>selected.has(p)?{...p,deleted:true,hidden:true}:p));
  }

  async function reviewPhotos(rows){
    const d=productDialog('استوديو صور المنتجات',`
      <p>لإزالة الإيد والزوائد اضغط «معاينات بالذكاء» تحت الصورة. اختر النتائج اللي تريد تحفظها.</p>
      <div class="bulk-footer"><span role="status" data-progress></span>
      <button type="button" data-save disabled>حفظ الصور</button></div><div data-results></div>`);
    const save=d.querySelector('[data-save]'),status=d.querySelector('[data-progress]');
    const tasks=[],edits=new Map();
    let finished=false;
    for(const p of rows){
      for(const src of new Set([p.image,p.detail,...(p.gallery||[])].filter(Boolean)))tasks.push({p,src});
    }
    function selected(){return [...edits.values()].filter(e=>e.box.checked)}
    function refresh(){
      const n=selected().length;
      save.disabled=!n||!finished;
      save.textContent='حفظ الصور ('+n+')';
      if(finished){status.textContent='جاهزة '+edits.size+' من '+tasks.length;if(n)d.querySelector('[data-message]').textContent=''}
    }
    bindSave(d,()=>{
      const changes=new Map();
      for(const {p,src,result} of selected()){
        const item=changes.get(p)||{...p};
        if(item.image===src){item.image=result;delete item.thumbnail}
        if(item.detail===src)item.detail=result;
        if(item.gallery)item.gallery=item.gallery.map(s=>s===src?result:s);
        changes.set(p,item);
      }
      if(!changes.size)throw Error('حدّد الصور المطلوبة.');
      return products.map(p=>changes.get(p)||p);
    });
    let done=0;
    for(const {p,src} of tasks){
      if(!d.open)return;
      status.textContent='معالجة '+(++done)+' من '+tasks.length;
      const block=document.createElement('section');
      block.className='bulk-result';
      const name=document.createElement('strong');name.textContent=p.name;
      block.append(name);d.querySelector('[data-results]').append(block);
      if(inlinePhoto.test(src)||isStoreMedia(src)){
        const label=document.createElement('label'),box=document.createElement('input');
        box.type='checkbox';box.disabled=true;
        label.append(box,' اعتماد الصورة');block.append(label);
        const pair=document.createElement('div');pair.className='bulk-pair';
        const before=new Image();before.src=src;before.loading='lazy';before.alt='قبل';
        const left=document.createElement('figure'),right=document.createElement('figure');
        left.append(before,'قبل');pair.append(left,right);block.append(pair);
        const choose=(result,fromAI)=>{
          const after=new Image();after.alt='بعد';after.src=result;after.loading='lazy';
          right.replaceChildren(after,fromAI?'اختيارك':'عزل محلي');
          box.disabled=false;box.checked=true;
          edits.set(box,{box,p,src,result});refresh();
        };
        const studio=document.createElement('button');
        studio.type='button';studio.dataset.openStudio='';studio.className='secondary';
        studio.textContent='معاينات بالذكاء';
        studio.onclick=()=>openStudio(src,result=>choose(result,true));
        block.append(studio);
        try{
          const {src:result,backgroundRemoved}=await readCatalogImage(await studioSource(src),true,true,true);
          if(!edits.has(box)){
            if(backgroundRemoved)choose(result,false);
            else right.textContent='جرّب الاستوديو لعزل المنتج.';
          }
        }catch{if(!edits.has(box))right.textContent='تعذّر فتح الصورة. بقي الأصل.'}
      }else{
        const note=document.createElement('p');note.textContent='لا توجد صورة قابلة للمعالجة. أضف صورة من تعديل المنتج.';block.append(note);
      }
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    status.textContent='جاهزة '+edits.size+' من '+tasks.length;
    finished=true;d.onchange=refresh;refresh();
    if(!edits.size)d.querySelector('[data-message]').textContent='جرّب صورة أوضح وخلفية سادة.';
  }
})();
