const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {migrate}=require('../server/migrate-media.cjs');
const inline='data:image/webp;base64,'+fs.readFileSync('skin.webp').toString('base64');
const original={id:true,revision:18,accounting:{entries:[{private:'ledger'}]},settings:{name:'MEME'},
  catalog:{categories:[['face','Face',inline]],banners:[{image:'face',gallery:[inline]}],
    products:[{id:'p',name:'test',stock:12,purchaseCost:100,image:inline,gallery:[inline],detail:inline}]}};
async function trial(mode){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'meme-migration-'));
  let row=structuredClone(original),writes=0,reads=0;
  const images=new Map();
  async function api(route,data){
    if(route==='/api/rpc/is_store_admin')return mode!=='unauthorized';
    if(route==='/api/media'){
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory,fs.readdirSync(directory)[0]))),original);
      const url='https://adam.hakrb.cc/storage/v1/object/public/lamsa-catalog/'+crypto.randomUUID()+'.webp';
      images.set(url,data);return {url};
    }
    assert.equal(route,'/api/data/lamsa_workspace');
    if(data.op==='read'){
      reads++;
      if(reads===2 && mode==='stale')row.revision++;
      return structuredClone(row);
    }
    assert.equal(data.op,'update');
    assert.deepEqual(data.filters,[['id',true],['revision',18]]);
    assert.deepEqual(Object.keys(data.values).sort(),['catalog','revision']);
    assert.equal(images.size,2);
    if(mode==='conflict')return null;
    writes++;
    Object.assign(row,data.values);
    return {revision:row.revision};
  }
  // Test the transactional flow independently of the native codec. Chrome tests the real resize.
  const codec={
    thumbnail:async()=>new Blob([fs.readFileSync('lip-0.webp')],{type:'image/webp'}),
    decode:async()=>({width:100,height:100})
  };
  const read=async url=>mode==='corrupt'?new Blob(['broken'],{type:'image/webp'}):images.get(url);
  const options={api,read,directory,codec,apply:mode!=='dry'};
  try{
    if(['unauthorized','stale','conflict','corrupt'].includes(mode)){
      await assert.rejects(migrate(options),/Admin role|changed during|conflict|verification failed/);
      assert.equal(writes,0);
      assert.deepEqual(row.catalog,original.catalog);
    }else{
      const result=await migrate(options);
      if(mode==='dry'){
        assert.equal(writes,0);assert.equal(images.size,0);assert(!result.applied);
      }else{
        assert.equal(result.verified,2);
        assert.equal(row.revision,19);
        assert(!JSON.stringify(row.catalog).includes('base64'));
        assert.equal(row.catalog.products[0].image,row.catalog.banners[0].gallery[0]);
        assert.equal(row.catalog.products[0].stock,12);
        assert.deepEqual(row.accounting,original.accounting);
        assert.equal((await migrate(options)).applied,false);
        assert.equal(writes,1);
      }
    }
    console.log('PASS migration',mode);
  }finally{fs.rmSync(directory,{recursive:true,force:true})}
}
(async()=>{for(const mode of ['dry','unauthorized','corrupt','stale','conflict','apply'])await trial(mode)})();
