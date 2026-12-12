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

  function open(productForm) {
    if (!cloudReady) { notify('انتظر تحميل المتجر أو سجّل الدخول.'); return; }
    document.querySelector('#quick-menu')?.close();
    form = productForm;
    draft = picture = sourcePhoto = voice = null;
    resetVoice();
    prompt.value = photoInput.value = status.textContent = '';
    results.replaceChildren();
    find('[data-ha-photo]').hidden = !manager;
    find('[data-ha-hint]').textContent = manager
      ? 'اكتب أو سجّل تفاصيل المنتج، وأرفق صورة حتى تعاين التعديل قبل الحفظ.'
      : 'ابحث عن منتجات، اسأل شكد باقي منها، أو اطلب نصيحة لاختيار المكياج.';
    const examples = manager
      ? ['سوّي الخلفية بيضة وخلي سعر البيع 8000 والعدد 12', 'خلي الاسم روج مطفي وكلفة الشراء 4000']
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

  async function call(body) {
    const session = cloudResult(await cloud.auth.getSession()).session;
    if (!session) throw new Error('سجّل الدخول حتى تستخدم HA مساعد.');
    const response = await fetch(new URL('/api/assistant', cloud.apiOrigin), {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json'},
      signal: AbortSignal.timeout(55000),
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || (response.status === 404 ?
      'دالة HA مساعد بعد ما منشورة في Supabase.' : 'تعذّر إرسال الطلب للمساعد.'));
    return payload;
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
    for (const [field, label, min, max] of [
      ['name','اسم المنتج'], ['price','سعر البيع',1,1000000000],
      ['purchaseCost','كلفة الشراء',0,1000000000], ['stock','الكمية',0,1000000],
    ]) {
      const wrapper = document.createElement('label');
      const input = document.createElement('input');
      wrapper.textContent = label;
      input.dataset.haField = field;
      if (min != null) {
        input.type = 'number'; input.min = min; input.max = max; input.step = '1';
        input.value = Number.isSafeInteger(draft[field]) && draft[field] >= min && draft[field] <= max ? draft[field] : '';
      } else {
        input.maxLength = 80;
        input.value = typeof draft[field] === 'string' ? draft[field].slice(0,80) : '';
      }
      wrapper.append(input);
      results.append(wrapper);
    }
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.textContent = 'اعتماد المعاينة ونقلها للاستمارة';
    apply.onclick = async () => {
      if (!form?.isConnected) { status.textContent = 'افتح استمارة إضافة أو تعديل منتج من لوحة الإدارة.'; return; }
      const fields = [...results.querySelectorAll('[data-ha-field]')];
      if (fields.some(input => !input.reportValidity())) return;
      apply.disabled = true;
      try {
        if (picture || sourcePhoto) {
          const blob = await (await fetch(picture || sourcePhoto)).blob();
          if (!form.isConnected) throw new Error('استمارة المنتج تغيّرت.');
          const transfer = new DataTransfer();
          transfer.items.add(new File([blob], 'ha-assistant-' + crypto.randomUUID(), {type: blob.type}));
          const target = form.elements.image;
          target.files = transfer.files;
          haApprovedPhoto.set(form, target.files[0]);
        }
        for (const input of fields) {
          if (input.value.trim()) form.elements[input.dataset.haField].value = input.value.trim();
        }
        dialog.close();
        notify('المعاينة انتقلت للاستمارة. راجعها واضغط حفظ.');
      } catch (error) {
        status.textContent = error.message || 'تعذّر نقل المعاينة.';
      } finally { apply.disabled = false; }
    };
    results.append(apply);
  }

  function showMatches(answer, visible) {
    if (typeof answer.transcript === 'string' && answer.transcript) paragraph('بحثك: ' + answer.transcript);
    if (typeof answer.advice === 'string' && answer.advice) paragraph(answer.advice.slice(0,800));
    const ids = Array.isArray(answer.ids) ? [...new Set(answer.ids)].slice(0,6) : [];
    const matches = ids.map(id => visible.get(id)).filter(Boolean);
    const list = document.createElement('div');
    for (const product of matches) {
      const row = document.createElement('article');
      row.className = 'panel';
      const link = document.createElement('a');
      link.href = '#product/' + encodeURIComponent(product.id);
      link.textContent = productName(product);
      link.onclick = () => dialog.close();
      const stock = availableStock(product);
      const details = document.createElement('p');
      details.textContent = format.format(product.price) + ' د.ع · ' +
        (Number.isFinite(stock) ? (stock > 0 ? 'الباقي ' + format.format(stock) + ' قطعة' : 'نفد المخزون') : 'الكمية غير محددة');
      row.append(link, details);
      list.append(row);
    }
    if (!matches.length) paragraph('ماكو نتائج مطابقة من المنتجات المعروضة.');
    results.append(list);
  }

  sendButton.onclick = async () => {
    const query = prompt.value.trim();
    if (!query && !voice) { status.textContent = 'اكتب طلب أو سجّل صوتك.'; return; }
    sendButton.disabled = recordButton.disabled = find('[data-ha-close]').disabled = true;
    status.textContent = 'جاري تجهيز الجواب…';
    results.replaceChildren();
    try {
      const audio = voice ? await encode(voice) : undefined;
      if (manager) {
        picture = sourcePhoto = null;
        const file = photoInput.files[0] || form?.elements.image?.files[0];
        if (file?.size) sourcePhoto = await readCatalogImage(file);
        draft = await call({mode: 'draft', query, voice: audio});
        if (sourcePhoto && typeof draft.imageInstruction === 'string' && draft.imageInstruction.trim()) {
          status.textContent = 'جاري تعديل الصورة…';
          try {
            const edited = await call({mode: 'image', query: draft.imageInstruction,
              photo: await encode(await (await fetch(sourcePhoto)).blob())});
            picture = 'data:' + edited.picture.mimeType + ';base64,' + edited.picture.data;
          } catch (error) {
            showDraft();
            status.textContent = 'مسودة الحقول جاهزة. تعديل الصورة: ' + error.message;
            return;
          }
        }
        showDraft();
        status.textContent = 'راجع المعاينة قبل الاعتماد.';
      } else {
        const candidates = products.filter(productVisible);
        const words = searchKey(query).split(/\s+/).filter(word => word.length > 2);
        const score = product => words.filter(word => searchKey(product.name + ' ' + (product.brand || '')).includes(word)).length;
        if (words.length) candidates.sort((a,b) => score(b) - score(a));
        const visible = new Map(candidates.slice(0,180).map(p => [p.id,p]));
        const catalog = [...visible.values()].map(p => ({
          id:p.id, name:productName(p), brand:p.brand,
          section:categoryName(categories.find(category => category[0] === p.category)),
          price:p.price, remaining:Number.isFinite(availableStock(p)) ? availableStock(p) : null,
        }));
        showMatches(await call({mode:'customer', query, voice:audio, catalog}), visible);
        status.textContent = '';
      }
    } catch (error) {
      status.textContent = error.name === 'TimeoutError' ? 'الطلب أخذ وقت طويل. جرّب مرة ثانية.' : error.message;
    } finally { sendButton.disabled = recordButton.disabled = find('[data-ha-close]').disabled = false; }
  };

  launcher.onclick = () => open(manager ? document.querySelector('form[data-content="quick-product"], form[data-content="products"]') : null);
  document.addEventListener('click', event => {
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
