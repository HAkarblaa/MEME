const haApprovedPhoto = new WeakMap();

(() => {
  const manager = document.body.dataset.siteRole === 'manager';
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'secondary';
  launcher.textContent = 'HA مساعد';
  const nav = document.querySelector('#menu-main ul');
  const option = document.createElement('li');
  option.append(launcher);
  nav?.prepend(option);

  let form, recorder, voice, draft, picture, sourcePhoto, voiceUrl;
  let cancelRecording = false;
  const dialog = document.createElement('dialog');
  dialog.className = 'ha-assistant';
  dialog.innerHTML = `
    <div class="ha-top"><h2>HA مساعد</h2><button class="secondary" type="button" data-ha-close>إغلاق</button></div>
    <p data-ha-hint></p>
    <div class="ha-examples"></div>
    <label>طلبك<textarea maxlength="600" rows="3"></textarea></label>
    <label data-ha-photo hidden>صورة المنتج<input type="file" accept="image/jpeg,image/png,image/webp,image/avif"></label>
    <div class="chips">
      <button type="button" class="secondary" data-ha-record>تسجيل صوت</button>
      <button type="button" data-ha-send>إرسال</button>
    </div>
    <audio controls hidden></audio>
    <p data-ha-status role="status"></p>
    <div data-ha-results></div>`;
  document.body.append(dialog);

  const find = selector => dialog.querySelector(selector);
  const prompt = find('textarea');
  const photoInput = find('input[type=file]');
  const status = find('[data-ha-status]');
  const recordButton = find('[data-ha-record]');
  const sendButton = find('[data-ha-send]');
  const results = find('[data-ha-results]');
  const player = find('audio');

  function attachProductForm(markup) {
    const holder=document.createElement('div');
    holder.hidden=true;
    holder.dataset.haDetached='';
    holder.innerHTML=markup;
    dialog.append(holder);
    return holder.querySelector('form');
  }

  function open(productForm, direct=false) {
    if (!cloudReady) { notify('انتظر تحميل المتجر أو سجّل الدخول.'); return; }
    document.querySelector('#quick-menu')?.close();
    dialog.querySelector('[data-ha-detached]')?.remove();
    form = direct ? attachProductForm(quickProductForm()) : productForm;
    find('h2').textContent = direct ? 'إضافة منتج بمساعد HA' : 'HA مساعد';
    prompt.placeholder = direct ? 'غسول، كلفة الشراء 1500، سعر البيع 5000، الكمية 100' : '';
    dialog.scrollTop = 0;
    draft = picture = sourcePhoto = voice = null;
    resetVoice();
    prompt.value = photoInput.value = status.textContent = '';
    results.replaceChildren();
    find('[data-ha-photo]').hidden = false;
    find('[data-ha-hint]').textContent = direct
      ? 'اكتب اسم المنتج وكلفة الشراء وسعر البيع والكمية، أو سجّل صوتك لمدة 20 ثانية. اضغط إرسال وراجع التفاصيل قبل الرفع.'
      : manager
      ? 'أرسل صورة منتج أو سجّل تفاصيله. تگدر تسأل عن الطلبات والتقارير أو تفتح أقسام الإدارة.'
      : 'ابحث عن منتجات، اسأل شكد باقي منها، أو اطلب نصيحة لاختيار المكياج.';
    const examples = direct
      ? ['روج مطفي، كلفة الشراء 3500، سعر البيع 8000، الكمية 12']
      : manager
      ? ['أضف منتج روج مطفي سعر البيع 8000 والعدد 12', 'طلبات بغداد اليوم', 'تقرير الأرباح هذا الشهر']
      : ['شكد باقي من الروج المطفي؟', 'أريد روج تحت 10000 دينار', 'شنو أختار لمكياج يومي خفيف؟'];
    const box = find('.ha-examples');
    box.replaceChildren(...examples.map(example => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = example;
      button.onclick = () => { resetVoice(); prompt.value = example; prompt.focus(); };
      return button;
    }));
    dialog.showModal();
    if(direct) dialog.scrollTop=0;
  }

  function resetVoice() {
    voice = null;
    player.hidden = true;
    player.removeAttribute('src');
    if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    voiceUrl = undefined;
  }

  async function encode(blob, mimeType = blob.type) {
    const data = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
    return {mimeType, data: btoa(binary)};
  }

  recordButton.onclick = async () => {
    if (recorder?.state === 'recording') { recorder.stop(); return; }
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error();
      recordButton.disabled = true;
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (!dialog.open) { stream.getTracks().forEach(track => track.stop()); return; }
      const mimeType = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']
        .find(type => MediaRecorder.isTypeSupported(type));
      try { recorder = new MediaRecorder(stream, {...(mimeType ? {mimeType} : {}), audioBitsPerSecond: 32000}); }
      catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
      const current = recorder;
      const chunks = [];
      cancelRecording = false;
      current.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      current.onstop = () => {
        clearTimeout(timer);
        stream.getTracks().forEach(track => track.stop());
        recordButton.textContent = 'تسجيل صوت';
        sendButton.disabled = false;
        if (cancelRecording || !dialog.open) return;
        resetVoice();
        const type = current.mimeType.split(';')[0];
        if (!chunks.length || !['audio/webm','audio/mp4','audio/ogg','audio/wav'].includes(type)) {
          status.textContent = 'صيغة التسجيل غير مدعومة. اكتب طلبك.';
          return;
        }
        voice = new Blob(chunks, {type});
        voiceUrl = URL.createObjectURL(voice);
        player.src = voiceUrl;
        player.hidden = false;
        status.textContent = 'التسجيل جاهز. اضغط إرسال.';
      };
      current.start();
      const timer = setTimeout(() => { if (current.state === 'recording') current.stop(); }, 20_000);
      recordButton.textContent = 'إيقاف التسجيل';
      sendButton.disabled = true;
      status.textContent = 'جاري التسجيل…';
    } catch { status.textContent = 'تعذّر فتح المايك. تگدر تكتب طلبك.'; }
    finally { recordButton.disabled = false; }
  };

  // Server and provider errors arrive in English or as a bare "تعذر". Say what happened instead.
  function explain(message='', status=0) {
    if (/Missing server configuration|HTTPS/.test(message)) return 'خدمة الذكاء مو مفعّلة على السيرفر. لازم تنضاف إعداداتها هناك.';
    if (/HTTP 429/.test(message) || status === 429) return 'خدمة الذكاء مشغولة هسه. حاول بعد دقيقة.';
    if (/HTTP 40[13]\b/.test(message)) return 'مفتاح خدمة الذكاء على السيرفر مو صحيح أو خلص رصيده.';
    if (/audio\/transcriptions/.test(message)) return 'ما گدرت أحوّل الصوت لنص. سجّل مرة ثانية بصوت أوضح أو اكتب الطلب.';
    if (/Invalid AI JSON|HTTP 5\d\d|تعذر إكمال العملية/.test(message) || status >= 500) return 'خدمة الذكاء ما ردّت هالمرة. حاول مرة ثانية.';
    if (status === 404) return 'خدمة المساعد مو موجودة على السيرفر.';
    return message || 'تعذّر تنفيذ الطلب.';
  }

  async function call(body) {
    const session = cloudResult(await cloud.auth.getSession()).session;
    if (!session) throw new Error('سجّل الدخول حتى تستخدم HA مساعد.');
    const request = path => fetch(new URL(path, cloud.apiOrigin), {
      method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(55000),body:JSON.stringify(body)
    });
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response=await request('/api/meme/assistant');
        if(response.status===404 && body.mode==='draft'&&!body.photo)response=await request('/api/assistant');
      } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError')
          throw Error('الطلب طوّل هواية. جرّب تسجيل أقصر أو صورة ثانية.');
        if (attempt) throw Error('ما گدرت أوصل للسيرفر. تأكد من النت وحاول مرة ثانية.');
        continue;
      }
      const payload=await response.json().catch(()=>({}));
      if(response.ok)return payload;
      // A busy or failing provider often succeeds on a second try.
      if(!attempt && (response.status===429 || response.status>=500)){await new Promise(r=>setTimeout(r,1500));continue}
      throw Error(explain(payload.error, response.status));
    }
  }

  function paragraph(value) {
    const p = document.createElement('p');
    p.textContent = value;
    results.append(p);
  }

  function showDraft() {
    results.replaceChildren();
    if (typeof draft.transcript === 'string' && draft.transcript) paragraph('الطلب المقروء: ' + draft.transcript);
    if (sourcePhoto || picture) {
      const preview = document.createElement('div');
      preview.className = 'ha-photo-grid';
      for (const [label, src] of [['قبل', sourcePhoto], ['بعد', picture]]) {
        if (!src) continue;
        const figure = document.createElement('figure');
        const image = document.createElement('img');
        const caption = document.createElement('figcaption');
        image.alt = label;
        image.src = src;
        caption.textContent = label;
        figure.append(image, caption);
        preview.append(figure);
      }
      results.append(preview);
    }
    const draftId='custom-'+crypto.randomUUID();
    for (const [field, label, min, max] of [
      ['name','اسم المنتج'], ['price','سعر البيع',1,1000000000],
      ['purchaseCost','كلفة الشراء',0,1000000000], ['stock','الكمية',0,1000000],
      ['brand','العلامة التجارية'],['size','الحجم'],['description','الوصف'],['usage','طريقة الاستخدام'],
    ]) {
      const wrapper = document.createElement('label');
      const input = document.createElement('input');
      wrapper.textContent = label;
      input.dataset.haField = field;
      input.required = Boolean(form?.elements.namedItem(field)?.required);
      if (min != null) {
        input.type = 'number'; input.min = min; input.max = max; input.step = '1';
        input.value = Number.isSafeInteger(draft[field]) && draft[field] >= min && draft[field] <= max ? draft[field] : '';
      } else {
        input.maxLength = ['description','usage'].includes(field)?600:field==='size'?60:80;
        input.value = typeof draft[field] === 'string' ? draft[field].slice(0,input.maxLength) : '';
      }
      if(!input.value && form?.elements[field])input.value=form.elements[field].value;
      wrapper.append(input);
      results.append(wrapper);
      if(field==='stock' && form?.elements.category){
        const label=document.createElement('label');
        label.textContent='القسم';
        const category=form.elements.category.cloneNode(true);
        category.value=form.elements.category.value;
        category.dataset.haField='category';
        label.append(category);
        results.append(label);
      }
    }
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.textContent = 'ارفع المنتج';
    apply.onclick = async () => {
      if(apply.disabled)return;
      if (!form?.isConnected) { status.textContent = 'افتح استمارة إضافة أو تعديل منتج من لوحة الإدارة.'; return; }
      const fields = [...results.querySelectorAll('[data-ha-field]')];
      if (fields.some(input => !input.reportValidity())) return;
      apply.disabled = sendButton.disabled = find('[data-ha-close]').disabled = true;
      try {
        if(!verifiedUser || (await verifyRole())?.id!==verifiedUser.id)throw Error('سجّل الدخول مجدداً.');
        const imageFile = picture || sourcePhoto
          ? new File([await (await fetch(picture || sourcePhoto)).blob()], 'ha-assistant-' + crypto.randomUUID(), {type:'image/webp'})
          : null;
        const values = Object.fromEntries(fields.map(input => [input.dataset.haField,input.value.trim()]));
        const saved = await window.saveAssistantProduct(form,values,imageFile,draftId);
        if (!saved?.id) throw new Error('تعذّر تأكيد حفظ المنتج. حاول مرة ثانية.');
        status.textContent = 'تم حفظ المنتج بنجاح.';
        apply.textContent = 'تم رفع المنتج';
        const link = document.createElement('a');
        link.className = 'button secondary';
        // Same tab: the admin stays signed in as admin while viewing the store page.
        link.href='#product/'+encodeURIComponent(saved.id);
        link.onclick=()=>dialog.close();
        link.textContent = 'فتح المنتج';
        results.append(link);
        if (form.closest('[data-ha-detached]') && location.hash==='#manage/products') render();
      } catch (error) {
        status.textContent = error.message || 'تعذّر حفظ المنتج. يمكنك المحاولة مرة ثانية.';
        apply.disabled = false;
      } finally {sendButton.disabled = find('[data-ha-close]').disabled = false}
    };
    results.append(apply);
  }

  function showAnswer(query) {
    const {lines,links}=haAnswer(query,manager);
    lines.filter(Boolean).forEach(paragraph);
    for(const {text,path} of links){
      const link=document.createElement('a');
      link.className='button secondary';
      link.textContent=text;
      link.href='#'+path;
      link.onclick=()=>dialog.close();
      results.append(link);
    }
  }

  sendButton.onclick = async () => {
    const query=prompt.value.trim();
    const file=photoInput.files[0]||form?.elements.image?.files[0];
    if(!query&&!voice&&!file){status.textContent='اكتب طلب أو سجّل صوتك أو أرفق صورة.';return}
    sendButton.disabled=recordButton.disabled=find('[data-ha-close]').disabled=true;
    status.textContent=form?.isConnected?'جاري تجهيز معاينة المنتج…':'جاري تجهيز الجواب…';
    results.replaceChildren();
    try {
      if(manager||state.profile){
        if(!verifiedUser||(await verifyRole())?.id!==verifiedUser.id)throw Error('سجّل الدخول مجدداً.');
      }
      const audio=voice?await encode(voice):undefined;
      let intent=haNumbersToDigits(query),transcript='';
      if(audio){
        // Transcribe first so spoken prices ("ثلاث تالاف ونص") reach the draft as digits.
        status.textContent='جاري تحويل الصوت لنص…';
        transcript=haNumbersToDigits((await call({mode:'transcribe',voice:audio})).transcript||'');
        if(!transcript.trim())throw Error('ما اتضح الصوت. سجّل مرة ثانية أو اكتب الطلب.');
        intent=(intent+' '+transcript).trim();
        status.textContent=form?.isConnected?'جاري تجهيز معاينة المنتج…':'جاري تجهيز الجواب…';
      }
      const create=manager&&(form?.isConnected||file||/(?:اضف|اضيف|ضيف|اضافه|اضافة|زيد|سجل|حط|نزل|ارفع|سوي|انشئ)\s*(?:لي\s*)?منتج|منتج جديد|سعر البيع|كلف[هة] الشراء|سعر الشراء|new product|add (?:a )?product|create (?:a )?product/.test(haText(intent)));
      sourcePhoto=picture=null;
      if(file)sourcePhoto=await readCatalogImage(file);
      const photo=sourcePhoto?await encode(await (await fetch(sourcePhoto)).blob()):undefined;
      if(create){
        if(!form?.isConnected){
          form=attachProductForm(file?catalogForm('products',undefined,-1):quickProductForm());
        }
        if(file)picture=await readCatalogImage(file,true).catch(()=>sourcePhoto);
        let problem='';
        try {
          draft=await call({mode:'draft',query:intent,photo});
        }catch(error){draft={};problem=error.message+' · '}
        if(transcript)draft.transcript=transcript;
        // Numbers and the name said in the request fill whatever the AI left empty.
        for(const [key,value] of Object.entries(haLocalDraft(intent)))if(draft[key]==null||draft[key]==='')draft[key]=value;
        showDraft();
        const missing=[...results.querySelectorAll('[data-ha-field]')].filter(input=>
          !input.value.trim()&&(form.elements.namedItem(input.dataset.haField)?.required || (input.dataset.haField==='category'&&form.dataset.content==='products'&&!form.dataset.index&&!form.elements.newCategoryName?.value)));
        status.textContent=problem+(missing.length?'أكمل الحقول المطلوبة: '+missing.map(el=>el.parentElement.firstChild.textContent).join('، '):'راجع المعاينة قبل الاعتماد.');
      }else{
        if(photo){
          const match=await call({mode:'search',query:intent,photo});
          intent=[intent,match.transcript,match.searchTerms].filter(Boolean).join(' ');
        }
        if(!intent)throw Error('لم أتعرف على المنتج.');
        if(manager && haReportQuery.test(haText(intent)))await ensureAccounting();
        if(verifiedUser && haOrderQuery.test(haText(intent)))await refreshCloudOrders();
        showAnswer(intent);
        status.textContent=transcript;
      }
    }catch(error){status.textContent=error.message}
    finally{sendButton.disabled=recordButton.disabled=find('[data-ha-close]').disabled=false}
  };

  launcher.onclick = () => open(null);
  document.addEventListener('click', event => {
    if (manager && event.target.closest('[data-ha-add]')) {
      open(null, true);
      return;
    }
    const button = event.target.closest('[data-ha-product]');
    if (button) open(button.closest('form'));
  });
  find('[data-ha-close]').onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => { if (find('[data-ha-close]').disabled) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    cancelRecording = true;
    if (recorder?.state === 'recording') recorder.stop();
    resetVoice();
  });
})();
