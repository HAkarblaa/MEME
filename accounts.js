let accountReview = null;
const accountLabels = {pending:'بانتظار المراجعة',approved:'موافق عليه',rejected:'مرفوض',suspended:'موقوف'};

function normalizePhone(value) {
  const digits = value.replace(/[٠-٩۰-۹]/g,c => String(c.codePointAt(0) % 16)).replace(/[\s()-]/g,'');
  return digits.replace(/^(?:\+964|00964|964)7/,'07');
}

function passwordField(label, name, signup) {
  return '<label>' + label + '<input id="auth-' + name + '" name="' + name +
    '" type="password" minlength="' + (signup ? 8 : 1) + '" maxlength="128" autocomplete="' +
    (signup ? 'new-password' : 'current-password') + '" required></label>' +
    '<button type="button" class="secondary" data-toggle-password="auth-' + name + '" aria-controls="auth-' + name +
    '">إظهار ' + label + '</button>';
}

function accountForm(signup, manager = false) {
  const title = manager ? 'دخول إدارة MEME' : signup ? 'إنشاء حساب زبون' : 'تسجيل الدخول';
  const fields = signup ? '<label>الاسم الكامل<input name="full_name" autocomplete="name" minlength="3" maxlength="100" required></label>' +
    '<label>المعرّف<input name="username" autocomplete="username" dir="ltr" pattern="[A-Za-z][A-Za-z0-9_]{2,29}" required><small>من 3 إلى 30 حرف أو رقم إنجليزي، ويبدأ بحرف.</small></label>' +
    '<label>رقم الهاتف<input name="phone" type="tel" autocomplete="tel" required></label>' +
    '<label>البريد الإلكتروني (اختياري)<input name="contact_email" type="email" autocomplete="email" maxlength="254"></label>' +
    '<label>المحافظة<select name="province" required><option value="">اختار المحافظة</option>' +
    provinces.map(p => '<option>' + escape(p) + '</option>').join('') + '</select></label>' +
    '<label>العنوان التفصيلي<textarea name="address" autocomplete="street-address" minlength="3" maxlength="250" required></textarea></label>'
    : '<label>المعرّف أو الهاتف أو بريد الحساب السابق<input name="identifier" maxlength="254" autocomplete="username" required></label>';
  return '<section class="narrow"><h1>' + title + '</h1><form class="panel" id="' + (signup ? 'signup' : 'login') + '">' +
    fields + passwordField('كلمة المرور','password',signup) + (signup ? passwordField('تأكيد كلمة المرور','confirm',true) : '') +
    '<p data-auth-message role="status"></p><button type="submit" class="full">' + (signup ? 'إنشاء حساب' : 'دخول') + '</button></form>' +
    (manager ? '<a class="button secondary" href="./">رجوع للمتجر</a>' : '<div class="chips"><a class="button secondary" href="#' +
    (signup ? 'login">تسجيل الدخول' : 'signup">إنشاء حساب') + '</a><a class="button secondary" href="#home">دخول كضيف</a></div>') + '</section>';
}

async function authenticateStore(form, data) {
  const password = data.get('password');
  if (form.id === 'signup') {
    if (password !== data.get('confirm')) throw new Error('كلمتا المرور مختلفتان.');
    const phone = normalizePhone(data.get('phone'));
    if (!/^07[0-9]{9}$/.test(phone)) throw new Error('اكتب رقم موبايل عراقي صحيح.');
    const metadata = Object.fromEntries(['full_name','username','contact_email','province','address'].map(k => [k,data.get(k).trim()]));
    metadata.username = metadata.username.toLowerCase();
    metadata.phone = phone;
    const result = cloudResult(await cloud.auth.signUp({
      email:crypto.randomUUID() + '@login.lamsa.invalid',password,options:{data:metadata}
    }));
    if (!result.session) throw new Error('إنشاء الحساب يحتاج إعداد التسجيل للمراجعة في Supabase.');
    return 'account';
  }
  const identifier = data.get('identifier').trim();
  const email = identifier.includes('@') ? identifier : cloudResult(await cloud.rpc('lamsa_login_alias',{handle:normalizePhone(identifier)}));
  cloudResult(await cloud.auth.signInWithPassword({email,password}));
  return previewAsManager ? 'manage' : state.cart.length ? 'checkout' : 'account';
}

async function loadAccountReview(user) {
  accountReview = null;
  if (!user || previewAsManager) return;
  const generation=cloudGeneration;
  const review = cloudResult(await cloud.from('lamsa_accounts').select('full_name,username,phone,email,address,province,status,reason')
    .eq('user_id',user.id).maybeSingle());
  if(generation!==cloudGeneration)return;
  accountReview=review;
  if (accountReview) state.profile = {...state.profile,name:accountReview.full_name,
    identifier:accountReview.username || accountReview.email,address:user.user_metadata?.address || accountReview.address,
    phone:accountReview.phone,province:accountReview.province};
}

function accountReviewMessage() {
  if (!state.profile || previewAsManager || accountReview?.status === 'approved') return '';
  return '<div class="panel"><strong>' + (accountLabels[accountReview?.status] || accountLabels.pending) + '</strong>' +
    (accountReview?.reason ? '<p>' + escape(accountReview.reason) + '</p>' : '') + '</div>';
}

let reviewAccounts = [];
async function refreshAccountList() {
  const generation=cloudGeneration;
  const rows=cloudResult(await cloud.rpc('lamsa_list_accounts'));
  if(generation!==cloudGeneration || !cloudReady)return;
  reviewAccounts=rows;
  accountsLoaded=true;
}

function accountManagement() {
  if (!previewAsManager) return '';
  return '<h1>إدارة الحسابات</h1><a class="button secondary" href="#manage">لوحة الإدارة</a>' +
    (reviewAccounts.length ? accountList(reviewAccounts.filter(({account})=>route().path!=='manage-accounts' || !route().param || String(account.user_id)===route().param), ({account:a,is_admin:admin}) => {
      const controls = admin ? '' : '<form data-review-account="' + escape(a.user_id) + '">' +
        '<label>القرار<select name="decision" required><option value="">اختار القرار</option>' +
        ['approved','rejected','suspended'].filter(s => s !== a.status).map(s => '<option value="' + s + '">' + accountLabels[s] + '</option>').join('') +
        '</select></label><label>السبب للرفض أو الإيقاف<textarea name="reason" maxlength="500"></textarea></label>' +
        '<button>حفظ القرار</button></form>';
      return '<article class="panel"><h2>' + escape(a.full_name) + '</h2><p>' +
        [a.username && escape(a.username),adminCustomerContact(a.phone,a.full_name),a.email && escape(a.email)].filter(Boolean).join(' · ') + '</p><p>' +
        (admin ? 'أدمن' : 'زبون') + ' · ' + accountLabels[a.status] + '</p>' +
        (a.reason ? '<p>' + escape(a.reason) + '</p>' : '') +
        (a.status === 'pending' || !controls ? controls : '<details><summary>تغيير حالة الحساب</summary>' + controls + '</details>') + '</article>';
    }) : '<p>ماكو حسابات للعرض.</p>');
}
// A single linked account (#manage-accounts/<id>) is shown without the filter bar.
function accountList(rows, row) {
  if (route().param) return rows.map(row).join('');
  const groups = [['pending',accountLabels.pending],['approved',accountLabels.approved],['rejected',accountLabels.rejected],
    ['suspended',accountLabels.suspended],['admin','الأدمن']];
  return tabbedList('accounts',groups,rows,({account,is_admin}) => is_admin ? 'admin' : (accountLabels[account.status] ? account.status : 'pending'),row);
}

document.addEventListener('click',event => {
  const button = event.target.closest('[data-toggle-password]');
  if (!button) return;
  const field = document.getElementById(button.dataset.togglePassword);
  if (!field) return;
  field.type = field.type === 'password' ? 'text' : 'password';
  button.textContent = (field.type === 'text' ? 'إخفاء ' : 'إظهار ') + field.labels[0].textContent.trim();
});
