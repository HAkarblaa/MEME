function createAdamClient(origin, options) {
  const key=options.auth.storageKey;
  let token=localStorage.getItem(key);
  async function request(path, data, contentType='application/json', anonymous=false) {
    const sessionToken=anonymous?null:token;
    try {
      const response=await options.global.fetch(new URL(path,origin),{
        method:'POST',cache:'no-store',credentials:'omit',
        headers:{'Content-Type':contentType,...(sessionToken?{Authorization:'Bearer '+sessionToken}:{})},
        body:contentType==='application/json'?JSON.stringify(data??{}):data,
      });
      if(response.status===401 && sessionToken && token===sessionToken && !path.endsWith('/login')){
        updateToken(null);
        options.auth.onExpired?.();
      }
      const result=await response.json().catch(()=>({error:'الخدمة غير متوفرة حالياً.'}));
      return response.ok?{data:result,error:null}:{data:null,error:{status:response.status,message:result.error||'تعذّر تنفيذ الطلب.'}};
    } catch(error){return {data:null,error:{message:error.message}};}
  }
  function updateToken(value) {
    token=value||null;
    if(token) localStorage.setItem(key,token);
    else localStorage.removeItem(key);
  }
  class Query {
    constructor(table){this.table=table;this.spec={op:'read',filters:[]};}
    select(fields){this.spec.fields=fields;return this;}
    eq(field,value){this.spec.filters.push([field,value]);return this;}
    limit(value){this.spec.limit=value;return this;}
    order(field,{ascending=true}={}){this.spec.order={field,asc:ascending};return this;}
    range(from,to){this.spec.offset=from;this.spec.limit=to-from+1;return this;}
    single(){this.spec.single='one';return this;}
    maybeSingle(){this.spec.single='optional';return this;}
    insert(values){this.spec.op='insert';this.spec.values=values;return this;}
    update(values){this.spec.op='update';this.spec.values=values;return this;}
    upsert(values){this.spec.op='upsert';this.spec.values=values;return this;}
    delete(){this.spec.op='delete';return this;}
    then(resolve,reject){return request('/api/data/'+this.table,this.spec).then(resolve,reject);}
  }
  async function authenticate(action,data) {
    if(token||options.auth.blocked?.())return {error:{message:'سجّل الخروج من الحساب الحالي أولاً.'}};
    const result=await request('/api/auth/'+action,data);
    if(result.data?.session){
      if(options.auth.blocked?.())return {error:{message:'هناك جلسة أخرى مفتوحة.'}};
      updateToken(result.data.session.access_token);
    }
    return result;
  }
  return {
    apiOrigin:origin,
    storefront:()=>request('/api/rpc/lamsa_storefront',{},'application/json',true),
    from:table=>new Query(table),
    rpc:(name,data)=>request('/api/rpc/'+name,data),
    auth:{
      clear:()=>updateToken(null),
      getSession:async()=>{
        if(!token) return {data:{session:null},error:null};
        const result=await request('/api/auth/session');
        if(result.data && !result.data.session)updateToken(null);
        else if(result.data?.session?.access_token&&result.data.session.access_token!==token)updateToken(result.data.session.access_token);
        return result;
      },
      signInWithPassword:data=>authenticate('login',data),
      signUp:data=>authenticate('signup',data),
      updateUser:data=>request('/api/auth/profile',data),
      signOut:async()=>{
        const result=await request('/api/auth/logout');
        if(!result.error) updateToken(null);
        return result;
      },
    },
    push:data=>request('/api/meme/push',data),
    chat:data=>request('/api/meme/chat',data),
    // A visitor's device key travels in the query string, so no extra CORS header is needed.
    chatFile:(blob,guest)=>request('/api/meme/chat-file'+(guest?'?guest='+encodeURIComponent(guest):''),blob,blob.type),
    uploadVideo:blob=>request('/api/meme/video',blob,blob.type),
    uploadPhoto:blob=>request('/api/media',blob,blob.type),
  };
}
