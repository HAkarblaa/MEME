// Local rendering never sends a file. A paid image edit needs a separate user gesture.
async function studioSource(src){
  if(src instanceof Blob)return src;
  if(!inlinePhoto.test(src)&&!isStoreMedia(src))throw Error('ارفع صورة المنتج أو التقطها أولاً.');
  const r=await storeFetch(src,{credentials:'omit',redirect:'error'});
  if(!r.ok)throw Error('تعذّر فتح الصورة.');
  return r.blob();
}

async function studioCanvas(blob,limit=1200){
  if(!['image/png','image/webp','image/jpeg','image/avif'].includes(blob.type)||blob.size>10000000)
    throw Error('اختَر صورة بحجم أقل من 10 ميغابايت.');
  const bitmap=await createImageBitmap(blob);
  try{
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,limit/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas;
  }finally{bitmap.close()}
}

function studioDetail(canvas){
  // Mild edge sharpening at original resolution, without modifying transparent edges.
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');
  const frame=ctx.getImageData(0,0,w,h),out=frame.data,src=out.slice(),step=w*4;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const k=y*step+x*4;
    if(Math.min(src[k+3],src[k-1],src[k+7],src[k-step+3],src[k+step+3])<250)continue;
    for(let i=k;i<k+3;i++){
      const diff=src[i]-(src[i-4]+src[i+4]+src[i-step]+src[i+step])*.25;
      out[i]=src[i]+Math.min(10,Math.max(-10,diff*.36));
    }
  }
  ctx.putImageData(frame,0,0);
}

async function openStudio(src,accept){
  if(!previewAsManager||!verifiedUser||!cloudReady)return;
  const uid=verifiedUser.id;
  const d=productDialog('استوديو المنتج',`
    <p>اختَر الصورة الأنسب. راجع اسم المنتج والشعار واللون، خصوصاً إذا الإيد مغطية جزء من العبوة.</p>
    <div class="studio-grid"></div>
    <div data-local-info></div>
    <section class="studio-options">
      <strong>عزل المنتج وإزالة الإيد والزوائد بالذكاء</strong>
      <label>الخلفية<select data-style>
        <option value="white">أبيض صافي</option><option value="shadow">أبيض بظل خفيف</option><option value="warm">عاجي هادئ</option>
      </select></label>
      <small>كل ضغطة ترسل الصورة الأصلية المعروضة إلى Gemini وقد تُحتسب كلفة على حساب الخدمة. الأجزاء المخفية قد تظهر بشكل غير دقيق.</small>
      <button type="button" data-generate disabled>طلب معاينة بالذكاء</button>
      <p role="status" data-ai-status></p>
    </section>
    <div class="studio-footer"><button type="button" data-accept disabled>اعتماد المعاينة</button>
    <small>ما تنحفظ التغييرات إلا عند الضغط على حفظ.</small></div>`);
  const find=s=>d.querySelector(s),grid=find('.studio-grid'),apply=find('[data-accept]'),
    generate=find('[data-generate]'),style=find('[data-style]'),info=find('[data-local-info]'),status=find('[data-ai-status]');
  let chosen,aiCount=0,jpeg,controller;
  d.addEventListener('close',()=>controller?.abort());
  function show(title,url,original=false){
    const card=document.createElement('button'),img=new Image();
    card.type='button';card.className='studio-card';img.src=url;img.alt=title;
    card.append(img,document.createTextNode(title));grid.append(card);
    if(original){card.disabled=true;return}
    card.setAttribute('aria-pressed','false');
    card.onclick=()=>{
      for(const prev of grid.querySelectorAll('[aria-pressed]'))prev.setAttribute('aria-pressed','false');
      card.setAttribute('aria-pressed','true');chosen=url;apply.disabled=false;
    };
    return card;
  }
  apply.onclick=async()=>{
    if(!chosen||apply.disabled)return;
    apply.disabled=true;
    try{
      if(!cloudReady||verifiedUser?.id!==uid)throw Error('أعد فتح المنتج بعد تسجيل الدخول.');
      await accept(chosen);d.close();
    }catch(e){apply.disabled=false;find('[data-message]').textContent=e.message}
  };
  generate.onclick=async()=>{
    if(generate.disabled||!jpeg)return;
    generate.disabled=style.disabled=true;
    status.textContent='جاري تجهيز معاينة جديدة…';
    controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),105000);
    try{
      if((await verifyRole())?.id!==uid||!d.open)throw Error('أعد تسجيل الدخول.');
      const {session}=cloudResult(await cloud.auth.getSession());
      if(!session||session.user.id!==uid)throw Error('أعد تسجيل الدخول.');
      const r=await fetch(new URL('/api/meme/assistant',cloud.apiOrigin),{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({mode:'productStudio',style:style.value,photo:{mimeType:'image/jpeg',data:jpeg}})
      });
      const result=await r.json().catch(()=>({}));
      if(!r.ok)throw Error(result.error||'تعذّر تجهيز الصورة.');
      const img=result.photo;
      if(!['image/png','image/jpeg','image/webp'].includes(img?.mimeType)||typeof img.data!=='string'||img.data.length>13000000)
        throw Error('لم تصل صورة من الخدمة. احتفظ بالأصل أو اختَر معاينة محلية.');
      const canvas=await studioCanvas(await (await fetch('data:'+img.mimeType+';base64,'+img.data)).blob());
      if(!d.open)return;
      const card=show('معاينة '+(++aiCount)+' · '+style.selectedOptions[0].text,canvas.toDataURL('image/webp',.95));
      card.click();card.scrollIntoView({block:'nearest'});
      generate.textContent='طلب معاينة أخرى';
      status.textContent='راجع النتيجة واختَر المعاينة اللي تناسبك.';
    }catch(e){status.textContent=e.name==='AbortError'?'انتهت مهلة المعالجة.':e.message}
    finally{clearTimeout(timer);style.disabled=false;generate.disabled=aiCount>=6;if(aiCount>=6)status.textContent='وصلت إلى 6 معاينات. اختَر الأفضل.'}
  };
  try{
    info.textContent='جاري تجهيز الصورة…';
    const canvas=await studioCanvas(await studioSource(src));
    if(!d.open)return;
    const plain=document.createElement('canvas');plain.width=canvas.width;plain.height=canvas.height;
    const ctx=plain.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,plain.width,plain.height);ctx.drawImage(canvas,0,0);
    const original=plain.toDataURL('image/jpeg',.92);
    show('الأصل',original,true);
    jpeg=original.split(',')[1];
    for(const quality of [.82,.72,.6,.46]){
      if(jpeg.length<1500000)break;
      jpeg=plain.toDataURL('image/jpeg',quality).split(',')[1];
    }
    generate.disabled=false;
    studioDetail(canvas);
    show('تحسين الوضوح',canvas.toDataURL('image/webp',.95));
    const cut=finishProductPhoto(canvas,true);
    if(cut!==canvas){
      show('عزل محلي · أبيض',cut.toDataURL('image/webp',.95));
      info.textContent='العزل المحلي يناسب الخلفيات السادة. لإزالة الإيد اختَر المعالجة بالذكاء.';
    }else info.textContent='الخلفية معقّدة. جرّب عزل المنتج بالذكاء أدناه.';
  }catch(e){info.textContent=e.message}
}

document.addEventListener('click',event=>{
  const button=event.target.closest('[data-studio]');
  if(!button)return;
  const form=button.form,draft=mediaDrafts.get(form);
  if(!form?.isConnected||draft?.busy||productPhotoRequests.get(form)?.busy){notify('انتظر تجهيز الصورة.');return}
  const i=Number(button.dataset.studio);
  const source=i===0 ? (form.elements.image.files.length&&productPhotoOriginals.get(form))||draft?.photos[0]||form.elements.image.files[0] : draft?.photos[i];
  if(!source||source==='quick-product-placeholder'){notify('ارفع صورة أو التقطها أولاً.');return}
  openStudio(source,async result=>{
    if(!form.isConnected)throw Error('أعد فتح المنتج.');
    if(i===0){
      const file=new File([await studioSource(result)],'studio.webp',{type:'image/webp'});
      const dt=new DataTransfer();dt.items.add(file);form.elements.image.files=dt.files;
      haApprovedPhoto.set(form,form.elements.image.files[0]);
      if(source instanceof Blob)productPhotoOriginals.set(form,source);
      selectCover(form,form.elements.image.files[0],result);
      const preview=form.querySelector('[data-photo-preview]');
      preview.hidden=false;
      const img=preview.querySelector('img');img.src=result;img.hidden=false;
      preview.querySelector('[data-photo-preview-status]').textContent='تم اختيار المعاينة. اضغط حفظ لتثبيتها.';
      preview.querySelector('[data-photo-original]').hidden=!productPhotoOriginals.has(form);
      if(form.elements.keepOriginalPhoto)form.elements.keepOriginalPhoto.checked=false;
    }else{
      draft.photos[i]=result;draft.dirty=true;draft.draw();
    }
  });
});
