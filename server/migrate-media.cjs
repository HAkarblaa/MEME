// Run alongside adam-live. No direct database writes and no customer or order mutations.
const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {createHash,randomUUID}=require('node:crypto');
const {prepareCatalogMedia}=require('../catalog-media.js');
const service='http://127.0.0.1:18002';
const workspace='/api/data/lamsa_workspace';
const readSpec={op:'read',fields:'*',filters:[['id',true]],single:'one'};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

function validUrl(src){
  return typeof src==='string' && /^https:\/\/adam\.hakrb\.cc\/storage\/v1\/object\/public\/lamsa-catalog\/[a-f0-9-]{36}\.(webp|png)$/.test(src);
}
function apiClient(token){
  if(!token)throw Error('Missing ADAM_ADMIN_TOKEN');
  return async (route,data={})=>{
    const binary=data instanceof Blob;
    const response=await fetch(service+route,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
      headers:{Authorization:'Bearer '+token,'Content-Type':binary?data.type:'application/json'},
      body:binary?data:JSON.stringify(data)
    });
    if(!response.ok)throw Error(route+' returned '+response.status);
    return response.json();
  };
}
async function publicRead(url){
  if(!validUrl(url))throw Error('Unexpected media origin');
  const reply=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(!reply.ok)throw Error('Public image unavailable: '+reply.status);
  return reply.blob();
}
function sharpCodec(){
  const sharp=require('sharp');
  async function image(blob){
    return sharp(Buffer.from(await blob.arrayBuffer()),{failOn:'warning',limitInputPixels:40000000});
  }
  return {
    async thumbnail(blob){
      const data=await (await image(blob)).rotate().resize({width:320,height:320,fit:'inside',withoutEnlargement:true})
        .webp({quality:76}).toBuffer();
      return new Blob([data],{type:'image/webp'});
    },
    async decode(blob){
      const decoder=await image(blob);
      const meta=await decoder.metadata();
      if('image/'+meta.format!==blob.type)throw Error('Mismatched image content');
      await decoder.stats();
      return meta;
    }
  };
}
async function migrate({api,directory,apply=false,codec,read=publicRead}){
  if(!directory || !path.isAbsolute(directory))throw Error('An absolute private backup directory is required');
  if(await api('/api/rpc/is_store_admin')!==true)throw Error('Admin role required');
  const row=await api(workspace,readSpec);
  if(!Number.isSafeInteger(row?.revision)||!Array.isArray(row.catalog?.products)||
     !Array.isArray(row.catalog.categories)||!Array.isArray(row.catalog.banners))throw Error('Unexpected workspace');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const backup=path.join(directory,'workspace-'+row.revision+'-'+randomUUID()+'.json');
  const raw=JSON.stringify(row);
  fs.writeFileSync(backup,raw,{mode:0o600,flag:'wx',flush:true});
  const saved=fs.readFileSync(backup);
  if(hash(saved)!==hash(raw) || !isDeepStrictEqual(JSON.parse(saved),row))throw Error('Backup verification failed');
  const summary={backup,sha256:hash(saved),revision:row.revision,products:row.catalog.products.length,
    before:Buffer.byteLength(JSON.stringify(row.catalog)),applied:false};
  if(!apply)return summary;
  const result=await prepareCatalogMedia(row.catalog,{
    ...(codec||sharpCodec()),read,validUrl,backfill:true,
    upload:async blob=>(await api('/api/media',blob)).url
  });
  const {catalog,originals,thumbnails,verified}=result;
  if(/data:image\//i.test(JSON.stringify(catalog)))throw Error('Unmigrated inline images, no records changed');
  Object.assign(summary,{originals,thumbnails,verified,after:Buffer.byteLength(JSON.stringify(catalog))});
  if(isDeepStrictEqual(catalog,row.catalog))return summary;
  // Verify everything again against the source revision before the single conditional write.
  if(!isDeepStrictEqual(await api(workspace,readSpec),row))throw Error('Workspace changed during migration');
  const revision=row.revision+1;
  const updated=await api(workspace,{op:'update',fields:'revision',single:'optional',
    filters:[['id',true],['revision',row.revision]],values:{revision,catalog}});
  if(updated?.revision!==revision)throw Error('Revision conflict or unconfirmed update. Inspect the workspace before retrying.');
  const after=await api(workspace,readSpec);
  if(after.revision!==revision || !isDeepStrictEqual(after.catalog,catalog) ||
     !isDeepStrictEqual(after.accounting,row.accounting)||!isDeepStrictEqual(after.settings,row.settings))
    throw Error('Post-write verification failed. Inspect the backup and current revision before recovery.');
  return {...summary,revision,applied:true};
}
module.exports={migrate};
if(require.main===module){
  const apply=process.argv.includes('--apply');
  migrate({directory:process.env.MEME_BACKUP_DIR,apply,api:apiClient(process.env.ADAM_ADMIN_TOKEN)})
    .then(result=>console.log(JSON.stringify(result,null,2)))
    .catch(error=>{console.error(error.message);process.exitCode=1});
}
