const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {interpret}=require('../server/assistant.cjs');
const source=file=>fs.readFileSync(file,'utf8');
const tokens=new Map();
let active=true,admin=true;
function browser(manager){
 const context=vm.createContext({URL,AbortSignal,location:{hostname:'localhost',origin:'https://localhost',reload(){}},
   window:{addEventListener(){}},document:{body:{dataset:{siteRole:manager?'manager':'customer'}},addEventListener(){}},setInterval(){},
   localStorage:{getItem:k=>tokens.get(k),setItem:(k,v)=>tokens.set(k,v),removeItem:k=>tokens.delete(k)},
   fetch:async(url,options)=>{
     if(url.pathname.endsWith('/login'))return Response.json({session:{access_token:'sample'}});
     if(url.pathname.endsWith('/lamsa_storefront')){
       assert.equal(options.headers.Authorization,undefined);
       assert.equal(options.credentials,'omit');
       assert.equal(options.cache,'no-store');
       return Response.json({products:[]});
     }
     assert.equal(options.headers.Authorization,'Bearer sample');
     if(!active)return Response.json({error:'expired'},{status:401});
     if(url.pathname.endsWith('/session'))return Response.json({session:{user:{id:'test'}}});
     return Response.json(admin);
   }});
 return vm.runInContext(source('adam-api.js')+'\n'+source('cloud.js')+'\n;({cloud,verifyRole})',context);
}
(async()=>{
 const manager=browser(true);
 await manager.cloud.auth.signInWithPassword({});
 assert.equal((await browser(true).verifyRole()).id,'test');
 assert.ok((await browser(false).cloud.auth.signInWithPassword({})).error);
 admin=false;
 await assert.rejects(browser(true).verifyRole());
 assert.equal(tokens.size,0);
 const shopper=browser(false);
 await shopper.cloud.auth.signInWithPassword({});
 assert.deepEqual((await shopper.cloud.storefront()).data,{products:[]});
 assert.equal((await browser(false).verifyRole()).id,'test');
 assert.ok((await browser(true).cloud.auth.signInWithPassword({})).error);
 await shopper.cloud.auth.signOut();
 assert.equal(tokens.size,0);
 admin=true;
 await browser(true).cloud.auth.signInWithPassword({});
 active=false;
 await assert.rejects(browser(true).verifyRole(),/expired/);
 assert.equal(tokens.size,0);
 console.log('PASS role isolation, session restoration, revocation, logout and HTTP 401 expiry');
 const photo={mimeType:'image/png',data:'YWJj'},voice={mimeType:'audio/webm',data:'YWJj'};
 const env={HA_AI_BASE_URL:'https://example.invalid/v1',HA_AI_API_KEY:'test',HA_AI_MODEL:'vision',HA_TRANSCRIPTION_MODEL:'audio'};
 const calls=[];
 const options={user:'sample',admin:true,env,send:async(url,req)=>{
   calls.push(url);
   if(url.endsWith('transcriptions'))return Response.json({text:'الكمية ١٢'});
   const body=JSON.parse(req.body);
   assert.ok(!req.body.includes('customers'));
   if(body.messages[1].content.length>1)assert.ok(body.messages[1].content[1].image_url.url.endsWith(photo.data));
   return Response.json({choices:[{message:{content:JSON.stringify({name:'Sample',brand:'MEME',stock:12,price:5000,purchaseCost:88,searchTerms:'Sample'})}}]});
 }};
 const input={mode:'draft',query:'سعر البيع ٥٠٠٠',voice,photo};
 await assert.rejects(interpret(input,{...options,admin:false}),{status:403});
 await assert.rejects(interpret(input,{...options,env:{}}),/HA_AI_BASE_URL, HA_AI_API_KEY, HA_AI_MODEL, HA_TRANSCRIPTION_MODEL/);
 const result=await interpret(input,options);
 assert.equal(result.stock,12);assert.equal(result.price,5000);assert.equal(result.purchaseCost,undefined);
 assert.equal((await interpret({mode:'draft',photo},options)).stock,undefined);
 assert.equal((await interpret({mode:'draft',voice},options)).stock,12);
 assert.equal((await interpret({mode:'search',photo},{...options,admin:false})).searchTerms,'Sample');
 console.log('PASS mock voice, image, combined instructions, missing numbers, role denial, missing AI settings');
})();
