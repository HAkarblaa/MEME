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
  if (!state.profile) return;
  const rows = cloudResult(await cloud.from('orders')
    .select('id,created_at,customer_name,phone,delivery_address,province,delivery_iqd,status,order_items(catalog_id,product_name,shade,quantity,unit_price_iqd)')
    .order('created_at',{ascending:false}).limit(previewAsManager ? 1000 : 100));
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

async function loadCloud() {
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
    const user=await verifyRole();
    verifiedUser=user;
    inbox=[];sendResult='';showUnread(0);
    state.profile = user ? {name:user.user_metadata?.name || user.email,identifier:user.email,address:user.user_metadata?.address || ''} : null;
    state.orders = [];
    await loadAccountReview(user);
    if(accountReview?.status==='suspended'){
      await cloud.auth.signOut();
      cloud.auth.clear();
      location.reload();
      return;
    }
    let snapshot;
    if (previewAsManager) {
      if (!user) { showCloudGate(); return; }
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
    state.settings = storeSettings(snapshot.settings);
    const activeIds = new Set(products.filter(product => !product.deleted).map(product => product.id));
    state.cart = state.cart.filter(line => activeIds.has(line.id));
    try { await loadSyncedLists(); } catch (error) { notify(error.message); }
    state.favorites = state.favorites.filter(id => activeIds.has(id));
    try { await refreshCloudOrders(); } catch (error) { notify(error.message); }
    cloudReady = true;
    void refreshUnread();
    document.querySelector('nav').hidden = false;
    document.querySelector('.header-actions').hidden = false;
    if (previewAsManager && ['manage','manage-accounts'].includes(route().path)) await refreshAccountList().catch(error=>notify(error.message));
    if (route().path === 'audit' && previewAsManager) await refreshAudit();
    if (route().path === 'notifications') await loadInbox();
    render();
    void checkNotificationOnboarding();
  } catch (error) {
    console.error(error);
    if(previewAsManager)showCloudGate(error.message||'تعذّر تحميل الإدارة.');
    else if(!localStorage.getItem(authKey)&&error.message.includes('نوع الحساب')){view.innerHTML=accountForm(false);view.querySelector('[data-auth-message]').textContent=error.message;}
    else view.innerHTML = '<section class="panel"><h1>تعذّر تحميل المتجر</h1><a class="button" href="">إعادة المحاولة</a></section>';
  }
}
