const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {interpret}=require('../server/assistant.cjs');
const source=file=>fs.readFileSync(file,'utf8');
const tokens=new Map();
let active=true,admin=true;
let reloads=0;
function browser(manager,search=''){
 const context=vm.createContext({URL,URLSearchParams,AbortSignal,history:{replaceState(){}},
   location:{hostname:'localhost',origin:'https://localhost',pathname:'/',search,reload(){reloads++}},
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
 const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
 await browser(true).cloud.auth.signInWithPassword({});
 assert.equal((await browser(true).verifyRole()).id,'test');
 assert.equal(tokens.get('meme-site-role'),'manager');
 // One sign-in: the page follows the server's role instead of signing out.
 admin=false;
 void browser(true).verifyRole();await tick();
 assert.equal(tokens.get('meme-site-role'),'customer');
 assert.equal(reloads,1);
 assert.equal(tokens.get('adam-independent-auth-session'),'sample');
 const shopper=browser(false);
 assert.deepEqual((await shopper.cloud.storefront()).data,{products:[]});
 assert.equal((await browser(false).verifyRole()).id,'test');
 admin=true;
 void browser(false).verifyRole();await tick();
 assert.equal(tokens.get('meme-site-role'),'manager');
 assert.equal(reloads,2);
 // The admin's "store preview" tab browses as a guest and never sends the admin session.
 assert.equal(await browser(false,'?view=customer').verifyRole(),null);
 assert.ok((await browser(false,'?view=customer').cloud.auth.signInWithPassword({})).error);
 await shopper.cloud.auth.signOut();
 assert.equal(tokens.get('adam-independent-auth-session'),undefined);
 // A signed-out admin page falls back to the customer sign-in.
 void browser(true).verifyRole();await tick();
 assert.equal(tokens.get('meme-site-role'),'customer');
 await browser(false).cloud.auth.signInWithPassword({});
 active=false;
 await assert.rejects(browser(false).verifyRole(),/expired/);
 assert.equal(tokens.get('adam-independent-auth-session'),undefined);
 console.log('PASS one sign-in, role switching, store preview, logout and HTTP 401 expiry');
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
