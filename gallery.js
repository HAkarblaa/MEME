// The first photo is the storefront cover. Keep file drafts out of the catalog until save.
const mediaDrafts = new WeakMap();
const videoTypes = ['video/mp4','video/webm'];
const bannerPlaces = {home:'أعلى الرئيسية',sections:'بعد أقسام الرئيسية',categories:'صفحة الأقسام',shop:'صفحة المنتجات'};
function mediaEditor(banner) {
  return `<fieldset class="panel" data-media><legend>ترتيب الصور${banner?'':' والفيديوهات'}</legend>
    <label>إضافة صور<input type="file" accept="${imageTypes}" multiple data-add="photos"></label>
    <div data-list="photos"></div>
    ${banner?'':'<label>إضافة فيديو شرح (MP4 أو WebM، حتى 50 ميغابايت)<input type="file" multiple accept="video/mp4,video/webm" data-add="videos"></label><div data-list="videos"></div>'}
    <p role="status" data-media-status></p></fieldset>`;
}
function startMediaEditor(form) {
  const box=form.querySelector('[data-media]');
  if(!box) return;
  const item=form.dataset.copyId ? products.find(p=>p.id===form.dataset.copyId) :
    form.dataset.index==='' ? undefined : catalogLists[form.dataset.content][Number(form.dataset.index)];
  const draft={
    photos:[item?.image,...(item?.detail && item.detail!==item.image?[item.detail]:[]),...(item?.gallery||[])].filter(Boolean),
    videos:[...(item?.videos || (item?.video?[item.video]:[]))], busy:false, item
  };
  mediaDrafts.set(form,draft);
  const status=box.querySelector('[data-media-status]');
  function draw() {
    for(const key of ['photos','videos']){
      const list=box.querySelector('[data-list="'+key+'"]');
      if(!list) continue;
      list.innerHTML=draft[key].map((src,i)=>`<div class="panel" data-row="${i}">
        ${key==='photos'?photo(src,'صورة '+(i+1),'thumb'):escape(src.name||String(src).split('/').pop())}
        <div class="chips">
        ${key==='photos'?(i?'<button type="button" data-act="main">تعيين كرئيسية</button>':'<strong>الرئيسية</strong>'):''}
        ${key==='photos' && form.dataset.content==='products' && i ? '<button class="secondary" type="button" data-studio="'+i+'">استوديو المنتج</button>' : ''}
        <button type="button" class="secondary" data-act="up" ${i?'':'disabled'}>↑ للأعلى</button>
        <button type="button" class="secondary" data-act="down" ${i+1<draft[key].length?'':'disabled'}>↓ للأسفل</button>
        <button type="button" class="secondary" data-act="remove">حذف</button>
        <button type="button" class="secondary" data-act="replace">استبدال</button>
        <input type="file" hidden accept="${key==='photos'?imageTypes:videoTypes.join(',')}"></div></div>`).join('');
    }
    form.elements.image.required=!draft.photos.length;
  }
  draft.draw=draw;
  function changedPhotos(){
    draft.dirty=true;
    if(draft.selected){
      draft.selected=null;
      form.elements.image.value='';
      productPhotoOriginals.delete(form);
      form.querySelector('[data-photo-preview]').hidden=true;
    }
  }
  draw();
  box.onclick=e=>{
    const action=e.target.dataset.act;
    if(!action||draft.busy)return;
    const row=e.target.closest('[data-row]');
    const key=row.closest('[data-list]').dataset.list;
    if(action==='replace')return row.querySelector('input').click();
    changeGallery(draft[key],Number(row.dataset.row),action);
    if(key==='photos')changedPhotos();
    draw();
  };
  box.onchange=async e=>{
    const input=e.target;
    const files=Array.from(input.files||[]);
    if(!files.length||draft.busy)return;
    const row=input.closest('[data-row]');
    const key=input.dataset.add||row.closest('[data-list]').dataset.list;
    draft.busy=box.disabled=true;
    status.textContent='جارٍ تجهيز الملفات…';
    try {
      const entries=[];
      for(const file of files){
        if(key==='photos') entries.push(await readCatalogImage(file,false));
        else {
          if(!videoTypes.includes(file.type)||!file.size||file.size>50*1024*1024)throw Error('اختر فيديو MP4 أو WebM حتى 50 ميغابايت.');
          entries.push(file);
        }
      }
      if(row)draft[key][Number(row.dataset.row)]=entries[0];
      else draft[key].push(...entries);
      if(key==='photos')changedPhotos();
      draw();
      status.textContent='اضغط حفظ لتثبيت التغييرات.';
    }catch(error){status.textContent=error.message}
    finally{input.value='';draft.busy=box.disabled=false}
  };
}
function selectCover(form,file,src){
  const draft=mediaDrafts.get(form);
  if(!draft)return;
  draft.selected=src?file:null;
  if(src){
    draft.photos[0]=src;
    draft.dirty=true;
    draft.draw();
  }
}
function changeGallery(list,index,action){
  const to=action==='main'?0:index+(action==='up'?-1:1);
  if(index<0||index>=list.length)return;
  if(action==='remove')list.splice(index,1);
  else if(to>=0&&to<list.length)list.splice(to,0,list.splice(index,1)[0]);
}
function galleryFields(draft,source,primary){
  if(!draft?.dirty && !primary)return {image:source?.image,gallery:source?.gallery,detail:source?.detail};
  const photos=[...(draft?.photos||[])];
  if(primary) photos[0]=primary;
  if(!photos[0])throw Error('اختر صورة رئيسية.');
  return {image:photos[0],gallery:photos.slice(1),detail:undefined};
}
async function saveVideos(draft){
  for(const [i,file] of draft.videos.entries()){
    if(typeof file==='string')continue;
    const {url}=cloudResult(await cloud.uploadVideo(file));
    if(!validVideo(url))throw Error('رابط الفيديو غير صالح.');
    draft.videos[i]=url;
  }
  return [...draft.videos];
}
function validVideo(src){
  try {const url=new URL(src);return url.origin===new URL(cloud.apiOrigin).origin && /^\/api\/meme\/videos\/[a-f0-9-]{36}\.(mp4|webm)$/.test(url.pathname)}
  catch{return false}
}
function videoSlides(p){
  return (p.videos||[p.video]).filter(validVideo).map((src,i)=>
    '<div class="depth-slide"><button type="button" class="full" data-play-video="'+escape(src)+'">'+photo(p.image,'غلاف الفيديو','detail')+'▶ تشغيل فيديو الشرح '+(i+1)+'</button></div>').join('');
}
function playProductVideo(button){
  const src=button.dataset.playVideo;
  if(!validVideo(src))return;
  const video=document.createElement('video');
  video.controls=true;
  video.playsInline=true;
  video.style.cssText='width:100%;max-height:420px';
  video.poster=button.querySelector('img').src;
  video.onerror=()=>{button.lastChild.textContent='تعذّر تشغيل الفيديو. اضغط لإعادة المحاولة';video.replaceWith(button)};
  video.src=src;
  button.replaceWith(video);
  video.play().catch(()=>{ /* Native controls remain available. */ });
}
function bannerStrip(place){
  const slides=banners.filter(b=>!b.hidden && (b.placement||'home')===place)
    .flatMap(b=>[b.image,...(b.gallery||[])].map(src=>({...b,image:src})));
  if(!slides.length)return '';
  return '<section data-strip>'+slides.map((b,i)=>'<a class="hero" '+(i?'hidden':'')+' href="#'+escape(b.route)+'"><div><h1>'+escape(b.title)+'</h1><span class="button">'+escape(b.copy)+'</span></div>'+photo(b.image)+'</a>').join('')+
    (slides.length>1?'<div class="dots">'+slides.map((_,i)=>'<button data-slide="'+i+'" aria-pressed="'+(i===0)+'" aria-label="عرض '+(i+1)+'"></button>').join('')+'</div>':'')+'</section>';
}
function rotateStrip(strip,index){
  const panels=[...strip.querySelectorAll('.hero')];
  const current=panels.findIndex(p=>!p.hidden);
  const next=index??(current+1)%panels.length;
  panels.forEach((p,i)=>p.hidden=i!==next);
  strip.querySelectorAll('[data-slide]').forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===next)));
}
