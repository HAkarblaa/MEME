// A reply to a visitor is pushed only to the device they wrote from and stays out of other inboxes.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMeme}=require('../server/meme.cjs');
const sent=[];
const meme=createMeme({directory:fs.mkdtempSync(path.join(os.tmpdir(),'meme-chat-push-')),isAdmin:async u=>u==='boss',
  deliver:async(sub,payload)=>{sent.push([sub.endpoint,JSON.parse(payload)]);return {statusCode:201}}});
const device=id=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+id,keys:{p256dh:crypto.createECDH('prime256v1').generateKeys().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}});
(async()=>{
  const visitor=device('visitor'),other=device('other');
  await meme.request({op:'add',subscription:visitor});
  await meme.request({op:'add',subscription:other});
  const g='g-'+'a'.repeat(32);
  await meme.alert({admin:false,owner:'guest:'+g,endpoint:visitor.endpoint,id:'chat:7',title:'رد من المتجر',body:'أهلاً',route:'#messages'});
  assert.deepEqual(sent.map(([e])=>e),[visitor.endpoint]);
  assert.equal(sent[0][1].route,'#messages');
  assert.ok(!(await meme.request({op:'inbox'},null)).some(n=>n.title==='رد من المتجر'),'hidden from shared inbox');
  assert.throws(()=>meme.alert({admin:true,owner:null,endpoint:visitor.endpoint,id:'chat:8',title:'x',body:'x',route:'#messages'}));
  assert.throws(()=>meme.alert({admin:false,owner:'c1',endpoint:visitor.endpoint,id:'chat:9',title:'x',body:'x',route:'#messages'}));
  meme.close();
  console.log('PASS visitor chat replies reach only their device');
})();
