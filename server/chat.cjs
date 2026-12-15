// Customer <-> admin messages for MEME. Mount inside the Adam API next to meme.cjs.
// userId must come from verified session middleware. Signed-in customers and visitors without
// an account can write; admins reply to a chosen conversation. Push alerts go through alert().
// A visitor is identified only by a random key kept on their device ("g-" + 32 hex), so the
// key is the secret that opens their conversation.
const path=require('node:path');
const fs=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const crypto=require('node:crypto');
const idPattern=/^[\w-]{1,100}$/;
const guestPattern=/^g-[a-f0-9]{32}$/;
const phonePattern=/^\+?[0-9]{8,15}$/;
// Limits per hour: one sender, one network address, and all visitors together.
const limits={sender:30,uploads:20,ip:40,guests:300};
// Attachments: photos, voice notes and videos, checked by their first bytes, not the declared type.
const fileKinds={
  'image/jpeg':{kind:'image',ext:'jpg',max:5e6,ok:b=>b[0]===0xff&&b[1]===0xd8&&b[2]===0xff},
  'image/png':{kind:'image',ext:'png',max:5e6,ok:b=>b.readUInt32BE(0)===0x89504e47},
  'image/webp':{kind:'image',ext:'webp',max:5e6,ok:b=>b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'},
  'audio/webm':{kind:'audio',ext:'weba',max:5e6,ok:b=>b.readUInt32BE(0)===0x1a45dfa3},
  'audio/ogg':{kind:'audio',ext:'ogg',max:5e6,ok:b=>b.toString('ascii',0,4)==='OggS'},
  'audio/mp4':{kind:'audio',ext:'m4a',max:5e6,ok:b=>b.toString('ascii',4,8)==='ftyp'},
  'video/mp4':{kind:'video',ext:'mp4',max:30e6,ok:b=>b.toString('ascii',4,8)==='ftyp'},
  'video/webm':{kind:'video',ext:'webm',max:30e6,ok:b=>b.readUInt32BE(0)===0x1a45dfa3},
  'video/quicktime':{kind:'video',ext:'mov',max:30e6,ok:b=>b.toString('ascii',4,8)==='ftyp'}
};
const fileName=/^[a-f0-9]{32}\.(jpg|png|webp|weba|ogg|m4a|mp4|webm|mov)$/;
const fileTypes=Object.fromEntries(Object.entries(fileKinds).map(([type,{ext}])=>[ext,type]));
function check(condition,status=400,message){
  if(!condition)throw Object.assign(Error(message||(status===403?'غير مصرح':status===429?'أرسلت رسائل كثيرة. انتظر شوية.':'بيانات غير صالحة')),{status});
}
// alert({admin, owner, endpoint, id, title, body, route}) delivers a push; meme.cjs's alert() fits.
// For a visitor, owner is "guest:<key>" and endpoint is the one device they wrote from.
// canWrite(userId) may refuse unapproved or suspended customers.
function createChat({directory,isAdmin,alert=async()=>{},canWrite=async()=>true,now=()=>new Date(),origin='https://adam.hakrb.cc'}){
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const files=path.join(directory,'chat-files');
  fs.mkdirSync(files,{recursive:true,mode:0o700});
  const db=new DatabaseSync(path.join(directory,'chat.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, customer TEXT NOT NULL, from_admin INTEGER NOT NULL,
      body TEXT NOT NULL, created_at TEXT NOT NULL, read_admin INTEGER NOT NULL DEFAULT 0, read_customer INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS messages_customer ON messages(customer,id);
    CREATE TABLE IF NOT EXISTS uploads(name TEXT PRIMARY KEY, uploader TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS guests(key TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, endpoint TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS hits(kind TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS hits_at ON hits(kind,who,at);`);
  for(const [column,type] of [['file','TEXT'],['kind','TEXT'],['product','TEXT']]){
    if(!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get('messages',column))db.exec(`ALTER TABLE messages ADD COLUMN ${column} ${type}`);
  }
  const admin=async user=>Boolean(user&&await isAdmin(user)===true);
  const hourAgo=()=>new Date(now().getTime()-3600000).toISOString();
  // Who is writing: an admin, a signed-in customer, or a visitor with a device key.
  async function sender(user,guest){
    if(user!=null){
      const uid=String(user);
      return {key:uid,manager:await admin(uid),guest:false};
    }
    check(typeof guest==='string'&&guestPattern.test(guest),401,'افتح صفحة راسلنا من جديد.');
    return {key:guest,manager:false,guest:true};
  }
  function limit(kind,who,max){
    check(db.prepare('SELECT count(*) AS n FROM hits WHERE kind=? AND who=? AND at>?').get(kind,who,hourAgo()).n<max,429);
  }
  function hit(kind,who){
    db.prepare('INSERT INTO hits VALUES(?,?,?)').run(kind,who,now().toISOString());
    db.prepare('DELETE FROM hits WHERE at<?').run(new Date(now().getTime()-86400000).toISOString());
  }
  // Visitors are limited per network address and all together, since anyone can make a new key.
  function guardGuest(kind,ip){
    if(ip)limit(kind+'-ip',String(ip),limits.ip);
    limit(kind+'-guests','all',limits.guests);
  }
  function countGuest(kind,ip){
    if(ip)hit(kind+'-ip',String(ip));
    hit(kind+'-guests','all');
  }
  const preview=text=>text.length>80?text.slice(0,79)+'…':text;
  const fileUrl=name=>origin+'/api/meme/chat-files/'+name;
  function shape(m){
    const out={id:Number(m.id),fromAdmin:!!m.fromAdmin,body:m.body,createdAt:m.createdAt};
    if(m.file)out.attachment={kind:m.kind,url:fileUrl(m.file)};
    if(m.product)out.product=m.product;
    return out;
  }
  // Store one uploaded file for the sender. It can be attached only by the same user, once.
  async function upload(bytes,type,user,{guest,ip}={}){
    const who=await sender(user,guest);
    const uid=who.key,manager=who.manager,spec=fileKinds[String(type||'').split(';')[0]];
    check(spec,400,'نوع الملف غير مدعوم.');
    check(Buffer.isBuffer(bytes)&&bytes.length>12&&bytes.length<=spec.max,400,spec.kind==='video'?'الفيديو لازم يكون أقل من 30 ميغابايت.':'الملف كبير هواية.');
    check(spec.ok(bytes),400,'الملف تالف أو نوعه غير مطابق.');
    if(!manager){
      if(who.guest)guardGuest('upload',ip);
      else check(await canWrite(uid),403,'حسابك لازم يكون موافق عليه حتى تراسلنا.');
      check(db.prepare('SELECT count(*) AS n FROM uploads WHERE uploader=? AND created_at>?').get(uid,hourAgo()).n<limits.uploads,429);
      if(who.guest)countGuest('upload',ip);
    }
    const name=crypto.randomBytes(16).toString('hex')+'.'+spec.ext;
    await fs.promises.writeFile(path.join(files,name),bytes,{flag:'wx',mode:0o600});
    db.prepare('INSERT INTO uploads VALUES(?,?,?,?)').run(name,uid,spec.kind,now().toISOString());
    return {file:name,kind:spec.kind,url:fileUrl(name)};
  }
  function thread(customer){
    return db.prepare('SELECT id,from_admin AS fromAdmin,body,created_at AS createdAt,file,kind,product FROM messages WHERE customer=? ORDER BY id DESC LIMIT 200')
      .all(customer).reverse().map(shape);
  }
  async function request(data,user,{ip}={}){
    const who=await sender(user,data?.guest);
    const uid=who.key,manager=who.manager;
    const op=data?.op;
    if(manager){
      if(op==='threads'){
        return db.prepare(`SELECT customer, max(id) AS last, sum(from_admin=0 AND read_admin=0) AS unread,
          (SELECT name FROM guests g WHERE g.key=m.customer) AS guestName,
          (SELECT phone FROM guests g WHERE g.key=m.customer) AS guestPhone,
          (SELECT coalesce(nullif(body,''),CASE WHEN product IS NOT NULL THEN 'منتج' WHEN kind='image' THEN 'صورة' WHEN kind='audio' THEN 'رسالة صوتية' WHEN kind='video' THEN 'فيديو' END)
            FROM messages m2 WHERE m2.customer=m.customer ORDER BY id DESC LIMIT 1) AS body,
          count(*) AS total, min(created_at) AS firstAt,
          (SELECT created_at FROM messages m2 WHERE m2.customer=m.customer ORDER BY id DESC LIMIT 1) AS createdAt
          FROM messages m GROUP BY customer ORDER BY last DESC LIMIT 200`).all();
      }
      if(op==='unread')return db.prepare('SELECT count(*) AS count FROM messages WHERE from_admin=0 AND read_admin=0').get();
      check(typeof data.customer==='string'&&idPattern.test(data.customer));
      if(op==='thread'){
        db.prepare('UPDATE messages SET read_admin=1 WHERE customer=? AND from_admin=0').run(data.customer);
        return thread(data.customer);
      }
    }else{
      if(op==='unread')return db.prepare('SELECT count(*) AS count FROM messages WHERE customer=? AND from_admin=1 AND read_customer=0').get(uid);
      if(op==='thread'){
        db.prepare('UPDATE messages SET read_customer=1 WHERE customer=? AND from_admin=1').run(uid);
        return thread(uid);
      }
      if(op==='profile'&&who.guest){
        const row=db.prepare('SELECT name,phone FROM guests WHERE key=?').get(uid);
        return row?{name:row.name,phone:row.phone}:null;
      }
    }
    check(op==='send');
    const body=typeof data.body==='string'?data.body.trim():'';
    const product=manager&&typeof data.product==='string'&&idPattern.test(data.product)?data.product:null;
    let file=null,kind=null;
    if(data.file!=null){
      check(typeof data.file==='string'&&fileName.test(data.file));
      const up=db.prepare('SELECT * FROM uploads WHERE name=?').get(data.file);
      check(up&&up.uploader===uid&&!db.prepare('SELECT 1 FROM messages WHERE file=?').get(data.file),403);
      file=data.file;kind=up.kind;
    }
    check((body||file||product)&&body.length<=1000,400,'اكتب رسالة أقصر من 1000 حرف.');
    const customer=manager?data.customer:uid;
    let guestRow=null;
    if(!manager){
      if(who.guest){
        guardGuest('send',ip);
        // A visitor gives a name and phone with the first message, and may update them later.
        const name=typeof data.name==='string'?data.name.trim():'';
        const phone=typeof data.phone==='string'?data.phone.replace(/[\s-]/g,''):'';
        const old=db.prepare('SELECT * FROM guests WHERE key=?').get(uid);
        if(!old||name||phone){
          check(name.length>=2&&name.length<=60,400,'اكتب اسمك.');
          check(phonePattern.test(phone),400,'اكتب رقم موبايل صحيح.');
        }
        const endpoint=typeof data.endpoint==='string'&&/^https:\/\/[\w.-]+\//.test(data.endpoint)&&data.endpoint.length<=1000?data.endpoint:old?.endpoint||null;
        db.prepare('INSERT INTO guests VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET name=excluded.name,phone=excluded.phone,endpoint=excluded.endpoint')
          .run(uid,name||old.name,phone||old.phone,endpoint,old?.created_at||now().toISOString());
      }
      else check(await canWrite(uid),403,'حسابك لازم يكون موافق عليه حتى تراسلنا.');
      check(db.prepare('SELECT count(*) AS n FROM messages WHERE customer=? AND from_admin=0 AND created_at>?').get(uid,hourAgo()).n<limits.sender,429);
      if(who.guest)countGuest('send',ip);
    }else if(guestPattern.test(customer)){
      guestRow=db.prepare('SELECT * FROM guests WHERE key=?').get(customer);
    }
    const createdAt=now().toISOString();
    const {lastInsertRowid:id}=db.prepare('INSERT INTO messages(customer,from_admin,body,created_at,read_admin,read_customer,file,kind,product) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(customer,manager?1:0,body,createdAt,manager?1:0,manager?0:1,file,kind,product);
    const summary=body||(product?'أرسل لك منتج':{image:'صورة',audio:'رسالة صوتية',video:'فيديو'}[kind]);
    // A failed push never loses the message; it stays in the thread.
    await Promise.resolve(manager
      ? (guestPattern.test(customer)
        ? guestRow?.endpoint&&alert({admin:false,owner:'guest:'+customer,endpoint:guestRow.endpoint,id:'chat:'+id,title:'رد من المتجر',body:preview(summary),route:'#messages'})
        : alert({admin:false,owner:customer,id:'chat:'+id,title:'رد من المتجر',body:preview(summary),route:'#messages'}))
      : alert({admin:true,owner:null,id:'chat:'+id,title:who.guest?'رسالة من زائر':'رسالة من زبون',body:preview(summary),route:'#messages/'+customer})
    ).catch(()=>console.error('MEME chat alert failed'));
    return shape({id,fromAdmin:manager,body,createdAt,file,kind,product});
  }
  // raw must accept the types in fileKinds up to 30 MB, e.g. express.raw({type:Object.keys(fileKinds),limit:'30mb'}).
  // Visitors send their key in the JSON body (chat) or the ?guest= query parameter (file uploads).
  function mount(app,{session,json,raw}){
    const reply=fn=>async(req,res)=>{
      try{res.set('Cache-Control','no-store').json(await fn(req))}
      catch(err){res.status(err.status||500).json({error:err.status?err.message:'تعذر إكمال العملية'})}
    };
    app.post('/api/meme/chat',session,json,reply(req=>request(req.body||{},req.user?.id,{ip:req.ip})));
    app.post('/api/meme/chat-file',session,raw,reply(req=>upload(req.body,req.get('content-type'),req.user?.id,{guest:req.query?.guest,ip:req.ip})));
    // Names are 128-bit random and only shown inside the conversation they belong to.
    app.get('/api/meme/chat-files/:name',(req,res)=>{
      const m=fileName.exec(req.params.name);
      if(!m)return res.sendStatus(404);
      res.set({'X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=31536000, immutable','Content-Type':fileTypes[m[1]]})
        .sendFile(req.params.name,{root:files,acceptRanges:true});
    });
  }
  return {mount,request,upload,fileKinds,limits,close:()=>db.close()};
}
module.exports={createChat};
