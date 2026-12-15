// Messages between signed-in customers and the admin: who may read and write, unread counts and alerts.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createChat}=require('../server/chat.cjs');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'meme-chat-'));
const alerts=[];
let approved=true,clock=Date.parse('2026-12-15T10:00:00Z');
const chat=createChat({directory,isAdmin:async u=>u==='boss',canWrite:async()=>approved,
  alert:async a=>{alerts.push(a)},now:()=>new Date(clock)});
(async()=>{
  await assert.rejects(chat.request({op:'send',body:'hi'},null),{status:401});
  const sent=await chat.request({op:'send',body:'  عندي سؤال عن الروج  '},'c1');
  assert.equal(sent.body,'عندي سؤال عن الروج');
  assert.deepEqual(alerts.at(-1),{admin:true,owner:null,id:'chat:1',title:'رسالة من زبون',body:'عندي سؤال عن الروج',route:'#messages/c1'});
  await chat.request({op:'send',body:'سؤال ثاني'},'c2');
  assert.equal((await chat.request({op:'unread'},'boss')).count,2);
  const threads=await chat.request({op:'threads'},'boss');
  assert.deepEqual(threads.map(t=>[t.customer,t.unread]),[['c2',1],['c1',1]]);
  // A customer sees only their own thread and cannot list others or write for someone else.
  assert.deepEqual((await chat.request({op:'thread'},'c2')).map(m=>m.body),['سؤال ثاني']);
  await assert.rejects(chat.request({op:'threads'},'c1'),{status:400});
  await chat.request({op:'send',body:'x',customer:'c2'},'c1');
  assert.deepEqual((await chat.request({op:'thread'},'c2')).map(m=>m.body),['سؤال ثاني']);
  // The admin reads (marking read) and replies; the customer gets an alert and an unread count.
  assert.deepEqual((await chat.request({op:'thread',customer:'c1'},'boss')).map(m=>m.body),['عندي سؤال عن الروج','x']);
  assert.equal((await chat.request({op:'unread'},'boss')).count,1);
  await chat.request({op:'send',body:'متوفر بثلاث درجات',customer:'c1'},'boss');
  assert.deepEqual(alerts.at(-1),{admin:false,owner:'c1',id:'chat:4',title:'رد من المتجر',body:'متوفر بثلاث درجات',route:'#messages'});
  assert.equal((await chat.request({op:'unread'},'c1')).count,1);
  const mine=await chat.request({op:'thread'},'c1');
  assert.deepEqual(mine.map(m=>m.fromAdmin),[false,false,true]);
  assert.equal((await chat.request({op:'unread'},'c1')).count,0);
  await assert.rejects(chat.request({op:'send',body:'x'},'boss'),{status:400});
  // Unapproved accounts, empty or long messages and floods are refused.
  approved=false;
  await assert.rejects(chat.request({op:'send',body:'x'},'c3'),{status:403});
  approved=true;
  await assert.rejects(chat.request({op:'send',body:'   '},'c3'),{status:400});
  await assert.rejects(chat.request({op:'send',body:'a'.repeat(1001)},'c3'),{status:400});
  for(let i=0;i<28;i++)await chat.request({op:'send',body:'m'+i},'c1');
  await assert.rejects(chat.request({op:'send',body:'too many'},'c1'),{status:429});
  clock+=3600001;
  await chat.request({op:'send',body:'after an hour'},'c1');
  // Photos, voice notes and videos: checked by content, attachable only by their uploader, once.
  const webp=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WEBPVP8 '),Buffer.alloc(20)]);
  const webm=Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.alloc(20)]);
  await assert.rejects(chat.upload(webp,'image/webp',null),{status:401});
  await assert.rejects(chat.upload(webm,'image/webp','c2'),{status:400});
  await assert.rejects(chat.upload(webp,'application/pdf','c2'),{status:400});
  await assert.rejects(chat.upload(Buffer.concat([Buffer.from([0,0,0,0]),Buffer.from('ftyp'),Buffer.alloc(31e6)]),'video/mp4','c2'),{status:400});
  const photo=await chat.upload(webp,'image/webp','c2');
  assert.match(photo.url,/^https:\/\/adam\.hakrb\.cc\/api\/meme\/chat-files\/[a-f0-9]{32}\.webp$/);
  assert.deepEqual(fs.readFileSync(path.join(directory,'chat-files',photo.file)),webp);
  await assert.rejects(chat.request({op:'send',file:photo.file},'c3'),{status:403});
  const withPhoto=await chat.request({op:'send',file:photo.file},'c2');
  assert.deepEqual(withPhoto.attachment,{kind:'image',url:photo.url});
  assert.equal(alerts.at(-1).body,'صورة');
  await assert.rejects(chat.request({op:'send',file:photo.file},'c2'),{status:403});
  const voice=await chat.upload(webm,'audio/webm;codecs=opus','boss');
  const reply=await chat.request({op:'send',file:voice.file,customer:'c2'},'boss');
  assert.equal(reply.attachment.kind,'audio');
  assert.equal(alerts.at(-1).body,'رسالة صوتية');
  // Only the admin can send a product card.
  const card=await chat.request({op:'send',product:'lipstick',customer:'c2'},'boss');
  assert.equal(card.product,'lipstick');
  assert.equal(alerts.at(-1).body,'أرسل لك منتج');
  await assert.rejects(chat.request({op:'send',product:'lipstick'},'c2'),{status:400});
  const c2=(await chat.request({op:'threads'},'boss')).find(t=>t.customer==='c2');
  assert.equal(c2.body,'منتج');assert.ok(c2.total>=4&&c2.firstAt);
  // Visitors without an account: a device key, a name and phone, their own thread, and limits.
  const g1='g-'+'a'.repeat(32),g2='g-'+'b'.repeat(32);
  await assert.rejects(chat.request({op:'send',body:'hi'},null),{status:401});
  await assert.rejects(chat.request({op:'send',body:'hi',guest:'g-short'},null),{status:401});
  await assert.rejects(chat.request({op:'send',body:'hi',guest:g1},null),{status:400});
  await assert.rejects(chat.request({op:'send',body:'hi',guest:g1,name:'سارة',phone:'12'},null),{status:400});
  const gm=await chat.request({op:'send',body:'عندكم توصيل للبصرة؟',guest:g1,name:'سارة',phone:'0770 123 4567',endpoint:'https://fcm.googleapis.com/fcm/send/abc'},null,{ip:'1.1.1.1'});
  assert.equal(gm.body,'عندكم توصيل للبصرة؟');
  assert.equal(alerts.at(-1).title,'رسالة من زائر');assert.equal(alerts.at(-1).route,'#messages/'+g1);
  await chat.request({op:'send',body:'وكم سعر التوصيل؟',guest:g1},null,{ip:'1.1.1.1'});
  assert.deepEqual(await chat.request({op:'profile',guest:g1},null),{name:'سارة',phone:'07701234567'});
  assert.equal((await chat.request({op:'thread',guest:g2},null)).length,0);
  const gt=(await chat.request({op:'threads'},'boss')).find(t=>t.customer===g1);
  assert.equal(gt.guestName,'سارة');assert.equal(gt.guestPhone,'07701234567');
  // The admin's reply reaches only the visitor's own device and is hidden from other inboxes.
  await chat.request({op:'send',body:'نعم، 5000 دينار',customer:g1},'boss');
  assert.deepEqual(alerts.at(-1),{admin:false,owner:'guest:'+g1,endpoint:'https://fcm.googleapis.com/fcm/send/abc',id:alerts.at(-1).id,title:'رد من المتجر',body:'نعم، 5000 دينار',route:'#messages'});
  assert.equal((await chat.request({op:'unread',guest:g1},null)).count,1);
  assert.deepEqual((await chat.request({op:'thread',guest:g1},null)).map(m=>m.fromAdmin),[false,false,true]);
  const gphoto=await chat.upload(webp,'image/webp',null,{guest:g1,ip:'1.1.1.1'});
  await assert.rejects(chat.request({op:'send',file:gphoto.file,guest:g2,name:'x y',phone:'07700000000'},null),{status:403});
  assert.equal((await chat.request({op:'send',file:gphoto.file,guest:g1},null)).attachment.kind,'image');
  // Many new visitor keys from one network address are stopped.
  for(let i=0;i<chat.limits.ip;i++)await chat.request({op:'send',body:'spam',guest:'g-'+String(i).padStart(32,'0'),name:'aa',phone:'07700000000'},null,{ip:'2.2.2.2'});
  await assert.rejects(chat.request({op:'send',body:'spam',guest:'g-'+'c'.repeat(32),name:'aa',phone:'07700000000'},null,{ip:'2.2.2.2'}),{status:429});
  // A failing push never loses the message.
  const quiet=createChat({directory:fs.mkdtempSync(path.join(os.tmpdir(),'meme-chat-')),isAdmin:async()=>false,alert:async()=>{throw Error('down')}});
  const orig=console.error;console.error=()=>{};
  assert.equal((await quiet.request({op:'send',body:'still saved'},'c9')).body,'still saved');
  console.error=orig;
  assert.equal((await quiet.request({op:'thread'},'c9')).length,1);
  chat.close();quiet.close();
  console.log('PASS customer and admin messages, privacy, unread counts, alerts, approval and flood limits');
})();
