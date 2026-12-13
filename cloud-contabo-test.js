const cloud = window.supabase?.createClient(
  'https://api.hakrb.cc',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk3MDk2NTE2LCJleHAiOjE5NTQ3NzY1MTZ9.hK8pzyqdhecE1RR3W0S_SonCe6Px64AVjxZt7L8FRdI',
  {auth:{storageKey:'lamsa-contabo-test-auth-' + document.body.dataset.siteRole},global:{fetch:storeFetch}}
);
async function storeFetch(input,init = {}) {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  const largeRead = (!init.method || init.method === 'GET') && url.pathname === '/rest/v1/lamsa_workspace';
  const timeout = AbortSignal.timeout(largeRead ? 90000 : 20000);
  try { return await fetch(input,{...init,signal:init.signal ? AbortSignal.any([init.signal,timeout]) : timeout}); }
  catch (error) {
    if (timeout.aborted) throw new Error('انتهت مهلة الاتصال. حدّث الصفحة قبل إعادة الحفظ.');
    throw error;
  }
}
let cloudRevision = 0;
let cloudReady = false;
let verifiedUser=null;
async function verifyRole(){
  const {session}=cloudResult(await cloud.auth.getSession());
  if(!session?.user)return null;
  if((cloudResult(await cloud.rpc('is_store_admin'))===true)!==previewAsManager)return null;
  return session.user;
}
let cloudSaving = false;
let cloudReservations = [];
let localStoreBackup;

function cloudResult(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function saveWorkspace(changes) {
  if (!cloudReady || !previewAsManager || cloudSaving) throw new Error('انتظر اكتمال الحفظ.');
  cloudSaving = true;
  try {
    const catalog = changes.catalog ? await uploadCatalogImages(changes.catalog) : undefined;
    if (catalog) changes = {...changes,catalog};
    const row = cloudResult(await cloud.from('lamsa_workspace')
      .update({...changes,revision:cloudRevision+1}).eq('id',true).eq('revision',cloudRevision)
      .select('revision').maybeSingle());
    if (!row) throw new Error('البيانات تحدّثت بجهاز ثاني. حدّث الصفحة وأعد التعديل.');
    cloudRevision = row.revision;
    return catalog;
  } finally { cloudSaving = false; }
}

async function refreshCloudOrders() {
  if (!state.profile) return;
  const rows = cloudResult(await cloud.from('orders')
    .select('id,customer_name,phone,delivery_address,province,delivery_iqd,status,order_items(catalog_id,product_name,shade,quantity,unit_price_iqd)')
    .order('created_at',{ascending:false}).limit(previewAsManager ? 1000 : 100));
  state.orders = rows.map(row => {
    const items = row.order_items.map(item => ({
      id:item.catalog_id,name:item.product_name,shade:item.shade,qty:item.quantity,price:item.unit_price_iqd
    }));
    return {id:row.id,status:row.status,province:row.province || '',items,
      name:row.customer_name,phone:row.phone,address:row.delivery_address,
      total:items.reduce((total,item) => total+item.qty*item.price,row.delivery_iqd)};
  });
}

function showCloudGate(message = '') {
  cloudReady = false;
  clearInterval(timer);
  if (quickAddDialog.open) quickAddDialog.close();
  if (quickMenu.open) quickMenu.close();
  document.querySelector('nav').hidden = true;
  document.querySelector('.header-actions').hidden = true;
  view.innerHTML = accountForm(false,true);
  view.querySelector('[data-auth-message]').textContent = message;
}

async function loadCloud() {
  if (previewAsManager && !localStoreBackup) {
    let settings = state.settings;
    try { settings = JSON.parse(localStorage.getItem(legacyStoreKey))?.settings || settings; } catch {}
    localStoreBackup = structuredClone({catalog:catalogLists,accounting:operations,settings});
  }

  try {
    const {session} = cloudResult(await cloud.auth.getSession());
    const user = session?.user;
    state.profile = user ? {name:user.user_metadata?.name || user.email,identifier:user.email,address:user.user_metadata?.address || ''} : null;
    state.orders = [];
    await loadAccountReview(user);
    let snapshot;
    if (previewAsManager) {
      if (!user) { showCloudGate(); return; }
      if (!cloudResult(await cloud.rpc('is_store_admin'))) {
        await cloud.auth.signOut();
        state.profile = null;
        showCloudGate('هذا الحساب ما عنده صلاحية الإدارة.');
        return;
      }
      const row = cloudResult(await cloud.from('lamsa_workspace').select('*').eq('id',true).single());
      cloudRevision = row.revision;
      operations = row.accounting;
      snapshot = {...row.catalog,settings:row.settings};
      cloudReservations = (await cloudResult(await cloud.rpc('lamsa_storefront'))).reservations;
    } else {
      snapshot = cloudResult(await cloud.rpc('lamsa_storefront'));
      cloudReservations = snapshot.reservations;
    }
    for (const [key,list] of Object.entries(catalogLists)) list.splice(0,list.length,...snapshot[key]);
    state.settings = {...defaultSettings,...snapshot.settings};
    const activeIds = new Set(products.filter(product => !product.deleted).map(product => product.id));
    state.cart = state.cart.filter(line => activeIds.has(line.id));
    try { await loadSyncedLists(); } catch (error) { notify(error.message); }
    state.favorites = state.favorites.filter(id => activeIds.has(id));
    try { await refreshCloudOrders(); } catch (error) { notify(error.message); }
    verifiedUser=user;
    cloudReady = true;
    document.querySelector('nav').hidden = false;
    document.querySelector('.header-actions').hidden = false;
    if (previewAsManager && route().path === 'manage-accounts') await refreshAccountList();
    if (route().path === 'audit' && previewAsManager) await refreshAudit();
    if (route().path === 'notifications') await loadInbox();
    render();
  } catch (error) {
    console.error(error);
    if (previewAsManager) showCloudGate(/timeout|مهلة|timed out/i.test(error.message)
      ? 'انتهت مهلة تحميل بيانات الإدارة. تأكّد من الاتصال وحدّث الصفحة.'
      : 'تعذّر تحميل الإدارة. تأكّد من إعداد الاتصال والصلاحيات.');
    else view.innerHTML = '<section class="panel"><h1>تعذّر تحميل المتجر</h1><a class="button" href="">إعادة المحاولة</a></section>';
  }
}
