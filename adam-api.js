function createAdamClient(origin, options) {
  const key=options.auth.storageKey;
  let token=localStorage.getItem(key);
  async function request(path, data, contentType='application/json') {
    try {
      const response=await options.global.fetch(new URL(path,origin),{
        method:'POST',
        headers:{'Content-Type':contentType,...(token?{Authorization:'Bearer '+token}:{})},
        body:contentType==='application/json'?JSON.stringify(data??{}):data,
      });
      const result=await response.json();
      return response.ok?{data:result,error:null}:{data:null,error:{message:result.error||'تعذّر تنفيذ الطلب.'}};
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
    const result=await request('/api/auth/'+action,data);
    if(result.data?.session) updateToken(result.data.session.access_token);
    return result;
  }
  return {
    apiOrigin:origin,
    from:table=>new Query(table),
    rpc:(name,data)=>request('/api/rpc/'+name,data),
    auth:{
      getSession:async()=>{
        if(!token) return {data:{session:null},error:null};
        const result=await request('/api/auth/session');
        if(result.data && !result.data.session) updateToken(null);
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
    uploadPhoto:blob=>request('/api/media',blob,blob.type),
  };
}
