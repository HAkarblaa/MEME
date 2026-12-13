const adamApiOrigin = ['hakrb.cc','www.hakrb.cc','hakarblaa.github.io'].includes(location.hostname)
  ? 'https://adam.hakrb.cc' : location.origin;
const roleKey='adam-independent-auth-';
const managerPage=document.body.dataset.siteRole==='manager';
const authKey=roleKey+(managerPage?'manager':'customer');
const alternateKey=roleKey+(managerPage?'customer':'manager');
const legacyAuth=roleKey+'undefined';
if(localStorage.getItem(legacyAuth)){
  if(!localStorage.getItem(roleKey+'customer'))localStorage.setItem(roleKey+'customer',localStorage.getItem(legacyAuth));
  localStorage.removeItem(legacyAuth);
}
const roleBlocked=()=>!!localStorage.getItem(alternateKey);
const cloud = createAdamClient(adamApiOrigin,{
  auth:{storageKey:authKey,blocked:roleBlocked,onExpired:()=>location.reload()},
  global:{fetch:storeFetch}
});
let verifiedUser=null;
let checkingRole=false;
async function verifyRole(){
  const {session}=cloudResult(await cloud.auth.getSession());
  if(!session?.user)return null;
  const admin=cloudResult(await cloud.rpc('is_store_admin'))===true;
  if(admin!==managerPage){
    await cloud.auth.signOut().catch(()=>{});
    cloud.auth.clear();
    throw Error('نوع الحساب غير مناسب لهذه الصفحة. سجّل الدخول بالحساب الصحيح.');
  }
  return session.user;
}
async function recheckRole(){
  if(checkingRole||!cloudReady||!verifiedUser||document.hidden)return;
  checkingRole=true;
  try{
    const user=await verifyRole();
    if(user?.id!==verifiedUser.id){location.reload();return}
    if(!managerPage){
      const previous=accountReview?.status;
      await loadAccountReview(user);
      if(accountReview?.status!==previous)location.reload();
    }
    await refreshUnread();
  }catch{
    if(managerPage)showCloudGate('تعذّر التحقق من الجلسة. حدّث الصفحة.');
    else if(!localStorage.getItem(authKey))location.reload();
  }finally{checkingRole=false}
}
window.addEventListener('storage',e=>{
  if([authKey,alternateKey,null].includes(e.key))location.reload();
});
window.addEventListener('pageshow',e=>{if(e.persisted)recheckRole()});
document.addEventListener('visibilitychange',recheckRole);
setInterval(recheckRole,60000);
async function storeFetch(input,init = {}) {
  const timeout = AbortSignal.timeout(60000);
  try { return await fetch(input,{...init,signal:init.signal ? AbortSignal.any([init.signal,timeout]) : timeout}); }
  catch (error) {
    if (timeout.aborted) throw new Error('انتهت مهلة الاتصال. حدّث الصفحة قبل إعادة الحفظ.');
    throw error;
  }
}
let cloudRevision = 0;
let cloudReady = false;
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
  const generation=cloudGeneration;
  if (!state.profile) return;
  const rows = cloudResult(await cloud.from('orders')
    .select('id,created_at,customer_name,phone,delivery_address,province,delivery_iqd,status,order_items(catalog_id,product_name,shade,quantity,unit_price_iqd)')
    .order('created_at',{ascending:false}).limit(previewAsManager ? 1000 : 100));
  if(generation!==cloudGeneration || !cloudReady)return;
  ordersLoaded=true;
  state.orders = rows.map(row => {
    const items = row.order_items.map(item => ({
      id:item.catalog_id,name:item.product_name,shade:item.shade,qty:item.quantity,price:item.unit_price_iqd
    }));
    return {id:row.id,created_at:row.created_at,status:row.status,province:row.province || '',items,
      name:row.customer_name,phone:row.phone,address:row.delivery_address,
      total:items.reduce((total,item) => total+item.qty*item.price,row.delivery_iqd)};
  });
}

function showCloudGate(message = '') {
  cloudReady = false;
  verifiedUser=null;
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  clearInterval(timer);
  if (quickAddDialog.open) quickAddDialog.close();
  if (quickMenu.open) quickMenu.close();
  document.querySelector('nav').hidden = true;
  document.querySelector('.header-actions').hidden = true;
  view.innerHTML = accountForm(false,true);
  view.querySelector('[data-auth-message]').textContent = message;
}

let cloudGeneration=0;
let accountingLoaded=false;
let routeGeneration=0;
let ordersLoaded=false;
let accountsLoaded=false;

async function ensureAccounting(){
  if(!previewAsManager || !verifiedUser || !cloudReady || accountingLoaded)return;
  const generation=cloudGeneration;
  const row=cloudResult(await cloud.from('lamsa_workspace').select('revision,accounting').eq('id',true).single());
  if(generation!==cloudGeneration || !cloudReady || row.revision!==cloudRevision || !row.accounting)
    throw Error('تغيّرت بيانات المتجر. حدّث الصفحة قبل المتابعة.');
  operations=row.accounting;
  accountingLoaded=true;
}

async function renderCloudRoute(scroll=false){
  const generation=++routeGeneration;
  const {path,param}=route();
  const tasks=[];
  if(previewAsManager){
    if(path==='operations')tasks.push(ensureAccounting());
    if(path==='manage-accounts')tasks.push(refreshAccountList());
    if(path==='audit')tasks.push(refreshAudit());
  }else if(path==='favorites'||path==='saved-searches'){
    tasks.push(loadSyncedLists(path==='saved-searches'));
  }
  if(path==='notifications')tasks.push(loadInbox());
  if(['orders','order'].includes(path))tasks.push(refreshCloudOrders());
  if(tasks.length){
    view.innerHTML='<section class="startup" role="status" aria-label="تحميل البيانات"><div></div><div></div></section>';
    try{await Promise.all(tasks)}
    catch(error){
      if(generation!==routeGeneration || !cloudReady)return;
      view.innerHTML='<section class="panel" role="alert">'+escape(error.message)+' <a class="button" href="">إعادة المحاولة</a></section>';
      return;
    }
  }
  if(generation!==routeGeneration || !cloudReady)return;
  render(scroll);
  if(!previewAsManager && path==='product' && accountReview?.status==='approved' && !favoritesLoaded){
    const button=view.querySelector('[data-favorite]');
    if(button){
      button.disabled=true;
      void loadSyncedLists().then(()=>{
        if(generation!==routeGeneration || !button.isConnected)return;
        button.textContent=translate(state.favorites.includes(param)?'♥ إزالة من المفضلة':'♡ إضافة للمفضلة');
        button.disabled=false;
      }).catch(error=>{if(button.isConnected)notify(error.message)});
    }
  }
  if(previewAsManager && path==='manage' && !param){
    // Dashboard counters must never delay navigation or replace a form being edited.
    const tile=selector=>view.querySelector('.admin-dashboard [href="#'+selector+'"] span');
    const update=(target,text)=>{
      if(generation===routeGeneration && cloudReady && tile(target))tile(target).textContent=text;
    };
    void refreshCloudOrders().then(()=>update('orders',orderSummary()))
      .catch(()=>update('orders','فتح الطلبات'));
    void refreshAccountList().then(()=>update('manage-accounts',accountSummary()))
      .catch(()=>update('manage-accounts','فتح الحسابات'));
  }
}

async function loadCloud() {
  const generation=++cloudGeneration;
  ++routeGeneration;
  cloudReady=false;
  accountingLoaded=ordersLoaded=accountsLoaded=false;
  state.orders=[];
  state.profile=null;
  reviewAccounts=[];
  inbox=[];sendResult='';showUnread(0);
  accountReview=null;
  if(view.dataset.page){
    view.innerHTML='<section class="startup" role="status" aria-label="تحميل المتجر"><div></div><div></div><i></i><i></i><i></i></section>';
  }
  if (previewAsManager && !localStoreBackup) {
    let settings = state.settings;
    try { settings = JSON.parse(localStorage.getItem(legacyStoreKey))?.settings || settings; } catch {}
    localStoreBackup = structuredClone({catalog:catalogLists,accounting:operations,settings});
  }

  try {
    verifiedUser=null;
    if(localStorage.getItem(authKey)&&roleBlocked()){
      cloudReady=false;
      document.querySelector('nav').hidden=true;
      document.querySelector('.header-actions').hidden=true;
      view.innerHTML='<section class="panel"><p>توجد جلستان سابقتان. سجّل الخروج من إحداهما قبل المتابعة.</p><button data-end-role>تسجيل خروج '+(managerPage?'الإدارة':'الزبون')+'</button> <a href="'+(managerPage?'./':'./admin.html')+'">فتح خيار الخروج من الحساب الآخر</a></section>';
      const button=view.querySelector('[data-end-role]');
      button.onclick=async()=>{
        button.disabled=true;
        try{await detachDevice();cloudResult(await cloud.auth.signOut());location.reload()}
        catch(error){notify(error.message);button.disabled=false}
      };
      return;
    }
    if(!localStorage.getItem(authKey)&&roleBlocked()){
      if(!managerPage&&new URLSearchParams(location.search).has('launch')){
        location.replace('./admin.html#manage');
        return;
      }
      if(managerPage || new URLSearchParams(location.search).get('view')!=='customer'){
        cloudReady=false;
        document.querySelector('nav').hidden=true;
        document.querySelector('.header-actions').hidden=true;
        view.innerHTML='<section class="panel"><p>سجّل الخروج من الحساب الحالي قبل تغيير نوع الحساب.</p><a class="button" href="'+(managerPage?'./#account':'./admin.html#manage')+'">العودة للحساب الحالي</a></section>';
        return;
      }
    }
    // The anonymous catalog can start immediately. Private queries still require a verified role.
    if(!previewAsManager)void showStorePreview(generation);
    const storefront=previewAsManager ? null : (window.takeInitialCatalog
      ? window.takeInitialCatalog().then(first=>first || cloud.storefront())
      : cloud.storefront());
    const user=await verifyRole();
    if(generation!==cloudGeneration)return;
    verifiedUser=user;
    state.profile = user ? {name:user.user_metadata?.name || user.email,identifier:user.email,address:user.user_metadata?.address || ''} : null;
    let snapshot;
    if (previewAsManager) {
      if (!user) { showCloudGate(); return; }
      const [workspace,publicStore]=await Promise.all([
        cloud.from('lamsa_workspace').select('revision,catalog,settings').eq('id',true).single(),
        cloud.storefront()
      ]);
      if(generation!==cloudGeneration)return;
      const row=cloudResult(workspace);
      cloudRevision=row.revision;
      // Older Adam adapters return the whole row even when a projection was requested.
      if(row.accounting){operations=row.accounting;accountingLoaded=true}
      snapshot={...row.catalog,settings:row.settings,reservations:cloudResult(publicStore).reservations};
    } else {
      await loadAccountReview(user);
      if(generation!==cloudGeneration)return;
      if(accountReview?.status==='suspended'){
        await cloud.auth.signOut();
        cloud.auth.clear();
        location.reload();
        return;
      }
      snapshot=cloudResult(await storefront);
    }
    if(generation!==cloudGeneration)return;
    if(!Array.isArray(snapshot.reservations))throw Error('تعذّر تحديث المخزون.');
    cloudReservations=snapshot.reservations;
    for (const [key,list] of Object.entries(catalogLists)) list.splice(0,list.length,...snapshot[key]);
    state.settings = storeSettings(snapshot.settings);
    const activeIds = new Set(products.filter(product => !product.deleted).map(product => product.id));
    state.cart = state.cart.filter(line => activeIds.has(line.id));
    resetSyncedLists();
    state.favorites = state.favorites.filter(id => activeIds.has(id));
    cloudReady = true;
    document.querySelector('nav').hidden = false;
    document.querySelector('.header-actions').hidden = false;
    if(!previewAsManager)void cachePublicStore(snapshot.products);
    await renderCloudRoute();
    if(generation!==cloudGeneration || !cloudReady)return;
    void checkNotificationOnboarding();
    if(route().path!=='notifications')void refreshUnread();
  } catch (error) {
    if(generation!==cloudGeneration)return;
    cloudReady=false;
    ++cloudGeneration;
    console.error(error);
    if(previewAsManager)showCloudGate(error.message||'تعذّر تحميل الإدارة.');
    else if(!localStorage.getItem(authKey)&&error.message.includes('نوع الحساب')){view.innerHTML=accountForm(false);view.querySelector('[data-auth-message]').textContent=error.message;}
    else view.innerHTML = '<section class="panel"><h1>تعذّر تحميل المتجر</h1><a class="button" href="">إعادة المحاولة</a></section>';
  }
}
